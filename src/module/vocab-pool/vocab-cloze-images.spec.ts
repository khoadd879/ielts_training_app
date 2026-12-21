import { VocabType } from '@prisma/client';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { ClozeService } from '../cloze/cloze.service';
import { DatabaseService } from '../../database/database.service';

describe('Vocabulary & Cloze imageUrl propagation', () => {
  it('VocabularyService.findAllByIdUser resolves effective imageUrl from user vocab or sourceSeed fallback', async () => {
    const db = {
      vocabulary: {
        findMany: jest.fn().mockResolvedValue([
          {
            idVocab: 'v1',
            word: 'glacier',
            imageUrl: null,
            sourceSeed: { imageUrl: 'https://cdn.example.com/glacier.jpg' },
          },
          {
            idVocab: 'v2',
            word: 'custom',
            imageUrl: 'https://cdn.example.com/custom-user.jpg',
            sourceSeed: { imageUrl: 'https://cdn.example.com/seed-old.jpg' },
          },
        ]),
        count: jest.fn().mockResolvedValue(2),
      },
      $transaction: jest.fn((ops: Promise<any>[]) => Promise.all(ops)),
    };

    const service = new VocabularyService(
      db as unknown as DatabaseService,
      { get: jest.fn(), set: jest.fn(), del: jest.fn() } as any,
      {} as any,
    );

    const res = await service.findAllByIdUser('u1', { page: 1, limit: 20, skip: 0 });
    expect(res.data[0].imageUrl).toBe('https://cdn.example.com/glacier.jpg');
    expect(res.data[1].imageUrl).toBe('https://cdn.example.com/custom-user.jpg');
  });

  it('VocabularyService.getDailySessionWords exposes imageUrl from VocabSeed and due Vocabulary', async () => {
    const db = {
      vocabulary: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            {
              idVocab: 'v-due',
              word: 'forest',
              phonetic: '/ˈfɒrɪst/',
              meaning: 'khu rừng',
              VocabType: VocabType.NOUN,
              example: null,
              imageUrl: null,
              sourceSeed: { imageUrl: 'https://cdn.example.com/forest.jpg' },
              createdAt: new Date(),
              mastery: { nextReviewAt: new Date(0) },
            },
          ])
          .mockResolvedValueOnce([{ word: 'forest' }]),
      },
      vocabSeed: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            {
              idSeed: 's-new',
              word: 'volcano',
              phonetic: '/vɒlˈkeɪnəʊ/',
              meaning: 'núi lửa',
              VocabType: VocabType.NOUN,
              example: 'The volcano erupted.',
              imageUrl: 'https://cdn.example.com/volcano.jpg',
            },
          ])
          .mockResolvedValueOnce([]),
      },
    };

    const service = new VocabularyService(
      db as unknown as DatabaseService,
      { get: jest.fn(), set: jest.fn(), del: jest.fn() } as any,
      {} as any,
    );

    const res = await service.getDailySessionWords({ idUser: 'u1', quota: 5 });
    const byWord = Object.fromEntries(res.words.map((w: any) => [w.word, w]));
    expect(byWord.forest.imageUrl).toBe('https://cdn.example.com/forest.jpg');
    expect(byWord.volcano.imageUrl).toBe('https://cdn.example.com/volcano.jpg');
  });

  it('ClozeService.startAttempt returns wordBankItems with imageUrl without leaking onto blanks', async () => {
    const db = {
      clozePassage: {
        findUnique: jest.fn().mockResolvedValue({
          idClozePassage: 'p1',
          passageText: 'The ___ erupted near the ___.',
          isActive: true,
          blanks: [
            {
              idClozeBlank: 'b1',
              position: 1,
              correctAnswer: 'volcano',
              vocabSeed: {
                word: 'volcano',
                imageUrl: 'https://cdn.example.com/volcano.jpg',
              },
            },
            {
              idClozeBlank: 'b2',
              position: 2,
              correctAnswer: 'glacier',
              vocabSeed: {
                word: 'glacier',
                imageUrl: 'https://cdn.example.com/glacier.jpg',
              },
            },
          ],
        }),
      },
      clozeAttempt: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          idClozeAttempt: 'a1',
          totalBlanks: 2,
        }),
      },
      $queryRaw: jest.fn(),
      $transaction: jest.fn((cb: any) => cb(db)),
    };

    const service = new ClozeService(
      db as unknown as DatabaseService,
      { applySm2ForSeed: jest.fn() } as any,
    );

    const res = await service.startAttempt('u1', 'p1');
    expect(res.blanks).toEqual([
      { idClozeBlank: 'b1', position: 1 },
      { idClozeBlank: 'b2', position: 2 },
    ]);
    expect(res.wordBankItems).toHaveLength(2);
    expect(res.wordBankItems.map((i: any) => i.word)).toEqual(res.wordBank);
    const map = Object.fromEntries(res.wordBankItems.map((i: any) => [i.word, i.imageUrl]));
    expect(map.volcano).toBe('https://cdn.example.com/volcano.jpg');
    expect(map.glacier).toBe('https://cdn.example.com/glacier.jpg');
  });

  it('ClozeService.submitAttempt includes vocabSeed.imageUrl in each result row', async () => {
    const db = {
      clozeAttempt: {
        findUnique: jest.fn().mockResolvedValue({
          idClozeAttempt: 'a1',
          idUser: 'u1',
          totalBlanks: 1,
          finishedAt: null,
          passage: {
            blanks: [
              {
                idClozeBlank: 'b1',
                position: 1,
                idVocabSeed: 's1',
                correctAnswer: 'volcano',
                vocabSeed: {
                  word: 'volcano',
                  meaning: 'núi lửa',
                  imageUrl: 'https://cdn.example.com/volcano.jpg',
                },
              },
            ],
          },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      clozeBlankResult: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn((cb: any) => cb(db)),
    };

    const service = new ClozeService(
      db as unknown as DatabaseService,
      { applySm2ForSeed: jest.fn().mockResolvedValue(undefined) } as any,
    );

    const res = await service.submitAttempt('a1', 'u1', {
      answers: [{ idClozeBlank: 'b1', userAnswer: 'volcano' }],
    });

    expect(res.results[0]).toEqual(
      expect.objectContaining({
        idClozeBlank: 'b1',
        correctAnswer: 'volcano',
        meaning: 'núi lửa',
        imageUrl: 'https://cdn.example.com/volcano.jpg',
      }),
    );
  });
});
