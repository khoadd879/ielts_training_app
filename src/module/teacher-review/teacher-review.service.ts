import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';
import { SystemConfigService } from '../system-config/system-config.service';
import {
  Role,
  TestType,
  TeacherReviewStatus,
  ReviewType,
  AssignMode,
} from '@prisma/client';
import { SubmitScoreDto } from './dto/submit-score.dto';

@Injectable()
export class TeacherReviewService {
  private readonly logger = new Logger(TeacherReviewService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly systemConfigService: SystemConfigService,
  ) {}

  private async assertTeacherOrAdmin(idUser: string): Promise<void> {
    const user = await this.databaseService.user.findUnique({
      where: { idUser },
      select: { role: true },
    });

    if (!user || (user.role !== Role.GIAOVIEN && user.role !== Role.ADMIN)) {
      throw new ForbiddenException('Only teachers can access review tickets');
    }
  }

  /**
   * User requests a teacher review for their completed Writing/Speaking test
   */
  async requestReview(idTestResult: string, idUser: string) {
    // 1. Validate test result exists and belongs to user
    const testResult = await this.databaseService.userTestResult.findUnique({
      where: { idTestResult },
      include: {
        test: true,
        writingSubmissions: {
          where: { idUser },
        },
        speakingSubmissions: {
          where: { idUser },
        },
      },
    });

    if (!testResult) {
      throw new NotFoundException('Test result not found');
    }

    if (testResult.idUser !== idUser) {
      throw new ForbiddenException(
        'You do not have permission to request review for this test',
      );
    }

    if (
      testResult.test.testType !== TestType.WRITING &&
      testResult.test.testType !== TestType.SPEAKING
    ) {
      throw new BadRequestException(
        'Teacher review is only available for Writing and Speaking tests',
      );
    }

    // 2. Check if there's already a pending/claimed ticket for this test result
    const existingTicket = await this.checkExistingTicketForStudent(
      idTestResult,
      idUser,
    );

    if (existingTicket) {
      throw new BadRequestException({
        message: 'ALREADY_REQUESTED',
        detail: 'A teacher review request already exists for this test',
      });
    }

    // 3. Get AI grading info from submissions
    let aiBandScore: number | undefined = undefined;
    let aiFeedback: Record<string, any> | undefined = undefined;

    if (
      testResult.test.testType === TestType.WRITING &&
      testResult.writingSubmissions.length > 0
    ) {
      const submission = testResult.writingSubmissions[0];
      aiBandScore = submission.aiOverallScore ?? undefined;
      aiFeedback =
        (submission.aiDetailedFeedback as Record<string, any>) ?? undefined;
    } else if (
      testResult.test.testType === TestType.SPEAKING &&
      testResult.speakingSubmissions.length > 0
    ) {
      const submission = testResult.speakingSubmissions[0];
      aiBandScore = submission.aiOverallScore ?? undefined;
      aiFeedback =
        (submission.aiDetailedFeedback as Record<string, any>) ?? undefined;
    }

    // 4. Determine assignment based on assign mode (AUTO or MANUAL)
    const { teacherId, status } = await this.determineAssignment();

    // 5. Create the ticket
    const ticket = await this.databaseService.teacherReviewTicket.create({
      data: {
        idTestResult,
        idUser,
        type: testResult.test.testType as ReviewType,
        status,
        idTeacher: teacherId,
        claimedAt: teacherId ? new Date() : null,
        aiBandScore,
        aiFeedback,
      },
      include: {
        testResult: {
          include: {
            test: true,
          },
        },
        teacher: {
          select: {
            idUser: true,
            nameUser: true,
            email: true,
            avatar: true,
          },
        },
      },
    });

    return {
      message: teacherId
        ? 'Teacher review requested and auto-assigned successfully'
        : 'Teacher review requested successfully. Waiting for teacher to claim.',
      data: ticket,
      status: 201,
    };
  }

