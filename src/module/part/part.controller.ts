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
} from '@nestjs/common';
import { PartService } from './part.service';
import { CreatePartDto } from './dto/create-part.dto';
import { UpdatePartDto } from './dto/update-part.dto';
import { ApiBearerAuth, ApiBody } from '@nestjs/swagger';

@ApiBearerAuth()
@Controller('part')
export class PartController {
  constructor(private readonly partService: PartService) {}

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-part')
  create(@Body() createPartDto: CreatePartDto) {
    return this.partService.create(createPartDto);
  }

  @Get('get-all-part-by-idTest/:idTest')
  findAll(@Param('idTest') idPart: string) {
    return this.partService.findAll(idPart);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Get('get-one/:idPart')
  findOne(@Param('idPart') id: string) {
    return this.partService.findOne(id);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('update/:idPart')
  update(
    @Param('idPart') idPart: string,
    @Body() updatePartDto: UpdatePartDto,
  ) {
    return this.partService.update(idPart, updatePartDto);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('delete/:idPart')
  remove(@Param('idPart') idPart: string) {
    return this.partService.remove(idPart);
  }
}
