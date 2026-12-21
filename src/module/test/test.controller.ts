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
  Req,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { TestService } from './test.service';
import { CreateTestDto } from './dto/create-test.dto';
import { UpdateTestDto } from './dto/update-test.dto';
import { RejectTestDto } from './dto/reject-test.dto';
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
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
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
    @Req() req: any,
    @Body() createTestDto: CreateTestDto,
    @UploadedFiles()
    files: { img?: Express.Multer.File[]; audioUrl?: Express.Multer.File[] },
  ) {
    return this.testService.createTest(
      createTestDto,
      files?.img?.[0],
      files?.audioUrl?.[0],
      req.user?.userId,
    );
  }

  @Get('admin/list')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  getAdminList(@Query() query: GetAllTestQueryDto) {
    return this.testService.findAllForAdmin(query);
  }

  @Post(':idTest/submit-approval')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  submitForApproval(@Param('idTest') idTest: string, @Req() req: any) {
    return this.testService.submitForApproval(idTest, req.user);
  }

  @Post(':idTest/approve')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  approveTest(@Param('idTest') idTest: string, @Req() req: any) {
    return this.testService.approveTest(idTest, req.user);
  }

  @Post(':idTest/reject')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  rejectTest(
    @Param('idTest') idTest: string,
    @Body() dto: RejectTestDto,
    @Req() req: any,
  ) {
    return this.testService.rejectTest(idTest, req.user, dto.reason);
  }

  @Get('get-all-by-id-user/:idUser')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  findAll(@Param('idUser') idUser: string, @Query() pagination: PaginationDto) {
    return this.testService.findAllTestCreatedByIdUser(idUser, pagination);
  }

  @Patch('update-test/:idTest')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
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
    @Req() req: any,
    @Body() updateTestDto: UpdateTestDto,
    @UploadedFiles()
    files: { img?: Express.Multer.File[]; audioUrl?: Express.Multer.File[] },
  ) {
    return this.testService.update(
      idTest,
      updateTestDto,
      files?.img?.[0],
      files?.audioUrl?.[0],
      req.user?.userId,
    );
  }

  @Get('get-part-in-test/:idTest')
  getPartInTest(@Param('idTest') idTest: string, @Query() pagination: PaginationDto) {
    return this.testService.getPartInTest(idTest, pagination);
  }

  @Get('preview/:idTest')
  getTestPreview(@Param('idTest') idTest: string, @Req() req: any) {
    return this.testService.getTestPreview(idTest, req.user?.role);
  }

  @Get('get-all-test')
  @Public()
  getAllTest(@Query() query: GetAllTestQueryDto) {
    return this.testService.findAll(query);
  }

  @Get('get-detail-in-test/:idTest')
  getTest(@Param('idTest') idTest: string, @Req() req: any) {
    return this.testService.getTest(idTest, req.user?.role);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Get('get-answers-in-test/:idTest')
  getAnswerInTest(@Param('idTest') idTest: string) {
    return this.testService.getAnswerInTest(idTest);
  }

  @Delete('delete-test/:idTest')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  remove(@Param('idTest') idTest: string) {
    return this.testService.remove(idTest);
  }

  // ============================================================================
  // Admin bulk import endpoints (locked to ADMIN, never @Public)
  // ============================================================================

  @Post('import-reading-listening')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  importReadingListening(@Body() dto: ImportFullTestDto, @Req() req: any) {
    return this.testService.importFullReadingListeningTest(dto, req.user?.userId);
  }

  @Post('create-writing-test')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  createWriting(@Body() dto: CreateWritingTestDto, @Req() req: any) {
    return this.testService.createWritingTest(dto, req.user?.userId);
  }

  @Post('create-speaking-test')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  createSpeaking(@Body() dto: CreateSpeakingTestDto, @Req() req: any) {
    return this.testService.createSpeakingTest(dto, req.user?.userId);
  }
}
