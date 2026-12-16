import {
  Controller,
  Post,
  Patch,
  Delete,
  Get,
  Query,
  Param,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiBody } from '@nestjs/swagger';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import * as path from 'path';
import { Role } from '@prisma/client';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { Roles } from '../../../common/decorators/roles.decorator';
import { AdminClozeService } from './admin-cloze.service';
import { CloudinaryService } from '../../../cloudinary/cloudinary.service';
import { CreatePassageDto } from '../dto/create-passage.dto';
import { UpdatePassageDto } from '../dto/update-passage.dto';

const ALLOWED_IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.gif', '.webp'];
const ALLOWED_IMAGE_MIME = /^image\/(jpeg|jpg|png|gif|webp)$/;

function imageFileFilter(
  _req: unknown,
  file: Express.Multer.File,
  callback: (error: Error | null, acceptFile: boolean) => void,
): void {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_IMAGE_EXT.includes(ext) || !ALLOWED_IMAGE_MIME.test(file.mimetype)) {
    return callback(
      new BadRequestException(
        'Only image files allowed (jpg, jpeg, png, gif, webp)',
      ),
      false,
    );
  }
  callback(null, true);
}

const MULTIPART_BODY_SCHEMA = {
  schema: {
    type: 'object',
    properties: {
      title: { type: 'string' },
      passageText: { type: 'string' },
      difficulty: { type: 'number' },
      idTopic: { type: 'string' },
      blanks: { type: 'string', description: 'JSON string of CreateBlankDto[]' },
      imageUrl: { type: 'string', format: 'binary' },
    },
  },
};

@Controller('admin/cloze')
@UseGuards(RolesGuard)
@Roles(Role.ADMIN, Role.GIAOVIEN)
export class AdminClozeController {
  constructor(
    private readonly adminService: AdminClozeService,
    // Injected for completeness; service owns the actual upload call.
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // Admin list — includes blanks with answers (correctAnswer / idVocabSeed).
  // The public /cloze/passages list strips those for student safety.
  @Get('passages')
  async list(@Query('idTopic') idTopic?: string) {
    return this.adminService.listPassages(idTopic);
  }

  @Get('passages/:idClozePassage')
  async detail(@Param('idClozePassage') idClozePassage: string) {
    return this.adminService.getPassageDetail(idClozePassage);
  }

  @Post('passages')
  @UseInterceptors(FileInterceptor('imageUrl', { fileFilter: imageFileFilter }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(MULTIPART_BODY_SCHEMA)
  async create(
    @Body() body: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const dto = this.parseBodyToDto(body, CreatePassageDto);
    return this.adminService.createPassage(dto, file);
  }

  @Patch('passages/:idClozePassage')
  @UseInterceptors(FileInterceptor('imageUrl', { fileFilter: imageFileFilter }))
  @ApiConsumes('multipart/form-data')
  @ApiBody(MULTIPART_BODY_SCHEMA)
  async update(
    @Param('idClozePassage') idClozePassage: string,
    @Body() body: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const dto = this.parseBodyToDto(body, UpdatePassageDto);
    return this.adminService.updatePassage(idClozePassage, dto, file);
  }

  /** Build a DTO from raw multipart body, parsing the JSON-string `blanks` field,
   *  then run class-validator explicitly (the global pipe is bypassed when the
   *  parameter is typed `any`). */
  private parseBodyToDto<T extends object>(body: any, DtoClass: new () => T): T {
    if (body && typeof body.blanks === 'string') {
      try {
        body = { ...body, blanks: JSON.parse(body.blanks) };
      } catch (e) {
        throw new BadRequestException(`blanks is not valid JSON: ${(e as Error).message}`);
      }
    }
    if (body && typeof body.imageRemoved === 'string') {
      body = { ...body, imageRemoved: body.imageRemoved === 'true' };
    }
    // If imageUrl in body is not a string (e.g. from multipart form), delete it so validator doesn't reject
    if (body && typeof body.imageUrl !== 'string') {
      const { imageUrl, ...rest } = body;
      body = rest;
    }
    const instance = plainToInstance(DtoClass, body, { enableImplicitConversion: true });
    const errors = validateSync(instance, { whitelist: true, forbidNonWhitelisted: false });
    if (errors.length > 0) {
      const messages = errors.flatMap((e) => Object.values(e.constraints ?? {}));
      throw new BadRequestException(messages.length ? messages : errors);
    }
    return instance;
  }

  @Delete('passages/:idClozePassage')
  async softDelete(@Param('idClozePassage') idClozePassage: string) {
    return this.adminService.softDeletePassage(idClozePassage);
  }
}
