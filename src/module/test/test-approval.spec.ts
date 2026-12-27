import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Role, TestApprovalStatus, TestType } from '@prisma/client';
import { TestService } from './test.service';
import { DatabaseService } from 'src/database/database.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { UsersService } from '../users/users.service';
import { AuditLogService } from '../audit-log/audit-log.service';

describe('TestService — Admin-only authoring & 4-eyes cross-admin approval', () => {
  const txMock = {
    test: {
      create: jest.fn(),
    },
  };
  const db = {
    user: {
      findUnique: jest.fn(),
    },
    test: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    userTestResult: {
      groupBy: jest.fn(),
    },
    $transactionWithRetry: jest.fn((cb: any) => cb(txMock)),
  };
  const auditLog = {
    createEntry: jest.fn(),
  };
  const cache = { get: jest.fn(), set: jest.fn(), del: jest.fn() };
  let service: TestService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.$transactionWithRetry.mockImplementation((cb: any) => cb(txMock));
    db.userTestResult.groupBy.mockResolvedValue([]);
    service = new TestService(
      db as unknown as DatabaseService,
      {} as CloudinaryService,
      {} as UsersService,
      cache as any,
      auditLog as unknown as AuditLogService,
    );
  });

  it('createTest ignores spoofed DTO idUser, uses authenticated actorId, and sets DRAFT', async () => {
    db.user.findUnique.mockResolvedValue({ idUser: 'admin-1', role: Role.ADMIN });
    txMock.test.create.mockImplementation(({ data }: any) => Promise.resolve({ idTest: 't1', ...data }));

    const res = await service.createTest(
      {
        idUser: 'victim-admin-2',
        testType: TestType.READING,
        title: 'Test A',
        duration: 3600,
        numberQuestion: 10,
        level: 'Mid' as any,
      } as any,
      undefined,
      undefined,
      'admin-1',
    );

    expect(txMock.test.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          idUser: 'admin-1',
          approvalStatus: TestApprovalStatus.DRAFT,
        }),
      }),
    );
    expect(res.data.approvalStatus).toBe(TestApprovalStatus.DRAFT);
  });

  it('submitForApproval rejects empty test (0 questions/tasks)', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't-empty',
      idUser: 'admin-1',
      title: 'Empty Reading',
      testType: TestType.READING,
      approvalStatus: TestApprovalStatus.DRAFT,
      parts: [{ _count: { questions: 0 } }],
      writingTasks: [],
      speakingTasks: [],
    });

    await expect(
      service.submitForApproval('t-empty', { userId: 'admin-1', role: Role.ADMIN }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('submitForApproval transitions DRAFT to PENDING_APPROVAL and logs audit entry', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't1',
      idUser: 'admin-1',
      title: 'Ready Reading',
      testType: TestType.READING,
      approvalStatus: TestApprovalStatus.DRAFT,
      parts: [{ _count: { questions: 5 } }],
      writingTasks: [],
      speakingTasks: [],
    });
    db.test.update.mockResolvedValue({
      idTest: 't1',
      approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
    });

    const res = await service.submitForApproval('t1', {
      userId: 'admin-1',
      role: Role.ADMIN,
      email: 'admin1@ielts.dev',
    });

    expect(db.test.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { idTest: 't1' },
        data: expect.objectContaining({
          approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
          rejectionReason: null,
        }),
      }),
    );
    expect(auditLog.createEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TEST_SUBMIT_APPROVAL', targetId: 't1' }),
    );
    expect(res.data.approvalStatus).toBe(TestApprovalStatus.PENDING_APPROVAL);
  });

  it('approveTest blocks self-approval with ForbiddenException', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't1',
      idUser: 'admin-1',
      title: 'My Own Test',
      approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
    });

    await expect(
      service.approveTest('t1', { userId: 'admin-1', role: Role.ADMIN }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('approveTest allows a different admin and sets APPROVED + reviewer metadata + audit log', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't1',
      idUser: 'admin-1',
      title: 'Pending Test',
      approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
    });
    db.test.update.mockResolvedValue({
      idTest: 't1',
      approvalStatus: TestApprovalStatus.APPROVED,
      reviewedById: 'admin-2',
    });

    const res = await service.approveTest('t1', {
      userId: 'admin-2',
      role: Role.ADMIN,
      email: 'admin2@ielts.dev',
    });

    expect(db.test.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { idTest: 't1' },
        data: expect.objectContaining({
          approvalStatus: TestApprovalStatus.APPROVED,
          reviewedById: 'admin-2',
          rejectionReason: null,
        }),
      }),
    );
    expect(auditLog.createEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TEST_APPROVE', actorId: 'admin-2', targetId: 't1' }),
    );
    expect(res.data.approvalStatus).toBe(TestApprovalStatus.APPROVED);
  });

  it('rejectTest requires non-empty reason and blocks self-rejection', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't1',
      idUser: 'admin-1',
      title: 'Pending Test',
      approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
    });

    await expect(
      service.rejectTest('t1', { userId: 'admin-1', role: Role.ADMIN }, 'typo'),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.rejectTest('t1', { userId: 'admin-2', role: Role.ADMIN }, '   '),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejectTest transitions PENDING_APPROVAL to REJECTED with reason and logs audit', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't1',
      idUser: 'admin-1',
      title: 'Pending Test',
      approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
    });
    db.test.update.mockResolvedValue({
      idTest: 't1',
      approvalStatus: TestApprovalStatus.REJECTED,
      reviewedById: 'admin-2',
      rejectionReason: 'Missing audio track for Part 2',
    });

    const res = await service.rejectTest(
      't1',
      { userId: 'admin-2', role: Role.ADMIN },
      'Missing audio track for Part 2',
    );

    expect(res.data.approvalStatus).toBe(TestApprovalStatus.REJECTED);
    expect(auditLog.createEntry).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'TEST_REJECT', actorId: 'admin-2', targetId: 't1' }),
    );
  });

  it('update on an APPROVED test resets approvalStatus back to DRAFT and clears review metadata', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't-approved',
      idUser: 'admin-1',
      approvalStatus: TestApprovalStatus.APPROVED,
    });
    db.user.findUnique.mockResolvedValue({ idUser: 'admin-1', role: Role.ADMIN });
    db.test.update.mockImplementation(({ data }: any) =>
      Promise.resolve({ idTest: 't-approved', ...data }),
    );

    const res = await service.update(
      't-approved',
      {
        testType: TestType.READING,
        title: 'Edited Approved Test',
        duration: 3600,
        numberQuestion: 20,
        level: 'Mid' as any,
      } as any,
      undefined,
      undefined,
      'admin-1',
    );

    expect(db.test.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { idTest: 't-approved' },
        data: expect.objectContaining({
          approvalStatus: TestApprovalStatus.DRAFT,
          lastModifiedById: 'admin-1',
          submittedById: null,
          reviewedById: null,
          reviewedAt: null,
          rejectionReason: null,
        }),
      }),
    );
    expect(res.data.approvalStatus).toBe(TestApprovalStatus.DRAFT);
  });

  it('blocks an admin from self-approving or self-rejecting a test they edited (even if created by another admin)', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't-edited-by-admin2',
      idUser: 'admin-1',
      lastModifiedById: 'admin-2',
      submittedById: 'admin-2',
      approvalStatus: TestApprovalStatus.PENDING_APPROVAL,
    });

    await expect(
      service.approveTest('t-edited-by-admin2', {
        userId: 'admin-2',
        role: Role.ADMIN,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);

    await expect(
      service.rejectTest(
        't-edited-by-admin2',
        { userId: 'admin-2', role: Role.ADMIN },
        'self reject attempt',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Meanwhile original creator admin-1 CAN approve admin-2's edited version
    db.test.update.mockResolvedValue({
      idTest: 't-edited-by-admin2',
      approvalStatus: TestApprovalStatus.APPROVED,
      reviewedById: 'admin-1',
    });
    const res = await service.approveTest('t-edited-by-admin2', {
      userId: 'admin-1',
      role: Role.ADMIN,
    });
    expect(res.data.approvalStatus).toBe(TestApprovalStatus.APPROVED);
  });

  it('blocks admin-1 from submitting edits made by admin-2 on their behalf', async () => {
    db.test.findUnique.mockResolvedValue({
      idTest: 't-edited-by-admin2',
      idUser: 'admin-1',
      lastModifiedById: 'admin-2',
      title: 'Edited Reading',
      testType: TestType.READING,
      approvalStatus: TestApprovalStatus.DRAFT,
      parts: [{ _count: { questions: 5 } }],
      writingTasks: [],
      speakingTasks: [],
    });

    await expect(
      service.submitForApproval('t-edited-by-admin2', {
        userId: 'admin-1',
        role: Role.ADMIN,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
