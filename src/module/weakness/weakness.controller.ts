import { Controller, Get, Query, Req } from '@nestjs/common';
import { WeaknessService } from './weakness.service';

@Controller('weakness')
export class WeaknessController {
  constructor(private readonly weaknessService: WeaknessService) {}

  @Get('overview')
  async getWeaknessOverview(
    @Query('idUser') queryUserId: string | undefined,
    @Req() req: any,
  ) {
    const idUser = queryUserId || req.user?.userId;
    return this.weaknessService.getWeaknessOverview(idUser);
  }

  @Get('grammar')
  async getGrammarWeakness(@Query('idUser') idUser: string) {
    const data = await this.weaknessService.getGrammarWeakness(idUser);
    return data;
  }

  @Get('question-types')
  async getQuestionTypeWeakness(@Query('idUser') idUser: string) {
    const data = await this.weaknessService.getQuestionTypeWeakness(idUser);
    return data;
  }
}
