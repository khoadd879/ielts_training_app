import { GUARDS_METADATA } from '@nestjs/common/constants';
import { JwtAuthGuard } from 'src/auth/passport/jwt-auth.guard';
import { IS_PUBLIC_KEY } from 'src/decorator/customize';
import { StudyPlannerController } from './study-planner.controller';
import { StudyPlannerService } from './study-planner.service';

describe('StudyPlannerController.calculatePlan', () => {
  it('requires a JWT for the endpoint that saves learner preferences', () => {
    const handler = StudyPlannerController.prototype.calculatePlan;
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).not.toBe(true);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(
      JwtAuthGuard,
    );
  });

  it('uses the authenticated learner instead of a learner ID supplied with the plan', async () => {
    const service = { calculatePlan: jest.fn() };
    const controller = new StudyPlannerController(
      service as unknown as StudyPlannerService,
    );
    const dto = {
      idUser: 'different-learner',
      currentBand: 5,
      targetBand: 7,
      daysUntilExam: 30,
    };
    await Reflect.apply(controller.calculatePlan, controller, [
      dto,
      { user: { userId: 'learner' } },
    ]);
    expect(service.calculatePlan).toHaveBeenCalledWith({
      ...dto,
      idUser: 'learner',
    });
  });
});
