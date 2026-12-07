import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import assert from "node:assert/strict";

const db = new PrismaClient();
const title = "[DEMO REMPLACEMENT] Serveur événementiel — 03/12/2026";
const password = "QuickJob-Demo-2026!";
const accounts = [
  ["initial-1", "Nour", "Initiale", true], ["initial-2", "Yassine", "Initial", true],
  ["remplacant-1", "Meriem", "Remplaçante", false], ["remplacant-2", "Omar", "Remplaçant", false], ["remplacant-3", "Ines", "Remplaçante", false],
];
try {
  assert(await db.mission.findUnique({ where: { id: 300 } }), "La mission #300 doit être conservée");
  const recruiter = await db.user.findFirstOrThrow({ where: { role: "RECRUTEUR", firstName: "Ahmed", name: "Ahmed" } });
  const existing = await db.mission.findFirst({ where: { recruiterId: recruiter.id, title } });
  if (existing) throw new Error(`La démonstration existe déjà (mission #${existing.id}). Aucun état n’a été écrasé.`);
  const skills = await db.skill.findMany({ where: { name: { in: ["Service en salle", "Prise de commandes", "Encaissement", "Hygiène alimentaire"] } }, orderBy: { id: "asc" } });
  assert.equal(skills.length, 4, "Les quatre compétences de démonstration doivent exister");
  const hash = await bcrypt.hash(password, 12), users = [];
  for (const [slug, firstName, name] of accounts) {
    const email = `demo-remplacement-${slug}@quickjob.local`;
    const user = await db.user.upsert({ where: { email }, update: { password: hash, suspended: false, recommendationOptIn: true }, create: { email, password: hash, role: "TRAVAILLEUR", firstName, name, phone: `+216 70000${users.length + 10}`, city: "Nabeul", skills: skills.map(skill => skill.name).join(", "), experience: "Service événementiel de démonstration QuickJob", languages: "Arabe, Français", recommendationOptIn: true } });
    users.push(user);
    await db.workerSkill.deleteMany({ where: { workerId: user.id } });
    await db.workerSkill.createMany({ data: skills.map(skill => ({ workerId: user.id, skillId: skill.id, source: "PROFILE" })) });
    await db.availability.deleteMany({ where: { workerId: user.id, note: "Démonstration remplacement 03/12/2026" } });
    await db.availability.create({ data: { workerId: user.id, kind: "AVAILABLE", note: "Démonstration remplacement 03/12/2026", startAt: new Date("2026-12-03T13:00:00.000Z"), endAt: new Date("2026-12-03T17:00:00.000Z") } });
  }
  const mission = await db.mission.create({ data: { recruiterId: recruiter.id, title, description: "Mission isolée pour démontrer le workflow complet de remplacement QuickJob.", status: "FULL", category: "Restauration", city: "Nabeul", address: "Centre-ville, Nabeul", date: new Date("2026-12-03T00:00:00.000Z"), startTime: "14:00", endTime: "18:00", pay: 60, capacity: 2, skills: skills.map(skill => skill.name).join(", "), requiredSkills: { create: skills.map(skill => ({ skillId: skill.id, required: true, weight: 1 })) }, applications: { create: users.slice(0, 2).map(worker => ({ workerId: worker.id, status: "ACCEPTED", recruitmentOrigin: "CLASSIC", message: "Sélection initiale du scénario de démonstration." })) } } });
  const persisted = await db.mission.findUniqueOrThrow({ where: { id: mission.id }, include: { applications: true, requiredSkills: true } });
  assert.equal(persisted.applications.filter(item => item.status === "ACCEPTED").length, 2);
  assert.equal(persisted.requiredSkills.length, 4);
  assert(await db.mission.findUnique({ where: { id: 300 } }), "La mission #300 a été conservée");
  console.log(JSON.stringify({ mission: { id: mission.id, title: mission.title, date: "03/12/2026", hours: "14:00–18:00", status: mission.status }, recruiter: { id: recruiter.id, email: recruiter.email }, password, workers: users.map((user, index) => ({ id: user.id, email: user.email, role: index < 2 ? "initialement accepté" : "remplaçant éligible" })), preservedMission: 300 }, null, 2));
} finally { await db.$disconnect(); }
