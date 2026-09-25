-- ClozeAttempt table
CREATE TABLE "ClozeAttempt" (
  "idClozeAttempt" TEXT NOT NULL,
  "idUser"          TEXT NOT NULL,
  "idClozePassage"  TEXT NOT NULL,
  "startedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt"      TIMESTAMP(3),
  "totalBlanks"     INTEGER NOT NULL,
  "correctCount"    INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "ClozeAttempt_pkey" PRIMARY KEY ("idClozeAttempt")
);

-- ClozeBlankResult table
CREATE TABLE "ClozeBlankResult" (
  "idClozeBlankResult" TEXT NOT NULL,
  "idClozeAttempt"     TEXT NOT NULL,
  "idClozeBlank"       TEXT NOT NULL,
  "userAnswer"         TEXT NOT NULL,
  "isCorrect"          BOOLEAN NOT NULL,
  "answeredAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClozeBlankResult_pkey" PRIMARY KEY ("idClozeBlankResult")
);

-- Indexes
CREATE INDEX "ClozeAttempt_idUser_startedAt_idx" ON "ClozeAttempt"("idUser", "startedAt" DESC);
CREATE UNIQUE INDEX "ClozeBlankResult_idClozeAttempt_idClozeBlank_key" ON "ClozeBlankResult"("idClozeAttempt", "idClozeBlank");

-- FKs
ALTER TABLE "ClozeAttempt" ADD CONSTRAINT "ClozeAttempt_idUser_fkey" FOREIGN KEY ("idUser") REFERENCES "User"("idUser") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClozeAttempt" ADD CONSTRAINT "ClozeAttempt_idClozePassage_fkey" FOREIGN KEY ("idClozePassage") REFERENCES "ClozePassage"("idClozePassage") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClozeBlankResult" ADD CONSTRAINT "ClozeBlankResult_idClozeAttempt_fkey" FOREIGN KEY ("idClozeAttempt") REFERENCES "ClozeAttempt"("idClozeAttempt") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClozeBlankResult" ADD CONSTRAINT "ClozeBlankResult_idClozeBlank_fkey" FOREIGN KEY ("idClozeBlank") REFERENCES "ClozeBlank"("idClozeBlank") ON DELETE CASCADE ON UPDATE CASCADE;
