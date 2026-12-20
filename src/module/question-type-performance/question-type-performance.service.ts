import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';

type SkillType = 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING';

const STRATEGY_TIPS: Record<string, string[]> = {
  TRUE_FALSE_NOT_GIVEN: [
    'FALSE = chắc chắn sai, phủ định rõ ràng trong text',
    'NOT GIVEN = không đủ info để kết luận hoặc có mâu thuẫn',
  ],
  YES_NO_NOT_GIVEN: [
    'YES = đồng ý với claim trong text',
    'NO = không đồng ý với claim trong text',
    'NOT GIVEN = không đủ info để kết luận',
  ],
  MATCHING_HEADING: [
    'Đọc topic sentence của mỗi đoạn để tìm heading phù hợp',
    'Chú ý keywords và synonyms trong heading và đoạn',
  ],
  MATCHING_INFORMATION: [
    'Tìm specific information (names, dates, numbers, facts)',
    'Quét toàn bộ passage để locate thông tin',
  ],
  MATCHING_FEATURES: [
    'Match features với categories dựa trên characteristics',
    'Chú ý distinguishing features để phân biệt',
  ],
  MATCHING_SENTENCE_ENDINGS: [
    'Đọc sentence beginnings và chọn endings phù hợp về ngữ pháp và nghĩa',
    'Đảm bảo logical flow của câu',
  ],
  SENTENCE_COMPLETION: [
    'Đếm số từ cần điền theo instructions',
    'Copy từ text, chú ý spelling và grammar',
  ],
  SUMMARY_COMPLETION: [
    'Xác định xem summary dựa trên full passage hay một phần',
    'Điền từ hoặc cụm từ từ text',
  ],
  NOTE_COMPLETION: [
    'Đọc instructions để biết số từ cần điền',
    'Tìm thông tin liên quan trong passage',
  ],
  TABLE_COMPLETION: [
    'Xác định categories và rows trong bảng',
    'Scan passage để tìm relevant information',
  ],
  FLOW_CHART_COMPLETION: [
    'Theo dõi sequence của processes/steps',
    'Điền từ text vào đúng vị trí',
  ],
  DIAGRAM_LABELING: [
    'Identify parts của diagram từ passage',
    'Chú ý spatial relationships và descriptions',
  ],
  SHORT_ANSWER: [
    'Đếm số từ theo instructions (usually 1-3 words)',
    'Trả lời trực tiếp từ text, không diễn giải',
  ],
  MULTIPLE_CHOICE: [
    'Eliminate clearly wrong answers trước',
    'Chọn best answer dựa trên text',
  ],
  // Writing task types
  TASK1: [
    'Mô tả graph/chart rõ trend (increase/decrease/stable)',
    'Dùng so sánh (higher than, twice as much) + passive voice khi phù hợp',
  ],
  TASK2: [
    'Essay 250 words, 4-paragraph structure (intro, body 1, body 2, conclusion)',
    'Đưa ví dụ cụ thể + giải thích, không liệt kê ý chung chung',
  ],
  // Speaking parts
  PART1: [
    'Trả lời ngắn 2-3 câu, nói về bản thân/quen thuộc',
    'Tự nhiên, không cần ví dụ dài',
  ],
  PART2: [
    'Long turn 2 phút: who/what → details → why/how I feel',
    'Đề cập đủ cue card bullet points, không bỏ sót',
  ],
  PART3: [
    'Discussion abstract, đưa 2 viewpoints + opinion',
    'Dùng hedging (might, could, tend to) + examples',
  ],
};

const BAND_MAX = 9.0;

function normalizeErrorRate(raw: number, skillType: SkillType): number {
  // R/L: raw is already 0-1 fraction (wrong/total).
  // W/S: raw is avg band score 0-9 → convert to "error rate" via 1 - score/max.
  if (skillType === 'READING' || skillType === 'LISTENING') return raw;
  return 1 - raw / BAND_MAX;
}

@Injectable()
export class QuestionTypePerformanceService {
  constructor(private readonly db: DatabaseService) {}

  async trackQuestionTypePerformance(
    userId: string,
    testResultId: string,
    skillType: SkillType,
  ) {
    if (skillType === 'READING' || skillType === 'LISTENING') {
      await this.trackReadingListening(userId, testResultId, skillType);
    } else if (skillType === 'WRITING') {
      await this.trackWriting(userId, testResultId);
    } else if (skillType === 'SPEAKING') {
      await this.trackSpeaking(userId, testResultId);
    }
  }

