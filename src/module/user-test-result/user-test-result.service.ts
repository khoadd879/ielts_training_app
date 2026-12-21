import { getStudyDay } from 'src/core/utils/study-day.util';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { DatabaseService } from 'src/database/database.service';
import { StreakService } from '../streak-service/streak-service.service';
import {
  Level,
  Prisma,
  QuestionType,
  TestApprovalStatus,
  TestStatus,
  TestType,
  WritingTaskType,
  SpeakingPartType,
} from '@prisma/client';
import { updateXpToNext } from 'src/core/utils/xp.util';
import { UserWritingSubmissionService } from '../user-writing-submission/user-writing-submission.service';
import { UserSpeakingSubmissionService } from '../user-speaking-submission/user-speaking-submission.service';
import { QuestionTypePerformanceService } from '../question-type-performance/question-type-performance.service';
import { RabbitMQService } from '../../rabbitmq/rabbitmq.service';
import { FinishTestWritingDto } from './dto/finish-test-writing.dto';
import { FinishTestSpeakingDto } from './dto/finish-test-speaking.dto';
import { SubmitTestDto } from './dto/submit-test.dto';

export interface SubmissionDetail {
  idWritingTask: string;
  taskType: string;
  submissionText: string;
  aiDetailedFeedback: any;
  score: number | null;
}

@Injectable()
export class UserTestResultService {
  private readonly logger = new Logger(UserTestResultService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly streakService: StreakService,
    private readonly writingService: UserWritingSubmissionService,
    private readonly speakingService: UserSpeakingSubmissionService,
    private readonly questionTypePerformanceService: QuestionTypePerformanceService,
    private readonly rabbitMQService: RabbitMQService,
    @Inject(CACHE_MANAGER) private cache: Cache,
  ) {}

  async findAllTestResultByIdUser(idUser: string) {
    const cacheKey = `test-results:${idUser}`;
    const cached = await this.cache.get<any>(cacheKey);
    if (cached) return cached;

    const existingUser = await this.databaseService.user.findUnique({
      where: {
        idUser,
      },
    });

    if (!existingUser) throw new BadRequestException('User not found');

    const data = await this.databaseService.userTestResult.findMany({
      where: { idUser, status: TestStatus.FINISHED },
      orderBy: {
        createdAt: 'desc',
      },
      take: 50,
      select: {
        idTestResult: true,
        idTest: true,
        bandScore: true,
        totalCorrect: true,
        totalQuestions: true,
        finishedAt: true,
        createdAt: true,
        test: {
          select: {
            idTest: true,
            title: true,
            testType: true,
            level: true,
          },
        },
      },
    });

    const result = {
      message: 'Test result retrieved successfully',
      data,
      status: 200,
    };
    await this.cache.set(cacheKey, result, 30);
    return result;
  }

  /**
   * Lightweight aggregation: per-test best band score and last finishedAt
   * for a single user. Returns a map keyed by idTest. Used by the /test
   * discovery page to render the "Best band" card block without pulling
   * the full test results payload (which includes userAnswers[]).
   */
  async getBestBandByTest(idUser: string) {
    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!existingUser) throw new BadRequestException('User not found');

    const cacheKey = `best-band:${idUser}`;
    const cached = await this.cache.get<Record<string, { maxBand: number; lastFinishedAt: Date | null }>>(cacheKey);
    if (cached) {
      return { message: 'Best band stats retrieved successfully', data: cached, status: 200 };
    }

    const rows = await this.databaseService.$queryRaw<
      Array<{ idTest: string; maxBand: number; lastFinishedAt: Date | null }>
    >`
      SELECT "idTest",
             MAX("bandScore")::float AS "maxBand",
             MAX("finishedAt") AS "lastFinishedAt"
        FROM "UserTestResult"
       WHERE "idUser" = ${idUser}
         AND "status" = 'FINISHED'::"TestStatus"
       GROUP BY "idTest"
    `;

    const stats: Record<string, { maxBand: number; lastFinishedAt: Date | null }> = {};
    for (const row of rows) {
      stats[row.idTest] = {
        maxBand: row.maxBand,
        lastFinishedAt: row.lastFinishedAt,
      };
    }

