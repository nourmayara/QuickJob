import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import env from "@next/env";
import { createClient } from "@libsql/client";
import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";

env.loadEnvConfig(process.cwd());
const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
assert.match(url ?? "", /^libsql:\/\//, "TURSO_DATABASE_URL distante requise");
assert.ok(authToken, "TURSO_AUTH_TOKEN requis");
const requestTimeoutMs = 90_000;
const timedFetch = (input, init = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error("TURSO_HTTP_TIMEOUT")), requestTimeoutMs);
  return fetch(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
};
const newClient = () => createClient({ url, authToken, fetch: timedFetch, concurrency: 1 });
let client = newClient();
const root = join(process.cwd(), "prisma", "migrations");
const names = (await readdir(root, { withFileTypes: true })).filter(x => x.isDirectory()).map(x => x.name).sort();
const requiredTriggers = ["EngagementContract_locked_immutable", "ContractSignature_no_update", "ContractSignature_no_delete", "ContractAuditEvent_no_update", "ContractAuditEvent_no_delete"];

async function tableNames() {
  return new Set((await client.execute("SELECT name FROM sqlite_master WHERE type = 'table'")).rows.map(row => String(row.name)));
}

const checksum = sql => createHash("sha256").update(sql).digest("hex");
const sqlLiteral = value => `'${String(value).replaceAll("'", "''")}'`;

function expectedArtifacts(sql) {
  const objects = [...sql.matchAll(/CREATE\s+(?:UNIQUE\s+)?(TABLE|INDEX|TRIGGER)\s+(?:IF\s+NOT\s+EXISTS\s+)?["`]([^"`]+)["`]/gi)]
    .map(match => ({ type: match[1].toLowerCase(), name: match[2] }))
    .filter(item => !item.name.startsWith("new_"));
  const columns = [...sql.matchAll(/ALTER\s+TABLE\s+["`]([^"`]+)["`]\s+ADD\s+COLUMN\s+["`]([^"`]+)["`]/gi)]
    .map(match => ({ table: match[1], column: match[2] }));
  return { objects, columns };
}

const artifactKey = artifact => "type" in artifact ? `object:${artifact.type}:${artifact.name}` : `column:${artifact.table}:${artifact.column}`;

async function artifactState(sql, ignored = new Set()) {
  const expected = expectedArtifacts(sql), checks = [];
  for (const object of expected.objects) {
    if (ignored.has(artifactKey(object))) continue;
    const result = await client.execute({ sql: "SELECT 1 FROM sqlite_master WHERE type = ? AND name = ?", args: [object.type, object.name] });
    checks.push(result.rows.length === 1);
  }
  for (const column of expected.columns) {
    if (ignored.has(artifactKey(column))) continue;
    const result = await client.execute(`PRAGMA table_info(${JSON.stringify(column.table)})`);
    checks.push(result.rows.some(row => String(row.name) === column.column));
  }
  if (!checks.length && sql.includes('CREATE TABLE "new_Message"')) {
    const columns = (await client.execute('PRAGMA table_info("Message")')).rows;
    const body = columns.find(row => String(row.name) === "body");
    if (String(body?.dflt_value ?? "").replaceAll("\"", "'") !== "''") return "absent";
    const expectedColumns = [
      ["id", "INTEGER", 1, null, 1], ["applicationId", "INTEGER", 1, null, 0],
      ["senderId", "INTEGER", 1, null, 0], ["body", "TEXT", 1, "''", 0],
      ["createdAt", "DATETIME", 1, "CURRENT_TIMESTAMP", 0], ["readAt", "DATETIME", 0, null, 0],
    ];
    const actualColumns = columns.map(row => [String(row.name), String(row.type), Number(row.notnull), row.dflt_value === null ? null : String(row.dflt_value).replaceAll("\"", "'"), Number(row.pk)]);
    if (JSON.stringify(actualColumns) !== JSON.stringify(expectedColumns)) return "partial";
    const foreignKeys = (await client.execute('PRAGMA foreign_key_list("Message")')).rows.map(row => [String(row.from), String(row.table), String(row.to), String(row.on_update), String(row.on_delete)]).sort();
    const expectedForeignKeys = [["applicationId", "Application", "id", "CASCADE", "CASCADE"], ["senderId", "User", "id", "CASCADE", "CASCADE"]].sort();
    if (JSON.stringify(foreignKeys) !== JSON.stringify(expectedForeignKeys)) return "partial";
    const index = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'Message_applicationId_id_idx'");
    const indexColumns = (await client.execute('PRAGMA index_info("Message_applicationId_id_idx")')).rows.map(row => String(row.name));
    const temporary = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'new_Message'");
    const sequence = await client.execute("SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'Message'), 0) AS seq, COALESCE((SELECT MAX(id) FROM Message), 0) AS maxId");
    return index.rows.length === 1 && JSON.stringify(indexColumns) === JSON.stringify(["applicationId", "id"]) && temporary.rows.length === 0 && Number(sequence.rows[0].seq) >= Number(sequence.rows[0].maxId) ? "complete" : "partial";
  }
  if (!checks.length && sql.includes('DROP TRIGGER IF EXISTS "EngagementContract_locked_immutable"')) {
    const current = await client.execute("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND name = 'EngagementContract_locked_immutable'");
    if (current.rows.length !== 1) return "absent";
    const normalize = value => String(value).replaceAll(/\s+/g, " ").replaceAll('"', "").trim().replace(/;$/, "").toLowerCase();
    const expectedDefinition = sql.match(/CREATE TRIGGER\s+"EngagementContract_locked_immutable"[\s\S]*?\bEND;/i)?.[0];
    assert.ok(expectedDefinition, "définition finale du trigger introuvable dans la migration");
    return normalize(current.rows[0].sql) === normalize(expectedDefinition) ? "complete" : "partial";
  }
  if (!checks.length) return "indeterminate";
  if (checks.every(Boolean)) return "complete";
  if (checks.every(value => !value)) return "absent";
  return "partial";
}

