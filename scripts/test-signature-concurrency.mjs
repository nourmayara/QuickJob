import assert from "node:assert/strict";
import { copyFile, unlink } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { PNG } from "pngjs";
import { PrismaClient } from "@prisma/client";
import { signToken } from "../src/lib/token.ts";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const database = `prisma/quickjob-signature-race-${randomUUID()}.db`;
await copyFile("prisma/dev.db", database);
const url = `file:${database.replace("prisma/", "./")}`;
const port = 3191;
const base = `http://127.0.0.1:${port}`;
const env = { ...process.env, DATABASE_URL: url, NODE_ENV: "production", QUICKJOB_TEST_FAULTS: "isolated-signature-tests", JWT_SECRET: process.env.JWT_SECRET || "quickjob-test-secret-that-is-at-least-32-bytes" };
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], { env, stdio: ["ignore", "pipe", "pipe"] });
const db = new PrismaClient({ datasources: { db: { url } } });
const prefix = randomUUID();

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt++) {
    try { if ((await fetch(base)).status < 500) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Serveur de test indisponible");
}
async function actor(role) {
  const user = await db.user.create({ data: { name: role, firstName: "Race", email: `${prefix}-${role}-${randomUUID()}@example.invalid`, password: "fixture", role, ...(role === "RECRUTEUR" ? { recruiterVerification: { create: { status: "APPROUVE" } } } : {}) } });
  const session = await db.session.create({ data: { id: randomUUID(), userId: user.id, expiresAt: new Date(Date.now() + 3_600_000) } });
  return { id: user.id, cookie: `session=${await signToken(user.id, session.id)}` };
}
function call(path, actor, method = "GET", body) {
  return fetch(base + path, { method, headers: { Cookie: actor.cookie, Origin: base, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
}
function signaturePng() {
  const png = new PNG({ width: 500, height: 180, colorType: 6 });
  for (let x = 50; x < 440; x++) for (let dy = -3; dy <= 3; dy++) {
    const y = Math.round(90 + Math.sin(x / 21) * 42 + dy);
    const offset = (y * png.width + x) * 4;
    png.data[offset] = 18; png.data[offset + 1] = 63; png.data[offset + 2] = 134; png.data[offset + 3] = 255;
  }
  return `data:image/png;base64,${PNG.sync.write(png).toString("base64")}`;
}
let missionDay = 1;
async function createEngagement(recruiter, worker, label) {
  const day = String(missionDay++).padStart(2, "0");
  const mission = await db.mission.create({ data: { recruiterId: recruiter.id, title: `Race ${label}`, description: "Mission contractuelle concurrente.", city: "Tunis", address: "Centre", date: new Date(`2091-06-${day}T00:00:00Z`), startTime: "09:00", endTime: "12:00", pay: 40, capacity: 1 } });
  const application = await db.application.create({ data: { missionId: mission.id, workerId: worker.id } });
  const response = await call(`/api/applications/${application.id}`, recruiter, "PATCH", { status: "ACCEPTED" });
  assert.equal(response.status, 200, await response.text());
  return db.engagement.findUniqueOrThrow({ where: { applicationId: application.id }, include: { contracts: true } });
}
const contractFor = (engagement, party) => engagement.contracts.find(contract => contract.party === party);
async function payload(contract, actor) {
  const response = await call(`/api/finance/contracts/${contract.reference}`, actor);
  if (response.status !== 200) assert.fail(`consultation contrat: ${response.status} ${await response.text()}`);
  const view = await response.json();
  assert.ok(view.nonce);
  return { nonce: view.nonce, contentHash: view.contentHash, consentAccepted: true, consentVersion: view.consentVersion, signatureDataUrl: signaturePng() };
}
const sign = (contract, actor, body) => call(`/api/finance/contracts/${contract.reference}`, actor, "POST", body);
const faultSign = (contract, actor, body, fault) => fetch(base + `/api/finance/contracts/${contract.reference}`, { method: "POST", headers: { Cookie: actor.cookie, Origin: base, "Content-Type": "application/json", "x-quickjob-test-fault": fault }, body: JSON.stringify(body) });
const recruiterCancel = (engagement, recruiter) => call(`/api/finance/engagements/${engagement.id}`, recruiter, "POST", { action: "cancel" });
const workerCancel = (engagement, worker) => call(`/api/applications/${engagement.applicationId}`, worker, "PATCH", { status: "CANCELLED" });
async function assertInvariant(engagementId) {
  const row = await db.engagement.findUniqueOrThrow({ where: { id: engagementId }, include: { contracts: { include: { signature: true, auditEvents: true } }, payment: true } });
  assert.ok(row.contracts.every(contract => !contract.signature || (contract.acceptedAt && contract.lockedAt && contract.signedPdfData && contract.signedPdfHash)), "aucune signature partielle");
  assert.ok(row.contracts.every(contract => !contract.signature || createHash("sha256").update(contract.signedPdfData).digest("hex") === contract.signedPdfHash), "empreinte PDF cohérente");
  assert.ok(row.status !== "CONFIRMED" || row.contracts.every(contract => contract.signature || (contract.contractMode === "LEGACY_ACCEPTED" && contract.acceptedAt)), "deux contrats requis");
  assert.equal(row.payment, null, "aucun paiement parasite");
  if (row.status === "CANCELLED") assert.equal(row.checkedInAt, null, "aucun check-in annulé");
  return row;
}

try {
  await waitForServer();
  const recruiter = await actor("RECRUTEUR");
  const worker = await actor("TRAVAILLEUR");

  const s1 = await createEngagement(recruiter, worker, "worker-sign-recruiter-cancel");
  const s1c = contractFor(s1, "TRAVAILLEUR"), s1p = await payload(s1c, worker);
  const s1r = await Promise.all([sign(s1c, worker, s1p), recruiterCancel(s1, recruiter)]);
  assert.ok(s1r.every(response => [200, 409].includes(response.status)), `scénario 1: ${s1r.map(r => r.status)}`);
  assert.equal((await assertInvariant(s1.id)).status, "CANCELLED");

  const s2 = await createEngagement(recruiter, worker, "recruiter-sign-worker-cancel");
  const s2c = contractFor(s2, "RECRUTEUR"), s2p = await payload(s2c, recruiter);
  const s2r = await Promise.all([sign(s2c, recruiter, s2p), workerCancel(s2, worker)]);
  assert.ok(s2r.every(response => [200, 409].includes(response.status)), `scénario 2: ${s2r.map(r => r.status)}`);
  assert.equal((await assertInvariant(s2.id)).status, "CANCELLED");

  const s3 = await createEngagement(recruiter, worker, "second-sign-cancel");
  const s3w = contractFor(s3, "TRAVAILLEUR"), s3r = contractFor(s3, "RECRUTEUR");
  assert.equal((await sign(s3w, worker, await payload(s3w, worker))).status, 200);
  const s3results = await Promise.all([sign(s3r, recruiter, await payload(s3r, recruiter)), recruiterCancel(s3, recruiter)]);
  assert.ok(s3results.every(response => [200, 409].includes(response.status)), `scénario 3: ${s3results.map(r => r.status)}`);
  const s3state = await assertInvariant(s3.id);
  assert.equal(s3state.status, "CANCELLED");
  assert.ok(s3state.contracts.find(contract => contract.party === "TRAVAILLEUR").signature, "signature antérieure conservée");

  const s4 = await createEngagement(recruiter, worker, "both-sign");
  const s4w = contractFor(s4, "TRAVAILLEUR"), s4r = contractFor(s4, "RECRUTEUR");
  const s4results = await Promise.all([sign(s4w, worker, await payload(s4w, worker)), sign(s4r, recruiter, await payload(s4r, recruiter))]);
  assert.deepEqual(s4results.map(response => response.status).sort(), [200, 200]);
  assert.equal((await assertInvariant(s4.id)).status, "CONFIRMED");

  const s5 = await createEngagement(recruiter, worker, "same-contract");
  const s5c = contractFor(s5, "TRAVAILLEUR"), s5p = await payload(s5c, worker);
  const s5results = await Promise.all([sign(s5c, worker, s5p), sign(s5c, worker, s5p)]);
  assert.deepEqual(s5results.map(response => response.status).sort(), [200, 409]);
  assert.equal(await db.contractSignature.count({ where: { contractReference: s5c.reference } }), 1);
  await assertInvariant(s5.id);

  const s6 = await createEngagement(recruiter, worker, "expired-nonce");
  const s6c = contractFor(s6, "TRAVAILLEUR"), s6p = await payload(s6c, worker);
  await db.contractSignatureNonce.updateMany({ where: { contractReference: s6c.reference }, data: { expiresAt: new Date(Date.now() - 1) } });
  assert.equal((await sign(s6c, worker, s6p)).status, 409);
  assert.equal(await db.contractSignature.count({ where: { contractReference: s6c.reference } }), 0);

  const s7 = await createEngagement(recruiter, worker, "exact-start");
  const s7c = contractFor(s7, "TRAVAILLEUR"), s7p = await payload(s7c, worker);
  await db.engagement.update({ where: { id: s7.id }, data: { startAt: new Date() } });
  assert.equal((await sign(s7c, worker, s7p)).status, 409);

  const s8 = await createEngagement(recruiter, worker, "unauthorized-edit");
  const s8c = contractFor(s8, "TRAVAILLEUR"), s8p = await payload(s8c, worker);
  const s8application = await db.application.findUniqueOrThrow({ where: { id: s8.applicationId }, select: { missionId: true } });
  const s8results = await Promise.all([sign(s8c, worker, s8p), call(`/api/missions/${s8application.missionId}`, recruiter, "PATCH", { title: "Altération" })]);
  assert.equal(s8results[0].status, 200);
  assert.ok([404, 409].includes(s8results[1].status));
  await assertInvariant(s8.id);

  const normalization = await createEngagement(recruiter, worker, "normalization-failure");
  const normalizationContract = contractFor(normalization, "TRAVAILLEUR"), normalizationPayload = await payload(normalizationContract, worker);
  const corruptImage = { ...normalizationPayload, signatureDataUrl: "data:image/png;base64,AAAA" };
  assert.equal((await sign(normalizationContract, worker, corruptImage)).status, 400);
  assert.equal(await db.contractSignature.count({ where: { contractReference: normalizationContract.reference } }), 0);
  assert.equal((await sign(normalizationContract, worker, normalizationPayload)).status, 200, "nonce non consommé avant la transaction");

  const pdfFailure = await createEngagement(recruiter, worker, "pdf-generation-failure");
  const pdfContract = contractFor(pdfFailure, "TRAVAILLEUR"), malformedPayload = await payload(pdfContract, worker);
  assert.equal((await faultSign(pdfContract, worker, malformedPayload, "pdf-generation")).status, 500);
  assert.equal(await db.contractSignature.count({ where: { contractReference: pdfContract.reference } }), 0, "génération PDF rollback signature");
  assert.equal(await db.contractSignatureNonce.count({ where: { contractReference: pdfContract.reference, consumedAt: { not: null } } }), 0, "génération PDF rollback nonce");
  assert.equal((await sign(pdfContract, worker, await payload(pdfContract, worker))).status, 200, "reprise avec nouveau nonce");

  for (const fault of ["sha256", "prisma-transaction"]) {
    const engagement = await createEngagement(recruiter, worker, `${fault}-failure`);
    const contract = contractFor(engagement, "TRAVAILLEUR"), body = await payload(contract, worker);
    assert.equal((await faultSign(contract, worker, body, fault)).status, 500);
    assert.equal(await db.contractSignature.count({ where: { contractReference: contract.reference } }), 0, `${fault}: rollback complet`);
    assert.equal(await db.contractSignatureNonce.count({ where: { contractReference: contract.reference, consumedAt: { not: null } } }), 0, `${fault}: nonce rollback`);
    assert.equal((await sign(contract, worker, body)).status, 200, `${fault}: rejeu après rollback`);
  }

  const interrupted = await createEngagement(recruiter, worker, "request-interruption");
  const interruptedContract = contractFor(interrupted, "TRAVAILLEUR"), interruptedBody = await payload(interruptedContract, worker);
  const controller = new AbortController();
  const interruptedRequest = fetch(base + `/api/finance/contracts/${interruptedContract.reference}`, { method: "POST", signal: controller.signal, headers: { Cookie: worker.cookie, Origin: base, "Content-Type": "application/json", "x-quickjob-test-fault": "request-interruption" }, body: JSON.stringify(interruptedBody) });
  setTimeout(() => controller.abort(), 25);
  await assert.rejects(interruptedRequest, error => error?.name === "AbortError");
  await new Promise(resolve => setTimeout(resolve, 250));
  const interruptedState = await db.engagementContract.findUniqueOrThrow({ where: { reference: interruptedContract.reference }, include: { signature: true } });
  assert.ok(!interruptedState.signature || (interruptedState.acceptedAt && interruptedState.lockedAt && interruptedState.signedPdfData && interruptedState.signedPdfHash), "requête interrompue atomique");

  async function databaseFailure(label, triggerSql, triggerName) {
    const engagement = await createEngagement(recruiter, worker, label);
    const contract = contractFor(engagement, "TRAVAILLEUR"), body = await payload(contract, worker);
    await db.$executeRawUnsafe(triggerSql);
    try { assert.ok((await sign(contract, worker, body)).status >= 400, `${label} injectée`); }
    finally { await db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName}`); }
    const state = await db.engagementContract.findUniqueOrThrow({ where: { reference: contract.reference }, include: { signature: true } });
    assert.equal(state.signature, null, `${label}: aucune signature partielle`);
    assert.equal(state.acceptedAt, null, `${label}: contrat non signé`);
    assert.equal(await db.contractSignatureNonce.count({ where: { contractReference: contract.reference, consumedAt: { not: null } } }), 0, `${label}: nonce rollback`);
    assert.equal((await sign(contract, worker, body)).status, 200, `${label}: rejeu idempotent après rollback`);
    await assertInvariant(engagement.id);
    return { engagement, contract };
  }
  await databaseFailure("signature-write-failure", "CREATE TRIGGER test_fail_signature BEFORE INSERT ON ContractSignature BEGIN SELECT RAISE(ABORT, 'TEST_SIGNATURE_WRITE'); END", "test_fail_signature");
  await databaseFailure("pdf-write-failure", "CREATE TRIGGER test_fail_pdf BEFORE UPDATE OF signedPdfData ON EngagementContract WHEN NEW.signedPdfData IS NOT NULL BEGIN SELECT RAISE(ABORT, 'TEST_PDF_WRITE'); END", "test_fail_pdf");
  const tamperTarget = await databaseFailure("audit-write-failure", "CREATE TRIGGER test_fail_audit BEFORE INSERT ON ContractAuditEvent WHEN NEW.eventType = 'CONTRACT_SIGNED' BEGIN SELECT RAISE(ABORT, 'TEST_AUDIT_WRITE'); END", "test_fail_audit");

  const firstDownload = await call(`/api/finance/contracts/${tamperTarget.contract.reference}?format=pdf`, worker);
  const secondDownload = await call(`/api/finance/contracts/${tamperTarget.contract.reference}?format=pdf`, worker);
  assert.equal(firstDownload.status, 200); assert.equal(secondDownload.status, 200);
  assert.deepEqual(Buffer.from(await firstDownload.arrayBuffer()), Buffer.from(await secondDownload.arrayBuffer()), "téléchargements PDF stables");

  await db.$executeRawUnsafe("DROP TRIGGER EngagementContract_locked_immutable");
  const archived = await db.engagementContract.findUniqueOrThrow({ where: { reference: tamperTarget.contract.reference }, select: { signedPdfData: true } });
  const alteredPdf = Uint8Array.from(archived.signedPdfData); alteredPdf[alteredPdf.length - 1] ^= 1;
  await db.engagementContract.update({ where: { reference: tamperTarget.contract.reference }, data: { signedPdfData: alteredPdf } });
  assert.equal((await call(`/api/finance/contracts/${tamperTarget.contract.reference}?format=pdf`, worker)).status, 409, "PDF corrompu détecté");
  await db.$executeRawUnsafe("DROP TRIGGER ContractSignature_no_update");
  const signature = await db.contractSignature.findUniqueOrThrow({ where: { contractReference: tamperTarget.contract.reference }, select: { signatureData: true } });
  const alteredSignature = Uint8Array.from(signature.signatureData); alteredSignature[alteredSignature.length - 1] ^= 1;
  await db.contractSignature.update({ where: { contractReference: tamperTarget.contract.reference }, data: { signatureData: alteredSignature } });
  assert.equal((await call(`/api/finance/contracts/${tamperTarget.contract.reference}?artifact=signature`, worker)).status, 409, "signature graphique corrompue détectée");

  console.log("Concurrence et résilience signature/PDF: 8 scénarios concurrents, rollbacks, rejeux et altérations validés.");
} finally {
  await db.$disconnect();
  server.kill();
  await new Promise(resolve => server.once("exit", resolve));
  await unlink(database).catch(() => {});
}
