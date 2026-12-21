import { getStudyDay } from 'src/core/utils/study-day.util';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Inject,
  Logger,
  Scope,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { DatabaseService } from 'src/database/database.service';
import { CalculatePlanDto } from './dto/calculate-plan.dto';
import { CompleteTaskDto } from './dto/complete-task.dto';
import { SystemConfigService } from 'src/module/system-config/system-config.service';

// Stage enum
export enum Stage {
  FOUNDATION = 'FOUNDATION',
  SKILL_BUILDING = 'SKILL_BUILDING',
  INTEGRATION = 'INTEGRATION',
  EXAM_PREP = 'EXAM_PREP',
}

export type CoreSkill = 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING';
export type ProficiencyStatus = 'strong' | 'medium' | 'weak' | 'insufficient';

export interface PartPerformanceItem {
  skill: CoreSkill;
  partNumber: number;
  label: string;
  key: string; // e.g. 'PART1' | 'TASK1'
  totalAttempts: number;
  correctCount?: number;
  accuracy?: number | null; // 0-100 for R/L
  avgBand?: number | null; // 0-9 for W/S
  status: ProficiencyStatus;
}

export interface WeakQuestionTypeSummary {
  skill: CoreSkill;
  questionType: string;
  totalAttempts: number;
  accuracy: number; // 0-100
  errorRate: number; // 0-1
}

export interface PartPerformanceBySkill {
  READING: PartPerformanceItem[];
  LISTENING: PartPerformanceItem[];
  WRITING: PartPerformanceItem[];
  SPEAKING: PartPerformanceItem[];
}

// ============================================================================
// PEDAGOGICAL CONSTANTS
// ============================================================================
// 1. Cambridge English / ALTE Guided Learning Hours (GLH) + Elder & O'Loughlin (2003)
//    + Green (2005): diminishing returns at higher IELTS bands.
// 2. Paul Nation (2007) Four Strands: balanced allocation across Input, Output,
//    Language-focused learning, and Fluency development (every strand >= 15%).
// 3. Official IELTS band aggregation: average per skill first, then mean rounded to 0.5.
// 4. Bloom's Mastery Learning (1968) & Zimmerman's SRL (2002): stage progression
//    based on actual completion ratio over scheduled tasks.
// ============================================================================

const STUDY_DAYS_PER_WEEK = 6; // Monday–Saturday; Sunday is rest day

const BAND_HOURS_SEGMENTS: Array<{
  from: number;
  to: number;
  hoursPerBand: number;
}> = [
  { from: 0.0, to: 5.0, hoursPerBand: 120 }, // A1–B1 Foundation
  { from: 5.0, to: 6.5, hoursPerBand: 180 }, // B1 → B2
  { from: 6.5, to: 7.5, hoursPerBand: 220 }, // B2 → C1
  { from: 7.5, to: 9.0, hoursPerBand: 300 }, // C1 → C2 (ceiling effect)
];

const RL_MIN_PART_ATTEMPTS = 3;
const WS_MIN_PART_ATTEMPTS = 1;

const STAGE_CONFIGS: Record<
  Stage,
  {
    bandRange: [number, number];
    minVocabMastered: number;
    minGrammarProficiency: string;
    recommendedMinutes: [number, number];
    fourStrandBalance: FourStrandBalance; // Percentages summing to 100, all >= 15%
    themes: { theme: string; description: string }[];
  }
> = {
  [Stage.FOUNDATION]: {
    bandRange: [0, 5.0],
    minVocabMastered: 0,
    minGrammarProficiency: 'weak',
    recommendedMinutes: [60, 90],
    fourStrandBalance: { input: 35, output: 25, language: 25, fluency: 15 },
    themes: [
      { theme: 'Nền tảng từ vựng', description: 'Xây dựng vốn từ vựng cơ bản hằng ngày' },
      { theme: 'Nền tảng ngữ pháp', description: 'Ôn các cấu trúc ngữ pháp cơ bản' },
      { theme: 'Nền tảng đọc', description: 'Làm quen với bài đọc hiểu IELTS' },
      { theme: 'Nền tảng nghe', description: 'Làm quen với bài nghe hiểu IELTS' },
    ],
  },
  [Stage.SKILL_BUILDING]: {
    bandRange: [5.0, 6.0],
    minVocabMastered: 50,
    minGrammarProficiency: 'medium',
    recommendedMinutes: [90, 120],
    fourStrandBalance: { input: 30, output: 30, language: 20, fluency: 20 },
    themes: [
      { theme: 'Rèn đọc', description: 'Luyện đọc hiểu với bài đọc dài và khó hơn' },
      { theme: 'Rèn nghe', description: 'Luyện nghe quen nhiều giọng đọc và tốc độ' },
      { theme: 'Rèn viết', description: 'Luyện viết câu rõ ý và đoạn văn mạch lạc' },
      { theme: 'Rèn nói', description: 'Luyện trả lời tự tin các chủ đề quen thuộc' },
    ],
  },
  [Stage.INTEGRATION]: {
    bandRange: [6.0, 7.0],
    minVocabMastered: 150,
    minGrammarProficiency: 'strong',
    recommendedMinutes: [120, 150],
    fourStrandBalance: { input: 25, output: 35, language: 20, fluency: 20 },
    themes: [
      { theme: 'Kết hợp Đọc & Viết', description: 'Luyện đọc và viết song song theo chủ đề' },
      { theme: 'Kết hợp Nghe & Nói', description: 'Luyện nghe và nói phản xạ theo chủ đề' },
      { theme: 'Vận dụng ngữ pháp', description: 'Áp dụng ngữ pháp chắc chắn khi viết và nói' },
      { theme: 'Vận dụng từ vựng', description: 'Dùng từ vựng học thuật tự nhiên trong bài làm' },
    ],
  },
  [Stage.EXAM_PREP]: {
    bandRange: [7.0, 9.0],
    minVocabMastered: 300,
    minGrammarProficiency: 'strong',
    recommendedMinutes: [150, 180],
    fourStrandBalance: { input: 25, output: 40, language: 15, fluency: 20 },
    themes: [
      { theme: 'Luyện đề Nghe', description: 'Làm trọn đề Nghe bấm giờ như thi thật' },
      { theme: 'Luyện đề Đọc', description: 'Làm trọn đề Đọc và tập chia thời gian hợp lý' },
      { theme: 'Luyện đề Viết', description: 'Làm trọn bài Viết Task 1 và Task 2 có chấm điểm' },
      { theme: 'Luyện đề Nói', description: 'Làm trọn bài Nói có chấm điểm AI và giáo viên' },
    ],
  },
};

const STAGE_TRANSITIONS: {
  from: Stage;
  to: Stage;
  conditions: {
    minAvgBand: number;
    minVocabMastered: number;
    minGrammarProficiency: string;
    minCompletionRate: number;
    minWeeksInStage: number;
  };
}[] = [
  {
    from: Stage.FOUNDATION,
    to: Stage.SKILL_BUILDING,
    conditions: {
      minAvgBand: 5.0,
      minVocabMastered: 50,
      minGrammarProficiency: 'medium',
      minCompletionRate: 0.75,
      minWeeksInStage: 2,
    },
  },
  {
    from: Stage.SKILL_BUILDING,
    to: Stage.INTEGRATION,
    conditions: {
      minAvgBand: 6.0,
      minVocabMastered: 150,
      minGrammarProficiency: 'strong',
      minCompletionRate: 0.8,
      minWeeksInStage: 2,
    },
  },
  {
    from: Stage.INTEGRATION,
    to: Stage.EXAM_PREP,
    conditions: {
      minAvgBand: 7.0,
      minVocabMastered: 300,
      minGrammarProficiency: 'strong',
      minCompletionRate: 0.85,
      minWeeksInStage: 2,
    },
  },
];

const QUESTION_TYPE_LABELS: Record<string, string> = {
  MULTIPLE_CHOICE: 'Multiple Choice',
  TRUE_FALSE_NOT_GIVEN: 'True / False / Not Given',
  YES_NO_NOT_GIVEN: 'Yes / No / Not Given',
  MATCHING_HEADING: 'Matching Headings',
  MATCHING_INFORMATION: 'Matching Information',
  MATCHING_FEATURES: 'Matching Features',
  MATCHING_SENTENCE_ENDINGS: 'Matching Sentence Endings',
  SENTENCE_COMPLETION: 'Sentence Completion',
  SUMMARY_COMPLETION: 'Summary Completion',
  NOTE_COMPLETION: 'Note Completion',
  TABLE_COMPLETION: 'Table Completion',
  FLOW_CHART_COMPLETION: 'Flow-chart Completion',
  DIAGRAM_LABELING: 'Diagram Labeling',
  SHORT_ANSWER: 'Short Answer',
  TASK1: 'Task 1',
  TASK2: 'Task 2',
  PART1: 'Part 1',
  PART2: 'Part 2',
  PART3: 'Part 3',
};

interface VocabStats {
  totalWords: number;
  mastered: number;
  learning: number;
  new: number;
}

interface GrammarStats {
  total: number;
  strong: number;
  medium: number;
  weak: number;
  unknown: number;
}

interface UserProficiency {
  avgBand: number | null;
  stage: Stage;
  vocabStats: VocabStats;
  grammarStats: GrammarStats;
  completionRate: number;
  readinessScore: number;
}

interface StageProgress {
  currentStage: Stage;
  weeksInStage: number;
  stageProgressPercent: number;
  readinessScore: number;
  nextMilestone: {
    stage: Stage;
    requirements: string[];
    currentValues: Record<string, number | null>;
  } | null;
}

interface TimeValidation {
  severity: 'critical' | 'high' | 'medium' | 'ok';
  message: string;
  adjustedTarget?: number;
  totalHoursNeeded: number;
  minimumDailyMinutes: number;
  effectiveStudyDays: number;
}

interface DailyTask {
  id: string;
  type: 'READING' | 'LISTENING' | 'WRITING' | 'SPEAKING' | 'VOCABULARY' | 'GRAMMAR';
  name: string;
  description: string;
  reason: string;
  completed: boolean;
  route: string;
  routeParams: Record<string, any>;
  estimatedMinutes: number;
  difficulty: 'easy' | 'medium' | 'hard';
  strand: 'input' | 'output' | 'language' | 'fluency';
}

interface DayPlan {
  date: string;
  dayName: string;
  tasks: DailyTask[];
  isRestDay: boolean;
  completedCount: number;
  totalCount: number;
  strandBreakdown: FourStrandBalance;
}

interface FourStrandBalance {
  input: number;
  output: number;
  language: number;
  fluency: number;
}

export interface CriterionScoreItem {
  key: string;
  short: string;
  label: string;
  avgScore: number;
  tip: string;
}

export interface SkillCriterionDiagnostic {
  criteria: CriterionScoreItem[];
  weakest: CriterionScoreItem | null;
}

export interface WeeklySkillSplitItem {
  primarySkill: CoreSkill;
  primaryDays: number;
  secondarySkill: CoreSkill;
  secondaryDays: number;
  isFocused: boolean;
}

export interface StudyPlanPersonalization {
  criterionWeaknesses: {
    WRITING: SkillCriterionDiagnostic;
    SPEAKING: SkillCriterionDiagnostic;
  };
  sm2Queue: {
    dueVocabCount: number;
    strugglingVocabCount: number;
    dueGrammarCount: number;
  };
  pacing: {
    recentAdherencePercent: number | null;
    completedLast7Days: number;
    mode: 'recovery' | 'steady' | 'accelerated';
    label: string;
    advice: string;
  };
  weeklySplit: {
    input: WeeklySkillSplitItem;
    output: WeeklySkillSplitItem;
  };
  focusSummary: string;
  owlTip: string;
}

export interface StudyPlan {
  isRealistic: boolean;
  warning?: string;
  adjustedTarget?: number;
  currentBand: number | null; // null = needs placement test
  targetBand: number | null; // null = needs to set target
  daysUntilExam: number | null; // null = no exam date set
  maxPossibleGain: number;
  dailyMinutes: number | null; // null = no preference set
  timeValidation?: TimeValidation;
  dailyTasks: DailyTask[];
  weeklyPlan: DayPlan[];
  fourStrandBalance: FourStrandBalance;
  difficultyLevel: 'easier' | 'standard' | 'challenging';
  motivationTips: string[];
  metacognitivePrompts: string[];
  recommendation: {
    status: 'warn' | 'ok';
    message: string;
  };
  recommendations: string[];
  // Stage info fields
  userProficiency: UserProficiency;
  currentStage: Stage;
  stageProgress: StageProgress;
  stageTheme: string;
  stageThemeDescription: string;
  stageNextMilestone?: { stage: string; requirements: string[] };
  // Missing skills info
  missingSkills?: string[];
  missingSkillsWarning?: string;
  assessedSkills?: { skill: string; band: number | null }[];
  // Per-part & per-questionType diagnostic breakdown
  partPerformance?: PartPerformanceBySkill;
  weakQuestionTypes?: WeakQuestionTypeSummary[];
  // Adaptive multi-signal personalization diagnostics
  personalization?: StudyPlanPersonalization;
}

export function roundToIeltsBand(raw: number): number {
  return Math.round(raw * 2) / 2;
}

export function computeEffectiveStudyDays(daysUntilExam: number): number {
  if (daysUntilExam <= 0) return 0;
  // Exact 6 study days / 7 calendar days (Sunday is rest day)
  return Math.max(1, daysUntilExam - Math.floor(daysUntilExam / 7));
}

export function calculateRequiredHours(
  currentBand: number,
  targetBand: number,
): number {
  if (targetBand <= currentBand) return 0;
  const start = Math.max(0, currentBand);
  const end = Math.min(9, targetBand);
  let totalHours = 0;
  for (const seg of BAND_HOURS_SEGMENTS) {
    const overlapStart = Math.max(start, seg.from);
    const overlapEnd = Math.min(end, seg.to);
    if (overlapEnd > overlapStart) {
      totalHours += (overlapEnd - overlapStart) * seg.hoursPerBand;
    }
  }
  return Math.round(totalHours * 10) / 10;
}

export function calculateAchievableBand(
  currentBand: number,
  availableHours: number,
): number {
  if (availableHours <= 0) return Math.min(9, Math.max(0, currentBand));
  let band = Math.max(0, currentBand);
  let remaining = availableHours;
  for (const seg of BAND_HOURS_SEGMENTS) {
    if (band >= seg.to) continue;
    const segStart = Math.max(band, seg.from);
    const segSpan = seg.to - segStart;
    const hoursForSeg = segSpan * seg.hoursPerBand;
    if (remaining >= hoursForSeg) {
      band = seg.to;
      remaining -= hoursForSeg;
    } else {
      band = segStart + remaining / seg.hoursPerBand;
      remaining = 0;
      break;
    }
  }
  return Math.min(9, Math.round(band * 10) / 10);
}

interface RecommendedTestCandidate {
  idTest: string;
  title: string;
  testType: CoreSkill;
  level: string;
  questionTypes: string[];
  questionCount: number;
  isClean: boolean;
}

interface ReviewTestCandidate {
  idTestResult: string;
  idTest: string;
  testTitle: string;
  testType: CoreSkill;
  bandScore: number;
  finishedAt: Date | null;
}

interface ClozeTopicCandidate {
  idTopic: string;
  nameTopic: string;
}

interface PlannerContentContext {
  testsBySkill: Record<CoreSkill, RecommendedTestCandidate[]>;
  historyByTestId: Map<
    string,
    { attempts: number; bestBand: number; lastFinishedAt: number }
  >;
  reviewTargets: ReviewTestCandidate[];
  clozeTopics: ClozeTopicCandidate[];
}

const JUNK_TEST_TITLE_RE =
  /^(123+|test\s*tạo|cho\s+ethan|testc-|reading-test-save|test\s+reading\s*-\s*numbering)/i;

@Injectable({ scope: Scope.REQUEST })
export class StudyPlannerService {
  private readonly logger = new Logger(StudyPlannerService.name);
  private readonly requestCache = new Map<
    string,
    { input: string[]; output: string[] }
  >();
  private readonly partPerfRequestCache = new Map<
    string,
    { partPerformance: PartPerformanceBySkill; weakQuestionTypes: WeakQuestionTypeSummary[] }
  >();
  private readonly contentRequestCache = new Map<string, PlannerContentContext>();

  constructor(
    private readonly db: DatabaseService,
    @Inject(CACHE_MANAGER) private cache: Cache,
    private readonly systemConfigService: SystemConfigService,
  ) {}

