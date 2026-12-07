import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import env from "@next/env";

env.loadEnvConfig(process.cwd());
const db = new PrismaClient();
const base = process.env.TEST_BASE_URL || "http://localhost:3100";
const secret = process.env.CRON_SECRET?.trim();
assert.ok(secret && secret.length >= 32, "CRON_SECRET de test requis");
const marker = `temporal-maintenance-${Date.now()}`;
let userId, workerId, missionId;
try {
  const user = await db.user.create({ data: { name: marker, firstName: "Test", email: `${marker}@example.invalid`, password: marker, role: "RECRUTEUR" } });
  userId = user.id;
  const mission = await db.mission.create({ data: { recruiterId: user.id, title: marker, description: marker, status: "PUBLISHED", date: new Date("2020-01-01T00:00:00Z"), startTime: "09:00", endTime: "10:00", capacity: 1 } }); missionId = mission.id;
  const worker = await db.user.create({ data: { name: `${marker}-worker`, firstName: "Test", email: `${marker}-worker@example.invalid`, password: marker, role: "TRAVAILLEUR" } });
  workerId = worker.id;
  const application = await db.application.create({ data: { missionId: mission.id, workerId: worker.id, status: "PENDING" } });
  const denied = await fetch(`${base}/api/internal/temporal-maintenance`);
  assert.equal(denied.status, 403);
  const execute = async () => {
    const response = await fetch(`${base}/api/internal/temporal-maintenance`, { headers: { authorization: `Bearer ${secret}` } });
    assert.equal(response.status, 200); return response.json();
  };
  const first = await execute();
  assert.ok(first.closedMissions >= 1 && first.expiredApplications >= 1);
  assert.equal((await db.mission.findUniqueOrThrow({ where: { id: mission.id } })).status, "CLOSED");
  assert.equal((await db.application.findUniqueOrThrow({ where: { id: application.id } })).status, "EXPIRED");
  const second = await execute();
  assert.equal(second.closedMissions, 0); assert.equal(second.expiredApplications, 0);
  assert(await db.mission.findUnique({ where: { id: 300 } })); assert(await db.mission.findUnique({ where: { id: 325 } }));
  console.log("Maintenance temporelle: authentification, exécution réelle et idempotence validées.");
} finally {
  if (missionId) { await db.application.deleteMany({ where: { missionId } }); await db.mission.deleteMany({ where: { id: missionId } }); }
  await db.user.deleteMany({ where: { id: { in: [userId, workerId].filter(Number.isInteger) } } });
  await db.$disconnect();
}
