import { ValidationPipe } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from 'src/auth/passport/jwt-auth.guard';
import { ROLES_KEY } from 'src/common/decorators/roles.decorator';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { PaymentService } from '../payment/payment.service';
import { ToggleSubscriptionPackageActiveDto } from './dto/toggle-subscription-package-active.dto';
import { UpdateSubscriptionPackageDto } from './dto/update-subscription-package.dto';
import { SubscriptionController } from './subscription.controller';
import { SubscriptionService } from './subscription.service';

describe('SubscriptionController — admin package routes', () => {
  let controller: SubscriptionController;
  const mockSubscriptionService = {
    getAllPackages: jest.fn(),
    updatePackage: jest.fn(),
    togglePackageActive: jest.fn(),
    deletePackage: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SubscriptionController],
      providers: [
        { provide: SubscriptionService, useValue: mockSubscriptionService },
        { provide: PaymentService, useValue: {} },
      ],
    }).compile();

    controller = module.get(SubscriptionController);
  });

  const adminMethods: Array<keyof SubscriptionController> = [
    'getAllPackages',
    'updatePackage',
    'togglePackageActive',
    'deletePackage',
  ];

  it.each(adminMethods)(
    'protects %s with JwtAuthGuard, RolesGuard, and Role.ADMIN',
    (methodName) => {
      const handler = SubscriptionController.prototype[methodName];
      const guards = Reflect.getMetadata(GUARDS_METADATA, handler);
      const roles = Reflect.getMetadata(ROLES_KEY, handler);

      expect(guards).toEqual([JwtAuthGuard, RolesGuard]);
      expect(roles).toEqual([Role.ADMIN]);
    },
  );

  it('delegates GET admin/packages to subscriptionService.getAllPackages', async () => {
    mockSubscriptionService.getAllPackages.mockResolvedValue([]);
    await controller.getAllPackages();
    expect(mockSubscriptionService.getAllPackages).toHaveBeenCalledTimes(1);
  });

  it('delegates PUT admin/packages/:idPackage to subscriptionService.updatePackage', async () => {
    const dto: UpdateSubscriptionPackageDto = { name: 'Updated' };
    mockSubscriptionService.updatePackage.mockResolvedValue({
      idPackage: 'pkg-1',
      name: 'Updated',
    });

    await controller.updatePackage('pkg-1', dto);

    expect(mockSubscriptionService.updatePackage).toHaveBeenCalledWith(
      'pkg-1',
      dto,
    );
  });

  it('delegates PATCH admin/packages/:idPackage/active to subscriptionService.togglePackageActive', async () => {
    mockSubscriptionService.togglePackageActive.mockResolvedValue({
      idPackage: 'pkg-1',
      isActive: false,
    });

    await controller.togglePackageActive('pkg-1', { isActive: false });

    expect(mockSubscriptionService.togglePackageActive).toHaveBeenCalledWith(
      'pkg-1',
      false,
    );
  });

  it('delegates DELETE admin/packages/:idPackage to subscriptionService.deletePackage', async () => {
    mockSubscriptionService.deletePackage.mockResolvedValue({
      message: 'Subscription package deleted successfully',
      idPackage: 'pkg-1',
    });

    await controller.deletePackage('pkg-1');

    expect(mockSubscriptionService.deletePackage).toHaveBeenCalledWith('pkg-1');
  });

  describe('DTO ValidationPipe checks', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });

    it('validates ToggleSubscriptionPackageActiveDto booleans and rejects invalid values', async () => {
      const activeFalse = await pipe.transform(
        { isActive: false },
        { type: 'body', metatype: ToggleSubscriptionPackageActiveDto },
      );
      expect(activeFalse.isActive).toBe(false);

      const activeTrue = await pipe.transform(
        { isActive: true },
        { type: 'body', metatype: ToggleSubscriptionPackageActiveDto },
      );
      expect(activeTrue.isActive).toBe(true);

      await expect(
        pipe.transform(
          { isActive: 'invalid' },
          { type: 'body', metatype: ToggleSubscriptionPackageActiveDto },
        ),
      ).rejects.toThrow();
    });

    it('allows partial UpdateSubscriptionPackageDto payloads', async () => {
      const dto = await pipe.transform(
        { price: 150000, isFeatured: true },
        { type: 'body', metatype: UpdateSubscriptionPackageDto },
      );
      expect(dto).toBeInstanceOf(UpdateSubscriptionPackageDto);
      expect(dto.price).toBe(150000);
      expect(dto.isFeatured).toBe(true);
    });
  });
});
