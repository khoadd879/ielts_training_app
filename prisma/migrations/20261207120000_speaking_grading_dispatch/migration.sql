ALTER TABLE "UserSpeakingSubmission"
  ADD COLUMN "gradingRevision" TEXT,
  ADD COLUMN "gradingDispatchPending" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "UserSpeakingSubmission_gradingDispatchPending_submittedAt_idx"
  ON "UserSpeakingSubmission"("gradingDispatchPending", "submittedAt");

ALTER TABLE "UserTestResult" ADD COLUMN "gradingPerformanceTrackedAt" TIMESTAMP(3);