async function reconnect() {
  client.close();
  client = newClient();
  await client.execute("SELECT 1");
}

try {
  const before = await tableNames();
  if (!before.has("_prisma_migrations")) {
    assert.equal([...before].filter(name => !name.startsWith("sqlite_")).length, 0, "base distante non vide sans registre Prisma: migration automatique refusée");
    await client.executeMultiple(`CREATE TABLE "_prisma_migrations" (
      "id" TEXT PRIMARY KEY NOT NULL, "checksum" TEXT NOT NULL, "finished_at" DATETIME,
      "migration_name" TEXT NOT NULL, "logs" TEXT, "rolled_back_at" DATETIME,
      "started_at" DATETIME NOT NULL DEFAULT current_timestamp, "applied_steps_count" INTEGER NOT NULL DEFAULT 0
    );`);
  }
  const registry = (await client.execute("SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at, migration_name")).rows;
  const successful = registry.filter(row => row.finished_at !== null && row.rolled_back_at === null);
  assert.equal(new Set(successful.map(row => String(row.migration_name))).size, successful.length, "registre Prisma dupliqué");
  const applied = new Set(successful.map(row => String(row.migration_name)));
  const unknown = [...applied].filter(name => !names.includes(name));
  assert.deepEqual(unknown, [], "la base distante contient des migrations inconnues");
  assert.deepEqual([...applied], names.slice(0, applied.size), "les migrations distantes ne forment pas un préfixe ordonné");
  const sqlByName = new Map(await Promise.all(names.map(async name => [name, await readFile(join(root, name, "migration.sql"), "utf8")])));
  for (const row of successful) {
    const migrationName = String(row.migration_name);
    const sql = sqlByName.get(migrationName);
    assert.equal(String(row.checksum), checksum(sql), `checksum divergent: ${row.migration_name}`);
    const laterSql = names.slice(names.indexOf(migrationName) + 1, applied.size).map(name => sqlByName.get(name)).join("\n");
    const superseded = new Set();
    for (const artifact of expectedArtifacts(sql).objects) {
      const escaped = artifact.name.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const dropped = new RegExp(`DROP\\s+${artifact.type}\\s+(?:IF\\s+EXISTS\\s+)?[\"\x60]${escaped}[\"\x60]`, "i").test(laterSql);
      const recreated = new RegExp(`CREATE\\s+(?:UNIQUE\\s+)?${artifact.type}\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?[\"\x60]${escaped}[\"\x60]`, "i").test(laterSql);
      if (dropped && !recreated) superseded.add(artifactKey(artifact));
    }
    assert.equal(await artifactState(sql, superseded), "complete", `schéma divergent pour la migration enregistrée: ${row.migration_name}`);
  }
  const artifactsFromEarlierMigrations = new Set();
  for (const name of names) {
    const sql = await readFile(join(root, name, "migration.sql"), "utf8");
    const artifacts = expectedArtifacts(sql);
    if (applied.has(name)) {
      for (const artifact of [...artifacts.objects, ...artifacts.columns]) artifactsFromEarlierMigrations.add(artifactKey(artifact));
      continue;
    }
    const initialState = await artifactState(sql, artifactsFromEarlierMigrations);
    const id = randomUUID(), digest = checksum(sql);
    if (initialState === "complete") {
      await client.execute({ sql: "INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count) VALUES (?, ?, CURRENT_TIMESTAMP, ?, 1)", args: [id, digest, name] });
      applied.add(name);
      for (const artifact of [...artifacts.objects, ...artifacts.columns]) artifactsFromEarlierMigrations.add(artifactKey(artifact));
      continue;
    }
    assert.equal(initialState, "absent", `migration non enregistrée mais schéma ${initialState}: ${name}`);
    const migrationAndRegistry = `${sql}\nINSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count) VALUES (${sqlLiteral(id)}, ${sqlLiteral(digest)}, CURRENT_TIMESTAMP, ${sqlLiteral(name)}, 1);`;
    let completed = false;
    for (let attempt = 1; attempt <= 3 && !completed; attempt++) {
      try {
        await client.executeMultiple(migrationAndRegistry);
        completed = true;
      } catch (error) {
        await reconnect();
        const recorded = await client.execute({ sql: "SELECT checksum FROM _prisma_migrations WHERE migration_name = ? AND finished_at IS NOT NULL AND rolled_back_at IS NULL", args: [name] });
        if (recorded.rows.length) {
          assert.equal(String(recorded.rows[0].checksum), digest, `checksum après interruption: ${name}`);
          assert.equal(await artifactState(sql, artifactsFromEarlierMigrations), "complete", `registre présent mais schéma incomplet: ${name}`);
          completed = true;
        } else {
          const state = await artifactState(sql, artifactsFromEarlierMigrations);
          assert.equal(state, "absent", `interruption avec schéma ${state} sans registre: ${name}`);
          if (attempt === 3) throw error;
        }
      }
    }
    for (const artifact of [...artifacts.objects, ...artifacts.columns]) artifactsFromEarlierMigrations.add(artifactKey(artifact));
  }

  const adapter = new PrismaLibSQL({ url, authToken, fetch: timedFetch, concurrency: 1 });
  const db = new PrismaClient({ adapter });
  const marker = `turso-staging-${randomUUID()}@example.invalid`;
  try {
    await assert.rejects(db.$transaction(async tx => {
      await tx.user.create({ data: { name: "Fixture", firstName: "Turso", email: marker, password: "not-a-real-password" } });
      throw new Error("ROLLBACK_PROBE");
    }), /ROLLBACK_PROBE/);
    assert.equal(await db.user.count({ where: { email: marker } }), 0, "rollback distant");

    await db.$executeRawUnsafe("CREATE TABLE IF NOT EXISTS _QuickJobTursoProbe (id INTEGER PRIMARY KEY, payload BLOB NOT NULL UNIQUE, parentId INTEGER, FOREIGN KEY(parentId) REFERENCES User(id))");
    const bytes = Uint8Array.from([0, 1, 127, 128, 254, 255]);
    await db.$executeRaw`INSERT INTO _QuickJobTursoProbe (id, payload) VALUES (${1}, ${bytes})`;
    const rows = await db.$queryRaw`SELECT payload FROM _QuickJobTursoProbe WHERE id = ${1}`;
    assert.deepEqual(Buffer.from(rows[0].payload), Buffer.from(bytes), "Bytes exacts");
    await assert.rejects(db.$executeRaw`INSERT INTO _QuickJobTursoProbe (id, payload) VALUES (${2}, ${bytes})`);
    await assert.rejects(db.$executeRaw`INSERT INTO _QuickJobTursoProbe (id, payload, parentId) VALUES (${3}, ${Uint8Array.from([9])}, ${-1})`);
    await db.$executeRawUnsafe("DROP TABLE _QuickJobTursoProbe");
  } finally {
    await db.$disconnect();
  }

  const triggers = new Set((await client.execute("SELECT name FROM sqlite_master WHERE type = 'trigger'")).rows.map(row => String(row.name)));
  for (const name of requiredTriggers) assert.ok(triggers.has(name), `trigger manquant: ${name}`);
  const appliedCount = Number((await client.execute("SELECT COUNT(*) AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL")).rows[0].count);
  assert.equal(appliedCount, names.length, "toutes les migrations doivent être appliquées");
  console.log(`Turso staging validé: ${appliedCount} migrations, connexion, transaction/rollback, contraintes, Bytes et ${requiredTriggers.length} triggers.`);
} finally {
  client.close();
}
