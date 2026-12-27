import { Injectable } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';

type CoreSkill = 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING';
type DiagnosticStatus = 'strong' | 'medium' | 'weak' | 'insufficient';

const CORE_SKILLS: CoreSkill[] = ['READING', 'LISTENING', 'WRITING', 'SPEAKING'];

const SKILL_VI_LABELS: Record<CoreSkill, string> = {
  READING: 'Reading',
  LISTENING: 'Listening',
  WRITING: 'Writing',
  SPEAKING: 'Speaking',
};

const QUESTION_TYPE_VI_LABELS: Record<string, string> = {
  MULTIPLE_CHOICE: 'Trắc nghiệm (Multiple Choice)',
  TRUE_FALSE_NOT_GIVEN: 'True / False / Not Given',
  YES_NO_NOT_GIVEN: 'Yes / No / Not Given',
  MATCHING_HEADING: 'Nối tiêu đề (Matching Headings)',
  MATCHING_INFORMATION: 'Nối thông tin (Matching Information)',
  MATCHING_FEATURES: 'Nối đặc điểm (Matching Features)',
  MATCHING_SENTENCE_ENDINGS: 'Nối vế câu (Sentence Endings)',
  SENTENCE_COMPLETION: 'Điền câu (Sentence Completion)',
  SUMMARY_COMPLETION: 'Điền tóm tắt (Summary Completion)',
  NOTE_COMPLETION: 'Điền ghi chú (Note Completion)',
  TABLE_COMPLETION: 'Điền bảng (Table Completion)',
  FLOW_CHART_COMPLETION: 'Điền lưu đồ (Flow-chart)',
  SHORT_ANSWER: 'Trả lời ngắn (Short Answer)',
  FILL_IN_THE_BLANK: 'Điền vào chỗ trống',
  DIAGRAM_LABELING: 'Gắn nhãn sơ đồ (Diagram Labeling)',
  MAP_LABELING: 'Gắn nhãn bản đồ (Map Labeling)',
  FORM_COMPLETION: 'Điền biểu mẫu (Form Completion)',
};

const WRITING_CRITERIA = [
  {
    key: 'taskAchievement',
    aliases: ['taskAchievement', 'taskResponse', 'ta'],
    short: 'TA/TR',
    label: 'Trả lời đúng đề',
    tip: 'Phân tích kỹ yêu cầu đề bài, nêu rõ quan điểm và triển khai đủ ý cho từng đoạn thân bài.',
  },
  {
    key: 'coherenceAndCohesion',
    aliases: ['coherenceAndCohesion', 'cc'],
    short: 'CC',
    label: 'Mạch lạc & Liên kết',
    tip: 'Chia đoạn rõ ràng, mỗi đoạn 1 luận điểm chính và dùng từ nối tự nhiên thay vì lạm dụng.',
  },
  {
    key: 'lexicalResource',
    aliases: ['lexicalResource', 'lr'],
    short: 'LR',
    label: 'Vốn từ vựng',
    tip: 'Tránh lặp từ bằng cách paraphrase và dùng collocation tự nhiên đúng chủ đề học thuật.',
  },
  {
    key: 'grammaticalRangeAndAccuracy',
    aliases: ['grammaticalRangeAndAccuracy', 'gra'],
    short: 'GRA',
    label: 'Đa dạng & Chính xác ngữ pháp',
    tip: 'Kết hợp câu ghép/câu phức và dành 3 phút cuối soát lỗi chia thì, mạo từ, chủ-vị.',
  },
];

