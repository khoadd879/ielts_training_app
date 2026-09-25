import { Controller, Post, Patch, Delete, Param, Body, UseGuards } from '@nestjs/common';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { Role } from '@prisma/client';
import { AdminClozeService } from './admin-cloze.service';
import { CreatePassageDto } from '../dto/create-passage.dto';
import { UpdatePassageDto } from '../dto/update-passage.dto';

@Controller('admin/cloze')
@UseGuards(RolesGuard)
@Roles(Role.ADMIN)
export class AdminClozeController {
  constructor(private readonly adminService: AdminClozeService) {}

  @Post('passages')
  async create(@Body() dto: CreatePassageDto) {
    return this.adminService.createPassage(dto);
  }

  @Patch('passages/:idClozePassage')
  async update(
    @Param('idClozePassage') idClozePassage: string,
    @Body() dto: UpdatePassageDto,
  ) {
    return this.adminService.updatePassage(idClozePassage, dto);
  }

  @Delete('passages/:idClozePassage')
  async softDelete(@Param('idClozePassage') idClozePassage: string) {
    return this.adminService.softDeletePassage(idClozePassage);
  }
}