  async trackFromWorker(idUser: string, idTestResult: string, skillType: SkillType) {
    if (skillType !== 'WRITING' && skillType !== 'SPEAKING') {
      return { skipped: true, reason: 'sync path' };
    }

    return this.db.$transaction(async (tx) => {
      const claim = await tx.userTestResult.updateMany({
        where: {
          idUser,
          idTestResult,
          status: 'FINISHED',
          test: { testType: skillType },
          gradingPerformanceTrackedAt: null,
        },
        data: { gradingPerformanceTrackedAt: new Date() },
      });
      if (!claim.count) return { skipped: true };

      const where = { idTestResult, aiGradingStatus: { in: ['PENDING', 'GRADING'] as Prisma.EnumGradingStatusFilter['in'] } };
      const pending = skillType === 'WRITING'
        ? await tx.userWritingSubmission.count({ where })
        : await tx.userSpeakingSubmission.count({ where });
      if (pending) throw new ConflictException('Grading is in progress');

      if (skillType === 'WRITING') await this.trackWriting(idUser, idTestResult, tx);
      else await this.trackSpeaking(idUser, idTestResult, tx);
      return { ok: true };
    });
  }

  /** Group userAnswer rows by answerType, upsert QuestionTypePerformance. */
  private async trackReadingListening(
    userId: string,
    testResultId: string,
    skillType: 'READING' | 'LISTENING',
  ) {
    const answers = await this.db.userAnswer.findMany({
      where: { idTestResult: testResultId, idUser: userId },
    });

    const grouped = new Map<string, { total: number; correct: number }>();
    for (const ans of answers) {
      const existing = grouped.get(ans.answerType) ?? { total: 0, correct: 0 };
      existing.total++;
      if (ans.isCorrect) existing.correct++;
      grouped.set(ans.answerType, existing);
    }

    await this.db.$transaction(
      Array.from(grouped.entries()).map(([questionType, stats]) =>
        this.db.questionTypePerformance.upsert({
          where: {
            idUser_skillType_questionType: { idUser: userId, skillType, questionType },
          },
          update: {
            totalAttempts: { increment: stats.total },
            correctCount: { increment: stats.correct },
            lastAttemptAt: new Date(),
          },
          create: {
            idUser: userId,
            skillType,
            questionType,
            totalAttempts: stats.total,
            correctCount: stats.correct,
            errorRate: normalizeErrorRate(
              stats.total > 0 ? (stats.total - stats.correct) / stats.total : 0,
              skillType,
            ),
            lastAttemptAt: new Date(),
          },
        }),
      ),
    );

    // Recalculate errorRate for all updated records
    const performances = await this.db.questionTypePerformance.findMany({
      where: { idUser: userId, skillType },
    });
    await this.db.$transaction(
      performances.map((p) =>
        this.db.questionTypePerformance.update({
          where: { id: p.id },
          data: {
            errorRate: normalizeErrorRate(
              p.totalAttempts > 0
                ? (p.totalAttempts - p.correctCount) / p.totalAttempts
                : 0,
              skillType,
            ),
          },
        }),
      ),
    );
  }

  /** Group UserWritingSubmission by WritingTask.taskType (TASK1/TASK2), upsert cumulative average. */
  private async trackWriting(userId: string, testResultId: string, db: Prisma.TransactionClient = this.db) {
    const submissions = await db.userWritingSubmission.findMany({
      where: { idTestResult: testResultId, idUser: userId, aiGradingStatus: 'COMPLETED' },
      include: { writingTask: { select: { taskType: true } } },
    });

    const touchedTypes = new Set<string>();
    for (const sub of submissions) {
      if (sub.aiOverallScore == null) continue;
      touchedTypes.add(sub.writingTask.taskType); // 'TASK1' | 'TASK2'
    }
    if (touchedTypes.size === 0) return;

    // Recompute cumulative average across all completed writing submissions for touched taskTypes
    const allCompleted = await db.userWritingSubmission.findMany({
      where: {
        idUser: userId,
        aiGradingStatus: 'COMPLETED',
        aiOverallScore: { not: null },
        writingTask: { taskType: { in: Array.from(touchedTypes) as any } },
      },
      include: { writingTask: { select: { taskType: true } } },
    });

    const grouped = new Map<string, { totalScore: number; count: number }>();
    for (const sub of allCompleted) {
      if (sub.aiOverallScore == null) continue;
      const key = sub.writingTask.taskType;
      const cur = grouped.get(key) ?? { totalScore: 0, count: 0 };
      cur.totalScore += sub.aiOverallScore;
      cur.count += 1;
      grouped.set(key, cur);
    }

    for (const [taskType, agg] of grouped.entries()) {
      const avgScore = agg.count > 0 ? agg.totalScore / agg.count : 0;
      const errRate = normalizeErrorRate(avgScore, 'WRITING');
      const weightedCorrect = Math.round((1 - errRate) * agg.count);
      await db.questionTypePerformance.upsert({
        where: {
          idUser_skillType_questionType: { idUser: userId, skillType: 'WRITING', questionType: taskType },
        },
        update: {
          totalAttempts: agg.count,
          correctCount: weightedCorrect,
          errorRate: errRate,
          lastAttemptAt: new Date(),
        },
        create: {
          idUser: userId,
          skillType: 'WRITING',
          questionType: taskType,
          totalAttempts: agg.count,
          correctCount: weightedCorrect,
          errorRate: errRate,
          lastAttemptAt: new Date(),
        },
      });
    }
  }

