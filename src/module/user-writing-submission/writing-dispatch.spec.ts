import { DatabaseService } from '../../database/database.service';
import { RabbitMQService } from '../../rabbitmq/rabbitmq.service';
import { UserWritingSubmissionService } from './user-writing-submission.service';

it('keeps final grading pending during a broker outage and clears it after confirmation', async () => {
  let pending = true;
  const tx = {
    $queryRaw: jest.fn(async () =>
      pending ? [{ idWritingSubmission: 'submission' }] : [],
    ),
    userWritingSubmission: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        idWritingSubmission: 'submission',
        idUser: 'user',
        submissionText: 'Final essay',
        writingTask: {
          taskType: 'TASK1',
          title: 'Question',
          instructions: 'Describe the supplied table.',
        },
        gradingRevision: 'revision',
      }),
      update: jest.fn(async () => {
        pending = false;
      }),
    },
  };
  const db = {
    $transaction: (operation: (client: typeof tx) => Promise<boolean>) =>
      operation(tx),
  };
  const rabbit = {
    publishGradingWriteConfirmed: jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined),
  };
  const service = new UserWritingSubmissionService(
    db as unknown as DatabaseService,
    rabbit as unknown as RabbitMQService,
  );

  await service.dispatchWritingGrading('attempt');
  expect(pending).toBe(true);
  expect(tx.userWritingSubmission.update).not.toHaveBeenCalled();

  await service.dispatchPendingWritingGrading();
  expect(rabbit.publishGradingWriteConfirmed).toHaveBeenLastCalledWith(
    expect.objectContaining({
      submissionText: 'Final essay',
      type: 'TASK1',
      prompt: 'Describe the supplied table.',
      gradingRevision: 'revision',
    }),
  );
  expect(tx.userWritingSubmission.update).toHaveBeenCalledWith({
    where: { idWritingSubmission: 'submission' },
    data: { gradingDispatchPending: false },
  });
  expect(pending).toBe(false);
});

it('skips opening an interactive transaction when no pending writing submissions exist', async () => {
  const $transaction = jest.fn();
  const findFirst = jest.fn().mockResolvedValue(null);
  const service = new UserWritingSubmissionService(
    { userWritingSubmission: { findFirst }, $transaction } as unknown as DatabaseService,
    { publishGradingWriteConfirmed: jest.fn() } as unknown as RabbitMQService,
  );

  await service.dispatchPendingWritingGrading();
  expect(findFirst).toHaveBeenCalledTimes(1);
  expect($transaction).not.toHaveBeenCalled();
});
