import {
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import {
  Role,
  TeacherReviewStatus,
  TestApprovalStatus,
  TestStatus,
} from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';

export type NotificationType =
  | 'TEST_RESULT'
  | 'TEACHER_REVIEW_COMPLETED'
  | 'PENDING_REVIEW'
  | 'PENDING_MODERATION'
  | 'PENDING_TEST_APPROVAL';

export type NotificationItem = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  href: string;
  createdAt: string;
};

export type NotificationsResponse = {
  unreadCount: number;
  items: NotificationItem[];
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(private readonly prisma: DatabaseService) {}

  async getForUser(userId: string, role: Role): Promise<NotificationsResponse> {
    try {
      if (role === Role.GIAOVIEN || role === Role.ADMIN) {
        return this.getForTeacherOrAdmin(userId, role);
      }
      return this.getForStudent(userId);
    } catch (error) {
      this.handleError(error, 'load notifications');
    }
  }

  private async getForStudent(userId: string): Promise<NotificationsResponse> {
    const since = new Date(Date.now() - SEVEN_DAYS_MS);
    const [completedTickets, results] = await Promise.all([
      this.prisma.teacherReviewTicket.findMany({
        where: {
          idUser: userId,
          status: TeacherReviewStatus.COMPLETED,
          updatedAt: { gte: since },
        },
        orderBy: { updatedAt: 'desc' },
        take: 10,
        include: {
          teacher: { select: { nameUser: true } },
          testResult: {
            select: {
              idTestResult: true,
              test: { select: { title: true, testType: true } },
            },
          },
        },
      }),
      this.prisma.userTestResult.findMany({
        where: {
          idUser: userId,
          status: TestStatus.FINISHED,
          finishedAt: { gte: since },
        },
        orderBy: { finishedAt: 'desc' },
        take: 10,
        select: {
          idTestResult: true,
          bandScore: true,
          finishedAt: true,
          test: {
            select: {
              title: true,
              testType: true,
            },
          },
        },
      }),
    ]);

    const ticketItems: NotificationItem[] = completedTickets.map((t) => {
      const testTitle = t.testResult?.test?.title ?? `Bài ${t.type}`;
      const teacherName = t.teacher?.nameUser ? `GV ${t.teacher.nameUser}` : 'Giáo viên';
      const bandLabel =
        typeof t.teacherBandScore === 'number'
          ? `Band ${t.teacherBandScore.toFixed(1)}`
          : 'Đã có nhận xét';
      return {
        id: `teacher-review-${t.idTicket}`,
        type: 'TEACHER_REVIEW_COMPLETED',
        title: `Giáo viên đã chấm bài ${t.type}`,
        message: `${testTitle} — ${teacherName} chấm ${bandLabel}`,
        href: `/test/review/${t.idTestResult}?view=teacher`,
        createdAt: (t.submittedAt ?? t.updatedAt ?? new Date()).toISOString(),
      };
    });

    const resultItems: NotificationItem[] = results.map((r) => ({
      id: `result-${r.idTestResult}`,
      type: 'TEST_RESULT',
      title: `Bài ${r.test?.testType ?? ''} đã hoàn thành`,
      message: `${r.test?.title ?? 'Bài thi'} — Band ${r.bandScore?.toFixed?.(1) ?? r.bandScore ?? '-'}`,
      href: `/test/review/${r.idTestResult}`,
      createdAt: (r.finishedAt ?? new Date()).toISOString(),
    }));

    const items = [...ticketItems, ...resultItems]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 15);

    return { unreadCount: items.length, items };
  }

  private async getForTeacherOrAdmin(
    userId: string,
    role: Role,
  ): Promise<NotificationsResponse> {
    const [tickets, pendingTests] = await Promise.all([
      this.prisma.teacherReviewTicket.findMany({
        where: { status: TeacherReviewStatus.PENDING },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          testResult: {
            include: {
              test: { select: { title: true, testType: true } },
              user: { select: { nameUser: true } },
            },
          },
        },
      }),
      role === Role.ADMIN && this.prisma.test?.findMany
        ? this.prisma.test.findMany({
            where: {
              approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
              NOT: {
                OR: [
                  { submittedById: userId },
                  { lastModifiedById: userId },
                  {
                    AND: [
                      { submittedById: null },
                      { lastModifiedById: null },
                      { idUser: userId },
                    ],
                  },
                ],
              },
            },
            orderBy: { submittedAt: 'desc' },
            take: 10,
            select: {
              idTest: true,
              title: true,
              testType: true,
              submittedAt: true,
              updatedAt: true,
              user: { select: { nameUser: true } },
              lastModifiedBy: { select: { nameUser: true } },
              submittedBy: { select: { nameUser: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const ticketItems: NotificationItem[] = tickets.map((t) => {
      const type = t.testResult?.test?.testType ?? 'WRITING';
      const student = t.testResult?.user?.nameUser ?? 'Học viên';
      const testName = t.testResult?.test?.title ?? `Bài ${type}`;
      const href =
        role === Role.ADMIN
          ? '/admin/teacher-review'
          : '/teacher/teacher-review';
      return {
        id: `ticket-${t.idTicket}`,
        type: 'PENDING_REVIEW',
        title: `Yêu cầu chấm ${type} mới`,
        message: `${student} — ${testName}`,
        href,
        createdAt: (t.createdAt ?? new Date()).toISOString(),
      };
    });

    const approvalItems: NotificationItem[] = pendingTests.map((t) => {
      const submitter =
        t.submittedBy?.nameUser ??
        t.lastModifiedBy?.nameUser ??
        t.user?.nameUser ??
        'Admin';
      return {
        id: `test-approval-${t.idTest}`,
        type: 'PENDING_TEST_APPROVAL' as const,
        title: `Đề ${t.testType} chờ bạn phê duyệt`,
        message: `${t.title} — gửi duyệt bởi ${submitter}`,
        href: '/admin/testManager?status=PENDING_APPROVAL',
        createdAt: (t.submittedAt ?? t.updatedAt ?? new Date()).toISOString(),
      };
    });

    const items = [...approvalItems, ...ticketItems]
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )
      .slice(0, 15);

    return { unreadCount: items.length, items };
  }

  private handleError(error: unknown, operation: string): never {
    if (error instanceof HttpException) {
      throw error;
    }
    this.logger.error(`Failed to ${operation}`, error as any);
    throw new InternalServerErrorException(
      `An error occurred while trying to ${operation}`,
    );
  }
}
