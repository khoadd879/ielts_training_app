import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AdminClozeService } from './admin-cloze.service';
import { DatabaseService } from '../../../database/database.service';
import { CloudinaryService } from '../../../cloudinary/cloudinary.service';

const fakeFile = (overrides: Partial<Express.Multer.File> = {}): Express.Multer.File => ({
  fieldname: 'imageUrl',
  originalname: 'pic.png',
  encoding: '7bit',
  mimetype: 'image/png',
  size: 1024,
  buffer: Buffer.from('fake'),
  destination: '',
  filename: '',
  path: '',
  stream: undefined as never,
  ...overrides,
});

describe('AdminClozeService', () => {
  let service: AdminClozeService;
  let db: {
    clozePassage: {
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    vocabSeed: { findUnique: jest.Mock };
    clozeAttempt: { findFirst: jest.Mock };
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
  };
  let cloudinary: {
    uploadFile: jest.Mock;
    deleteFile: jest.Mock;
  };

  const validBaseDto = {
    title: 'Crime',
    passageText: 'The {{1}} happened {{2}}.',
    difficulty: 1,
    idTopic: 'topic-1',
    blanks: [
      { position: 1, idVocabSeed: 'seed-1' },
      { position: 2, correctAnswer: 'yesterday' },
    ],
  };

  beforeEach(async () => {
    db = {
      clozePassage: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      vocabSeed: { findUnique: jest.fn() },
      clozeAttempt: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (run) => run(db)),
      $queryRaw: jest.fn(),
    };
    cloudinary = {
      uploadFile: jest.fn(),
      deleteFile: jest.fn(),
    };

    const module = await Test.createTestingModule({
      providers: [
        AdminClozeService,
        { provide: DatabaseService, useValue: db },
        { provide: CloudinaryService, useValue: cloudinary },
      ],
    }).compile();

    service = module.get<AdminClozeService>(AdminClozeService);
  });

  describe('createPassage', () => {
    it('creates passage without file if imageUrl is provided or omitted', async () => {
      db.vocabSeed.findUnique.mockResolvedValue({ isVerified: true });
      db.clozePassage.create.mockResolvedValue({ idClozePassage: 'p1', imageUrl: 'https://example.com/img.jpg' });

      const result = await service.createPassage({ ...validBaseDto, imageUrl: 'https://example.com/img.jpg' }, undefined);
      expect(result.idClozePassage).toBe('p1');
      expect(cloudinary.uploadFile).not.toHaveBeenCalled();
      expect(db.clozePassage.create).toHaveBeenCalled();
    });

    it('uploads file to cloze/illustrations folder with image type', async () => {
      cloudinary.uploadFile.mockResolvedValue({
        secure_url: 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/abc.png',
      });
      db.vocabSeed.findUnique.mockResolvedValue({ isVerified: true });
      db.clozePassage.create.mockResolvedValue({ idClozePassage: 'p1', imageUrl: 'x' });

      await service.createPassage(validBaseDto, fakeFile());

      expect(cloudinary.uploadFile).toHaveBeenCalledWith(
        expect.objectContaining({ mimetype: 'image/png' }),
        'cloze/illustrations',
        'image',
      );
    });

    it('persists row with imageUrl = uploadResult.secure_url', async () => {
      const url = 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/abc.png';
      cloudinary.uploadFile.mockResolvedValue({ secure_url: url });
      db.vocabSeed.findUnique.mockResolvedValue({ isVerified: true });
      db.clozePassage.create.mockResolvedValue({ idClozePassage: 'p1' });

      await service.createPassage(validBaseDto, fakeFile());

      expect(db.clozePassage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            imageUrl: url,
            title: validBaseDto.title,
            passageText: validBaseDto.passageText,
          }),
        }),
      );
    });

    it('throws when file upload fails (does not create row)', async () => {
      cloudinary.uploadFile.mockRejectedValue(new Error('cloudinary down'));
      db.vocabSeed.findUnique.mockResolvedValue({ isVerified: true });

      await expect(service.createPassage(validBaseDto, fakeFile())).rejects.toThrow(
        'cloudinary down',
      );
      expect(db.clozePassage.create).not.toHaveBeenCalled();
    });
  });

  describe('updatePassage', () => {
    it('syncs edited, added and removed blanks while keeping an existing blank ID', async () => {
      db.clozePassage.findUnique.mockResolvedValue({
        passageText: '{{1}} and {{2}}',
        blanks: [
          { idClozeBlank: 'b1', position: 1, correctAnswer: 'before', idVocabSeed: null },
          { idClozeBlank: 'b2', position: 2, correctAnswer: 'remove', idVocabSeed: null },
        ],
      });
      await service.updatePassage('p1', {
        passageText: '{{1}} and {{ 3 }}',
        blanks: [{ position: 1, correctAnswer: 'after' }, { position: 3, correctAnswer: 'new' }],
      });
      expect(db.clozePassage.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          blanks: {
            deleteMany: { idClozeBlank: { in: ['b2'] } },
            update: [{ where: { idClozeBlank: 'b1' }, data: { position: 1, correctAnswer: 'after', idVocabSeed: null } }],
            create: [{ position: 3, correctAnswer: 'new', idVocabSeed: null }],
          },
        }),
      }));
    });

    it('blocks incompatible changes when attempts exist', async () => {
      db.clozePassage.findUnique.mockResolvedValue({
        passageText: '{{1}}',
        blanks: [{ idClozeBlank: 'b1', position: 1, correctAnswer: 'before' }],
      });
      db.clozeAttempt.findFirst.mockResolvedValue({ idClozeAttempt: 'a1' });
      await expect(service.updatePassage('p1', {
        blanks: [{ position: 1, correctAnswer: 'after' }],
      })).rejects.toMatchObject({ status: 409 });
      expect(db.clozePassage.update).not.toHaveBeenCalled();
    });

    it('keeps existing imageUrl when no new file is provided', async () => {
      const existing = {
        idClozePassage: 'p1',
        passageText: 'A {{1}}.',
        imageUrl: 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/old.png',
        blanks: [{ position: 1, idVocabSeed: 'seed-1' }],
      };
      db.clozePassage.findUnique.mockResolvedValue(existing);
      db.clozePassage.update.mockResolvedValue({ ...existing, title: 'Renamed' });

      await service.updatePassage(
        'p1',
        { title: 'Renamed' },
        undefined,
      );

      expect(cloudinary.uploadFile).not.toHaveBeenCalled();
      expect(cloudinary.deleteFile).not.toHaveBeenCalled();
      expect(db.clozePassage.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ title: 'Renamed' }),
        }),
      );
    });

    it('uploads new file, deletes old image, persists new imageUrl', async () => {
      const oldUrl = 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/old.png';
      const existing = {
        idClozePassage: 'p1',
        passageText: 'A {{1}}.',
        imageUrl: oldUrl,
        blanks: [{ position: 1, idVocabSeed: 'seed-1' }],
      };
      const newUrl = 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/new.png';
      db.clozePassage.findUnique
        .mockResolvedValueOnce(existing) // existing fetch
        .mockResolvedValueOnce(undefined); // not used again but defensive
      cloudinary.uploadFile.mockResolvedValue({ secure_url: newUrl });
      cloudinary.deleteFile.mockResolvedValue({ result: 'ok' });
      db.clozePassage.update.mockResolvedValue({ idClozePassage: 'p1', imageUrl: newUrl });

      await service.updatePassage('p1', {}, fakeFile());

      expect(cloudinary.uploadFile).toHaveBeenCalledWith(
        expect.anything(),
        'cloze/illustrations',
        'image',
      );
      expect(cloudinary.deleteFile).toHaveBeenCalledWith('cloze/illustrations/old');
      expect(db.clozePassage.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ imageUrl: newUrl }),
        }),
      );
    });

    it('uploads new file and skips delete when existing imageUrl is null (legacy)', async () => {
      const existing = {
        idClozePassage: 'p1',
        passageText: 'A {{1}}.',
        imageUrl: null,
        blanks: [{ position: 1, idVocabSeed: 'seed-1' }],
      };
      const newUrl = 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/new.png';
      db.clozePassage.findUnique.mockResolvedValue(existing);
      cloudinary.uploadFile.mockResolvedValue({ secure_url: newUrl });
      db.clozePassage.update.mockResolvedValue({ idClozePassage: 'p1', imageUrl: newUrl });

      await service.updatePassage('p1', {}, fakeFile());

      expect(cloudinary.deleteFile).not.toHaveBeenCalled();
      expect(db.clozePassage.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ imageUrl: newUrl }),
        }),
      );
    });

    it('still persists new imageUrl even if deleteFile fails (best-effort cleanup)', async () => {
      const oldUrl = 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/old.png';
      const existing = {
        idClozePassage: 'p1',
        passageText: 'A {{1}}.',
        imageUrl: oldUrl,
        blanks: [{ position: 1, idVocabSeed: 'seed-1' }],
      };
      const newUrl = 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/new.png';
      db.clozePassage.findUnique.mockResolvedValue(existing);
      cloudinary.uploadFile.mockResolvedValue({ secure_url: newUrl });
      cloudinary.deleteFile.mockRejectedValue(new Error('cloudinary delete failed'));
      db.clozePassage.update.mockResolvedValue({ idClozePassage: 'p1', imageUrl: newUrl });

      const result = await service.updatePassage('p1', {}, fakeFile());

      expect(result.imageUrl).toBe(newUrl);
      expect(db.clozePassage.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ imageUrl: newUrl }),
        }),
      );
    });
  });

  describe('extractCloudinaryPublicId', () => {
    // The helper is private. We exercise it via updatePassage behaviour:
    // a well-formed URL must produce the expected publicId passed to deleteFile.

    it('parses folder/publicId from a Cloudinary https URL', async () => {
      const oldUrl =
        'https://res.cloudinary.com/demo/image/upload/v1690000000/cloze/illustrations/pic.png';
      const existing = {
        idClozePassage: 'p1',
        passageText: 'A {{1}}.',
        imageUrl: oldUrl,
        blanks: [{ position: 1, idVocabSeed: 'seed-1' }],
      };
      const newUrl = 'https://res.cloudinary.com/demo/image/upload/v1/cloze/illustrations/x.png';
      db.clozePassage.findUnique.mockResolvedValue(existing);
      cloudinary.uploadFile.mockResolvedValue({ secure_url: newUrl });
      cloudinary.deleteFile.mockResolvedValue({ result: 'ok' });
      db.clozePassage.update.mockResolvedValue({});

      await service.updatePassage('p1', {}, fakeFile());

      expect(cloudinary.deleteFile).toHaveBeenCalledWith(
        'cloze/illustrations/pic',
      );
    });

    it('skips delete when URL is malformed (cannot parse publicId)', async () => {
      const existing = {
        idClozePassage: 'p1',
        passageText: 'A {{1}}.',
        imageUrl: 'https://example.com/not-cloudinary/random.png',
        blanks: [{ position: 1, idVocabSeed: 'seed-1' }],
      };
      const newUrl = 'https://res.cloudinary.com/test/image/upload/v1/cloze/illustrations/x.png';
      db.clozePassage.findUnique.mockResolvedValue(existing);
      cloudinary.uploadFile.mockResolvedValue({ secure_url: newUrl });
      db.clozePassage.update.mockResolvedValue({});

      await service.updatePassage('p1', {}, fakeFile());

      expect(cloudinary.deleteFile).not.toHaveBeenCalled();
    });
  });
});
