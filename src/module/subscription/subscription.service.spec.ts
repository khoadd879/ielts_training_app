import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { BillingCycle } from '@prisma/client';
import { SubscriptionService } from './subscription.service';
import { DatabaseService } from '../../database/database.service';

describe('SubscriptionService.useQuota — race', () => {
  let service: SubscriptionService;
  const mockDb = {
    userSubscription: {
      updateMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [SubscriptionService, { provide: DatabaseService, useValue: mockDb }],
    }).compile();
    service = module.get(SubscriptionService);
  });

  it('2 concurrent useQuota 3 từ quota 5/2 → 1 success, 1 rollback fail', async () => {
    mockDb.$transaction.mockImplementation(async (fn: any) => fn(mockDb));
    // Both updateMany succeed
    mockDb.userSubscription.updateMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 1 });
    // First read: quota 5, used 2 (3 remaining, valid) → success
    // Second read: quota 5, used 5 (after both increments) — actually we want over
    // Simulate: 5 used > 5 quota → triggers rollback
    mockDb.userSubscription.findFirst
      .mockResolvedValueOnce({
        idSubscription: 'sub-1',
        creditsQuotaThisPeriod: 5,
        creditsUsedThisPeriod: 2,
      })
      .mockResolvedValueOnce({
        idSubscription: 'sub-1',
        creditsQuotaThisPeriod: 5,
        creditsUsedThisPeriod: 6,
      });
    mockDb.userSubscription.update.mockResolvedValue({});

    const p1 = service.useQuota('user-1', 3);
    const p2 = service.useQuota('user-1', 3);

    await expect(p1).resolves.toBeDefined();
    await expect(p2).rejects.toThrow();
    // Second call should have rolled back the increment
    expect(mockDb.userSubscription.update).toHaveBeenCalled();
  });
});

describe('SubscriptionService — admin package management', () => {
  let service: SubscriptionService;
  const mockDb = {
    subscriptionPackage: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    userSubscription: {
      count: jest.fn(),
    },
    paymentTransaction: {
      count: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SubscriptionService,
        { provide: DatabaseService, useValue: mockDb },
      ],
    }).compile();
    service = module.get(SubscriptionService);
  });

  describe('getAllPackages', () => {
    it('returns all active and inactive packages ordered by sortOrder asc, createdAt desc', async () => {
      const pkgs = [
        { idPackage: 'pkg-1', name: 'Starter', isActive: true, sortOrder: 1 },
        { idPackage: 'pkg-2', name: 'Legacy', isActive: false, sortOrder: 2 },
      ];
      mockDb.subscriptionPackage.findMany.mockResolvedValue(pkgs);

      const res = await service.getAllPackages();

      expect(mockDb.subscriptionPackage.findMany).toHaveBeenCalledWith({
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      });
      expect(res).toEqual(pkgs);
    });
  });

  describe('updatePackage', () => {
    it('updates package fields when found', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue({
        idPackage: 'pkg-1',
      });
      const updated = {
        idPackage: 'pkg-1',
        name: 'Pro Plus',
        price: 299000,
        billingCycle: BillingCycle.MONTHLY,
      };
      mockDb.subscriptionPackage.update.mockResolvedValue(updated);

      const res = await service.updatePackage('pkg-1', {
        name: 'Pro Plus',
        price: 299000,
        billingCycle: BillingCycle.MONTHLY,
      });

      expect(mockDb.subscriptionPackage.update).toHaveBeenCalledWith({
        where: { idPackage: 'pkg-1' },
        data: {
          name: 'Pro Plus',
          price: 299000,
          billingCycle: BillingCycle.MONTHLY,
        },
      });
      expect(res).toEqual(updated);
    });

    it('throws NotFoundException when package does not exist', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue(null);

      await expect(
        service.updatePackage('missing-id', { name: 'New Name' }),
      ).rejects.toThrow(NotFoundException);
      expect(mockDb.subscriptionPackage.update).not.toHaveBeenCalled();
    });

    it('throws ConflictException when updated name collides (P2002)', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue({
        idPackage: 'pkg-1',
      });
      mockDb.subscriptionPackage.update.mockRejectedValue({ code: 'P2002' });

      await expect(
        service.updatePackage('pkg-1', { name: 'Existing Name' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('togglePackageActive', () => {
    it('updates isActive when package exists', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue({
        idPackage: 'pkg-1',
        isActive: true,
      });
      mockDb.subscriptionPackage.update.mockResolvedValue({
        idPackage: 'pkg-1',
        isActive: false,
      });

      const res = await service.togglePackageActive('pkg-1', false);

      expect(mockDb.subscriptionPackage.update).toHaveBeenCalledWith({
        where: { idPackage: 'pkg-1' },
        data: { isActive: false },
      });
      expect(res.isActive).toBe(false);
    });

    it('throws NotFoundException when package does not exist', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue(null);

      await expect(
        service.togglePackageActive('missing-id', false),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deletePackage', () => {
    it('throws NotFoundException when package does not exist', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue(null);

      await expect(service.deletePackage('missing-id')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockDb.subscriptionPackage.delete).not.toHaveBeenCalled();
    });

    it('throws ConflictException when referenced by UserSubscription', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue({
        idPackage: 'pkg-1',
      });
      mockDb.userSubscription.count.mockResolvedValue(2);
      mockDb.paymentTransaction.count.mockResolvedValue(0);

      await expect(service.deletePackage('pkg-1')).rejects.toThrow(
        ConflictException,
      );
      expect(mockDb.subscriptionPackage.delete).not.toHaveBeenCalled();
    });

    it('throws ConflictException when referenced by PaymentTransaction', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue({
        idPackage: 'pkg-1',
      });
      mockDb.userSubscription.count.mockResolvedValue(0);
      mockDb.paymentTransaction.count.mockResolvedValue(1);

      await expect(service.deletePackage('pkg-1')).rejects.toThrow(
        ConflictException,
      );
      expect(mockDb.subscriptionPackage.delete).not.toHaveBeenCalled();
    });

    it('deletes package when unreferenced', async () => {
      mockDb.subscriptionPackage.findUnique.mockResolvedValue({
        idPackage: 'pkg-1',
      });
      mockDb.userSubscription.count.mockResolvedValue(0);
      mockDb.paymentTransaction.count.mockResolvedValue(0);
      mockDb.subscriptionPackage.delete.mockResolvedValue({
        idPackage: 'pkg-1',
      });

      const res = await service.deletePackage('pkg-1');

      expect(mockDb.subscriptionPackage.delete).toHaveBeenCalledWith({
        where: { idPackage: 'pkg-1' },
      });
      expect(res).toEqual({
        message: 'Subscription package deleted successfully',
        idPackage: 'pkg-1',
      });
    });
  });
});