const SPEAKING_CRITERIA = [
  {
    key: 'fluencyAndCoherence',
    aliases: ['fluencyAndCoherence', 'fc'],
    short: 'FC',
    label: 'Trôi chảy & Mạch lạc',
    tip: 'Trả lời theo khung Ý chính → Lý do → Ví dụ ngắn gọn và giữ nhịp nói đều, hạn chế ngập ngừng lâu.',
  },
  {
    key: 'lexicalResource',
    aliases: ['lexicalResource', 'lr'],
    short: 'LR',
    label: 'Vốn từ vựng',
    tip: 'Ưu tiên cụm từ tự nhiên đúng ngữ cảnh thay vì dịch từng từ từ tiếng Việt sang tiếng Anh.',
  },
  {
    key: 'grammaticalRangeAndAccuracy',
    aliases: ['grammaticalRangeAndAccuracy', 'gra'],
    short: 'GRA',
    label: 'Ngữ pháp khi nói',
    tip: 'Chú ý giữ đúng thì theo câu hỏi (quá khứ/hiện tại/tương lai) và luyện phản xạ câu phức ngắn.',
  },
  {
    key: 'pronunciation',
    aliases: ['pronunciation', 'p'],
    short: 'PR',
    label: 'Phát âm & Ngữ điệu',
    tip: 'Phát âm rõ âm cuối (-s/-ed), nhấn đúng trọng âm từ và ngắt nghỉ tự nhiên theo cụm nghĩa.',
  },
];

