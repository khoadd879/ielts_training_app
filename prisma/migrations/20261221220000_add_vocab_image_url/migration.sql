-- AlterTable: add optional illustration imageUrl on shared VocabSeed pool and user Vocabulary
ALTER TABLE "VocabSeed" ADD COLUMN "imageUrl" TEXT;
ALTER TABLE "Vocabulary" ADD COLUMN "imageUrl" TEXT;
