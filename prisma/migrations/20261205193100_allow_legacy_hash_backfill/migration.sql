DROP TRIGGER IF EXISTS "EngagementContract_locked_immutable";
CREATE TRIGGER "EngagementContract_locked_immutable"
BEFORE UPDATE OF "content", "party", "engagementId", "templateVersion", "contentHash" ON "EngagementContract"
WHEN OLD."lockedAt" IS NOT NULL AND OLD."contentHash" IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'signed contract is immutable'); END;
