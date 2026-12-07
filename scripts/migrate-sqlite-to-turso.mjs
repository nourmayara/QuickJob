import assert from "node:assert/strict";
import { createHash, timingSafeEqual } from "node:crypto";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { DatabaseSync } from "node:sqlite";
import nextEnv from "@next/env";
import { createClient } from "@libsql/client";

nextEnv.loadEnvConfig(process.cwd());

const DEFAULT_SOURCE = "E:\\NextJs\\QuickJob-backups\\before-turso-20261207-131348.db";
const EXCLUDED = new Set(["Session", "ContractSignatureNonce", "_prisma_migrations"]);
const MERGED = new Set(["Category", "FinancialSettings"]);
const REQUIRED_TRIGGERS = new Set([
  "EngagementContract_locked_immutable",
  "ContractSignature_no_update",
  "ContractSignature_no_delete",
  "ContractAuditEvent_no_update",
  "ContractAuditEvent_no_delete",
]);
const WRITE_CONFIRMATION = "IMPORTER-QUICKJOB-VERS-TURSO";

function parseArguments(argv) {
  const options = { source: DEFAULT_SOURCE, dryRun: true, confirmation: null };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--source") options.source = argv[++index];
    else if (argument === "--apply") options.dryRun = false;
    else if (argument === "--dry-run") options.dryRun = true;
    else if (argument === "--confirm") options.confirmation = argv[++index];
    else throw new Error(`Argument inconnu: ${argument}`);
  }
  assert.ok(options.source, "--source requiert un chemin");
  if (!options.dryRun) assert.equal(options.confirmation, WRITE_CONFIRMATION, `L'import réel exige --confirm ${WRITE_CONFIRMATION}`);
  return options;
}

function quoteIdentifier(identifier) {
  assert.match(identifier, /^[A-Za-z_][A-Za-z0-9_]*$/, `identifiant SQLite refusé: ${identifier}`);
  return `"${identifier}"`;
}

function toNumber(value, label) {
  const number = Number(value);
  assert.ok(Number.isSafeInteger(number), `${label}: entier hors plage sûre`);
  return number;
}

function normalizeValue(value) {
  if (value === null) return { type: "null", value: null };
  if (value instanceof ArrayBuffer || value instanceof Uint8Array || Buffer.isBuffer(value)) return { type: "blob", value: Buffer.from(value).toString("base64") };
  if (typeof value === "bigint") return { type: "integer", value: value.toString() };
  if (typeof value === "number") return { type: Number.isInteger(value) ? "integer" : "real", value: Object.is(value, -0) ? "-0" : String(value) };
  return { type: "text", value: String(value) };
}

function rowFingerprint(columns, row) {
  const hash = createHash("sha256");
  for (const column of columns) {
    const encoded = JSON.stringify([column, normalizeValue(row[column])]);
    hash.update(String(Buffer.byteLength(encoded))).update(":").update(encoded);
  }
  return hash.digest("hex");
}

