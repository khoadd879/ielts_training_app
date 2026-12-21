import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException } from '@nestjs/common';
import { VocabPoolService } from './vocab-pool.service';
import { DatabaseService } from '../../database/database.service';

describe('VocabPoolService', () => {
  let service: VocabPoolService;
  let db: any;

  const mockDb = {
    vocabSeed: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    clozeBlank: {
      count: jest.fn().mockResolvedValue(0),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VocabPoolService,
        { provide: DatabaseService, useValue: mockDb },
      ],
    }).compile();

    service = module.get<VocabPoolService>(VocabPoolService);
    db = mockDb;
    jest.clearAllMocks();
    mockDb.clozeBlank.count.mockResolvedValue(0);
  });

  describe('createSeed', () => {
    it('creates a new VocabSeed row', async () => {
      const dto = { word: 'ephemeral', meaning: 'short-lived', tier: 1, VocabType: 'ADJ' as any };
      const expected = { idSeed: 'seed-1', ...dto };
      db.vocabSeed.create.mockResolvedValue(expected);

      const result = await service.createSeed(dto);

      expect(db.vocabSeed.create).toHaveBeenCalledWith({ data: dto });
      expect(result).toEqual(expected);
    });

    it('persists valid http(s) imageUrl and rejects unsafe protocols', async () => {
      const dto = {
        word: 'glacier',
        meaning: 'sông băng',
        tier: 1,
        VocabType: 'NOUN' as any,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/glacier.jpg',
      };
      db.vocabSeed.create.mockResolvedValue({ idSeed: 'seed-img', ...dto });

      const result = await service.createSeed(dto);
      expect(db.vocabSeed.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ imageUrl: dto.imageUrl }),
      });
      expect(result.imageUrl).toBe(dto.imageUrl);

      await expect(
        service.createSeed({
          word: 'river',
          meaning: 'dòng sông',
          VocabType: 'NOUN' as any,
          imageUrl: 'javascript:alert(1)',
        }),
      ).rejects.toThrow(/imageUrl|URL|ảnh/i);
    });

    it('throws ConflictException on duplicate (word, VocabType)', async () => {
      db.vocabSeed.create.mockRejectedValue({ code: 'P2002' });
      await expect(
        service.createSeed({ word: 'bank', meaning: 'x', VocabType: 'NOUN' as any }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('listSeeds', () => {
    it('returns paginated data + meta', async () => {
      db.vocabSeed.findMany.mockResolvedValue([{ idSeed: 's1' }, { idSeed: 's2' }]);
      db.vocabSeed.count.mockResolvedValue(2);

      const result = await service.listSeeds({ page: 1, limit: 20 });

      expect(result.data).toHaveLength(2);
      expect(result.total).toBe(2);
      expect(result.page).toBe(1);
      expect(result.totalPages).toBe(1);
    });

    it('applies tier + verified + search filters', async () => {
      db.vocabSeed.findMany.mockResolvedValue([]);
      db.vocabSeed.count.mockResolvedValue(0);

      await service.listSeeds({ page: 1, limit: 20, tier: 1, verified: true, search: 'foo' });

      expect(db.vocabSeed.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            tier: 1,
            isVerified: true,
            word: expect.objectContaining({ contains: 'foo', mode: 'insensitive' }),
          }),
        }),
      );
    });
  });

  describe('updateSeed', () => {
    it('updates and returns row', async () => {
      const dto = { meaning: 'updated' };
      db.vocabSeed.update.mockResolvedValue({ idSeed: 's1', ...dto });
      const result = await service.updateSeed('s1', dto);
      expect(db.vocabSeed.update).toHaveBeenCalledWith({ where: { idSeed: 's1' }, data: dto });
      expect(result.meaning).toBe('updated');
    });
  });

  describe('deleteSeed', () => {
    it('deletes when no cloze blanks reference seed', async () => {
      db.vocabSeed.delete.mockResolvedValue({ idSeed: 's1' });
      await service.deleteSeed('s1');
      expect(db.vocabSeed.delete).toHaveBeenCalledWith({ where: { idSeed: 's1' } });
    });

    it('throws ConflictException when cloze blanks reference seed', async () => {
      mockDb.clozeBlank.count.mockResolvedValueOnce(3);
      await expect(service.deleteSeed('s1')).rejects.toThrow(/3 cloze blank/);
    });
  });

  describe('toggleVerify', () => {
    it('flips isVerified and returns new state', async () => {
      db.vocabSeed.findUnique.mockResolvedValue({ idSeed: 's1', isVerified: false });
      db.vocabSeed.update.mockResolvedValue({ idSeed: 's1', isVerified: true });
      const result = await service.toggleVerify('s1');
      expect(result.isVerified).toBe(true);
    });
  });

  describe('bulkImport & generateTemplate', () => {
    it('generates a valid excel template buffer', () => {
      const buffer = service.generateTemplate();
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.length).toBeGreaterThan(0);
    });

    it('imports rows from generated template buffer', async () => {
      const buffer = service.generateTemplate();
      db.vocabSeed.findUnique.mockResolvedValue(null);
      db.vocabSeed.create.mockResolvedValue({ idSeed: 'new-id' });

      const result = await service.bulkImport(buffer);
      expect(result.total).toBe(5);
      expect(result.imported).toBe(5);
      expect(result.errors.length).toBe(0);
    });

    it('rejects shifted/corrupted rows during bulkImport', async () => {
      const XLSX = require('xlsx');
      const ws = XLSX.utils.json_to_sheet([
        { Word: '/liːp/', Type: 'NOUN', Meaning: '/flæp/', Phonetic: 'nhảy vọt' },
        { Word: 'vỗ (cánh)', Type: 'NOUN', Meaning: 'sự đáp', Phonetic: 'controlled descent' },
        { Word: 'resilient', Type: 'ADJECTIVE', Meaning: 'kiên cường', Phonetic: '/rɪˈzɪliənt/' },
      ]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
      const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

      db.vocabSeed.findUnique.mockResolvedValue(null);
      db.vocabSeed.create.mockResolvedValue({ idSeed: 'clean-id' });

      const result = await service.bulkImport(buffer);
      expect(result.total).toBe(3);
      expect(result.imported).toBe(1);
      expect(result.skipped).toBe(2);
      expect(result.errors).toHaveLength(2);
    });
  });
});