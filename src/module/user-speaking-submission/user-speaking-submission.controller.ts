import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { CreateUserSpeakingSubmissionDto } from './dto/create-user-speaking-submission.dto';
import { UserSpeakingSubmissionService } from './user-speaking-submission.service';

@ApiBearerAuth()
@Controller('user-speaking-submission')
export class UserSpeakingSubmissionController {
  constructor(private readonly userSpeakingSubmissionService: UserSpeakingSubmissionService) {}

  @Post('create-speaking-submission')
  @UseInterceptors(FileInterceptor('audioUrl'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idUser: { type: 'string' },
        idSpeakingTask: { type: 'string' },
        audioUrl: { type: 'string', format: 'binary' },
      },
    },
  })
  create(
    @Body() dto: CreateUserSpeakingSubmissionDto,
    @Req() req: { user: { userId: string } },
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (dto.idUser !== req.user.userId) throw new ForbiddenException();
    return this.userSpeakingSubmissionService.create(dto, file);
  }

  @Get('get-speaking-submission/:idSpeakingSubmission')
  findOne(
    @Param('idSpeakingSubmission') idSpeakingSubmission: string,
    @Req() req: { user: { userId: string } },
  ) {
    return this.userSpeakingSubmissionService.findOne(idSpeakingSubmission, req.user.userId);
  }

  @Get(':id/status')
  async getSpeakingStatus(@Param('id') id: string, @Req() req: { user: { userId: string } }) {
    const { data } = await this.userSpeakingSubmissionService.findOne(id, req.user.userId);
    return {
      idSpeakingSubmission: id,
      status: data.aiGradingStatus,
      aiOverallScore: data.aiOverallScore,
      transcript: data.transcript,
      aiDetailedFeedback: data.aiDetailedFeedback,
    };
  }
}