function sameRow(columns, left, right) {
  const a = Buffer.from(rowFingerprint(columns, left), "hex");
  const b = Buffer.from(rowFingerprint(columns, right), "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function differingColumns(columns, left, right) {
  return columns.filter(column => JSON.stringify(normalizeValue(left[column])) !== JSON.stringify(normalizeValue(right[column])));
}

function sourceSchema(database) {
  const tableRows = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
  const tables = new Map();
  for (const { name: rawName } of tableRows) {
    const name = String(rawName);
    const quoted = quoteIdentifier(name);
    const columns = database.prepare(`PRAGMA table_info(${quoted})`).all();
    const foreignKeys = database.prepare(`PRAGMA foreign_key_list(${quoted})`).all();
    const primaryKey = columns.filter(column => Number(column.pk) > 0).sort((a, b) => Number(a.pk) - Number(b.pk)).map(column => String(column.name));
    assert.ok(primaryKey.length > 0 || EXCLUDED.has(name), `${name}: table copiée sans clé primaire déterministe`);
    tables.set(name, {
      name,
      columns: columns.map(column => String(column.name)),
      primaryKey,
      foreignKeys: foreignKeys.map(key => ({ from: String(key.from), table: String(key.table), to: String(key.to) })),
      rows: EXCLUDED.has(name) ? [] : database.prepare(`SELECT * FROM ${quoted}`).all(),
    });
  }
  return tables;
}

function dependencyOrder(tables) {
  const included = new Set([...tables.keys()].filter(name => !EXCLUDED.has(name)));
  const pending = new Map();
  for (const name of included) pending.set(name, new Set(tables.get(name).foreignKeys.map(key => key.table).filter(parent => included.has(parent) && parent !== name)));
  const order = [];
  while (pending.size) {
    const ready = [...pending].filter(([, dependencies]) => [...dependencies].every(name => order.includes(name))).map(([name]) => name).sort();
    assert.ok(ready.length, `cycle de dépendances FK non pris en charge: ${[...pending.keys()].join(", ")}`);
    for (const name of ready) { order.push(name); pending.delete(name); }
  }
  return order;
}

async function remoteSchema(client) {
  const names = (await client.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")).rows.map(row => String(row.name));
  const tables = new Map();
  for (const name of names) {
    const columns = (await client.execute(`PRAGMA table_info(${quoteIdentifier(name)})`)).rows;
    tables.set(name, columns.map(column => String(column.name)));
  }
  return tables;
}

async function remoteRows(executor, table) {
  const order = table.primaryKey.length ? ` ORDER BY ${table.primaryKey.map(quoteIdentifier).join(", ")}` : "";
  return (await executor.execute(`SELECT * FROM ${quoteIdentifier(table.name)}${order}`)).rows;
}

function primaryKeyWhere(table, row) {
  assert.ok(table.primaryKey.length, `${table.name}: clé primaire absente`);
  return {
    sql: table.primaryKey.map(column => `${quoteIdentifier(column)} = ?`).join(" AND "),
    args: table.primaryKey.map(column => row[column]),
  };
}

async function verifyStorage(database) {
  const base = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const secret = process.env.SUPABASE_SECRET_KEY;
  assert.ok(base && secret, "SUPABASE_URL et SUPABASE_SECRET_KEY sont requis pour vérifier les fichiers");
  const headers = { apikey: secret, Authorization: `Bearer ${secret}` };
  const checks = [];
  const download = async (bucket, objectPath) => {
    assert.ok(objectPath && !objectPath.includes("..") && !objectPath.startsWith("/"), `chemin Supabase invalide: ${bucket}`);
    const encoded = objectPath.split("/").map(encodeURIComponent).join("/");
    const response = await fetch(`${base}/storage/v1/object/authenticated/${bucket}/${encoded}`, { headers, cache: "no-store" });
    assert.equal(response.status, 200, `${bucket}/${objectPath}: objet Supabase inaccessible (${response.status})`);
    return Buffer.from(await response.arrayBuffer());
  };

  if (database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='MessageAttachment'").get()) {
    for (const row of database.prepare('SELECT id, storageKey, size FROM "MessageAttachment" WHERE storageKey IS NOT NULL ORDER BY id').all()) {
      const bytes = await download("attachments", String(row.storageKey));
      assert.equal(bytes.length, Number(row.size), `pièce jointe ${row.id}: taille divergente`);
      const localPath = path.join(process.cwd(), ".data", "message-uploads", String(row.storageKey));
      const localBytes = await readFile(localPath);
      assert.ok(sameBytes(bytes, localBytes), `pièce jointe ${row.id}: Supabase diffère du fichier local`);
      checks.push({ kind: "attachment", id: String(row.id), sha256: createHash("sha256").update(bytes).digest("hex") });
    }
  }
  if (database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='EngagementContract'").get()) {
    const contracts = database.prepare('SELECT reference, signedPdfData, signedPdfHash FROM "EngagementContract" WHERE signedPdfHash IS NOT NULL ORDER BY reference').all();
    for (const row of contracts) {
      const expected = String(row.signedPdfHash);
      const bytes = await download("contracts", `${row.reference}/${expected}.pdf`);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, `PDF signé ${row.reference}: SHA256 divergent`);
      if (row.signedPdfData !== null) assert.ok(sameBytes(bytes, row.signedPdfData), `PDF signé ${row.reference}: Supabase diffère du BLOB local`);
      checks.push({ kind: "signed-pdf", id: String(row.reference), sha256: expected });
    }
  }
  if (database.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='ContractSignature'").get()) {
    const signatures = database.prepare('SELECT contractReference, signatureData, signatureHash FROM "ContractSignature" ORDER BY contractReference').all();
    for (const row of signatures) {
      const expected = String(row.signatureHash);
      const bytes = await download("signatures", `${row.contractReference}/${expected}.png`);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), expected, `signature ${row.contractReference}: SHA256 divergent`);
      assert.ok(sameBytes(bytes, row.signatureData), `signature ${row.contractReference}: Supabase diffère du BLOB local`);
      checks.push({ kind: "signature", id: String(row.contractReference), sha256: expected });
    }
  }
  return checks;
}

