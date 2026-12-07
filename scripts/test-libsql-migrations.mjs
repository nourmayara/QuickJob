import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";

const migrationsRoot = join(process.cwd(), "prisma", "migrations");
const temporaryDirectory = await mkdtemp(join(tmpdir(), "quickjob-libsql-migrations-"));
const databasePath = join(temporaryDirectory, "migrations.db");
const client = createClient({ url: `file:${databasePath}` });

try {
  const migrationNames = (await readdir(migrationsRoot, { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();

  assert.ok(migrationNames.length > 0, "au moins une migration est attendue");
  for (const migrationName of migrationNames) {
    const sql = await readFile(join(migrationsRoot, migrationName, "migration.sql"), "utf8");
    await client.executeMultiple(sql);
  }

  const integrity = await client.execute("PRAGMA integrity_check");
  assert.equal(integrity.rows[0]?.integrity_check, "ok");
  const foreignKeys = await client.execute("PRAGMA foreign_key_check");
  assert.equal(foreignKeys.rows.length, 0, "aucune violation de cle etrangere");

  const triggers = await client.execute("SELECT name FROM sqlite_master WHERE type = 'trigger'");
  const triggerNames = new Set(triggers.rows.map(row => row.name));
  for (const required of [
    "EngagementContract_locked_immutable",
    "ContractSignature_no_update",
    "ContractSignature_no_delete",
    "ContractAuditEvent_no_update",
    "ContractAuditEvent_no_delete",
  ]) {
    assert.ok(triggerNames.has(required), `trigger manquant: ${required}`);
  }

  console.log(`libSQL local: ${migrationNames.length} migrations appliquees dans l'ordre, integrite, FK et triggers valides.`);
} finally {
  await client.close();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      await rm(temporaryDirectory, { recursive: true, force: true });
      break;
    } catch (error) {
      if (error?.code !== "EBUSY") throw error;
      if (attempt === 9) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}
