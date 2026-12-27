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
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { QuestionGroupService } from './question-group.service';
import { CreateQuestionGroupDto } from './dto/create-question-group.dto';
import { UpdateQuestionGroupDto } from './dto/update-question-group.dto';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';

@ApiBearerAuth()
@Controller('question-group')
export class QuestionGroupController {
  constructor(private readonly questionGroupService: QuestionGroupService) {}

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-question-group')
  @UseInterceptors(FileInterceptor('imageUrl'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idPart: { type: 'string', example: '123' },
        questionType: { type: 'string', example: 'MULTIPLE_CHOICE' },
        title: { type: 'string', example: 'Questions 1-5' },
        instructions: {
          type: 'string',
          example: 'Choose TRUE, FALSE, or NOT GIVEN',
        },
        order: { type: 'number', example: 0 },
        imageUrl: { type: 'string', format: 'binary' },
      },
    },
  })
  create(
    @Req() req: any,
    @Body() createDto: CreateQuestionGroupDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.questionGroupService.createQuestionGroup(
      createDto,
      file,
      req.user?.userId,
    );
  }

  @Get('get-by-id-part/:idPart')
  findByIdPart(@Param('idPart') idPart: string) {
    return this.questionGroupService.findByIdPart(idPart);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Get('get-by-id/:idQuestionGroup')
  findById(@Param('idQuestionGroup') idQuestionGroup: string) {
    return this.questionGroupService.findById(idQuestionGroup);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('update-question-group/:idQuestionGroup')
  @UseInterceptors(FileInterceptor('imageUrl'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idPart: { type: 'string', example: '123' },
        questionType: { type: 'string', example: 'MULTIPLE_CHOICE' },
        title: { type: 'string', example: 'Questions 1-5' },
        instructions: {
          type: 'string',
          example: 'Choose TRUE, FALSE, or NOT GIVEN',
        },
        order: { type: 'number', example: 0 },
        imageUrl: { type: 'string', format: 'binary' },
      },
    },
  })
  update(
    @Param('idQuestionGroup') idQuestionGroup: string,
    @Req() req: any,
    @Body() updateDto: UpdateQuestionGroupDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.questionGroupService.updateQuestionGroup(
      idQuestionGroup,
      updateDto,
      file,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('delete-question-group/:idQuestionGroup')
  remove(@Param('idQuestionGroup') idQuestionGroup: string, @Req() req: any) {
    return this.questionGroupService.removeQuestionGroup(
      idQuestionGroup,
      req.user?.userId,
    );
  }
}
