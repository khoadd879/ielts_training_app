-- ClozeAuthor enum
CREATE TYPE "ClozeAuthor" AS ENUM ('ADMIN', 'USER');

-- ClozePassage table
CREATE TABLE "ClozePassage" (
  "idClozePassage" TEXT NOT NULL,
  "idTopic"        TEXT,
  "title"          TEXT NOT NULL,
  "passageText"    TEXT NOT NULL,
  "difficulty"     INTEGER NOT NULL DEFAULT 1,
  "isActive"       BOOLEAN NOT NULL DEFAULT true,
  "createdBy"      "ClozeAuthor" NOT NULL DEFAULT 'ADMIN',
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ClozePassage_pkey" PRIMARY KEY ("idClozePassage")
);

-- ClozeBlank table
CREATE TABLE "ClozeBlank" (
  "idClozeBlank"   TEXT NOT NULL,
  "idClozePassage" TEXT NOT NULL,
  "position"       INTEGER NOT NULL,
  "idVocabSeed"    TEXT,
  "correctAnswer"  TEXT,
  CONSTRAINT "ClozeBlank_pkey" PRIMARY KEY ("idClozeBlank")
);

-- Indexes
CREATE INDEX "ClozePassage_idTopic_isActive_idx" ON "ClozePassage"("idTopic", "isActive");
CREATE UNIQUE INDEX "ClozeBlank_idClozePassage_position_key" ON "ClozeBlank"("idClozePassage", "position");
CREATE INDEX "ClozeBlank_idVocabSeed_idx" ON "ClozeBlank"("idVocabSeed");

-- FKs
ALTER TABLE "ClozePassage" ADD CONSTRAINT "ClozePassage_idTopic_fkey" FOREIGN KEY ("idTopic") REFERENCES "Topic"("idTopic") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ClozeBlank" ADD CONSTRAINT "ClozeBlank_idClozePassage_fkey" FOREIGN KEY ("idClozePassage") REFERENCES "ClozePassage"("idClozePassage") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClozeBlank" ADD CONSTRAINT "ClozeBlank_idVocabSeed_fkey" FOREIGN KEY ("idVocabSeed") REFERENCES "VocabSeed"("idSeed") ON DELETE SET NULL ON UPDATE CASCADE;
