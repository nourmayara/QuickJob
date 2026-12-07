ALTER TABLE "EngagementContract" ADD COLUMN "contractMode" TEXT NOT NULL DEFAULT 'ELECTRONIC';
ALTER TABLE "EngagementContract" ADD COLUMN "templateVersion" TEXT NOT NULL DEFAULT 'quickjob-contract-v2';
ALTER TABLE "EngagementContract" ADD COLUMN "contentHash" TEXT;
ALTER TABLE "EngagementContract" ADD COLUMN "hashAlgorithm" TEXT NOT NULL DEFAULT 'SHA-256';
ALTER TABLE "EngagementContract" ADD COLUMN "contentEncoding" TEXT NOT NULL DEFAULT 'UTF-8';
ALTER TABLE "EngagementContract" ADD COLUMN "issuedAt" DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00';
ALTER TABLE "EngagementContract" ADD COLUMN "lockedAt" DATETIME;
ALTER TABLE "EngagementContract" ADD COLUMN "signedPdfData" BLOB;
ALTER TABLE "EngagementContract" ADD COLUMN "signedPdfHash" TEXT;
ALTER TABLE "EngagementContract" ADD COLUMN "signedPdfCreatedAt" DATETIME;

UPDATE "EngagementContract"
SET "contractMode" = CASE WHEN "acceptedAt" IS NOT NULL THEN 'LEGACY_ACCEPTED' ELSE 'LEGACY_PENDING' END,
    "templateVersion" = 'legacy-v1',
    "issuedAt" = COALESCE((SELECT "createdAt" FROM "Engagement" WHERE "Engagement"."id" = "EngagementContract"."engagementId"), CURRENT_TIMESTAMP),
    "lockedAt" = CASE WHEN "acceptedAt" IS NOT NULL THEN "acceptedAt" ELSE NULL END;

CREATE TABLE "ContractSignature" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "contractReference" TEXT NOT NULL UNIQUE,
  "signerUserId" INTEGER NOT NULL,
  "signerRole" TEXT NOT NULL CHECK ("signerRole" IN ('RECRUTEUR', 'TRAVAILLEUR')),
  "signerNameSnapshot" TEXT NOT NULL,
  "signerEmailSnapshot" TEXT NOT NULL,
  "consentVersion" TEXT NOT NULL,
  "consentText" TEXT NOT NULL,
  "consentHash" TEXT NOT NULL,
  "consentAcceptedAt" DATETIME NOT NULL,
  "signedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "contractHash" TEXT NOT NULL,
  "signatureHash" TEXT NOT NULL,
  "signatureData" BLOB NOT NULL,
  "signatureMimeType" TEXT NOT NULL DEFAULT 'image/png',
  "signatureWidth" INTEGER NOT NULL,
  "signatureHeight" INTEGER NOT NULL,
  FOREIGN KEY ("contractReference") REFERENCES "EngagementContract"("reference") ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY ("signerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ContractSignature_signerUserId_signedAt_idx" ON "ContractSignature"("signerUserId", "signedAt");
CREATE INDEX "ContractSignature_contractHash_idx" ON "ContractSignature"("contractHash");

CREATE TABLE "ContractSignatureNonce" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "contractReference" TEXT NOT NULL,
  "signerUserId" INTEGER NOT NULL,
  "nonceHash" TEXT NOT NULL UNIQUE,
  "contractHash" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "consumedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("contractReference") REFERENCES "EngagementContract"("reference") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ContractSignatureNonce_contractReference_signerUserId_expiresAt_idx" ON "ContractSignatureNonce"("contractReference", "signerUserId", "expiresAt");

CREATE TABLE "ContractAuditEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "contractReference" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "actorUserId" INTEGER,
  "actorRole" TEXT,
  "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "documentHash" TEXT,
  "previousEventHash" TEXT,
  "eventHash" TEXT NOT NULL UNIQUE,
  "metadata" TEXT,
  FOREIGN KEY ("contractReference") REFERENCES "EngagementContract"("reference") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ContractAuditEvent_contractReference_occurredAt_idx" ON "ContractAuditEvent"("contractReference", "occurredAt");
CREATE INDEX "ContractAuditEvent_eventType_occurredAt_idx" ON "ContractAuditEvent"("eventType", "occurredAt");
CREATE INDEX "EngagementContract_contentHash_idx" ON "EngagementContract"("contentHash");
CREATE INDEX "EngagementContract_contractMode_lockedAt_idx" ON "EngagementContract"("contractMode", "lockedAt");

CREATE TRIGGER "EngagementContract_initialize_issuedAt"
AFTER INSERT ON "EngagementContract"
WHEN NEW."issuedAt" = '1970-01-01 00:00:00'
BEGIN UPDATE "EngagementContract" SET "issuedAt" = CURRENT_TIMESTAMP WHERE "reference" = NEW."reference"; END;

CREATE TRIGGER "EngagementContract_locked_immutable"
BEFORE UPDATE OF "content", "party", "engagementId", "templateVersion", "contentHash" ON "EngagementContract"
WHEN OLD."lockedAt" IS NOT NULL AND OLD."contentHash" IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'signed contract is immutable'); END;

CREATE TRIGGER "ContractSignature_no_update" BEFORE UPDATE ON "ContractSignature"
BEGIN SELECT RAISE(ABORT, 'contract signature is immutable'); END;
CREATE TRIGGER "ContractSignature_no_delete" BEFORE DELETE ON "ContractSignature"
BEGIN SELECT RAISE(ABORT, 'contract signature is immutable'); END;
CREATE TRIGGER "ContractAuditEvent_no_update" BEFORE UPDATE ON "ContractAuditEvent"
BEGIN SELECT RAISE(ABORT, 'contract audit event is append-only'); END;
CREATE TRIGGER "ContractAuditEvent_no_delete" BEFORE DELETE ON "ContractAuditEvent"
BEGIN SELECT RAISE(ABORT, 'contract audit event is append-only'); END;