  /** Group UserSpeakingSubmission by SpeakingTask.part (PART1/PART2/PART3), upsert cumulative average. */
  private async trackSpeaking(userId: string, testResultId: string, db: Prisma.TransactionClient = this.db) {
    const submissions = await db.userSpeakingSubmission.findMany({
      where: { idTestResult: testResultId, idUser: userId, aiGradingStatus: 'COMPLETED' },
      include: { speakingTask: { select: { part: true } } },
    });

    const touchedParts = new Set<string>();
    for (const sub of submissions) {
      if (sub.aiOverallScore == null) continue;
      touchedParts.add(sub.speakingTask.part); // 'PART1' | 'PART2' | 'PART3'
    }
    if (touchedParts.size === 0) return;

    // Recompute cumulative average across all completed speaking submissions for touched parts
    const allCompleted = await db.userSpeakingSubmission.findMany({
      where: {
        idUser: userId,
        aiGradingStatus: 'COMPLETED',
        aiOverallScore: { not: null },
        speakingTask: { part: { in: Array.from(touchedParts) as any } },
      },
      include: { speakingTask: { select: { part: true } } },
    });

    const grouped = new Map<string, { totalScore: number; count: number }>();
    for (const sub of allCompleted) {
      if (sub.aiOverallScore == null) continue;
      const key = sub.speakingTask.part;
      const cur = grouped.get(key) ?? { totalScore: 0, count: 0 };
      cur.totalScore += sub.aiOverallScore;
      cur.count += 1;
      grouped.set(key, cur);
    }

    for (const [part, agg] of grouped.entries()) {
      const avgScore = agg.count > 0 ? agg.totalScore / agg.count : 0;
      const errRate = normalizeErrorRate(avgScore, 'SPEAKING');
      const weightedCorrect = Math.round((1 - errRate) * agg.count);
      await db.questionTypePerformance.upsert({
        where: {
          idUser_skillType_questionType: { idUser: userId, skillType: 'SPEAKING', questionType: part },
        },
        update: {
          totalAttempts: agg.count,
          correctCount: weightedCorrect,
          errorRate: errRate,
          lastAttemptAt: new Date(),
        },
        create: {
          idUser: userId,
          skillType: 'SPEAKING',
          questionType: part,
          totalAttempts: agg.count,
          correctCount: weightedCorrect,
          errorRate: errRate,
          lastAttemptAt: new Date(),
        },
      });
    }
  }

  async getWeakQuestionTypes(userId: string) {
    const performances = await this.db.questionTypePerformance.findMany({
      where: {
        idUser: userId,
        errorRate: { gte: 0.4 },
        totalAttempts: { gte: 3 },
      },
    });

    const weakTypes = performances.map((p) => ({
      skillType: p.skillType,
      questionType: p.questionType,
      errorRate: Math.round(p.errorRate * 100) / 100,
      totalAttempts: p.totalAttempts,
      tips: STRATEGY_TIPS[p.questionType] ?? [],
    }));

    return { weakTypes, status: 200 };
  }

  async getAllQuestionTypePerformance(userId: string) {
    const performances = await this.db.questionTypePerformance.findMany({
      where: { idUser: userId },
      orderBy: [{ skillType: 'asc' }, { questionType: 'asc' }],
    });

    const grouped: Record<SkillType, any[]> = {
      READING: [],
      LISTENING: [],
      WRITING: [],
      SPEAKING: [],
    };

    for (const p of performances) {
      const bucket = grouped[p.skillType as SkillType];
      if (!bucket) continue;
      bucket.push({
        questionType: p.questionType,
        totalAttempts: p.totalAttempts,
        correctCount: p.correctCount,
        errorRate: Math.round(p.errorRate * 100) / 100,
        lastAttemptAt: p.lastAttemptAt,
      });
    }

    return { data: grouped, status: 200 };
  }
}
