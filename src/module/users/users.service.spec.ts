import { Test, TestingModule } from '@nestjs/testing';
import { MailerService } from '@nestjs-modules/mailer';
import { AccountType, Gender, Level, Role } from '@prisma/client';
import { VerificationService } from 'src/auth/verification/verification.service';
import { CloudinaryService } from '../../cloudinary/cloudinary.service';
import { DatabaseService } from 'src/database/database.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;

  const mockDb = {
    $transaction: jest.fn(),
    user: {
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: DatabaseService, useValue: mockDb },
        { provide: VerificationService, useValue: {} },
        { provide: MailerService, useValue: {} },
        { provide: CloudinaryService, useValue: { uploadFile: jest.fn() } },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  describe('findAll', () => {
    it('selects phoneNumber, gender, level, and accountType alongside core fields', async () => {
      const users = [
        {
          idUser: 'u-1',
          nameUser: 'Alice',
          email: 'alice@example.com',
          phoneNumber: '0912345678',
          gender: Gender.Female,
          level: Level.Mid,
          accountType: AccountType.LOCAL,
          role: Role.USER,
          avatar: null,
          isActive: true,
          createdAt: new Date(),
        },
      ];
      mockDb.user.findMany.mockReturnValue('findMany-op');
      mockDb.user.count.mockReturnValue('count-op');
      mockDb.$transaction.mockResolvedValue([users, 1]);

      const res = await service.findAll({ page: 1, limit: 10, skip: 0 });

      expect(mockDb.user.findMany).toHaveBeenCalledWith({
        skip: 0,
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: {
          idUser: true,
          nameUser: true,
          email: true,
          phoneNumber: true,
          gender: true,
          level: true,
          accountType: true,
          role: true,
          avatar: true,
          isActive: true,
          createdAt: true,
        },
      });
      expect(res.data).toEqual(users);
      expect(res.meta).toEqual({ page: 1, limit: 10, total: 1 });
    });
  });

  describe('update', () => {
    it('persists isActive=false and returns isActive in response data', async () => {
      mockDb.user.update.mockResolvedValue({
        idUser: 'u-1',
        nameUser: 'Alice',
        email: 'alice@example.com',
        phoneNumber: '0912345678',
        accountType: AccountType.LOCAL,
        address: 'Hanoi',
        role: Role.USER,
        avatar: null,
        gender: Gender.Female,
        level: Level.Mid,
        isActive: false,
      });

      const res = await service.update('u-1', { isActive: false });

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { idUser: 'u-1' },
        data: { isActive: false },
      });
      expect(res.data.isActive).toBe(false);
    });

    it('omits isActive from Prisma update payload when not provided', async () => {
      mockDb.user.update.mockResolvedValue({
        idUser: 'u-1',
        nameUser: 'Alice Updated',
        email: 'alice@example.com',
        phoneNumber: '0912345678',
        accountType: AccountType.LOCAL,
        address: 'Hanoi',
        role: Role.USER,
        avatar: null,
        gender: Gender.Female,
        level: Level.Mid,
        isActive: true,
      });

      const res = await service.update('u-1', { nameUser: 'Alice Updated' });

      expect(mockDb.user.update).toHaveBeenCalledWith({
        where: { idUser: 'u-1' },
        data: { nameUser: 'Alice Updated' },
      });
      expect(res.data.isActive).toBe(true);
    });
  });
});
