import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  DefaultValuePipe,
  NotFoundException,
  ParseIntPipe,
  UseGuards,
} from '@nestjs/common';
import { GrammarService } from './grammar.service';
import { CreateGrammarDto } from './dto/create-grammar.dto';
import { UpdateGrammarDto } from './dto/update-grammar.dto';
import {
  CreateGrammarExerciseDto,
  UpdateGrammarExerciseDto,
} from './dto/grammar-exercise.dto';
import {
  SubmitGrammarPracticeDto,
  SubmitGrammarAnswerDto,
} from './dto/practice-grammar.dto';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from 'src/auth/passport/jwt-auth.guard';

type GrammarRequest = { user: { userId: string } };

@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('grammar')
export class GrammarController {
  constructor(private readonly grammarService: GrammarService) {}

  private getOwnId(idUser: string | undefined, req: GrammarRequest) {
    if (idUser && idUser !== req.user.userId) throw new NotFoundException();
    return req.user.userId;
  }

  @Post('create-grammar-alone/:idUser')
  createGrammarAlone(
    @Body() createGrammarDto: CreateGrammarDto,
    @Param('idUser') idUser: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.create(createGrammarDto, this.getOwnId(idUser, req));
  }

  @Patch('update-grammar/:idGrammar/:idUser')
  update(
    @Param('idGrammar') idGrammar: string,
    @Param('idUser') idUser: string,
    @Body() updateGrammarDto: UpdateGrammarDto,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.updateGrammar(
      idGrammar,
      updateGrammarDto,
      this.getOwnId(idUser, req),
    );
  }

  @Delete('delete-grammar/:idGrammar/:idUser')
  remove(
    @Param('idGrammar') idGrammar: string,
    @Param('idUser') idUser: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.remove(idGrammar, this.getOwnId(idUser, req));
  }

  @Get('all-grammar')
  findAll() {
    return this.grammarService.findAll();
  }

  @Get('categories/system')
  findSystemCategories() {
    return this.grammarService.findSystemCategories();
  }

  @Get('grammar-by-user-category/:idGrammarCategory/:idUser')
  findOne(
    @Param('idGrammarCategory') idGrammarCategory: string,
    @Param('idUser') idUser: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.findAllInUserCategory(idGrammarCategory, this.getOwnId(idUser, req));
  }

  @Get('learning-summary/:idUser')
  learningSummary(@Param('idUser') idUser: string, @Req() req: GrammarRequest) {
    return this.grammarService.getLearningSummary(this.getOwnId(idUser, req));
  }

  @Get('learning-topics/:idUser/:idGrammarCategory')
  learningTopics(
    @Param('idUser') idUser: string,
    @Param('idGrammarCategory') idGrammarCategory: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.getLearningTopics(this.getOwnId(idUser, req), idGrammarCategory);
  }

  @Post('add-grammar-to-category/:idGrammarCategory/:idGrammar/:idUser')
  addGrammarToCategory(
    @Param('idGrammarCategory') idGrammarCategory: string,
    @Param('idGrammar') idGrammar: string,
    @Param('idUser') idUser: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.addGrammarToCategory(
      idGrammarCategory,
      idGrammar,
      this.getOwnId(idUser, req),
    );
  }

  @Delete('remove-grammar-from-category/:idGrammarCategory/:idGrammar/:idUser')
  removeGrammarFromCategory(
    @Param('idGrammarCategory') idGrammarCategory: string,
    @Param('idGrammar') idGrammar: string,
    @Param('idUser') idUser: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.removeGrammarFromCategory(
      idGrammarCategory,
      idGrammar,
      this.getOwnId(idUser, req),
    );
  }

  @Get('practice/random')
  async getPracticeRandom(
    @Query('idUser') idUser: string,
    @Query('count', new DefaultValuePipe(10), ParseIntPipe) count: number,
    @Query('category') category: string | undefined,
    @Req() req: GrammarRequest,
  ) {
    const exercises = await this.grammarService.getRandomExercises(
      this.getOwnId(idUser, req),
      count,
      category,
    );
    return { data: exercises };
  }

  @Post('practice/submit')
  async submitPractice(@Body() body: SubmitGrammarPracticeDto, @Req() req: GrammarRequest) {
    const result = await this.grammarService.submitPractice(
      this.getOwnId(body.idUser, req),
      body.answers,
    );
    return result;
  }

  @Post('practice/:idGrammar/answer')
  async submitSingleAnswer(
    @Param('idGrammar') idGrammar: string,
    @Body() body: SubmitGrammarAnswerDto,
    @Req() req: GrammarRequest,
  ) {
    const idUser = req.user.userId;
    const result = await this.grammarService.submitSingleAnswer(
      idUser,
      body.idExercise,
      body.userAnswer,
      idGrammar,
    );
    return { data: result };
  }

  @Get('dashboard')
  async getDashboard(@Query('idUser') idUser: string, @Req() req: GrammarRequest) {
    const result = await this.grammarService.getDashboard(this.getOwnId(idUser, req));
    return result.data;
  }

  @Get(':idGrammar/practice')
  async getPracticeByTopic(
    @Param('idGrammar') idGrammar: string,
    @Query('count', new DefaultValuePipe(10), ParseIntPipe) count: number,
  ) {
    return this.grammarService.getPracticeByTopic(idGrammar, count);
  }

  @Get(':idGrammar/due-reviews')
  async getDueReviews(
    @Param('idGrammar') idGrammar: string,
    @Query('idUser') idUser: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.getDueReviews(this.getOwnId(idUser, req), idGrammar);
  }

  @Post('violation')
  async saveViolation(
    @Body()
    body: {
      idUser: string;
      idGrammar: string;
      source: string;
      userSentence: string;
      correctedSentence: string;
    },
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.saveViolation({ ...body, idUser: this.getOwnId(body.idUser, req) });
  }

  @Get(':idGrammar/exercises')
  async getExercisesForTeacher(
    @Param('idGrammar') idGrammar: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.getExercisesForTeacher(
      idGrammar,
      req.user.userId,
    );
  }

  @Post(':idGrammar/exercises')
  async createExercise(
    @Param('idGrammar') idGrammar: string,
    @Body() dto: CreateGrammarExerciseDto,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.createExercise(idGrammar, dto, req.user.userId);
  }

  @Patch('exercises/:idExercise')
  async updateExercise(
    @Param('idExercise') idExercise: string,
    @Body() dto: UpdateGrammarExerciseDto,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.updateExercise(
      idExercise,
      dto,
      req.user.userId,
    );
  }

  @Delete('exercises/:idExercise')
  async deleteExercise(
    @Param('idExercise') idExercise: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.deleteExercise(idExercise, req.user.userId);
  }

  @Get(':idGrammar')
  async getLessonDetail(
    @Param('idGrammar') idGrammar: string,
    @Req() req: GrammarRequest,
  ) {
    return this.grammarService.getLessonDetail(idGrammar, req.user.userId);
  }
}
