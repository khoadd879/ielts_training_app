import { TestApprovalStatus } from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';

/**
 * Whenever an APPROVED or PENDING_APPROVAL test (or any of its child parts,
 * passages, question groups, questions, writing/speaking tasks) is mutated,
 * reset approvalStatus back to DRAFT so a second admin must review the edited test.
 */
export async function resetTestApprovalIfNeeded(
  db: DatabaseService,
  idTest: string | null | undefined,
): Promise<void> {
  if (!idTest) return;
  await db.test.updateMany({
    where: {
      idTest,
      approvalStatus: {
        in: [TestApprovalStatus.APPROVED, TestApprovalStatus.PENDING_APPROVAL],
      },
    },
    data: {
      approvalStatus: TestApprovalStatus.DRAFT,
      submittedAt: null,
      reviewedById: null,
      reviewedAt: null,
      rejectionReason: null,
    },
  });
}

export async function resetTestApprovalByPartId(
  db: DatabaseService,
  idPart: string | null | undefined,
): Promise<void> {
  if (!idPart) return;
  const part = await db.part.findUnique({
    where: { idPart },
    select: { idTest: true },
  });
  if (part?.idTest) {
    await resetTestApprovalIfNeeded(db, part.idTest);
  }
}

export async function resetTestApprovalBySpeakingTaskId(
  db: DatabaseService,
  idSpeakingTask: string | null | undefined,
): Promise<void> {
  if (!idSpeakingTask) return;
  const task = await db.speakingTask.findUnique({
    where: { idSpeakingTask },
    select: { idTest: true },
  });
  if (task?.idTest) {
    await resetTestApprovalIfNeeded(db, task.idTest);
  }
}
