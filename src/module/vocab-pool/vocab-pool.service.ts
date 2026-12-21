import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, VocabType } from '@prisma/client';
import * as XLSX from 'xlsx';
import { DatabaseService } from '../../database/database.service';
import { CreateVocabSeedDto } from './dto/create-vocab-seed.dto';
import { UpdateVocabSeedDto } from './dto/update-vocab-seed.dto';
import {
  cleanTextField,
  sanitizeVocabSeedDto,
  validateVocabSeedFields,
} from './vocab-seed-validator';

export interface ListVocabSeedParams {
  page?: number;
  limit?: number;
  tier?: number;
  verified?: boolean;
  search?: string;
}

export interface BulkImportResult {
  total: number;
  imported: number;
  updated: number;
  skipped: number;
  errors: { row: number; word?: string; error: string }[];
}

@Injectable()
export class VocabPoolService {
  constructor(private readonly db: DatabaseService) {}

  async createSeed(dto: CreateVocabSeedDto) {
    const cleanDto = sanitizeVocabSeedDto(dto);
    try {
      return await this.db.vocabSeed.create({ data: cleanDto });
    } catch (e) {
      if ((e as Prisma.PrismaClientKnownRequestError)?.code === 'P2002') {
        throw new ConflictException(`VocabSeed exists: (${cleanDto.word}, ${cleanDto.VocabType})`);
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
    const cleanDto = sanitizeVocabSeedDto(dto);
    try {
      return await this.db.vocabSeed.update({ where: { idSeed }, data: cleanDto });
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

  async bulkImport(fileBuffer: Buffer): Promise<BulkImportResult> {
    if (!fileBuffer || fileBuffer.length === 0) {
      throw new BadRequestException('File is empty or not provided');
    }

    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(fileBuffer, { type: 'buffer' });
    } catch (e) {
      throw new BadRequestException(`Cannot parse file as Excel or CSV: ${(e as Error).message}`);
    }

    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      throw new BadRequestException('Excel file has no sheets');
    }

    const worksheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, { defval: '' });

    if (!rows || rows.length === 0) {
      throw new BadRequestException('Sheet contains no data rows');
    }

    let imported = 0;
    let updated = 0;
    let skipped = 0;
    const errors: { row: number; word?: string; error: string }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2; // Row index in Excel (1-based, row 1 is header)
      const raw = rows[i];

      // Flexible column name matching (case-insensitive & Vietnamese aliases)
      const word = cleanTextField(
        String(
          raw.word ?? raw.Word ?? raw['Từ'] ?? raw['Từ vựng'] ?? raw['Vocabulary'] ?? '',
        ),
      );
      const typeRaw = String(
        raw.type ?? raw.Type ?? raw.VocabType ?? raw['Loại từ'] ?? raw['Từ loại'] ?? '',
      ).trim();
      const meaning = cleanTextField(
        String(
          raw.meaning ?? raw.Meaning ?? raw['Nghĩa'] ?? raw['Định nghĩa'] ?? raw['Ý nghĩa'] ?? '',
        ),
      );
      const phonetic = cleanTextField(
        String(
          raw.phonetic ?? raw.Phonetic ?? raw['Phiên âm'] ?? raw.ipa ?? raw.IPA ?? '',
        ),
      );
      const example = cleanTextField(
        String(
          raw.example ?? raw.Example ?? raw['Ví dụ'] ?? raw['Ngữ cảnh'] ?? '',
        ),
      );
      const imageUrl = String(
        raw.imageUrl ??
          raw.ImageUrl ??
          raw.image ??
          raw.Image ??
          raw['Ảnh'] ??
          raw['Hình ảnh'] ??
          '',
      ).trim();
      const tierRaw = raw.tier ?? raw.Tier ?? raw['Cấp độ'] ?? raw.level ?? raw.Level;

      if (!word) {
        errors.push({ row: rowNum, error: 'Thiếu từ vựng (Word)' });
        skipped++;
        continue;
      }
      if (!meaning) {
        errors.push({ row: rowNum, word, error: 'Thiếu định nghĩa/nghĩa (Meaning)' });
        skipped++;
        continue;
      }

      const qualityError = validateVocabSeedFields({
        word,
        meaning,
        phonetic: phonetic || null,
        example: example || null,
        imageUrl: imageUrl || null,
      });
      if (qualityError) {
        errors.push({ row: rowNum, word, error: qualityError });
        skipped++;
        continue;
      }

      const vocabType = this.resolveVocabType(typeRaw);
      const parsedTier = Number(tierRaw);
      const tier = Number.isFinite(parsedTier) ? Math.min(3, Math.max(1, parsedTier)) : 1;

      try {
        const existing = await this.db.vocabSeed.findUnique({
          where: {
            word_VocabType: {
              word,
              VocabType: vocabType,
            },
          },
        });

        if (existing) {
          await this.db.vocabSeed.update({
            where: { idSeed: existing.idSeed },
            data: {
              meaning,
              ...(phonetic && { phonetic, ipa: phonetic.replace(/^\/|\/$/g, '') }),
              ...(example && { example }),
              ...(imageUrl && { imageUrl }),
              tier,
              isVerified: true,
            },
          });
          updated++;
        } else {
          await this.db.vocabSeed.create({
            data: {
              word,
              VocabType: vocabType,
              meaning,
              phonetic: phonetic || null,
              ipa: phonetic ? phonetic.replace(/^\/|\/$/g, '') : null,
              example: example || null,
              imageUrl: imageUrl || null,
              tier,
              isVerified: true,
            },
          });
          imported++;
        }
      } catch (err) {
        errors.push({
          row: rowNum,
          word,
          error: (err as Error).message || 'Lỗi lưu vào CSDL',
        });
        skipped++;
      }
    }

    return {
      total: rows.length,
      imported,
      updated,
      skipped,
      errors,
    };
  }

