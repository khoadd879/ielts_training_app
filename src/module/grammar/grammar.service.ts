import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProficiencyLevel } from '@prisma/client';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { CreateGrammarDto } from './dto/create-grammar.dto';
import { UpdateGrammarDto } from './dto/update-grammar.dto';
import {
  CreateGrammarExerciseDto,
  UpdateGrammarExerciseDto,
} from './dto/grammar-exercise.dto';
import { DatabaseService } from 'src/database/database.service';
import { Role } from '@prisma/client';
import { fisherYatesShuffle } from 'src/common/shuffle.util';
import { getStudyDay } from 'src/core/utils/study-day.util';

@Injectable()
export class GrammarService {
  constructor(
    private readonly databaseService: DatabaseService,
    @Inject(CACHE_MANAGER) private cache: Cache,
  ) {}

  private async existingUser(idUser: string) {
    const user = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!user) throw new BadRequestException('User not found');
    return user;
  }

  async create(createGrammarDto: CreateGrammarDto, idUser: string) {
    const user = await this.databaseService.user.findUnique({
      where: { idUser },
    });

    if (!user || (user.role !== Role.ADMIN && user.role !== Role.GIAOVIEN)) {
      throw new ForbiddenException(
        'You do not have permission to perform this action.',
      );
    }

    const { title, explanation, commonMistakes, examples, level, order } =
      createGrammarDto;

    const newGrammar = await this.databaseService.grammar.create({
      data: {
        title,
        explanation,
        commonMistakes,
        examples,
        level,
        order,
      },
    });

    return {
      message: 'Grammar created successfully',
      data: newGrammar,
      status: 201,
    };
  }

  async updateGrammar(
    idGrammar: string,
    updateGrammarDto: UpdateGrammarDto,
    idUser: string,
  ) {
    const existingGrammar = await this.databaseService.grammar.findUnique({
      where: { idGrammar },
    });

    if (!existingGrammar) {
      throw new BadRequestException('Grammar not found.');
    }

    const user = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!user || (user.role !== Role.ADMIN && user.role !== Role.GIAOVIEN)) {
      throw new ForbiddenException(
        'You do not have permission to perform this action.',
      );
    }

    const { title, explanation, commonMistakes, examples, level, order } =
      updateGrammarDto;

    const data = await this.databaseService.grammar.update({
      where: { idGrammar },
      data: {
        title,
        explanation,
        commonMistakes,
        examples,
        level,
        order,
      },
    });

    return {
      message: 'Grammar updated successfully',
      data,
      status: 200,
    };
  }

  async remove(idGrammar: string, idUser: string) {
    const existingGrammar = await this.databaseService.grammar.findUnique({
      where: { idGrammar },
    });
    if (!existingGrammar) {
      throw new BadRequestException('Grammar not found.');
    }
    const user = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!user || (user.role !== Role.ADMIN && user.role !== Role.GIAOVIEN)) {
      throw new ForbiddenException(
        'You do not have permission to perform this action.',
      );
    }

    await this.databaseService.grammar.delete({
      where: { idGrammar },
    });

    return {
      message: 'Grammar deleted successfully',
      status: 200,
    };
  }

  async findAll() {
    const data = await this.databaseService.grammar.findMany({
      orderBy: [
        { exercises: { _count: 'desc' } },
        { order: 'asc' },
        { createdAt: 'asc' },
      ],
      include: {
        _count: {
          select: { exercises: true },
        },
        categories: {
          select: { idGrammarCategory: true },
        },
      },
    });
    return {
      message: 'Grammars retrieved successfully',
      data,
      status: 200,
    };
  }

  private parseJsonArray(raw: unknown): unknown[] {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  private normalizeExamples(
    raw: unknown,
  ): Array<{ sentence: string; note?: string }> {
    const items = this.parseJsonArray(raw);
    const result: Array<{ sentence: string; note?: string }> = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const sentence =
        typeof obj.sentence === 'string' ? obj.sentence.trim() : '';
      if (!sentence) continue;
      const note = typeof obj.note === 'string' ? obj.note.trim() : '';
      result.push(note ? { sentence, note } : { sentence });
    }
    return result;
  }

  private normalizeCommonMistakes(
    raw: unknown,
  ): Array<{ wrong: string; right: string; explanation?: string }> {
    const items = this.parseJsonArray(raw);
    const result: Array<{
      wrong: string;
      right: string;
      explanation?: string;
    }> = [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (Boolean(obj.type) && obj.type !== 'error_correction') {
        continue;
      }
      const wrongRaw =
        typeof obj.wrong === 'string'
          ? obj.wrong
          : typeof obj.mistake === 'string'
            ? obj.mistake
            : '';
      const rightRaw =
        typeof obj.right === 'string'
          ? obj.right
          : typeof obj.correction === 'string'
            ? obj.correction
            : typeof obj.correct === 'string'
              ? obj.correct
              : '';
      const wrong = wrongRaw.trim();
      const right = rightRaw.trim();
      if (!wrong || !right || wrong.toLowerCase() === right.toLowerCase()) {
        continue;
      }
      const explanation =
        typeof obj.explanation === 'string' ? obj.explanation.trim() : '';
      result.push(
        explanation ? { wrong, right, explanation } : { wrong, right },
      );
    }
    return result;
  }

  async getLessonDetail(idGrammar: string, idUser: string) {
    const grammar = await this.databaseService.grammar.findUnique({
      where: { idGrammar },
      include: {
        _count: { select: { exercises: true } },
      },
    });

    if (!grammar) {
      throw new NotFoundException('Grammar topic not found');
    }

    const now = new Date();
    const [prof, srRecords] = await Promise.all([
      this.databaseService.userGrammarProficiency.findUnique({
        where: { idUser_idGrammar: { idUser, idGrammar } },
      }),
      this.databaseService.userGrammarExerciseSR.findMany({
        where: { idUser, nextReviewAt: { lte: now } },
        select: { idExercise: true },
      }),
    ]);

    const dueExerciseIds = srRecords.map((r) => r.idExercise);
    const dueExercises = dueExerciseIds.length
      ? await this.databaseService.grammarExercise.findMany({
          where: { id: { in: dueExerciseIds }, idGrammar },
          select: { id: true },
        })
      : [];

    const exerciseCount = grammar._count?.exercises ?? 0;
    const totalAttempts = prof?.totalAttempts ?? 0;
    const correctCount = prof?.correctCount ?? 0;
    const wrongCount = prof?.wrongCount ?? 0;
    const violations = prof?.violations ?? 0;
    const accuracy =
      totalAttempts > 0 ? Math.round((correctCount / totalAttempts) * 100) : 0;
    const percentage =
      exerciseCount > 0
        ? Math.min(100, Math.round((totalAttempts / exerciseCount) * 100))
        : 0;

    return {
      message: 'Grammar lesson retrieved successfully',
      status: 200,
      data: {
        idGrammar: grammar.idGrammar,
        title: grammar.title,
        explanation: grammar.explanation,
        level: grammar.level,
        cefr: this.levelToCefr(grammar.level as unknown as string),
        examples: this.normalizeExamples(grammar.examples),
        commonMistakes: this.normalizeCommonMistakes(grammar.commonMistakes),
        exerciseCount,
        dueCount: dueExercises.length,
        progress: {
          proficiency: prof?.proficiency ?? ProficiencyLevel.UNKNOWN,
          totalAttempts,
          correctCount,
          wrongCount,
          accuracy,
          violations,
          percentage,
        },
      },
    };
  }

  // Map Level enum (IELTS band) -> CEFR display label used by the magicpath
  // Grammar canvas. Best-effort mapping; admins/teachers still set the source
  // value (Low|Mid|High|Great).
  private levelToCefr(level: string) {
    switch (level) {
      case 'Low':
        return 'A2';
      case 'Mid':
        return 'B2';
      case 'High':
        return 'C1';
      case 'Great':
        return 'C2';
      default:
        return 'B1';
    }
  }

  private calculateProficiency(
    violations: number,
    correctCount: number,
    totalAttempts: number,
    consecutiveCorrect: number,
  ): { level: ProficiencyLevel; reason: string } {
    if (totalAttempts < 3 && violations === 0 && consecutiveCorrect < 3) {
      return { level: ProficiencyLevel.UNKNOWN, reason: 'Chưa đủ data' };
    }

    const accuracy = totalAttempts > 0 ? correctCount / totalAttempts : 0;
    const accuracyPercent = Math.round(accuracy * 100);

    // ✨ HOÀN THÀNH
    if (
      consecutiveCorrect >= 10 ||
      (consecutiveCorrect >= 5 && accuracy >= 0.9)
    ) {
      return {
        level: ProficiencyLevel.MASTERED,
        reason: `Streak ${consecutiveCorrect} đúng liên tiếp`,
      };
    }

    // 🟢 TỐT
    if (
      consecutiveCorrect >= 5 ||
      (consecutiveCorrect >= 3 && accuracy >= 0.8)
    ) {
      return {
        level: ProficiencyLevel.STRONG,
        reason: `Streak ${consecutiveCorrect} đúng, accuracy ${accuracyPercent}%`,
      };
    }

    // 🟡 TRUNG BÌNH
    if (accuracy >= 0.5 || consecutiveCorrect >= 3) {
      return { level: ProficiencyLevel.MEDIUM, reason: `Accuracy ${accuracyPercent}%` };
    }

    // 🔴 CẦN CẢI THIỆN
    if (violations > 0) {
      return {
        level: ProficiencyLevel.WEAK,
        reason: `Còn ${violations} violations chưa khắc phục`,
      };
    }
    return {
      level: ProficiencyLevel.WEAK,
      reason: `Sai nhiều (${accuracyPercent}%)`,
    };
  }

  // Learning summary for the hero / dashboard card on the student Grammar
  // page. All values are computed on-read from existing tables — no schema
  // changes.
  async getLearningSummary(idUser: string) {
    await this.existingUser(idUser);

    // 1. Total grammar topics visible to the learner = grammars in any
    //    category the user can see (system + own user-categories).
    const userCategories = await this.databaseService.grammarCategory.findMany({
      where: { OR: [{ idUser: null }, { idUser }] },
      select: { idGrammarCategory: true },
    });
    const categoryIds = userCategories.map((c) => c.idGrammarCategory);
    const totalTopics = categoryIds.length
      ? await this.databaseService.grammarsOnCategories.count({
          where: { idGrammarCategory: { in: categoryIds } },
        })
      : 0;

    // 2. Mastered count = proficiency == "mastered" (ProficiencyLevel.MASTERED)
    //    for grammars the user can see. Per CLAUDE.md schema rules, status
    //    enum values are English. /grammar/dashboard uses the same filter so
    //    the two endpoints stay consistent.
    const visibleGrammarIds = categoryIds.length
      ? (
          await this.databaseService.grammarsOnCategories.findMany({
            where: { idGrammarCategory: { in: categoryIds } },
            select: { idGrammar: true },
          })
        ).map((g) => g.idGrammar)
      : [];
    const mastered =
      visibleGrammarIds.length > 0
        ? await this.databaseService.userGrammarProficiency.count({
            where: {
              idUser,
              proficiency: ProficiencyLevel.MASTERED,
              idGrammar: { in: visibleGrammarIds },
            },
          })
        : 0;

    // 3. Overall accuracy from exercise results (latest attempt per exercise).
    const exerciseResults =
      await this.databaseService.userGrammarExerciseResult.findMany({
        where: { idUser },
        select: { isCorrect: true, attemptedAt: true },
      });
    const totalAttempts = exerciseResults.length;
    const correctAttempts = exerciseResults.filter((r) => r.isCorrect).length;
    const overallAccuracy = totalAttempts
      ? Math.round((correctAttempts / totalAttempts) * 100)
      : 0;

    // 4. Streak = consecutive days (ending today) the user did at least one
    //    exercise. Walk backward from today.
    let streakDays = 0;
    if (exerciseResults.length > 0) {
      const dayKey = (d: Date) => {
        const x = new Date(d);
        x.setHours(0, 0, 0, 0);
        return x.getTime();
      };
      const days = new Set(
        exerciseResults.map((r) => dayKey(new Date(r.attemptedAt))),
      );
      const cursor = new Date();
      cursor.setHours(0, 0, 0, 0);
      // If user didn't do anything today, start from yesterday so the streak
      // doesn't break just because they haven't opened the app yet.
      if (!days.has(cursor.getTime())) {
        cursor.setDate(cursor.getDate() - 1);
      }
      while (days.has(cursor.getTime())) {
        streakDays += 1;
        cursor.setDate(cursor.getDate() - 1);
      }
    }

    // 5. Weak areas = top 3 grammars with proficiency "weak" OR (low
    //    accuracy AND at least 1 attempt). We need their title + category
    //    info for the dashboard card.
    // Note: `proficiency` is stored as the Vietnamese label returned by
    // calculateProficiency (e.g. "cần cải thiện", "trung bình") — match those.
    const weakRows = await this.databaseService.userGrammarProficiency.findMany(
      {
        where: {
          idUser,
          OR: [{ proficiency: ProficiencyLevel.WEAK }, { proficiency: ProficiencyLevel.MEDIUM }],
        },
        take: 10,
      },
    );
    const weakGrammarIds = weakRows.map((r) => r.idGrammar);
    const weakGrammars = weakGrammarIds.length
      ? await this.databaseService.grammar.findMany({
          where: { idGrammar: { in: weakGrammarIds } },
          select: { idGrammar: true, title: true },
        })
      : [];
    const titleById = new Map(weakGrammars.map((g) => [g.idGrammar, g.title]));

    // Per-grammar accuracy for the weak candidates
    const accuracyByGrammar = new Map<
      string,
      { total: number; correct: number }
    >();
    if (weakGrammarIds.length) {
      const details =
        await this.databaseService.userGrammarExerciseResult.findMany({
          where: {
            idUser,
            exercise: { is: { idGrammar: { in: weakGrammarIds } } },
          },
          select: {
            isCorrect: true,
            exercise: { select: { idGrammar: true } },
          },
        });
      for (const d of details) {
        const gid = d.exercise.idGrammar;
        const cur = accuracyByGrammar.get(gid) || { total: 0, correct: 0 };
        cur.total += 1;
        if (d.isCorrect) cur.correct += 1;
        accuracyByGrammar.set(gid, cur);
      }
    }

    const weakAreas = weakRows
      .map((r) => {
        const acc = accuracyByGrammar.get(r.idGrammar);
        const accuracy =
          acc && acc.total > 0
            ? Math.round((acc.correct / acc.total) * 100)
            : 0;
        return {
          idGrammar: r.idGrammar,
          title: titleById.get(r.idGrammar) || 'Grammar',
          proficiency: r.proficiency,
          accuracy,
          attempts: acc?.total || 0,
        };
      })
      .filter((w) => w.proficiency === ProficiencyLevel.WEAK || w.accuracy < 70)
      .sort((a, b) => a.accuracy - b.accuracy)
      .slice(0, 3);

    return {
      message: 'Learning summary retrieved successfully',
      data: {
        totalTopics,
        mastered,
        overallAccuracy,
        streakDays,
        weakAreas,
      },
      status: 200,
    };
  }

  // Topics list for a specific category, enriched with proficiency + accuracy
  // for the requesting user. The frontend uses this to render the
  // categories/topics grid from the magicpath canvas.
  async getLearningTopics(idUser: string, idGrammarCategory: string) {
    await this.existingUser(idUser);

    const category = await this.databaseService.grammarCategory.findUnique({
      where: { idGrammarCategory },
      include: { user: true },
    });
    if (!category) throw new NotFoundException('Category not found');

    const isSystem = category.idUser === null;
    if (!isSystem && category.idUser !== idUser) {
      throw new ForbiddenException('You cannot view this category');
    }

    const items = await this.databaseService.grammarsOnCategories.findMany({
      where: { idGrammarCategory },
      orderBy: { grammar: { order: 'asc' } },
      include: {
        grammar: {
          include: {
            _count: { select: { exercises: true } },
          },
        },
      },
    });

    const grammars = items.map((i) => i.grammar);
    const grammarIds = grammars.map((g) => g.idGrammar);

    // Proficiency for these grammars
    const proficiencyRows = grammarIds.length
      ? await this.databaseService.userGrammarProficiency.findMany({
          where: { idUser, idGrammar: { in: grammarIds } },
        })
      : [];
    const proficiencyById = new Map(
      proficiencyRows.map((p) => [p.idGrammar, p.proficiency]),
    );

    // Accuracy per grammar
    const accuracyById = new Map<string, { total: number; correct: number }>();
    if (grammarIds.length) {
      const details =
        await this.databaseService.userGrammarExerciseResult.findMany({
          where: {
            idUser,
            exercise: { is: { idGrammar: { in: grammarIds } } },
          },
          select: {
            isCorrect: true,
            exercise: { select: { idGrammar: true } },
          },
        });
      for (const d of details) {
        const gid = d.exercise.idGrammar;
        const cur = accuracyById.get(gid) || { total: 0, correct: 0 };
        cur.total += 1;
        if (d.isCorrect) cur.correct += 1;
        accuracyById.set(gid, cur);
      }
    }

    const topics: Array<{
      id: string;
      title: string;
      desc: string;
      level: string;
      duration: number;
      exercises: number;
      progress: number;
      status: 'done' | 'current' | 'available' | 'locked';
      proficiency: ProficiencyLevel;
      accuracy: number;
    }> = [];

    for (let idx = 0; idx < grammars.length; idx++) {
      const g = grammars[idx];
      const prof = proficiencyById.get(g.idGrammar) || ProficiencyLevel.UNKNOWN;
      const acc = accuracyById.get(g.idGrammar) || { total: 0, correct: 0 };
      const accuracy =
        acc.total > 0 ? Math.round((acc.correct / acc.total) * 100) : 0;
      const total = g._count.exercises;
      const attempted = acc.total;
      const progress =
        total > 0 ? Math.min(100, Math.round((attempted / total) * 100)) : 0;
      const cefr = this.levelToCefr(g.level as unknown as string);

      // Status logic (mirrors the magicpath canvas semantics):
      //   done       = progress 100 OR proficiency STRONG OR accuracy >= 85
      //   current    = proficiency MEDIUM OR (attempted > 0 AND progress < 100)
      //   available  = never attempted AND previous topic done (or first)
      //   locked     = never attempted AND previous topic NOT done
      const isFirst = idx === 0;
      const previousTopic = idx > 0 ? topics[idx - 1] : null;
      const previousDone = previousTopic?.status === 'done';
      const status: 'done' | 'current' | 'available' | 'locked' =
        progress >= 100 || prof === ProficiencyLevel.STRONG || accuracy >= 85
          ? 'done'
          : prof === ProficiencyLevel.MEDIUM || attempted > 0
            ? 'current'
            : isFirst || previousDone
              ? 'available'
              : 'locked';

      topics.push({
        id: g.idGrammar,
        title: g.title,
        desc: g.explanation,
        level: cefr,
        duration: 10,
        exercises: total,
        progress,
        status,
        proficiency: prof,
        accuracy,
      });
    }

    // Category-level summary
    const doneCount = topics.filter((t) => t.status === 'done').length;

    return {
      message: 'Learning topics retrieved successfully',
      data: {
        category: {
          idGrammarCategory: category.idGrammarCategory,
          name: category.name,
          description: category.description,
          isSystem,
        },
        topics,
        summary: {
          total: topics.length,
          done: doneCount,
        },
      },
      status: 200,
    };
  }

  async findSystemCategories() {
    const data = await this.databaseService.grammarCategory.findMany({
      where: { idUser: null },
      include: {
        grammars: {
          include: { grammar: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return {
      message: 'System categories retrieved successfully',
      data,
      status: 200,
    };
  }

  async getDashboard(idUser: string) {
    const cacheKey = `grammar-dashboard:${idUser}`;
    const cached = await this.cache.get<any>(cacheKey);
    if (cached) return cached;

    // Get all grammar topics
    const allTopics = await this.databaseService.grammar.findMany({
      select: {
        idGrammar: true,
        title: true,
        level: true,
      },
    });

    // Get proficiency data for user
    const proficiencies =
      await this.databaseService.userGrammarProficiency.findMany({
        where: { idUser },
      });

    // Get violations count for user
    const violations = await this.databaseService.userGrammarViolation.groupBy({
      by: ['idGrammar'],
      where: { idUser },
      _count: { id: true },
    });

    const violationsMap = new Map(
      violations.map((v) => [v.idGrammar, v._count.id]),
    );
    const profMap = new Map(proficiencies.map((p) => [p.idGrammar, p]));

    // Build all topics with proficiency
    const topicsWithProficiency = allTopics.map((topic) => {
      const prof = profMap.get(topic.idGrammar);
      const violationCount = violationsMap.get(topic.idGrammar) || 0;
      const { level, reason } = this.calculateProficiency(
        violationCount,
        prof?.correctCount || 0,
        prof?.totalAttempts || 0,
        prof?.consecutiveCorrect || 0,
      );
      return {
        idGrammar: topic.idGrammar,
        title: topic.title,
        level: topic.level,
        proficiency: level,
        reason,
        violations: violationCount,
        exercisesWrong: prof?.wrongCount || 0,
        exercisesCorrect: prof?.correctCount || 0,
        accuracy:
          (prof?.totalAttempts ?? 0) > 0
            ? Math.round(
                ((prof?.correctCount ?? 0) / (prof?.totalAttempts ?? 1)) * 100,
              )
            : 0,
        streak: prof?.consecutiveCorrect || 0,
      };
    });

    // Weak areas = top 3 by violations
    const weakAreas = topicsWithProficiency
      // Sort by practice wrong count only. The `violations` field is
      // incremented only by W/S sources (see grammar-tracking.service.ts
      // saveGrammarViolations); mixing the two would double-count topics
      // that have both practice + W/S mistakes.
      .filter((t) => t.violations > 0 || t.exercisesWrong > 0)
      .sort((a, b) => b.exercisesWrong - a.exercisesWrong)
      .slice(0, 3);

    // Calculate overall progress
    const total = allTopics.length;
    const mastered = topicsWithProficiency.filter(
      (t) => t.proficiency === ProficiencyLevel.MASTERED,
    ).length;
    const percentage = total > 0 ? Math.round((mastered / total) * 100) : 0;

    const result = {
      message: 'Dashboard retrieved successfully',
      data: {
        weakAreas,
        allTopics: topicsWithProficiency,
        overallProgress: {
          percentage,
          mastered,
          total,
        },
      },
      status: 200,
    };
    await this.cache.set(cacheKey, result, 120);
    return result;
  }

  async getPracticeByTopic(idGrammar: string, count: number = 10) {
    const grammar = await this.databaseService.grammar.findUnique({
      where: { idGrammar },
    });

    if (!grammar) {
      throw new NotFoundException('Grammar topic not found');
    }

    const exercises = await this.databaseService.grammarExercise.findMany({
      where: { idGrammar },
      take: this.practiceLimit(count),
      orderBy: { order: 'asc' },
    });

    return {
      data: exercises.map((ex) => ({
        id: ex.id,
        idGrammar: ex.idGrammar,
        type: ex.type,
        content: this.stripCorrectAnswer(ex.type, ex.content as Record<string, any>),
        title: grammar.title,
      })),
    };
  }

  async getDueReviews(idUser: string, idGrammar: string) {
    const now = new Date();

    // No FK relation between UserGrammarExerciseSR and GrammarExercise in the
    // current schema, so we over-fetch by user and narrow to the topic in app
    // code. For most users this is small; if it grows large, switch to a raw
    // SQL join on idExercise.
    const srRecords = await this.databaseService.userGrammarExerciseSR.findMany(
      {
        where: {
          idUser,
          nextReviewAt: { lte: now },
        },
        orderBy: { nextReviewAt: 'asc' },
      },
    );

    const exerciseIds = srRecords.map((r) => r.idExercise);
    const exercises = exerciseIds.length
      ? await this.databaseService.grammarExercise.findMany({
          where: { id: { in: exerciseIds }, idGrammar },
          select: { id: true, idGrammar: true, type: true, content: true },
        })
      : [];
    const byId = new Map(exercises.map((e) => [e.id, e]));

    return {
      data: srRecords
        .map((r) => byId.get(r.idExercise))
        .filter((e): e is NonNullable<typeof e> => Boolean(e))
        .map((e) => ({
          id: e.id,
          idGrammar: e.idGrammar,
          type: e.type,
          content: this.stripCorrectAnswer(e.type, e.content as Record<string, any>),
        })),
    };
  }

  // SM-2 spaced-repetition helper. Mirrors vocabulary.service.sm2.
  // quality < 3 resets to repetitions=0 and interval=1 (treated as "wrong").
  private sm2(
    quality: number,
    repetitions: number,
    easiness: number,
    interval: number,
  ): { repetitions: number; interval: number; easiness: number } {
    if (quality < 3) return { repetitions: 0, interval: 1, easiness };
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.round(interval * easiness);
    repetitions++;
    easiness = easiness + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
    return {
      repetitions,
      interval: Math.max(1, interval),
      easiness: Math.max(1.3, easiness),
    };
  }

  // Pure grader — no DB calls. Compares `userAnswer` against the exercise's
  // `content` shape. Returns isCorrect + correctAnswer + optional explanation.
  // Handles all four GrammarExercise types defined in prisma/schema.prisma.
  private gradeExercise(
    exercise: { type: string; content: any },
    userAnswer: string,
  ): {
    isCorrect: boolean;
    correctAnswer: string;
    explanation?: string;
  } {
    const c = (exercise.content ?? {}) as Record<string, any>;
    // Lowercase, trim, collapse whitespace, and strip terminal sentence
    // punctuation so users don't get marked wrong for missing a trailing
    // "." / "!" / "?".
    const norm = (s: any) =>
      String(s ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/[.!?]+$/, '');
    const matchesAny = (primary: unknown, extras: unknown): boolean => {
      const target = norm(userAnswer);
      if (!target) return false;
      const candidates = [
        primary,
        ...(Array.isArray(extras) ? extras : []),
      ]
        .map((val) => norm(val))
        .filter((val) => val.length > 0);
      return candidates.includes(target);
    };
    switch (exercise.type) {
      case 'error_correction': {
        return {
          isCorrect: matchesAny(c.correct, c.acceptedAnswers),
          correctAnswer: c.correct,
          explanation: c.explanation || c.hint,
        };
      }
      case 'cloze': {
        return {
          isCorrect: matchesAny(c.answer, c.acceptedAnswers),
          correctAnswer: c.answer,
          explanation: c.explanation || c.hint,
        };
      }
      case 'transformation': {
        return {
          isCorrect: matchesAny(c.correct, c.acceptedAnswers),
          correctAnswer: c.correct,
          explanation: c.explanation,
        };
      }
      case 'multiple_choice': {
        const idx = Number(c.correct);
        const correctText = Array.isArray(c.options)
          ? c.options[idx]
          : undefined;
        return {
          isCorrect:
            typeof correctText === 'string' &&
            /^\d+$/.test(userAnswer.trim()) &&
            Number(userAnswer) === idx,
          correctAnswer: correctText,
          explanation: c.explanation,
        };
      }
      default:
        return { isCorrect: false, correctAnswer: '' };
    }
  }

  /**
   * Shared per-answer write path used by both submitSingleAnswer (full text)
   * and submitPractice (bulk binary). Does NOT touch the `violations` field —
   * that field is reserved for W/S submission sources (see
   * grammar-tracking.service.ts saveGrammarViolations). Wrong practice answers
   * still create a UserGrammarViolation row above (caller responsibility).
   *
   * Steps:
   *   1. Append result history
   *   2. Upsert proficiency counters (consecutiveCorrect + totalAttempts +
   *      correctCount/wrongCount)
   *   3. Derive priorRepetitions from history → SM-2 → upsert SR row
   *
   * Returns SR state so submitSingleAnswer can surface it. Caller is
   * responsible for the violation row + recalculateProficiency afterwards.
   */
  private async recordAnswer(
    idUser: string,
    idExercise: string,
    idGrammar: string,
    isCorrect: boolean,
    userAnswer: string,
    tx: Prisma.TransactionClient,
  ): Promise<{ srInterval: number; nextReviewAt: Date }> {
    // 1. Append to per-user history (append-only). Empty answer for the
    // submitPractice bulk path which doesn't carry user-typed text.
    await tx.userGrammarExerciseResult.create({
      data: {
        idUser,
        idExercise,
        answer: userAnswer,
        isCorrect,
      },
    });

    // 2. Upsert topic-level proficiency counters (no `violations` increment)
    await tx.userGrammarProficiency.upsert({
      where: {
        idUser_idGrammar: { idUser, idGrammar },
      },
      create: {
        idUser,
        idGrammar,
        proficiency: ProficiencyLevel.UNKNOWN,
        totalAttempts: 1,
        correctCount: isCorrect ? 1 : 0,
        wrongCount: isCorrect ? 0 : 1,
        consecutiveCorrect: isCorrect ? 1 : 0,
      },
      update: {
        totalAttempts: { increment: 1 },
        correctCount: isCorrect ? { increment: 1 } : undefined,
        wrongCount: isCorrect ? undefined : { increment: 1 },
        consecutiveCorrect: isCorrect ? { increment: 1 } : 0,
      },
    });

    // 3. SM-2 update on per-exercise SR row (binary quality: correct=5, wrong=1).
    // `repetitions` (consecutive-correct streak) is not in the schema, so we
    // derive it from the most recent UserGrammarExerciseResult rows: count
    // backwards from the newest until the first `isCorrect=false` (or up to 7).
    // Note: the row we just inserted above is the "current" attempt, so we skip
    // it when measuring the prior streak.
    const recent =
      await tx.userGrammarExerciseResult.findMany({
        where: { idUser, idExercise },
        orderBy: { attemptedAt: 'desc' },
        take: 8, // 1 current + up to 7 prior
      });
    let priorRepetitions = 0;
    for (let i = 1; i < recent.length; i++) {
      if (recent[i].isCorrect) priorRepetitions++;
      else break;
    }

    const prev = await tx.userGrammarExerciseSR.findUnique({
      where: { idUser_idExercise: { idUser, idExercise } },
    });
    const quality = isCorrect ? 5 : 1;
    const next = this.sm2(
      quality,
      isCorrect ? priorRepetitions : 0,
      prev?.easeFactor ?? 2.5,
      prev?.interval ?? 1,
    );
    const nextReviewAt = new Date(
      Date.now() + next.interval * 24 * 60 * 60 * 1000,
    );
    await tx.userGrammarExerciseSR.upsert({
      where: { idUser_idExercise: { idUser, idExercise } },
      create: {
        idUser,
        idExercise,
        interval: next.interval,
        easeFactor: next.easiness,
        nextReviewAt,
      },
      update: {
        interval: next.interval,
        easeFactor: next.easiness,
        nextReviewAt,
      },
    });

    return { srInterval: next.interval, nextReviewAt };
  }

  async submitSingleAnswer(
    idUser: string,
    idExercise: string,
    userAnswer: string,
    idGrammar?: string,
  ) {
    if (!userAnswer.trim()) throw new BadRequestException('An answer is required');
    const exercise = await this.databaseService.grammarExercise.findUnique({
      where: { id: idExercise, ...(idGrammar ? { idGrammar } : {}) },
    });
    if (!exercise || (idGrammar && exercise.idGrammar !== idGrammar)) {
      throw new NotFoundException('Grammar exercise not found');
    }

    const grade = this.gradeExercise(exercise, userAnswer);
    const result = await this.databaseService.$transaction(async (tx) => {
      if (!grade.isCorrect) {
        await tx.userGrammarViolation.create({
          data: {
            idUser,
            idGrammar: exercise.idGrammar,
            source: 'PRACTICE',
            submissionId: idExercise,
            userSentence: userAnswer,
            correctedSentence: grade.correctAnswer ?? '',
          },
        });
      }
      const review = await this.recordAnswer(
        idUser,
        idExercise,
        exercise.idGrammar,
        grade.isCorrect,
        userAnswer,
        tx,
      );
      const proficiency = await this.recalculateProficiency(idUser, exercise.idGrammar, tx);
      return { ...grade, ...review, proficiency };
    });

    const dailyGrammarCompleted = await this.markDailyGrammarTaskIfCompleted(
      idUser,
      exercise.idGrammar,
    );

    return { ...result, dailyGrammarCompleted };
  }

  private async markDailyGrammarTaskIfCompleted(
    idUser: string,
    idGrammar: string,
  ): Promise<boolean> {
    try {
      const studyDay = getStudyDay();
      const studyDayKey = studyDay.toISOString().split('T')[0];
      const studyDayUtcStart = new Date(studyDay.getTime() - 7 * 60 * 60 * 1000);

      const totalTopicExercises =
        typeof this.databaseService.grammarExercise?.count === 'function'
          ? await this.databaseService.grammarExercise.count({
              where: { idGrammar },
            })
          : 5;
      const requiredCount = Math.max(1, Math.min(totalTopicExercises || 5, 5));

      const todayAttempts =
        typeof this.databaseService.userGrammarExerciseResult?.findMany === 'function'
          ? await this.databaseService.userGrammarExerciseResult.findMany({
              where: {
                idUser,
                attemptedAt: { gte: studyDayUtcStart },
                exercise: { is: { idGrammar } },
              },
              select: { idExercise: true },
            })
          : [];

      const distinctToday = new Set(todayAttempts.map((a) => a.idExercise)).size;
      if (distinctToday < requiredCount) {
        return false;
      }

      if (typeof this.databaseService.userDailyTaskCompletion?.upsert === 'function') {
        await this.databaseService.userDailyTaskCompletion.upsert({
          where: {
            idUser_idStudyPlan_taskType_date: {
              idUser,
              idStudyPlan: 'current-plan',
              taskType: 'GRAMMAR',
              date: studyDay,
            },
          },
          create: {
            idUser,
            idStudyPlan: 'current-plan',
            taskType: 'GRAMMAR',
            date: studyDay,
            completed: true,
            completedAt: new Date(),
          },
          update: {
            completed: true,
            completedAt: new Date(),
          },
        });
      }

      if (typeof this.cache?.set === 'function') {
        await this.cache.set(
          `grammar-daily-pinned:${idUser}:${studyDayKey}`,
          idGrammar,
          24 * 60 * 60 * 1000,
        );
      }

      if (typeof this.cache?.del === 'function') {
        await Promise.allSettled([
          this.cache.del(`weekly:${idUser}:0`),
          this.cache.del(`weekly:${idUser}:1`),
          this.cache.del(`plan:${idUser}:default`),
          this.cache.del(`study-plan:${idUser}:3`),
          this.cache.del(`study-plan:${idUser}:6`),
          this.cache.del(`study-plan:${idUser}:12`),
          this.cache.del(`proficiency:${idUser}`),
          this.cache.del(`stage-progress:${idUser}`),
        ]);
      }

      return true;
    } catch {
      return false;
    }
  }

  async saveViolation(data: {
    idUser: string;
    idGrammar: string;
    source: string;
    userSentence: string;
    correctedSentence: string;
  }) {
    // Save violation
    const violation = await this.databaseService.userGrammarViolation.create({
      data: {
        idUser: data.idUser,
        idGrammar: data.idGrammar,
        source: data.source,
        userSentence: data.userSentence,
        correctedSentence: data.correctedSentence,
        submissionId: 'manual',
      },
    });

    // Update proficiency violations count
    await this.databaseService.userGrammarProficiency.upsert({
      where: {
        idUser_idGrammar: { idUser: data.idUser, idGrammar: data.idGrammar },
      },
      update: {
        violations: { increment: 1 },
        consecutiveCorrect: 0,
      },
      create: {
        idUser: data.idUser,
        idGrammar: data.idGrammar,
        violations: 1,
        consecutiveCorrect: 0,
        proficiency: ProficiencyLevel.UNKNOWN,
      },
    });

    return {
      message: 'Violation saved successfully',
      data: violation,
      status: 201,
    };
  }

  async submitExercise(idUser: string, idGrammar: string, isCorrect: boolean) {
    const data = isCorrect
      ? {
          correctCount: { increment: 1 },
          consecutiveCorrect: { increment: 1 },
          totalAttempts: { increment: 1 },
        }
      : {
          wrongCount: { increment: 1 },
          violations: { increment: 1 },
          consecutiveCorrect: 0,
          totalAttempts: { increment: 1 },
        };

    await this.databaseService.userGrammarProficiency.update({
      where: { idUser_idGrammar: { idUser, idGrammar } },
      data,
    });

    await this.recalculateProficiency(idUser, idGrammar);
  }

  async recalculateProficiency(
    idUser: string,
    idGrammar: string,
    tx: Prisma.TransactionClient = this.databaseService,
  ) {
    const prof = await tx.userGrammarProficiency.findUnique({
      where: { idUser_idGrammar: { idUser, idGrammar } },
    });
    if (!prof) return;

    const { level } = this.calculateProficiency(
      prof.violations,
      prof.correctCount,
      prof.totalAttempts,
      prof.consecutiveCorrect,
    );
    await tx.userGrammarProficiency.update({
      where: { idUser_idGrammar: { idUser, idGrammar } },
      data: { proficiency: level },
    });
    return level;
  }

  private practiceLimit(count: number) {
    return Math.max(1, Math.min(count, 50));
  }

  async getRandomExercises(idUser: string, count = 10, idGrammarCategory?: string) {
    if (idGrammarCategory) {
      const category = await this.databaseService.grammarCategory.findUnique({
        where: { idGrammarCategory },
        select: { idUser: true },
      });
      if (!category) throw new NotFoundException('Category not found');
      if (category.idUser && category.idUser !== idUser) {
        throw new ForbiddenException('You cannot view this category');
      }
    }
    const exercises = await this.databaseService.grammarExercise.findMany({
      where: idGrammarCategory
        ? { grammar: { categories: { some: { idGrammarCategory } } } }
        : undefined,
      select: {
        id: true,
        idGrammar: true,
        type: true,
        content: true,
        grammar: { select: { title: true } },
      },
    });

    return fisherYatesShuffle(exercises).slice(0, this.practiceLimit(count)).map((ex) => ({
      id: ex.id,
      idGrammar: ex.idGrammar,
      type: ex.type,
      content: this.stripCorrectAnswer(ex.type, ex.content as Record<string, any>),
      title: ex.grammar.title,
    }));
  }

  /**
   * Strip correct/answer fields from exercise content for client delivery.
   * FE must call /grammar/practice/:idGrammar/answer to grade; never trust
   * client comparison.
   */
  private stripCorrectAnswer(
    type: string,
    content: Record<string, any>,
  ): Record<string, any> {
    const c = { ...content };
    switch (type) {
      case 'error_correction':
        delete c.correct;
        delete c.explanation;
        break;
      case 'cloze':
        delete c.answer;
        break;
      case 'transformation':
        delete c.correct;
        break;
      case 'multiple_choice':
        // Strip the correct index; keep options as-is so user can pick.
        // The grading endpoint maps the picked option back to its index.
        delete c.correct;
        break;
      default:
        break;
    }
    return c;
  }

  async submitPractice(idUser: string, answers: { exerciseId: string; userAnswer: string }[]) {
    let correct = 0;
    for (const answer of answers) {
      const result = await this.submitSingleAnswer(idUser, answer.exerciseId, answer.userAnswer);
      if (result.isCorrect) correct++;
    }
    return { summary: { correct, incorrect: answers.length - correct, total: answers.length } };
  }

  async findAllInUserCategory(idGrammarCategory: string, idUser: string) {
    const category = await this.databaseService.grammarCategory.findFirst({
      where: { idGrammarCategory, idUser },
    });
    if (!category) {
      throw new ForbiddenException('Category not found or access denied.');
    }

    const data = await this.databaseService.grammarsOnCategories.findMany({
      where: { idGrammarCategory },
      include: {
        grammar: true,
      },
    });

    const grammars = data.map((item) => item.grammar);

    return {
      message: 'Grammar in category retrieved successfully',
      data: grammars,
      status: 200,
    };
  }

  async addGrammarToCategory(
    idGrammarCategory: string,
    idGrammar: string,
    idUser: string,
  ) {
    const category = await this.databaseService.grammarCategory.findUnique({
      where: { idGrammarCategory },
    });

    const user = await this.databaseService.user.findUnique({
      where: { idUser },
    });

    if (!category) {
      throw new NotFoundException('Category not found.');
    }
    if (!user) {
      throw new ForbiddenException('User performing the action not found.');
    }

    const isSystemCategory = category.idUser === null;
    const isOwner = category.idUser === user.idUser;
    const isAdminOrTeacher =
      user.role === Role.ADMIN || user.role === Role.GIAOVIEN;

    if (!((isSystemCategory && isAdminOrTeacher) || isOwner)) {
      throw new ForbiddenException(
        'You do not have permission to add grammar to this category.',
      );
    }

    const grammar = await this.databaseService.grammar.findUnique({
      where: { idGrammar },
    });
    if (!grammar) {
      throw new NotFoundException('Grammar not found.');
    }

    const existingRelation =
      await this.databaseService.grammarsOnCategories.findUnique({
        where: {
          idGrammarCategory_idGrammar: {
            idGrammarCategory,
            idGrammar,
          },
        },
      });

    if (existingRelation) {
      throw new BadRequestException('This grammar is already in the category.');
    }

    const data = await this.databaseService.grammarsOnCategories.create({
      data: {
        idGrammarCategory,
        idGrammar,
        assignedBy: idUser,
      },
    });

    return {
      message: 'Grammar added to category successfully',
      data,
      status: 200,
    };
  }

  async removeGrammarFromCategory(
    idGrammarCategory: string,
    idGrammar: string,
    idUser: string,
  ) {
    const category = await this.databaseService.grammarCategory.findUnique({
      where: { idGrammarCategory },
    });

    const user = await this.databaseService.user.findUnique({
      where: { idUser },
    });

    if (!category) {
      throw new NotFoundException('Category not found.');
    }
    if (!user) {
      throw new ForbiddenException('User performing the action not found.');
    }

    const isSystemCategory = category.idUser === null;
    const isOwner = category.idUser === user.idUser;
    const isAdminOrTeacher =
      user.role === Role.ADMIN || user.role === Role.GIAOVIEN;

    if (!((isSystemCategory && isAdminOrTeacher) || isOwner)) {
      throw new ForbiddenException(
        'You do not have permission to remove grammar from this category.',
      );
    }

    await this.databaseService.grammarsOnCategories.delete({
      where: {
        idGrammarCategory_idGrammar: {
          idGrammarCategory,
          idGrammar,
        },
      },
    });

    return {
      message: 'Grammar removed from category successfully',
      status: 200,
    };
  }

  private async assertTeacherOrAdmin(idUser: string) {
    const user = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!user || (user.role !== Role.ADMIN && user.role !== Role.GIAOVIEN)) {
      throw new ForbiddenException(
        'You do not have permission to manage grammar exercises.',
      );
    }
    return user;
  }

  private normalizeExerciseContent(
    type: string,
    raw: Record<string, unknown>,
  ): Prisma.InputJsonValue {
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
    const strList = (v: unknown) =>
      Array.isArray(v)
        ? Array.from(
            new Set(
              v
                .map((x) => (typeof x === 'string' ? x.trim() : ''))
                .filter(Boolean),
            ),
          )
        : [];
    const explanation = str(raw?.explanation);
    const hint = str(raw?.hint);

    switch (type) {
      case 'multiple_choice': {
        const question = str(raw?.question);
        const options = strList(raw?.options);
        const correct = Number(raw?.correct);
        if (!question) {
          throw new BadRequestException('Câu hỏi trắc nghiệm không được trống.');
        }
        if (options.length < 2) {
          throw new BadRequestException('Trắc nghiệm cần ít nhất 2 lựa chọn.');
        }
        if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) {
          throw new BadRequestException('Chỉ số đáp án đúng không hợp lệ.');
        }
        return {
          question,
          options,
          correct,
          ...(explanation ? { explanation } : {}),
        };
      }
      case 'cloze': {
        const sentence = str(raw?.sentence);
        const answer = str(raw?.answer);
        if (!sentence || !sentence.includes('___')) {
          throw new BadRequestException(
            'Câu điền khuyết phải chứa ký hiệu chỗ trống "___".',
          );
        }
        if (!answer) {
          throw new BadRequestException('Đáp án chỗ trống không được trống.');
        }
        const acceptedAnswers = Array.from(
          new Set([answer, ...strList(raw?.acceptedAnswers)]),
        );
        return {
          sentence,
          answer,
          acceptedAnswers,
          ...(hint ? { hint } : {}),
          ...(explanation ? { explanation } : {}),
        };
      }
      case 'error_correction': {
        const wrong = str(raw?.wrong);
        const correct = str(raw?.correct);
        if (!wrong || !correct) {
          throw new BadRequestException(
            'Cần nhập đủ câu sai và câu đã sửa đúng.',
          );
        }
        if (wrong.toLowerCase() === correct.toLowerCase()) {
          throw new BadRequestException('Câu sửa đúng phải khác câu sai.');
        }
        const acceptedAnswers = Array.from(
          new Set([correct, ...strList(raw?.acceptedAnswers)]),
        );
        return {
          wrong,
          correct,
          acceptedAnswers,
          ...(hint ? { hint } : {}),
          ...(explanation ? { explanation } : {}),
        };
      }
      case 'transformation': {
        const prompt = str(raw?.prompt);
        const instruction = str(raw?.instruction);
        const correct = str(raw?.correct);
        if (!prompt || !instruction || !correct) {
          throw new BadRequestException(
            'Cần nhập đủ câu gốc, yêu cầu viết lại và câu đáp án đúng.',
          );
        }
        const acceptedAnswers = Array.from(
          new Set([correct, ...strList(raw?.acceptedAnswers)]),
        );
        return {
          prompt,
          instruction,
          correct,
          acceptedAnswers,
          ...(explanation ? { explanation } : {}),
        };
      }
      default:
        throw new BadRequestException(`Unsupported exercise type: ${type}`);
    }
  }

  async getExercisesForTeacher(idGrammar: string, idUser: string) {
    await this.assertTeacherOrAdmin(idUser);
    const grammar = await this.databaseService.grammar.findUnique({
      where: { idGrammar },
      select: { idGrammar: true, title: true },
    });
    if (!grammar) {
      throw new NotFoundException('Grammar topic not found.');
    }
    const exercises = await this.databaseService.grammarExercise.findMany({
      where: { idGrammar },
      orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    });
    return {
      message: 'Grammar exercises retrieved successfully',
      data: exercises,
      status: 200,
    };
  }

  async createExercise(
    idGrammar: string,
    dto: CreateGrammarExerciseDto,
    idUser: string,
  ) {
    await this.assertTeacherOrAdmin(idUser);
    const grammar = await this.databaseService.grammar.findUnique({
      where: { idGrammar },
      select: { idGrammar: true },
    });
    if (!grammar) {
      throw new NotFoundException('Grammar topic not found.');
    }
    const normalizedContent = this.normalizeExerciseContent(
      dto.type,
      dto.content,
    );
    const existingCount = await this.databaseService.grammarExercise.count({
      where: { idGrammar },
    });
    const created = await this.databaseService.grammarExercise.create({
      data: {
        idGrammar,
        type: dto.type,
        content: normalizedContent,
        order: dto.order ?? existingCount,
      },
    });
    return {
      message: 'Grammar exercise created successfully',
      data: created,
      status: 201,
    };
  }

  async updateExercise(
    idExercise: string,
    dto: UpdateGrammarExerciseDto,
    idUser: string,
  ) {
    await this.assertTeacherOrAdmin(idUser);
    const existing = await this.databaseService.grammarExercise.findUnique({
      where: { id: idExercise },
    });
    if (!existing) {
      throw new NotFoundException('Grammar exercise not found.');
    }
    const nextType = dto.type ?? existing.type;
    const nextContent = dto.content
      ? this.normalizeExerciseContent(nextType, dto.content)
      : (existing.content as Prisma.InputJsonValue);
    const updated = await this.databaseService.grammarExercise.update({
      where: { id: idExercise },
      data: {
        type: nextType,
        content: nextContent,
        order: dto.order ?? existing.order,
      },
    });
    return {
      message: 'Grammar exercise updated successfully',
      data: updated,
      status: 200,
    };
  }

  async deleteExercise(idExercise: string, idUser: string) {
    await this.assertTeacherOrAdmin(idUser);
    const existing = await this.databaseService.grammarExercise.findUnique({
      where: { id: idExercise },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Grammar exercise not found.');
    }
    await this.databaseService.$transaction([
      this.databaseService.userGrammarExerciseResult.deleteMany({
        where: { idExercise },
      }),
      this.databaseService.userGrammarExerciseSR.deleteMany({
        where: { idExercise },
      }),
      this.databaseService.grammarExercise.delete({
        where: { id: idExercise },
      }),
    ]);
    return {
      message: 'Grammar exercise deleted successfully',
      status: 200,
    };
  }
}
