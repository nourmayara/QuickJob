import { z } from "zod";
import prisma from "@/lib/prisma";
import { fail, protectedRoute } from "@/lib/api";
import type { Prisma } from "@prisma/client";
import { electronicContractPdf } from "@/lib/electronic-contract-pdf";
import { appendContractAudit, assertSameOrigin, consentText, consentVersion, contractHash, issueSignatureNonce, normalizeSignature, sha256, validElectronicContract } from "@/lib/contract-security";
import { downloadPrivate, privateStorageConfigured, removePrivate, uploadPrivateImmutable } from "@/lib/private-storage";

const inputSchema = z.object({ nonce: z.string().min(32).max(128), contentHash: z.string().regex(/^[a-f0-9]{64}$/), consentAccepted: z.literal(true), consentVersion: z.literal(consentVersion), signatureDataUrl: z.string().max(400_000) }).strict();
const activeMissions = ["PUBLISHED", "FULL", "CLOSED", "IN_PROGRESS"];
function injectTestFailure(request: Request, point: string) {
  // Deliberately unreachable unless an isolated test process opts in with an exact sentinel.
  if (process.env.QUICKJOB_TEST_FAULTS === "isolated-signature-tests" && request.headers.get("x-quickjob-test-fault") === point) {
    throw new Error(`INJECTED_TEST_FAILURE:${point}`);
  }
}
async function pauseForInterruptedTestRequest(request: Request) {
  if (process.env.QUICKJOB_TEST_FAULTS === "isolated-signature-tests" && request.headers.get("x-quickjob-test-fault") === "request-interruption") {
    await new Promise(resolve => setTimeout(resolve, 150));
  }
}
function scope(reference: string, role: string, userId: number): Prisma.EngagementContractWhereInput {
  if (role === "ADMIN") return { reference };
  return { reference, party: role, engagement: { application: role === "RECRUTEUR" ? { mission: { recruiterId: userId } } : { workerId: userId } } };
}