  generateTemplate(): Buffer {
    const sampleData = [
      {
        Word: 'abandon',
        Type: 'VERB',
        Meaning: 'từ bỏ, ruồng bỏ',
        Phonetic: '/əˈbæn.dən/',
        Example: 'He abandoned his car after the accident.',
        Tier: 1,
        ImageUrl: '',
      },
      {
        Word: 'beneficial',
        Type: 'ADJECTIVE',
        Meaning: 'có lợi, mang lại lợi ích',
        Phonetic: '/ˌben.ɪˈfɪʃ.əl/',
        Example: 'Regular exercise is beneficial for overall health.',
        Tier: 2,
        ImageUrl: '',
      },
      {
        Word: 'investigate',
        Type: 'VERB',
        Meaning: 'điều tra, nghiên cứu kỹ',
        Phonetic: '/ɪnˈves.tɪ.ɡeɪt/',
        Example: 'The police are investigating the crime scene.',
        Tier: 2,
        ImageUrl: '',
      },
      {
        Word: 'evidence',
        Type: 'NOUN',
        Meaning: 'bằng chứng, chứng cứ',
        Phonetic: '/ˈev.ɪ.dəns/',
        Example: 'Researchers found strong evidence supporting the theory.',
        Tier: 1,
        ImageUrl: '',
      },
      {
        Word: 'break the ice',
        Type: 'IDIOM',
        Meaning: 'phá vỡ không khí ngượng ngùng',
        Phonetic: '',
        Example: 'He told a funny joke to break the ice at the meeting.',
        Tier: 3,
        ImageUrl: '',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    ws['!cols'] = [
      { wch: 18 }, // Word
      { wch: 15 }, // Type
      { wch: 32 }, // Meaning
      { wch: 20 }, // Phonetic
      { wch: 55 }, // Example
      { wch: 10 }, // Tier
      { wch: 45 }, // ImageUrl
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Vocabulary_Template');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }

  private resolveVocabType(raw: string): VocabType {
    const norm = raw.trim().toUpperCase();
    if (norm === 'VERB' || norm === 'V' || norm.includes('ĐỘNG')) return VocabType.VERB;
    if (norm === 'ADJECTIVE' || norm === 'ADJ' || norm.includes('TÍNH')) return VocabType.ADJECTIVE;
    if (norm === 'ADVERB' || norm === 'ADV' || norm.includes('TRẠNG')) return VocabType.ADVERB;
    if (norm === 'PHRASE' || norm.includes('CỤM')) return VocabType.PHRASE;
    if (norm === 'IDIOM' || norm.includes('THÀNH NGỮ')) return VocabType.IDIOM;
    if (norm === 'PREPOSITION' || norm === 'PREP' || norm.includes('GIỚI')) return VocabType.PREPOSITION;
    if (norm === 'CONJUNCTION' || norm === 'CONJ' || norm.includes('LIÊN')) return VocabType.CONJUNCTION;
    if (norm === 'INTERJECTION' || norm.includes('THÁN')) return VocabType.INTERJECTION;
    return VocabType.NOUN; // default
  }
}