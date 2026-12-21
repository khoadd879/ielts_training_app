import { Test } from '@nestjs/testing';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import { ClozeService } from './cloze.service';
import { DatabaseService } from '../../database/database.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';

describe('ClozeService', () => {
  let service: ClozeService;
  let db: jest.Mocked<DatabaseService>;
  let vocabularyService: { applySm2ForSeed: jest.Mock };

  beforeEach(async () => {
    const txMock = jest.fn();
    db = {
      clozePassage: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      clozeAttempt: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      clozeBlankResult: {
        upsert: jest.fn(),
        createMany: jest.fn(),
      },
      vocabSeed: {
        findUnique: jest.fn(),
      },
      $transaction: txMock,
      $queryRaw: jest.fn(),
    } as unknown as jest.Mocked<DatabaseService>;

    txMock.mockImplementation(async (fn) => fn(db));

    vocabularyService = { applySm2ForSeed: jest.fn().mockResolvedValue(undefined) };

    const module = await Test.createTestingModule({
      providers: [
        ClozeService,
        { provide: DatabaseService, useValue: db },
        { provide: VocabularyService, useValue: vocabularyService },
      ],
    }).compile();

    service = module.get<ClozeService>(ClozeService);
  });

  describe('getPassages', () => {
    it('returns active passages filtered by topic + difficulty', async () => {
      const mockPassages = [{ idClozePassage: 'p1', title: 'Test', isActive: true }];
      (db.clozePassage.findMany as jest.Mock).mockResolvedValue(mockPassages);

      const result = await service.getPassages({ idTopic: 't1', difficulty: 2 });

      expect(result).toEqual(mockPassages);
      expect(db.clozePassage.findMany).toHaveBeenCalledWith({
        where: { isActive: true, idTopic: 't1', difficulty: 2 },
        include: {
          topic: { select: { idTopic: true, nameTopic: true } },
          _count: { select: { blanks: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('returns all active when no filters provided', async () => {
      (db.clozePassage.findMany as jest.Mock).mockResolvedValue([]);

      await service.getPassages({});

      expect(db.clozePassage.findMany).toHaveBeenCalledWith({
        where: { isActive: true },
        include: {
          topic: { select: { idTopic: true, nameTopic: true } },
          _count: { select: { blanks: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  });

  describe('getPassageDetail', () => {
    it('returns passage with blanks (without correctAnswer field) and generates wordBank', async () => {
      const mockPassage = {
        idClozePassage: 'p1',
        title: 'Test',
        isActive: true,
        blanks: [{ idClozeBlank: 'b1', position: 1, correctAnswer: 'evidence' }],
      };
      (db.clozePassage.findUnique as jest.Mock).mockResolvedValue(mockPassage);

      const result = await service.getPassageDetail('p1');

      expect(result.idClozePassage).toBe('p1');
      expect(result.blanks).toEqual([{ idClozeBlank: 'b1', position: 1 }]);
      expect(result.wordBank).toEqual(['evidence']);
      expect(db.clozePassage.findUnique).toHaveBeenCalledWith({
        where: { idClozePassage: 'p1' },
        include: {
          topic: { select: { idTopic: true, nameTopic: true } },
          blanks: {
            select: {
              idClozeBlank: true,
              position: true,
              correctAnswer: true,
              vocabSeed: { select: { word: true, imageUrl: true } },
            },
            orderBy: { position: 'asc' },
          },
        },
      });
    });

    it('throws NotFoundException if passage does not exist', async () => {
      (db.clozePassage.findUnique as jest.Mock).mockResolvedValue(null);

      await expect(service.getPassageDetail('nonexistent')).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException if passage isActive=false', async () => {
      (db.clozePassage.findUnique as jest.Mock).mockResolvedValue({
        idClozePassage: 'p1',
        isActive: false,
      });

      await expect(service.getPassageDetail('p1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('startAttempt', () => {
    it('creates attempt with blank positions', async () => {
      const mockPassage = {
        idClozePassage: 'p1',
        isActive: true,
        blanks: [
          { idClozeBlank: 'b1', position: 1 },
          { idClozeBlank: 'b2', position: 2 },
        ],
      };
      const mockAttempt = {
        idClozeAttempt: 'a1',
        idUser: 'u1',
        idClozePassage: 'p1',
        totalBlanks: 2,
        startedAt: new Date(),
      };
      (db.clozePassage.findUnique as jest.Mock).mockResolvedValue(mockPassage);
      (db.clozeAttempt.findFirst as jest.Mock).mockResolvedValue(null);
      (db.clozeAttempt.create as jest.Mock).mockResolvedValue(mockAttempt);

      const result = await service.startAttempt('u1', 'p1');

      expect(result.idClozeAttempt).toBe('a1');
      expect(result.totalBlanks).toBe(2);
      expect(result.blanks).toEqual([
        { idClozeBlank: 'b1', position: 1 },
        { idClozeBlank: 'b2', position: 2 },
      ]);
    });

    it('throws NotFoundException if passage missing or inactive', async () => {
      (db.clozePassage.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.startAttempt('u1', 'bad')).rejects.toThrow(NotFoundException);
    });

    it('returns existing unfinished attempt when within dedup window', async () => {
      const mockPassage = {
        idClozePassage: 'p1',
        isActive: true,
        blanks: [
          { idClozeBlank: 'b1', position: 1 },
          { idClozeBlank: 'b2', position: 2 },
        ],
      };
      const recentAttempt = {
        idClozeAttempt: 'existing-a',
        idUser: 'u1',
        idClozePassage: 'p1',
        totalBlanks: 2,
        startedAt: new Date(),
        finishedAt: null,
      };
      (db.clozePassage.findUnique as jest.Mock).mockResolvedValue(mockPassage);
      (db.clozeAttempt.findFirst as jest.Mock).mockResolvedValue(recentAttempt);

      const result = await service.startAttempt('u1', 'p1');

      expect(result.idClozeAttempt).toBe('existing-a');
      expect(db.clozeAttempt.create).not.toHaveBeenCalled();
      // Dedupe window: 10s, only idUser+idClozePassage+finishedAt-null+startedAt>=now-10s
      expect(db.clozeAttempt.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            idUser: 'u1',
            idClozePassage: 'p1',
            finishedAt: null,
            startedAt: expect.objectContaining({ gte: expect.any(Date) }),
          }),
          orderBy: { startedAt: 'desc' },
        }),
      );
    });

    it('creates new attempt when prior attempt finished (outside dedup)', async () => {
      const mockPassage = {
        idClozePassage: 'p1',
        isActive: true,
        blanks: [{ idClozeBlank: 'b1', position: 1 }],
      };
      (db.clozePassage.findUnique as jest.Mock).mockResolvedValue(mockPassage);
      // No unfinished attempt within window → findFirst returns null → create runs.
      (db.clozeAttempt.findFirst as jest.Mock).mockResolvedValue(null);
      (db.clozeAttempt.create as jest.Mock).mockResolvedValue({
        idClozeAttempt: 'fresh-a',
        totalBlanks: 1,
      });

      const result = await service.startAttempt('u1', 'p1');

      expect(result.idClozeAttempt).toBe('fresh-a');
      expect(db.clozeAttempt.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('submitAttempt', () => {
    const mockAttempt = {
      idClozeAttempt: 'a1',
      idUser: 'u1',
      totalBlanks: 2,
      finishedAt: null,
      passage: {
        idClozePassage: 'p1',
        blanks: [
          {
            idClozeBlank: 'b1',
            position: 1,
            idVocabSeed: 'vs1',
            correctAnswer: null,
            vocabSeed: { word: 'cat' },
          },
          {
            idClozeBlank: 'b2',
            position: 2,
            idVocabSeed: 'vs2',
            correctAnswer: 'sleeps',
            vocabSeed: null,
          },
        ],
      },
    };

    beforeEach(() => {
      (db.clozeAttempt.findUnique as jest.Mock).mockResolvedValue(mockAttempt);

    });

    it('grades correct answers (case-insensitive, trimmed)', async () => {
      const dto = {
        answers: [
          { idClozeBlank: 'b1', userAnswer: 'Cat' },
          { idClozeBlank: 'b2', userAnswer: '  SLEEPS  ' },
        ],
      };

      const result = await service.submitAttempt('a1', 'u1', dto);

      expect(result.correctCount).toBe(2);
      expect(result.totalBlanks).toBe(2);
      expect(result.results[0].isCorrect).toBe(true);
      expect(result.results[1].isCorrect).toBe(true);
      expect(result.results[0].correctAnswer).toBe('cat');
      expect(result.results[1].correctAnswer).toBe('sleeps');
    });

    it('counts wrong answers as incorrect', async () => {
      const dto = {
        answers: [
          { idClozeBlank: 'b1', userAnswer: 'dog' },
          { idClozeBlank: 'b2', userAnswer: 'sleeps' },
        ],
      };

      const result = await service.submitAttempt('a1', 'u1', dto);

      expect(result.correctCount).toBe(1);
      expect(result.results[0].isCorrect).toBe(false);
      expect(result.results[1].isCorrect).toBe(true);
    });

    it('calls applySm2ForSeed for blanks with vocabSeed (correct=5, wrong=2)', async () => {
      const dto = {
        answers: [
          { idClozeBlank: 'b1', userAnswer: 'cat' },
          { idClozeBlank: 'b2', userAnswer: 'wrong' },
        ],
      };

      await service.submitAttempt('a1', 'u1', dto);

      expect(vocabularyService.applySm2ForSeed).toHaveBeenCalledWith('u1', 'vs1', 5);
      expect(vocabularyService.applySm2ForSeed).toHaveBeenCalledWith('u1', 'vs2', 2);
    });

    it('does not fail submission if SM-2 update throws (non-fatal)', async () => {
      vocabularyService.applySm2ForSeed.mockRejectedValueOnce(new Error('SM-2 fail'));

      const dto = {
        answers: [{ idClozeBlank: 'b1', userAnswer: 'cat' }],
      };

      await expect(service.submitAttempt('a1', 'u1', dto)).resolves.toBeDefined();
    });

    it('records unanswered blanks as wrong', async () => {
      const result = await service.submitAttempt('a1', 'u1', {
        answers: [{ idClozeBlank: 'b1', userAnswer: 'cat' }],
      });
      expect(result.correctCount).toBe(1);
      expect(result.results).toContainEqual(expect.objectContaining({
        idClozeBlank: 'b2', userAnswer: '', isCorrect: false,
      }));
    });

    it.each(['b-unknown', 'b1'])('rejects invalid or duplicate blank ID %s', async (idClozeBlank) => {
      await expect(service.submitAttempt('a1', 'u1', {
        answers: [{ idClozeBlank: 'b1', userAnswer: 'cat' }, { idClozeBlank, userAnswer: 'cat' }],
      })).rejects.toThrow(BadRequestException);
      expect(db.clozeBlankResult.createMany).not.toHaveBeenCalled();
    });

    it('does not write results or award mastery when the claim loses', async () => {
      (db.clozeAttempt.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      await expect(service.submitAttempt('a1', 'u1', { answers: [] })).rejects.toThrow(BadRequestException);
      expect(db.clozeBlankResult.createMany).not.toHaveBeenCalled();
      expect(vocabularyService.applySm2ForSeed).not.toHaveBeenCalled();
    });

    it('rejects reading and submitting another learner’s attempt', async () => {
      await expect(service.getAttempt('a1', 'u2')).rejects.toThrow(NotFoundException);
      await expect(service.submitAttempt('a1', 'u2', { answers: [] })).rejects.toThrow(NotFoundException);
    });

    it('throws BadRequestException if attempt already finished', async () => {
      (db.clozeAttempt.findUnique as jest.Mock).mockResolvedValue({
        ...mockAttempt,
        finishedAt: new Date(),
      });

      await expect(
        service.submitAttempt('a1', 'u1', { answers: [{ idClozeBlank: 'b1', userAnswer: 'x' }] }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getAttempt', () => {
    it('returns attempt with passage + results', async () => {
      const mockAttempt = {
        idClozeAttempt: 'a1',
        idUser: 'u1',
        passage: { idClozePassage: 'p1', title: 'T', passageText: 'X' },
        results: [{ idClozeBlank: 'b1', blank: { position: 1 } }],
      };
      (db.clozeAttempt.findUnique as jest.Mock).mockResolvedValue(mockAttempt);

      const result = await service.getAttempt('a1', 'u1');

      expect(result).toEqual(mockAttempt);
    });

    it('throws NotFoundException if attempt missing', async () => {
      (db.clozeAttempt.findUnique as jest.Mock).mockResolvedValue(null);
      await expect(service.getAttempt('x', 'u1')).rejects.toThrow(NotFoundException);
    });
  });
});
