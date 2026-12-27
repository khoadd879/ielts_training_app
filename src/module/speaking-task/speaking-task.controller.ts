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
} from '@nestjs/common';
import { SpeakingTaskService } from './speaking-task.service';
import { CreateSpeakingTaskDto } from './dto/create-speaking-task.dto';
import { UpdateSpeakingTaskDto } from './dto/update-speaking-task.dto';
import { ApiBearerAuth } from '@nestjs/swagger';

@ApiBearerAuth()
@Controller('speaking-task')
export class SpeakingTaskController {
  constructor(private readonly speakingTaskService: SpeakingTaskService) {}

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-speaking-task')
  create(@Body() createSpeakingTaskDto: CreateSpeakingTaskDto, @Req() req: any) {
    return this.speakingTaskService.create(
      createSpeakingTaskDto,
      req.user?.userId,
    );
  }

  @Get('find-all-speaking-tasks-in-test/:idTest')
  findAll(@Param('idTest') idTest: string) {
    return this.speakingTaskService.findAllSpeakingTaskInTest(idTest);
  }

  @Get('find-speaking-task/:idSpeakingTask')
  findOne(@Param('idSpeakingTask') idSpeakingTask: string) {
    return this.speakingTaskService.findOne(idSpeakingTask);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('update-speaking-task/:idSpeakingTask')
  update(
    @Param('idSpeakingTask') idSpeakingTask: string,
    @Body() updateSpeakingTaskDto: UpdateSpeakingTaskDto,
    @Req() req: any,
  ) {
    return this.speakingTaskService.update(
      idSpeakingTask,
      updateSpeakingTaskDto,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('remove-speaking-task/:idSpeakingTask')
  remove(@Param('idSpeakingTask') idSpeakingTask: string, @Req() req: any) {
    return this.speakingTaskService.remove(idSpeakingTask, req.user?.userId);
  }
}
