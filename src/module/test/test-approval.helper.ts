import { TestApprovalStatus } from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';

export interface ApprovalOwnershipFields {
  idUser?: string | null;
  lastModifiedById?: string | null;
  submittedById?: string | null;
}

/**
 * 4-eyes cross-admin check: returns true if `actorId` is the admin who
 * submitted this revision, last edited this test, or (for legacy rows with
 * neither column populated) originally created it.
 */
export function isSelfApprovalActor(
  test: ApprovalOwnershipFields,
  actorId: string | null | undefined,
): boolean {
  if (!actorId) return false;
  if (test.submittedById && test.submittedById === actorId) return true;
  if (test.lastModifiedById && test.lastModifiedById === actorId) return true;
  if (
    !test.submittedById &&
    !test.lastModifiedById &&
    test.idUser === actorId
  ) {
    return true;
  }
  return false;
}

/**
 * Whenever a test (or any of its child parts, passages, question groups,
 * questions, writing/speaking tasks) is mutated:
 * 1. If currently APPROVED or PENDING_APPROVAL, reset approvalStatus back to
 *    DRAFT and clear submission/review metadata so a second admin must review.
 * 2. Always record `lastModifiedById = actorId` (when provided) so the editor
 *    cannot self-approve their own edits even on a test originally created by
 *    another admin.
 */
export async function resetTestApprovalIfNeeded(
  db: DatabaseService,
  idTest: string | null | undefined,
  actorId?: string | null,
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
      submittedById: null,
      submittedAt: null,
      reviewedById: null,
      reviewedAt: null,
      rejectionReason: null,
      ...(actorId ? { lastModifiedById: actorId } : {}),
    },
  });
  if (actorId) {
    await db.test.updateMany({
      where: { idTest },
      data: { lastModifiedById: actorId },
    });
  }
}

export async function resetTestApprovalByPartId(
  db: DatabaseService,
  idPart: string | null | undefined,
  actorId?: string | null,
): Promise<void> {
  if (!idPart) return;
  const part = await db.part.findUnique({
    where: { idPart },
    select: { idTest: true },
  });
  if (part?.idTest) {
    await resetTestApprovalIfNeeded(db, part.idTest, actorId);
  }
}

export async function resetTestApprovalBySpeakingTaskId(
  db: DatabaseService,
  idSpeakingTask: string | null | undefined,
  actorId?: string | null,
): Promise<void> {
  if (!idSpeakingTask) return;
  const task = await db.speakingTask.findUnique({
    where: { idSpeakingTask },
    select: { idTest: true },
  });
  if (task?.idTest) {
    await resetTestApprovalIfNeeded(db, task.idTest, actorId);
  }
}
