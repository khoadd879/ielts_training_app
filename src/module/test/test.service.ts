import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import {
  ImportFullTestDto,
  CreateWritingTestDto,
  CreateSpeakingTestDto,
} from './dto/import-test.dto';
import { DatabaseService } from 'src/database/database.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { UsersService } from '../users/users.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import {
  Level,
  Prisma,
  QuestionType,
  SpeakingPartType,
  TestType,
  WritingTaskType,
} from '@prisma/client';
import { GetAllTestQueryDto } from './dto/get-all-test-query.dto';

@Injectable()
export class TestService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly userService: UsersService,
    @Inject(CACHE_MANAGER) private cache: Cache,
  ) {}

  async createTest(
    createTestDto: CreateTestDto,
    file?: Express.Multer.File,
    audioFile?: Express.Multer.File,
  ) {
    const {
      idUser,
      testType,
      title,
      description,
      duration,
      numberQuestion,
      level,
      img,
      audioUrl,
    } = createTestDto;

    // Kiểm tra user
    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser },
    });
    if (!existingUser) {
      throw new NotFoundException('User not found');
    }

    let imageUrl = img;
    let audio = audioUrl;

    // Tạo danh sách tác vụ upload song song
    const uploadTasks: Promise<void>[] = [];

    if (file) {
      uploadTasks.push(
        this.cloudinaryService
          .uploadFile(file, 'test-images', 'image')
          .then((res) => {
            imageUrl = res.secure_url;
          }),
      );
    }

    if (audioFile && testType === 'LISTENING') {
      uploadTasks.push(
        this.cloudinaryService
          .uploadFile(audioFile, 'test-audio', 'audio')
          .then((res) => {
            audio = res.secure_url;
          }),
      );
    }

    // Upload song song
    if (uploadTasks.length > 0) {
      await Promise.all(uploadTasks);
    }

    if (testType === 'LISTENING' || testType === 'READING') {
      if (numberQuestion > 40)
        throw new BadRequestException(
          'Number of questions cannot be more than 40 for LISTENING or READING tests',
        );
    } else if (testType === 'WRITING') {
      if (numberQuestion > 2)
        throw new BadRequestException(
          'Number of questions cannot be more than 2 for WRITING tests',
        );
    }

    // Tạo test trong DB
    const data = await this.databaseService.$transactionWithRetry(
      async (tx) => {
        return tx.test.create({
          data: {
            idUser,
            testType,
            title,
            description,
            level,
            duration: Number(duration),
            numberQuestion: Number(numberQuestion),
            img: imageUrl,
            audioUrl: audio,
          },
        });
      },
    );

    await Promise.all([
      this.cache.del(`tests_user_${idUser}`),
      this.cache.del(`test_${data.idTest}`),
      this.cache.del('tests_all'),
    ]);

    return {
      message: 'Test created successfully',
      data,
      status: 200,
    };
  }

  async findAllTestCreatedByIdUser(
    idUser: string,
    pagination: { page: number; limit: number; skip: number },
  ) {
    const { page, limit, skip } = pagination;
    const existingUser = await this.databaseService.user.findUnique({
      where: {
        idUser,
      },
    });
    if (!existingUser) {
      throw new BadRequestException('User not found');
    }

    const [data, total] = await this.databaseService.$transaction([
      this.databaseService.test.findMany({
        where: { idUser },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          idTest: true,
          title: true,
          testType: true,
          level: true,
          duration: true,
          createdAt: true,
        },
      }),
      this.databaseService.test.count({ where: { idUser } }),
    ]);
    return {
      message: 'Tests retrieved',
      data,
      status: 200,
      meta: { page, limit, total },
    };
  }

  async findAll(
    query: Pick<
      GetAllTestQueryDto,
      'page' | 'limit' | 'skip' | 'testType' | 'level' | 'questionType' | 'part' | 'search'
    >,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = query.skip ?? (page - 1) * limit;
    const normalizedQuestionType = query.questionType?.trim().toUpperCase() || undefined;
    const normalizedPart =
      query.part != null && Number.isFinite(Number(query.part))
        ? Number(query.part)
        : undefined;

    const where: Prisma.TestWhereInput = {};
    if (query.testType) where.testType = query.testType;
    if (query.level) where.level = query.level;
    if (query.search?.trim()) {
      where.title = { contains: query.search.trim(), mode: 'insensitive' };
    }

    if (normalizedQuestionType) {
      const isRlQuestionType = Object.values(QuestionType).includes(
        normalizedQuestionType as QuestionType,
      );
      const isWritingTaskType = Object.values(WritingTaskType).includes(
        normalizedQuestionType as WritingTaskType,
      );
      const isSpeakingPartType = Object.values(SpeakingPartType).includes(
        normalizedQuestionType as SpeakingPartType,
      );

      if (isRlQuestionType) {
        where.parts = {
          some: {
            questionGroups: {
              some: {
                questionType: normalizedQuestionType as QuestionType,
                questions: { some: {} },
              },
            },
          },
        };
      } else if (isWritingTaskType) {
        where.writingTasks = {
          some: { taskType: normalizedQuestionType as WritingTaskType },
        };
      } else if (isSpeakingPartType) {
        where.speakingTasks = {
          some: { part: normalizedQuestionType as SpeakingPartType },
        };
      } else {
        return {
          message: 'All tests retrieved',
          data: [],
          status: 200,
          meta: { page, limit, total: 0 },
        };
      }
    }

    // Only select lightweight scalar structure metadata (no passage.content, no question.metadata).
    // When `part` filter is provided we normalize 0-based / 1-based Part.order after fetch so
    // both manual tests (order 0,1,2) and PDF-imported tests (order 1,2,3) match consistently.
    const needsPartPostFilter = normalizedPart !== undefined;

    const [tests, bandAgg, totalFromDb] = await Promise.all([
      this.databaseService.test.findMany({
        where,
        ...(needsPartPostFilter ? {} : { skip, take: limit }),
        orderBy: { createdAt: 'desc' },
        include: {
          _count: {
            select: { userTestResults: true },
          },
          parts: {
            orderBy: { order: 'asc' },
            select: {
              order: true,
              questionGroups: {
                orderBy: { order: 'asc' },
                select: {
                  questionType: true,
                  _count: { select: { questions: true } },
                },
              },
            },
          },
          writingTasks: {
            select: { taskType: true },
          },
          speakingTasks: {
            select: { part: true },
          },
        },
      }),
      this.databaseService.userTestResult.groupBy({
        by: ['idTest'],
        where: { status: 'FINISHED' },
        _avg: { bandScore: true },
      }),
      needsPartPostFilter
        ? Promise.resolve(0)
        : this.databaseService.test.count({ where }),
    ]);

    const avgByTest = new Map(
      bandAgg.map((row) => [row.idTest, row._avg.bandScore ?? null]),
    );

    const enriched = tests.map((t) => {
      const { parts, writingTasks, speakingTasks, ...testRest } = t;
      const typeCounts: Record<string, number> = {};
      let partSummary: Array<{
        partNumber: number;
        questionTypes: string[];
        totalQuestions: number;
      }> = [];

      if (t.testType === TestType.WRITING) {
        const sortedTasks = [...(writingTasks ?? [])].sort((a, b) =>
          a.taskType.localeCompare(b.taskType),
        );
        partSummary = sortedTasks.map((wt) => {
          const partNumber = wt.taskType === WritingTaskType.TASK2 ? 2 : 1;
          typeCounts[wt.taskType] = (typeCounts[wt.taskType] ?? 0) + 1;
          return {
            partNumber,
            questionTypes: [wt.taskType],
            totalQuestions: 1,
          };
        });
      } else if (t.testType === TestType.SPEAKING) {
        const sortedTasks = [...(speakingTasks ?? [])].sort((a, b) =>
          a.part.localeCompare(b.part),
        );
        partSummary = sortedTasks.map((st) => {
          const partNumber =
            st.part === SpeakingPartType.PART3
              ? 3
              : st.part === SpeakingPartType.PART2
                ? 2
                : 1;
          typeCounts[st.part] = (typeCounts[st.part] ?? 0) + 1;
          return {
            partNumber,
            questionTypes: [st.part],
            totalQuestions: 1,
          };
        });
      } else {
        partSummary = (parts ?? []).map((p, idx) => {
          const partTypes = new Set<string>();
          let partQuestions = 0;
          for (const g of p.questionGroups ?? []) {
            const count = g._count?.questions ?? 0;
            if (count <= 0) continue;
            partTypes.add(g.questionType);
            typeCounts[g.questionType] = (typeCounts[g.questionType] ?? 0) + count;
            partQuestions += count;
          }
          return {
            partNumber: idx + 1,
            questionTypes: Array.from(partTypes),
            totalQuestions: partQuestions,
          };
        });
      }

      return {
        ...testRest,
        attempts: t._count?.userTestResults ?? 0,
        avgBand: avgByTest.get(t.idTest) ?? null,
        questionTypes: Object.keys(typeCounts),
        questionTypeCounts: typeCounts,
        partSummary,
      };
    });

    if (needsPartPostFilter) {
      const filtered = enriched.filter((t) =>
        t.partSummary.some(
          (p) =>
            p.partNumber === normalizedPart &&
            (!normalizedQuestionType ||
              p.questionTypes.includes(normalizedQuestionType)),
        ),
      );
      return {
        message: 'All tests retrieved',
        data: filtered.slice(skip, skip + limit),
        status: 200,
        meta: { page, limit, total: filtered.length },
      };
    }

    return {
      message: 'All tests retrieved',
      data: enriched,
      status: 200,
      meta: { page, limit, total: totalFromDb },
    };
  }

  async update(
    idTest: string,
    updateTestDto: UpdateTestDto,
    file?: Express.Multer.File,
    audioFile?: Express.Multer.File,
  ) {
    const {
      idUser,
      testType,
      title,
      description,
      duration,
      level,
      numberQuestion,
      img,
      audioUrl,
    } = updateTestDto;

    const existingUser = await this.databaseService.user.findUnique({
      where: {
        idUser,
      },
    });
    if (!existingUser) {
      throw new BadRequestException('User not found');
    }

    let imageUrl = img;
    let audio = audioUrl;

    if (file) {
      const uploadResult = await this.cloudinaryService.uploadFile(
        file,
        'test-images',
      );
      imageUrl = uploadResult.secure_url;
    }

    if (audioFile && testType === 'LISTENING') {
      const uploadResult = await this.cloudinaryService.uploadFile(
        audioFile,
        'test-audio',
      );
      audio = uploadResult.secure_url;
    }

    if (testType === 'LISTENING' || testType === 'READING') {
      if (numberQuestion > 40)
        throw new BadRequestException(
          'Number of questions cannot be more than 40 for LISTENING or READING tests',
        );
    } else if (testType === 'WRITING' || testType === 'SPEAKING') {
      if (numberQuestion > 2)
        throw new BadRequestException(
          'Number of questions cannot be more than 2 for WRITING or SPEAKING tests',
        );
    }

    const data = await this.databaseService.test.update({
      where: { idTest },
      data: {
        idUser,
        testType,
        title,
        description,
        level,
        duration: Number(duration),
        numberQuestion: Number(numberQuestion),
        img: imageUrl,
        audioUrl: audio,
      },
    });

    // Xóa cache liên quan
    await this.cache.del(`tests_user_${idUser}`);
    await this.cache.del(`test_${idTest}`);
    await this.cache.del('tests_all');

    return {
      message: 'Test updated successfully',
      data,
      status: 200,
    };
  }

  async remove(idTest: string) {
    const existingTest = await this.databaseService.test.findUnique({
      where: { idTest },
    });
    if (!existingTest) {
      throw new BadRequestException('Test not found');
    }

    await this.databaseService.$transaction([
      this.databaseService.part.deleteMany({
        where: {
          idTest,
        },
      }),
      this.databaseService.test.delete({ where: { idTest } }),
    ]);

    // Xóa cache liên quan
    await this.cache.del(`tests_user_${existingTest.idUser}`);
    await this.cache.del(`test_${idTest}`);
    await this.cache.del('tests_all');

    return { message: 'Test deleted successfully', status: 200 };
  }

  async getPartInTest(
    idTest: string,
    pagination: { page: number; limit: number; skip: number },
  ) {
    const { page, limit, skip } = pagination;

    const existingTest = await this.databaseService.test.findUnique({
      where: { idTest },
    });
    if (!existingTest) {
      throw new BadRequestException('Test not found');
    }

    const [parts, total] = await this.databaseService.$transaction([
      this.databaseService.part.findMany({
        where: { idTest },
        skip,
        take: limit,
        orderBy: { order: 'asc' },
      }),
      this.databaseService.part.count({ where: { idTest } }),
    ]);

    return {
      message: 'Parts retrieved',
      data: parts,
      status: 200,
      meta: { page, limit, total },
    };
  }

  /**
   * Test structure preview: count questions per type per part.
   * Used by FE to render "Xem trước đề" card before starting a test.
   */
  async getTestPreview(idTest: string) {
    const test = await this.databaseService.test.findUnique({
      where: { idTest },
      include: {
        parts: {
          orderBy: { order: 'asc' },
          include: {
            questions: { select: { questionType: true } },
            passage: { select: { content: true } },
          },
        },
      },
    });
    if (!test) throw new NotFoundException('Test not found');

    const parts = test.parts.map((part, idx) => {
      const grouped = new Map<string, number>();
      for (const q of part.questions) {
        grouped.set(q.questionType, (grouped.get(q.questionType) ?? 0) + 1);
      }
      return {
        partNumber: idx + 1,
        totalQuestions: part.questions.length,
        questionTypes: Array.from(grouped.entries()).map(([type, count]) => ({ type, count })),
        hasPassage: !!part.passage,
      };
    });

    const totalQuestions = parts.reduce((sum, p) => sum + p.totalQuestions, 0);
    return {
      idTest: test.idTest,
      title: test.title,
      testType: test.testType,
      level: test.level,
      duration: test.duration,
      totalQuestions,
      parts,
    };
  }

  /**
   * Strip correct answers from metadata before sending to students
   */
  private sanitizeMetadataForUser(metadata: any): any {
    if (Array.isArray(metadata)) {
      return metadata.map((value) => this.sanitizeMetadataForUser(value));
    }
    if (!metadata || typeof metadata !== 'object') return metadata;
    return Object.fromEntries(
      Object.entries(metadata)
        .filter(([key]) => !/^correct|^(answer|answers|explanation|isCorrect|acceptedAnswers)$/i.test(key))
        .map(([key, value]) => [key, this.sanitizeMetadataForUser(value)]),
    );
  }

  async getTest(idTest: string) {
    const testInfo = await this.databaseService.test.findUnique({
      where: { idTest },
      select: { testType: true },
    });

    if (!testInfo) {
      throw new BadRequestException('Test not found');
    }

    let data: any;

    if (testInfo.testType === TestType.SPEAKING) {
      data = await this.databaseService.test.findUnique({
        where: { idTest },
        include: {
          speakingTasks: {
            include: {
              questions: {
                orderBy: { order: 'asc' },
              },
            },
          },
        },
      });
    } else if (testInfo.testType === TestType.WRITING) {
      data = await this.databaseService.test.findUnique({
        where: { idTest },
        include: {
          writingTasks: true,
        },
      });
    } else {
      // LISTENING/READING — sanitize metadata to hide correct answers
      const rawData = await this.databaseService.test.findUnique({
        where: { idTest },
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
      });

      if (rawData && rawData.parts) {
        data = {
          ...rawData,
          parts: rawData.parts.map((part) => ({
            ...part,
            questionGroups: part.questionGroups.map((group) => ({
              ...group,
              questions: group.questions.map((q) => ({
                ...q,
                metadata: {
                  ...this.sanitizeMetadataForUser(q.metadata),
                  ...(q.questionType === QuestionType.MULTIPLE_CHOICE
                    ? {
                        selectionCount: Math.max(
                          1,
                          Array.isArray((q.metadata as any)?.correctOptionIndexes)
                            ? (q.metadata as any).correctOptionIndexes.length
                            : (q.metadata as any)?.isMultiSelect ? 2 : 1,
                        ),
                      }
                    : {}),
                },
              })),
            })),
          })),
        };
      } else {
        data = rawData;
      }
    }

    return {
      message: 'Test retrieved successfully',
      data,
      status: 200,
    };
  }

  async getAnswerInTest(idTest: string) {
    const testData = await this.databaseService.test.findUnique({
      where: { idTest },
      select: {
        idTest: true,
        title: true,
        parts: {
          orderBy: { order: 'asc' },
          select: {
            idPart: true,
            namePart: true,
            questionGroups: {
              orderBy: { order: 'asc' },
              select: {
                idQuestionGroup: true,
                title: true,
                questionType: true,
                questions: {
                  orderBy: { questionNumber: 'asc' },
                  select: {
                    idQuestion: true,
                    questionNumber: true,
                    content: true,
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

    if (!testData) throw new NotFoundException('Test not found');

    return {
      message: 'Test answer key retrieved successfully',
      data: testData,
      status: 200,
    };
  }

  // ============================================================================
  // MASS-IMPORT — AI Crawler sends a single JSON to create an entire R/L test
  // ============================================================================

  async importFullReadingListeningTest(dto: ImportFullTestDto) {
    if (
      dto.testType !== TestType.READING &&
      dto.testType !== TestType.LISTENING
    ) {
      throw new BadRequestException(
        'This endpoint only supports READING and LISTENING test types',
      );
    }

    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser: dto.idUser },
    });
    if (!existingUser) throw new BadRequestException('User not found');

    // Use interactive $transactionWithRetry for full control — questions need both idPart and idQuestionGroup
    const data = await this.databaseService.$transactionWithRetry(
      async (tx) => {
        // 1. Create the Test
        const test = await tx.test.create({
          data: {
            idUser: dto.idUser,
            title: dto.title,
            description: dto.description ?? null,
            img: dto.img ?? null,
            testType: dto.testType,
            duration: dto.duration,
            numberQuestion: dto.numberQuestion,
            audioUrl: dto.audioUrl ?? null,
            level: dto.level ?? 'Low',
          },
        });

        // 2. Create Parts, Passages, QuestionGroups, and Questions
        for (let partIdx = 0; partIdx < dto.parts.length; partIdx++) {
          const partDto = dto.parts[partIdx];

          const part = await tx.part.create({
            data: {
              idTest: test.idTest,
              namePart: partDto.namePart,
              order: partDto.order ?? partIdx,
              audioUrl: partDto.audioUrl ?? null,
            },
          });

          // Create passage if provided
          if (partDto.passage) {
            await tx.passage.create({
              data: {
                idPart: part.idPart,
                title: partDto.passage.title,
                content: partDto.passage.content,
                image: partDto.passage.image ?? null,
                description: partDto.passage.description ?? null,
                audioUrl: partDto.passage.audioUrl ?? null,
                numberParagraph: partDto.passage.numberParagraph ?? 0,
              },
            });
          }

          // Create question groups and their questions
          for (
            let groupIdx = 0;
            groupIdx < partDto.questionGroups.length;
            groupIdx++
          ) {
            const groupDto = partDto.questionGroups[groupIdx];

            const questionGroup = await tx.questionGroup.create({
              data: {
                idPart: part.idPart,
                title: groupDto.title,
                instructions: groupDto.instructions ?? null,
                questionType: groupDto.questionType,
                imageUrl: groupDto.imageUrl ?? null,
                order: groupDto.order ?? groupIdx,
              },
            });

            // Batch create questions for this group
            if (groupDto.questions.length > 0) {
              await tx.question.createMany({
                data: groupDto.questions.map((q, qIdx) => ({
                  idQuestionGroup: questionGroup.idQuestionGroup,
                  idPart: part.idPart,
                  questionNumber: q.questionNumber,
                  content: q.content,
                  questionType: q.questionType,
                  metadata: q.metadata,
                  order: q.order ?? qIdx,
                })),
              });
            }
          }
        }

        // 3. Return the complete test with all relations
        return tx.test.findUnique({
          where: { idTest: test.idTest },
          include: {
            parts: {
              orderBy: { order: 'asc' },
              include: {
                passage: true,
                questionGroups: {
                  orderBy: { order: 'asc' },
                  include: {
                    questions: { orderBy: { order: 'asc' } },
                  },
                },
              },
            },
          },
        });
      },
    );

    return {
      message: 'Full test imported successfully',
      data,
      status: 201,
    };
  }

  // ============================================================================
  // WRITING TEST — Create a complete Writing test with tasks
  // ============================================================================

  async createWritingTest(dto: CreateWritingTestDto) {
    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser: dto.idUser },
    });
    if (!existingUser) throw new BadRequestException('User not found');

    if (dto.writingTasks.length > 2) {
      throw new BadRequestException(
        'A writing test can have a maximum of 2 tasks',
      );
    }

    const data = await this.databaseService.test.create({
      data: {
        idUser: dto.idUser,
        title: dto.title,
        description: dto.description ?? null,
        testType: TestType.WRITING,
        duration: dto.duration,
        numberQuestion: dto.writingTasks.length,
        level: dto.level ?? 'Low',
        writingTasks: {
          create: dto.writingTasks.map((task) => ({
            title: task.title,
            taskType: task.taskType,
            timeLimit: task.timeLimit,
            image: task.image ?? null,
            instructions: task.instructions ?? null,
          })),
        },
      },
      include: {
        writingTasks: true,
      },
    });

    await Promise.all([
      this.cache.del(`tests_user_${dto.idUser}`),
      this.cache.del('tests_all'),
    ]);

    return {
      message: 'Writing test created successfully',
      data,
      status: 201,
    };
  }

  // ============================================================================
  // SPEAKING TEST — Create a complete Speaking test with tasks and questions
  // ============================================================================

  async createSpeakingTest(dto: CreateSpeakingTestDto) {
    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser: dto.idUser },
    });
    if (!existingUser) throw new BadRequestException('User not found');

    if (dto.speakingTasks.length > 3) {
      throw new BadRequestException(
        'A speaking test can have a maximum of 3 tasks (Part 1, 2, 3)',
      );
    }

    const data = await this.databaseService.test.create({
      data: {
        idUser: dto.idUser,
        title: dto.title,
        description: dto.description ?? null,
        testType: TestType.SPEAKING,
        duration: dto.duration,
        numberQuestion: dto.speakingTasks.length,
        level: dto.level ?? 'Low',
        speakingTasks: {
          create: dto.speakingTasks.map((task) => ({
            title: task.title,
            part: task.part,
            questions: {
              create: task.questions.map((q, qIdx) => ({
                topic: q.topic ?? null,
                prompt: q.prompt ?? null,
                subPrompts: q.subPrompts ?? null,
                preparationTime: q.preparationTime ?? 0,
                speakingTime: q.speakingTime ?? 120,
                order: q.order ?? qIdx,
              })),
            },
          })),
        },
      },
      include: {
        speakingTasks: {
          include: {
            questions: { orderBy: { order: 'asc' } },
          },
        },
      },
    });

    await Promise.all([
      this.cache.del(`tests_user_${dto.idUser}`),
      this.cache.del('tests_all'),
    ]);

    return {
      message: 'Speaking test created successfully',
      data,
      status: 201,
    };
  }
}
