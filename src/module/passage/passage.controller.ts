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
import { PassageService } from './passage.service';
import { CreatePassageDto } from './dto/create-passage.dto';
import { UpdatePassageDto } from './dto/update-passage.dto';
import { ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';

@ApiBearerAuth()
@Controller('passage')
export class PassageController {
  constructor(private readonly passageService: PassageService) {}

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post('create-passage')
  @UseInterceptors(FileInterceptor('image'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idPart: { type: 'string', example: '123' },
        title: { type: 'string', example: 'Passage Title' },
        content: { type: 'string', example: 'This is the content...' },
        description: { type: 'string', example: 'Description text' },
        numberParagraph: { type: 'number', example: 1 },
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  create(
    @Req() req: any,
    @Body() createPassageDto: CreatePassageDto,
    file?: Express.Multer.File,
  ) {
    return this.passageService.createPassage(
      createPassageDto,
      file,
      req.user?.userId,
    );
  }

  @Get('get-by-idPart/:idPart')
  findAll(@Param('idPart') idPart: string) {
    return this.passageService.findAllByIdPart(idPart);
  }

  @Get('get-by-id/:idPassage')
  findOne(@Param('idPassage') idPassage: string) {
    return this.passageService.findById(idPassage);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Patch('update-passage/:idPassage')
  @UseInterceptors(FileInterceptor('image'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        idPart: { type: 'string', example: '123' },
        title: { type: 'string', example: 'Passage Title' },
        content: { type: 'string', example: 'This is the content...' },
        description: { type: 'string', example: 'Description text' },
        numberParagraph: { type: 'number', example: 1 },
        image: { type: 'string', format: 'binary' },
      },
    },
  })
  update(
    @Param('idPassage') idPassage: string,
    @Req() req: any,
    @Body() updatePassageDto: UpdatePassageDto,
    file?: Express.Multer.File,
  ) {
    return this.passageService.updatePassage(
      idPassage,
      updatePassageDto,
      file,
      req.user?.userId,
    );
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Delete('delete-passage/:idPassage')
  remove(@Param('idPassage') idPassage: string, @Req() req: any) {
    return this.passageService.removePassage(idPassage, req.user?.userId);
  }
}
