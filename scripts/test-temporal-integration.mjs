import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import env from "@next/env";
env.loadEnvConfig(process.cwd());
const db = new PrismaClient(), base = process.env.TEST_BASE_URL || "http://localhost:3100";
const prefix = `temporal-${Date.now()}-`, users = [], missions = [];
async function call(path, expected, actor, method = "GET", body) {
  const response = await fetch(base + path, { method, redirect: "manual", headers: { ...(actor ? { Cookie: actor.cookie } : {}), "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.equal(response.status, expected, `${method} ${path}: ${await response.clone().text()}`);
  return response;
}
async function account(label, role) {
  const response = await call("/api/auth/register", 201, null, "POST", { name: "Temporel", firstName: label, email: `${prefix}${label}@example.invalid`, phone: "+216 12345678", password: "test-password123", confirmPassword: "test-password123", acceptTerms: true, role, ...(role === "RECRUTEUR" ? { recruiterType: "INDIVIDUAL" } : {}) });
  const actor = { ...await response.json(), cookie: response.headers.get("set-cookie").split(";")[0] }; users.push(actor);
  if (role === "RECRUTEUR") await db.recruiterVerification.update({ where: { userId: actor.id }, data: { status: "APPROUVE" } });
  return actor;
}
try {
  const recruiter = await account("Recruteur", "RECRUTEUR"), worker = await account("Travailleur", "TRAVAILLEUR");
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(item => [item.type, item.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`, tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const missionBody = { title: `${prefix}Mission`, description: "Validation temporelle isolée QuickJob.", category: "Services", city: "Tunis", address: "10 rue des Fleurs", date: today, startTime: "00:00", endTime: "00:01", pay: 50, capacity: 1, skills: "Accueil", status: "PUBLISHED" };
  await call("/api/missions", 400, recruiter, "POST", missionBody);
  await call("/api/travailleur/disponibilites", 400, worker, "POST", { date: today, startTime: "00:00", endTime: "00:01", kind: "AVAILABLE", note: prefix });
  const expiredMission = await db.mission.create({ data: { recruiterId: recruiter.id, title: `${prefix}Commencée`, description: "Expiration au début.", category: "Services", city: "Tunis", address: "Tunis", date: new Date(`${today}T00:00:00Z`), startTime: "00:00", endTime: "23:59", pay: 50, capacity: 1, status: "PUBLISHED" } }); missions.push(expiredMission.id);
  const pending = await db.application.create({ data: { missionId: expiredMission.id, workerId: worker.id, status: "PENDING" } });
  await call("/api/applications", 200, worker);
  assert.equal((await db.application.findUniqueOrThrow({ where: { id: pending.id } })).status, "EXPIRED");
  const futureMission = await (await call("/api/missions", 201, recruiter, "POST", { ...missionBody, title: `${prefix}Future`, date: tomorrow, startTime: "09:00", endTime: "17:00" })).json(); missions.push(futureMission.id);
  await call(`/api/missions/${futureMission.id}/applications`, 201, worker, "POST", {});
  const application = await db.application.findFirstOrThrow({ where: { missionId: futureMission.id, workerId: worker.id } });
  await db.availability.create({ data: { workerId: worker.id, kind: "AVAILABLE", startAt: new Date(`${tomorrow}T08:00:00Z`), endAt: new Date(`${tomorrow}T16:00:00Z`), note: prefix } });
  await call(`/api/applications/${application.id}`, 200, recruiter, "PATCH", { status: "ACCEPTED" });
  await call(`/api/missions/${futureMission.id}`, 409, recruiter, "PATCH", { startTime: "10:00" });
  assert(await db.mission.findUnique({ where: { id: 300 } })); assert(await db.mission.findUnique({ where: { id: 325 } }));
  console.log("Intégration temporelle: passé refusé, expiration au début, disponibilité complète et gel après acceptation validés.");
} finally {
  const ids = users.map(user => user.id);
  const engagementIds = (await db.engagement.findMany({ where: { application: { missionId: { in: missions } } }, select: { id: true } })).map(item => item.id);
  await db.engagementContract.deleteMany({ where: { engagementId: { in: engagementIds } } });
  await db.engagement.deleteMany({ where: { id: { in: engagementIds } } });
  await db.application.deleteMany({ where: { missionId: { in: missions } } });
  await db.mission.deleteMany({ where: { id: { in: missions } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
