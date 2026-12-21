-- CreateEnum
CREATE TYPE "TestApprovalStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED');

-- AlterTable: existing tests migrate as APPROVED so student catalog stays intact,
-- then default switches to DRAFT for newly created tests.
ALTER TABLE "Test"
  ADD COLUMN "approvalStatus" "TestApprovalStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "submittedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedById" TEXT,
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "rejectionReason" TEXT;

ALTER TABLE "Test"
  ALTER COLUMN "approvalStatus" SET DEFAULT 'DRAFT';

-- CreateIndex
CREATE INDEX "Test_approvalStatus_testType_level_idx" ON "Test"("approvalStatus", "testType", "level");

-- AddForeignKey
ALTER TABLE "Test"
  ADD CONSTRAINT "Test_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "User"("idUser")
  ON DELETE SET NULL ON UPDATE CASCADE;
