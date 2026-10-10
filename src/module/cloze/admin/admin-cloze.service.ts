import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service';
import { CloudinaryService } from '../../../cloudinary/cloudinary.service';
import { CreatePassageDto } from '../dto/create-passage.dto';
import { UpdatePassageDto } from '../dto/update-passage.dto';

interface BlankInput {
  position: number;
  idVocabSeed?: string;
  correctAnswer?: string;
}

@Injectable()
export class AdminClozeService {
  private readonly logger = new Logger(AdminClozeService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  async createPassage(dto: CreatePassageDto, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('Image is required for new passage');
    }

    // Multipart FormData: parse JSON-string blanks back to array (DTO @Transform
    // is not applied in the multipart body path with the global ValidationPipe).
    const blanksRaw: unknown = typeof (dto as any).blanks === 'string'
      ? JSON.parse((dto as any).blanks as string)
      : dto.blanks;
    const blanks: BlankInput[] = this.parseBlanks(blanksRaw as any);

    this.validatePlaceholders(dto.passageText, blanks);
    await this.validateVocabSeeds(blanks);

    const uploadResult = await this.cloudinaryService.uploadFile(
      file,
      'cloze/illustrations',
      'image',
    );

    return this.db.clozePassage.create({
      data: {
        title: dto.title,
        passageText: dto.passageText,
        idTopic: dto.idTopic ?? null,
        difficulty: dto.difficulty ?? 1,
        imageUrl: uploadResult.secure_url,
        createdBy: 'ADMIN',
        blanks: { create: blanks },
      },
      include: { blanks: true },
    });
  }

  async updatePassage(
    idClozePassage: string,
    dto: UpdatePassageDto,
    file?: Express.Multer.File,
  ) {
    const existing = await this.db.clozePassage.findUnique({
      where: { idClozePassage },
      include: { blanks: true },
    });
    if (!existing) {
      throw new BadRequestException(`Passage ${idClozePassage} not found`);
    }

    if (dto.passageText || dto.blanks) {
      const text = dto.passageText ?? existing.passageText;
      const blanks = dto.blanks
        ? this.parseBlanks(dto.blanks)
        : existing.blanks.map((b) => ({
            position: b.position,
            idVocabSeed: b.idVocabSeed ?? undefined,
            correctAnswer: b.correctAnswer ?? undefined,
          }));
      this.validatePlaceholders(text, blanks);
      await this.validateVocabSeeds(blanks);
    }

    let newImageUrl: string | undefined;
    if (file) {
      const uploadResult = await this.cloudinaryService.uploadFile(
        file,
        'cloze/illustrations',
        'image',
      );
      newImageUrl = uploadResult.secure_url;

      // Best-effort cleanup of the old image. Failure here must not block
      // persisting the new one — image content is regenerable from source.
      if (existing.imageUrl) {
        const publicId = this.extractCloudinaryPublicId(existing.imageUrl);
        if (publicId) {
          try {
            await this.cloudinaryService.deleteFile(publicId);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.logger.warn(
              `Failed to delete old image ${existing.imageUrl}: ${msg}`,
            );
          }
        }
      }
    }

    return this.db.clozePassage.update({
      where: { idClozePassage },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.passageText !== undefined && { passageText: dto.passageText }),
        ...(dto.idTopic !== undefined && { idTopic: dto.idTopic }),
        ...(dto.difficulty !== undefined && { difficulty: dto.difficulty }),
        ...(newImageUrl !== undefined && { imageUrl: newImageUrl }),
      },
      include: { blanks: true },
    });
  }

  async softDeletePassage(idClozePassage: string) {
    // Soft delete only — image stays on Cloudinary for restore path.
    return this.db.clozePassage.update({
      where: { idClozePassage },
      data: { isActive: false },
    });
  }

  private parseBlanks(input: unknown): BlankInput[] {
    if (typeof input === 'string') {
      const parsed = JSON.parse(input);
      if (!Array.isArray(parsed)) {
        throw new BadRequestException('blanks must be an array');
      }
      return parsed as BlankInput[];
    }
    return input as BlankInput[];
  }

  /**
   * Extract the Cloudinary public_id from a Cloudinary secure URL.
   * Expected shape:
   *   https://res.cloudinary.com/<cloud>/image/upload[/v123]/<folder>/<publicId>.<ext>
   * Returns the segment between `/upload[/v123]/` and the trailing extension,
   * including any folder prefix (e.g. `cloze/illustrations/abc`).
   * Returns null for URLs that don't match — caller must treat null as "skip delete".
   */
  private extractCloudinaryPublicId(url: string): string | null {
    const match = url.match(/\/image\/upload\/(?:v\d+\/)?(.+)\.[^.]+$/);
    if (!match) return null;
    return match[1];
  }

  private validatePlaceholders(text: string, blanks: BlankInput[]) {
    const placeholders = new Set<number>();
    const re = /\{\{(\d+)\}\}/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      placeholders.add(parseInt(match[1], 10));
    }
    const expected = new Set(blanks.map((b) => b.position));
    if (
      placeholders.size !== expected.size ||
      ![...placeholders].every((p) => expected.has(p))
    ) {
      throw new BadRequestException(
        `passageText placeholders ({{N}}) must match blanks[].position. Found: [${[...placeholders].sort()}], expected: [${[...expected].sort()}]`,
      );
    }
  }

  private async validateVocabSeeds(blanks: BlankInput[]) {
    for (const b of blanks) {
      if (!b.idVocabSeed && !b.correctAnswer) {
        throw new BadRequestException(
          `Blank ${b.position} needs either idVocabSeed or correctAnswer`,
        );
      }
      if (b.idVocabSeed) {
        const seed = await this.db.vocabSeed.findUnique({
          where: { idSeed: b.idVocabSeed },
          select: { isVerified: true },
        });
        if (!seed) {
          throw new BadRequestException(`VocabSeed ${b.idVocabSeed} not found`);
        }
        if (!seed.isVerified) {
          throw new BadRequestException(
            `VocabSeed ${b.idVocabSeed} is not verified (isVerified=false)`,
          );
        }
      }
    }
  }

  // Admin-only: list passages including blanks (with answers). The public
  // /cloze/passages endpoint strips correctAnswer/idVocabSeed for students.
  async listPassages(idTopic?: string) {
    return this.db.clozePassage.findMany({
      where: idTopic ? { idTopic } : undefined,
      include: {
        topic: { select: { idTopic: true, nameTopic: true } },
        blanks: {
          orderBy: { position: 'asc' },
          select: {
            idClozeBlank: true,
            position: true,
            correctAnswer: true,
            idVocabSeed: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPassageDetail(idClozePassage: string) {
    const passage = await this.db.clozePassage.findUnique({
      where: { idClozePassage },
      include: {
        topic: { select: { idTopic: true, nameTopic: true } },
        blanks: {
          orderBy: { position: 'asc' },
          select: {
            idClozeBlank: true,
            position: true,
            correctAnswer: true,
            idVocabSeed: true,
          },
        },
      },
    });
    if (!passage) {
      throw new BadRequestException(`Passage ${idClozePassage} not found`);
    }
    return passage;
  }
}
