import { Cache } from 'cache-manager';
import { DatabaseService } from '../../database/database.service';
import { RabbitMQService } from '../../rabbitmq/rabbitmq.service';
import { QuestionTypePerformanceService } from '../question-type-performance/question-type-performance.service';
import { StreakService } from '../streak-service/streak-service.service';
import { UserSpeakingSubmissionService } from '../user-speaking-submission/user-speaking-submission.service';
import { UserWritingSubmissionService } from '../user-writing-submission/user-writing-submission.service';
import { UserTestResultService } from './user-test-result.service';

const body = {
  writingSubmissions: [
    { idWritingTask: 'task-1', submissionText: 'Final task 1' },
    { idWritingTask: 'task-2', submissionText: 'Final task 2' },
  ],
};

function setup() {
  const result = {
    idUser: 'user',
    idTest: 'test',
    status: 'IN_PROGRESS',
    test: { testType: 'WRITING' },
  };
  const tx = {
    userTestResult: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    userWritingSubmission: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest
        .fn()
        .mockResolvedValueOnce({ idWritingSubmission: 'sub-1' })
        .mockResolvedValueOnce({ idWritingSubmission: 'sub-2' }),
      deleteMany: jest.fn(),
    },
  };
  let committed = false;
  const db = {
    $transaction: async (operation: (client: typeof tx) => Promise<void>) => {
      await operation(tx);
      committed = true;
    },
    userDailyTaskCompletion: { upsert: jest.fn() },
    writingTask: {
      findMany: jest.fn().mockResolvedValue([
        { idWritingTask: 'task-1', taskType: 'TASK1' },
        { idWritingTask: 'task-2', taskType: 'TASK2' },
      ]),
    },
    userTestResult: {
      findUnique: jest.fn().mockResolvedValue(result),
      findFirst: jest
        .fn()
        .mockResolvedValueOnce({ writingDraft: body.writingSubmissions })
        .mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const writing = {
    dispatchWritingGrading: jest.fn(async () => {
      expect(committed).toBe(true);
      expect(tx.userWritingSubmission.create).toHaveBeenCalledTimes(2);
    }),
  };
  const rabbit = { publishGradingTrackPerf: jest.fn() };
  const service = new UserTestResultService(
    db as unknown as DatabaseService,
    { updateStreak: jest.fn() } as unknown as StreakService,
    writing as unknown as UserWritingSubmissionService,
    {} as UserSpeakingSubmissionService,
    {} as QuestionTypePerformanceService,
    rabbit as unknown as RabbitMQService,
    { del: jest.fn() } as unknown as Cache,
  );
  return { db, tx, writing, rabbit, service };
}

it('round-trips a draft scoped to an open, owned attempt without dispatching grading', async () => {
  const { db, service, writing, rabbit } = setup();
  await expect(
    service.saveWritingDraft('attempt', 'user', body),
  ).resolves.toEqual({ saved: true });
  expect(db.userTestResult.updateMany).toHaveBeenCalledWith({
    where: {
      idTestResult: 'attempt',
      idUser: 'user',
      status: 'IN_PROGRESS',
      test: { testType: 'WRITING' },
    },
    data: { writingDraft: body.writingSubmissions },
  });
  await expect(service.getWritingDraft('attempt', 'user')).resolves.toEqual(
    body,
  );
  expect(writing.dispatchWritingGrading).not.toHaveBeenCalled();
  expect(rabbit.publishGradingTrackPerf).not.toHaveBeenCalled();
});

it('commits both final tasks with distinct revisions before dispatching grading', async () => {
  const { db, tx, service, writing } = setup();
  await expect(
    service.finishTestWriting('attempt', 'user', body),
  ).resolves.toMatchObject({
    data: { submissionsCount: 2 },
  });
  expect(writing.dispatchWritingGrading).toHaveBeenCalledTimes(1);
  expect(db.userTestResult.updateMany).not.toHaveBeenCalled();
  const queued = tx.userWritingSubmission.create.mock.calls.map(
    ([entry]) => entry.data,
  );
  expect(queued).toEqual(
    body.writingSubmissions.map((item) =>
      expect.objectContaining({
        ...item,
        gradingDispatchPending: true,
        gradingRevision: expect.any(String),
      }),
    ),
  );
  expect(queued[0].gradingRevision).not.toBe(queued[1].gradingRevision);
});

it('does not create more jobs when another request already finalized the attempt', async () => {
  const { tx, service, writing } = setup();
  tx.userTestResult.updateMany.mockResolvedValueOnce({ count: 0 });
  await expect(
    service.finishTestWriting('attempt', 'user', body),
  ).rejects.toThrow('not in progress');
  expect(tx.userWritingSubmission.create).not.toHaveBeenCalled();
  expect(writing.dispatchWritingGrading).not.toHaveBeenCalled();
});
