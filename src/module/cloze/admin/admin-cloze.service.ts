import { Injectable, BadRequestException, ConflictException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { lockClozePassage } from '../lock-passage';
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
    const blanks = this.parseBlanks(dto.blanks);
    this.validatePlaceholders(dto.passageText, blanks);

    let imageUrl: string | null = dto.imageUrl ?? null;
    if (file) {
      const uploadResult = await this.cloudinaryService.uploadFile(
        file,
        'cloze/illustrations',
        'image',
      );
      imageUrl = uploadResult.secure_url;
    }

    return this.db.$transaction(async (tx) => {
      await this.validateVocabSeeds(tx, blanks);
      return tx.clozePassage.create({
        data: {
          title: dto.title,
          passageText: dto.passageText,
          idTopic: dto.idTopic ?? null,
          difficulty: dto.difficulty ?? 1,
          imageUrl,
          createdBy: 'ADMIN',
          blanks: { create: blanks },
        },
        include: { blanks: true },
      });
    });
  }

  async updatePassage(
    idClozePassage: string,
    dto: UpdatePassageDto,
    file?: Express.Multer.File,
  ) {
    const blanks = dto.blanks === undefined ? undefined : this.parseBlanks(dto.blanks);
    const uploadedUrl = file
      ? (await this.cloudinaryService.uploadFile(file, 'cloze/illustrations', 'image')).secure_url
      : undefined;
    const imageUrl = uploadedUrl ?? (dto.imageRemoved ? null : dto.imageUrl);

    let previousImage: string | null = null;
    try {
      const result = await this.db.$transaction(async (tx) => {
        await lockClozePassage(tx, idClozePassage);
        const existing = await tx.clozePassage.findUnique({
          where: { idClozePassage },
          include: { blanks: true },
        });
        if (!existing) {
          throw new BadRequestException(`Passage ${idClozePassage} not found`);
        }

        const passageText = dto.passageText ?? existing.passageText;
        this.validatePlaceholders(passageText, blanks ?? existing.blanks);
        const before = new Map(existing.blanks.map((blank) => [blank.position, blank]));
        const after = new Map(blanks?.map((blank) => [blank.position, blank]));
        const removed = blanks ? existing.blanks.filter((blank) => !after.has(blank.position)) : [];
        const added = blanks?.filter((blank) => !before.has(blank.position)) ?? [];
        const changed = blanks?.flatMap((blank) => {
          const prior = before.get(blank.position);
          if (!prior) return [];
          const sameAnswer = (prior.correctAnswer ?? null) === blank.correctAnswer;
          const sameSeed = (prior.idVocabSeed ?? null) === blank.idVocabSeed;
          return sameAnswer && sameSeed ? [] : [{ where: { idClozeBlank: prior.idClozeBlank }, data: blank }];
        }) ?? [];
        const changesBlanks = removed.length || added.length || changed.length;
        if (passageText !== existing.passageText || changesBlanks) {
          const historicalAttempt = await tx.clozeAttempt.findFirst({
            where: { idClozePassage },
            select: { idClozeAttempt: true },
          });
          if (historicalAttempt) {
            throw new ConflictException('This passage has attempts. Create a new passage to change its text or answers.');
          }
        }
        if (changesBlanks) await this.validateVocabSeeds(tx, blanks ?? []);

        previousImage = existing.imageUrl;
        return tx.clozePassage.update({
          where: { idClozePassage },
          data: {
            title: dto.title,
            passageText: dto.passageText,
            idTopic: dto.idTopic,
            difficulty: dto.difficulty,
            imageUrl,
            ...(changesBlanks && {
              blanks: {
                deleteMany: { idClozeBlank: { in: removed.map((blank) => blank.idClozeBlank) } },
                update: changed,
                create: added,
              },
            }),
          },
          include: { blanks: true },
        });
      });
      if (imageUrl !== undefined && previousImage !== imageUrl) {
        await this.deleteImage(previousImage);
      }
      return result;
    } catch (error) {
      if (uploadedUrl) await this.deleteImage(uploadedUrl);
      throw error;
    }
  }

  private async deleteImage(imageUrl: string | null) {
    const publicId = imageUrl && this.extractCloudinaryPublicId(imageUrl);
    if (!publicId) return;
    try {
      await this.cloudinaryService.deleteFile(publicId);
    } catch (error) {
      this.logger.warn(`Failed to delete Cloze illustration ${publicId}: ${String(error)}`);
    }
  }

  async softDeletePassage(idClozePassage: string) {
    // Soft delete only — image stays on Cloudinary for restore path.
    return this.db.clozePassage.update({
      where: { idClozePassage },
      data: { isActive: false },
    });
  }

  private parseBlanks(input: BlankInput[]) {
    if (!Array.isArray(input) || input.length === 0) {
      throw new BadRequestException('At least one blank is required');
    }
    return input.map(({ position, idVocabSeed, correctAnswer }) => {
      const answer = correctAnswer?.trim() || null;
      if (!idVocabSeed && !answer) {
        throw new BadRequestException(`Blank ${position} needs an answer or a vocabulary seed`);
      }
      return { position, idVocabSeed: idVocabSeed ?? null, correctAnswer: answer };
    });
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

  private validatePlaceholders(text: string, blanks: { position: number }[]) {
    const placeholders = new Set<number>();
    const re = /\{\{\s*(\d+)\s*\}\}/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      const position = Number(match[1]);
      if (position < 1 || placeholders.has(position)) {
        throw new BadRequestException('Each placeholder must have a unique positive position');
      }
      placeholders.add(position);
    }
    const expected = new Set(blanks.map((b) => b.position));
    if (
      expected.size !== blanks.length ||
      placeholders.size !== expected.size ||
      ![...placeholders].every((p) => expected.has(p))
    ) {
      throw new BadRequestException(
        `passageText placeholders ({{N}}) must match blanks[].position. Found: [${[...placeholders].sort()}], expected: [${[...expected].sort()}]`,
      );
    }
  }

  private async validateVocabSeeds(tx: Prisma.TransactionClient, blanks: { idVocabSeed: string | null }[]) {
    for (const b of blanks) {
      if (b.idVocabSeed) {
        const seed = await tx.vocabSeed.findUnique({
          where: { idSeed: b.idVocabSeed },
          select: { idSeed: true, isVerified: true },
        });
        if (!seed) {
          throw new BadRequestException(`VocabSeed ${b.idVocabSeed} not found`);
        }
        if (!seed.isVerified) {
          await tx.vocabSeed.update({
            where: { idSeed: seed.idSeed },
            data: { isVerified: true },
          });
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
            vocabSeed: { select: { word: true } },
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
            vocabSeed: { select: { word: true } },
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
