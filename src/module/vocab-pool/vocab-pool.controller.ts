import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Role } from '@prisma/client';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { VocabPoolService, ListVocabSeedParams } from './vocab-pool.service';
import { CreateVocabSeedDto } from './dto/create-vocab-seed.dto';
import { UpdateVocabSeedDto } from './dto/update-vocab-seed.dto';
import { CloudinaryService } from '../../cloudinary/cloudinary.service';

@ApiBearerAuth()
@Controller('vocab-pool')
@UseGuards(RolesGuard)
@Roles(Role.ADMIN, Role.GIAOVIEN)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
export class VocabPoolController {
  constructor(
    private readonly service: VocabPoolService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  @Post('upload-image')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        if (!/^image\/(jpeg|jpg|png|gif|webp)$/i.test(file.mimetype)) {
          return cb(
            new BadRequestException('Chỉ chấp nhận file ảnh (jpg, jpeg, png, webp, gif)'),
            false,
          );
        }
        cb(null, true);
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary', description: 'Vocabulary illustration image' },
      },
    },
  })
  async uploadImage(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn file ảnh để tải lên');
    }
    const uploaded = await this.cloudinaryService.uploadFile(
      file,
      'vocab/illustrations',
      'image',
    );
    return { imageUrl: uploaded.secure_url };
  }

  @Post('create')
  create(@Body() dto: CreateVocabSeedDto) {
    return this.service.createSeed(dto);
  }

  @Get('list')
  list(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('tier') tier?: string,
    @Query('verified') verified?: string,
    @Query('search') search?: string,
  ) {
    const params: ListVocabSeedParams = {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    };
    if (tier) params.tier = Number(tier);
    if (verified !== undefined) params.verified = verified === 'true';
    if (search) params.search = search;
    return this.service.listSeeds(params);
  }

  @Patch('update/:idSeed')
  update(@Param('idSeed') idSeed: string, @Body() dto: UpdateVocabSeedDto) {
    return this.service.updateSeed(idSeed, dto);
  }

  @Delete('delete/:idSeed')
  remove(@Param('idSeed') idSeed: string) {
    return this.service.deleteSeed(idSeed);
  }

  @Patch('verify/:idSeed')
  toggleVerify(@Param('idSeed') idSeed: string) {
    return this.service.toggleVerify(idSeed);
  }

  @Post('bulk-import')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Excel (.xlsx, .xls) or CSV file containing vocabulary data',
        },
      },
    },
  })
  async bulkImport(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn file Excel hoặc CSV để tải lên');
    }
    return this.service.bulkImport(file.buffer);
  }

  @Get('template')
  downloadTemplate(@Res() res: Response) {
    const buffer = this.service.generateTemplate();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="Mau_Nhap_Tu_Vung_Vocab_Pool.xlsx"',
    );
    return res.end(buffer);
  }
}
