import assert from "node:assert/strict";
import { copyFile, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { PNG } from "pngjs";
import { PrismaClient } from "@prisma/client";
import { signToken } from "../src/lib/token.ts";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

const database = `prisma/quickjob-signatures-${randomUUID()}.db`;
await copyFile("prisma/dev.db", database);
const url = `file:${database.replace("prisma/", "./")}`;
const port = 3188, base = `http://127.0.0.1:${port}`;
const env = { ...process.env, DATABASE_URL: url, NODE_ENV: "production", QUICKJOB_ISOLATED_TEST_DB: "1", QUICKJOB_TEST_FAULTS: "isolated-signature-tests", JWT_SECRET: process.env.JWT_SECRET || "quickjob-test-secret-that-is-at-least-32-bytes" };
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--webpack", "-p", String(port)], { env, stdio: ["ignore", "pipe", "pipe"] });
const startupLogs = [];
for (const stream of [server.stdout, server.stderr]) stream.on("data", chunk => { startupLogs.push(String(chunk)); if (startupLogs.length > 40) startupLogs.shift(); });
let db;
async function wait() {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) break;
    try { const response = await fetch(base); if (response.status < 500) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`Serveur de test indisponible.\n${startupLogs.join("").slice(-6000)}`);
}
const prefix = randomUUID();
const testReferences = [];
async function actor(role) {
  const user = await db.user.create({ data: { name: role, firstName: "Test", email: `${prefix}-${role}-${randomUUID()}@example.invalid`, password: "fixture", role, ...(role === "RECRUTEUR" ? { recruiterVerification: { create: { status: "APPROUVE" } } } : {}) } });
  const session = await db.session.create({ data: { id: randomUUID(), userId: user.id, expiresAt: new Date(Date.now() + 600_000) } });
  return { id: user.id, cookie: `session=${await signToken(user.id, session.id)}` };
}
async function call(path, actor, method = "GET", body, origin = base, headers = {}) {
  return fetch(base + path, { method, headers: { Cookie: actor.cookie, Origin: origin, "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}
function signaturePng() {
  const png = new PNG({ width: 500, height: 180, colorType: 6 });
  for (let x = 50; x < 440; x++) for (let dy = -3; dy <= 3; dy++) {
    const y = Math.round(90 + Math.sin(x / 21) * 42 + dy), i = (y * png.width + x) * 4;
    png.data[i] = 18; png.data[i + 1] = 63; png.data[i + 2] = 134; png.data[i + 3] = 255;
  }
  return `data:image/png;base64,${PNG.sync.write(png).toString("base64")}`;
}
let missionDay = 20;
async function createEngagement(recruiter, worker, suffix) {
  const mission = await db.mission.create({ data: { recruiterId: recruiter.id, title: `Signature ${suffix}`, description: "Mission contractuelle de test.", city: "Tunis", address: "Centre", date: new Date(`2090-12-${missionDay++}T00:00:00Z`), startTime: "09:00", endTime: "12:00", pay: 40, capacity: 1 } });
  const application = await db.application.create({ data: { missionId: mission.id, workerId: worker.id } });
  const accepted = await call(`/api/applications/${application.id}`, recruiter, "PATCH", { status: "ACCEPTED" });
  assert.equal(accepted.status, 200, await accepted.text());
  const engagement = await db.engagement.findUniqueOrThrow({ where: { applicationId: application.id }, include: { contracts: true } });
  testReferences.push(...engagement.contracts.map(item => item.reference));
  return engagement;
}
async function proof(contract, actor) { const response = await call(`/api/finance/contracts/${contract.reference}`, actor); assert.equal(response.status, 200); return response.json(); }
async function sign(contract, actor, overrides = {}) {
  const view = await proof(contract, actor);
  return call(`/api/finance/contracts/${contract.reference}`, actor, "POST", { nonce: view.nonce, contentHash: view.contentHash, consentAccepted: true, consentVersion: view.consentVersion, signatureDataUrl: signaturePng(), ...overrides });
}
try {
  await wait();
  db = new PrismaClient({ datasources: { db: { url } } });
  const recruiter = await actor("RECRUTEUR"), worker = await actor("TRAVAILLEUR"), outsider = await actor("TRAVAILLEUR");
  const first = await createEngagement(recruiter, worker, "ordre-travailleur");
  assert.equal(first.contracts.length, 2); assert.ok(first.contracts.every(item => item.contentHash && item.contractMode === "ELECTRONIC"));
  const workerContract = first.contracts.find(item => item.party === "TRAVAILLEUR"), recruiterContract = first.contracts.find(item => item.party === "RECRUTEUR");
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}`, outsider)).status, 404, "IDOR bloqué");
  const workerView = await proof(workerContract, worker);
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}`, worker, "POST", { nonce: workerView.nonce, contentHash: workerView.contentHash, consentAccepted: true, consentVersion: workerView.consentVersion, signatureDataUrl: "data:image/png;base64," })).status, 400, "image vide refusée");
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}`, worker, "POST", { nonce: workerView.nonce, contentHash: workerView.contentHash, consentAccepted: false, consentVersion: workerView.consentVersion, signatureDataUrl: signaturePng() })).status, 400, "consentement requis");
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}`, worker, "POST", { nonce: workerView.nonce, contentHash: workerView.contentHash, consentAccepted: true, consentVersion: workerView.consentVersion, signatureDataUrl: signaturePng() }, "https://evil.invalid")).status, 403, "CSRF bloqué");
  const workerPayload = { nonce: workerView.nonce, contentHash: workerView.contentHash, consentAccepted: true, consentVersion: workerView.consentVersion, signatureDataUrl: signaturePng() };
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}`, worker, "POST", workerPayload)).status, 200);
  assert.equal((await db.engagement.findUniqueOrThrow({ where: { id: first.id } })).status, "AWAITING_CONTRACTS");
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}`, worker, "POST", workerPayload)).status, 409, "double signature et rejeu refusés");
  assert.equal((await sign(recruiterContract, recruiter)).status, 200);
  assert.equal((await db.engagement.findUniqueOrThrow({ where: { id: first.id } })).status, "CONFIRMED");
  const signed = await db.engagementContract.findUniqueOrThrow({ where: { reference: workerContract.reference }, include: { signature: true } });
  assert.ok(signed.lockedAt && signed.signedPdfData && signed.signedPdfHash && signed.signature);
  const pdfResponse = await call(`/api/finance/contracts/${workerContract.reference}?format=pdf`, worker); assert.equal(pdfResponse.status, 200); assert.match(Buffer.from(await pdfResponse.arrayBuffer()).toString("latin1"), /\/Signature 6 0 R/);
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}?artifact=signature`, outsider)).status, 404);
  const storageFailure = await createEngagement(recruiter, worker, "panne-stockage"), failedContract = storageFailure.contracts.find(item => item.party === "TRAVAILLEUR"), failedView = await proof(failedContract, worker), failedPng = signaturePng();
  const failedPayload = { nonce: failedView.nonce, contentHash: failedView.contentHash, consentAccepted: true, consentVersion: failedView.consentVersion, signatureDataUrl: failedPng };
  assert.equal((await call(`/api/finance/contracts/${failedContract.reference}`, worker, "POST", failedPayload, base, { "x-quickjob-test-fault": "storage-upload" })).status, 500, "panne upload propagée");
  const failedStored = await db.engagementContract.findUniqueOrThrow({ where: { reference: failedContract.reference }, include: { signature: true } });
  assert.ok(!failedStored.signature && !failedStored.acceptedAt && !failedStored.signedPdfData && (await db.engagement.findUniqueOrThrow({ where: { id: storageFailure.id } })).status === "AWAITING_CONTRACTS", "rollback stockage complet");
  const inputBytes = Buffer.from(failedPng.split(",")[1], "base64"), normalizedBytes = PNG.sync.write(PNG.sync.read(inputBytes), { colorType: 6, inputColorType: 6, bitDepth: 8, inputHasAlpha: true });
  const failedHash = createHash("sha256").update(normalizedBytes).digest("hex"), storageHeaders = { apikey: process.env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}` };
  const storedSignatureUrl = (reference, hash) => `${process.env.SUPABASE_URL}/storage/v1/object/authenticated/signatures/${encodeURIComponent(reference)}/${encodeURIComponent(hash)}.png`;
  const authenticationProbe = await fetch(storedSignatureUrl(workerContract.reference, signed.signature.signatureHash), { headers: storageHeaders });
  assert.equal(authenticationProbe.status, 200, "authentification Supabase et chemin d'une preuve valide");
  const cleanupProbe = await fetch(storedSignatureUrl(failedContract.reference, failedHash), { headers: storageHeaders });
  const cleanupBody = await cleanupProbe.text();
  let cleanupError;
  try { cleanupError = JSON.parse(cleanupBody); } catch { cleanupError = null; }
  const strictlyMissing = cleanupProbe.status === 404 || cleanupProbe.status === 400 &&
    String(cleanupError?.statusCode) === "404" && cleanupError?.error === "not_found" && cleanupError?.message === "Object not found";
  assert.ok(strictlyMissing, `objet compensatoire encore présent ou réponse inattendue: HTTP ${cleanupProbe.status}, ${cleanupBody.slice(0, 300)}`);
  assert.equal((await call(`/api/finance/contracts/${workerContract.reference}?format=pdf`, worker)).status, 200, "preuve valide antérieure conservée");
  await assert.rejects(db.engagementContract.update({ where: { reference: workerContract.reference }, data: { content: "altéré" } }), error => error?.code === "P2003");
  const second = await createEngagement(recruiter, worker, "ordre-recruteur");
  const secondRecruiter = second.contracts.find(item => item.party === "RECRUTEUR"), secondWorker = second.contracts.find(item => item.party === "TRAVAILLEUR");
  assert.equal((await sign(secondRecruiter, recruiter)).status, 200); assert.equal((await sign(secondWorker, worker)).status, 200);
  const cancelled = await createEngagement(recruiter, worker, "annulation");
  const cancelledContract = cancelled.contracts.find(item => item.party === "TRAVAILLEUR"), cancelledView = await proof(cancelledContract, worker);
  await db.engagement.update({ where: { id: cancelled.id }, data: { status: "CANCELLED" } });
  assert.equal((await call(`/api/finance/contracts/${cancelledContract.reference}`, worker, "POST", { nonce: cancelledView.nonce, contentHash: cancelledView.contentHash, consentAccepted: true, consentVersion: cancelledView.consentVersion, signatureDataUrl: signaturePng() })).status, 409);
  const expired = await createEngagement(recruiter, worker, "expiration");
  const expiredContract = expired.contracts.find(item => item.party === "TRAVAILLEUR"), expiredView = await proof(expiredContract, worker);
  await db.engagement.update({ where: { id: expired.id }, data: { startAt: new Date(Date.now() - 1000) } });
  assert.equal((await call(`/api/finance/contracts/${expiredContract.reference}`, worker, "POST", { nonce: expiredView.nonce, contentHash: expiredView.contentHash, consentAccepted: true, consentVersion: expiredView.consentVersion, signatureDataUrl: signaturePng() })).status, 409);
  assert.ok(await db.contractAuditEvent.count({ where: { eventType: "CONTRACT_SIGNED" } }) >= 4);
  console.log("Signature électronique : workflow, sécurité, intégrité, deux ordres et PDF vérifiés.");
} finally {
  if (db && process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY) {
    const artifacts = await db.engagementContract.findMany({ where: { reference: { in: testReferences } }, select: { reference: true, signedPdfHash: true, signature: { select: { signatureHash: true } } } });
    const headers = { apikey: process.env.SUPABASE_SECRET_KEY, Authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}` };
    for (const item of artifacts) {
      if (item.signedPdfHash) await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/contracts/${item.reference}/${item.signedPdfHash}.pdf`, { method: "DELETE", headers }).catch(() => undefined);
      if (item.signature) await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/signatures/${item.reference}/${item.signature.signatureHash}.png`, { method: "DELETE", headers }).catch(() => undefined);
    }
  }
  if (db) await db.$disconnect();
  if (server.exitCode === null) server.kill();
  if (server.exitCode === null) await new Promise(resolve => server.once("exit", resolve));
  await unlink(database).catch(() => {});
}
