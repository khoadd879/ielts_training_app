import { TestService } from './test.service';

describe('student exam questions', () => {
  it('exposes the option count without including answer keys', async () => {
    const questions = [
      {
        questionType: 'MULTIPLE_CHOICE',
        metadata: {
          type: 'MULTIPLE_CHOICE',
          options: [{ text: 'One' }, { text: 'Two' }, { text: 'Three' }],
          correctOptionIndexes: [0, 2],
        },
      },
      {
        questionType: 'DIAGRAM_LABELING',
        metadata: {
          labels: [{ pointLabel: 'A', correctAnswers: ['hidden'] }],
        },
      },
    ];
    const db = {
      test: {
        findUnique: jest.fn()
          .mockResolvedValueOnce({ testType: 'READING' })
          .mockResolvedValueOnce({ parts: [{ questionGroups: [{ questions }] }] }),
      },
    };
    const service = new TestService(db as any, {} as any, {} as any, {} as any);
    const result = await service.getTest('exam');
    const [choice, diagram] = result.data.parts[0].questionGroups[0].questions;
    expect(choice.metadata).toEqual({
      type: 'MULTIPLE_CHOICE',
      options: [{ text: 'One' }, { text: 'Two' }, { text: 'Three' }],
      selectionCount: 2,
    });
    expect(diagram.metadata).toEqual({ labels: [{ pointLabel: 'A' }] });
  });
});
