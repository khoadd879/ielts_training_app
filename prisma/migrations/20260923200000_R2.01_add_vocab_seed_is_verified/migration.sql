-- Add isVerified flag to VocabSeed (round 2 cloze prep)
ALTER TABLE "VocabSeed" ADD COLUMN "isVerified" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: leave existing rows as false (admin verifies manually in v1)
-- Index for fast lookup of verified seeds
CREATE INDEX "VocabSeed_isVerified_idx" ON "VocabSeed"("isVerified");
