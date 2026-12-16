import { timingSafeEqual } from 'node:crypto';
import { Controller, Get, Post, Body, Param, Headers, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QuestionTypePerformanceService } from './question-type-performance.service';
import { Public } from 'src/decorator/customize';

@Controller('question-type-performance')
export class QuestionTypePerformanceController {
  constructor(
    private readonly service: QuestionTypePerformanceService,
    private readonly config: ConfigService,
  ) {}

  @Get('weak/:userId')
  async getWeakTypes(@Param('userId') userId: string) {
    return this.service.getWeakQuestionTypes(userId);
  }

  @Get('all/:userId')
  async getAll(@Param('userId') userId: string) {
    return this.service.getAllQuestionTypePerformance(userId);
  }

  /**
   * Internal endpoint called by ai-grading-worker after async grading finishes.
   * Authenticates the grading worker with the configured shared secret.
   */
  @Public()
  @Post('track-from-worker')
  async trackFromWorker(
    @Headers('x-internal-secret') secret: string | undefined,
    @Body() body: { idUser: string; idTestResult: string; skillType: 'WRITING' | 'SPEAKING' },
  ) {
    const expected = Buffer.from(this.config.get<string>('INTERNAL_API_SECRET') ||
      this.config.get<string>('AI_MICROSERVICE_SECRET') || '');
    const supplied = Buffer.from(secret || '');
    if (!expected.length || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new UnauthorizedException();
    }
    return this.service.trackFromWorker(body.idUser, body.idTestResult, body.skillType);
  }
}
