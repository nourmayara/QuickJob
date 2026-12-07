-- Speed up the status/date/time filters used by dashboard and recommendation queries.
CREATE INDEX "Mission_status_date_startTime_idx" ON "Mission"("status", "date", "startTime");
