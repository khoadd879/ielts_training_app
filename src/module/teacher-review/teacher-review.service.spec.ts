import { Role, TeacherReviewStatus } from '@prisma/client';
import { TeacherReviewService } from './teacher-review.service';

describe('TeacherReviewService scoring', () => {
  const idTeacher = 'teacher-1';
  const idTicket = 'ticket-1';
  let db;
  let service: TeacherReviewService;

  beforeEach(() => {
    db = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ role: Role.GIAOVIEN }),
      },
      teacherReviewTicket: {
        findUnique: jest.fn().mockResolvedValue({
          idTeacher,
          type: 'WRITING',
          status: TeacherReviewStatus.CLAIMED,
        }),
        update: jest.fn(),
        updateManyAndReturn: jest.fn(),
      },
    };
    const configuration = {
      getCommission: jest
        .fn()
        .mockResolvedValue({ writing: 50000, speaking: 50000 }),
    };
    service = new TeacherReviewService(db, configuration as never);
  });

  it.each([{}, { generalFeedback: '    ' }])(
    'does not submit empty feedback %j',
    async (feedback) => {
      await expect(
        service.submitScore(idTeacher, idTicket, { bandScore: 7, feedback }),
      ).rejects.toThrow();
      expect(db.teacherReviewTicket.update).not.toHaveBeenCalled();
      expect(db.teacherReviewTicket.updateManyAndReturn).not.toHaveBeenCalled();
    },
  );

  it('persists the provided rubric and band using an ownership and status guard', async () => {
    const feedback = {
      taskResponse: 'Develop the examples.',
      generalFeedback: 'Useful evidence.',
    };
    db.teacherReviewTicket.updateManyAndReturn.mockResolvedValue([
      { idTicket },
    ]);

    await expect(
      service.submitScore(idTeacher, idTicket, { bandScore: 7.5, feedback }),
    ).resolves.toMatchObject({
      status: 200,
      data: { idTicket },
    });
    expect(db.teacherReviewTicket.updateManyAndReturn).toHaveBeenCalledWith({
      where: {
        idTicket,
        idTeacher,
        status: {
          in: [TeacherReviewStatus.CLAIMED, TeacherReviewStatus.IN_PROGRESS],
        },
      },
      data: expect.objectContaining({
        status: TeacherReviewStatus.COMPLETED,
        teacherBandScore: 7.5,
        teacherFeedback: feedback,
        commissionAmount: 50000,
      }),
    });
  });

  it('rejects an update if the ticket changed while it was being scored', async () => {
    db.teacherReviewTicket.updateManyAndReturn.mockResolvedValue([]);
    await expect(
      service.submitScore(idTeacher, idTicket, {
        bandScore: 7.5,
        feedback: { generalFeedback: 'Useful evidence.' },
      }),
    ).rejects.toThrow();
  });

  it('computes lifetime totals, Vietnam-timezone monthly filter, 6-month trend, and ticket details in getTeacherEarnings', async () => {
    db.teacherReviewTicket.findMany = jest.fn().mockResolvedValue([
      {
        idTicket: 't-dec-1',
        type: 'WRITING',
        commissionAmount: 50000,
        submittedAt: new Date('2026-12-10T08:00:00Z'),
        updatedAt: new Date('2026-12-10T08:00:00Z'),
        createdAt: new Date('2026-12-09T08:00:00Z'),
        aiBandScore: 6.5,
        teacherBandScore: 7.0,
        testResult: { test: { title: 'Cambridge 18 Writing' }, user: { nameUser: 'An' } },
      },
      {
        // UTC Nov 30 18:00 = Vietnam Dec 1 01:00 -> belongs to 2026-12!
        idTicket: 't-dec-2',
        type: 'SPEAKING',
        commissionAmount: null, // fallback to commissionRates.speaking (50000 in mock)
        submittedAt: new Date('2026-11-30T18:00:00Z'),
        updatedAt: new Date('2026-11-30T18:00:00Z'),
        createdAt: new Date('2026-11-30T17:00:00Z'),
        aiBandScore: 6.0,
        teacherBandScore: 6.5,
        testResult: { test: { title: 'Speaking Part 2' }, user: { nameUser: 'Binh' } },
      },
      {
        idTicket: 't-nov-1',
        type: 'WRITING',
        commissionAmount: 50000,
        submittedAt: new Date('2026-11-15T05:00:00Z'),
        updatedAt: new Date('2026-11-15T05:00:00Z'),
        createdAt: new Date('2026-11-14T05:00:00Z'),
        aiBandScore: 5.5,
        teacherBandScore: 6.0,
        testResult: { test: { title: 'Writing Task 1' }, user: { nameUser: 'Chi' } },
      },
    ]);

    const res = await service.getTeacherEarnings(idTeacher, '2026-12');
    expect(res.status).toBe(200);
    expect(res.data.totalEarnings).toBe(150000);
    expect(res.data.completedCount).toBe(3);
    expect(res.data.selectedMonth).toBe('2026-12');
    expect(res.data.selectedMonthStats).toMatchObject({
      month: '2026-12',
      earnings: 100000,
      completedCount: 2,
      writingCount: 1,
      speakingCount: 1,
    });
    expect(res.data.monthTickets).toHaveLength(2);
    expect(res.data.monthTickets[0]).toMatchObject({
      idTicket: 't-dec-1',
      studentName: 'An',
      commissionAmount: 50000,
    });
    expect(res.data.monthlyTrend).toHaveLength(6);
    expect(res.data.availableMonths).toContain('2026-11');
    expect(res.data.availableMonths).toContain('2026-12');
  });
});
