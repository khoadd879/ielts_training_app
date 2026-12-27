import { Role } from '@prisma/client';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SpeakingQuestionService } from './speaking-question.service';
import { CreateSpeakingQuestionDto } from './dto/create-speaking-question.dto';
import { UpdateSpeakingQuestionDto } from './dto/update-speaking-question.dto';
import { ApiBearerAuth } from '@nestjs/swagger';
import { CreateBulkSpeakingQuestionDto } from './dto/create-bulk-speaking.dto';

@ApiBearerAuth()
@Controller('speaking-question')
export class SpeakingQuestionController {
  constructor(
    private readonly speakingQuestionService: SpeakingQuestionService,
  ) {}

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-speaking-question')
  createBulk(
    @Body() createSpeakingQuestionDto: CreateBulkSpeakingQuestionDto,
    @Req() req: any,
  ) {
    return this.speakingQuestionService.createBulk(
      createSpeakingQuestionDto,
      req.user?.userId,
    );
  }

  @Get('find-all-speaking-questions-by-id-speaking-task/:idSpeakingTask')
  findAll(@Param('idSpeakingTask') idSpeakingTask: string) {
    return this.speakingQuestionService.findAllbyIdSpeakingTask(idSpeakingTask);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('update-speaking-question/:idSpeakingQuestion')
  update(
    @Param('idSpeakingQuestion') idSpeakingQuestion: string,
    @Body() updateSpeakingQuestionDto: UpdateSpeakingQuestionDto,
    @Req() req: any,
  ) {
    return this.speakingQuestionService.update(
      idSpeakingQuestion,
      updateSpeakingQuestionDto,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('remove-speaking-question/:idSpeakingQuestion')
  remove(
    @Param('idSpeakingQuestion') idSpeakingQuestion: string,
    @Req() req: any,
  ) {
    return this.speakingQuestionService.remove(
      idSpeakingQuestion,
      req.user?.userId,
    );
  }
}
