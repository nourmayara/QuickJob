import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import env from "@next/env";

env.loadEnvConfig(process.cwd());
const db = new PrismaClient(), base = process.env.TEST_BASE_URL || "http://localhost:3100", prefix = `late-checkout-${Date.now()}`;
const users = []; let missionId;
async function call(path, expected, actor, body) {
  const response = await fetch(base + path, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json", ...(actor ? { Cookie: actor.cookie } : {}) }, body: JSON.stringify(body) });
  assert.equal(response.status, expected, `${path}: ${response.status} ${await response.clone().text()}`); return response;
}
async function account(name, role) {
  const response = await call("/api/auth/register", 201, null, { name, firstName: "Test", email: `${prefix}-${name}@example.invalid`, phone: "+216 12345678", password: "test-password123", confirmPassword: "test-password123", acceptTerms: true, role, ...(role === "RECRUTEUR" ? { recruiterType: "INDIVIDUAL" } : {}) });
  const actor = { ...await response.json(), cookie: response.headers.get("set-cookie").split(";")[0] }; users.push(actor); return actor;
}
try {
  const recruiter = await account("recruiter", "RECRUTEUR"), worker = await account("worker", "TRAVAILLEUR"), admin = await account("admin", "TRAVAILLEUR");
  await db.user.update({ where: { id: admin.id }, data: { role: "ADMIN" } });
  const mission = await db.mission.create({ data: { recruiterId: recruiter.id, title: prefix, description: prefix, status: "IN_PROGRESS", date: new Date("2020-01-01T00:00:00Z"), startTime: "09:00", endTime: "10:00", pay: 50, capacity: 1 } }); missionId = mission.id;
  const application = await db.application.create({ data: { missionId: mission.id, workerId: worker.id, status: "ACCEPTED" } });
  const engagement = await db.engagement.create({ data: { applicationId: application.id, status: "IN_PROGRESS", workerMillimes: 50000, commissionBps: 2000, commissionMillimes: 10000, totalMillimes: 60000, startAt: new Date("2020-01-01T08:00:00Z"), endAt: new Date("2020-01-01T09:00:00Z"), confirmedAt: new Date("2019-12-31T12:00:00Z"), checkedInAt: new Date("2020-01-01T08:00:00Z") } });
  await db.engagementContract.createMany({ data: ["RECRUTEUR", "TRAVAILLEUR"].map(party => ({ reference: `${prefix}-${party}`, engagementId: engagement.id, party, content: prefix, acceptedAt: new Date("2019-12-31T12:00:00Z") })) });
  await call(`/api/finance/engagements/${engagement.id}`, 403, recruiter, { action: "report-check-out-problem", reason: "Retard volontairement testé." });
  await call(`/api/finance/engagements/${engagement.id}`, 200, worker, { action: "report-check-out-problem", reason: "Problème de connexion après la mission." });
  await call(`/api/finance/engagements/${engagement.id}`, 403, recruiter, { action: "resolve", decision: "VALIDATE_LATE_CHECKOUT", reason: "Validation interdite au recruteur." });
  await call(`/api/finance/engagements/${engagement.id}`, 200, admin, { action: "resolve", decision: "VALIDATE_LATE_CHECKOUT", reason: "Justificatif cohérent, demande validée." });
  const updated = await db.engagement.findUniqueOrThrow({ where: { id: engagement.id }, include: { disputes: true, payment: true } });
  assert.equal(updated.status, "AWAITING_PAYMENT"); assert(updated.checkedOutAt && updated.completedAt && updated.validatedAt && updated.paymentDueAt);
  assert.equal(updated.checkedOutAt.getTime(), updated.completedAt.getTime()); assert.equal(updated.checkedOutAt.getTime(), updated.validatedAt.getTime());
  assert.equal(updated.payment, null); assert.equal(updated.disputes[0].decision, "VALIDATE_LATE_CHECKOUT"); assert.equal(updated.disputes[0].resolvedById, admin.id); assert(updated.disputes[0].resolution);
  await call(`/api/finance/engagements/${engagement.id}`, 409, admin, { action: "resolve", decision: "VALIDATE_LATE_CHECKOUT", reason: "Une seconde validation doit être refusée." });
  assert(await db.mission.findUnique({ where: { id: 300 } })); assert(await db.mission.findUnique({ where: { id: 325 } }));
  console.log("Check-out tardif: permissions, trace administrative, transition financière et idempotence validées.");
} finally {
  if (missionId) { const engagements = await db.engagement.findMany({ where: { application: { missionId } }, select: { id: true } }); const ids = engagements.map(item => item.id); await db.engagementDispute.deleteMany({ where: { engagementId: { in: ids } } }); await db.engagementContract.deleteMany({ where: { engagementId: { in: ids } } }); await db.engagement.deleteMany({ where: { id: { in: ids } } }); await db.application.deleteMany({ where: { missionId } }); await db.mission.deleteMany({ where: { id: missionId } }); }
  await db.user.deleteMany({ where: { id: { in: users.map(user => user.id) } } }); await db.$disconnect();
}
