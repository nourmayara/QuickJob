import "server-only";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PNG } from "pngjs";
import type { Prisma } from "@prisma/client";

export const contractTemplateVersion = "quickjob-contract-v2";
export const consentVersion = "quickjob-consent-v1";
export const consentText = "Je confirme avoir lu et accepté les conditions du présent contrat et je consens à sa signature électronique.";
export const nonceLifetimeMs = 10 * 60_000;
export const maxSignatureBytes = 250 * 1024;

export function sha256(value: string | Uint8Array) {
  return createHash("sha256").update(value).digest("hex");
}

export function canonicalContract(content: string) {
  return content.replaceAll("\r\n", "\n").replaceAll("\r", "\n").normalize("NFC");
}

export function contractHash(content: string) {
  return sha256(Buffer.from(canonicalContract(content), "utf8"));
}

export function normalizeSignature(dataUrl: string) {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error("SIGNATURE_FORMAT");
  const input = Buffer.from(match[1], "base64");
  if (!input.length || input.length > maxSignatureBytes) throw new Error("SIGNATURE_SIZE");
  let png: PNG;
  try { png = PNG.sync.read(input, { checkCRC: true }); }
  catch { throw new Error("SIGNATURE_INVALID"); }
  if (png.width < 120 || png.height < 60 || png.width > 1600 || png.height > 800) throw new Error("SIGNATURE_DIMENSIONS");
  let ink = 0, minX = png.width, minY = png.height, maxX = -1, maxY = -1;
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
    const offset = (y * png.width + x) * 4;
    const [r, g, b, a] = [png.data[offset], png.data[offset + 1], png.data[offset + 2], png.data[offset + 3]];
    if (a > 24 && (r + g + b) < 690) { ink++; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  }
  if (ink < 100 || maxX - minX < 45 || maxY - minY < 14) throw new Error("SIGNATURE_INSUFFICIENT");
  const normalized = PNG.sync.write(png, { colorType: 6, inputColorType: 6, bitDepth: 8, inputHasAlpha: true });
  if (normalized.length > maxSignatureBytes) throw new Error("SIGNATURE_SIZE");
  return { data: normalized, hash: sha256(normalized), width: png.width, height: png.height };
}

export async function appendContractAudit(tx: Prisma.TransactionClient, input: {
  contractReference: string; eventType: string; actorUserId?: number; actorRole?: string;
  documentHash?: string | null; metadata?: Record<string, unknown>;
}) {
  const previous = await tx.contractAuditEvent.findFirst({
    where: { contractReference: input.contractReference }, orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
    select: { eventHash: true },
  });
  const occurredAt = new Date();
  const id = randomUUID();
  const metadata = input.metadata ? JSON.stringify(input.metadata) : null;
  const eventHash = sha256(JSON.stringify({ id, ...input, metadata, occurredAt: occurredAt.toISOString(), previousEventHash: previous?.eventHash ?? null }));
  return tx.contractAuditEvent.create({ data: {
    id, contractReference: input.contractReference, eventType: input.eventType,
    actorUserId: input.actorUserId, actorRole: input.actorRole, occurredAt,
    documentHash: input.documentHash, previousEventHash: previous?.eventHash, eventHash, metadata,
  } });
}

export async function issueSignatureNonce(tx: Prisma.TransactionClient, contractReference: string, signerUserId: number, hash: string) {
  const raw = randomBytes(32).toString("base64url");
  await tx.contractSignatureNonce.create({ data: {
    contractReference, signerUserId, nonceHash: sha256(raw), contractHash: hash,
    expiresAt: new Date(Date.now() + nonceLifetimeMs),
  } });
  return raw;
}

export function validElectronicContract(contract: {
  contractMode: string; content: string; contentHash: string | null; lockedAt: Date | null;
  acceptedAt: Date | null; signedPdfData: Uint8Array | null; signedPdfHash: string | null; signedPdfCreatedAt: Date | null;
  signature: { contractHash: string; signatureHash: string; signatureData: Uint8Array } | null;
}) {
  if (contract.contractMode === "LEGACY_ACCEPTED") return !!contract.lockedAt;
  const actual = contractHash(contract.content);
  return contract.contractMode === "ELECTRONIC" && !!contract.acceptedAt && !!contract.lockedAt &&
    !!contract.signedPdfData && !!contract.signedPdfHash && !!contract.signedPdfCreatedAt &&
    sha256(contract.signedPdfData) === contract.signedPdfHash && contract.contentHash === actual &&
    contract.signature?.contractHash === actual && sha256(contract.signature.signatureData) === contract.signature.signatureHash;
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}
