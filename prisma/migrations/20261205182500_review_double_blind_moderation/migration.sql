PRAGMA foreign_keys=OFF;

ALTER TABLE "Notification" ADD COLUMN "reviewId" INTEGER REFERENCES "Review"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Report" ADD COLUMN "reviewId" INTEGER REFERENCES "Review"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "new_Review" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "applicationId" INTEGER,
  "missionId" INTEGER NOT NULL,
  "authorId" INTEGER NOT NULL,
  "recipientId" INTEGER NOT NULL,
  "rating" INTEGER NOT NULL CHECK ("rating" BETWEEN 1 AND 5),
  "comment" TEXT NOT NULL CHECK (length(trim("comment")) BETWEEN 1 AND 2000),
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishDeadlineAt" DATETIME,
  "publishedAt" DATETIME,
  "hiddenAt" DATETIME,
  "moderationReason" TEXT,
  "moderatedAt" DATETIME,
  "moderatorId" INTEGER,
  CONSTRAINT "Review_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Review_missionId_fkey" FOREIGN KEY ("missionId") REFERENCES "Mission" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Review_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Review_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Review_moderatorId_fkey" FOREIGN KEY ("moderatorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Review_distinct_participants_check" CHECK ("authorId" <> "recipientId")
);

INSERT INTO "new_Review" ("id", "applicationId", "missionId", "authorId", "recipientId", "rating", "comment", "createdAt", "updatedAt", "publishedAt")
SELECT r."id",
       (SELECT a."id" FROM "Application" a WHERE a."missionId" = r."missionId" AND (a."workerId" = r."authorId" OR a."workerId" = r."recipientId") ORDER BY a."id" DESC LIMIT 1),
       r."missionId", r."authorId", r."recipientId", r."rating", r."comment", r."createdAt", r."createdAt", r."createdAt"
FROM "Review" r;

DROP TABLE "Review";
ALTER TABLE "new_Review" RENAME TO "Review";
CREATE UNIQUE INDEX "Review_authorId_recipientId_missionId_key" ON "Review"("authorId", "recipientId", "missionId");
CREATE UNIQUE INDEX "Review_authorId_applicationId_key" ON "Review"("authorId", "applicationId");
CREATE INDEX "Review_recipientId_idx" ON "Review"("recipientId");
CREATE INDEX "Review_recipientId_publishedAt_hiddenAt_createdAt_idx" ON "Review"("recipientId", "publishedAt", "hiddenAt", "createdAt");
CREATE INDEX "Review_publishDeadlineAt_publishedAt_idx" ON "Review"("publishDeadlineAt", "publishedAt");
CREATE INDEX "Review_applicationId_publishedAt_idx" ON "Review"("applicationId", "publishedAt");
CREATE UNIQUE INDEX "Notification_userId_reviewId_kind_key" ON "Notification"("userId", "reviewId", "kind");
CREATE INDEX "Report_reviewId_status_idx" ON "Report"("reviewId", "status");

PRAGMA foreign_key_check;
PRAGMA foreign_keys=ON;