  private async invalidateUserPlanCaches(idUser: string): Promise<void> {
    await Promise.allSettled([
      this.cache.del(`study-plan:${idUser}:6`),
      this.cache.del(`study-plan:${idUser}:3`),
      this.cache.del(`study-plan:${idUser}:12`),
      this.cache.del(`weekly:${idUser}:0`),
      this.cache.del(`weekly:${idUser}:1`),
      this.cache.del(`proficiency:${idUser}`),
      this.cache.del(`weak-skills:${idUser}:2`),
      this.cache.del(`weak-skills:${idUser}:3`),
      this.cache.del(`part-perf:${idUser}`),
      this.cache.del(`statistics:overview:${idUser}`),
    ]);
  }

  private getCurrentWeekNumber(weekOffset: number = 0): number {
    const today = getStudyDay();
    const weekIndex = Math.floor(today.getTime() / (7 * 24 * 60 * 60 * 1000));
    return Math.max(0, weekIndex + weekOffset);
  }

  /**
   * Calculate realistic target and generate study plan.
   * Uses server-computed currentBand (IELTS 4-skill aggregation),
   * piecewise Cambridge GLH feasibility model (6 study days/week),
   * Paul Nation's Four Strands budget, and per-Part / per-QuestionType diagnostics.
   */
  async calculatePlan(
    dto: CalculatePlanDto & { idUser: string },
    savePreferences = true,
  ): Promise<StudyPlan> {
    this.logger.debug(`calculatePlan invoked for user=${dto.idUser} save=${savePreferences}`);
    try {
      const {
        idUser,
        targetBand: rawTargetBand,
        daysUntilExam,
        studyMinutesPerDay = 120,
      } = dto;
      const historyMonths = dto.historyMonths || 6;

      // Always resolve currentBand from DB on server (never trust client-supplied currentBand)
      const skillBands = await this.getSkillBands(idUser, historyMonths);
      const serverBand = this.computeOverallBandFromSkillBands(skillBands);
      const currentBand = serverBand;

      if (currentBand === null || currentBand === undefined) {
        throw new BadRequestException(
          'Placement test required. Please take the assessment to determine your current band.',
        );
      }

      let targetBand = rawTargetBand;
      if (targetBand === null || targetBand === undefined) {
        targetBand = currentBand;
      }
      if (daysUntilExam === null || daysUntilExam === undefined) {
        throw new BadRequestException(
          'Target exam date required. Please set your exam date in settings.',
        );
      }

      const minutes = studyMinutesPerDay ?? 120;

      // Unified Cambridge GLH + diminishing-returns feasibility model (6 study days/week)
      const effectiveStudyDays = computeEffectiveStudyDays(daysUntilExam);
      const availableHours = (effectiveStudyDays * minutes) / 60;
      const totalHoursNeeded = calculateRequiredHours(currentBand, targetBand);
      const achievableBand = calculateAchievableBand(currentBand, availableHours);
      const maxPossibleGain = Math.max(
        0,
        Math.round((achievableBand - currentBand) * 10) / 10,
      );
      const timeValidation = this.validateTime(
        currentBand,
        targetBand,
        daysUntilExam,
        minutes,
      );
      const isRealistic =
        totalHoursNeeded === 0 || availableHours / totalHoursNeeded >= 0.8;

      // Get user proficiency, four-strand balance, and per-part / per-questionType analytics
      const [prof, diagnostics] = await Promise.all([
        this.calculateUserProficiency(idUser, historyMonths),
        this.getPartAndTypePerformance(idUser),
      ]);

      const fourStrandBalance = await this.calculateFourStrandBalance(
        minutes,
        prof.stage,
        skillBands,
      );

      const allSkills: CoreSkill[] = ['READING', 'LISTENING', 'WRITING', 'SPEAKING'];
      const assessedSkills = allSkills
        .filter((s) => (skillBands[s]?.length ?? 0) > 0)
        .map((s) => {
          const scores = skillBands[s];
          const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
          return { skill: s, band: roundToIeltsBand(avg) };
        });
      const missingSkills = allSkills.filter(
        (s) => (skillBands[s]?.length ?? 0) === 0,
      );
      const missingSkillsWarning =
        missingSkills.length > 0
          ? `Còn ${missingSkills.length} kỹ năng chưa đánh giá (${missingSkills.join(', ')}). Làm thêm để tăng độ chính xác lộ trình lên 100%.`
          : '';

      const personalization = await this.buildPersonalizationProfile({
        userId: idUser,
        targetBand,
        daysUntilExam,
        dailyMinutes: minutes,
        skillBands,
        missingSkills,
        diagnostics,
      });

      const currentWeekNumber = this.getCurrentWeekNumber(0);
      const theme = this.getWeeklyTheme(prof.stage, currentWeekNumber);
      const today = getStudyDay();
      const todayDayIndex = (today.getUTCDay() + 6) % 7; // 0=Mon, 6=Sun
      const todayCompletions = await this.db.userDailyTaskCompletion.findMany({
        where: {
          idUser,
          date: today,
          completed: true,
        },
        select: { taskType: true },
      });
      const todayCompletedTypes = new Set(
        todayCompletions.map((c) => c.taskType.toUpperCase()),
      );

      const dailyTasks =
        todayDayIndex === 6
          ? []
          : (
              await this.generateDailyTasks(
                idUser,
                prof.stage,
                theme.theme,
                minutes,
                todayDayIndex,
                {
                  fourStrandBalance,
                  missingSkills,
                  diagnostics,
                  personalization,
                  isToday: true,
                },
              )
            ).map((t) => ({ ...t, completed: todayCompletedTypes.has(t.type) }));

      const weeklyPlan = await this.generateWeeklyPlan(
        idUser,
        minutes,
        prof.stage,
        0,
        {
          fourStrandBalance,
          missingSkills,
          diagnostics,
          personalization,
        },
      );

      const stageProgress = await this.calculateStageProgress(
        idUser,
        historyMonths,
      );

      const recommendation = this.getRecommendation(
        minutes,
        currentBand,
        targetBand,
      );
      const recommendations = this.buildActionableRecommendations({
        recommendation,
        timeValidation,
        missingSkills,
        diagnostics,
      });

      const plan: StudyPlan = {
        isRealistic,
        currentBand,
        targetBand,
        daysUntilExam,
        maxPossibleGain,
        dailyMinutes: minutes,
        timeValidation,
        dailyTasks,
        weeklyPlan,
        fourStrandBalance,
        difficultyLevel: this.determineDifficultyLevel(currentBand, targetBand),
        motivationTips: this.generateMotivationTips(
          currentBand,
          targetBand,
          daysUntilExam,
        ),
        metacognitivePrompts: this.generateMetacognitivePrompts(),
        recommendation,
        recommendations,
        userProficiency: prof,
        currentStage: prof.stage,
        stageProgress,
        stageTheme: theme.theme,
        stageThemeDescription: theme.description,
        stageNextMilestone: stageProgress.nextMilestone
          ? {
              stage: stageProgress.nextMilestone.stage,
              requirements: stageProgress.nextMilestone.requirements,
            }
          : undefined,
        missingSkills,
        missingSkillsWarning,
        assessedSkills,
        partPerformance: diagnostics.partPerformance,
        weakQuestionTypes: diagnostics.weakQuestionTypes,
        personalization,
      };

      if (!isRealistic) {
        const adjusted = Math.max(
          currentBand,
          Math.min(targetBand, roundToIeltsBand(achievableBand)),
        );
        plan.warning = this.generateWarning(
          currentBand,
          targetBand,
          daysUntilExam,
          minutes,
          totalHoursNeeded,
          adjusted,
        );
        plan.adjustedTarget = adjusted;
      }

      if (savePreferences) {
        const targetExamDate = new Date(today);
        targetExamDate.setUTCDate(today.getUTCDate() + daysUntilExam);
        await this.db.$transaction([
          this.db.user.update({
            where: { idUser },
            data: { targetBandScore: targetBand, targetExamDate },
          }),
          this.db.userStudyPreference.upsert({
            where: { idUser },
            create: { idUser, dailyMinutesAvailable: minutes },
            update: { dailyMinutesAvailable: minutes },
          }),
        ]);
        await this.invalidateUserPlanCaches(idUser);
      }

      return plan;
    } catch (error) {
      this.logger.error(
        `calculatePlan error for user=${dto.idUser}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  private buildActionableRecommendations(input: {
    recommendation: { status: 'warn' | 'ok'; message: string };
    timeValidation: TimeValidation;
    missingSkills: string[];
    diagnostics: {
      partPerformance: PartPerformanceBySkill;
      weakQuestionTypes: WeakQuestionTypeSummary[];
    };
  }): string[] {
    const items: string[] = [];
    if (input.timeValidation?.message) {
      items.push(input.timeValidation.message);
    }
    if (input.missingSkills.length > 0) {
      items.push(
        `Còn ${input.missingSkills.length} kỹ năng chưa đánh giá (${input.missingSkills.join(', ')}). Làm thêm bài đánh giá để lộ trình bám sát năng lực thực tế.`,
      );
    }
    const weakestParts = (
      Object.values(input.diagnostics.partPerformance).flat() as PartPerformanceItem[]
    )
      .filter((p) => p.status === 'weak')
      .sort((a, b) => {
        const scoreA = a.accuracy ?? ((a.avgBand ?? 0) / 9) * 100;
        const scoreB = b.accuracy ?? ((b.avgBand ?? 0) / 9) * 100;
        return scoreA - scoreB;
      })
      .slice(0, 2);

    for (const part of weakestParts) {
      const metric =
        part.accuracy != null
          ? `độ chính xác ${part.accuracy}%`
          : `band TB ${part.avgBand?.toFixed(1)}`;
      items.push(
        `Ưu tiên củng cố ${part.skill} · ${part.label} (${metric}, ${part.totalAttempts} lượt).`,
      );
    }
    if (input.diagnostics.weakQuestionTypes.length > 0) {
      const topQt = input.diagnostics.weakQuestionTypes[0];
      const label =
        QUESTION_TYPE_LABELS[topQt.questionType] || topQt.questionType;
      items.push(
        `Dạng câu hỏi cần luyện nhiều nhất: ${topQt.skill} · ${label} (đúng ${topQt.accuracy}% / ${topQt.totalAttempts} câu).`,
      );
    }
    if (items.length === 0 && input.recommendation?.message) {
      items.push(input.recommendation.message);
    }
    return items.slice(0, 4);
  }

  private getRecommendation(
    minutes: number,
    currentBand: number,
    targetBand: number,
  ): { status: 'warn' | 'ok'; message: string } {
    if (minutes < 60) {
      return {
        status: 'warn',
        message: `Với ${minutes} phút/ngày, khó tạo tiến bộ bền vững. Khuyến nghị tối thiểu 60 phút/ngày (6 ngày/tuần).`,
      };
    } else if (minutes < 90 && targetBand - currentBand >= 1.0) {
      return {
        status: 'warn',
        message: `Mục tiêu tăng ${(targetBand - currentBand).toFixed(1)} band nên duy trì 90–120 phút/ngày theo chuẩn Cambridge GLH.`,
      };
    } else if (minutes < 90) {
      return {
        status: 'ok',
        message: `Khuyến nghị 60–90 phút/ngày (6 ngày/tuần) để đạt mục tiêu band ${targetBand}.`,
      };
    } else {
      return {
        status: 'ok',
        message: `Tuyệt vời! ${minutes} phút/ngày phân bổ đều cả 4 kỹ năng, từ vựng và ngữ pháp giúp tiến bộ bền vững.`,
      };
    }
  }

  /**
   * Paul Nation (2007) Four Strands time budget:
   * Guarantees every strand > 0 (fluency >= 15% of dailyMinutes, language respects
   * admin SystemConfig while staying within 15%–30%), and exact sum === dailyMinutes.
   */
  private async calculateFourStrandBalance(
    dailyMinutes: number,
    stage: Stage,
    skillBands: Record<string, number[]>,
  ): Promise<FourStrandBalance> {
    if (dailyMinutes <= 0) {
      return { input: 0, output: 0, language: 0, fluency: 0 };
    }

    const stageRatios = STAGE_CONFIGS[stage].fourStrandBalance;
    const config = await this.systemConfigService
      ?.getStudyPlannerConfig?.()
      .catch(() => null);

    // 1. Fluency strand (Nation 2007: >= 15% of total time, never 0 or negative)
    const fluency = Math.max(
      10,
      Math.round((dailyMinutes * stageRatios.fluency) / 100),
    );

    // 2. Language-focused strand (Vocab + Grammar, respects admin config bounded to 15%–30%)
    const vocabMinutes = config?.vocabMinutes ?? Math.max(10, Math.round(dailyMinutes * 0.1));
    const grammarFloorMinutes = config?.grammarFloorMinutes ?? 5;
    const grammarPercent = await this.getGrammarPercent(stage);
    const rawLanguage =
      vocabMinutes +
      Math.max(grammarFloorMinutes, Math.round((dailyMinutes * grammarPercent) / 100));
    const minLanguage = Math.max(10, Math.round(dailyMinutes * 0.15));
    const maxLanguage = Math.max(minLanguage, Math.round(dailyMinutes * 0.3));
    const language = Math.min(maxLanguage, Math.max(minLanguage, rawLanguage));

    // 3. Remaining core minutes split between Meaning-focused Input & Output by priority weights
    const coreMinutes = Math.max(0, dailyMinutes - language - fluency);
    const weights = this.getPriorityWeights(skillBands);
    const inputWeight = (weights.READING || 0) + (weights.LISTENING || 0);
    const outputWeight = (weights.WRITING || 0) + (weights.SPEAKING || 0);
    const totalCoreWeight = inputWeight + outputWeight;

    // Keep both Input & Output bounded in [30%, 70%] of coreMinutes so neither starves
    const rawInputRatio =
      totalCoreWeight > 0
        ? inputWeight / totalCoreWeight
        : stageRatios.input / (stageRatios.input + stageRatios.output);
    const clampedInputRatio = Math.min(0.7, Math.max(0.3, rawInputRatio));
    const input = Math.round(coreMinutes * clampedInputRatio);
    const output = Math.max(0, coreMinutes - input);

    return {
      input,
      output,
      language,
      fluency,
    };
  }

  private async getGrammarPercent(stage: Stage): Promise<number> {
    try {
      const config = await this.systemConfigService?.getStudyPlannerConfig?.();
      return (
        config?.grammarPercentByStage?.[stage] ??
        this.getDefaultGrammarPercent(stage)
      );
    } catch {
      return this.getDefaultGrammarPercent(stage);
    }
  }

  private getDefaultGrammarPercent(stage: Stage): number {
    switch (stage) {
      case Stage.FOUNDATION:
        return 25;
      case Stage.SKILL_BUILDING:
        return 18;
      case Stage.INTEGRATION:
        return 13;
      case Stage.EXAM_PREP:
        return 10;
      default:
        return 15;
    }
  }

  private getPriorityWeights(
    skillBands: Record<string, number[]>,
  ): Record<string, number> {
    const skillAvgs: { skill: string; avg: number }[] = [];
    for (const [skill, bands] of Object.entries(skillBands)) {
      if (bands.length > 0) {
        const avg = bands.reduce((a, b) => a + b, 0) / bands.length;
        skillAvgs.push({ skill, avg });
      }
    }

    skillAvgs.sort((a, b) => a.avg - b.avg);

    const weights: Record<string, number> = {};
    const count = skillAvgs.length;

    if (count === 0) {
      return { READING: 25, LISTENING: 25, WRITING: 25, SPEAKING: 25 };
    }

    if (count === 1) {
      weights[skillAvgs[0].skill] = 100;
    } else if (count === 2) {
      weights[skillAvgs[0].skill] = 55;
      weights[skillAvgs[1].skill] = 45;
    } else if (count === 3) {
      weights[skillAvgs[0].skill] = 40;
      weights[skillAvgs[1].skill] = 35;
      weights[skillAvgs[2].skill] = 25;
    } else {
      weights[skillAvgs[0].skill] = 40;
      weights[skillAvgs[1].skill] = 30;
      weights[skillAvgs[2].skill] = 20;
      weights[skillAvgs[3].skill] = 10;
    }

    return weights;
  }

  private isScoredTestResult(r: {
    bandScore?: number | null;
    test?: { testType?: string | null } | null;
  }): boolean {
    if (typeof r.bandScore !== 'number' || !Number.isFinite(r.bandScore)) {
      return false;
    }
    if (r.bandScore > 0) return true;
    const type = r.test?.testType;
    return r.bandScore >= 0 && (type === 'READING' || type === 'LISTENING');
  }

  /**
   * Official IELTS overall band aggregation:
   * Compute mean for each assessed skill first, then mean across assessed skills,
   * rounded to the nearest 0.5 (.25 → .5, .75 → +1.0).
   */
  private computeOverallBandFromSkillBands(
    skillBands: Record<string, number[]>,
  ): number | null {
    const skillMeans: number[] = [];
    for (const skill of ['READING', 'LISTENING', 'WRITING', 'SPEAKING']) {
      const scores = skillBands[skill];
      if (Array.isArray(scores) && scores.length > 0) {
        const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
        skillMeans.push(avg);
      }
    }
    if (skillMeans.length === 0) return null;
    const overallRaw =
      skillMeans.reduce((a, b) => a + b, 0) / skillMeans.length;
    return roundToIeltsBand(overallRaw);
  }

  private async getSkillBands(
    userId: string,
    historyMonths: number = 6,
  ): Promise<Record<string, number[]>> {
    const cutoffDate = new Date();
    cutoffDate.setMonth(cutoffDate.getMonth() - historyMonths);

    const results = await this.db.userTestResult.findMany({
      where: {
        idUser: userId,
        status: 'FINISHED',
        finishedAt: { gte: cutoffDate },
      },
      include: { test: { select: { testType: true } } },
    });

    const skillMap: Record<string, number[]> = {
      READING: [],
      LISTENING: [],
      WRITING: [],
      SPEAKING: [],
    };

    for (const r of results) {
      if (this.isScoredTestResult(r) && skillMap[r.test.testType]) {
        skillMap[r.test.testType].push(r.bandScore);
      }
    }

    return skillMap;
  }

  /**
   * Aggregate per-Part & per-QuestionType strength/weakness across all 4 skills.
   * Uses ROW_NUMBER() OVER (PARTITION BY idTest ORDER BY order ASC) for R/L parts
   * so both 0-based (manual/import) and 1-based (PDF extract) tests map consistently to Part 1..4.
   */
  async getPartAndTypePerformance(userId: string): Promise<{
    partPerformance: PartPerformanceBySkill;
    weakQuestionTypes: WeakQuestionTypeSummary[];
  }> {
    const memoized = this.partPerfRequestCache.get(userId);
    if (memoized) return memoized;

    const cacheKey = `part-perf:${userId}`;
    const cached = await this.cache
      .get<{
        partPerformance: PartPerformanceBySkill;
        weakQuestionTypes: WeakQuestionTypeSummary[];
      }>(cacheKey)
      .catch(() => null);
    if (cached) {
      this.partPerfRequestCache.set(userId, cached);
      return cached;
    }

    const [rlRows, writingSubs, speakingSubs, qtRows] = await Promise.all([
      this.db.$queryRaw
        ? this.db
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
               WHERE ua."idUser" = ${userId}
                 AND r."status" = 'FINISHED'::"TestStatus"
               GROUP BY np."testType", np."partNumber"
               ORDER BY np."testType" ASC, np."partNumber" ASC
            `
            .catch(() => [])
        : Promise.resolve([]),
      this.db.userWritingSubmission?.findMany
        ? this.db.userWritingSubmission
            .findMany({
              where: {
                idUser: userId,
                aiGradingStatus: 'COMPLETED',
                aiOverallScore: { not: null },
              },
              select: {
                aiOverallScore: true,
                writingTask: { select: { taskType: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      this.db.userSpeakingSubmission?.findMany
        ? this.db.userSpeakingSubmission
            .findMany({
              where: {
                idUser: userId,
                aiGradingStatus: 'COMPLETED',
                aiOverallScore: { not: null },
              },
              select: {
                aiOverallScore: true,
                speakingTask: { select: { part: true } },
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      this.db.questionTypePerformance?.findMany
        ? this.db.questionTypePerformance
            .findMany({
              where: { idUser: userId, totalAttempts: { gte: 3 } },
              orderBy: { errorRate: 'desc' },
            })
            .catch(
              (): Array<{
                skillType: string;
                questionType: string;
                totalAttempts: number;
                errorRate: number;
              }> => [],
            )
        : Promise.resolve(
            [] as Array<{
              skillType: string;
              questionType: string;
              totalAttempts: number;
              errorRate: number;
            }>,
          ),
    ]);

    const classifyRl = (
      attempts: number,
      accuracy: number | null,
    ): ProficiencyStatus => {
      if (attempts < RL_MIN_PART_ATTEMPTS || accuracy === null) {
        return 'insufficient';
      }
      if (accuracy >= 75) return 'strong';
      if (accuracy >= 55) return 'medium';
      return 'weak';
    };

    const classifyWs = (
      attempts: number,
      avgBand: number | null,
    ): ProficiencyStatus => {
      if (attempts < WS_MIN_PART_ATTEMPTS || avgBand === null) {
        return 'insufficient';
      }
      if (avgBand >= 7.0) return 'strong';
      if (avgBand >= 5.5) return 'medium';
      return 'weak';
    };

    const rlMap = new Map<string, { totalAttempts: number; correctCount: number }>();
    for (const row of rlRows ?? []) {
      const partNum = Number(row.partNumber);
      const key = `${row.skillType}:${partNum}`;
      rlMap.set(key, {
        totalAttempts: Number(row.totalAttempts) || 0,
        correctCount: Number(row.correctCount) || 0,
      });
    }

    const buildRlParts = (
      skill: 'READING' | 'LISTENING',
      maxParts: number,
    ): PartPerformanceItem[] => {
      const items: PartPerformanceItem[] = [];
      for (let p = 1; p <= maxParts; p++) {
        const stat = rlMap.get(`${skill}:${p}`);
        const totalAttempts = stat?.totalAttempts ?? 0;
        const correctCount = stat?.correctCount ?? 0;
        const accuracy =
          totalAttempts > 0
            ? Math.round((correctCount / totalAttempts) * 100)
            : null;
        items.push({
          skill,
          partNumber: p,
          label: skill === 'READING' ? `Passage ${p}` : `Part ${p}`,
          key: `PART${p}`,
          totalAttempts,
          correctCount,
          accuracy,
          status: classifyRl(totalAttempts, accuracy),
        });
      }
      return items;
    };

    // Writing Task 1 & Task 2
    const writingAgg = new Map<string, { sum: number; count: number }>();
    for (const sub of writingSubs ?? []) {
      const taskType = sub.writingTask?.taskType;
      if (!taskType || sub.aiOverallScore == null) continue;
      const cur = writingAgg.get(taskType) ?? { sum: 0, count: 0 };
      cur.sum += sub.aiOverallScore;
      cur.count += 1;
      writingAgg.set(taskType, cur);
    }

    const writingParts: PartPerformanceItem[] = (
      [
        { key: 'TASK1', partNumber: 1, label: 'Task 1' },
        { key: 'TASK2', partNumber: 2, label: 'Task 2' },
      ] as const
    ).map((slot) => {
      const agg = writingAgg.get(slot.key);
      const totalAttempts = agg?.count ?? 0;
      const avgBand =
        totalAttempts > 0 ? roundToIeltsBand(agg!.sum / totalAttempts) : null;
      return {
        skill: 'WRITING',
        partNumber: slot.partNumber,
        label: slot.label,
        key: slot.key,
        totalAttempts,
        avgBand,
        status: classifyWs(totalAttempts, avgBand),
      };
    });

    // Speaking Part 1, 2, 3
    const speakingAgg = new Map<string, { sum: number; count: number }>();
    for (const sub of speakingSubs ?? []) {
      const part = sub.speakingTask?.part;
      if (!part || sub.aiOverallScore == null) continue;
      const cur = speakingAgg.get(part) ?? { sum: 0, count: 0 };
      cur.sum += sub.aiOverallScore;
      cur.count += 1;
      speakingAgg.set(part, cur);
    }

    const speakingParts: PartPerformanceItem[] = (
      [
        { key: 'PART1', partNumber: 1, label: 'Part 1' },
        { key: 'PART2', partNumber: 2, label: 'Part 2' },
        { key: 'PART3', partNumber: 3, label: 'Part 3' },
      ] as const
    ).map((slot) => {
      const agg = speakingAgg.get(slot.key);
      const totalAttempts = agg?.count ?? 0;
      const avgBand =
        totalAttempts > 0 ? roundToIeltsBand(agg!.sum / totalAttempts) : null;
      return {
        skill: 'SPEAKING',
        partNumber: slot.partNumber,
        label: slot.label,
        key: slot.key,
        totalAttempts,
        avgBand,
        status: classifyWs(totalAttempts, avgBand),
      };
    });

    const weakQuestionTypes: WeakQuestionTypeSummary[] = (qtRows ?? [])
      .filter(
        (q) =>
          (q.skillType === 'READING' || q.skillType === 'LISTENING') &&
          q.errorRate >= 0.3,
      )
      .slice(0, 6)
      .map((q) => ({
        skill: q.skillType as CoreSkill,
        questionType: q.questionType,
        totalAttempts: q.totalAttempts,
        errorRate: Math.round(q.errorRate * 100) / 100,
        accuracy: Math.max(0, Math.min(100, Math.round((1 - q.errorRate) * 100))),
      }));

    const result = {
      partPerformance: {
        READING: buildRlParts('READING', 3),
        LISTENING: buildRlParts('LISTENING', 4),
        WRITING: writingParts,
        SPEAKING: speakingParts,
      },
      weakQuestionTypes,
    };

    this.partPerfRequestCache.set(userId, result);
    await this.cache.set(cacheKey, result, 60).catch(() => undefined);
    return result;
  }

  private validateTime(
    currentBand: number,
    targetBand: number,
    daysUntilExam: number,
    studyMinutesPerDay: number,
  ): TimeValidation {
    const effectiveStudyDays = computeEffectiveStudyDays(daysUntilExam);
    const totalHoursNeeded = calculateRequiredHours(currentBand, targetBand);

    if (totalHoursNeeded <= 0) {
      return {
        severity: 'ok',
        message: `Bạn đã đạt mục tiêu band ${targetBand}. Lộ trình sẽ tập trung duy trì phong độ và luyện đề nâng cao.`,
        totalHoursNeeded: 0,
        minimumDailyMinutes: 0,
        effectiveStudyDays,
      };
    }

    const availableHours = (effectiveStudyDays * studyMinutesPerDay) / 60;
    const minimumDailyMinutes = Math.ceil(
      (totalHoursNeeded * 60) / effectiveStudyDays,
    );
    const ratio = (availableHours / totalHoursNeeded) * 100;
    const achievableBand = calculateAchievableBand(currentBand, availableHours);
    const adjustedBand = Math.max(
      currentBand,
      Math.min(targetBand, roundToIeltsBand(achievableBand)),
    );

    let severity: 'critical' | 'high' | 'medium' | 'ok';
    let message: string;

    if (ratio < 50) {
      severity = 'critical';
      message = `Với ${studyMinutesPerDay} phút/ngày (${effectiveStudyDays} ngày học, đã trừ Chủ Nhật nghỉ), dự kiến đạt ~${adjustedBand.toFixed(1)} band (cần ~${Math.round(totalHoursNeeded)}h cho band ${targetBand}).`;
    } else if (ratio < 80) {
      severity = 'high';
      message = `Lộ trình khá gấp (${Math.round(availableHours)}h/${Math.round(totalHoursNeeded)}h theo chuẩn GLH). Khuyến nghị nâng lên ${minimumDailyMinutes} phút/ngày hoặc điều chỉnh mục tiêu ~${adjustedBand.toFixed(1)}.`;
    } else if (ratio < 100) {
      severity = 'medium';
      message = `Mục tiêu band ${targetBand} khả thi nếu học đều ${studyMinutesPerDay} phút/ngày trong ${effectiveStudyDays} ngày học.`;
    } else {
      severity = 'ok';
      message = `Với ${studyMinutesPerDay} phút/ngày (${Math.round(availableHours)}h trong ${effectiveStudyDays} ngày học), mục tiêu band ${targetBand} hoàn toàn khả thi.`;
    }

    return {
      severity,
      message,
      totalHoursNeeded: Math.round(totalHoursNeeded),
      minimumDailyMinutes,
      effectiveStudyDays,
      adjustedTarget: ratio < 80 ? adjustedBand : undefined,
    };
  }

  private determineDifficultyLevel(
    currentBand: number,
    targetBand: number,
  ): 'easier' | 'standard' | 'challenging' {
    const gap = targetBand - currentBand;
    if (gap > 1.5) return 'easier';
    if (gap > 0.5) return 'standard';
    return 'challenging';
  }

  private generateWarning(
    currentBand: number,
    targetBand: number,
    daysUntilExam: number,
    dailyMinutes: number,
    totalHoursNeeded: number,
    adjustedTarget: number,
  ): string {
    const studyDaysNeeded = Math.ceil((totalHoursNeeded * 60) / Math.max(1, dailyMinutes));
    const calendarDaysNeeded = Math.ceil((studyDaysNeeded * 7) / STUDY_DAYS_PER_WEEK);
    return `Từ band ${currentBand.toFixed(1)} lên ${targetBand.toFixed(1)} cần ~${Math.round(totalHoursNeeded)} giờ học có cấu trúc (Cambridge GLH). Với ${dailyMinutes} phút/ngày (6 ngày/tuần) trong ${daysUntilExam} ngày, mục tiêu khả thi nhất là ~${adjustedTarget.toFixed(1)} (hoặc cần khoảng ${calendarDaysNeeded} ngày).`;
  }

  private generateMotivationTips(
    currentBand: number,
    targetBand: number,
    daysUntilExam: number,
  ): string[] {
    const tips: string[] = [];
    if (daysUntilExam > 90) {
      tips.push(
        'Bạn có quỹ thời gian tốt — hãy bám đều 4 kênh học mỗi ngày và nghỉ ngơi vào Chủ Nhật để tránh quá tải.',
      );
    } else if (targetBand > currentBand) {
      tips.push(
        'Tập trung vào các Part và dạng câu hỏi yếu nhất trước để tăng band nhanh nhất trong giai đoạn nước rút.',
      );
    }
    tips.push('Hoàn thành task đầu tiên trong ngày để tạo đà duy trì streak.');
    tips.push('Tham gia diễn đàn để trao đổi kinh nghiệm với người học cùng mục tiêu.');
    return tips;
  }

  private generateMetacognitivePrompts(): string[] {
    return [
      "Sau mỗi bài luyện: 'Mình đã hiểu được bao nhiêu % nội dung và sai ở dạng câu hỏi nào?'",
      "Cuối tuần: 'Tuần này Part nào mình tiến bộ rõ nhất? Part nào cần thêm thời gian?'",
      "Khi gặp câu sai: 'Mình sai do từ vựng, bẫy paraphrase hay thiếu thời gian?'",
      "Trước khi học: 'Hôm nay mình ưu tiên cải thiện kỹ năng và dạng bài cụ thể nào?'",
    ];
  }

  /**
   * Pick ordered [primary, secondary] skills for Input (READING/LISTENING) or Output (WRITING/SPEAKING).
   * Prioritizes unassessed (missingSkills) first so learners complete their diagnostic profile,
   * then orders by weakest band first.
   */
  private resolveSkillOrder<T extends CoreSkill>(
    pair: [T, T],
    weakList: string[],
    missingSkills: string[],
  ): [T, T] {
    const ordered: T[] = [];
    for (const s of pair) {
      if (missingSkills.includes(s) && !ordered.includes(s)) ordered.push(s);
    }
    for (const s of weakList) {
      if ((s === pair[0] || s === pair[1]) && !ordered.includes(s as T)) {
        ordered.push(s as T);
      }
    }
    for (const s of pair) {
      if (!ordered.includes(s)) ordered.push(s);
    }
    return [ordered[0], ordered[1]];
  }

  private pickWeakestPartForSkill(
    skill: CoreSkill,
    partPerformance?: PartPerformanceBySkill,
  ): PartPerformanceItem | null {
    const parts = partPerformance?.[skill] ?? [];
    const candidates = parts.filter((p) => p.status !== 'insufficient');
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => {
      const scoreA = a.accuracy ?? ((a.avgBand ?? 0) / 9) * 100;
      const scoreB = b.accuracy ?? ((b.avgBand ?? 0) / 9) * 100;
      return scoreA - scoreB;
    });
    return candidates[0].status === 'strong' ? null : candidates[0];
  }

  private pickWeakestQuestionTypeForSkill(
    skill: CoreSkill,
    weakQuestionTypes?: WeakQuestionTypeSummary[],
  ): WeakQuestionTypeSummary | null {
    if (!weakQuestionTypes?.length) return null;
    return weakQuestionTypes.find((qt) => qt.skill === skill) ?? null;
  }

  private extractCriterionDiagnostics(
    skill: 'WRITING' | 'SPEAKING',
    submissions: Array<{ aiDetailedFeedback?: unknown }>,
  ): SkillCriterionDiagnostic {
    const defs =
      skill === 'WRITING'
        ? [
            {
              key: 'taskAchievement',
              aliases: ['taskAchievement', 'taskResponse', 'ta'],
              short: 'TA/TR',
              label: 'Trả lời đúng đề',
              tip: 'phân tích kỹ yêu cầu đề bài, nêu rõ quan điểm và đủ ý cho các đoạn thân bài',
            },
            {
              key: 'coherenceAndCohesion',
              aliases: ['coherenceAndCohesion', 'cc'],
              short: 'CC',
              label: 'Mạch lạc & Liên kết',
              tip: 'chia đoạn rõ ràng, mỗi đoạn 1 ý chính và dùng từ nối tự nhiên',
            },
            {
              key: 'lexicalResource',
              aliases: ['lexicalResource', 'lr'],
              short: 'LR',
              label: 'Vốn từ vựng',
              tip: 'tránh lặp từ bằng cách diễn đạt lại và dùng cụm từ tự nhiên đúng chủ đề',
            },
            {
              key: 'grammaticalRangeAndAccuracy',
              aliases: ['grammaticalRangeAndAccuracy', 'gra'],
              short: 'GRA',
              label: 'Ngữ pháp',
              tip: 'kết hợp câu ghép/câu phức và soát lại lỗi chia thì, mạo từ trước khi nộp',
            },
          ]
        : [
            {
              key: 'fluencyAndCoherence',
              aliases: ['fluencyAndCoherence', 'fc'],
              short: 'FC',
              label: 'Trôi chảy & Mạch lạc',
              tip: 'trả lời có mở ý, ví dụ ngắn gọn và giữ nhịp nói đều thay vì ngập ngừng lâu',
            },
            {
              key: 'lexicalResource',
              aliases: ['lexicalResource', 'lr'],
              short: 'LR',
              label: 'Vốn từ vựng',
              tip: 'dùng cụm từ quen thuộc đúng ngữ cảnh thay vì cố dịch từng từ sang tiếng Anh',
            },
            {
              key: 'grammaticalRangeAndAccuracy',
              aliases: ['grammaticalRangeAndAccuracy', 'gra'],
              short: 'GRA',
              label: 'Ngữ pháp khi nói',
              tip: 'giữ đúng thì theo câu hỏi (quá khứ/hiện tại/tương lai) và thêm câu phức ngắn',
            },
            {
              key: 'pronunciation',
              aliases: ['pronunciation', 'p'],
              short: 'PR',
              label: 'Phát âm & Ngữ điệu',
              tip: 'phát âm rõ âm cuối (-s/-ed), nhấn đúng trọng âm từ và ngắt nghỉ tự nhiên',
            },
          ];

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

    const criteria: CriterionScoreItem[] = [];
    for (const def of defs) {
      const agg = sums.get(def.key);
      if (!agg || agg.count === 0) continue;
      criteria.push({
        key: def.key,
        short: def.short,
        label: def.label,
        avgScore: Math.round((agg.sum / agg.count) * 10) / 10,
        tip: def.tip,
      });
    }

    if (criteria.length === 0) {
      return { criteria: [], weakest: null };
    }

    const weakest = [...criteria].sort((a, b) => a.avgScore - b.avgScore)[0];
    return { criteria, weakest };
  }

  private computeWeeklySkillSplit(
    pair: [CoreSkill, CoreSkill],
    skillBands: Record<string, number[]>,
    missingSkills: string[],
  ): WeeklySkillSplitItem {
    const [a, b] = pair;
    const avg = (skill: CoreSkill): number | null => {
      const scores = skillBands[skill];
      if (!Array.isArray(scores) || scores.length === 0) return null;
      return scores.reduce((acc, v) => acc + v, 0) / scores.length;
    };

    const avgA = avg(a);
    const avgB = avg(b);
    const missingA = missingSkills.includes(a) || avgA === null;
    const missingB = missingSkills.includes(b) || avgB === null;

    if (missingA && !missingB) {
      return {
        primarySkill: a,
        primaryDays: 4,
        secondarySkill: b,
        secondaryDays: 2,
        isFocused: true,
      };
    }
    if (!missingA && missingB) {
      return {
        primarySkill: b,
        primaryDays: 4,
        secondarySkill: a,
        secondaryDays: 2,
        isFocused: true,
      };
    }
    if (avgA !== null && avgB !== null) {
      const gap = Math.abs(avgA - avgB);
      const weaker = avgA <= avgB ? a : b;
      const stronger = weaker === a ? b : a;
      if (gap >= 1.5) {
        return {
          primarySkill: weaker,
          primaryDays: 4,
          secondarySkill: stronger,
          secondaryDays: 2,
          isFocused: true,
        };
      }
      return {
        primarySkill: weaker,
        primaryDays: 3,
        secondarySkill: stronger,
        secondaryDays: 3,
        isFocused: false,
      };
    }

    return {
      primarySkill: a,
      primaryDays: 3,
      secondarySkill: b,
      secondaryDays: 3,
      isFocused: false,
    };
  }

  private async buildPersonalizationProfile(input: {
    userId: string;
    targetBand: number;
    daysUntilExam: number;
    dailyMinutes: number;
    skillBands: Record<string, number[]>;
    missingSkills: string[];
    diagnostics: {
      partPerformance: PartPerformanceBySkill;
      weakQuestionTypes: WeakQuestionTypeSummary[];
    };
  }): Promise<StudyPlanPersonalization> {
    const { userId, dailyMinutes, skillBands, missingSkills, diagnostics } = input;
    const today = getStudyDay();
    const endOfToday = new Date(today);
    endOfToday.setUTCHours(23, 59, 59, 999);
    const sevenDaysAgo = new Date(today);
    sevenDaysAgo.setUTCDate(today.getUTCDate() - 6);

    const [
      writingSubs,
      speakingSubs,
      dueVocabCount,
      strugglingVocabCount,
      dueGrammarCount,
      recentCompletions,
      anyPriorCompletion,
    ] = await Promise.all([
      this.db.userWritingSubmission?.findMany
        ? this.db.userWritingSubmission
            .findMany({
              where: { idUser: userId, aiGradingStatus: 'COMPLETED' },
              select: { aiDetailedFeedback: true },
              orderBy: { submittedAt: 'desc' },
              take: 12,
            })
            .catch(() => [])
        : Promise.resolve([]),
      this.db.userSpeakingSubmission?.findMany
        ? this.db.userSpeakingSubmission
            .findMany({
              where: { idUser: userId, aiGradingStatus: 'COMPLETED' },
              select: { aiDetailedFeedback: true },
              orderBy: { submittedAt: 'desc' },
              take: 12,
            })
            .catch(() => [])
        : Promise.resolve([]),
      this.db.vocabMastery?.count
        ? this.db.vocabMastery
            .count({
              where: {
                userVocab: { idUser: userId },
                OR: [{ nextReviewAt: null }, { nextReviewAt: { lte: endOfToday } }],
              },
            })
            .catch(() => 0)
        : Promise.resolve(0),
      this.db.vocabMastery?.count
        ? this.db.vocabMastery
            .count({
              where: {
                userVocab: { idUser: userId },
                easinessFactor: { lt: 2.0 },
              },
            })
            .catch(() => 0)
        : Promise.resolve(0),
      this.db.userGrammarExerciseSR?.count
        ? this.db.userGrammarExerciseSR
            .count({
              where: {
                idUser: userId,
                nextReviewAt: { lte: endOfToday },
              },
            })
            .catch(() => 0)
        : Promise.resolve(0),
      this.db.userDailyTaskCompletion?.findMany
        ? this.db.userDailyTaskCompletion
            .findMany({
              where: {
                idUser: userId,
                date: { gte: sevenDaysAgo, lte: today },
                completed: true,
              },
              select: { date: true, taskType: true },
            })
            .catch(() => [])
        : Promise.resolve([]),
      this.db.userDailyTaskCompletion?.findFirst
        ? this.db.userDailyTaskCompletion
            .findFirst({
              where: { idUser: userId, completed: true },
              select: { id: true },
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const writingDiag = this.extractCriterionDiagnostics(
      'WRITING',
      Array.isArray(writingSubs) ? writingSubs : [],
    );
    const speakingDiag = this.extractCriterionDiagnostics(
      'SPEAKING',
      Array.isArray(speakingSubs) ? speakingSubs : [],
    );

    const inputSplit = this.computeWeeklySkillSplit(
      ['READING', 'LISTENING'],
      skillBands,
      missingSkills,
    );
    const outputSplit = this.computeWeeklySkillSplit(
      ['WRITING', 'SPEAKING'],
      skillBands,
      missingSkills,
    );

    const completedLast7Days = Array.isArray(recentCompletions)
      ? recentCompletions.length
      : 0;
    const expectedTasksPerDay = dailyMinutes >= 100 ? 4 : 3;
    const expectedWeeklyTasks = expectedTasksPerDay * STUDY_DAYS_PER_WEEK;
    const hasStartedPlanner = completedLast7Days > 0 || Boolean(anyPriorCompletion);

    let recentAdherencePercent: number | null = null;
    let mode: 'recovery' | 'steady' | 'accelerated' = 'steady';
    let label = 'Khởi động nhịp học';
    let advice =
      'Hoàn thành nhiệm vụ đầu tiên hôm nay để hệ thống bắt đầu theo dõi nhịp học của bạn.';

    if (hasStartedPlanner) {
      recentAdherencePercent = Math.min(
        100,
        Math.round((completedLast7Days / Math.max(1, expectedWeeklyTasks)) * 100),
      );
      if (recentAdherencePercent < 40) {
        mode = 'recovery';
        label = 'Chế độ lấy lại đà';
        advice =
          '7 ngày qua bạn hoàn thành ít nhiệm vụ hơn dự kiến — hôm nay ưu tiên xong 1–2 việc nhẹ trước để lấy lại thói quen.';
      } else if (recentAdherencePercent >= 85) {
        mode = 'accelerated';
        label = 'Phong độ tăng tốc';
        advice =
          'Bạn bám sát lịch học rất tốt 7 ngày qua — hệ thống ưu tiên gợi ý các đề có độ khó cao hơn để bứt phá band.';
      } else {
        mode = 'steady';
        label = 'Nhịp học ổn định';
        advice =
          'Bạn đang giữ nhịp học đều đặn — tiếp tục hoàn thành lần lượt từng nhiệm vụ mỗi ngày.';
      }
    }

    const skillNameVi: Record<CoreSkill, string> = {
      READING: 'Đọc',
      LISTENING: 'Nghe',
      WRITING: 'Viết',
      SPEAKING: 'Nói',
    };

    const summaryParts: string[] = [];
    if (outputSplit.isFocused) {
      summaryParts.push(
        `Ưu tiên ${skillNameVi[outputSplit.primarySkill]} ${outputSplit.primaryDays} buổi/tuần`,
      );
    }
    if (inputSplit.isFocused) {
      summaryParts.push(
        `Ưu tiên ${skillNameVi[inputSplit.primarySkill]} ${inputSplit.primaryDays} buổi/tuần`,
      );
    }
    const weakestOverallCriterion = [
      writingDiag.weakest ? { skill: 'Viết', item: writingDiag.weakest } : null,
      speakingDiag.weakest ? { skill: 'Nói', item: speakingDiag.weakest } : null,
    ]
      .filter(Boolean)
      .sort((a, b) => a!.item.avgScore - b!.item.avgScore)[0];

    if (weakestOverallCriterion) {
      summaryParts.push(
        `Chú ý ${weakestOverallCriterion.item.label} ở bài ${weakestOverallCriterion.skill} (${weakestOverallCriterion.item.avgScore.toFixed(1)})`,
      );
    } else if (diagnostics.weakQuestionTypes.length > 0) {
      const topQt = diagnostics.weakQuestionTypes[0];
      const qtLabel = QUESTION_TYPE_LABELS[topQt.questionType] || topQt.questionType;
      summaryParts.push(`Chú ý dạng ${qtLabel} (${topQt.accuracy}%)`);
    }
    if (dueVocabCount > 0) {
      summaryParts.push(`${dueVocabCount} từ vựng đến hạn ôn`);
    }
    const focusSummary =
      summaryParts.length > 0
        ? summaryParts.slice(0, 2).join(' · ')
        : 'Lộ trình phân bổ cân bằng 4 kỹ năng, từ vựng và ngữ pháp mỗi ngày';

    let owlTip =
      'Hoàn thành nhiệm vụ đầu tiên trong ngày để tạo đà. 25 phút tập trung trọn vẹn hiệu quả hơn 2 giờ học rời rạc.';
    if (mode === 'recovery') {
      owlTip =
        'Đừng cố làm dồn hết 1 lúc sau những ngày bận — chỉ cần xong trước bài Từ vựng hoặc 1 bài Nghe/Đọc ngắn hôm nay là bạn đã lấy lại nhịp rồi!';
    } else if (strugglingVocabCount >= 5) {
      owlTip = `Bạn đang có ${strugglingVocabCount} từ hay quên trong kho từ vựng — hãy mở bài Ôn từ vựng trước để củng cố trí nhớ rồi mới làm đề mới.`;
    } else if (weakestOverallCriterion) {
      owlTip = `Ở kỹ năng ${weakestOverallCriterion.skill}, tiêu chí thấp nhất hiện tại là ${weakestOverallCriterion.item.label} (${weakestOverallCriterion.item.avgScore.toFixed(1)}). Khi làm bài hôm nay, nhớ ${weakestOverallCriterion.item.tip}.`;
    } else if (diagnostics.weakQuestionTypes.length > 0) {
      const topQt = diagnostics.weakQuestionTypes[0];
      const qtLabel = QUESTION_TYPE_LABELS[topQt.questionType] || topQt.questionType;
      owlTip = `Dạng ${qtLabel} đang có tỷ lệ đúng ${topQt.accuracy}% — khi làm đề ${skillNameVi[topQt.skill]}, hãy đọc kỹ yêu cầu câu hỏi trước khi tìm thông tin.`;
    } else if (dueVocabCount > 0) {
      owlTip = `Hôm nay có ${dueVocabCount} từ vựng đến hạn ôn theo lịch nhớ ngắt quãng — ôn đúng ngày giúp bạn nhớ lâu gấp đôi.`;
    }

    return {
      criterionWeaknesses: {
        WRITING: writingDiag,
        SPEAKING: speakingDiag,
      },
      sm2Queue: {
        dueVocabCount: Number(dueVocabCount) || 0,
        strugglingVocabCount: Number(strugglingVocabCount) || 0,
        dueGrammarCount: Number(dueGrammarCount) || 0,
      },
      pacing: {
        recentAdherencePercent,
        completedLast7Days,
        mode,
        label,
        advice,
      },
      weeklySplit: {
        input: inputSplit,
        output: outputSplit,
      },
      focusSummary,
      owlTip,
    };
  }

  private async generateDailyTasks(
    userId: string,
    stage: Stage,
    theme: string,
    totalMinutes: number,
    dayIndex: number = 0,
    context?: {
      fourStrandBalance?: FourStrandBalance;
      missingSkills?: string[];
      diagnostics?: {
        partPerformance: PartPerformanceBySkill;
        weakQuestionTypes: WeakQuestionTypeSummary[];
      };
      personalization?: StudyPlanPersonalization;
      isToday?: boolean;
    },
  ): Promise<DailyTask[]> {
    // Sunday (dayIndex === 6) is rest day
    if (dayIndex % 7 === 6) return [];

    const prof = await this.calculateUserProficiency(userId);
    const hasActualHistory =
      prof.avgBand !== null ||
      prof.vocabStats.totalWords > 0 ||
      prof.grammarStats.total > 0;

    const weakSkills = hasActualHistory
      ? await this.getWeakSkills(userId, 2)
      : { input: [], output: [] };
    const missingSkills = context?.missingSkills ?? [];
    const diagnostics =
      context?.diagnostics ?? (await this.getPartAndTypePerformance(userId));
    const personalization = context?.personalization;

    const balance =
      context?.fourStrandBalance ??
      (await this.calculateFourStrandBalance(totalMinutes, stage, {}));

    const [primaryInput, secondaryInput] = this.resolveSkillOrder(
      ['READING', 'LISTENING'],
      weakSkills.input,
      missingSkills,
    );
    const [primaryOutput, secondaryOutput] = this.resolveSkillOrder(
      ['WRITING', 'SPEAKING'],
      weakSkills.output,
      missingSkills,
    );

    const normalizedDay = dayIndex % 7;
    const isEvenStudyDay = dayIndex % 2 === 0; // Mon(0), Wed(2), Fri(4) vs Tue(1), Thu(3), Sat(5)
    // Band-Gap 4-2 allocation: Mon(0), Tue(1), Thu(3), Fri(4) -> lagging skill; Wed(2), Sat(5) -> stronger skill
    const focusedDays = new Set([0, 1, 3, 4]);

    const inputSplit = personalization?.weeklySplit?.input;
    const outputSplit = personalization?.weeklySplit?.output;

    const inputSkill: 'READING' | 'LISTENING' = inputSplit?.isFocused
      ? ((focusedDays.has(normalizedDay)
          ? inputSplit.primarySkill
          : inputSplit.secondarySkill) as 'READING' | 'LISTENING')
      : isEvenStudyDay
        ? primaryInput
        : secondaryInput;

    const outputSkill: 'WRITING' | 'SPEAKING' = outputSplit?.isFocused
      ? ((focusedDays.has(normalizedDay)
          ? outputSplit.primarySkill
          : outputSplit.secondarySkill) as 'WRITING' | 'SPEAKING')
      : isEvenStudyDay
        ? primaryOutput
        : secondaryOutput;

    // Fluency uses a skill NOT already scheduled as Input or Output today -> 0 taskType collision
    const otherInput: CoreSkill =
      inputSkill === 'READING' ? 'LISTENING' : 'READING';
    const otherOutput: CoreSkill =
      outputSkill === 'WRITING' ? 'SPEAKING' : 'WRITING';
    const fluencySkill: CoreSkill = isEvenStudyDay ? otherOutput : otherInput;

    const preferHighLevel = personalization?.pacing?.mode === 'accelerated';
    const contentContext = await this.getPlannerContentContext(userId);
    const inputWeakQt = this.pickWeakestQuestionTypeForSkill(
      inputSkill,
      diagnostics.weakQuestionTypes,
    );
    const inputRecommendedTest = this.pickRecommendedTest(
      contentContext.testsBySkill[inputSkill] ?? [],
      contentContext.historyByTestId,
      dayIndex,
      inputWeakQt?.questionType,
      preferHighLevel,
    );
    const outputRecommendedTest = this.pickRecommendedTest(
      contentContext.testsBySkill[outputSkill] ?? [],
      contentContext.historyByTestId,
      dayIndex,
      undefined,
      preferHighLevel,
    );

    const outputWeakCriterion =
      personalization?.criterionWeaknesses?.[outputSkill]?.weakest ?? null;

    const writingWeakKey =
      personalization?.criterionWeaknesses?.WRITING?.weakest?.key;
    const speakingWeakKey =
      personalization?.criterionWeaknesses?.SPEAKING?.weakest?.key;
    const weakLexicalSkill =
      writingWeakKey === 'lexicalResource'
        ? 'Viết'
        : speakingWeakKey === 'lexicalResource'
          ? 'Nói'
          : null;
    const weakGrammarSkill =
      writingWeakKey === 'grammaticalRangeAndAccuracy'
        ? 'Viết'
        : speakingWeakKey === 'grammaticalRangeAndAccuracy'
          ? 'Nói'
          : null;

    let inputTask: DailyTask | null = null;
    let outputTask: DailyTask | null = null;
    let vocabTask: DailyTask | null = null;
    let grammarTask: DailyTask | null = null;
    let fluencyTask: DailyTask | null = null;
    const usedTypes = new Set<DailyTask['type']>();

    // 1. Meaning-focused Input
    if (balance.input > 0) {
      inputTask = this.createInputTask(
        inputSkill,
        theme,
        balance.input,
        prof.avgBand,
        dayIndex,
        missingSkills.includes(inputSkill),
        this.pickWeakestPartForSkill(inputSkill, diagnostics.partPerformance),
        inputWeakQt,
        inputRecommendedTest,
      );
      usedTypes.add(inputTask.type);
    }

    // 2. Meaning-focused Output
    if (balance.output > 0) {
      outputTask = this.createOutputTask(
        outputSkill,
        theme,
        balance.output,
        prof.avgBand,
        dayIndex,
        missingSkills.includes(outputSkill),
        this.pickWeakestPartForSkill(outputSkill, diagnostics.partPerformance),
        outputRecommendedTest,
        outputWeakCriterion,
      );
      usedTypes.add(outputTask.type);
    }

    // 3. Language-focused (Vocab & Grammar — live SM-2 queue + cross-skill criterion links)
    if (balance.language > 0) {
      const primaryLangIsVocab = isEvenStudyDay;
      const sm2 = personalization?.sm2Queue;
      const needsGrammar = balance.language >= 30 || !primaryLangIsVocab;
      const assignedGrammar = needsGrammar
        ? await this.resolveGrammarForDay(
            userId,
            dayIndex,
            Boolean(context?.isToday),
          )
        : null;

      if (balance.language >= 30) {
        const vocabMins = Math.round(balance.language * 0.5);
        const grammarMins = balance.language - vocabMins;
        vocabTask = this.createVocabTask(
          vocabMins,
          dayIndex,
          sm2,
          weakLexicalSkill,
        );
        usedTypes.add('VOCABULARY');
        grammarTask = assignedGrammar
          ? this.createGrammarTask(
              assignedGrammar,
              grammarMins,
              dayIndex,
              sm2?.dueGrammarCount ?? 0,
              weakGrammarSkill,
            )
          : await this.createBasicGrammarTask(
              grammarMins,
              dayIndex,
              sm2?.dueGrammarCount ?? 0,
              weakGrammarSkill,
            );
        usedTypes.add('GRAMMAR');
      } else if (primaryLangIsVocab) {
        vocabTask = this.createVocabTask(
          balance.language,
          dayIndex,
          sm2,
          weakLexicalSkill,
        );
        usedTypes.add('VOCABULARY');
      } else {
        grammarTask = assignedGrammar
          ? this.createGrammarTask(
              assignedGrammar,
              balance.language,
              dayIndex,
              sm2?.dueGrammarCount ?? 0,
              weakGrammarSkill,
            )
          : await this.createBasicGrammarTask(
              balance.language,
              dayIndex,
              sm2?.dueGrammarCount ?? 0,
              weakGrammarSkill,
            );
        usedTypes.add('GRAMMAR');
      }
    }

    // 4. Fluency / Review / Contextual Cloze (guaranteed distinct taskType)
    if (balance.fluency > 0 && !usedTypes.has(fluencySkill)) {
      const fluencyRecommendedTest = this.pickRecommendedTest(
        contentContext.testsBySkill[fluencySkill] ?? [],
        contentContext.historyByTestId,
        dayIndex,
        undefined,
        preferHighLevel,
      );
      fluencyTask = await this.createFluencyTask(
        userId,
        stage,
        balance.fluency,
        fluencySkill,
        dayIndex,
        totalMinutes,
        contentContext,
        fluencyRecommendedTest,
        Boolean(context?.isToday),
      );
      usedTypes.add(fluencySkill);
    }

    // Cognitive Load Interleaving: Input (Heavy) -> Vocab (Light) -> Output (Heavy) -> Grammar (Light) -> Fluency/Review (Light)
    const tasks = [
      inputTask,
      vocabTask,
      outputTask,
      grammarTask,
      fluencyTask,
    ].filter((t): t is DailyTask => t !== null);

    // Defensive fallback: never return an empty task list on a study day
    if (tasks.length === 0) {
      tasks.push(this.createFallbackTask(stage, Math.max(15, totalMinutes), dayIndex));
    }

    return tasks;
  }

  private async getPlannerContentContext(
    userId: string,
  ): Promise<PlannerContentContext> {
    const cached = this.contentRequestCache.get(userId);
    if (cached) return cached;

    const empty: PlannerContentContext = {
      testsBySkill: { READING: [], LISTENING: [], WRITING: [], SPEAKING: [] },
      historyByTestId: new Map(),
      reviewTargets: [],
      clozeTopics: [],
    };

    try {
      const [testsRaw, resultsRaw, topicsRaw] = await Promise.all([
        this.db.test?.findMany
          ? this.db.test.findMany({
              where: { approvalStatus: 'APPROVED' },
              select: {
                idTest: true,
                title: true,
                testType: true,
                level: true,
                parts: {
                  select: {
                    questionGroups: {
                      select: {
                        questionType: true,
                        _count: { select: { questions: true } },
                      },
                    },
                  },
                },
                writingTasks: { select: { taskType: true } },
                speakingTasks: { select: { part: true } },
              },
              orderBy: { createdAt: 'desc' },
              take: 100,
            })
          : Promise.resolve([]),
        this.db.userTestResult?.findMany
          ? this.db.userTestResult.findMany({
              where: { idUser: userId, status: 'FINISHED' },
              select: {
                idTestResult: true,
                idTest: true,
                bandScore: true,
                finishedAt: true,
                test: { select: { title: true, testType: true } },
              },
              orderBy: { finishedAt: 'desc' },
              take: 40,
            })
          : Promise.resolve([]),
        this.db.topic?.findMany
          ? this.db.topic.findMany({
              where: { isDefault: true, clozePassages: { some: {} } },
              select: { idTopic: true, nameTopic: true },
              orderBy: { createdAt: 'asc' },
              take: 7,
            })
          : Promise.resolve([]),
      ]);

      for (const t of Array.isArray(testsRaw) ? testsRaw : []) {
        const skill = t?.testType as CoreSkill;
        if (!empty.testsBySkill[skill]) continue;

        let questionCount = 0;
        const qtSet = new Set<string>();
        if (skill === 'WRITING') {
          questionCount = Array.isArray(t.writingTasks) ? t.writingTasks.length : 0;
          for (const wt of t.writingTasks ?? []) qtSet.add(wt.taskType);
        } else if (skill === 'SPEAKING') {
          questionCount = Array.isArray(t.speakingTasks) ? t.speakingTasks.length : 0;
          for (const st of t.speakingTasks ?? []) qtSet.add(st.part);
        } else {
          for (const p of t.parts ?? []) {
            for (const g of p.questionGroups ?? []) {
              const cnt = g._count?.questions ?? 0;
              if (cnt > 0) {
                questionCount += cnt;
                qtSet.add(g.questionType);
              }
            }
          }
        }
        if (questionCount <= 0) continue;

        const title = String(t.title ?? '').trim();
        const isClean =
          title.length > 0 &&
          !JUNK_TEST_TITLE_RE.test(title) &&
          (skill === 'WRITING' || skill === 'SPEAKING' || questionCount >= 30);

        empty.testsBySkill[skill].push({
          idTest: t.idTest,
          title,
          testType: skill,
          level: String(t.level ?? 'Mid'),
          questionTypes: Array.from(qtSet),
          questionCount,
          isClean,
        });
      }

      const seenReviewTest = new Set<string>();
      for (const r of Array.isArray(resultsRaw) ? resultsRaw : []) {
        if (!r?.idTest) continue;
        const band = typeof r.bandScore === 'number' ? r.bandScore : 0;
        const finishedMs = r.finishedAt ? new Date(r.finishedAt).getTime() : 0;
        const prev = empty.historyByTestId.get(r.idTest);
        if (!prev) {
          empty.historyByTestId.set(r.idTest, {
            attempts: 1,
            bestBand: band,
            lastFinishedAt: finishedMs,
          });
        } else {
          prev.attempts += 1;
          prev.bestBand = Math.max(prev.bestBand, band);
          prev.lastFinishedAt = Math.max(prev.lastFinishedAt, finishedMs);
        }

        const skill = r.test?.testType as CoreSkill;
        const title = String(r.test?.title ?? '').trim();
        if (
          r.idTestResult &&
          title &&
          !JUNK_TEST_TITLE_RE.test(title) &&
          empty.testsBySkill[skill] &&
          (band > 0 || skill === 'READING' || skill === 'LISTENING') &&
          !seenReviewTest.has(r.idTest)
        ) {
          seenReviewTest.add(r.idTest);
          empty.reviewTargets.push({
            idTestResult: r.idTestResult,
            idTest: r.idTest,
            testTitle: title,
            testType: skill,
            bandScore: band,
            finishedAt: r.finishedAt ?? null,
          });
        }
      }

      // Prioritize lowest-scoring recent attempts for error review
      empty.reviewTargets.sort((a, b) => a.bandScore - b.bandScore);

      for (const tp of Array.isArray(topicsRaw) ? topicsRaw : []) {
        if (tp?.idTopic && tp?.nameTopic) {
          empty.clozeTopics.push({
            idTopic: tp.idTopic,
            nameTopic: tp.nameTopic,
          });
        }
      }
    } catch (err) {
      this.logger.warn(
        `getPlannerContentContext fallback for user=${userId}: ${(err as Error)?.message ?? err}`,
      );
    }

    this.contentRequestCache.set(userId, empty);
    return empty;
  }

  private pickRecommendedTest(
    candidates: RecommendedTestCandidate[],
    historyByTestId: Map<
      string,
      { attempts: number; bestBand: number; lastFinishedAt: number }
    >,
    dayIndex: number,
    preferredQuestionType?: string,
    preferHighLevel: boolean = false,
  ): RecommendedTestCandidate | null {
    if (!candidates || candidates.length === 0) return null;

    const clean = candidates.filter((c) => c.isClean);
    let pool = clean.length > 0 ? clean : candidates;

    if (preferredQuestionType) {
      const qtMatched = pool.filter((c) =>
        c.questionTypes.includes(preferredQuestionType),
      );
      if (qtMatched.length > 0) pool = qtMatched;
    }

    const levelRank = (lvl: string) =>
      lvl === 'Great' ? 3 : lvl === 'High' ? 2 : lvl === 'Mid' ? 1 : 0;

    const sorted = [...pool].sort((a, b) => {
      const ha = historyByTestId.get(a.idTest);
      const hb = historyByTestId.get(b.idTest);
      // 1. Unattempted tests always come first
      if (!ha && hb) return -1;
      if (ha && !hb) return 1;
      if (!ha && !hb) {
        if (preferHighLevel && levelRank(b.level) !== levelRank(a.level)) {
          return levelRank(b.level) - levelRank(a.level);
        }
        return a.title.localeCompare(b.title);
      }
      // 2. Among attempted tests: lowest bestBand first, then oldest finishedAt
      if (ha!.bestBand !== hb!.bestBand) return ha!.bestBand - hb!.bestBand;
      return ha!.lastFinishedAt - hb!.lastFinishedAt;
    });

    // Rotate across multiple eligible tests by study-day bucket so Mon/Wed/Fri vary naturally
    const rotationIdx = Math.floor(dayIndex / 2) % sorted.length;
    return sorted[rotationIdx];
  }

  private createInputTask(
    skill: 'READING' | 'LISTENING',
    theme: string,
    minutes: number,
    avgBand: number | null,
    dayIndex: number,
    isMissing: boolean,
    weakPart: PartPerformanceItem | null,
    weakQt: WeakQuestionTypeSummary | null,
    recommendedTest: RecommendedTestCandidate | null = null,
  ): DailyTask {
    const skillLabel = skill === 'READING' ? 'Đọc' : 'Nghe';
    const difficulty =
      avgBand === null || avgBand < 5.5
        ? 'easy'
        : avgBand < 6.5
          ? 'medium'
          : 'hard';

    const qtLabel = weakQt
      ? QUESTION_TYPE_LABELS[weakQt.questionType] || weakQt.questionType
      : null;
    const recPrefix = recommendedTest
      ? `Đề gợi ý: "${recommendedTest.title}" — `
      : '';

    let name = `Làm đề ${skillLabel} · ${theme}`;
    let description = `${recPrefix}làm trọn 1 đề ${skillLabel.toLowerCase()} để quen nhịp độ và thời gian thi thật`;
    let reason = `Luyện kỹ năng ${skillLabel.toLowerCase()} theo lịch học hôm nay`;

    if (isMissing) {
      name = `Kiểm tra trình độ ${skillLabel}`;
      description = `${recPrefix}làm 1 đề ${skillLabel.toLowerCase()} để hệ thống đo trình độ và tìm dạng câu hỏi còn yếu`;
      reason = `Bạn chưa có điểm ${skillLabel.toLowerCase()} — làm 1 bài để hoàn thiện lộ trình`;
    } else if (qtLabel && weakQt) {
      name = `Làm đề ${skillLabel} · Chú ý ${qtLabel}`;
      description = `${recPrefix}làm trọn 1 đề ${skillLabel.toLowerCase()} để quen áp lực thi — chú ý làm kỹ dạng ${qtLabel} (đang đúng ${weakQt.accuracy}% / ${weakQt.totalAttempts} câu)`;
      reason = `Bạn đang sai nhiều ở dạng ${qtLabel}`;
    }

    const routeParams: Record<string, any> = {
      skill: skill.toLowerCase(),
    };
    if (weakQt) routeParams.questionType = weakQt.questionType;
    if (recommendedTest) routeParams.recommendedTestId = recommendedTest.idTest;

    return {
      id: `${skill.toLowerCase()}-input-d${dayIndex}`,
      type: skill,
      name,
      description,
      reason,
      completed: false,
      route: '/test',
      routeParams,
      estimatedMinutes: minutes,
      difficulty,
      strand: 'input',
    };
  }

  private createOutputTask(
    skill: 'WRITING' | 'SPEAKING',
    theme: string,
    minutes: number,
    avgBand: number | null,
    dayIndex: number,
    isMissing: boolean,
    weakPart: PartPerformanceItem | null,
    recommendedTest: RecommendedTestCandidate | null = null,
    weakCriterion: CriterionScoreItem | null = null,
  ): DailyTask {
    const skillLabel = skill === 'WRITING' ? 'Viết' : 'Nói';
    const difficulty =
      avgBand === null || avgBand < 5.5
        ? 'easy'
        : avgBand < 6.5
          ? 'medium'
          : 'hard';

    const recPrefix = recommendedTest
      ? `Đề gợi ý: "${recommendedTest.title}" — `
      : '';
    const criterionSuffix = weakCriterion
      ? ` · Chú ý ${weakCriterion.label} (${weakCriterion.avgScore.toFixed(1)}): ${weakCriterion.tip}`
      : '';

    let name = `Luyện ${skillLabel} · ${theme}`;
    let description = `${recPrefix}làm trọn 1 đề ${skillLabel.toLowerCase()} để rèn cách trình bày và chấm điểm${criterionSuffix}`;
    let reason = weakCriterion
      ? `Tiêu chí ${weakCriterion.label} đang thấp nhất (${weakCriterion.avgScore.toFixed(1)}) ở kỹ năng ${skillLabel.toLowerCase()}`
      : `Luyện kỹ năng ${skillLabel.toLowerCase()} theo lịch học hôm nay`;

    if (isMissing) {
      name = `Kiểm tra trình độ ${skillLabel}`;
      description = `${recPrefix}làm 1 đề ${skillLabel.toLowerCase()} để hệ thống chấm điểm 4 tiêu chí và đánh giá điểm mạnh/yếu`;
      reason = `Bạn chưa có điểm ${skillLabel.toLowerCase()} — làm 1 bài để hoàn thiện lộ trình`;
    } else if (weakPart) {
      name = `Làm đề ${skillLabel} · Chú ý ${weakPart.label}`;
      description = `${recPrefix}làm trọn 1 đề ${skillLabel.toLowerCase()} để quen giờ thi — chú ý ${weakPart.label} (TB ${weakPart.avgBand?.toFixed(1)})${criterionSuffix}`;
      reason = weakCriterion
        ? `${weakPart.label} & tiêu chí ${weakCriterion.label} (${weakCriterion.avgScore.toFixed(1)}) đang cần kéo điểm nhất`
        : `${weakPart.label} đang có điểm thấp nhất ở kỹ năng ${skillLabel.toLowerCase()}`;
    } else if (weakCriterion) {
      name = `Làm đề ${skillLabel} · Chú ý ${weakCriterion.label}`;
    }

    const routeParams: Record<string, any> = {
      skill: skill.toLowerCase(),
    };
    if (weakPart) {
      routeParams.questionType = weakPart.key;
      routeParams.focusPart = weakPart.partNumber;
    }
    if (recommendedTest) routeParams.recommendedTestId = recommendedTest.idTest;

    return {
      id: `${skill.toLowerCase()}-output-d${dayIndex}`,
      type: skill,
      name,
      description,
      reason,
      completed: false,
      route: '/test',
      routeParams,
      estimatedMinutes: minutes,
      difficulty,
      strand: 'output',
    };
  }

  private createVocabTask(
    minutes: number,
    dayIndex: number,
    sm2Queue?: StudyPlanPersonalization['sm2Queue'],
    weakLexicalSkill: string | null = null,
  ): DailyTask {
    const dueCount = sm2Queue?.dueVocabCount ?? 0;
    const strugglingCount = sm2Queue?.strugglingVocabCount ?? 0;

    if (sm2Queue && dueCount > 0) {
      const strugglingNote =
        strugglingCount > 0
          ? ` (gồm ${strugglingCount} từ hay quên cần củng cố)`
          : '';
      return {
        id: `vocabulary-lang-d${dayIndex}`,
        type: 'VOCABULARY',
        name: `Ôn ${dueCount} từ vựng đến hạn`,
        description: `Ôn lại ${dueCount} từ đến hạn hôm nay${strugglingNote} để giữ trí nhớ dài hạn`,
        reason: weakLexicalSkill
          ? `Có ${dueCount} từ đến hạn ôn · hỗ trợ tăng điểm Vốn từ vựng ở bài ${weakLexicalSkill}`
          : `Có ${dueCount} từ đến hạn ôn theo lịch nhớ ngắt quãng hôm nay`,
        completed: false,
        route: '/vocab-daily',
        routeParams: { mode: 'review' },
        estimatedMinutes: minutes,
        difficulty: strugglingCount >= 5 ? 'hard' : 'medium',
        strand: 'language',
      };
    }

    if (sm2Queue && dueCount === 0) {
      return {
        id: `vocabulary-lang-d${dayIndex}`,
        type: 'VOCABULARY',
        name: 'Học 10 từ vựng mới theo chủ đề',
        description:
          'Bạn đã ôn hết từ đến hạn — mở chủ đề mới để học thêm từ vựng và luyện đọc điền từ',
        reason: weakLexicalSkill
          ? `Bổ sung vốn từ mới để kéo điểm Vốn từ vựng ở kỹ năng ${weakLexicalSkill}`
          : 'Không còn từ tồn đọng — tranh thủ mở rộng thêm vốn từ mới',
        completed: false,
        route: '/vocab-daily',
        routeParams: { mode: 'learn' },
        estimatedMinutes: minutes,
        difficulty: 'medium',
        strand: 'language',
      };
    }

    return {
      id: `vocabulary-lang-d${dayIndex}`,
      type: 'VOCABULARY',
      name: 'Ôn từ vựng hằng ngày',
      description: 'Ôn lại các từ đến hạn để nhớ lâu hơn',
      reason: weakLexicalSkill
        ? `Hỗ trợ cải thiện tiêu chí Vốn từ vựng ở bài ${weakLexicalSkill}`
        : 'Giữ thói quen ôn từ vựng đều đặn mỗi ngày',
      completed: false,
      route: '/vocab-daily',
      routeParams: { mode: 'review' },
      estimatedMinutes: minutes,
      difficulty: 'medium',
      strand: 'language',
    };
  }

  private createGrammarTask(
    grammar: any,
    minutes: number,
    dayIndex: number,
    dueGrammarCount: number = 0,
    weakGrammarSkill: string | null = null,
  ): DailyTask {
    const idGrammar = grammar?.idGrammar;
    const dueNote =
      dueGrammarCount > 0
        ? ` · Có ${dueGrammarCount} câu bài tập đến hạn ôn lại`
        : '';
    return {
      id: `grammar-lang-d${dayIndex}`,
      type: 'GRAMMAR',
      name: `Học & luyện ngữ pháp · ${grammar.title || 'Cần chú ý'}`,
      description: `${
        grammar.explanation
          ? `${grammar.explanation.substring(0, 70)}...`
          : 'Đọc lại lý thuyết, ví dụ và làm bài tập sửa lỗi ngữ pháp hay gặp'
      }${dueNote}`,
      reason: weakGrammarSkill
        ? `Chủ điểm ngữ pháp hay sai · hỗ trợ kéo điểm Ngữ pháp bài ${weakGrammarSkill}`
        : dueGrammarCount > 0
          ? `Có ${dueGrammarCount} câu ngữ pháp đến hạn ôn lại hôm nay`
          : 'Chủ điểm ngữ pháp bạn đang hay sai từ bài làm trước',
      completed: false,
      route: idGrammar ? `/grammar/${idGrammar}` : '/grammar-practice',
      routeParams: idGrammar ? { idGrammar } : {},
      estimatedMinutes: minutes,
      difficulty: 'medium',
      strand: 'language',
    };
  }

  private async resolveReviewTargetForDay(
    userId: string,
    reviewTargets: ReviewTestCandidate[],
    dayIndex: number,
    isToday: boolean,
  ): Promise<ReviewTestCandidate | null> {
    if (!reviewTargets || reviewTargets.length === 0) return null;

    const defaultPick =
      reviewTargets[Math.floor(dayIndex / 2) % reviewTargets.length];
    if (!isToday) return defaultPick;

    const studyDayKey = getStudyDay().toISOString().split('T')[0];
    const pinKey = `fluency-review-pinned:${userId}:${studyDayKey}`;

    if (typeof this.cache?.get === 'function') {
      const pinnedId = await this.cache.get<string>(pinKey).catch(() => null);
      if (pinnedId) {
        const match = reviewTargets.find((r) => r.idTestResult === pinnedId);
        if (match) return match;
      }
    }

    if (defaultPick?.idTestResult && typeof this.cache?.set === 'function') {
      await this.cache
        .set(pinKey, defaultPick.idTestResult, 24 * 60 * 60 * 1000)
        .catch(() => undefined);
    }
    return defaultPick;
  }

  private async createFluencyTask(
    userId: string,
    stage: Stage,
    minutes: number,
    skill: CoreSkill,
    dayIndex: number,
    totalMinutes: number = 90,
    contentContext?: PlannerContentContext,
    recommendedTest: RecommendedTestCandidate | null = null,
    isToday: boolean = false,
  ): Promise<DailyTask> {
    const skillNameMap: Record<CoreSkill, string> = {
      READING: 'Đọc',
      LISTENING: 'Nghe',
      WRITING: 'Viết',
      SPEAKING: 'Nói',
    };

    const forceFullMock = stage === Stage.EXAM_PREP && totalMinutes >= 150;
    const reviewTargets = contentContext?.reviewTargets ?? [];
    const clozeTopics = contentContext?.clozeTopics ?? [];

    if (!forceFullMock) {
      // Alternate between reviewing past test mistakes and practicing Cloze topics when both exist
      const preferClozeToday =
        dayIndex % 2 === 1 && clozeTopics.length > 0;

      if (!preferClozeToday && reviewTargets.length > 0) {
        const target = await this.resolveReviewTargetForDay(
          userId,
          reviewTargets,
          dayIndex,
          isToday,
        );
        if (target) {
          const targetSkillLabel = skillNameMap[target.testType] || target.testType;
          return {
            id: `${skill.toLowerCase()}-fluency-d${dayIndex}`,
            type: skill,
            name: `Xem lại lỗi sai · Đề ${targetSkillLabel}`,
            description: `Mở lại bài "${target.testTitle}" (Band ${target.bandScore.toFixed(1)}) để xem đáp án đúng, phân tích câu sai và rút kinh nghiệm`,
            reason: 'Chữa kỹ lỗi sai từ bài đã làm giúp tăng điểm nhanh hơn chỉ làm đề mới',
            completed: false,
            route: `/test/review/${target.idTestResult}`,
            routeParams: { idTestResult: target.idTestResult },
            estimatedMinutes: minutes,
            difficulty: 'easy',
            strand: 'fluency',
          };
        }
      }

      if (clozeTopics.length > 0) {
        const topic = clozeTopics[dayIndex % clozeTopics.length];
        return {
          id: `${skill.toLowerCase()}-fluency-d${dayIndex}`,
          type: skill,
          name: `Đọc điền từ & Flashcard · ${topic.nameTopic}`,
          description: `Ôn Flashcard, trắc nghiệm và bài đọc điền từ theo chủ đề "${topic.nameTopic}"`,
          reason: 'Luyện từ vựng trong ngữ cảnh bài đọc giúp tăng phản xạ tự nhiên',
          completed: false,
          route: `/vocab-daily/topic/${topic.idTopic}`,
          routeParams: { idTopic: topic.idTopic },
          estimatedMinutes: minutes,
          difficulty: 'easy',
          strand: 'fluency',
        };
      }

      if (reviewTargets.length > 0) {
        const target = await this.resolveReviewTargetForDay(
          userId,
          reviewTargets,
          dayIndex,
          isToday,
        );
        if (target) {
          const targetSkillLabel = skillNameMap[target.testType] || target.testType;
          return {
            id: `${skill.toLowerCase()}-fluency-d${dayIndex}`,
            type: skill,
            name: `Xem lại lỗi sai · Đề ${targetSkillLabel}`,
            description: `Mở lại bài "${target.testTitle}" (Band ${target.bandScore.toFixed(1)}) để xem đáp án đúng, phân tích câu sai và rút kinh nghiệm`,
            reason: 'Chữa kỹ lỗi sai từ bài đã làm giúp tăng điểm nhanh hơn chỉ làm đề mới',
            completed: false,
            route: `/test/review/${target.idTestResult}`,
            routeParams: { idTestResult: target.idTestResult },
            estimatedMinutes: minutes,
            difficulty: 'easy',
            strand: 'fluency',
          };
        }
      }
    }

    const labelBySkill: Record<CoreSkill, Record<Stage, string>> = {
      SPEAKING: {
        [Stage.FOUNDATION]: 'Làm thêm đề Nói (làm quen câu hỏi)',
        [Stage.SKILL_BUILDING]: 'Làm thêm đề Nói (rèn phản xạ trả lời)',
        [Stage.INTEGRATION]: 'Làm thêm đề Nói (giữ nhịp nói đều)',
        [Stage.EXAM_PREP]: 'Làm trọn đề Nói như thi thật',
      },
      WRITING: {
        [Stage.FOUNDATION]: 'Làm thêm đề Viết (làm quen cấu trúc bài)',
        [Stage.SKILL_BUILDING]: 'Làm thêm đề Viết (rèn tốc độ viết)',
        [Stage.INTEGRATION]: 'Làm thêm đề Viết (canh đúng thời gian)',
        [Stage.EXAM_PREP]: 'Làm trọn đề Viết như thi thật',
      },
      READING: {
        [Stage.FOUNDATION]: 'Làm thêm đề Đọc (làm quen dạng bài)',
        [Stage.SKILL_BUILDING]: 'Làm thêm đề Đọc (rèn tốc độ làm bài)',
        [Stage.INTEGRATION]: 'Làm thêm đề Đọc (canh giờ hoàn thành)',
        [Stage.EXAM_PREP]: 'Làm trọn đề Đọc như thi thật',
      },
      LISTENING: {
        [Stage.FOUNDATION]: 'Làm thêm đề Nghe (làm quen bài nghe)',
        [Stage.SKILL_BUILDING]: 'Làm thêm đề Nghe (nghe trọn 1 lượt)',
        [Stage.INTEGRATION]: 'Làm thêm đề Nghe (rèn sự tập trung)',
        [Stage.EXAM_PREP]: 'Làm trọn đề Nghe như thi thật',
      },
    };

    const skillLabel = skillNameMap[skill];
    const recPrefix = recommendedTest
      ? `Đề gợi ý: "${recommendedTest.title}" — `
      : '';
    const routeParams: Record<string, any> = { skill: skill.toLowerCase() };
    if (recommendedTest) routeParams.recommendedTestId = recommendedTest.idTest;

    return {
      id: `${skill.toLowerCase()}-fluency-d${dayIndex}`,
      type: skill,
      name: labelBySkill[skill][stage],
      description: `${recPrefix}chọn và làm thêm 1 đề ${skillLabel.toLowerCase()} trong kho đề để quen nhịp làm bài và tăng độ tự tin`,
      reason: `Luyện thêm kỹ năng ${skillLabel.toLowerCase()} giúp tăng tốc độ xử lý và giữ nhịp ôn đều`,
      completed: false,
      route: '/test',
      routeParams,
      estimatedMinutes: minutes,
      difficulty: 'easy',
      strand: 'fluency',
    };
  }

  private async createBasicGrammarTask(
    minutes: number,
    dayIndex: number,
    dueGrammarCount: number = 0,
    weakGrammarSkill: string | null = null,
  ): Promise<DailyTask> {
    const grammar = await this.getBasicGrammar();
    const idGrammar = grammar?.idGrammar;
    const dueNote =
      dueGrammarCount > 0
        ? ` · Có ${dueGrammarCount} câu bài tập đến hạn ôn lại`
        : '';
    return {
      id: `grammar-lang-d${dayIndex}`,
      type: 'GRAMMAR',
      name: grammar ? `Học & luyện ngữ pháp · ${grammar.title}` : 'Ôn ngữ pháp cơ bản',
      description: `${
        grammar?.explanation?.substring(0, 70) ||
        'Đọc lại lý thuyết và làm bài tập các điểm ngữ pháp thường dùng trong IELTS'
      }${dueNote}`,
      reason: weakGrammarSkill
        ? `Củng cố nền tảng để kéo điểm Ngữ pháp ở bài ${weakGrammarSkill}`
        : dueGrammarCount > 0
          ? `Có ${dueGrammarCount} câu bài tập ngữ pháp đến hạn ôn lại hôm nay`
          : 'Củng cố nền tảng ngữ pháp để viết và nói chắc hơn',
      completed: false,
      route: idGrammar ? `/grammar/${idGrammar}` : '/grammar-practice',
      routeParams: idGrammar ? { idGrammar } : {},
      estimatedMinutes: minutes,
      difficulty: 'easy',
      strand: 'language',
    };
  }

  private async resolveGrammarForDay(
    userId: string,
    dayIndex: number,
    isToday: boolean,
  ): Promise<any | null> {
    if (isToday) {
      const studyDay = getStudyDay();
      const studyDayKey = studyDay.toISOString().split('T')[0];
      const studyDayUtcStart = new Date(studyDay.getTime() - 7 * 60 * 60 * 1000);
      const pinKey = `grammar-daily-pinned:${userId}:${studyDayKey}`;

      // 1. Keep today's pinned grammar lesson stable across reloads & completions
      if (typeof this.cache?.get === 'function') {
        const pinnedId = await this.cache.get<string>(pinKey).catch(() => null);
        if (pinnedId && typeof this.db.grammar?.findUnique === 'function') {
          const pinnedGrammar = await this.db.grammar.findUnique({
            where: { idGrammar: pinnedId },
          });
          if (pinnedGrammar) return pinnedGrammar;
        }
      }

      // 2. If user already practiced/completed a grammar lesson today, keep showing that exact lesson
      if (typeof this.db.userGrammarExerciseResult?.findFirst === 'function') {
        const todayAttempt = await this.db.userGrammarExerciseResult.findFirst({
          where: {
            idUser: userId,
            attemptedAt: { gte: studyDayUtcStart },
          },
          orderBy: { attemptedAt: 'desc' },
          select: {
            exercise: {
              select: { grammar: true },
            },
          },
        });
        const practicedGrammar = todayAttempt?.exercise?.grammar ?? null;
        if (practicedGrammar?.idGrammar) {
          if (typeof this.cache?.set === 'function') {
            await this.cache
              .set(pinKey, practicedGrammar.idGrammar, 24 * 60 * 60 * 1000)
              .catch(() => undefined);
          }
          return practicedGrammar;
        }
      }

      // 3. Otherwise select top weak grammar (with exercises) or basic grammar and pin for today
      const weak = await this.getGrammarWeakAreas(userId, 1);
      const chosen = weak[0] ?? (await this.getBasicGrammar(0));
      if (chosen?.idGrammar && typeof this.cache?.set === 'function') {
        await this.cache
          .set(pinKey, chosen.idGrammar, 24 * 60 * 60 * 1000)
          .catch(() => undefined);
      }
      return chosen;
    }

    // Non-today days in weekly preview rotate across weak/basic topics
    const weakList = await this.getGrammarWeakAreas(userId, 6);
    if (weakList.length > 0) {
      return weakList[dayIndex % weakList.length];
    }
    return this.getBasicGrammar(dayIndex);
  }

  private async getGrammarWeakAreas(
    userId: string,
    limit: number,
  ): Promise<any[]> {
    if (!this.db.userGrammarProficiency?.findMany) return [];
    const proficiencies = await this.db.userGrammarProficiency.findMany({
      where: {
        idUser: userId,
        proficiency: { in: ['WEAK', 'UNKNOWN'] },
        grammar: { exercises: { some: {} } },
      },
      take: limit,
      include: { grammar: true },
      orderBy: { updatedAt: 'asc' },
    });

    return proficiencies.map((p) => p.grammar).filter(Boolean);
  }

  private async getBasicGrammar(dayIndex: number = 0): Promise<any | null> {
    if (typeof this.db.grammar?.findMany === 'function') {
      const basics = await this.db.grammar.findMany({
        where: { level: 'Low', exercises: { some: {} } },
        orderBy: { order: 'asc' },
        take: 8,
      });
      if (basics.length > 0) {
        return basics[dayIndex % basics.length];
      }
    }
    if (!this.db.grammar?.findFirst) return null;
    return this.db.grammar.findFirst({
      where: { level: 'Low', exercises: { some: {} } },
      orderBy: { order: 'asc' },
    });
  }

  private createFallbackTask(
    stage: Stage,
    minutes: number,
    dayIndex: number,
  ): DailyTask {
    const fallbackTaskNames: Record<Stage, string> = {
      [Stage.FOUNDATION]: 'Ôn từ vựng cơ bản hằng ngày',
      [Stage.SKILL_BUILDING]: 'Ôn từ vựng mở rộng hằng ngày',
      [Stage.INTEGRATION]: 'Ôn từ vựng học thuật hằng ngày',
      [Stage.EXAM_PREP]: 'Ôn từ vựng tổng hợp trước kỳ thi',
    };

    return {
      id: `vocabulary-fallback-d${dayIndex}`,
      type: 'VOCABULARY',
      name: fallbackTaskNames[stage],
      description: 'Ôn lại bộ từ vựng hằng ngày để duy trì nhịp học đều đặn',
      reason: 'Bài học khởi động giúp duy trì thói quen ôn tập mỗi ngày',
      completed: false,
      route: '/vocab-daily',
      routeParams: { mode: 'learn' },
      estimatedMinutes: minutes,
      difficulty: 'easy',
      strand: 'language',
    };
  }

  private async generateWeeklyPlan(
    userId: string,
    dailyMinutes: number,
    stage: Stage,
    weekOffset: number = 0,
    context?: {
      fourStrandBalance?: FourStrandBalance;
      missingSkills?: string[];
      diagnostics?: {
        partPerformance: PartPerformanceBySkill;
        weakQuestionTypes: WeakQuestionTypeSummary[];
      };
      personalization?: StudyPlanPersonalization;
      isToday?: boolean;
    },
  ): Promise<DayPlan[]> {
    const cacheKey = `weekly:${userId}:${weekOffset}`;
    const cached = await this.cache.get<DayPlan[]>(cacheKey);
    if (cached) return cached;

    const dayNames = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    const today = getStudyDay();
    const weekStart = new Date(today);
    weekStart.setUTCDate(
      today.getUTCDate() - ((today.getUTCDay() + 6) % 7) + weekOffset * 7,
    );
    const weekEnd = new Date(weekStart);
    weekEnd.setUTCDate(weekStart.getUTCDate() + 7);

    const allCompletions = await this.db.userDailyTaskCompletion.findMany({
      where: {
        idUser: userId,
        date: { gte: weekStart, lt: weekEnd },
        completed: true,
      },
      select: { date: true, taskType: true },
    });

    const completionMap = new Map<string, Set<string>>();
    for (const c of allCompletions) {
      const dateKey = c.date.toISOString().split('T')[0];
      if (!completionMap.has(dateKey)) completionMap.set(dateKey, new Set());
      completionMap.get(dateKey)!.add(c.taskType.toUpperCase());
    }

    const weekPlans: DayPlan[] = [];
    const theme = this.getWeeklyTheme(
      stage,
      this.getCurrentWeekNumber(weekOffset),
    );
    const strandBreakdown =
      context?.fourStrandBalance ??
      (await this.calculateFourStrandBalance(dailyMinutes, stage, {}));

    const todayKey = today.toISOString().split('T')[0];

    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      const date = new Date(weekStart);
      date.setUTCDate(weekStart.getUTCDate() + dayIndex);
      const isSunday = dayIndex === 6;
      const dateStr = date.toISOString().split('T')[0];
      const completedTypes = completionMap.get(dateStr) ?? new Set<string>();

      const tasks = isSunday
        ? []
        : (
            await this.generateDailyTasks(
              userId,
              stage,
              theme.theme,
              dailyMinutes,
              dayIndex,
              {
                ...context,
                fourStrandBalance: strandBreakdown,
                isToday: dateStr === todayKey,
              },
            )
          ).map((t, taskIndex) => ({
            ...t,
            id: `${t.type.toLowerCase()}-${dateStr}-${taskIndex}`,
            completed: completedTypes.has(t.type),
          }));

      weekPlans.push({
        date: dateStr,
        dayName: dayNames[dayIndex],
        tasks,
        isRestDay: isSunday,
        completedCount: tasks.filter((task) => task.completed).length,
        totalCount: tasks.length,
        strandBreakdown: isSunday
          ? { input: 0, output: 0, language: 0, fluency: 0 }
          : strandBreakdown,
      });
    }

    await this.cache.set(cacheKey, weekPlans, 60);
    return weekPlans;
  }

  async completeTask(
    idUser: string,
    idStudyPlan: string,
    taskId: string,
    dto: CompleteTaskDto,
  ): Promise<{ success: boolean; completed: boolean; completedAt: Date | null }> {
    const taskType = dto.taskType.toUpperCase();
    const today = getStudyDay();
    const completedAt = dto.completed
      ? dto.completedAt
        ? new Date(dto.completedAt)
        : new Date()
      : null;

    await this.db.userDailyTaskCompletion.upsert({
      where: {
        idUser_idStudyPlan_taskType_date: {
          idUser,
          idStudyPlan,
          taskType,
          date: today,
        },
      },
      create: {
        idUser,
        idStudyPlan,
        taskType,
        date: today,
        completed: dto.completed,
        completedAt,
      },
      update: { completed: dto.completed, completedAt },
    });

    await this.invalidateUserPlanCaches(idUser);

    if (dto.completed) {
      await this.checkAndTransitionStage(idUser);
    }

    return { success: true, completed: dto.completed, completedAt };
  }

  private async checkAndTransitionStage(userId: string): Promise<void> {
    const prof = await this.calculateUserProficiency(userId);
    const currentStage = prof.stage;

    const transition = STAGE_TRANSITIONS.find((t) => t.from === currentStage);
    if (!transition) return;

    const preference = await this.db.userStudyPreference.findUnique({
      where: { idUser: userId },
    });

    let weeksInStage = 0;
    if (preference?.stageStartDate) {
      const now = new Date();
      const startDate = new Date(preference.stageStartDate);
      const daysDiff = Math.floor(
        (now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      weeksInStage = Math.floor(daysDiff / 7);
    }

    const avgBandSatisfies =
      prof.avgBand !== null && prof.avgBand >= transition.conditions.minAvgBand;
    const canTransition =
      avgBandSatisfies &&
      prof.vocabStats.mastered >= transition.conditions.minVocabMastered &&
      this.checkGrammarLevel(
        prof.grammarStats,
        transition.conditions.minGrammarProficiency,
      ) &&
      prof.completionRate >= transition.conditions.minCompletionRate &&
      weeksInStage >= transition.conditions.minWeeksInStage;

    if (canTransition) {
      await this.db.userStudyPreference.update({
        where: { idUser: userId },
        data: {
          currentStage: transition.to,
          stageStartDate: new Date(),
          weeksInCurrentStage: 0,
        },
      });
    }
  }

  private checkGrammarLevel(
    grammarStats: GrammarStats,
    minLevel: string,
  ): boolean {
    if (minLevel === 'weak') return true;
    if (minLevel === 'medium') {
      return (
        grammarStats.total > 0 &&
        (grammarStats.strong > 0 || grammarStats.medium > 0)
      );
    }
    if (minLevel === 'strong') {
      return grammarStats.strong > grammarStats.weak;
    }
    return false;
  }

  async getUserStudyPlan(idUser: string, historyMonths: number = 6) {
    const cacheKey = `study-plan:${idUser}:${historyMonths}`;
    const cached = await this.cache.get<any>(cacheKey);
    if (cached) return cached;

    try {
      const user = await this.db.user.findUnique({
        where: { idUser },
        select: { targetBandScore: true, targetExamDate: true },
      });
      if (!user) {
        throw new NotFoundException(`User with ID ${idUser} not found`);
      }

      const [skillBands, preference, diagnostics] = await Promise.all([
        this.getSkillBands(idUser, historyMonths),
        this.db.userStudyPreference.findUnique({ where: { idUser } }),
        this.getPartAndTypePerformance(idUser),
      ]);

      const currentBand = this.computeOverallBandFromSkillBands(skillBands);
      const daysUntilExam = user.targetExamDate
        ? Math.max(
            1,
            Math.ceil(
              (user.targetExamDate.getTime() - getStudyDay().getTime()) /
                (1000 * 60 * 60 * 24),
            ),
          )
        : null;
      const studyMinutesPerDay = preference?.dailyMinutesAvailable ?? null;

      if (currentBand === null) {
        return {
          isRealistic: false,
          currentBand: null,
          targetBand: user.targetBandScore,
          daysUntilExam,
          maxPossibleGain: 0,
          dailyMinutes: studyMinutesPerDay,
          dailyTasks: [],
          weeklyPlan: [],
          fourStrandBalance: { input: 0, output: 0, language: 0, fluency: 0 },
          difficultyLevel: 'standard' as const,
          motivationTips: [],
          metacognitivePrompts: [],
          recommendation: {
            status: 'warn',
            message:
              'Vui lòng hoàn thành bài đánh giá trình độ để xác định band hiện tại.',
          },
          recommendations: [
            'Hoàn thành ít nhất 1 bài đánh giá đầu vào để hệ thống sinh lộ trình cá nhân hóa.',
          ],
          userProficiency: {
            avgBand: null,
            stage: Stage.FOUNDATION,
            vocabStats: { totalWords: 0, mastered: 0, learning: 0, new: 0 },
            grammarStats: {
              total: 0,
              strong: 0,
              medium: 0,
              weak: 0,
              unknown: 0,
            },
            completionRate: 0,
            readinessScore: 0,
          },
          currentStage: Stage.FOUNDATION,
          stageProgress: {
            currentStage: Stage.FOUNDATION,
            weeksInStage: 0,
            stageProgressPercent: 0,
            readinessScore: 0,
            nextMilestone: null,
          },
          stageTheme: '',
          stageThemeDescription: '',
          missingSkills: ['READING', 'LISTENING', 'WRITING', 'SPEAKING'],
          missingSkillsWarning:
            'Cần làm ít nhất 1 bài test để có lộ trình chuẩn.',
          assessedSkills: [],
          partPerformance: diagnostics.partPerformance,
          weakQuestionTypes: diagnostics.weakQuestionTypes,
        };
      }

      const allSkills: CoreSkill[] = [
        'READING',
        'LISTENING',
        'WRITING',
        'SPEAKING',
      ];
      const assessedSkills = allSkills
        .filter((s) => skillBands[s].length > 0)
        .map((s) => {
          const scores = skillBands[s];
          const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
          return { skill: s, band: roundToIeltsBand(avg) };
        });
      const missingSkills = allSkills.filter((s) => skillBands[s].length === 0);
      const missingSkillsWarning =
        missingSkills.length > 0
          ? `Còn ${missingSkills.length} kỹ năng chưa đánh giá (${missingSkills.join(', ')}).`
          : '';

      if (user.targetBandScore == null || daysUntilExam == null) {
        const emptyPlan = {
          isRealistic: false,
          currentBand,
          targetBand: user.targetBandScore,
          daysUntilExam,
          maxPossibleGain: 0,
          dailyMinutes: studyMinutesPerDay,
          dailyTasks: [],
          weeklyPlan: [],
          fourStrandBalance: { input: 0, output: 0, language: 0, fluency: 0 },
          difficultyLevel: 'standard' as const,
          motivationTips: [],
          metacognitivePrompts: [],
          recommendation: {
            status: 'warn',
            message:
              'Vui lòng nhập target band và ngày thi dự kiến để tạo lộ trình.',
          },
          recommendations: [
            'Thiết lập band mục tiêu, ngày thi dự kiến và thời lượng học mỗi ngày để khởi tạo lộ trình.',
          ],
          userProficiency: {
            avgBand: currentBand,
            stage: Stage.FOUNDATION,
            vocabStats: { totalWords: 0, mastered: 0, learning: 0, new: 0 },
            grammarStats: {
              total: 0,
              strong: 0,
              medium: 0,
              weak: 0,
              unknown: 0,
            },
            completionRate: 0,
            readinessScore: 0,
          },
          currentStage: Stage.FOUNDATION,
          stageProgress: {
            currentStage: Stage.FOUNDATION,
            weeksInStage: 0,
            stageProgressPercent: 0,
            readinessScore: 0,
            nextMilestone: null,
          },
          stageTheme: '',
          stageThemeDescription: '',
          missingSkills,
          missingSkillsWarning,
          assessedSkills,
          partPerformance: diagnostics.partPerformance,
          weakQuestionTypes: diagnostics.weakQuestionTypes,
        };
        await this.cache.set(cacheKey, emptyPlan, 60);
        return emptyPlan;
      }

      const plan = await this.calculatePlan(
        {
          idUser,
          currentBand,
          targetBand: user.targetBandScore,
          daysUntilExam,
          studyMinutesPerDay,
          historyMonths,
        },
        false,
      );

      await this.cache.set(cacheKey, plan, 60);
      return plan;
    } catch (error) {
      this.logger.error(
        `getUserStudyPlan error for user=${idUser}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  async getDailyCompletion(idUser: string, dateStr?: string) {
    const date = dateStr ? new Date(`${dateStr}T00:00:00Z`) : getStudyDay();
    if (
      dateStr &&
      (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dateStr)
    ) {
      throw new BadRequestException(
        'Expected a valid date in YYYY-MM-DD format',
      );
    }
    const rows = await this.db.userDailyTaskCompletion.findMany({
      where: { idUser, date, completed: true },
      select: { taskType: true, completedAt: true },
    });
    const allTypes = [
      'READING',
      'LISTENING',
      'WRITING',
      'SPEAKING',
      'VOCABULARY',
      'GRAMMAR',
    ];
    const tasks: Record<
      string,
      {
        completed: boolean;
        completedAt: Date | null;
        attempted?: boolean;
        accuracy?: number;
        needsImprovement?: boolean;
      }
    > = {};
    for (const t of allTypes) tasks[t] = { completed: false, completedAt: null };
    for (const r of rows) {
      const key = r.taskType.toUpperCase();
      if (tasks[key])
        tasks[key] = { completed: true, completedAt: r.completedAt };
    }

    const formattedDate = date.toISOString().split('T')[0];
    if (!tasks.VOCABULARY.completed) {
      try {
        const vocabAttempt = await this.cache.get<{
          attempted?: boolean;
          accuracy?: number;
          passed?: boolean;
        }>(`daily-vocab-attempt:${idUser}:${formattedDate}`);
        if (vocabAttempt?.attempted && !vocabAttempt?.passed) {
          tasks.VOCABULARY = {
            ...tasks.VOCABULARY,
            attempted: true,
            accuracy: vocabAttempt.accuracy ?? 0,
            needsImprovement: true,
          };
        }
      } catch {
        // Cache read failure is non-fatal
      }
    }

    return { date: formattedDate, tasks };
  }

  async updateStudyPreference(idUser: string, dailyMinutesAvailable: number) {
    await this.db.userStudyPreference.upsert({
      where: { idUser },
      create: { idUser, dailyMinutesAvailable },
      update: { dailyMinutesAvailable },
    });
    await this.invalidateUserPlanCaches(idUser);
    return { success: true, dailyMinutesAvailable };
  }

  private async calculateAvgBand(
    userId: string,
    historyMonths: number = 6,
  ): Promise<{ band: number | null; hasHistory: boolean }> {
    const skillBands = await this.getSkillBands(userId, historyMonths);
    const band = this.computeOverallBandFromSkillBands(skillBands);
    return {
      band,
      hasHistory: band !== null,
    };
  }

  private async calculateVocabMastery(userId: string): Promise<VocabStats> {
    const vocabs = await this.db.vocabMastery.groupBy({
      by: ['status'],
      where: { userVocab: { idUser: userId } },
      _count: true,
    });

    const stats: VocabStats = { totalWords: 0, mastered: 0, learning: 0, new: 0 };
    for (const v of vocabs) {
      const cnt = v._count;
      stats.totalWords += cnt;
      if (v.status === 'MASTERED') stats.mastered = cnt;
      else if (v.status === 'MEDIUM' || v.status === 'STRONG')
        stats.learning += cnt;
      else stats.new += cnt;
    }

    return stats;
  }

  private async calculateGrammarProficiency(
    userId: string,
  ): Promise<GrammarStats> {
    const proficiencies = await this.db.userGrammarProficiency.groupBy({
      by: ['proficiency'],
      where: { idUser: userId },
      _count: true,
    });

    const stats: GrammarStats = {
      total: 0,
      strong: 0,
      medium: 0,
      weak: 0,
      unknown: 0,
    };
    for (const p of proficiencies) {
      stats.total += p._count;
      const key = String(p.proficiency).toLowerCase();
      if (key in stats) {
        stats[key as keyof GrammarStats] = p._count;
      }
    }

    return stats;
  }

  /**
   * Bloom's Mastery Learning completion rate over actual scheduled tasks in the
   * recent rolling window (up to `weeks * 6` study days, clipped to stageStartDate
   * so new learners are not penalized for days prior to starting their plan).
   */
  private async calculateCompletionRate(
    userId: string,
    weeks: number = 2,
  ): Promise<number> {
    const today = getStudyDay();
    const windowStart = new Date(today);
    windowStart.setUTCDate(windowStart.getUTCDate() - weeks * 7 + 1);

    const preference = this.db.userStudyPreference?.findUnique
      ? await this.db.userStudyPreference
          .findUnique({
            where: { idUser: userId },
            select: { stageStartDate: true, dailyMinutesAvailable: true },
          })
          .catch(() => null)
      : null;

    let effectiveStart = windowStart;
    if (preference?.stageStartDate) {
      const stageDay = new Date(preference.stageStartDate);
      stageDay.setUTCHours(0, 0, 0, 0);
      if (stageDay > windowStart && stageDay <= today) {
        effectiveStart = stageDay;
      }
    }

    // Count actual Mon–Sat study days in [effectiveStart, today]
    let studyDaysInWindow = 0;
    const cursor = new Date(effectiveStart);
    while (cursor <= today) {
      if (cursor.getUTCDay() !== 0) studyDaysInWindow++; // Exclude Sunday rest days
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    studyDaysInWindow = Math.max(1, studyDaysInWindow);

    // Expected tasks per study day matches generateDailyTasks (4 tasks for <150m, 5 when language splits into Vocab+Grammar)
    const dailyMinutes = preference?.dailyMinutesAvailable ?? 120;
    const languageApprox = Math.round(dailyMinutes * 0.2);
    const tasksPerStudyDay = languageApprox >= 30 ? 5 : 4;
    const totalScheduledTasks = studyDaysInWindow * tasksPerStudyDay;

    const completions = await this.db.userDailyTaskCompletion.count({
      where: {
        idUser: userId,
        date: { gte: effectiveStart, lte: today },
        completed: true,
      },
    });

    return Math.min(1, completions / Math.max(1, totalScheduledTasks));
  }

  async calculateUserProficiency(
    userId: string,
    historyMonths: number = 6,
  ): Promise<UserProficiency> {
    const cacheKey = `proficiency:${userId}`;
    const cached = await this.cache.get<UserProficiency>(cacheKey);
    if (cached) return cached;

    const [avgBandResult, vocabStats, grammarStats, completionRate] =
      await Promise.all([
        this.calculateAvgBand(userId, historyMonths),
        this.calculateVocabMastery(userId),
        this.calculateGrammarProficiency(userId),
        this.calculateCompletionRate(userId),
      ]);

    const avgBand = avgBandResult.band;
    const hasTestHistory = avgBandResult.hasHistory;

    let stage: Stage;
    if (!hasTestHistory) {
      stage = Stage.FOUNDATION;
    } else if (avgBand !== null && avgBand < 5.0) {
      stage = Stage.FOUNDATION;
    } else if (avgBand !== null && avgBand < 6.0) {
      stage = Stage.SKILL_BUILDING;
    } else if (avgBand !== null && avgBand < 7.0) {
      stage = Stage.INTEGRATION;
    } else {
      stage = Stage.EXAM_PREP;
    }

    const bandScore = avgBand !== null ? Math.min(100, (avgBand / 9) * 100) : 0;
    const vocabScore = Math.min(100, (vocabStats.mastered / 300) * 100);
    const grammarScore =
      grammarStats.total > 0
        ? Math.min(
            100,
            ((grammarStats.medium + grammarStats.strong * 2) /
              (grammarStats.total * 2)) *
              100,
          )
        : 0;
    const completionScore = completionRate * 100;

    const readinessScore = Math.round(
      bandScore * 0.4 +
        vocabScore * 0.25 +
        grammarScore * 0.2 +
        completionScore * 0.15,
    );

    const result = {
      avgBand,
      stage,
      vocabStats,
      grammarStats,
      completionRate,
      readinessScore,
    };

    await this.cache.set(cacheKey, result, 300);
    return result;
  }

  async canTransition(userId: string, targetStage: Stage): Promise<boolean> {
    const prof = await this.calculateUserProficiency(userId);
    const transition = STAGE_TRANSITIONS.find((t) => t.to === targetStage);

    if (!transition) return false;

    if (prof.avgBand === null || prof.avgBand < transition.conditions.minAvgBand)
      return false;

    if (prof.vocabStats.mastered < transition.conditions.minVocabMastered)
      return false;

    if (
      !this.checkGrammarLevel(
        prof.grammarStats,
        transition.conditions.minGrammarProficiency,
      )
    )
      return false;

    if (prof.completionRate < transition.conditions.minCompletionRate)
      return false;

    let weeksInStage = 0;
    const preference = await this.db.userStudyPreference.findUnique({
      where: { idUser: userId },
    });
    if (preference?.stageStartDate) {
      const now = new Date();
      const startDate = new Date(preference.stageStartDate);
      const daysDiff = Math.floor(
        (now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      weeksInStage = Math.floor(daysDiff / 7);
    }
    if (weeksInStage < transition.conditions.minWeeksInStage) return false;

    return true;
  }

  async calculateStageProgress(
    userId: string,
    historyMonths: number = 6,
  ): Promise<StageProgress> {
    const userExists = await this.db.user.findUnique({
      where: { idUser: userId },
    });
    if (!userExists) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    const prof = await this.calculateUserProficiency(userId, historyMonths);
    const currentStage = prof.stage;

    const hasTestHistory =
      prof.avgBand !== null ||
      prof.vocabStats.totalWords > 0 ||
      prof.grammarStats.total > 0;

    let preference = await this.db.userStudyPreference.findUnique({
      where: { idUser: userId },
    });

    if (!preference?.stageStartDate) {
      preference = await this.db.userStudyPreference.upsert({
        where: { idUser: userId },
        create: {
          idUser: userId,
          dailyMinutesAvailable: 120,
          currentStage: currentStage,
          stageStartDate: new Date(),
          weeksInCurrentStage: 0,
        },
        update: {
          stageStartDate: new Date(),
        },
      });
    }

    let weeksInStage = 0;
    if (preference?.stageStartDate) {
      const now = new Date();
      const startDate = new Date(preference.stageStartDate);
      const daysDiff = Math.floor(
        (now.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24),
      );
      weeksInStage = Math.floor(daysDiff / 7);
    }

    const transition = STAGE_TRANSITIONS.find((t) => t.from === currentStage);

    let stageProgressPercent = 0;
    if (transition && transition.conditions) {
      const reqs = transition.conditions;
      let metCount = 0;
      const totalReqs = 4;

      if (prof.avgBand !== null && prof.avgBand >= reqs.minAvgBand) metCount++;
      if (prof.vocabStats.mastered >= reqs.minVocabMastered) metCount++;
      const grammarScore = prof.grammarStats.strong * 2 + prof.grammarStats.medium;
      const maxGrammarScore = (prof.grammarStats.total || 1) * 2;
      const grammarPercent =
        maxGrammarScore > 0 ? grammarScore / maxGrammarScore : 0;
      if (grammarPercent >= 0.75 || reqs.minGrammarProficiency === 'weak')
        metCount++;
      if (prof.completionRate >= reqs.minCompletionRate) metCount++;

      stageProgressPercent = Math.round((metCount / totalReqs) * 100);
    }

    const nextMilestone = transition
      ? {
          stage: transition.to,
          requirements: [
            `Band ≥ ${transition.conditions.minAvgBand}`,
            `Vocab mastered ≥ ${transition.conditions.minVocabMastered}`,
            `Grammar: ${transition.conditions.minGrammarProficiency}+`,
            `Completion rate ≥ ${transition.conditions.minCompletionRate * 100}%`,
          ],
          currentValues: {
            avgBand: prof.avgBand,
            vocabMastered: prof.vocabStats.mastered,
            completionRate: Math.round(prof.completionRate * 100),
          },
        }
      : null;

    if (!hasTestHistory) {
      stageProgressPercent = 0;
    }

    return {
      currentStage,
      weeksInStage,
      stageProgressPercent,
      readinessScore: prof.readinessScore,
      nextMilestone,
    };
  }

  getWeeklyTheme(
    stage: Stage,
    weekNumber: number,
  ): { theme: string; description: string } {
    const config = STAGE_CONFIGS[stage];
    const safeIdx =
      ((weekNumber % config.themes.length) + config.themes.length) %
      config.themes.length;
    return config.themes[safeIdx];
  }

  private async getWeakSkills(
    userId: string,
    limit: number = 2,
  ): Promise<{ input: string[]; output: string[] }> {
    const memoKey = `${userId}:${limit}`;
    const memoized = this.requestCache.get(memoKey);
    if (memoized) return memoized;

    const redisKey = `weak-skills:${memoKey}`;
    const cached = await this.cache.get<{ input: string[]; output: string[] }>(
      redisKey,
    );
    if (cached) {
      this.requestCache.set(memoKey, cached);
      return cached;
    }

    const result = await this.computeWeakSkills(userId, limit);

    this.requestCache.set(memoKey, result);
    await this.cache.set(redisKey, result, 60);

    return result;
  }

  private async computeWeakSkills(
    userId: string,
    limit: number,
  ): Promise<{ input: string[]; output: string[] }> {
    const results = await this.db.userTestResult.findMany({
      where: { idUser: userId, status: 'FINISHED' },
      orderBy: { finishedAt: 'desc' },
      take: 20,
      include: { test: { select: { testType: true } } },
    });

    const skillBands: Record<string, { sum: number; count: number }> = {
      LISTENING: { sum: 0, count: 0 },
      READING: { sum: 0, count: 0 },
      WRITING: { sum: 0, count: 0 },
      SPEAKING: { sum: 0, count: 0 },
    };

    for (const r of results) {
      const skill = r.test.testType;
      if (this.isScoredTestResult(r) && skillBands[skill]) {
        skillBands[skill].sum += r.bandScore;
        skillBands[skill].count += 1;
      }
    }

    const avgBands = Object.entries(skillBands)
      .filter(([, data]) => data.count > 0)
      .map(([skill, data]) => ({ skill, avg: data.sum / data.count }))
      .sort((a, b) => a.avg - b.avg);

    if (avgBands.length === 0) {
      return { input: [], output: [] };
    }

    const input = avgBands
      .filter((s) => s.skill === 'READING' || s.skill === 'LISTENING')
      .slice(0, limit)
      .map((s) => s.skill);
    const output = avgBands
      .filter((s) => s.skill === 'WRITING' || s.skill === 'SPEAKING')
      .slice(0, limit)
      .map((s) => s.skill);

    return { input, output };
  }
}