export const GET = protectedRoute(["ADMIN", "RECRUTEUR", "TRAVAILLEUR"], async (request, context, user) => {
  const reference = (await context.params).id ?? "";
  const contract = await prisma.engagementContract.findFirst({ where: scope(reference, user.role, user.id), include: {
    signature: true, auditEvents: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }] },
    engagement: { include: { contracts: { include: { signature: { select: { contractHash: true } } } }, application: { include: { mission: true } } } },
  } });
  if (!contract) return fail(404, "Contrat introuvable.");
  const url = new URL(request.url);
  if (url.searchParams.get("artifact") === "signature") {
    if (!contract.signature) return fail(404, "Signature introuvable.");
    if (sha256(contract.signature.signatureData) !== contract.signature.signatureHash) return fail(409, "L’image de signature est altérée.");
    const legacy = new Uint8Array(contract.signature.signatureData);
    const remote = privateStorageConfigured() ? await downloadPrivate("signatures", `${contract.reference}/${contract.signature.signatureHash}.png`).catch(() => null) : null;
    if (remote && sha256(remote) !== contract.signature.signatureHash) return fail(409, "L’image de signature archivée est altérée.");
    return new Response(remote ?? legacy, { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" } });
  }
  if (url.searchParams.get("format") === "pdf") {
    if (contract.signature) {
      if (!contract.signedPdfData || !contract.signedPdfHash || sha256(contract.signedPdfData) !== contract.signedPdfHash) return fail(409, "Le PDF signé n’est pas disponible ou son intégrité n’est pas confirmée.");
      const legacy = new Uint8Array(contract.signedPdfData);
      const remote = privateStorageConfigured() ? await downloadPrivate("contracts", `${contract.reference}/${contract.signedPdfHash}.pdf`).catch(() => null) : null;
      if (remote && sha256(remote) !== contract.signedPdfHash) return fail(409, "Le PDF signé archivé est altéré.");
      return new Response(remote ?? legacy, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="contrat-signe-${contract.reference}.pdf"`, "Cache-Control": "private, no-store" } });
    }
    const status = contract.acceptedAt ? "Accepté historiquement" : contract.engagement.status === "CANCELLED" ? "Annulé" : contract.engagement.startAt <= new Date() ? "Expiré" : "À signer";
    return new Response(await electronicContractPdf(contract, status), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="contrat-${contract.reference}.pdf"`, "Cache-Control": "private, no-store" } });
  }
  const actualHash = contractHash(contract.content);
  const eligible = user.role !== "ADMIN" && !contract.acceptedAt && !contract.signature && contract.engagement.status === "AWAITING_CONTRACTS" && contract.engagement.startAt > new Date() && contract.engagement.application.status === "ACCEPTED" && activeMissions.includes(contract.engagement.application.mission.status) && contract.contentHash === actualHash;
  const nonce = eligible ? await prisma.$transaction(tx => issueSignatureNonce(tx, contract.reference, user.id, actualHash)) : null;
  await prisma.$transaction(tx => appendContractAudit(tx, { contractReference: contract.reference, eventType: "CONTRACT_VIEWED", actorUserId: user.id, actorRole: user.role, documentHash: actualHash }));
  return Response.json({
    reference: contract.reference, party: contract.party, content: contract.content, acceptedAt: contract.acceptedAt, contractMode: contract.contractMode,
    templateVersion: contract.templateVersion, contentHash: contract.contentHash, lockedAt: contract.lockedAt, signedPdfReady: !!contract.signedPdfData && !!contract.signedPdfHash,
    signature: contract.signature ? { signerName: contract.signature.signerNameSnapshot, signerRole: contract.signature.signerRole, signedAt: contract.signature.signedAt, signatureUrl: `/api/finance/contracts/${contract.reference}?artifact=signature` } : null,
    signatures: contract.engagement.contracts.map(item => ({ party: item.party, state: item.signature ? "SIGNED" : item.contractMode === "LEGACY_ACCEPTED" && item.acceptedAt ? "LEGACY_ACCEPTED" : "PENDING", signedAt: item.acceptedAt })),
    nonce, consentVersion, consentText, integrity: contract.contentHash === actualHash && (!contract.signature || validElectronicContract(contract)),
    auditEvents: user.role === "ADMIN" ? contract.auditEvents.map(({ eventType, occurredAt, actorRole, documentHash, eventHash }) => ({ eventType, occurredAt, actorRole, documentHash, eventHash })) : undefined,
  }, { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = protectedRoute(["RECRUTEUR", "TRAVAILLEUR"], async (request, context, user) => {
  if (!assertSameOrigin(request)) return fail(403, "Origine de la requête non autorisée.");
  const input = inputSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return fail(400, "Signature ou consentement invalide.");
  let normalized: ReturnType<typeof normalizeSignature>;
  try { normalized = normalizeSignature(input.data.signatureDataUrl); }
  catch (error) { return fail(400, error instanceof Error && error.message === "SIGNATURE_INSUFFICIENT" ? "La signature est vide ou insuffisante." : "L’image de signature PNG est invalide ou dépasse les limites autorisées."); }
  const reference = (await context.params).id ?? "";
  const createdObjects: Array<["contracts" | "signatures", string]> = [];
  let result;
  try { result = await prisma.$transaction(async tx => {
    const contract = await tx.engagementContract.findFirst({ where: scope(reference, user.role, user.id), include: { signature: true, engagement: { include: { contracts: { include: { signature: true } }, application: { include: { mission: true } } } } } });
    if (!contract) return { error: fail(404, "Contrat introuvable.") };
    const now = new Date(), actualHash = contractHash(contract.content);
    if (contract.signature || contract.acceptedAt || contract.lockedAt) return { error: fail(409, "Ce contrat possède déjà une signature ou une acceptation historique.") };
    if (contract.engagement.status !== "AWAITING_CONTRACTS" || contract.engagement.startAt <= now || contract.engagement.application.status !== "ACCEPTED" || !activeMissions.includes(contract.engagement.application.mission.status)) return { error: fail(409, "Ce contrat ne peut plus être signé.") };
    if (!contract.contentHash || contract.contentHash !== actualHash || input.data.contentHash !== actualHash) {
      await appendContractAudit(tx, { contractReference: contract.reference, eventType: "INTEGRITY_CHECK_FAILED", actorUserId: user.id, actorRole: user.role, documentHash: actualHash });
      return { error: fail(409, "Le contrat a changé depuis sa consultation. Rechargez-le avant de signer.") };
    }
    const consumed = await tx.contractSignatureNonce.updateMany({ where: { contractReference: contract.reference, signerUserId: user.id, nonceHash: sha256(input.data.nonce), contractHash: actualHash, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
    if (consumed.count !== 1) return { error: fail(409, "Le lien de signature a expiré ou a déjà été utilisé. Rechargez le contrat.") };
    injectTestFailure(request, "prisma-transaction");
    const signature = await tx.contractSignature.create({ data: {
      contractReference: contract.reference, signerUserId: user.id, signerRole: user.role, signerNameSnapshot: `${user.firstName} ${user.name}`.trim(), signerEmailSnapshot: user.email,
      consentVersion, consentText, consentHash: sha256(consentText), consentAcceptedAt: now, signedAt: now, contractHash: actualHash,
      signatureHash: normalized.hash, signatureData: Uint8Array.from(normalized.data), signatureMimeType: "image/png", signatureWidth: normalized.width, signatureHeight: normalized.height,
    } });
    await pauseForInterruptedTestRequest(request);
    injectTestFailure(request, "pdf-generation");
    const pdf = await electronicContractPdf({ ...contract, acceptedAt: now, signature }, "Signé");
    injectTestFailure(request, "sha256");
    const pdfHash = sha256(pdf);
    if (privateStorageConfigured()) {
      const signaturePath = `${reference}/${normalized.hash}.png`, pdfPath = `${reference}/${pdfHash}.pdf`;
      if ((await uploadPrivateImmutable("signatures", signaturePath, normalized.data, "image/png")).created) createdObjects.push(["signatures", signaturePath]);
      injectTestFailure(request, "storage-upload");
      if ((await uploadPrivateImmutable("contracts", pdfPath, pdf, "application/pdf")).created) createdObjects.push(["contracts", pdfPath]);
    }
    await tx.engagementContract.update({ where: { reference }, data: { acceptedAt: now, lockedAt: now, contractMode: "ELECTRONIC", signedPdfData: pdf, signedPdfHash: pdfHash, signedPdfCreatedAt: now } });
    await appendContractAudit(tx, { contractReference: reference, eventType: "CONTRACT_SIGNED", actorUserId: user.id, actorRole: user.role, documentHash: actualHash, metadata: { signatureHash: normalized.hash, consentVersion } });
    await appendContractAudit(tx, { contractReference: reference, eventType: "SIGNED_PDF_ARCHIVED", actorUserId: user.id, actorRole: user.role, documentHash: actualHash, metadata: { pdfHash } });
    const other = contract.engagement.contracts.find(item => item.reference !== reference)!;
    const otherUserId = user.role === "RECRUTEUR" ? contract.engagement.application.workerId : contract.engagement.application.mission.recruiterId;
    await tx.notification.create({ data: { userId: otherUserId, kind: "APPLICATION", missionId: contract.engagement.application.missionId, applicationId: contract.engagement.application.id, message: `L’autre participant a signé son contrat pour « ${contract.engagement.application.mission.title} ».` } });
    const otherValid = validElectronicContract(other);
    const confirmed = otherValid ? await tx.engagement.updateMany({ where: { id: contract.engagementId, status: "AWAITING_CONTRACTS" }, data: { status: "CONFIRMED", confirmedAt: now } }) : { count: 0 };
    if (confirmed.count) {
      for (const item of [contract, other]) await appendContractAudit(tx, { contractReference: item.reference, eventType: "CONTRACTS_COMPLETED", actorUserId: user.id, actorRole: user.role, documentHash: item.contentHash });
      await tx.notification.createMany({ data: [contract.engagement.application.workerId, contract.engagement.application.mission.recruiterId].map(userId => ({ userId, kind: "APPLICATION", missionId: contract.engagement.application.missionId, applicationId: contract.engagement.application.id, message: `Les deux contrats pour « ${contract.engagement.application.mission.title} » sont signés. L’engagement est confirmé.` })) });
    }
    return { signedAt: now, confirmed: confirmed.count === 1 };
  }); } catch (error) {
    await Promise.all(createdObjects.map(([bucket, path]) => removePrivate(bucket, path).catch(() => undefined)));
    throw error;
  }
  if ("error" in result && result.error) return result.error;
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
});
