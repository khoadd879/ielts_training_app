import { ForbiddenException } from '@nestjs/common';
import { Role, TestApprovalStatus, TestType } from '@prisma/client';
import { TestService } from './test.service';
import { DatabaseService } from 'src/database/database.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { UsersService } from '../users/users.service';
import { NotificationsService } from '../notifications/notifications.service';

describe('Test approval visibility & reviewer notifications', () => {
  it('TestService.findAll always filters to approvalStatus = APPROVED', async () => {
    const db = {
      test: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
      userTestResult: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    const service = new TestService(
      db as unknown as DatabaseService,
      {} as CloudinaryService,
      {} as UsersService,
      { get: jest.fn(), set: jest.fn(), del: jest.fn() } as any,
    );

    await service.findAll({ page: 1, limit: 20, skip: 0 });

    expect(db.test.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          approvalStatus: TestApprovalStatus.APPROVED,
        }),
      }),
    );
  });

  it('TestService.getTest blocks non-ADMIN users from accessing unapproved tests, allows ADMIN', async () => {
    const db = {
      test: {
        findUnique: jest.fn().mockResolvedValue({
          idTest: 't-draft',
          testType: TestType.WRITING,
          approvalStatus: TestApprovalStatus.DRAFT,
          writingTasks: [],
        }),
      },
    };
    const service = new TestService(
      db as unknown as DatabaseService,
      {} as CloudinaryService,
      {} as UsersService,
      { get: jest.fn(), set: jest.fn(), del: jest.fn() } as any,
    );

    await expect(service.getTest('t-draft', Role.USER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.getTest('t-draft', Role.GIAOVIEN)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    const adminRes = await service.getTest('t-draft', Role.ADMIN);
    expect(adminRes.status).toBe(200);
  });

  it('NotificationsService notifies ADMIN of PENDING_APPROVAL tests created by OTHER admins only', async () => {
    const prisma = {
      teacherReviewTicket: { findMany: jest.fn().mockResolvedValue([]) },
      forumPost: { findMany: jest.fn().mockResolvedValue([]) },
      test: {
        findMany: jest.fn().mockResolvedValue([
          {
            idTest: 't-pending-1',
            title: 'Listening Test New',
            testType: TestType.LISTENING,
            submittedAt: new Date('2026-12-21T10:00:00Z'),
            updatedAt: new Date('2026-12-21T10:00:00Z'),
            user: { nameUser: 'Admin A' },
          },
        ]),
      },
    };

    const service = new NotificationsService(prisma as unknown as DatabaseService);
    const res = await service.getForUser('admin-b', Role.ADMIN);

    expect(prisma.test.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
          NOT: {
            OR: [
              { submittedById: 'admin-b' },
              { lastModifiedById: 'admin-b' },
              {
                AND: [
                  { submittedById: null },
                  { lastModifiedById: null },
                  { idUser: 'admin-b' },
                ],
              },
            ],
          },
        }),
      }),
    );
    expect(res.items.some((i) => i.type === 'PENDING_TEST_APPROVAL')).toBe(true);
  });
});
