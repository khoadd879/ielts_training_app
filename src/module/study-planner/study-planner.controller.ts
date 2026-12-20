import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Query,
  Param,
  Request,
  UseGuards,
  Logger,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/passport/jwt-auth.guard';
import { StudyPlannerService } from './study-planner.service';
import { CalculatePlanDto } from './dto/calculate-plan.dto';
import { CompleteTaskDto } from './dto/complete-task.dto';
import { UpdatePreferenceDto } from './dto/update-preference.dto';

@ApiTags('Study Planner')
@Controller('study-planner')
export class StudyPlannerController {
  private readonly logger = new Logger(StudyPlannerController.name);

  constructor(private readonly studyPlannerService: StudyPlannerService) {}

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Post('calculate')
  async calculatePlan(
    @Body() dto: CalculatePlanDto,
    @Request() req: { user: { userId: string } },
  ) {
    return this.studyPlannerService.calculatePlan({ ...dto, idUser: req.user.userId });
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('plan')
  async getUserPlan(
    @Query('historyMonths') historyMonths: number | undefined,
    @Request() req: any,
  ): Promise<any> {
    const idUser = req.user.userId;
    try {
      this.logger.debug(
        `getUserPlan called for user=${idUser} historyMonths=${historyMonths ?? 6}`,
      );
      return await this.studyPlannerService.getUserStudyPlan(
        idUser,
        historyMonths,
      );
    } catch (error) {
      this.logger.error(
        `getUserPlan error for user=${idUser}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw error;
    }
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get('daily-completion')
  async getDailyCompletion(
    @Query('date') date: string | undefined,
    @Request() req: any,
  ): Promise<any> {
    const idUser = req.user.userId;
    return this.studyPlannerService.getDailyCompletion(idUser, date);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('preference')
  async updatePreference(
    @Body() dto: UpdatePreferenceDto,
    @Request() req: any,
  ): Promise<any> {
    const idUser = req.user.userId;
    return this.studyPlannerService.updateStudyPreference(
      idUser,
      dto.dailyMinutesAvailable,
    );
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch('daily-tasks/:taskId/complete')
  async completeTask(
    @Param('taskId') taskId: string,
    @Body() dto: CompleteTaskDto,
    @Request() req: any,
  ): Promise<any> {
    const idUser = req.user.userId;
    const idStudyPlan = 'current-plan';
    return this.studyPlannerService.completeTask(
      idUser,
      idStudyPlan,
      taskId,
      dto,
    );
  }
}