  /**
   * Get all pending tickets (for teacher queue)
   */
  async getPendingTickets(
    filters?: {
      type?: ReviewType;
      status?: TeacherReviewStatus;
    },
    requesterId?: string,
  ) {
    if (requesterId) {
      await this.assertTeacherOrAdmin(requesterId);
    }

    const whereClause: any = {};

    if (filters?.type) {
      whereClause.type = filters.type;
    }

    if (filters?.status) {
      whereClause.status = filters.status;
    } else {
      whereClause.status = TeacherReviewStatus.PENDING;
    }

    const tickets = await this.databaseService.teacherReviewTicket.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      include: {
        testResult: {
          include: {
            test: {
              select: {
                idTest: true,
                title: true,
                testType: true,
              },
            },
            user: {
              select: {
                idUser: true,
                nameUser: true,
                avatar: true,
              },
            },
          },
        },
        teacher: {
          select: {
            idUser: true,
            nameUser: true,
            email: true,
            avatar: true,
          },
        },
      },
    });

    // Transform data for frontend
    const transformedTickets = tickets.map((ticket) => ({
      idTicket: ticket.idTicket,
      type: ticket.type,
      status: ticket.status,
      aiBandScore: ticket.aiBandScore,
      createdAt: ticket.createdAt,
      claimedAt: ticket.claimedAt,
      submittedAt: ticket.submittedAt,
      studentName: ticket.testResult.user.nameUser,
      studentAvatar: ticket.testResult.user.avatar,
      testTitle: ticket.testResult.test.title,
      testType: ticket.testResult.test.testType,
      teacherId: ticket.teacher?.idUser,
      teacherName:
        ticket.teacher?.nameUser?.trim() || ticket.teacher?.email || null,
      teacherEmail: ticket.teacher?.email || null,
      teacher: ticket.teacher,
      commissionAmount: ticket.commissionAmount,
    }));

    return {
      message: 'Pending tickets retrieved successfully',
      data: transformedTickets,
      status: 200,
    };
  }

  /**
   * Get teacher's assigned tickets
   */
  async getTeacherQueue(idTeacher: string, page = 1, limit = 20) {
    await this.assertTeacherOrAdmin(idTeacher);

    const skip = (page - 1) * limit;

    const [tickets, total] = await Promise.all([
      this.databaseService.teacherReviewTicket.findMany({
        where: {
          idTeacher,
          status: {
            in: [TeacherReviewStatus.CLAIMED, TeacherReviewStatus.IN_PROGRESS],
          },
        },
        orderBy: { claimedAt: 'desc' },
        skip,
        take: limit,
        include: {
          testResult: {
            include: {
              test: {
                select: {
                  idTest: true,
                  title: true,
                  testType: true,
                },
              },
              user: {
                select: {
                  idUser: true,
                  nameUser: true,
                  avatar: true,
                },
              },
              writingSubmissions: true,
              speakingSubmissions: true,
            },
          },
          teacher: {
            select: {
              idUser: true,
              nameUser: true,
              email: true,
              avatar: true,
            },
          },
        },
      }),
      this.databaseService.teacherReviewTicket.count({
        where: {
          idTeacher,
          status: {
            in: [TeacherReviewStatus.CLAIMED, TeacherReviewStatus.IN_PROGRESS],
          },
        },
      }),
    ]);

    return {
      message: 'Teacher queue retrieved successfully',
      data: tickets,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      status: 200,
    };
  }

  /**
   * Teacher claims a ticket
   */
  async claimTicket(idTeacher: string, idTicket: string) {
    await this.assertTeacherOrAdmin(idTeacher);

    // Atomic claim to avoid double-claim race conditions.
    const claimResult =
      await this.databaseService.teacherReviewTicket.updateMany({
        where: {
          idTicket,
          status: TeacherReviewStatus.PENDING,
          idTeacher: null,
        },
        data: {
          idTeacher,
          status: TeacherReviewStatus.CLAIMED,
          claimedAt: new Date(),
        },
      });

    if (claimResult.count === 0) {
      const existingTicket =
        await this.databaseService.teacherReviewTicket.findUnique({
          where: { idTicket },
          select: { idTicket: true },
        });

      if (!existingTicket) {
        throw new NotFoundException('Ticket not found');
      }

      throw new BadRequestException('This ticket is no longer available');
    }

    const updatedTicket =
      await this.databaseService.teacherReviewTicket.findUnique({
        where: { idTicket },
      });

    return {
      message: 'Ticket claimed successfully',
      data: updatedTicket,
      status: 200,
    };
  }

  /**
   * Teacher unclaims a ticket (releases it back to queue)
   */
  async unclaimTicket(idTeacher: string, idTicket: string) {
    await this.assertTeacherOrAdmin(idTeacher);

    const ticket = await this.databaseService.teacherReviewTicket.findUnique({
      where: { idTicket },
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (ticket.idTeacher !== idTeacher) {
      throw new ForbiddenException('You did not claim this ticket');
    }

    if (ticket.status === TeacherReviewStatus.COMPLETED) {
      throw new BadRequestException('Cannot unclaim a completed ticket');
    }

    const updatedTicket = await this.databaseService.teacherReviewTicket.update(
      {
        where: { idTicket },
        data: {
          idTeacher: null,
          status: TeacherReviewStatus.PENDING,
          claimedAt: null,
        },
      },
    );

    return {
      message: 'Ticket released successfully',
      data: updatedTicket,
      status: 200,
    };
  }

  /**
   * Teacher submits their score and feedback
   */
  async submitScore(idTeacher: string, idTicket: string, dto: SubmitScoreDto) {
    await this.assertTeacherOrAdmin(idTeacher);

    const ticket = await this.databaseService.teacherReviewTicket.findUnique({
      where: { idTicket },
      include: {
        testResult: true,
      },
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    if (ticket.idTeacher !== idTeacher) {
      throw new ForbiddenException('You did not claim this ticket');
    }

    if (ticket.status === TeacherReviewStatus.COMPLETED) {
      throw new BadRequestException('This ticket has already been scored');
    }

    if (
      ticket.status !== TeacherReviewStatus.CLAIMED &&
      ticket.status !== TeacherReviewStatus.IN_PROGRESS
    ) {
      throw new BadRequestException(
        'Ticket must be claimed before submitting score',
      );
    }

    const hasFeedback = Object.values(dto.feedback).some(
      (value) => typeof value === 'string' && value.trim().length > 0,
    );
    if (!hasFeedback) {
      throw new BadRequestException('Enter at least one feedback comment');
    }

    // Get commission from SystemConfig
    const commissionConfig = await this.systemConfigService.getCommission();
    const commission =
      commissionConfig[ticket.type.toLowerCase() as 'writing' | 'speaking'] ||
      0;

    const [updatedTicket] =
      await this.databaseService.teacherReviewTicket.updateManyAndReturn({
        where: {
          idTicket,
          idTeacher,
          status: {
            in: [TeacherReviewStatus.CLAIMED, TeacherReviewStatus.IN_PROGRESS],
          },
        },
        data: {
          status: TeacherReviewStatus.COMPLETED,
          teacherBandScore: dto.bandScore,
          teacherFeedback: dto.feedback,
          submittedAt: new Date(),
          commissionAmount: commission,
        },
      });
    if (!updatedTicket) {
      throw new BadRequestException(
        'Ticket is no longer available for scoring',
      );
    }

    return {
      message: 'Score submitted successfully',
      data: updatedTicket,
      commission,
      status: 200,
    };
  }

  /**
   * Get ticket details
   */
  async getTicketDetail(idTicket: string, requesterId: string) {
    await this.assertTeacherOrAdmin(requesterId);

    const ticket = await this.databaseService.teacherReviewTicket.findUnique({
      where: { idTicket },
      include: {
        testResult: {
          include: {
            test: {
              include: {
                writingTasks: true,
                speakingTasks: {
                  include: {
                    questions: true,
                  },
                },
              },
            },
            user: {
              select: {
                idUser: true,
                nameUser: true,
                avatar: true,
              },
            },
            writingSubmissions: true,
            speakingSubmissions: true,
          },
        },
        teacher: {
          select: {
            idUser: true,
            nameUser: true,
            email: true,
            avatar: true,
          },
        },
      },
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    // Transform for frontend - include full submissions array for writing tasks
    const writingSubmissions =
      ticket.type === ReviewType.WRITING
        ? ticket.testResult.writingSubmissions?.map((ws) => ({
            idWritingTask: ws.idWritingTask,
            submissionText: ws.submissionText,
          }))
        : undefined;

    const submissionContent =
      ticket.type === ReviewType.WRITING
        ? ticket.testResult.writingSubmissions?.[0]?.submissionText
        : ticket.testResult.speakingSubmissions?.[0]?.audioUrl;

    return {
      message: 'Ticket detail retrieved successfully',
      data: {
        idTicket: ticket.idTicket,
        type: ticket.type,
        status: ticket.status,
        aiBandScore: ticket.aiBandScore,
        aiFeedback: ticket.aiFeedback,
        teacherBandScore: ticket.teacherBandScore,
        teacherFeedback: ticket.teacherFeedback,
        createdAt: ticket.createdAt,
        claimedAt: ticket.claimedAt,
        submittedAt: ticket.submittedAt,
        student: ticket.testResult.user,
        test: ticket.testResult.test,
        testResult: {
          ...ticket.testResult,
          writingSubmissions,
        },
        submissionContent,
        teacher: ticket.teacher,
        commissionAmount: ticket.commissionAmount,
      },
      status: 200,
    };
  }

  /**
   * Get teacher's completed tickets (earnings history)
   */
  async getTeacherCompletedTickets(idTeacher: string, page = 1, limit = 20) {
    await this.assertTeacherOrAdmin(idTeacher);

    const skip = (page - 1) * limit;

    const [tickets, total] = await Promise.all([
      this.databaseService.teacherReviewTicket.findMany({
        where: {
          idTeacher,
          status: TeacherReviewStatus.COMPLETED,
        },
        orderBy: { submittedAt: 'desc' },
        skip,
        take: limit,
        include: {
          testResult: {
            include: {
              test: {
                select: {
                  idTest: true,
                  title: true,
                  testType: true,
                },
              },
              user: {
                select: {
                  idUser: true,
                  nameUser: true,
                },
              },
            },
          },
          teacher: {
            select: {
              idUser: true,
              nameUser: true,
              email: true,
              avatar: true,
            },
          },
        },
      }),
      this.databaseService.teacherReviewTicket.count({
        where: {
          idTeacher,
          status: TeacherReviewStatus.COMPLETED,
        },
      }),
    ]);

    return {
      message: 'Completed tickets retrieved successfully',
      data: tickets,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      status: 200,
    };
  }

  /**
   * Format a Date into Vietnam (UTC+7) YYYY-MM month key.
   */
  private toVietnamMonthKey(dateInput: Date | string | null | undefined): string {
    const raw = dateInput ? new Date(dateInput) : new Date();
    const valid = Number.isNaN(raw.getTime()) ? new Date() : raw;
    const vn = new Date(valid.getTime() + 7 * 60 * 60 * 1000);
    const y = vn.getUTCFullYear();
    const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  /**
   * Build the last N Vietnam calendar months ending at `now`, oldest first.
   */
  private buildRecentMonthKeys(count = 6, now = new Date()): string[] {
    const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const year = vn.getUTCFullYear();
    const monthIndex = vn.getUTCMonth(); // 0-based
    const keys: string[] = [];
    for (let offset = count - 1; offset >= 0; offset -= 1) {
      const d = new Date(Date.UTC(year, monthIndex - offset, 1));
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      keys.push(`${y}-${m}`);
    }
    return keys;
  }

  /**
   * Get teacher's lifetime & monthly earnings analytics
   */
  async getTeacherEarnings(idTeacher: string, month?: string) {
    await this.assertTeacherOrAdmin(idTeacher);

    const [commissionRaw, completedTickets] = await Promise.all([
      typeof this.systemConfigService?.getCommission === 'function'
        ? this.systemConfigService.getCommission().catch(() => null)
        : Promise.resolve(null),
      this.databaseService.teacherReviewTicket.findMany({
        where: {
          idTeacher,
          status: TeacherReviewStatus.COMPLETED,
        },
        orderBy: { submittedAt: 'desc' },
        select: {
          idTicket: true,
          commissionAmount: true,
          submittedAt: true,
          updatedAt: true,
          createdAt: true,
          type: true,
          aiBandScore: true,
          teacherBandScore: true,
          testResult: {
            select: {
              test: { select: { title: true } },
              user: { select: { nameUser: true } },
            },
          },
        },
      }),
    ]);

    const commissionRates = {
      writing: Number(commissionRaw?.writing ?? 50000),
      speaking: Number(commissionRaw?.speaking ?? 40000),
    };

    const currentMonthKey = this.toVietnamMonthKey(new Date());
    const selectedMonth =
      typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month.trim())
        ? month.trim()
        : currentMonthKey;

    const resolveAmount = (ticket: {
      commissionAmount?: number | null;
      type: ReviewType;
    }) => {
      if (
        typeof ticket.commissionAmount === 'number' &&
        Number.isFinite(ticket.commissionAmount)
      ) {
        return ticket.commissionAmount;
      }
      return ticket.type === ReviewType.WRITING
        ? commissionRates.writing
        : commissionRates.speaking;
    };

    type MonthBucket = {
      month: string;
      earnings: number;
      completedCount: number;
      writingCount: number;
      speakingCount: number;
      writingEarnings: number;
      speakingEarnings: number;
    };

    const emptyBucket = (m: string): MonthBucket => ({
      month: m,
      earnings: 0,
      completedCount: 0,
      writingCount: 0,
      speakingCount: 0,
      writingEarnings: 0,
      speakingEarnings: 0,
    });

    const buckets = new Map<string, MonthBucket>();
    const recent6Keys = this.buildRecentMonthKeys(6);
    for (const key of recent6Keys) buckets.set(key, emptyBucket(key));
    if (!buckets.has(selectedMonth)) buckets.set(selectedMonth, emptyBucket(selectedMonth));

    let totalEarnings = 0;
    let writingCount = 0;
    let speakingCount = 0;
    let writingEarnings = 0;
    let speakingEarnings = 0;

    const monthTickets: Array<{
      idTicket: string;
      type: ReviewType;
      studentName: string;
      testTitle: string;
      aiBandScore: number | null;
      teacherBandScore: number | null;
      commissionAmount: number;
      submittedAt: Date | null;
    }> = [];

    for (const ticket of completedTickets) {
      const amount = resolveAmount(ticket);
      const isWriting = ticket.type === ReviewType.WRITING;
      const monthKey = this.toVietnamMonthKey(
        ticket.submittedAt ?? ticket.updatedAt ?? ticket.createdAt,
      );

      totalEarnings += amount;
      if (isWriting) {
        writingCount += 1;
        writingEarnings += amount;
      } else {
        speakingCount += 1;
        speakingEarnings += amount;
      }

      const bucket = buckets.get(monthKey) ?? emptyBucket(monthKey);
      bucket.earnings += amount;
      bucket.completedCount += 1;
      if (isWriting) {
        bucket.writingCount += 1;
        bucket.writingEarnings += amount;
      } else {
        bucket.speakingCount += 1;
        bucket.speakingEarnings += amount;
      }
      buckets.set(monthKey, bucket);

      if (monthKey === selectedMonth) {
        monthTickets.push({
          idTicket: ticket.idTicket,
          type: ticket.type,
          studentName: ticket.testResult?.user?.nameUser || 'Học viên',
          testTitle: ticket.testResult?.test?.title || 'Đề thi IELTS',
          aiBandScore: ticket.aiBandScore ?? null,
          teacherBandScore: ticket.teacherBandScore ?? null,
          commissionAmount: amount,
          submittedAt: ticket.submittedAt ?? ticket.updatedAt ?? null,
        });
      }
    }

    const monthlyTrend = recent6Keys.map((key) => {
      const b = buckets.get(key) ?? emptyBucket(key);
      const [y, m] = key.split('-');
      return {
        ...b,
        label: `T${Number(m)}`,
        fullLabel: `Tháng ${Number(m)}/${y}`,
      };
    });

    const availableMonths = Array.from(buckets.keys()).sort((a, b) =>
      b.localeCompare(a),
    );

    const selectedMonthStats =
      buckets.get(selectedMonth) ?? emptyBucket(selectedMonth);

    return {
      message: 'Earnings retrieved successfully',
      data: {
        totalEarnings,
        completedCount: completedTickets.length,
        writingCount,
        speakingCount,
        writingEarnings,
        speakingEarnings,
        commissionRates,
        selectedMonth,
        currentMonth: currentMonthKey,
        selectedMonthStats,
        monthlyTrend,
        availableMonths,
        monthTickets,
        recentEarnings: completedTickets.slice(0, 10).map((t) => ({
          idTicket: t.idTicket,
          commissionAmount: resolveAmount(t),
          submittedAt: t.submittedAt,
          type: t.type,
        })),
      },
      status: 200,
    };
  }

  /**
   * Check if student already has a pending/claimed ticket for this test result
   */
  async checkExistingTicketForStudent(idTestResult: string, idUser: string) {
    const existingTicket =
      await this.databaseService.teacherReviewTicket.findFirst({
        where: {
          idTestResult,
          idUser,
          status: {
            in: [
              TeacherReviewStatus.PENDING,
              TeacherReviewStatus.CLAIMED,
              TeacherReviewStatus.IN_PROGRESS,
            ],
          },
        },
        select: {
          idTicket: true,
          status: true,
          createdAt: true,
          teacher: { select: { nameUser: true, email: true, idUser: true } },
        },
      });
    return existingTicket;
  }

  /**
   * Returns the latest non-cancelled ticket (including COMPLETED with full
   * teacherBandScore & teacherFeedback) so `/test/review/:id` displays the
   * teacher's score and comments directly on the result screen.
   */
  async getLatestTicketForStudent(idTestResult: string, idUser: string) {
    return this.databaseService.teacherReviewTicket.findFirst({
      where: {
        idTestResult,
        idUser,
        status: {
          in: [
            TeacherReviewStatus.PENDING,
            TeacherReviewStatus.CLAIMED,
            TeacherReviewStatus.IN_PROGRESS,
            TeacherReviewStatus.COMPLETED,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        idTicket: true,
        idTestResult: true,
        type: true,
        status: true,
        aiBandScore: true,
        teacherBandScore: true,
        teacherFeedback: true,
        createdAt: true,
        submittedAt: true,
        updatedAt: true,
        teacher: {
          select: { nameUser: true, email: true, idUser: true, avatar: true },
        },
      },
    });
  }

  /**
   * Get all tickets for a specific student
   */
  async getStudentTickets(
    idUser: string,
    filters?: { status?: TeacherReviewStatus; page?: number; limit?: number },
  ) {
    const { status, page = 1, limit = 20 } = filters || {};
    const skip = (page - 1) * limit;

    const where: any = { idUser };
    if (status) {
      where.status = status;
    }

    const [tickets, total] = await Promise.all([
      this.databaseService.teacherReviewTicket.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          testResult: {
            include: {
              test: { select: { idTest: true, title: true, testType: true } },
            },
          },
          teacher: {
            select: { idUser: true, nameUser: true, email: true, avatar: true },
          },
        },
      }),
      this.databaseService.teacherReviewTicket.count({ where }),
    ]);

    return {
      data: tickets,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Find the teacher with the least tickets (for auto-assign)
   * Returns null if no teachers available
   */
  async findLeastBusyTeacher() {
    const teachers = await this.databaseService.user.findMany({
      where: { role: Role.GIAOVIEN },
      select: {
        idUser: true,
        nameUser: true,
        avatar: true,
        _count: {
          select: {
            teacherReviewTicketsAsTeacher: {
              where: {
                status: {
                  in: [
                    TeacherReviewStatus.CLAIMED,
                    TeacherReviewStatus.IN_PROGRESS,
                  ],
                },
              },
            },
          },
        },
      },
    });

    // Defensive: If no teachers, return null
    if (!teachers || teachers.length === 0) {
      return null;
    }

    // Find teacher with least tickets
    const leastBusy = teachers.reduce(
      (min, t) =>
        t._count.teacherReviewTicketsAsTeacher < min.count
          ? { teacher: t, count: t._count.teacherReviewTicketsAsTeacher }
          : min,
      { teacher: teachers[0], count: Infinity },
    );

    return leastBusy.teacher;
  }

  /**
   * Get all tickets (for admin) with filters and pagination
   */
  async getAllTickets(filters: {
    status?: TeacherReviewStatus;
    type?: ReviewType;
    teacherId?: string;
    page?: number;
    limit?: number;
  }) {
    const { status, type, teacherId, page = 1, limit = 20 } = filters;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (status) where.status = status;
    if (type) where.type = type;
    if (teacherId) where.idTeacher = teacherId;

    const [tickets, total] = await Promise.all([
      this.databaseService.teacherReviewTicket.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          testResult: {
            include: {
              test: { select: { idTest: true, title: true, testType: true } },
              user: { select: { idUser: true, nameUser: true, avatar: true } },
            },
          },
          teacher: {
            select: { idUser: true, nameUser: true, email: true, avatar: true },
          },
        },
      }),
      this.databaseService.teacherReviewTicket.count({ where }),
    ]);

    return {
      data: tickets,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Get statistics for admin dashboard
   */
  async getStats() {
    const [pending, claimed, inProgress, completed, cancelled] =
      await Promise.all([
        this.databaseService.teacherReviewTicket.count({
          where: { status: TeacherReviewStatus.PENDING },
        }),
        this.databaseService.teacherReviewTicket.count({
          where: { status: TeacherReviewStatus.CLAIMED },
        }),
        this.databaseService.teacherReviewTicket.count({
          where: { status: TeacherReviewStatus.IN_PROGRESS },
        }),
        this.databaseService.teacherReviewTicket.count({
          where: { status: TeacherReviewStatus.COMPLETED },
        }),
        this.databaseService.teacherReviewTicket.count({
          where: { status: TeacherReviewStatus.CANCELLED },
        }),
      ]);

    const totalCommission =
      await this.databaseService.teacherReviewTicket.aggregate({
        where: { status: TeacherReviewStatus.COMPLETED },
        _sum: { commissionAmount: true },
      });

    return {
      pending,
      claimed,
      inProgress,
      completed,
      cancelled,
      totalCommission: totalCommission._sum.commissionAmount || 0,
    };
  }

  /**
   * Cancel a ticket (student or admin)
   */
  async cancelTicket(
    idTicket: string,
    requesterId: string,
    requesterRole: Role,
  ) {
    const ticket = await this.databaseService.teacherReviewTicket.findUnique({
      where: { idTicket },
    });

    if (!ticket) {
      throw new NotFoundException('Ticket not found');
    }

    // Only PENDING tickets can be cancelled
    if (ticket.status !== TeacherReviewStatus.PENDING) {
      throw new BadRequestException('Only pending tickets can be cancelled');
    }

    // Student can only cancel their own tickets
    if (requesterRole === Role.USER && ticket.idUser !== requesterId) {
      throw new ForbiddenException('You can only cancel your own tickets');
    }

    const updatedTicket = await this.databaseService.teacherReviewTicket.update(
      {
        where: { idTicket },
        data: { status: TeacherReviewStatus.CANCELLED },
      },
    );

    return {
      message: 'Ticket cancelled successfully',
      data: updatedTicket,
    };
  }

  /**
   * Get teachers with their current workload
   */
  async getTeachersLoad() {
    const teachers = await this.databaseService.user.findMany({
      where: { role: Role.GIAOVIEN },
      select: {
        idUser: true,
        nameUser: true,
        avatar: true,
        _count: {
          select: {
            teacherReviewTicketsAsTeacher: {
              where: {
                status: {
                  in: [
                    TeacherReviewStatus.CLAIMED,
                    TeacherReviewStatus.IN_PROGRESS,
                  ],
                },
              },
            },
          },
        },
      },
    });

    return teachers.map((t) => ({
      idUser: t.idUser,
      nameUser: t.nameUser,
      avatar: t.avatar,
      currentLoad: t._count.teacherReviewTicketsAsTeacher,
    }));
  }

  /**
   * Auto-assign ticket based on assign mode
   */
  private async determineAssignment(): Promise<{
    teacherId: string | null;
    status: TeacherReviewStatus;
  }> {
    const assignMode = await this.systemConfigService.getAssignMode();

    if (assignMode === AssignMode.AUTO) {
      const teacher = await this.findLeastBusyTeacher();
      if (teacher) {
        return {
          teacherId: teacher.idUser,
          status: TeacherReviewStatus.CLAIMED,
        };
      }
    }

    // Fallback to MANUAL mode or no teachers available
    return {
      teacherId: null,
      status: TeacherReviewStatus.PENDING,
    };
  }
}
