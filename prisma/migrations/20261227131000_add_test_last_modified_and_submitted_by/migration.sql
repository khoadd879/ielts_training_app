-- AlterTable: track who last edited and who submitted a Test for 4-eyes cross-admin approval
ALTER TABLE "Test"
  ADD COLUMN "lastModifiedById" TEXT,
  ADD COLUMN "submittedById" TEXT;

-- AddForeignKey
ALTER TABLE "Test"
  ADD CONSTRAINT "Test_lastModifiedById_fkey"
  FOREIGN KEY ("lastModifiedById") REFERENCES "User"("idUser")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Test"
  ADD CONSTRAINT "Test_submittedById_fkey"
  FOREIGN KEY ("submittedById") REFERENCES "User"("idUser")
  ON DELETE SET NULL ON UPDATE CASCADE;
