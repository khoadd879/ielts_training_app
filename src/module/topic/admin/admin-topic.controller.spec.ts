import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { AdminTopicController } from './admin-topic.controller';

function makeContext(
  handler: (...args: any[]) => any,
  role: Role,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => AdminTopicController,
    switchToHttp: () => ({
      getRequest: () => ({ user: { role } }),
    }),
  } as unknown as ExecutionContext;
}

describe('AdminTopicController RBAC', () => {
  const guard = new RolesGuard(new Reflector());

  it('allows both ADMIN and GIAOVIEN to list topics (needed by Teacher ClozeManager)', () => {
    expect(
      guard.canActivate(makeContext(AdminTopicController.prototype.list, Role.ADMIN)),
    ).toBe(true);
    expect(
      guard.canActivate(makeContext(AdminTopicController.prototype.list, Role.GIAOVIEN)),
    ).toBe(true);
  });

  it('blocks USER from listing admin topics', () => {
    expect(() =>
      guard.canActivate(makeContext(AdminTopicController.prototype.list, Role.USER)),
    ).toThrow(ForbiddenException);
  });

  it('keeps topic mutations ADMIN-only', () => {
    const mutations = [
      AdminTopicController.prototype.create,
      AdminTopicController.prototype.rename,
      AdminTopicController.prototype.remove,
      AdminTopicController.prototype.addSeed,
      AdminTopicController.prototype.removeSeed,
    ];
    for (const handler of mutations) {
      expect(guard.canActivate(makeContext(handler, Role.ADMIN))).toBe(true);
      expect(() =>
        guard.canActivate(makeContext(handler, Role.GIAOVIEN)),
      ).toThrow(ForbiddenException);
    }
  });
});
