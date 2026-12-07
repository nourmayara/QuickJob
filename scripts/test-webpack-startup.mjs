import assert from "node:assert/strict";
import { copyFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import envLoader from "@next/env";
envLoader.loadEnvConfig(process.cwd());
const database = `prisma/quickjob-webpack-${randomUUID()}.db`, port = 3188, base = `http://127.0.0.1:${port}`;
await copyFile("prisma/dev.db", database);
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "-p", String(port)], { env: { ...process.env, DATABASE_URL: `file:./${database.slice("prisma/".length)}`, QUICKJOB_ISOLATED_TEST_DB: "1" }, stdio: ["ignore", "pipe", "pipe"] });
const logs = [];
for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => { logs.push(String(chunk)); if (logs.length > 60) logs.shift(); });
try {
  let response;
  for (let attempt = 0; attempt < 120 && child.exitCode === null; attempt++) {
    try { response = await fetch(base); if (response.status < 500) break; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(response && response.status < 500, `Démarrage Webpack invalide.\n${logs.join("").slice(-8000)}`);
  console.log(`Webpack Next 16.5: GET / HTTP ${response.status} sur base isolée.`);
} finally {
  if (child.exitCode === null) child.kill();
  if (child.exitCode === null) await new Promise(resolve => child.once("exit", resolve));
  await unlink(database).catch(() => undefined);
}
