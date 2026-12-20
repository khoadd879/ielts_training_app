import { PrismaClient } from '@prisma/client';

export interface GrammarViolation {
  idGrammar: string;
  userSentence: string;
  correctedSentence: string;
  explanation?: string;
}

export interface GrammarOption {
  idGrammar: string;
  title: string;
}

const GRAMMAR_CACHE_TTL_MS = 5 * 60 * 1000;

interface GrammarCache {
  data: GrammarOption[] | null;
  expiresAt: number;
}

const grammarCache: GrammarCache = {
  data: null,
  expiresAt: 0,
};

export class NeonService {
  private prisma: PrismaClient;

  constructor(connectionString: string) {
    this.prisma = new PrismaClient({
      datasources: {
        db: {
          url: connectionString,
        },
      },
    });
  }

  async getGrammarList(): Promise<GrammarOption[]> {
    if (grammarCache.data && grammarCache.expiresAt > Date.now()) {
      return grammarCache.data;
    }
    const list = await this.prisma.grammar.findMany({
      select: { idGrammar: true, title: true },
      orderBy: { title: 'asc' },
    });
    grammarCache.data = list;
    grammarCache.expiresAt = Date.now() + GRAMMAR_CACHE_TTL_MS;
    return list;
  }

  invalidateGrammarCache(): void {
    grammarCache.data = null;
    grammarCache.expiresAt = 0;
  }

  async isWritingGradingPending(submissionId: string, submissionText: string, revision?: string): Promise<boolean> {
    const submission = await this.prisma.userWritingSubmission.findFirst({
      where: { idWritingSubmission: submissionId, submissionText, gradingRevision: revision ?? null, aiGradingStatus: 'PENDING' },
      select: { idWritingSubmission: true },
    });
    return Boolean(submission);
  }

  async isSpeakingGradingPending(submissionId: string, revision?: string): Promise<boolean> {
    const submission = await this.prisma.userSpeakingSubmission.findFirst({
      where: { idSpeakingSubmission: submissionId, gradingRevision: revision ?? null, aiGradingStatus: 'PENDING' },
      select: { idSpeakingSubmission: true },
    });
    return Boolean(submission);
  }

  async updateWritingSubmission(
    submissionId: string,
    submissionText: string,
    gradingRevision: string | undefined,
    data: {
      aiGradingStatus: 'COMPLETED' | 'FAILED';
      aiOverallScore: number;
      aiDetailedFeedback: any;
      gradedAt: Date;
    },
  ): Promise<boolean> {
    const result = await this.prisma.userWritingSubmission.updateMany({
      where: {
        idWritingSubmission: submissionId,
        submissionText,
        gradingRevision: gradingRevision ?? null,
        aiGradingStatus: 'PENDING',
      },
      data,
    });
    return result.count === 1;
  }

  async updateSpeakingSubmission(
    submissionId: string,
    gradingRevision: string | undefined,
    data: {
      aiGradingStatus: 'COMPLETED' | 'FAILED';
      transcript?: string;
      aiOverallScore: number;
      aiDetailedFeedback: any;
      gradedAt: Date;
    },
  ): Promise<boolean> {
    const result = await this.prisma.userSpeakingSubmission.updateMany({
      where: { idSpeakingSubmission: submissionId, gradingRevision: gradingRevision ?? null, aiGradingStatus: 'PENDING' },
      data,
    });
    return result.count === 1;
  }

