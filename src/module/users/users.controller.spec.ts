import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Role } from '@prisma/client';
import { ROLES_KEY } from 'src/common/decorators/roles.decorator';
import { UpdateUserDto } from './dto/update-user.dto';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

describe('UsersController', () => {
  let controller: UsersController;
  const mockUsersService = {
    findAll: jest.fn(),
    update: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [{ provide: UsersService, useValue: mockUsersService }],
    }).compile();

    controller = module.get(UsersController);
  });

  describe('findAll RBAC metadata', () => {
    it('allows ADMIN and GIAOVIEN on GET /users/get-all', () => {
      const roles = Reflect.getMetadata(
        ROLES_KEY,
        UsersController.prototype.findAll,
      );
      expect(roles).toEqual([Role.ADMIN, Role.GIAOVIEN]);
    });
  });

  describe('update authorization & sanitization', () => {
    it('allows ADMIN to modify role, accountType, and isActive on another user', async () => {
      mockUsersService.update.mockResolvedValue({ status: 200 });
      const dto: UpdateUserDto = {
        nameUser: 'Updated Name',
        role: Role.GIAOVIEN,
        isActive: false,
      };

      await controller.update(
        'target-user-id',
        dto,
        { user: { userId: 'admin-id', role: Role.ADMIN } },
        undefined,
      );

      expect(mockUsersService.update).toHaveBeenCalledWith(
        'target-user-id',
        dto,
        undefined,
      );
    });

    it('strips role, accountType, and isActive when non-admin updates self', async () => {
      mockUsersService.update.mockResolvedValue({ status: 200 });
      const dto: UpdateUserDto = {
        nameUser: 'Self Name',
        role: Role.ADMIN,
        accountType: 'GOOGLE',
        isActive: false,
      };

      await controller.update(
        'self-id',
        dto,
        { user: { userId: 'self-id', role: Role.USER } },
        undefined,
      );

      expect(mockUsersService.update).toHaveBeenCalledWith(
        'self-id',
        { nameUser: 'Self Name' },
        undefined,
      );
    });

    it('throws ForbiddenException when non-admin tries to update another user', async () => {
      await expect(
        controller.update(
          'other-user-id',
          { nameUser: 'Hacker' },
          { user: { userId: 'self-id', role: Role.USER } },
          undefined,
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(mockUsersService.update).not.toHaveBeenCalled();
    });
  });

  describe('UpdateUserDto ValidationPipe behavior', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    });

    it('accepts partial PATCH with multipart string isActive="false" without email or gender', async () => {
      const result = await pipe.transform(
        { isActive: 'false' },
        { type: 'body', metatype: UpdateUserDto },
      );

      expect(result).toBeInstanceOf(UpdateUserDto);
      expect(result.isActive).toBe(false);
    });

    it('transforms multipart string isActive="true" to boolean true', async () => {
      const result = await pipe.transform(
        { isActive: 'true' },
        { type: 'body', metatype: UpdateUserDto },
      );

      expect(result.isActive).toBe(true);
    });

    it('accepts boolean isActive=false in JSON payload', async () => {
      const result = await pipe.transform(
        { isActive: false },
        { type: 'body', metatype: UpdateUserDto },
      );

      expect(result.isActive).toBe(false);
    });

    it('rejects invalid non-boolean isActive values', async () => {
      await expect(
        pipe.transform(
          { isActive: 'not-a-bool' },
          { type: 'body', metatype: UpdateUserDto },
        ),
      ).rejects.toThrow();
    });
  });
});
