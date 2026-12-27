import { Role } from '@prisma/client';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import {
  Controller,
  UseGuards,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  UsePipes,
} from '@nestjs/common';
import { QuestionService } from './question.service';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { CreateManyQuestionsDto } from './dto/create-many-questions.dto';
import { ValidateMetadataPipe } from '../../core/validators/validate-metadata.pipe';

@ApiBearerAuth()
@Controller('question')
export class QuestionController {
  constructor(private readonly questionService: QuestionService) {}

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-question')
  @UsePipes(ValidateMetadataPipe)
  create(@Body() createQuestionDto: CreateQuestionDto, @Req() req: any) {
    return this.questionService.createQuestion(
      createQuestionDto,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-many-questions')
  @ApiBody({ type: CreateManyQuestionsDto })
  @UsePipes(ValidateMetadataPipe)
  createMany(@Body() dto: CreateManyQuestionsDto, @Req() req: any) {
    return this.questionService.createManyQuestions(
      dto.questions,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Get('find-by-question-group/:idQuestionGroup')
  findByQuestionGroup(@Param('idQuestionGroup') idQuestionGroup: string) {
    return this.questionService.findByQuestionGroup(idQuestionGroup);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Get('find-by-id/:idQuestion')
  findById(@Param('idQuestion') idQuestion: string) {
    return this.questionService.findById(idQuestion);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('update-question/:idQuestion')
  @UsePipes(ValidateMetadataPipe)
  update(
    @Param('idQuestion') idQuestion: string,
    @Body() updateQuestionDto: UpdateQuestionDto,
    @Req() req: any,
  ) {
    return this.questionService.updateQuestion(
      idQuestion,
      updateQuestionDto,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('delete-question/:idQuestion')
  remove(@Param('idQuestion') idQuestion: string, @Req() req: any) {
    return this.questionService.removeQuestion(idQuestion, req.user?.userId);
  }
}
