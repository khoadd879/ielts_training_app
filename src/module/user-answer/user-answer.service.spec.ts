import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UserAnswerService } from './user-answer.service';

describe('Reading and Listening draft answers', () => {
  const findUnique = jest.fn();
  const updateMany = jest.fn();
  const findMany = jest.fn();
  const upsert = jest.fn();
  const deleteMany = jest.fn();
  const db = {
    userTestResult: { findUnique, updateMany },
    question: { findMany },
    userAnswer: { upsert, deleteMany },
    $transaction: (callback) => callback(db),
  };
  const service = new UserAnswerService(db as any);
  const answer = {
    idQuestion: 'question',
    answerType: 'MULTIPLE_CHOICE' as const,
    answerPayload: { type: 'MULTIPLE_CHOICE', selectedIndexes: [0, 2] },
  };

  beforeEach(() => {
    jest.resetAllMocks();
    findUnique.mockResolvedValue({ idTest: 'exam', status: 'IN_PROGRESS' });
    updateMany.mockResolvedValue({ count: 1 });
    findMany.mockResolvedValue([{ idQuestion: 'question', questionType: 'MULTIPLE_CHOICE' }]);
  });

  it('reads an owned in-progress draft, keeping the full selection', async () => {
    const attempt = { startedAt: new Date(), userAnswers: [answer] };
    findUnique.mockResolvedValue(attempt);
    await expect(service.getProgress('owner', 'attempt')).resolves.toEqual({ data: attempt });
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { idUser: 'owner', idTestResult: 'attempt', status: 'IN_PROGRESS' },
    }));
  });

  it('returns 404 on foreign draft reads and writes', async () => {
    findUnique.mockResolvedValue(null);
    await expect(service.getProgress('other', 'attempt')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.saveProgress('other', 'attempt', { answers: [answer] }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('does not write a question outside the attempt exam', async () => {
    findMany.mockResolvedValue([]);
    await expect(service.saveProgress('owner', 'attempt', { answers: [answer] }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { idQuestion: { in: ['question'] }, part: { idTest: 'exam' } },
    }));
    expect(upsert).not.toHaveBeenCalled();
  });

  it('prevents a late draft from replacing finalized answers', async () => {
    updateMany.mockResolvedValue({ count: 0 });
    await expect(service.saveProgress('owner', 'attempt', { answers: [answer], replace: true }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { idUser: 'owner', idTestResult: 'attempt', status: 'IN_PROGRESS' },
    }));
    expect(upsert).not.toHaveBeenCalled();
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('removes answers when the user clears the entire draft', async () => {
    findMany.mockResolvedValue([]);
    await expect(service.saveProgress('owner', 'attempt', { answers: [], replace: true }))
      .resolves.toMatchObject({ count: 0 });
    expect(deleteMany).toHaveBeenCalledWith({
      where: { idUser: 'owner', idTestResult: 'attempt', idQuestion: { notIn: [] } },
    });
  });
});
