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
  Query,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { TestService } from './test.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import {
  ImportFullTestDto,
  CreateWritingTestDto,
  CreateSpeakingTestDto,
} from './dto/import-test.dto';
import { ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Public } from 'src/decorator/customize';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { GetAllTestQueryDto } from './dto/get-all-test-query.dto';

@Controller('test')
@ApiBearerAuth()
export class TestController {
  constructor(private readonly testService: TestService) {}

  @Post('create-test')
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'img', maxCount: 1 }, // ảnh
      { name: 'audioUrl', maxCount: 1 }, // âm thanh
    ]),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idUser: { type: 'string', example: '123' },
        testType: { type: 'string', example: 'LISTENING' },
        title: { type: 'string', example: 'Sample Test Title' },
        description: { type: 'string', example: 'This is a test description' },
        duration: { type: 'number', example: 60 },
        numberQuestion: { type: 'number', example: 10 },
        level: { type: 'string', example: 'Low' },
        img: { type: 'string', format: 'binary' }, // ảnh upload
        audioUrl: { type: 'string', format: 'binary' }, // file âm thanh upload
      },
    },
  })
  async create(
    @Body() createTestDto: CreateTestDto,
    @UploadedFiles()
    files: { img?: Express.Multer.File[]; audioUrl?: Express.Multer.File[] },
  ) {
    return this.testService.createTest(
      createTestDto,
      files?.img?.[0],
      files?.audioUrl?.[0],
    );
  }

  @Get('get-all-by-id-user/:idUser')
  findAll(@Param('idUser') idUser: string, @Query() pagination: PaginationDto) {
    return this.testService.findAllTestCreatedByIdUser(idUser, pagination);
  }

  @Patch('update-test/:idTest')
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'img', maxCount: 1 }, // ảnh
      { name: 'audioUrl', maxCount: 1 }, // âm thanh
    ]),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idUser: { type: 'string', example: '123' },
        testType: { type: 'string', example: 'LISTENING' },
        title: { type: 'string', example: 'Sample Test Title' },
        description: { type: 'string', example: 'This is a test description' },
        duration: { type: 'number', example: 60 },
        numberQuestion: { type: 'number', example: 10 },
        level: { type: 'string', example: 'Low' },
        img: { type: 'string', format: 'binary' }, // ảnh upload
        audioUrl: { type: 'string', format: 'binary' }, // file âm thanh upload
      },
    },
  })
  update(
    @Param('idTest') idTest: string,
    @Body() updateTestDto: UpdateTestDto,
    @UploadedFiles()
    files: { img?: Express.Multer.File[]; audioUrl?: Express.Multer.File[] },
  ) {
    return this.testService.update(
      idTest,
      updateTestDto,
      files?.img?.[0],
      files?.audioUrl?.[0],
    );
  }

  @Get('get-part-in-test/:idTest')
  getPartInTest(@Param('idTest') idTest: string, @Query() pagination: PaginationDto) {
    return this.testService.getPartInTest(idTest, pagination);
  }

  @Get('preview/:idTest')
  getTestPreview(@Param('idTest') idTest: string) {
    return this.testService.getTestPreview(idTest);
  }

  @Get('get-all-test')
  @Public()
  getAllTest(@Query() query: GetAllTestQueryDto) {
    return this.testService.findAll(query);
  }

  @Get('get-detail-in-test/:idTest')
  getTest(@Param('idTest') idTest: string) {
    return this.testService.getTest(idTest);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.GIAOVIEN)
  @Get('get-answers-in-test/:idTest')
  getAnswerInTest(@Param('idTest') idTest: string) {
    return this.testService.getAnswerInTest(idTest);
  }

  @Delete('delete-test/:idTest')
  remove(@Param('idTest') idTest: string) {
    return this.testService.remove(idTest);
  }

  // ============================================================================
  // AI Worker endpoints — mass import entire R/L test from crawler
  // ============================================================================

  @Post('import-reading-listening')
  @Public()
  importReadingListening(@Body() dto: ImportFullTestDto) {
    return this.testService.importFullReadingListeningTest(dto);
  }

  @Post('create-writing-test')
  @Public()
  createWriting(@Body() dto: CreateWritingTestDto) {
    return this.testService.createWritingTest(dto);
  }

  @Post('create-speaking-test')
  @Public()
  createSpeaking(@Body() dto: CreateSpeakingTestDto) {
    return this.testService.createSpeakingTest(dto);
  }
}
