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
});