function roundToHalfBand(value: number): number {
  return Math.round(value * 2) / 2;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

@Injectable()
export class WeaknessService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getGrammarWeakness(idUser: string) {
    const violations = await this.databaseService.userGrammarViolation.findMany(
      {
        where: { idUser },
        include: { grammar: true },
      },
    );

    // Group by grammar topic
    const grouped: Record<string, any> = {};
    for (const v of violations) {
      if (!grouped[v.idGrammar]) {
        grouped[v.idGrammar] = {
          idGrammar: v.idGrammar,
          title: v.grammar.title,
          wrongCount: 0,
        };
      }
      grouped[v.idGrammar].wrongCount++;
    }

    // Sort by wrongCount descending, take top 3
    return Object.values(grouped)
      .sort((a: any, b: any) => b.wrongCount - a.wrongCount)
      .slice(0, 3);
  }

  async getQuestionTypeWeakness(idUser: string) {
    const performances =
      await this.databaseService.questionTypePerformance.findMany({
        where: {
          idUser,
          totalAttempts: { gte: 3 },
          errorRate: { gte: 0.3 },
        },
        orderBy: { errorRate: 'desc' },
        take: 3,
      });

    return performances.map((p) => ({
      questionType: p.questionType,
      skillType: p.skillType,
      errorRate: p.errorRate,
      totalAttempts: p.totalAttempts,
    }));
  }

  private extractCriteriaDiagnostic(
    skill: 'WRITING' | 'SPEAKING',
    submissions: Array<{ aiDetailedFeedback?: unknown }>,
  ) {
    const defs = skill === 'WRITING' ? WRITING_CRITERIA : SPEAKING_CRITERIA;
    const sums = new Map<string, { sum: number; count: number }>();

    for (const sub of submissions ?? []) {
      const fb = sub?.aiDetailedFeedback as Record<string, any> | null | undefined;
      if (!fb || typeof fb !== 'object') continue;
      for (const def of defs) {
        let rawVal: unknown = undefined;
        for (const alias of def.aliases) {
          if (fb[alias] !== undefined && fb[alias] !== null) {
            rawVal = fb[alias];
            break;
          }
        }
        const score =
          typeof rawVal === 'number'
            ? rawVal
            : typeof (rawVal as any)?.score === 'number'
              ? (rawVal as any).score
              : Number((rawVal as any)?.score);
        if (Number.isFinite(score) && score > 0 && score <= 9) {
          const cur = sums.get(def.key) ?? { sum: 0, count: 0 };
          cur.sum += score;
          cur.count += 1;
          sums.set(def.key, cur);
        }
      }
    }

    const criteria = defs
      .map((def) => {
        const agg = sums.get(def.key);
        if (!agg || agg.count === 0) return null;
        return {
          key: def.key,
          short: def.short,
          label: def.label,
          tip: def.tip,
          avgScore: roundOneDecimal(agg.sum / agg.count),
          sampleCount: agg.count,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    const weakest =
      criteria.length > 0
        ? [...criteria].sort((a, b) => a.avgScore - b.avgScore)[0]
        : null;

    return {
      submissionCount: submissions.length,
      weakest,
      criteria,
    };
  }

  /**
   * Deep multi-signal weakness diagnostic for the /weakness page.
   * Aggregates real learner history across:
   *  1. 4-skill band scores & trend vs target band
   *  2. Per-Part / Per-Task performance (R Passage 1-3, L Part 1-4, W Task 1-2, S Part 1-3)
   *  3. Reading/Listening question-type accuracy & error rates
   *  4. Writing & Speaking 4-criterion breakdown (TA/CC/LR/GRA & FC/LR/GRA/PR)
   *  5. Grammar weakness (violations + proficiency + real corrected sentence examples)
   *  6. Struggling & due SM-2 vocabulary words
   *  7. Prioritized actionable next steps
   */
  async getWeaknessOverview(idUser: string) {
    if (!idUser) {
      return {
        summary: {
          overallBand: null,
          targetBand: null,
          totalFinishedTests: 0,
          weakestSkill: null,
          totalGrammarViolations: 0,
          weakQuestionTypeCount: 0,
          dueVocabCount: 0,
          strugglingVocabCount: 0,
          hasAnyData: false,
        },
        skills: [],
        partPerformance: { READING: [], LISTENING: [], WRITING: [], SPEAKING: [] },
        questionTypes: [],
        criteria: {
          WRITING: { submissionCount: 0, weakest: null, criteria: [] },
          SPEAKING: { submissionCount: 0, weakest: null, criteria: [] },
        },
        grammar: [],
        vocab: {
          dueCount: 0,
          strugglingCount: 0,
          totalSaved: 0,
          masteredCount: 0,
          strugglingWords: [],
        },
        topActions: [],
      };
    }

    const now = new Date();

    const [
      user,
      finishedResults,
      rlPartRows,
      writingSubs,
      speakingSubs,
      qtRows,
      grammarViolations,
      grammarProficiencies,
      userVocabs,
    ] = await Promise.all([
      this.databaseService.user
        .findUnique({
          where: { idUser },
          select: { targetBandScore: true, targetExamDate: true },
        })
        .catch(() => null),
      this.databaseService.userTestResult
        .findMany({
          where: { idUser, status: 'FINISHED' },
          orderBy: { finishedAt: 'desc' },
          select: {
            bandScore: true,
            finishedAt: true,
            test: { select: { testType: true } },
          },
        })
        .catch(() => []),
      this.databaseService.$queryRaw
        ? this.databaseService
            .$queryRaw<
              Array<{
                skillType: string;
                partNumber: number;
                totalAttempts: number;
                correctCount: number;
              }>
            >`
              WITH numbered_parts AS (
                SELECT p."idPart",
                       p."idTest",
                       t."testType",
                       ROW_NUMBER() OVER (PARTITION BY p."idTest" ORDER BY p."order" ASC)::int AS "partNumber"
                  FROM "Part" p
                  JOIN "Test" t ON t."idTest" = p."idTest"
                 WHERE t."testType" IN ('READING'::"TestType", 'LISTENING'::"TestType")
              )
              SELECT np."testType" AS "skillType",
                     np."partNumber" AS "partNumber",
                     COUNT(ua."idUserAnswer")::int AS "totalAttempts",
                     SUM(CASE WHEN ua."isCorrect" THEN 1 ELSE 0 END)::int AS "correctCount"
                FROM "UserAnswer" ua
                JOIN "Question" q ON q."idQuestion" = ua."idQuestion"
                JOIN numbered_parts np ON np."idPart" = q."idPart"
                JOIN "UserTestResult" r ON r."idTestResult" = ua."idTestResult"
               WHERE ua."idUser" = ${idUser}
                 AND r."status" = 'FINISHED'::"TestStatus"
               GROUP BY np."testType", np."partNumber"
               ORDER BY np."testType" ASC, np."partNumber" ASC
            `
            .catch(() => [])
        : Promise.resolve([]),
      this.databaseService.userWritingSubmission
        .findMany({
          where: {
            idUser,
            aiGradingStatus: 'COMPLETED',
            aiOverallScore: { not: null },
          },
          orderBy: { submittedAt: 'desc' },
          select: {
            aiOverallScore: true,
            aiDetailedFeedback: true,
            writingTask: { select: { taskType: true } },
          },
        })
        .catch(() => []),
      this.databaseService.userSpeakingSubmission
        .findMany({
          where: {
            idUser,
            aiGradingStatus: 'COMPLETED',
            aiOverallScore: { not: null },
          },
          orderBy: { submittedAt: 'desc' },
          select: {
            aiOverallScore: true,
            aiDetailedFeedback: true,
            speakingTask: { select: { part: true } },
          },
        })
        .catch(() => []),
      this.databaseService.questionTypePerformance
        .findMany({
          where: { idUser, totalAttempts: { gte: 1 } },
          orderBy: [{ errorRate: 'desc' }, { totalAttempts: 'desc' }],
        })
        .catch(() => []),
      this.databaseService.userGrammarViolation
        .findMany({
          where: { idUser },
          orderBy: { createdAt: 'desc' },
          include: {
            grammar: {
              select: {
                idGrammar: true,
                title: true,
                categories: {
                  take: 1,
                  select: { category: { select: { name: true } } },
                },
              },
            },
          },
        })
        .catch(() => []),
      this.databaseService.userGrammarProficiency
        .findMany({
          where: { idUser },
          include: {
            grammar: {
              select: {
                idGrammar: true,
                title: true,
                categories: {
                  take: 1,
                  select: { category: { select: { name: true } } },
                },
              },
            },
          },
        })
        .catch(() => []),
      this.databaseService.vocabulary
        .findMany({
          where: { idUser },
          include: { mastery: true },
        })
        .catch(() => []),
    ]);

    const targetBand = user?.targetBandScore ?? null;

    // 1. 4-Skill summary + trend
    const skillBuckets = new Map<CoreSkill, number[]>();
    for (const s of CORE_SKILLS) skillBuckets.set(s, []);
    for (const r of finishedResults ?? []) {
      const skill = r.test?.testType as CoreSkill | undefined;
      if (skill && skillBuckets.has(skill) && typeof r.bandScore === 'number') {
        skillBuckets.get(skill)!.push(r.bandScore);
      }
    }

    const skills = CORE_SKILLS.map((skill) => {
      const scores = skillBuckets.get(skill) ?? []; // already desc by finishedAt
      const attemptCount = scores.length;
      if (attemptCount === 0) {
        return {
          skill,
          avgBand: null,
          bestBand: null,
          latestBand: null,
          attemptCount: 0,
          targetBand,
          gapToTarget: null,
          trendDelta: null,
          status: 'insufficient' as DiagnosticStatus,
        };
      }
      const avgRaw = scores.reduce((a, b) => a + b, 0) / attemptCount;
      const avgBand = roundToHalfBand(avgRaw);
      const bestBand = Math.max(...scores);
      const latestBand = scores[0];
      const trendDelta =
        attemptCount >= 2 ? roundOneDecimal(scores[0] - scores[1]) : null;
      const gapToTarget =
        targetBand != null ? roundOneDecimal(targetBand - avgBand) : null;
      let status: DiagnosticStatus = 'medium';
      if (targetBand != null) {
        if (avgBand >= targetBand) status = 'strong';
        else if (targetBand - avgBand >= 1.0) status = 'weak';
        else status = 'medium';
      } else {
        if (avgBand >= 7.0) status = 'strong';
        else if (avgBand < 5.5) status = 'weak';
        else status = 'medium';
      }
      return {
        skill,
        avgBand,
        bestBand,
        latestBand,
        attemptCount,
        targetBand,
        gapToTarget,
        trendDelta,
        status,
      };
    });

    const assessedSkills = skills.filter((s) => s.avgBand !== null);
    const overallBand =
      assessedSkills.length > 0
        ? roundToHalfBand(
            assessedSkills.reduce((sum, s) => sum + (s.avgBand ?? 0), 0) /
              assessedSkills.length,
          )
        : null;

    const weakestSkillObj =
      assessedSkills.length > 0
        ? [...assessedSkills].sort(
            (a, b) => (a.avgBand ?? 9) - (b.avgBand ?? 9),
          )[0]
        : null;

    // 2. Per-Part / Per-Task breakdown
    const rlMap = new Map<string, { totalAttempts: number; correctCount: number }>();
    for (const row of rlPartRows ?? []) {
      rlMap.set(`${row.skillType}:${Number(row.partNumber)}`, {
        totalAttempts: Number(row.totalAttempts) || 0,
        correctCount: Number(row.correctCount) || 0,
      });
    }

    const classifyRl = (attempts: number, accuracy: number | null): DiagnosticStatus => {
      if (attempts < 3 || accuracy === null) return 'insufficient';
      if (accuracy >= 75) return 'strong';
      if (accuracy >= 55) return 'medium';
      return 'weak';
    };

    const classifyWs = (attempts: number, avgBand: number | null): DiagnosticStatus => {
      if (attempts < 1 || avgBand === null) return 'insufficient';
      if (avgBand >= 7.0) return 'strong';
      if (avgBand >= 5.5) return 'medium';
      return 'weak';
    };

    const buildRlParts = (skill: 'READING' | 'LISTENING', count: number) =>
      Array.from({ length: count }, (_, i) => {
        const partNumber = i + 1;
        const stat = rlMap.get(`${skill}:${partNumber}`);
        const totalAttempts = stat?.totalAttempts ?? 0;
        const correctCount = stat?.correctCount ?? 0;
        const accuracy =
          totalAttempts > 0
            ? Math.round((correctCount / totalAttempts) * 100)
            : null;
        return {
          skill,
          partNumber,
          key: `PART${partNumber}`,
          label: skill === 'READING' ? `Passage ${partNumber}` : `Part ${partNumber}`,
          totalAttempts,
          correctCount,
          accuracy,
          status: classifyRl(totalAttempts, accuracy),
        };
      });

    const writingTaskAgg = new Map<string, { sum: number; count: number }>();
    for (const sub of writingSubs ?? []) {
      const taskType = sub.writingTask?.taskType;
      if (!taskType || sub.aiOverallScore == null) continue;
      const cur = writingTaskAgg.get(taskType) ?? { sum: 0, count: 0 };
      cur.sum += sub.aiOverallScore;
      cur.count += 1;
      writingTaskAgg.set(taskType, cur);
    }

    const writingParts = (
      [
        { key: 'TASK1', partNumber: 1, label: 'Task 1' },
        { key: 'TASK2', partNumber: 2, label: 'Task 2' },
      ] as const
    ).map((slot) => {
      const agg = writingTaskAgg.get(slot.key);
      const totalAttempts = agg?.count ?? 0;
      const avgBand =
        totalAttempts > 0 ? roundToHalfBand(agg!.sum / totalAttempts) : null;
      return {
        skill: 'WRITING' as const,
        partNumber: slot.partNumber,
        key: slot.key,
        label: slot.label,
        totalAttempts,
        avgBand,
        status: classifyWs(totalAttempts, avgBand),
      };
    });

    const speakingPartAgg = new Map<string, { sum: number; count: number }>();
    for (const sub of speakingSubs ?? []) {
      const part = sub.speakingTask?.part;
      if (!part || sub.aiOverallScore == null) continue;
      const cur = speakingPartAgg.get(part) ?? { sum: 0, count: 0 };
      cur.sum += sub.aiOverallScore;
      cur.count += 1;
      speakingPartAgg.set(part, cur);
    }

    const speakingParts = (
      [
        { key: 'PART1', partNumber: 1, label: 'Part 1' },
        { key: 'PART2', partNumber: 2, label: 'Part 2' },
        { key: 'PART3', partNumber: 3, label: 'Part 3' },
      ] as const
    ).map((slot) => {
      const agg = speakingPartAgg.get(slot.key);
      const totalAttempts = agg?.count ?? 0;
      const avgBand =
        totalAttempts > 0 ? roundToHalfBand(agg!.sum / totalAttempts) : null;
      return {
        skill: 'SPEAKING' as const,
        partNumber: slot.partNumber,
        key: slot.key,
        label: slot.label,
        totalAttempts,
        avgBand,
        status: classifyWs(totalAttempts, avgBand),
      };
    });

    const partPerformance = {
      READING: buildRlParts('READING', 3),
      LISTENING: buildRlParts('LISTENING', 4),
      WRITING: writingParts,
      SPEAKING: speakingParts,
    };

    // 3. Question Types
    const questionTypes = (qtRows ?? []).map((q) => {
      const accuracy = Math.max(
        0,
        Math.min(100, Math.round((1 - q.errorRate) * 100)),
      );
      const errorPercent = Math.max(0, Math.min(100, Math.round(q.errorRate * 100)));
      const status: 'weak' | 'medium' | 'strong' =
        q.errorRate >= 0.45
          ? 'weak'
          : q.errorRate >= 0.25
            ? 'medium'
            : 'strong';
      return {
        skillType: q.skillType,
        questionType: q.questionType,
        label: QUESTION_TYPE_VI_LABELS[q.questionType] || q.questionType,
        totalAttempts: q.totalAttempts,
        correctCount: q.correctCount,
        accuracy,
        errorRate: roundOneDecimal(q.errorRate * 100),
        errorPercent,
        status,
        lastAttemptAt: q.lastAttemptAt ? q.lastAttemptAt.toISOString() : null,
      };
    });

    const weakQuestionTypes = questionTypes.filter(
      (q) => q.totalAttempts >= 2 && q.errorPercent >= 30,
    );

    // 4. Writing & Speaking 4-criteria
    const criteria = {
      WRITING: this.extractCriteriaDiagnostic('WRITING', writingSubs ?? []),
      SPEAKING: this.extractCriteriaDiagnostic('SPEAKING', speakingSubs ?? []),
    };

    // 5. Grammar weakness (merge violations + proficiencies + real examples)
    type GrammarEntry = {
      idGrammar: string;
      title: string;
      categoryName: string | null;
      violations: number;
      wrongCount: number;
      correctCount: number;
      totalAttempts: number;
      accuracy: number | null;
      proficiency: string;
      sources: Record<string, number>;
      recentExamples: Array<{
        source: string;
        userSentence: string;
        correctedSentence: string;
        createdAt: string;
      }>;
    };
    const grammarMap = new Map<string, GrammarEntry>();

    for (const p of grammarProficiencies ?? []) {
      const total = p.totalAttempts || p.correctCount + p.wrongCount;
      const isWeakTopic =
        p.proficiency === 'WEAK' ||
        p.proficiency === 'MEDIUM' ||
        p.wrongCount > 0 ||
        p.violations > 0;
      if (!isWeakTopic) continue;
      grammarMap.set(p.idGrammar, {
        idGrammar: p.idGrammar,
        title: p.grammar?.title ?? 'Grammar',
        categoryName: p.grammar?.categories?.[0]?.category?.name ?? null,
        violations: p.violations ?? 0,
        wrongCount: p.wrongCount ?? 0,
        correctCount: p.correctCount ?? 0,
        totalAttempts: total,
        accuracy: total > 0 ? Math.round((p.correctCount / total) * 100) : null,
        proficiency: p.proficiency,
        sources: {},
        recentExamples: [],
      });
    }

    for (const v of grammarViolations ?? []) {
      const existing: GrammarEntry = grammarMap.get(v.idGrammar) ?? {
        idGrammar: v.idGrammar,
        title: v.grammar?.title ?? 'Grammar',
        categoryName: v.grammar?.categories?.[0]?.category?.name ?? null,
        violations: 0,
        wrongCount: 0,
        correctCount: 0,
        totalAttempts: 0,
        accuracy: null,
        proficiency: 'WEAK',
        sources: {},
        recentExamples: [],
      };
      existing.violations = Math.max(
        existing.violations,
        Object.values(existing.sources).reduce((a, b) => a + b, 0) + 1,
      );
      const src = (v.source || 'PRACTICE').toUpperCase();
      existing.sources[src] = (existing.sources[src] ?? 0) + 1;
      // Recalculate violation count from actual rows when higher
      const rowTotal = Object.values(existing.sources).reduce((a, b) => a + b, 0);
      if (rowTotal > existing.violations) existing.violations = rowTotal;

      if (
        existing.recentExamples.length < 2 &&
        v.userSentence &&
        v.correctedSentence
      ) {
        existing.recentExamples.push({
          source: src,
          userSentence: v.userSentence,
          correctedSentence: v.correctedSentence,
          createdAt: v.createdAt.toISOString(),
        });
      }
      grammarMap.set(v.idGrammar, existing);
    }

    const grammar = Array.from(grammarMap.values())
      .sort((a, b) => {
        const scoreA = a.violations * 2 + a.wrongCount;
        const scoreB = b.violations * 2 + b.wrongCount;
        if (scoreB !== scoreA) return scoreB - scoreA;
        return (a.accuracy ?? 100) - (b.accuracy ?? 100);
      })
      .slice(0, 8);

    // 6. Vocabulary SM-2 weakness
    let dueCount = 0;
    let masteredCount = 0;
    const strugglingWords: Array<{
      idVocab: string;
      word: string;
      phonetic: string | null;
      meaning: string;
      vocabType: string;
      status: string;
      easinessFactor: number;
      accuracy: number | null;
      timesReviewed: number;
      isDue: boolean;
    }> = [];

    for (const v of userVocabs ?? []) {
      const m = v.mastery;
      if (!m) continue;
      if (m.status === 'MASTERED') masteredCount += 1;
      const isDue = Boolean(m.nextReviewAt && m.nextReviewAt <= now);
      if (isDue) dueCount += 1;

      const isStruggling =
        m.status === 'WEAK' ||
        (m.timesReviewed > 0 && m.easinessFactor < 2.2) ||
        (m.totalAttempts >= 2 &&
          m.accuracy !== null &&
          m.accuracy !== undefined &&
          m.accuracy < 0.65);

      if (isStruggling) {
        strugglingWords.push({
          idVocab: v.idVocab,
          word: v.word,
          phonetic: v.phonetic ?? null,
          meaning: v.meaning,
          vocabType: v.VocabType,
          status: m.status,
          easinessFactor: roundOneDecimal(m.easinessFactor),
          accuracy:
            m.accuracy != null
              ? Math.round(m.accuracy <= 1 ? m.accuracy * 100 : m.accuracy)
              : null,
          timesReviewed: m.timesReviewed,
          isDue,
        });
      }
    }

    strugglingWords.sort((a, b) => {
      if (a.isDue !== b.isDue) return a.isDue ? -1 : 1;
      return a.easinessFactor - b.easinessFactor;
    });

    // 7. Dynamic Top Priority Actions
    const topActions: Array<{
      id: string;
      priority: 'high' | 'medium';
      category: 'SKILL' | 'QUESTION_TYPE' | 'CRITERION' | 'GRAMMAR' | 'VOCAB';
      title: string;
      reason: string;
      ctaLabel: string;
      href: string;
    }> = [];

    if (weakQuestionTypes.length > 0) {
      const topQt = weakQuestionTypes[0];
      topActions.push({
        id: `qt-${topQt.skillType}-${topQt.questionType}`,
        priority: 'high',
        category: 'QUESTION_TYPE',
        title: `Khắc phục dạng ${topQt.label}`,
        reason: `Bạn đang đúng ${topQt.accuracy}% (${topQt.correctCount}/${topQt.totalAttempts} câu) ở kỹ năng ${SKILL_VI_LABELS[topQt.skillType as CoreSkill] || topQt.skillType}.`,
        ctaLabel: 'Luyện đề có dạng này →',
        href: `/test?skill=${topQt.skillType.toLowerCase()}&questionType=${encodeURIComponent(topQt.questionType)}`,
      });
    }

    if (grammar.length > 0) {
      const topG = grammar[0];
      topActions.push({
        id: `grammar-${topG.idGrammar}`,
        priority: 'high',
        category: 'GRAMMAR',
        title: `Ôn lại chủ điểm "${topG.title}"`,
        reason: `Ghi nhận ${topG.violations || topG.wrongCount} lỗi${topG.accuracy != null ? ` · độ chính xác ${topG.accuracy}%` : ''}.`,
        ctaLabel: 'Mở bài học →',
        href: `/grammar/${topG.idGrammar}`,
      });
    }

    const weakestWritingCrit = criteria.WRITING.weakest;
    const weakestSpeakingCrit = criteria.SPEAKING.weakest;
    const targetCrit =
      weakestWritingCrit && weakestSpeakingCrit
        ? weakestWritingCrit.avgScore <= weakestSpeakingCrit.avgScore
          ? { skill: 'WRITING' as const, crit: weakestWritingCrit }
          : { skill: 'SPEAKING' as const, crit: weakestSpeakingCrit }
        : weakestWritingCrit
          ? { skill: 'WRITING' as const, crit: weakestWritingCrit }
          : weakestSpeakingCrit
            ? { skill: 'SPEAKING' as const, crit: weakestSpeakingCrit }
            : null;

    if (targetCrit) {
      topActions.push({
        id: `crit-${targetCrit.skill}-${targetCrit.crit.key}`,
        priority: targetCrit.crit.avgScore < 6.0 ? 'high' : 'medium',
        category: 'CRITERION',
        title: `Cải thiện ${targetCrit.crit.label} (${SKILL_VI_LABELS[targetCrit.skill]})`,
        reason: `Điểm trung bình ${targetCrit.crit.avgScore.toFixed(1)}/9.0 — ${targetCrit.crit.tip}`,
        ctaLabel: `Luyện đề ${SKILL_VI_LABELS[targetCrit.skill]} →`,
        href: `/test?skill=${targetCrit.skill.toLowerCase()}`,
      });
    }

    if (dueCount > 0 || strugglingWords.length > 0) {
      topActions.push({
        id: 'vocab-sm2',
        priority: dueCount >= 10 || strugglingWords.length >= 5 ? 'high' : 'medium',
        category: 'VOCAB',
        title:
          dueCount > 0
            ? `Ôn ${dueCount} từ vựng đến hạn SM-2`
            : `Củng cố ${strugglingWords.length} từ vựng hay quên`,
        reason:
          strugglingWords.length > 0
            ? `Có ${strugglingWords.length} từ độ nhớ thấp (EF < 2.2), cần ôn để tránh rơi vào đường cong quên.`
            : 'Ôn đúng hạn giúp giữ từ lâu dài với số lần lặp tối thiểu.',
        ctaLabel: 'Vào phiên ôn từ →',
        href: '/vocab-daily',
      });
    }

    const hasAnyData =
      (finishedResults?.length ?? 0) > 0 ||
      questionTypes.length > 0 ||
      grammar.length > 0 ||
      criteria.WRITING.criteria.length > 0 ||
      criteria.SPEAKING.criteria.length > 0 ||
      strugglingWords.length > 0 ||
      dueCount > 0;

    return {
      summary: {
        overallBand,
        targetBand,
        totalFinishedTests: finishedResults?.length ?? 0,
        weakestSkill: weakestSkillObj
          ? {
              skill: weakestSkillObj.skill,
              avgBand: weakestSkillObj.avgBand!,
              gapToTarget: weakestSkillObj.gapToTarget,
            }
          : null,
        totalGrammarViolations: grammarViolations?.length ?? 0,
        weakQuestionTypeCount: weakQuestionTypes.length,
        dueVocabCount: dueCount,
        strugglingVocabCount: strugglingWords.length,
        hasAnyData,
      },
      skills,
      partPerformance,
      questionTypes,
      criteria,
      grammar,
      vocab: {
        dueCount,
        strugglingCount: strugglingWords.length,
        totalSaved: userVocabs?.length ?? 0,
        masteredCount,
        strugglingWords: strugglingWords.slice(0, 8),
      },
      topActions: topActions.slice(0, 4),
    };
  }
}
