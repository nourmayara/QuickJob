import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import env from "@next/env";

env.loadEnvConfig(process.cwd());
const db = new PrismaClient(), base = process.env.TEST_BASE_URL || "http://127.0.0.1:3200";
const prefix = `ml-integration-${Date.now()}`, users = [], missionIds = [];
const before = createHash("sha256").update(await readFile("prisma/dev.db")).digest("hex");
async function call(path, expected, actor, method = "GET", body) { const started = performance.now(); const response = await fetch(base + path, { method, redirect: "manual", headers: { ...(actor ? { Cookie: actor.cookie } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); const text = await response.text(); assert.equal(response.status, expected, `${method} ${path}: ${response.status} ${text.slice(0, 250)}`); return { data: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text, ms: performance.now() - started }; }
async function account(label, role, update = {}) { const response = await fetch(base + "/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "MLTest", firstName: label, email: `${prefix}-${label}@example.invalid`, phone: "+216 12345678", password: "test-password123", confirmPassword: "test-password123", acceptTerms: true, role, ...(role === "RECRUTEUR" ? { recruiterType: "INDIVIDUAL" } : {}) }) }); assert.equal(response.status, 201); const data = await response.json(); users.push(data.id); if (Object.keys(update).length) await db.user.update({ where: { id: data.id }, data: update }); return { ...data, cookie: response.headers.get("set-cookie").split(";")[0] }; }
try {
  const recruiter = await account("Recruiter", "RECRUTEUR"), worker = await account("Worker", "TRAVAILLEUR", { city: "Tunis", skills: "Support informatique, Gestion de tickets", experience: "Support Python et gestion de tickets", recommendationOptIn: true });
  const candidate = await account("Candidate", "TRAVAILLEUR", { city: "Tunis", skills: "Support informatique, Gestion de tickets", experience: "Support informatique", recommendationOptIn: true });
  const cancelled = await account("Cancelled", "TRAVAILLEUR", { recommendationOptIn: true });
  await db.recruiterVerification.update({ where: { userId: recruiter.id }, data: { status: "APPROUVE" } });
  const date = new Date("2035-10-15T00:00:00Z"), startAt = new Date("2035-10-15T08:00:00Z"), endAt = new Date("2035-10-15T12:00:00Z");
  const mission = await db.mission.create({ data: { recruiterId: recruiter.id, title: `${prefix} Support informatique`, description: "Assurer le support informatique et gérer les tickets utilisateurs.", category: "Informatique", city: "Tunis", date, startTime: "09:00", endTime: "13:00", status: "PUBLISHED", capacity: 3, pay: 100, skills: "Support informatique, Gestion de tickets" } }); missionIds.push(mission.id);
  await db.availability.createMany({ data: [worker.id, candidate.id].map(workerId => ({ workerId, kind: "AVAILABLE", note: prefix, startAt, endAt })) });

  const extraction = await call("/api/travailleur/competences/analyser", 200, worker, "POST", { experience: "Technicien support informatique, j’ai géré des tickets et installé des logiciels." });
  assert.equal(extraction.data.provider, "model-1"); assert.equal(extraction.data.humanConfirmationRequired, true); assert(extraction.data.skills.length > 0, "Le test doit recevoir de vraies prédictions du modèle"); assert(extraction.data.skills.every(item => item.source === "ml" && item.skillId && typeof item.confidence === "number" && typeof item.aboveThreshold === "boolean"));
  const confirmed = extraction.data.skills[0];
  const normalized = value => value.normalize("NFKD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("fr");
  const selectedSkills = [...new Map([{ name: "Support informatique", source: "manual" }, { name: "Gestion de tickets", source: "manual" }, { name: confirmed.name, skillId: confirmed.skillId, source: "ml" }].map(item => [normalized(item.name), item])).values()];
  await call("/api/travailleur/profil", 200, worker, "PATCH", { city: "Tunis", skills: `Support informatique, Gestion de tickets, ${confirmed.name}`, experience: "Technicien support informatique, gestion de tickets et logiciels.", languages: "Français, Arabe", bio: "", selectedSkills });
  const persistedSkill = await db.workerSkill.findFirstOrThrow({ where: { workerId: worker.id, source: "ML_CONFIRMED" }, include: { skill: true } });
  assert.equal(persistedSkill.source, "ML_CONFIRMED"); assert.equal(persistedSkill.skill.aliases, confirmed.skillId, "L'identifiant ESCO du modèle doit être conservé");

  const recommendations = await call("/api/travailleur/recommandations?limit=10", 200, worker); const recommended = recommendations.data.find(item => item.id === mission.id);
  assert(recommended); assert.equal(typeof recommended.match.score, "number"); assert(!("criteria" in recommended.match)); assert.equal(recommended.match.scoreSemantics.includes("not a success probability"), true);

  const application = await db.application.create({ data: { missionId: mission.id, workerId: candidate.id, status: "PENDING" } });
  const candidates = await call(`/recruteur/candidatures?mission=${mission.id}&sort=ai`, 200, recruiter); assert(candidates.data.includes("Candidate")); assert(candidates.data.includes("similarité sémantique")); assert(!candidates.data.includes("% compatible"));
  await db.application.update({ where: { id: application.id }, data: { status: "REJECTED" } });
  const noPending = await call(`/recruteur/candidatures?mission=${mission.id}&sort=ai`, 200, recruiter); assert(!noPending.data.includes("Le classement intelligent est temporairement indisponible"));
  await db.application.update({ where: { id: application.id }, data: { status: "PENDING" } });

  const cancelledApplication = await db.application.create({ data: { missionId: mission.id, workerId: cancelled.id, status: "CANCELLED", cancelledBy: "WORKER", cancelledFromStatus: "ACCEPTED", cancelledAt: new Date() } });
  const replacement = await call(`/recruteur/candidatures/${cancelledApplication.id}/remplacement`, 200, recruiter); assert(replacement.data.includes("Candidate")); assert(replacement.data.includes("pas probabilité de réussite"));
  console.log(JSON.stringify({ extraction_ms: extraction.ms, recommendations_ms: recommendations.ms, candidates_ms: candidates.ms, replacements_ms: replacement.ms, application_id: application.id }, null, 2));
} finally {
  await db.replacementOffer.deleteMany({ where: { missionId: { in: missionIds } } }); await db.notification.deleteMany({ where: { missionId: { in: missionIds } } }); await db.application.deleteMany({ where: { missionId: { in: missionIds } } }); await db.missionSkill.deleteMany({ where: { missionId: { in: missionIds } } }); await db.mission.deleteMany({ where: { id: { in: missionIds } } });
  await db.workerSkill.deleteMany({ where: { workerId: { in: users } } }); await db.availability.deleteMany({ where: { workerId: { in: users } } }); await db.session.deleteMany({ where: { userId: { in: users } } }); await db.recruiterVerification.deleteMany({ where: { userId: { in: users } } }); await db.notification.deleteMany({ where: { userId: { in: users } } }); await db.user.deleteMany({ where: { id: { in: users } } }); await db.$disconnect();
}
const after = createHash("sha256").update(await readFile("prisma/dev.db")).digest("hex");
console.log(`ML E2E terminé; snapshot logique nettoyé. Empreinte fichier identique: ${before === after}`);