    await this.cache.set(cacheKey, stats, 60);
    return {
      message: 'Best band stats retrieved successfully',
      data: stats,
      status: 200,
    };
  }

  async getSkillStatus(idUser: string) {
    const cacheKey = `skill-status:${idUser}`;
    const cached = await this.cache.get<any>(cacheKey);
    if (cached) {
      return { message: 'Skill status retrieved', data: cached, status: 200 };
    }

    const rows = await this.databaseService.$queryRaw<
      Array<{ testType: string; bandScore: number; finishedAt: Date | null }>
    >`
      SELECT DISTINCT ON (t."testType")
             t."testType" AS "testType",
             r."bandScore" AS "bandScore",
             r."finishedAt" AS "finishedAt"
        FROM "UserTestResult" r
        JOIN "Test" t ON t."idTest" = r."idTest"
       WHERE r."idUser" = ${idUser}
         AND r."status" = 'FINISHED'::"TestStatus"
         AND (
           r."bandScore" > 0
           OR t."testType" IN ('READING'::"TestType", 'LISTENING'::"TestType")
         )
       ORDER BY t."testType", r."finishedAt" DESC
    `;

    const skillMap: Record<string, { band: number | null; lastAssessed: string | null }> = {
      READING: { band: null, lastAssessed: null },
      LISTENING: { band: null, lastAssessed: null },
      WRITING: { band: null, lastAssessed: null },
      SPEAKING: { band: null, lastAssessed: null },
    };

    for (const r of rows) {
      if (r.testType in skillMap) {
        skillMap[r.testType] = {
          band: r.bandScore,
          lastAssessed: r.finishedAt?.toISOString() ?? null,
        };
      }
    }

    await this.cache.set(cacheKey, skillMap, 60);
    return {
      message: 'Skill status retrieved successfully',
      data: skillMap,
      status: 200,
    };
  }

  async findOne(idTestResult: string, idUser: string) {
    const data = await this.databaseService.userTestResult.findUnique({
      where: { idTestResult, idUser },
      include: { test: { select: { testType: true, duration: true } } },
    });

    if (!data) throw new NotFoundException('Test result not found');

    return {
      message: 'Test result retrieved successfully',
      data,
      status: 200,
    };
  }

  async deleteTestResult(idTestResult: string, idUser: string) {
    const result = await this.databaseService.userTestResult.deleteMany({
      where: { idTestResult, idUser },
    });
    if (!result.count) throw new NotFoundException('Test result not found');
    await Promise.allSettled([
      this.cache.del(`test-results:${idUser}`),
      this.cache.del(`skill-status:${idUser}`),
    ]);

    return {
      message: 'Test result deleted successfully',
      status: 200,
    };
  }

  async startTest(idUser: string, idTest: string) {
    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!existingUser) throw new BadRequestException('User not found');

    const existingTest = await this.databaseService.test.findUnique({
      where: { idTest },
    });
    if (!existingTest) throw new BadRequestException('Test not found');
    if (
      existingTest.approvalStatus &&
      existingTest.approvalStatus !== TestApprovalStatus.APPROVED
    ) {
      throw new ForbiddenException('Đề thi chưa được phê duyệt để công khai');
    }

    const testResult = await this.databaseService.userTestResult.create({
      data: {
        idUser,
        idTest,
        status: 'IN_PROGRESS',
        startedAt: new Date(),
      },
    });

    return {
      message: 'Test started',
      status: 200,
      data: testResult,
    };
  }

  async resetTest(idTestResult: string, idUser: string) {
    const { count } = await this.databaseService.userTestResult.deleteMany({
      where: { idTestResult, idUser, status: TestStatus.IN_PROGRESS },
    });
    if (!count) throw new NotFoundException('In-progress test result not found');
    return {
      message: 'Test reset successfully',
      status: 200,
    };
  }

  async submitReadingListeningTest(idUser: string, dto: SubmitTestDto) {
    // 1. Validate ownership, status, and test type
    const testResult = await this.databaseService.userTestResult.findFirst({
      where: { idTestResult: dto.idTestResult, idUser },
      include: {
        test: {
          select: {
            idTest: true,
            testType: true,
            level: true,
            parts: {
              select: {
                questions: {
                  select: {
                    idQuestion: true,
                    questionType: true,
                    metadata: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!testResult) {
      throw new NotFoundException(
        'Test result not found or you do not have permission.',
      );
    }
    if (testResult.status !== 'IN_PROGRESS') {
      throw new BadRequestException('This test is not in progress.');
    }
    if (
      testResult.test.testType !== TestType.READING &&
      testResult.test.testType !== TestType.LISTENING
    ) {
      throw new BadRequestException(
        'This endpoint is for Reading/Listening tests only.',
      );
    }

    // 2. Build question map from test structure
    const questionMap = new Map<
      string,
      { questionType: QuestionType; metadata: any }
    >();
    for (const part of testResult.test.parts) {
      for (const q of part.questions) {
        questionMap.set(q.idQuestion, {
          questionType: q.questionType,
          metadata: q.metadata,
        });
      }
    }

    // 3. Grade each answer
    const gradedAnswers: Array<{
      idQuestion: string;
      answerType: QuestionType;
      answerPayload: any;
      isCorrect: boolean;
    }> = [];
    let totalCorrect = 0;

    const seenQuestions = new Set<string>();
    for (const ans of dto.answers) {
      const question = questionMap.get(ans.idQuestion);
      if (!question || seenQuestions.has(ans.idQuestion)) {
        throw new BadRequestException('Invalid or duplicate answer for this test.');
      }
      seenQuestions.add(ans.idQuestion);
      const isCorrect = this.evaluateAnswer(
        question.questionType,
        question.metadata,
        ans.answerPayload,
      );

      if (isCorrect) totalCorrect++;
      gradedAnswers.push({
        idQuestion: ans.idQuestion,
        answerType: question.questionType,
        answerPayload: ans.answerPayload,
        isCorrect,
      });
    }

    // 4. Calculate band score
    const totalQuestions = questionMap.size;
    const bandScore = this.calculateBandScore(
      totalCorrect,
      testResult.test.testType,
    );

    // 5. Calculate XP (with anti-spam check)
    const xpGained = await this.calculateXpGained(
      idUser,
      testResult.test.idTest,
      dto.idTestResult,
      testResult.test.level,
      bandScore,
    );

    // Pre-calculate user level changes if XP will be gained
    let userLevelUpdate: {
      newXp: number;
      currentLevel: string;
      xpToNext: number;
    } | null = null;
    if (xpGained > 0) {
      const user = await this.databaseService.user.findUnique({
        where: { idUser },
      });
      if (user) {
        let newXp = user.xp + xpGained;
        let currentLevel = user.level ?? 'Low';
        let xpToNext = user.xpToNext ?? 100;

        while (newXp >= xpToNext) {
          newXp -= xpToNext;
          currentLevel = this.getNextLevel(currentLevel as any);
          xpToNext = updateXpToNext(currentLevel as any);
        }
        userLevelUpdate = { newXp, currentLevel, xpToNext };
      }
    }

    // 6. Atomic transaction: save answers + update test result + update XP
    const finishedAt = new Date();
    await this.databaseService.$transaction(
      async (tx) => {
        const { count } = await tx.userTestResult.updateMany({
          where: { idTestResult: dto.idTestResult, idUser, status: TestStatus.IN_PROGRESS },
          data: {
            status: TestStatus.FINISHED,
            finishedAt,
            totalCorrect,
            totalQuestions,
            bandScore,
            score: totalCorrect,
            ...(dto.duration != null ? { duration: dto.duration } : {}),
          },
        });
        if (!count) throw new BadRequestException('This test is not in progress.');


        // Delete any previously saved draft answers
        await tx.userAnswer.deleteMany({
          where: { idTestResult: dto.idTestResult },
        });

        // Create graded answers
        await tx.userAnswer.createMany({
          data: gradedAnswers.map((a) => ({
            idQuestion: a.idQuestion,
            idUser,
            idTestResult: dto.idTestResult,
            answerType: a.answerType,
            answerPayload: a.answerPayload,
            isCorrect: a.isCorrect,
          })),
        });

        // Update user XP and level if gained
        if (userLevelUpdate) {
          await tx.user.update({
            where: { idUser },
            data: {
              xp: userLevelUpdate.newXp,
              level: userLevelUpdate.currentLevel as any,
              xpToNext: userLevelUpdate.xpToNext,
            },
          });
        }
      },
    );

    await Promise.allSettled([
      this.cache.del(`test-results:${idUser}`),
      this.cache.del(`skill-status:${idUser}`),
    ]);

    // 7. Update streak (non-critical)
    try {
      await this.streakService.updateStreak(idUser);
    } catch (error) {
      this.logger.error(`Failed to update streak for user ${idUser}`, error);
    }

    // 7.5 Hook A: track per-questionType performance for R/L (sync, best-effort)
    try {
      await this.questionTypePerformanceService.trackQuestionTypePerformance(
        idUser,
        dto.idTestResult,
        testResult.test.testType as 'READING' | 'LISTENING',
      );
    } catch (error) {
      this.logger.error(`Failed to track question type performance for user ${idUser}`, error);
    }

    // 8. Mark daily study-planner task complete (best-effort)
    await this.markDailyTaskComplete(idUser, testResult.test.testType);

    return {
      message: 'Test submitted and graded successfully!',
      data: {
        xpGained,
        bandScore,
        totalCorrect,
        totalQuestions,
        finishedAt,
      },
      status: 200,
    };
  }

  private async validateUser(idUser: string) {
    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!existingUser) throw new BadRequestException('User not found');
  }

  /**
   * Evaluate a single user answer against the question's metadata.
   * Returns true if the answer is correct, false otherwise.
   */
  private evaluateAnswer(
    questionType: string,
    metadata: any,
    answerPayload: any,
  ): boolean {
    if (!metadata || !answerPayload) return false;

    switch (questionType) {
      case 'MULTIPLE_CHOICE':
        return this.gradeMCQ(answerPayload, metadata);

      case 'TRUE_FALSE_NOT_GIVEN':
      case 'YES_NO_NOT_GIVEN':
        return this.gradeTFNG(answerPayload, metadata);

      case 'MATCHING_HEADING':
        return this.gradeMatchingHeading(answerPayload, metadata);

      case 'MATCHING_INFORMATION':
        return this.gradeMatchingInformation(answerPayload, metadata);

      case 'MATCHING_FEATURES':
        return this.gradeMatchingFeatures(answerPayload, metadata);

      case 'MATCHING_SENTENCE_ENDINGS':
        return this.gradeMatchingSentenceEndings(answerPayload, metadata);

      case 'SENTENCE_COMPLETION':
      case 'SUMMARY_COMPLETION':
      case 'NOTE_COMPLETION':
      case 'TABLE_COMPLETION':
      case 'FLOW_CHART_COMPLETION':
      case 'SHORT_ANSWER':
        return this.gradeFillIn(answerPayload, metadata);

      case 'DIAGRAM_LABELING':
        return this.gradeFillIn(answerPayload, metadata);

      default:
        return false;
    }
  }

  private resolveMcqCorrectIndexes(metadata: any): number[] {
    if (
      Array.isArray(metadata?.correctOptionIndexes) &&
      metadata.correctOptionIndexes.length > 0
    ) {
      return metadata.correctOptionIndexes
        .map((n: any) => Number(n))
        .filter((n: number) => Number.isInteger(n) && n >= 0);
    }

    const answerList = metadata?.correctAnswers ?? metadata?.acceptedAnswers;
    const options = metadata?.options;
    if (!Array.isArray(answerList) || !Array.isArray(options)) return [];

    const normalizedAnswers = answerList.map((a: any) =>
      this.normalizeText(String(a ?? '')),
    );
    const indexes: number[] = [];

    options.forEach((opt: any, idx: number) => {
      const optText =
        typeof opt === 'string' ? opt : String(opt?.text ?? '');
      const optLabel =
        typeof opt === 'object' && opt !== null ? String(opt?.label ?? '') : '';
      const letterLabel = String.fromCharCode(65 + idx);
      const candidates = [optText, optLabel, letterLabel]
        .filter(Boolean)
        .map((c) => this.normalizeText(c));
      if (candidates.some((c) => normalizedAnswers.includes(c))) {
        indexes.push(idx);
      }
    });

    return indexes;
  }

  private gradeMCQ(payload: any, metadata: any): boolean {
    const correctIndexes = this.resolveMcqCorrectIndexes(metadata);
    const selectedIndexes = payload?.selectedIndexes;
    if (!Array.isArray(selectedIndexes)) return false;

    if (correctIndexes.length === 0 || selectedIndexes.length === 0)
      return false;
    if (correctIndexes.length !== selectedIndexes.length) return false;

    const sortedCorrect = [...correctIndexes].sort((a, b) => a - b);
    const sortedSelected = [...selectedIndexes]
      .map((n: any) => Number(n))
      .sort((a, b) => a - b);
    return sortedCorrect.every((v, i) => v === sortedSelected[i]);
  }

  private gradeTFNG(payload: any, metadata: any): boolean {
    const correctAnswer = (metadata.correctAnswer ?? metadata.answer)?.toUpperCase()?.trim();
    const userAnswer = payload.answer?.toUpperCase()?.trim();
    return correctAnswer === userAnswer;
  }

  private gradeMatchingHeading(payload: any, metadata: any): boolean {
    // Format 1: correctHeadingIndex + headings[] (each with .label)
    if (typeof metadata.correctHeadingIndex === 'number' && Array.isArray(metadata.headings)) {
      const correctIndex = metadata.correctHeadingIndex;
      if (!metadata.headings[correctIndex]) return false;
      const selectedLabel = payload.selectedLabel?.trim()?.toUpperCase();
      const correctLabel = metadata.headings[correctIndex]?.label?.trim()?.toUpperCase();
      return selectedLabel === correctLabel;
    }

    // Format 2: correctHeading (string) + headingBank[]
    if (metadata.correctHeading && Array.isArray(metadata.headingBank)) {
      const correctIndex = metadata.headingBank.indexOf(metadata.correctHeading);
      if (correctIndex === -1) return false;
      const selectedLabel = payload.selectedLabel?.trim()?.toUpperCase();
      const correctLabel = metadata.headingBank[correctIndex]?.trim()?.toUpperCase();
      return selectedLabel === correctLabel;
    }

    return false;
  }

  private gradeMatchingInformation(payload: any, metadata: any): boolean {
    const correctParagraph = metadata.correctParagraph?.trim()?.toUpperCase();
    const selectedLabel = payload.selectedLabel?.trim()?.toUpperCase();
    return correctParagraph === selectedLabel;
  }

  private gradeMatchingFeatures(payload: any, metadata: any): boolean {
    const correctLabel = metadata.correctFeatureLabel?.trim()?.toUpperCase();
    const selectedLabel = payload.selectedLabel?.trim()?.toUpperCase();
    return correctLabel === selectedLabel;
  }

  private gradeMatchingSentenceEndings(payload: any, metadata: any): boolean {
    const correctLabel = metadata.correctEndingLabel?.trim()?.toUpperCase();
    const selectedLabel = payload.selectedLabel?.trim()?.toUpperCase();
    return correctLabel === selectedLabel;
  }

  private gradeFillIn(payload: any, metadata: any): boolean {
    const correctAnswers: string[] =
      metadata.correctAnswers ?? metadata.acceptedAnswers ?? [];
    const userText = payload.answerText?.trim();
    if (!userText) return false;

    const normalizedUser = this.normalizeText(userText);
    return correctAnswers.some(
      (correct) => this.normalizeText(correct) === normalizedUser,
    );
  }

  private normalizeText(text: string): string {
    return text.toLowerCase().trim().replace(/\s+/g, ' ');
  }

  /**
   * Calculate XP with anti-spam check
   */
  private async calculateXpGained(
    idUser: string,
    idTest: string,
    currentTestResultId: string,
    level: 'Low' | 'Mid' | 'High' | 'Great',
    bandScore: number,
  ): Promise<number> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const alreadyCompletedToday =
      await this.databaseService.userTestResult.findFirst({
        where: {
          idUser: idUser,
          idTest: idTest,
          status: 'FINISHED',
          finishedAt: { gte: today },
          idTestResult: { not: currentTestResultId },
        },
      });

    // Only award XP if this is the first completion today
    return alreadyCompletedToday ? 0 : this.calculateXp(level, bandScore);
  }

  /**
   * Handle XP and streak updates
   */
  private async handleXpAndStreak(idUser: string, xpGained: number) {
    // Update XP if gained
    if (xpGained > 0) {
      await this.updateUserXpAndLevel(idUser, xpGained);
    }

    // Update streak
    try {
      await this.streakService.updateStreak(idUser);
    } catch (error) {
      this.logger.error(`Failed to update streak for user ${idUser}`, error);
    }
  }

  /**
   * Hàm tính XP dựa trên level và band score
   * - Low: hệ số 1.0
   * - Mid: hệ số 1.5
   * - High: hệ số 2.0
   */
  private calculateXp(
    level: 'Low' | 'Mid' | 'High' | 'Great',
    band: number,
  ): number {
    const levelMultiplier = level === 'Low' ? 1 : level === 'Mid' ? 1.5 : 2.0;

    const xp = Math.max(0, (band - 5) * 10 * levelMultiplier);
    return Math.round(xp);
  }

  /**
   * Cập nhật XP của user và kiểm tra nếu đủ để lên level mới
   */
  private async updateUserXpAndLevel(userId: string, xpGained: number) {
    const user = await this.databaseService.user.findUnique({
      where: { idUser: userId },
    });

    if (!user) return;

    let newXp = user.xp + xpGained;
    let currentLevel = user.level ?? 'Low';
    let xpToNext = user.xpToNext ?? 100;

    while (newXp >= xpToNext) {
      newXp -= xpToNext;
      currentLevel = this.getNextLevel(currentLevel);
      xpToNext = updateXpToNext(currentLevel);
    }

    await this.databaseService.user.update({
      where: { idUser: userId },
      data: {
        xp: newXp,
        level: currentLevel,
        xpToNext,
      },
    });
  }

  /**
   * Trả về level tiếp theo
   */
  private getNextLevel(level: 'Low' | 'Mid' | 'High' | 'Great') {
    switch (level) {
      case 'Low':
        return 'Mid';
      case 'Mid':
        return 'High';
      case 'High':
        return 'Great';
      default:
        return 'Great';
    }
  }

  async findAllTestResults(pagination: { page: number; limit: number; skip: number }) {
    const { page, limit, skip } = pagination;
    const [data, total] = await this.databaseService.$transaction([
      this.databaseService.userTestResult.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          idTestResult: true,
          idUser: true,
          idTest: true,
          bandScore: true,
          score: true,
          status: true,
          startedAt: true,
          finishedAt: true,
          createdAt: true,
          user: { select: { idUser: true, nameUser: true, avatar: true } },
          test: { select: { idTest: true, title: true, testType: true } },
        },
      }),
      this.databaseService.userTestResult.count(),
    ]);

    return {
      message: 'Test results retrieved successfully',
      data,
      status: 200,
      meta: { page, limit, total },
    };
  }

  /**
   * Calculate IELTS band score with separate conversion tables
   * for Reading (Academic) and Listening.
   */
  private calculateBandScore(correct: number, testType: TestType): number {
    if (testType === TestType.LISTENING) {
      return this.calculateListeningBand(correct);
    }
    return this.calculateReadingBand(correct);
  }

  private calculateListeningBand(correct: number): number {
    if (correct >= 39) return 9.0;
    if (correct >= 37) return 8.5;
    if (correct >= 35) return 8.0;
    if (correct >= 32) return 7.5;
    if (correct >= 30) return 7.0;
    if (correct >= 26) return 6.5;
    if (correct >= 23) return 6.0;
    if (correct >= 18) return 5.5;
    if (correct >= 16) return 5.0;
    if (correct >= 13) return 4.5;
    if (correct >= 10) return 4.0;
    if (correct >= 8) return 3.5;
    if (correct >= 6) return 3.0;
    if (correct >= 4) return 2.5;
    if (correct >= 2) return 2.0;
    if (correct >= 1) return 1.0;
    return 0.0;
  }

  private calculateReadingBand(correct: number): number {
    if (correct >= 39) return 9.0;
    if (correct >= 37) return 8.5;
    if (correct >= 35) return 8.0;
    if (correct >= 33) return 7.5;
    if (correct >= 30) return 7.0;
    if (correct >= 27) return 6.5;
    if (correct >= 23) return 6.0;
    if (correct >= 19) return 5.5;
    if (correct >= 15) return 5.0;
    if (correct >= 13) return 4.5;
    if (correct >= 10) return 4.0;
    if (correct >= 8) return 3.5;
    if (correct >= 6) return 3.0;
    if (correct >= 4) return 2.5;
    if (correct >= 2) return 2.0;
    if (correct >= 1) return 1.0;
    return 0.0;
  }

  async getAllAnswerInTestResult(idTestResult: string, idUser: string) {
    const testInfo = await this.databaseService.userTestResult.findUnique({
      where: { idTestResult, idUser, status: TestStatus.FINISHED },
      select: {
        test: {
          select: {
            testType: true,
          },
        },
      },
    });

    if (!testInfo) throw new NotFoundException('Test result not found');
    let data: any;

    if (testInfo?.test.testType === TestType.WRITING) {
      data = await this.databaseService.userTestResult.findUnique({
        where: { idTestResult, idUser, status: TestStatus.FINISHED },
        include: {
          test: {
            include: {
              writingTasks: {
                orderBy: {
                  taskType: 'asc',
                },
              },
            },
          },
          writingSubmissions: true,
        },
      });
    } else if (testInfo?.test.testType === TestType.SPEAKING) {
      data = await this.databaseService.userTestResult.findUnique({
        where: {
          idTestResult,
          idUser,
          status: TestStatus.FINISHED,
        },
        include: {
          test: {
            include: {
              speakingTasks: {
                include: {
                  questions: true,
                },
                orderBy: {
                  part: 'asc',
                },
              },
            },
          },
          speakingSubmissions: true,
        },
      });
    } else {
      data = await this.databaseService.userTestResult.findFirst({
        where: {
          idTestResult,
          idUser,
          status: TestStatus.FINISHED,
        },
        orderBy: {
          updatedAt: 'desc',
        },
        include: {
          userAnswers: true,
          test: {
            include: {
              parts: {
                orderBy: { order: 'asc' },
                include: {
                  passage: true,
                  questionGroups: {
                    orderBy: { order: 'asc' },
                    include: {
                      questions: {
                        orderBy: { order: 'asc' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
    }
    if (!data) throw new NotFoundException('Test result not found');

    return {
      message: 'Test result and answers retrieved successfully',
      data,
      status: 200,
    };
  }

  async getWritingDraft(idTestResult: string, idUser: string) {
    const result = await this.databaseService.userTestResult.findFirst({
      where: { idTestResult, idUser, status: 'IN_PROGRESS', test: { testType: 'WRITING' } },
      select: {
        writingDraft: true,
        writingSubmissions: {
          where: { gradingRevision: null },
          orderBy: { submittedAt: 'asc' },
          select: { idWritingTask: true, submissionText: true },
        },
      },
    });
    if (!result) throw new NotFoundException('Writing attempt not found');
    return { writingSubmissions: result.writingDraft ?? result.writingSubmissions };
  }

  async saveWritingDraft(idTestResult: string, idUser: string, body: FinishTestWritingDto) {
    const writingSubmissions = body.writingSubmissions ?? [];
    const tasks = await this.databaseService.writingTask.findMany({
      where: { idWritingTask: { in: writingSubmissions.map((task) => task.idWritingTask) },
        test: { userTestResults: { some: { idTestResult, idUser } } } },
      select: { idWritingTask: true },
    });
    if (tasks.length !== writingSubmissions.length) {
      throw new BadRequestException('Invalid or duplicate writing task');
    }
    const updated = await this.databaseService.userTestResult.updateMany({
      where: { idTestResult, idUser, status: 'IN_PROGRESS', test: { testType: 'WRITING' } },
      data: { writingDraft: writingSubmissions.map(({ idWritingTask, submissionText }) => ({
        idWritingTask, submissionText,
      })) },
    });
    if (!updated.count) throw new NotFoundException('Writing attempt not found');
    return { saved: true };
  }

  async finishTestWriting(
    idTestResult: string,
    idUser: string,
    body?: FinishTestWritingDto,
  ) {
    const testResult = await this.databaseService.userTestResult.findUnique({
      where: { idTestResult },
      include: { test: true },
    });

    if (!testResult) throw new NotFoundException('Test result not found');
    if (testResult.idUser !== idUser) {
      throw new BadRequestException(
        'You do not have permission to finish this test',
      );
    }
    if (testResult.test.testType !== TestType.WRITING) {
      throw new BadRequestException('This endpoint is for Writing tests only.');
    }
    if (testResult.status === 'FINISHED') {
      return {
        message: 'Writing test already submitted.',
        data: { idTestResult, finishedAt: testResult.finishedAt, bandScore: testResult.bandScore },
        status: 200,
      };
    }
    if (testResult.status !== 'IN_PROGRESS') {
      throw new BadRequestException('This test is not in progress.');
    }

    const submitted = (body?.writingSubmissions ?? []).filter((item) =>
      item.submissionText.trim(),
    );
    const tasks = await this.databaseService.writingTask.findMany({
      where: {
        idTest: testResult.idTest,
        idWritingTask: { in: submitted.map((item) => item.idWritingTask) },
      },
      select: { idWritingTask: true, taskType: true },
    });
    if (tasks.length !== submitted.length) {
      throw new BadRequestException('Invalid or duplicate writing task');
    }
    const taskMap = new Map(tasks.map((task) => [task.idWritingTask, task]));
    const submittedCount = submitted.length;
    const submissionsDetails: SubmissionDetail[] = submitted.map((item) => ({
      ...item,
      taskType: taskMap.get(item.idWritingTask)!.taskType,
      aiDetailedFeedback: null,
      score: null,
    }));
    const bandScore = 0;
    const finishedAt = new Date();

    await this.databaseService.$transaction(async (tx) => {
      const result = await tx.userTestResult.updateMany({
        where: { idTestResult, idUser, status: 'IN_PROGRESS' },
        data: {
          status: 'FINISHED',
          finishedAt,
          bandScore,
          totalQuestions: submittedCount,
          writingDraft: Prisma.DbNull,
        },
      });
      if (!result.count) throw new BadRequestException('This test is not in progress.');

      const existing = await tx.userWritingSubmission.findMany({
        where: { idTestResult },
        orderBy: { submittedAt: 'desc' },
        select: { idWritingSubmission: true, idWritingTask: true },
      });
      const retained: string[] = [];
      for (const { idWritingTask, submissionText } of submitted) {
        const previous = existing.find((item) => item.idWritingTask === idWritingTask);
        const grading = {
          submissionText,
          gradingRevision: randomUUID(),
          gradingDispatchPending: true,
          aiGradingStatus: 'PENDING' as const,
        };
        const submission = previous
          ? await tx.userWritingSubmission.update({
              where: { idWritingSubmission: previous.idWritingSubmission },
              data: {
                ...grading,
                aiOverallScore: null,
                aiDetailedFeedback: Prisma.DbNull,
                gradedAt: null,
              },
            })
          : await tx.userWritingSubmission.create({
              data: { ...grading, idUser, idTestResult, idWritingTask },
            });
        retained.push(submission.idWritingSubmission);
      }
      await tx.userWritingSubmission.deleteMany({
        where: { idTestResult, idWritingSubmission: { notIn: retained } },
      });
    });

    const xpGained = await this.calculateXpGained(
      idUser,
      testResult.idTest,
      idTestResult,
      testResult.test.level,
      bandScore,
    );
    await this.handleXpAndStreak(idUser, xpGained);
    await this.writingService.dispatchWritingGrading(idTestResult);

    // Mark daily study-planner task complete (best-effort)
    await this.markDailyTaskComplete(idUser, TestType.WRITING);

    // Hook B: enqueue per-taskType (TASK1/TASK2) tracking. Worker picks up after grading ready.
    try {
      await this.rabbitMQService.publishGradingTrackPerf({
        type: 'track_question_type_performance',
        idUser,
        idTestResult,
        skillType: 'WRITING',
        enqueuedAt: new Date().toISOString(),
      });
    } catch (error) {
      this.logger.error(`Failed to enqueue track_perf for writing user ${idUser}`, error);
    }

    return {
      message:
        'Writing test submitted. AI grading in progress; bandScore will update shortly.',
      data: {
        idTestResult,
        xpGained,
        bandScore,
        breakdown: {
          task1Score: 0,
          task2Score: 0,
        },
        submissions: submissionsDetails,
        finishedAt,
        submissionsCount: submittedCount,
      },
      status: 200,
    };
  }

  async finishTestSpeaking(
    idTestResult: string,
    idUser: string,
    files: {
      part1Audio?: Express.Multer.File[];
      part2Audio?: Express.Multer.File[];
      part3Audio?: Express.Multer.File[];
    } = {},
    _body?: FinishTestSpeakingDto,
  ) {
    const testResult = await this.databaseService.userTestResult.findUnique({
      where: { idTestResult, idUser },
      include: { test: { include: { speakingTasks: true } } },
    });
    if (!testResult) throw new NotFoundException('Test result not found');
    if (testResult.test.testType !== TestType.SPEAKING) {
      throw new BadRequestException('This endpoint is for Speaking tests only.');
    }
    if (testResult.status === 'FINISHED') {
      return {
        message: 'Speaking test already submitted.',
        data: { idTestResult, finishedAt: testResult.finishedAt, bandScore: testResult.bandScore },
        status: 200,
      };
    }
    if (testResult.status !== 'IN_PROGRESS') {
      throw new BadRequestException('This test is not in progress.');
    }

    const tasks = testResult.test.speakingTasks;
    if (!tasks.length) throw new BadRequestException('This test is missing speaking tasks.');
    const parts = [
      { part: SpeakingPartType.PART1, file: files.part1Audio?.[0] },
      { part: SpeakingPartType.PART2, file: files.part2Audio?.[0] },
      { part: SpeakingPartType.PART3, file: files.part3Audio?.[0] },
    ];
    const pendingUploads = parts
      .filter(({ file }) => Boolean(file))
      .map(({ part, file }) => {
        const task = tasks.find((candidate) => candidate.part === part);
        if (!task) throw new BadRequestException(`This test is missing ${part}.`);
        return { part, idSpeakingTask: task.idSpeakingTask, file: file! };
      });

    const finishedAt = new Date();
    const finalized = await this.databaseService.$transaction(async (tx) => {
      const claimed = await tx.userTestResult.updateMany({
        where: { idTestResult, idUser, status: 'IN_PROGRESS' },
        data: { status: 'FINISHED', finishedAt, bandScore: 0 },
      });
      if (!claimed.count) return null;

      const previous = await tx.userSpeakingSubmission.findMany({
        where: { idTestResult, idUser },
        orderBy: [{ submittedAt: 'desc' }, { idSpeakingSubmission: 'desc' }],
      });
      const retained: ((typeof previous)[number] & {
        part: SpeakingPartType;
        pendingFile?: Express.Multer.File;
      })[] = [];
      for (const task of tasks) {
        const existing = previous.find(({ idSpeakingTask }) => idSpeakingTask === task.idSpeakingTask);
        const pendingUpload = pendingUploads.find(({ idSpeakingTask }) => idSpeakingTask === task.idSpeakingTask);
        if (!pendingUpload && (!existing || pendingUploads.length)) continue;

        if (existing && !pendingUpload && (existing.aiGradingStatus === 'COMPLETED' || existing.aiGradingStatus === 'FAILED')) {
          retained.push({ ...existing, part: task.part });
          continue;
        }

        const grading = {
          gradingRevision: randomUUID(),
          // Only mark ready for RabbitMQ dispatch immediately when audioUrl is already stored;
          // freshly uploaded buffers will flip gradingDispatchPending=true right after Cloudinary finishes.
          gradingDispatchPending: !pendingUpload,
          aiGradingStatus: 'PENDING' as const,
          aiOverallScore: null,
          aiDetailedFeedback: Prisma.DbNull,
          gradedAt: null,
        };
        const stored = existing
          ? await tx.userSpeakingSubmission.update({
              where: { idSpeakingSubmission: existing.idSpeakingSubmission },
              data: {
                ...grading,
                ...(pendingUpload && { audioUrl: '', transcript: null }),
              },
            })
          : await tx.userSpeakingSubmission.create({
              data: {
                ...grading,
                idUser,
                idTestResult,
                idSpeakingTask: task.idSpeakingTask,
                audioUrl: '',
              },
            });
        retained.push({
          ...stored,
          part: task.part,
          pendingFile: pendingUpload?.file,
        });
      }

      await tx.userSpeakingSubmission.deleteMany({
        where: {
          idTestResult,
          idSpeakingSubmission: { notIn: retained.map(({ idSpeakingSubmission }) => idSpeakingSubmission) },
        },
      });
      const score = retained.reduce((sum, row) => sum + (row.aiGradingStatus === 'COMPLETED' ? row.aiOverallScore ?? 0 : 0), 0);
      const bandScore = retained.length && retained.every((row) => row.aiGradingStatus !== 'PENDING')
        ? Math.round((score / retained.length) * 2) / 2
        : 0;
      await tx.userTestResult.update({
        where: { idTestResult },
        data: { totalQuestions: retained.length, bandScore },
      });
      return { submissions: retained, bandScore };
    });

    if (!finalized) {
      const current = await this.databaseService.userTestResult.findUniqueOrThrow({ where: { idTestResult, idUser } });
      if (current.status !== 'FINISHED') throw new BadRequestException('This test is not in progress.');
      return {
        message: 'Speaking test already submitted.',
        data: { idTestResult, finishedAt: current.finishedAt, bandScore: current.bandScore },
        status: 200,
      };
    }

    const { bandScore, submissions } = finalized;

    // Upload audio to Cloudinary, dispatch RabbitMQ grading, and update XP/streak asynchronously
    // so the browser transitions to the AI Grading Loading screen immediately (<500ms).
    void this.processSpeakingSubmissionAsync(
      idUser,
      testResult.idTest,
      idTestResult,
      testResult.test.level,
      bandScore,
      submissions,
    );

    return {
      message: 'Speaking test submitted.',
      data: {
        idTestResult,
        xpGained: 0,
        bandScore,
        breakdown: Object.fromEntries(parts.map(({ part }) => [
          part,
          submissions.find((row) => row.part === part)?.aiOverallScore ?? 0,
        ])),
        submissions: submissions.map((row) => ({
          part: row.part,
          idSpeakingSubmission: row.idSpeakingSubmission,
          audioUrl: row.audioUrl,
          transcript: row.transcript,
          aiDetailedFeedback: row.aiDetailedFeedback,
          score: row.aiOverallScore,
        })),
        finishedAt,
        submissionsCount: submissions.length,
      },
      status: 200,
    };
  }

  private async processSpeakingSubmissionAsync(
    idUser: string,
    idTest: string,
    idTestResult: string,
    level: Level,
    bandScore: number,
    submissions: Array<{
      idSpeakingSubmission: string;
      part: SpeakingPartType;
      pendingFile?: Express.Multer.File;
    }>,
  ): Promise<void> {
    try {
      const filesToUpload = submissions.filter((row) => Boolean(row.pendingFile));
      if (filesToUpload.length > 0) {
        await Promise.all(
          filesToUpload.map(async (row) => {
            try {
              const audioUrl = await this.speakingService.uploadAudio(row.pendingFile!);
              await this.databaseService.userSpeakingSubmission.update({
                where: { idSpeakingSubmission: row.idSpeakingSubmission },
                data: { audioUrl, gradingDispatchPending: true },
              });
            } catch (uploadError) {
              this.logger.error(
                `Failed to upload speaking audio for submission ${row.idSpeakingSubmission}`,
                uploadError,
              );
              await this.databaseService.userSpeakingSubmission.update({
                where: { idSpeakingSubmission: row.idSpeakingSubmission },
                data: {
                  aiGradingStatus: 'FAILED',
                  gradingDispatchPending: false,
                  gradedAt: new Date(),
                  aiDetailedFeedback: {
                    error: 'Không thể tải bản ghi âm lên hệ thống lưu trữ. Vui lòng thử nộp lại.',
                  },
                },
              });
            }
          }),
        );
      }

      await this.speakingService.dispatchSpeakingGrading(idTestResult);

      const xpGained = await this.calculateXpGained(idUser, idTest, idTestResult, level, bandScore);
      await this.handleXpAndStreak(idUser, xpGained);
      await this.markDailyTaskComplete(idUser, TestType.SPEAKING);

      if (submissions.length) {
        try {
          await this.rabbitMQService.publishGradingTrackPerf({
            type: 'track_question_type_performance',
            idUser,
            idTestResult,
            skillType: 'SPEAKING',
            enqueuedAt: new Date().toISOString(),
          });
        } catch (error) {
          this.logger.error(`Failed to enqueue track_perf for speaking user ${idUser}`, error);
        }
      }
    } catch (error) {
      this.logger.error(
        `Async speaking post-submit pipeline failed for result ${idTestResult}`,
        error,
      );
    }
  }

  /**
   * Per-result breakdown: for R/L, group user answers by questionType (correct/total).
   * For W, group submissions by writingTask.taskType (avg score).
   * For S, group submissions by speakingTask.part (avg score).
   * Used by FE result page + Weakness card.
   */
  async getResultBreakdown(idTestResult: string, idUser: string) {
    const testResult = await this.databaseService.userTestResult.findFirst({
      where: { idTestResult, idUser, status: TestStatus.FINISHED },
      include: { test: { select: { testType: true } } },
    });
    if (!testResult) {
      throw new NotFoundException('Test result not found');
    }

    const testType = testResult.test.testType;

    if (testType === TestType.READING || testType === TestType.LISTENING) {
      const answers = await this.databaseService.userAnswer.findMany({
        where: { idTestResult, idUser },
        select: { answerType: true, isCorrect: true },
      });
      const grouped = new Map<string, { total: number; correct: number }>();
      for (const a of answers) {
        const cur = grouped.get(a.answerType) ?? { total: 0, correct: 0 };
        cur.total++;
        if (a.isCorrect) cur.correct++;
        grouped.set(a.answerType, cur);
      }
      const breakdown = Array.from(grouped.entries()).map(([questionType, s]) => ({
        questionType,
        total: s.total,
        correct: s.correct,
        accuracy: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
      }));
      return { skillType: testType, kind: 'per_question_type', breakdown };
    }

    if (testType === TestType.WRITING) {
      const submissions = await this.databaseService.userWritingSubmission.findMany({
        where: { idTestResult, idUser },
        include: { writingTask: { select: { taskType: true } } },
      });
      const grouped = new Map<string, { total: number; scoreSum: number }>();
      for (const s of submissions) {
        const key = s.writingTask.taskType;
        const cur = grouped.get(key) ?? { total: 0, scoreSum: 0 };
        cur.total++;
        if (s.aiOverallScore != null) cur.scoreSum += s.aiOverallScore;
        grouped.set(key, cur);
      }
      const breakdown = Array.from(grouped.entries()).map(([taskType, s]) => ({
        questionType: taskType,
        total: s.total,
        avgScore: s.total > 0 ? Math.round((s.scoreSum / s.total) * 10) / 10 : 0,
      }));
      return { skillType: testType, kind: 'per_task_type', breakdown };
    }

    if (testType === TestType.SPEAKING) {
      const submissions = await this.databaseService.userSpeakingSubmission.findMany({
        where: { idTestResult, idUser },
        include: { speakingTask: { select: { part: true } } },
      });
      const grouped = new Map<string, { total: number; scoreSum: number }>();
      for (const s of submissions) {
        const key = s.speakingTask.part;
        const cur = grouped.get(key) ?? { total: 0, scoreSum: 0 };
        cur.total++;
        if (s.aiOverallScore != null) cur.scoreSum += s.aiOverallScore;
        grouped.set(key, cur);
      }
      const breakdown = Array.from(grouped.entries()).map(([part, s]) => ({
        questionType: part,
        total: s.total,
        avgScore: s.total > 0 ? Math.round((s.scoreSum / s.total) * 10) / 10 : 0,
      }));
      return { skillType: testType, kind: 'per_part', breakdown };
    }

    throw new BadRequestException(`Unknown test type: ${testType}`);
  }

  /**
   * Best-effort: mark today daily-planner task complete for the given test type.
   * study-planner.service reads `UserDailyTaskCompletion` to compute `dailyTasks[i].completed`
   * and `weeklyPlan[*].tasks[i].completed` — without this row, submitting a real test
   * would still show "Làm ngay" badge in /study-planner and /homepage.
   */
  private async markDailyTaskComplete(idUser: string, testType: string): Promise<void> {
    const idStudyPlan = 'current-plan';
    const skillMap: Record<string, string> = {
      [TestType.READING]: 'READING',
      [TestType.LISTENING]: 'LISTENING',
      [TestType.WRITING]: 'WRITING',
      [TestType.SPEAKING]: 'SPEAKING',
    };
    const taskType = skillMap[testType];
    if (!taskType) return;
    const today = getStudyDay();
    try {
      await this.databaseService.userDailyTaskCompletion.upsert({
        where: {
          idUser_idStudyPlan_taskType_date: { idUser, idStudyPlan, taskType, date: today },
        },
        create: { idUser, idStudyPlan, taskType, date: today, completed: true, completedAt: new Date() },
        update: { completed: true, completedAt: new Date() },
      });
      this.logger.log(`[markDailyTaskComplete] upserted ${taskType} for ${idUser} on ${today.toISOString().split('T')[0]}`);
      // Invalidate study-planner weekly cache so next /study-planner/plan picks up the change.
      // Match keys used by StudyPlannerService (line 900-904).
      await this.cache.del(`proficiency:${idUser}`);
      await this.cache.del(`weekly:${idUser}:0`);
      await this.cache.del(`weekly:${idUser}:1`);
      await this.cache.del(`study-plan:${idUser}:6`);
      await this.cache.del(`study-plan:${idUser}:3`);
      await this.cache.del(`study-plan:${idUser}:12`);
      await this.cache.del(`part-perf:${idUser}`);
      await this.cache.del(`statistics:overall:${idUser}`);
      await this.cache.del(`statistics:daily:${idUser}`);
      await this.cache.del(`statistics:overview:${idUser}`);
      await this.cache.del(`best-band:${idUser}`);
      await this.cache.del(`skill-status:${idUser}`);
      // Invalidate study-planner weak-skills cache
      await this.cache.del(`weak-skills:${idUser}:2`);
      await this.cache.del(`weak-skills:${idUser}:3`);
      this.logger.log(`[markDailyTaskComplete] cache invalidated for ${idUser}`);
    } catch (err) {
      this.logger.warn(`Failed to mark daily task ${taskType} complete for ${idUser}`, err as any);
    }
  }
}
