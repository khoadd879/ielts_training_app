import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { RolesGuard } from 'src/common/guards/roles.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { AdminTopicService } from './admin-topic.service';

class CreateDefaultTopicDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameTopic: string;
}

class RenameTopicDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nameTopic: string;
}

class AddSeedDto {
  @IsString()
  @IsNotEmpty()
  idSeed: string;
}

@ApiBearerAuth()
@Controller('admin/topics')
@UseGuards(RolesGuard)
@Roles(Role.ADMIN)
export class AdminTopicController {
  constructor(private readonly service: AdminTopicService) {}

  @Get()
  @Roles(Role.ADMIN, Role.GIAOVIEN)
  list() {
    return this.service.listAll();
  }

  @Post()
  create(@Body() dto: CreateDefaultTopicDto) {
    return this.service.createDefaultTopic(dto.nameTopic);
  }

  @Patch(':idTopic')
  rename(@Param('idTopic') idTopic: string, @Body() dto: RenameTopicDto) {
    return this.service.renameTopic(idTopic, dto.nameTopic);
  }

  @Delete(':idTopic')
  remove(@Param('idTopic') idTopic: string) {
    return this.service.deleteTopic(idTopic);
  }

  @Post(':idTopic/seeds')
  addSeed(@Param('idTopic') idTopic: string, @Body() dto: AddSeedDto) {
    return this.service.addSeedToTopic(idTopic, dto.idSeed);
  }

  @Delete(':idTopic/seeds/:idSeed')
  removeSeed(
    @Param('idTopic') idTopic: string,
    @Param('idSeed') idSeed: string,
  ) {
    return this.service.removeSeedFromTopic(idTopic, idSeed);
  }
}
