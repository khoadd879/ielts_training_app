ALTER TABLE "UserTestResult" ADD COLUMN "writingDraft" JSONB;

ALTER TABLE "UserWritingSubmission"
  ADD COLUMN "gradingRevision" TEXT,
  ADD COLUMN "gradingDispatchPending" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "UserWritingSubmission_gradingDispatchPending_submittedAt_idx"
  ON "UserWritingSubmission" ("gradingDispatchPending", "submittedAt");
