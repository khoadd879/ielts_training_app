import { Controller, Get, Post, Param, Body, Query, UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/passport/jwt-auth.guard';
import { ClozeService } from './cloze.service';
import { QueryPassageDto } from './dto/query-passage.dto';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';

@Controller('cloze')
@UseGuards(JwtAuthGuard)
export class ClozeController {
  constructor(private readonly clozeService: ClozeService) {}

  @Get('passages')
  async list(@Query() filters: QueryPassageDto) {
    return this.clozeService.getPassages(filters);
  }

  @Get('passages/:idClozePassage')
  async detail(@Param('idClozePassage') idClozePassage: string) {
    return this.clozeService.getPassageDetail(idClozePassage);
  }

  @Post('attempts')
  async start(@Req() req: { user: { userId: string } }, @Body() body: { idClozePassage: string }) {
    return this.clozeService.startAttempt(req.user.userId, body.idClozePassage);
  }

  @Post('attempts/:idClozeAttempt/submit')
  async submit(
    @Req() req: { user: { userId: string } },
    @Param('idClozeAttempt') idClozeAttempt: string,
    @Body() dto: SubmitAttemptDto,
  ) {
    return this.clozeService.submitAttempt(idClozeAttempt, req.user.userId, dto);
  }

  @Get('attempts/:idClozeAttempt')
  async getAttempt(
    @Req() req: { user: { userId: string } },
    @Param('idClozeAttempt') idClozeAttempt: string,
  ) {
    return this.clozeService.getAttempt(idClozeAttempt, req.user.userId);
  }
}
