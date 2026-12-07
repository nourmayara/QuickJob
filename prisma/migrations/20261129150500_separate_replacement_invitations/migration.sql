-- Separate replacement invitations from classic applications while preserving
-- every existing offer/application association and its history.
ALTER TABLE "Application" ADD COLUMN "recruitmentOrigin" TEXT NOT NULL DEFAULT 'CLASSIC';

UPDATE "Application"
SET "recruitmentOrigin" = 'REPLACEMENT'
WHERE "id" IN (
  SELECT "applicationId" FROM "ReplacementOffer" WHERE "applicationId" IS NOT NULL
);

DROP INDEX "Application_missionId_workerId_key";
CREATE UNIQUE INDEX "Application_missionId_workerId_recruitmentOrigin_key"
ON "Application"("missionId", "workerId", "recruitmentOrigin");

PRAGMA foreign_keys=OFF;

CREATE TABLE "new_ReplacementOffer" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "missionId" INTEGER NOT NULL,
  "cancelledApplicationId" INTEGER NOT NULL,
  "workerId" INTEGER NOT NULL,
  "applicationId" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdApplication" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" DATETIME NOT NULL,
  "respondedAt" DATETIME,
  CONSTRAINT "ReplacementOffer_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ReplacementOffer_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ReplacementOffer_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO "new_ReplacementOffer" (
  "id", "missionId", "cancelledApplicationId", "workerId", "applicationId",
  "status", "createdApplication", "createdAt", "expiresAt", "respondedAt"
)
SELECT
  offer."id", offer."missionId", offer."cancelledApplicationId", application."workerId",
  offer."applicationId", offer."status", offer."createdApplication", offer."createdAt",
  offer."expiresAt", offer."respondedAt"
FROM "ReplacementOffer" AS offer
INNER JOIN "Application" AS application ON application."id" = offer."applicationId";

DROP TABLE "ReplacementOffer";
ALTER TABLE "new_ReplacementOffer" RENAME TO "ReplacementOffer";

CREATE UNIQUE INDEX "ReplacementOffer_applicationId_key" ON "ReplacementOffer"("applicationId");
CREATE INDEX "ReplacementOffer_cancelledApplicationId_status_idx" ON "ReplacementOffer"("cancelledApplicationId", "status");
CREATE INDEX "ReplacementOffer_missionId_status_idx" ON "ReplacementOffer"("missionId", "status");
CREATE INDEX "ReplacementOffer_workerId_status_idx" ON "ReplacementOffer"("workerId", "status");

PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;
