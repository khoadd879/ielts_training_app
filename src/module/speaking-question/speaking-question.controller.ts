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
  createBulk(@Body() createSpeakingQuestionDto: CreateBulkSpeakingQuestionDto) {
    return this.speakingQuestionService.createBulk(createSpeakingQuestionDto);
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
  ) {
    return this.speakingQuestionService.update(
      idSpeakingQuestion,
      updateSpeakingQuestionDto,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('remove-speaking-question/:idSpeakingQuestion')
  remove(@Param('idSpeakingQuestion') idSpeakingQuestion: string) {
    return this.speakingQuestionService.remove(idSpeakingQuestion);
  }
}
