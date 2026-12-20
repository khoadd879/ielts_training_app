import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DatabaseService } from 'src/database/database.service';

@Injectable()
export class AdminTopicService {
  constructor(private readonly db: DatabaseService) {}

  async listAll() {
    // Default topics (idUser=null) first, then user-owned by name
    const topics = await this.db.topic.findMany({
      include: {
        _count: {
          select: { vocabSeeds: true, clozePassages: true },
        },
      },
      orderBy: [{ isDefault: 'desc' }, { nameTopic: 'asc' }],
    });
    return topics.map((t) => ({
      idTopic: t.idTopic,
      nameTopic: t.nameTopic,
      isDefault: t.isDefault,
      idUser: t.idUser,
      vocabSeedCount: t._count.vocabSeeds,
      clozePassageCount: t._count.clozePassages,
      createdAt: t.createdAt,
    }));
  }

  async createDefaultTopic(nameTopic: string) {
    const trimmed = nameTopic.trim();
    if (!trimmed) throw new BadRequestException('nameTopic required');
    if (trimmed.length > 100) throw new BadRequestException('nameTopic too long (max 100)');

    const existing = await this.db.topic.findFirst({
      where: { nameTopic: { equals: trimmed, mode: 'insensitive' }, idUser: null },
    });
    if (existing) throw new BadRequestException(`Default topic "${trimmed}" already exists`);

    return this.db.topic.create({
      data: { nameTopic: trimmed, idUser: null, isDefault: true },
    });
  }

  async renameTopic(idTopic: string, nameTopic: string) {
    const trimmed = nameTopic.trim();
    if (!trimmed) throw new BadRequestException('nameTopic required');
    if (trimmed.length > 100) throw new BadRequestException('nameTopic too long (max 100)');

    const existing = await this.db.topic.findUnique({ where: { idTopic } });
    if (!existing) throw new NotFoundException(`Topic ${idTopic} not found`);

    return this.db.topic.update({
      where: { idTopic },
      data: { nameTopic: trimmed },
    });
  }

  async deleteTopic(idTopic: string) {
    const existing = await this.db.topic.findUnique({
      where: { idTopic },
      include: {
        _count: { select: { vocabSeeds: true, clozePassages: true } },
      },
    });
    if (!existing) throw new NotFoundException(`Topic ${idTopic} not found`);

    // Hard delete. Cascade behavior:
    //   - TopicVocabSeed: FK has onDelete: Cascade → rows auto-removed
    //   - ClozePassage.idTopic: SetNull in schema → passages become topic-less
    //     (they remain accessible but not in any topic filter)
    return this.db.$transaction(async (tx) => {
      const orphanPassageCount = existing._count.clozePassages;
      await tx.topic.delete({ where: { idTopic } });
      return {
        deleted: true,
        idTopic,
        orphanClozePassages: orphanPassageCount,
      };
    });
  }

  async addSeedToTopic(idTopic: string, idSeed: string) {
    const topic = await this.db.topic.findUnique({ where: { idTopic } });
    if (!topic) throw new NotFoundException(`Topic ${idTopic} not found`);

    const seed = await this.db.vocabSeed.findUnique({ where: { idSeed } });
    if (!seed) throw new NotFoundException(`VocabSeed ${idSeed} not found`);

    // TopicVocabSeed has @@id([idTopic, idVocabSeed]) — upsert handles dup
    const assignment = await this.db.topicVocabSeed.upsert({
      where: { idTopic_idVocabSeed: { idTopic, idVocabSeed: idSeed } },
      create: { idTopic, idVocabSeed: idSeed },
      update: {},
    });

    return assignment;
  }

  async removeSeedFromTopic(idTopic: string, idSeed: string) {
    const existing = await this.db.topicVocabSeed.findUnique({
      where: { idTopic_idVocabSeed: { idTopic, idVocabSeed: idSeed } },
    });
    if (!existing) {
      throw new NotFoundException(`VocabSeed ${idSeed} not in topic ${idTopic}`);
    }
    await this.db.topicVocabSeed.delete({
      where: { idTopic_idVocabSeed: { idTopic, idVocabSeed: idSeed } },
    });
    return { removed: true };
  }
}
