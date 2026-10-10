import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DatabaseService } from '../../database/database.service';
import { CreateVocabSeedDto } from './dto/create-vocab-seed.dto';
import { UpdateVocabSeedDto } from './dto/update-vocab-seed.dto';

export interface ListVocabSeedParams {
  page?: number;
  limit?: number;
  tier?: number;
  verified?: boolean;
  search?: string;
}

@Injectable()
export class VocabPoolService {
  constructor(private readonly db: DatabaseService) {}

  async createSeed(dto: CreateVocabSeedDto) {
    try {
      return await this.db.vocabSeed.create({ data: dto });
    } catch (e) {
      if ((e as Prisma.PrismaClientKnownRequestError)?.code === 'P2002') {
        throw new ConflictException(`VocabSeed exists: (${dto.word}, ${dto.VocabType})`);
      }
      throw e;
    }
  }

  async listSeeds(params: ListVocabSeedParams) {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    const skip = (page - 1) * limit;

    const where: Prisma.VocabSeedWhereInput = {};
    if (params.tier !== undefined) where.tier = params.tier;
    if (params.verified !== undefined) where.isVerified = params.verified;
    if (params.search) where.word = { contains: params.search, mode: 'insensitive' };

    const [data, total] = await Promise.all([
      this.db.vocabSeed.findMany({
        where,
        orderBy: [{ tier: 'asc' }, { frequencyRank: 'asc' }, { word: 'asc' }],
        skip,
        take: limit,
      }),
      this.db.vocabSeed.count({ where }),
    ]);

    return { data, page, limit, total, totalPages: Math.ceil(total / limit) };
  }

  async updateSeed(idSeed: string, dto: UpdateVocabSeedDto) {
    try {
      return await this.db.vocabSeed.update({ where: { idSeed }, data: dto });
    } catch (e) {
      if ((e as Prisma.PrismaClientKnownRequestError)?.code === 'P2025') {
        throw new NotFoundException(`VocabSeed not found: ${idSeed}`);
      }
      throw e;
    }
  }

  async deleteSeed(idSeed: string) {
    const blankCount = await this.db.clozeBlank.count({ where: { idVocabSeed: idSeed } });
    if (blankCount > 0) {
      throw new ConflictException(
        `Cannot delete: ${blankCount} cloze blank(s) reference this seed`,
      );
    }
    try {
      return await this.db.vocabSeed.delete({ where: { idSeed } });
    } catch (e) {
      if ((e as Prisma.PrismaClientKnownRequestError)?.code === 'P2025') {
        throw new NotFoundException(`VocabSeed not found: ${idSeed}`);
      }
      throw e;
    }
  }

  async toggleVerify(idSeed: string) {
    const seed = await this.db.vocabSeed.findUnique({ where: { idSeed } });
    if (!seed) throw new NotFoundException('VocabSeed not found');
    return this.db.vocabSeed.update({
      where: { idSeed },
      data: { isVerified: !seed.isVerified },
    });
  }
}