import assert from "node:assert/strict";
import { copyFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

const database = `prisma/quickjob-libsql-${randomUUID()}.db`;
await copyFile("prisma/dev.db", database);
const adapter = new PrismaLibSQL({ url: `file:${database}` });
const db = new PrismaClient({ adapter });

try {
  const integrity = await db.$queryRawUnsafe("PRAGMA integrity_check");
  assert.deepEqual(integrity, [{ integrity_check: "ok" }]);
  const foreignKeys = await db.$queryRawUnsafe("PRAGMA foreign_key_check");
  assert.deepEqual(foreignKeys, []);

  const requiredTriggers = new Set([
    "EngagementContract_locked_immutable",
    "ContractSignature_no_update",
    "ContractSignature_no_delete",
    "ContractAuditEvent_no_update",
    "ContractAuditEvent_no_delete",
  ]);
  const triggers = await db.$queryRawUnsafe("SELECT name FROM sqlite_master WHERE type = 'trigger'");
  for (const trigger of triggers) requiredTriggers.delete(trigger.name);
  assert.deepEqual([...requiredTriggers], [], "déclencheurs d'immutabilité présents");

  const email = `libsql-${randomUUID()}@example.invalid`;
  await assert.rejects(db.$transaction(async tx => {
    await tx.user.create({ data: { name: "Rollback", firstName: "LibSQL", email, password: "fixture" } });
    throw new Error("TEST_ROLLBACK");
  }), /TEST_ROLLBACK/);
  assert.equal(await db.user.count({ where: { email } }), 0, "transaction interactive annulée");

  await db.$executeRawUnsafe("CREATE TABLE LibsqlBlobProbe (id INTEGER PRIMARY KEY, payload BLOB NOT NULL UNIQUE, parentId INTEGER, FOREIGN KEY(parentId) REFERENCES User(id))");
  const bytes = Uint8Array.from([0, 1, 2, 127, 128, 254, 255]);
  await db.$executeRaw`INSERT INTO LibsqlBlobProbe (id, payload) VALUES (${1}, ${bytes})`;
  const blobs = await db.$queryRaw`SELECT payload FROM LibsqlBlobProbe WHERE id = ${1}`;
  assert.deepEqual(Buffer.from(blobs[0].payload), Buffer.from(bytes), "Bytes aller-retour exact");
  await assert.rejects(db.$executeRaw`INSERT INTO LibsqlBlobProbe (id, payload) VALUES (${2}, ${bytes})`, "contrainte unique active");
  await assert.rejects(db.$executeRaw`INSERT INTO LibsqlBlobProbe (id, payload, parentId) VALUES (${3}, ${Uint8Array.from([9])}, ${-1})`, "clé étrangère active");

  console.log("libSQL local: adaptateur Prisma, transaction interactive, rollback, Bytes, contraintes, FK et triggers validés.");
} finally {
  await db.$disconnect();
  await unlink(database).catch(() => {});
}
