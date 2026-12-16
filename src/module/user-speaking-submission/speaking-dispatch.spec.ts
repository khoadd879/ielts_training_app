import { UserSpeakingSubmissionService } from './user-speaking-submission.service';

describe('Speaking grading dispatch', () => {
  it('leaves a job pending when RabbitMQ rejects it and clears it after confirmation on retry', async () => {
    let pending = true;
    const submission = {
      idSpeakingSubmission: 'submission',
      idUser: 'learner',
      audioUrl: 'https://example.com/recording.wav',
      gradingRevision: 'current-revision',
      speakingTask: { title: 'Task', part: 'PART1', questions: [] },
    };
    const update = jest.fn(async () => { pending = false; });
    const tx = {
      $queryRaw: jest.fn(async () => pending ? [{ idSpeakingSubmission: 'submission' }] : []),
      userSpeakingSubmission: {
        findUniqueOrThrow: jest.fn().mockResolvedValue(submission),
        update,
      },
    };
    const database = {
      $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
    };
    const publishGradingSpeakConfirmed = jest.fn()
      .mockRejectedValueOnce(new Error('Broker offline')).mockResolvedValueOnce(undefined);
    const service = new UserSpeakingSubmissionService(
      {} as never, database as never, { publishGradingSpeakConfirmed } as never,
    );

    await service.dispatchPendingSpeakingGrading();
    expect(update).not.toHaveBeenCalled();
    await service.dispatchPendingSpeakingGrading();
    expect(publishGradingSpeakConfirmed).toHaveBeenLastCalledWith(expect.objectContaining({
      submissionId: 'submission', gradingRevision: 'current-revision',
    }));
    expect(update).toHaveBeenCalledTimes(1);
  });
});
