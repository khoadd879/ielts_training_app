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
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { WritingTaskService } from './writing-task.service';
import { CreateWritingTaskDto } from './dto/create-writing-task.dto';
import { UpdateWritingTaskDto } from './dto/update-writing-task.dto';
import { ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';

@ApiBearerAuth()
@Controller('writing-task')
export class WritingTaskController {
  constructor(private readonly writingTaskService: WritingTaskService) {}

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-writing-task')
  @UseInterceptors(FileInterceptor('image'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idTest: { type: 'string', example: '123' },
        taskType: { type: 'string', example: 'TASK1' },
        title: { type: 'string', example: 'title' },
        image: { type: 'string', format: 'binary' },
        timeLimit: { type: 'number', example: 60 },
      },
    },
  })
  async create(
    @Req() req: any,
    @Body() createWritingTaskDto: CreateWritingTaskDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.writingTaskService.createWritingTask(
      createWritingTaskDto,
      image,
      req.user?.userId,
    );
  }

  @Get('get-all-writing-task/:idTest')
  findAll(@Param('idTest') idTest: string) {
    return this.writingTaskService.findAll(idTest);
  }

  @Get('get-writing-task/:idWritingTask')
  findOne(@Param('idWritingTask') idWritingTask: string) {
    return this.writingTaskService.findOne(idWritingTask);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('update-writing-task/:idWritingTask')
  @UseInterceptors(FileInterceptor('image'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idTest: { type: 'string', example: '123' },
        taskType: { type: 'string', example: 'TASK1' },
        title: { type: 'string', example: 'title' },
        image: { type: 'string', format: 'binary' },
        timeLimit: { type: 'number', example: 60 },
      },
    },
  })
  update(
    @Param('idWritingTask') idWritingTask: string,
    @Req() req: any,
    @Body() updateWritingTaskDto: UpdateWritingTaskDto,
    @UploadedFile() image?: Express.Multer.File,
  ) {
    return this.writingTaskService.updateWritingTask(
      idWritingTask,
      updateWritingTaskDto,
      image,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('delete-writing-task/:idWritingTask')
  remove(@Param('idWritingTask') idWritingTask: string, @Req() req: any) {
    return this.writingTaskService.remove(idWritingTask, req.user?.userId);
  }
}