  async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
  }

  async getWritingSubmissionWithRefund(submissionId: string) {
    return this.prisma.userWritingSubmission.findUnique({
      where: { idWritingSubmission: submissionId },
      select: {
        idUser: true,
        idCreditTransaction: true,
      },
    });
  }

  /**
   * After the worker finishes grading a single writing submission, check if all
   * submissions for its testResult are now in a terminal state. If yes, aggregate
   * their scores and update UserTestResult.bandScore.
   *
   * IELTS Writing formula (matches user-test-result.service.ts before this fix):
   *   rawScore  = (task1 + task2 * 2) / 3
   *   bandScore = round(rawScore * 2) / 2   (nearest 0.5)
   *
   * FAILED submissions contribute 0 (mirrors the original `submittedCount` semantics).
   *
   * Idempotent: safe to call multiple times for the same submissionId.
   */
  async aggregateTestResultIfReady(submissionId: string): Promise<void> {
    const sub = await this.prisma.userWritingSubmission.findUnique({
      where: { idWritingSubmission: submissionId },
      select: { idTestResult: true },
    });
    if (!sub?.idTestResult) return;

    await this.prisma.$transaction(async (tx) => {
      const attempts = await tx.$queryRaw<{ idTestResult: string }[]>`
        SELECT "idTestResult"
        FROM "UserTestResult"
        WHERE "idTestResult" = ${sub.idTestResult} AND "status" = 'FINISHED'
        FOR UPDATE
      `;
      if (!attempts.length) return;
      const idTestResult = attempts[0].idTestResult;

      const submissions = await tx.userWritingSubmission.findMany({
        where: { idTestResult },
        select: {
          aiGradingStatus: true,
          aiOverallScore: true,
          writingTask: { select: { taskType: true } },
        },
      });

      if (submissions.length === 0) return;

      const allDone = submissions.every(
        (s) =>
          s.aiGradingStatus === 'COMPLETED' || s.aiGradingStatus === 'FAILED',
      );
      if (!allDone) return;

      let scoreTask1 = 0;
      let scoreTask2 = 0;
      for (const s of submissions) {
        const score =
          s.aiGradingStatus === 'COMPLETED' ? s.aiOverallScore ?? 0 : 0;
        if (s.writingTask.taskType === 'TASK1') scoreTask1 = score;
        else if (s.writingTask.taskType === 'TASK2') scoreTask2 = score;
      }
      const rawScore = (scoreTask1 + scoreTask2 * 2) / 3;
      const bandScore = Math.round(rawScore * 2) / 2;

      await tx.userTestResult.update({
        where: { idTestResult },
        data: { bandScore },
      });
    });
  }

  /**
   * Speaking counterpart of aggregateTestResultIfReady. Equal-weighted
   * average of per-submission aiOverallScore across all 3 parts
   * (PART1/PART2/PART3). FAILED contributes 0 (mirrors writing behavior).
   * Idempotent.
   */
  async aggregateSpeakingTestResultIfReady(submissionId: string): Promise<void> {
    const sub = await this.prisma.userSpeakingSubmission.findUnique({
      where: { idSpeakingSubmission: submissionId },
      select: { idTestResult: true },
    });
    if (!sub?.idTestResult) return;

    await this.prisma.$transaction(async (tx) => {
      const attempts = await tx.$queryRaw<{ idTestResult: string }[]>`
        SELECT "idTestResult"
        FROM "UserTestResult"
        WHERE "idTestResult" = ${sub.idTestResult} AND "status" = 'FINISHED'
        FOR UPDATE
      `;
      if (!attempts.length) return;
      const { idTestResult } = attempts[0];
      const submissions = await tx.userSpeakingSubmission.findMany({
        where: { idTestResult },
        select: { aiGradingStatus: true, aiOverallScore: true },
      });
      if (!submissions.length || submissions.some((row) => row.aiGradingStatus === 'PENDING' || row.aiGradingStatus === 'GRADING')) return;

      const score = submissions.reduce((sum, row) =>
        sum + (row.aiGradingStatus === 'COMPLETED' ? row.aiOverallScore ?? 0 : 0), 0);
      const bandScore = Math.round((score / submissions.length) * 2) / 2;
      await tx.userTestResult.update({ where: { idTestResult }, data: { bandScore } });
    });
  }

  async getSpeakingSubmissionWithRefund(submissionId: string) {
    return this.prisma.userSpeakingSubmission.findUnique({
      where: { idSpeakingSubmission: submissionId },
      select: {
        idUser: true,
        idCreditTransaction: true,
      },
    });
  }

  async refundCredits(idUser: string, creditsAmount: number, idWritingSubmission?: string, idSpeakingSubmission?: string): Promise<void> {
    // Find and cancel original transaction
    const filter = idWritingSubmission
      ? { idWritingSubmission }
      : { idSpeakingSubmission };

    const originalTx = await this.prisma.creditTransaction.findFirst({
      where: {
        ...filter,
        transactionType: idWritingSubmission ? 'USED_WRITING' : 'USED_SPEAKING',
      },
    });

    if (originalTx) {
      // Cancel original transaction
      await this.prisma.creditTransaction.update({
        where: { idTransaction: originalTx.idTransaction },
        data: { status: 'CANCELLED' },
      });

      // Create refund transaction
      await this.prisma.creditTransaction.create({
        data: {
          idUser,
          creditsAmount: originalTx.creditsAmount,
          transactionType: 'REFUND',
          idWritingSubmission,
          idSpeakingSubmission,
          description: `Refund for failed ${idWritingSubmission ? 'writing' : 'speaking'} grading`,
          status: 'COMPLETED',
        },
      });

      // Restore balance
      const balance = await this.prisma.creditBalance.findUnique({
        where: { idUser },
      });

      if (balance) {
        await this.prisma.creditBalance.update({
          where: { idUser },
          data: {
            usedCredits: Math.max(0, balance.usedCredits - originalTx.creditsAmount),
          },
        });
      }
    }
  }

  async refundSubscriptionQuota(idUser: string, refundAmount: number): Promise<void> {
    const sub = await this.prisma.userSubscription.findFirst({
      where: { idUser, status: 'ACTIVE' },
    });

    if (sub && sub.creditsUsedThisPeriod > 0) {
      await this.prisma.userSubscription.update({
        where: { idSubscription: sub.idSubscription },
        data: {
          creditsUsedThisPeriod: Math.max(0, sub.creditsUsedThisPeriod - refundAmount),
        },
      });
    }
  }

  async saveGrammarViolations(
    userId: string,
    source: 'WRITING' | 'SPEAKING',
    submissionId: string,
    grammarViolations: GrammarViolation[],
  ): Promise<void> {
    if (grammarViolations.length === 0) return;

    // Verify each idGrammar exists in DB before inserting. Catch LLM-hallucinated UUIDs.
    const ids = [...new Set(grammarViolations.map((v) => v.idGrammar).filter(Boolean))];
    if (ids.length === 0) return;

    const existing = await this.prisma.grammar.findMany({
      where: { idGrammar: { in: ids } },
      select: { idGrammar: true },
    });
    const validIds = new Set(existing.map((g) => g.idGrammar));

    for (const v of grammarViolations) {
      if (!v.idGrammar || !validIds.has(v.idGrammar)) {
        console.warn('[saveGrammarViolations] skipping unknown idGrammar', {
          submissionId,
          source,
          idGrammar: v.idGrammar,
        });
        continue;
      }

      await this.prisma.userGrammarViolation.create({
        data: {
          idUser: userId,
          source,
          idGrammar: v.idGrammar,
          submissionId,
          userSentence: v.userSentence,
          correctedSentence: v.correctedSentence,
        },
      });

      await this.prisma.userGrammarProficiency.upsert({
        where: { idUser_idGrammar: { idUser: userId, idGrammar: v.idGrammar } },
        update: { wrongCount: { increment: 1 } },
        create: {
          idUser: userId,
          idGrammar: v.idGrammar,
          proficiency: 'UNKNOWN',
          wrongCount: 1,
          totalAttempts: 1,
        },
      });
    }
  }
}

export function createNeonService(): NeonService {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  return new NeonService(connectionString);
}