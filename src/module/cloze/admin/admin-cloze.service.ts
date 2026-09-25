import { Injectable, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../../../database/database.service';
import { CreatePassageDto } from '../dto/create-passage.dto';
import { UpdatePassageDto } from '../dto/update-passage.dto';

interface BlankInput {
  position: number;
  idVocabSeed?: string;
  correctAnswer?: string;
}

@Injectable()
export class AdminClozeService {
  constructor(private readonly db: DatabaseService) {}

  async createPassage(dto: CreatePassageDto) {
    this.validatePlaceholders(dto.passageText, dto.blanks);
    await this.validateVocabSeeds(dto.blanks);

    return this.db.clozePassage.create({
      data: {
        title: dto.title,
        passageText: dto.passageText,
        idTopic: dto.idTopic ?? null,
        difficulty: dto.difficulty ?? 1,
        createdBy: 'ADMIN',
        blanks: { create: dto.blanks },
      },
      include: { blanks: true },
    });
  }

  async updatePassage(idClozePassage: string, dto: UpdatePassageDto) {
    if (dto.passageText || dto.blanks) {
      const existing = await this.db.clozePassage.findUnique({
        where: { idClozePassage },
        include: { blanks: true },
      });
      if (!existing) throw new BadRequestException('Passage not found');

      const text = dto.passageText ?? existing.passageText;
      const blanks =
        dto.blanks ??
        existing.blanks.map((b) => ({
          position: b.position,
          idVocabSeed: b.idVocabSeed ?? undefined,
          correctAnswer: b.correctAnswer ?? undefined,
        }));

      this.validatePlaceholders(text, blanks);
      await this.validateVocabSeeds(blanks);
    }

    return this.db.clozePassage.update({
      where: { idClozePassage },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.passageText !== undefined && { passageText: dto.passageText }),
        ...(dto.idTopic !== undefined && { idTopic: dto.idTopic }),
        ...(dto.difficulty !== undefined && { difficulty: dto.difficulty }),
      },
      include: { blanks: true },
    });
  }

  async softDeletePassage(idClozePassage: string) {
    return this.db.clozePassage.update({
      where: { idClozePassage },
      data: { isActive: false },
    });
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
}
