ALTER TABLE "Engagement" ADD COLUMN "reviewInvitedAt" DATETIME;
CREATE INDEX "Engagement_reviewInvitedAt_validatedAt_idx" ON "Engagement"("reviewInvitedAt", "validatedAt");
