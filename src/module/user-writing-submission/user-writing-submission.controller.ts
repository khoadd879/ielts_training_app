import {
  Controller,
  Get,
  Req,
  ForbiddenException,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { UserWritingSubmissionService } from './user-writing-submission.service';
import { CreateUserWritingSubmissionDto } from './dto/create-user-writing-submission.dto';
import { UpdateUserWritingSubmissionDto } from './dto/update-user-writing-submission.dto';
import { ApiBearerAuth } from '@nestjs/swagger';

@ApiBearerAuth()
@Controller('user-writing-submission')
export class UserWritingSubmissionController {
  constructor(
    private readonly userWritingSubmissionService: UserWritingSubmissionService,
  ) {}

  @Post('create-writing-submission/:idTestResult')
  create(
    @Param('idTestResult') idTestResult: string,
    @Body() createUserWritingSubmissionDto: CreateUserWritingSubmissionDto,
    @Req() req: { user: { userId: string } },
  ) {
    if (req.user.userId !== createUserWritingSubmissionDto.idUser) throw new ForbiddenException();
    return this.userWritingSubmissionService.createUserWritingSubmission(
      idTestResult,
      createUserWritingSubmissionDto,
    );
  }

  @Get('get-all-writing-submission-by-id-user/:idUser')
  findAll(@Param('idUser') idUser: string, @Req() req: { user: { userId: string } }) {
    if (req.user.userId !== idUser) throw new ForbiddenException();
    return this.userWritingSubmissionService.findAllByIdUser(idUser);
  }

  @Get('get-writing-submission/:idWritingSubmission')
  findOne(@Param('idWritingSubmission') idWritingSubmission: string, @Req() req: { user: { userId: string } }) {
    return this.userWritingSubmissionService.findOne(idWritingSubmission, req.user.userId);
  }

  @Get(':id/status')
  async getWritingStatus(@Param('id') id: string, @Req() req: { user: { userId: string } }) {
    const submission = await this.userWritingSubmissionService.findOne(id, req.user.userId);

    return {
      idWritingSubmission: id,
      status: submission.data.aiGradingStatus,
      aiOverallScore: submission.data.aiOverallScore,
      aiDetailedFeedback: submission.data.aiDetailedFeedback,
    };
  }

  @Patch('update-writing-submission/:idWritingSubmission')
  update(
    @Param('idWritingSubmission') idWritingSubmission: string,
    @Body() updateUserWritingSubmissionDto: UpdateUserWritingSubmissionDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.userWritingSubmissionService.update(
      idWritingSubmission,
      updateUserWritingSubmissionDto,
      req.user.userId,
    );
  }

  @Delete('delete-writing-submission/:idWritingSubmission')
  remove(@Param('idWritingSubmission') idWritingSubmission: string, @Req() req: { user: { userId: string } }) {
    return this.userWritingSubmissionService.remove(idWritingSubmission, req.user.userId);
  }
}