function sameBytes(left, right) {
  const a = Buffer.from(left), b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function buildPlan(client, tables, order) {
  const plan = [];
  for (const name of order) {
    const table = tables.get(name);
    const targetRows = await remoteRows(client, table);
    if (!MERGED.has(name)) {
      assert.equal(targetRows.length, 0, `${name}: la cible contient déjà ${targetRows.length} ligne(s), import refusé`);
      plan.push({ table, insertRows: table.rows, preservedRows: [] });
      continue;
    }
    const preservedRows = [], updateRows = [], insertRows = [];
    for (const sourceRow of table.rows) {
      const key = primaryKeyWhere(table, sourceRow);
      const result = await client.execute({ sql: `SELECT * FROM ${quoteIdentifier(name)} WHERE ${key.sql}`, args: key.args });
      if (!result.rows.length) insertRows.push(sourceRow);
      else {
        assert.equal(result.rows.length, 1, `${name}: clé primaire distante dupliquée`);
        if (sameRow(table.columns, sourceRow, result.rows[0])) preservedRows.push(sourceRow);
        else updateRows.push({ row: sourceRow, differingColumns: differingColumns(table.columns, sourceRow, result.rows[0]) });
      }
    }
    assert.equal(targetRows.length, preservedRows.length + updateRows.length, `${name}: la cible contient une ligne dont la clé primaire n'existe pas dans la source`);
    plan.push({ table, insertRows, updateRows, preservedRows });
  }
  return plan;
}

function desiredSequences(database, tables, order) {
  const localSequences = new Map(database.prepare("SELECT name, seq FROM sqlite_sequence").all().map(row => [String(row.name), toNumber(row.seq, `séquence ${row.name}`)]));
  const result = [];
  for (const name of order) {
    const table = tables.get(name);
    if (table.primaryKey.length !== 1) continue;
    const primaryColumn = table.primaryKey[0];
    const values = table.rows.map(row => row[primaryColumn]).filter(value => typeof value === "number" || typeof value === "bigint").map(value => toNumber(value, `${name}.${primaryColumn}`));
    if (!values.length && !localSequences.has(name)) continue;
    result.push({ name, seq: Math.max(localSequences.get(name) ?? 0, ...values, 0) });
  }
  return result;
}

async function insertPlan(transaction, plan, sequences) {
  for (const { table, insertRows, updateRows = [] } of plan) {
    const columns = table.columns;
    if (insertRows.length) {
      const sql = `INSERT INTO ${quoteIdentifier(table.name)} (${columns.map(quoteIdentifier).join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`;
      for (const row of insertRows) await transaction.execute({ sql, args: columns.map(column => row[column]) });
    }
    const updatedColumns = columns.filter(column => !table.primaryKey.includes(column));
    if (updateRows.length) {
      assert.ok(updatedColumns.length, `${table.name}: aucune colonne à synchroniser`);
      const updateSql = `UPDATE ${quoteIdentifier(table.name)} SET ${updatedColumns.map(column => `${quoteIdentifier(column)} = ?`).join(", ")} WHERE ${table.primaryKey.map(column => `${quoteIdentifier(column)} = ?`).join(" AND ")}`;
      for (const { row } of updateRows) {
        const result = await transaction.execute({ sql: updateSql, args: [...updatedColumns.map(column => row[column]), ...table.primaryKey.map(column => row[column])] });
        assert.equal(result.rowsAffected, 1, `${table.name}: mise à jour de fusion non déterministe`);
      }
    }
  }
  for (const { name, seq } of sequences) {
    await transaction.execute({ sql: "DELETE FROM sqlite_sequence WHERE name = ?", args: [name] });
    await transaction.execute({ sql: "INSERT INTO sqlite_sequence(name, seq) VALUES (?, ?)", args: [name, seq] });
  }
}

async function verifyImported(executor, tables, order, sequences) {
  for (const name of order) {
    const table = tables.get(name);
    const targetRows = await remoteRows(executor, table);
    assert.equal(targetRows.length, table.rows.length, `${name}: nombre de lignes divergent après import`);
    const targetByKey = new Map(targetRows.map(row => [JSON.stringify(table.primaryKey.map(column => normalizeValue(row[column]))), row]));
    for (const sourceRow of table.rows) {
      const key = JSON.stringify(table.primaryKey.map(column => normalizeValue(sourceRow[column])));
      assert.ok(targetByKey.has(key), `${name}: ligne absente après import`);
      assert.ok(sameRow(table.columns, sourceRow, targetByKey.get(key)), `${name}: contenu divergent après import`);
    }
  }
  const violations = await executor.execute("PRAGMA foreign_key_check");
  assert.equal(violations.rows.length, 0, "violations de clés étrangères après import");
  for (const expected of sequences) {
    const result = await executor.execute({ sql: "SELECT seq FROM sqlite_sequence WHERE name = ?", args: [expected.name] });
    assert.equal(result.rows.length, 1, `${expected.name}: séquence absente`);
    assert.ok(toNumber(result.rows[0].seq, `séquence distante ${expected.name}`) >= expected.seq, `${expected.name}: séquence distante insuffisante`);
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const sourcePath = path.resolve(options.source);
  await access(sourcePath);
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  assert.match(url ?? "", /^libsql:\/\//, "TURSO_DATABASE_URL distante requise");
  assert.ok(authToken, "TURSO_AUTH_TOKEN requis");

  const database = new DatabaseSync(sourcePath, { readOnly: true, enableForeignKeyConstraints: true });
  const client = createClient({ url, authToken, concurrency: 1 });
  try {
    assert.equal(database.prepare("PRAGMA query_only").get().query_only, 0, "lecture du mode SQLite impossible");
    const integrity = database.prepare("PRAGMA integrity_check").all();
    assert.deepEqual(integrity.map(row => String(row.integrity_check)), ["ok"], "intégrité SQLite locale invalide");
    assert.equal(database.prepare("PRAGMA foreign_key_check").all().length, 0, "clés étrangères locales invalides");

    const tables = sourceSchema(database);
    for (const excluded of EXCLUDED) assert.ok(tables.has(excluded), `table exclue attendue absente: ${excluded}`);
    const order = dependencyOrder(tables);
    const targetSchema = await remoteSchema(client);
    for (const name of order) {
      assert.ok(targetSchema.has(name), `${name}: table absente de Turso`);
      assert.deepEqual(targetSchema.get(name), tables.get(name).columns, `${name}: colonnes SQLite/Turso divergentes`);
    }
    const triggerNames = new Set((await client.execute("SELECT name FROM sqlite_master WHERE type = 'trigger'")).rows.map(row => String(row.name)));
    for (const trigger of REQUIRED_TRIGGERS) assert.ok(triggerNames.has(trigger), `trigger Turso manquant: ${trigger}`);
    const migrations = await client.execute("SELECT COUNT(*) AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL");
    assert.equal(toNumber(migrations.rows[0].count, "migrations Turso"), 31, "Turso ne contient pas exactement 31 migrations réussies");

    const plan = await buildPlan(client, tables, order);
    const sequences = desiredSequences(database, tables, order);
    const storageChecks = await verifyStorage(database);
    const copiedRows = plan.reduce((total, item) => total + item.insertRows.length, 0);
    const preservedRows = plan.reduce((total, item) => total + item.preservedRows.length, 0);
    const updatedRows = plan.reduce((total, item) => total + (item.updateRows?.length ?? 0), 0);

    if (!options.dryRun) {
      const transaction = await client.transaction("write");
      try {
        await insertPlan(transaction, plan, sequences);
        await verifyImported(transaction, tables, order, sequences);
        await transaction.commit();
      } catch (error) {
        await transaction.rollback().catch(() => undefined);
        throw error;
      }
    }

    console.log(JSON.stringify({
      status: "PASS",
      mode: options.dryRun ? "DRY_RUN" : "APPLY",
      source: sourcePath,
      localDatabaseModified: false,
      remoteDatabaseModified: !options.dryRun,
      tablesPlanned: order.length,
      rowsToInsert: copiedRows,
      existingIdenticalRowsPreserved: preservedRows,
      existingRowsToSynchronize: updatedRows,
      excludedTables: [...EXCLUDED],
      dependencyOrder: order,
      sequences,
      storageChecks: storageChecks.map(({ kind, id, sha256 }) => ({ kind, id, sha256 })),
    }, null, 2));
  } finally {
    client.close();
    database.close();
  }
}

main().catch(error => {
  console.error(JSON.stringify({ status: "FAIL", mode: process.argv.includes("--apply") ? "APPLY" : "DRY_RUN", error: error instanceof Error ? error.message : String(error) }, null, 2));
  process.exitCode = 1;
});
