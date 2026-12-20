import { BadRequestException, Injectable } from '@nestjs/common';
import { CreateTopicDto } from './dto/create-topic.dto';
import { UpdateTopicDto } from './dto/update-topic.dto';
import { DatabaseService } from 'src/database/database.service';

@Injectable()
export class TopicService {
  constructor(private readonly databaseService: DatabaseService) {}
  async createTopic(createTopicDto: CreateTopicDto) {
    const { nameTopic, idUser } = createTopicDto;

    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser },
    });

    if (!existingUser) {
      throw new BadRequestException('User not found');
    }
    const data = await this.databaseService.topic.create({
      data: {
        nameTopic,
        idUser,
      },
    });
    return {
      message: 'Topic created successfully',
      data: data,
      status: 200,
    };
  }

  async findAllByIdUser(idUser: string) {
    const existingUser = await this.databaseService.user.findUnique({
      where: { idUser },
    });

    if (!existingUser) {
      throw new BadRequestException('User not found');
    }

    const data = await this.databaseService.topic.findMany({
      where: { idUser },
    });

    return {
      message: 'Topics retrieved successfully',
      data: data,
      status: 200,
    };
  }

  findByName(nameTopic: string, idUser: string) {
    const existingUser = this.databaseService.user.findUnique({
      where: { idUser },
    });

    if (!existingUser) {
      throw new BadRequestException('User not found');
    }

    const data = this.databaseService.topic.findMany({
      where: {
        nameTopic: { contains: nameTopic, mode: 'insensitive' },
        idUser: idUser,
      },
      include: {
        vocabulary: true,
      },
    });

    return {
      message: 'Topics retrieved successfully',
      data: data,
      status: 200,
    };
  }

  updateTopic(idTopic: string, updateTopicDto: UpdateTopicDto) {
    const { nameTopic, idUser } = updateTopicDto;

    const existingTopic = this.databaseService.topic.findUnique({
      where: { idTopic },
    });
    if (!existingTopic) {
      throw new BadRequestException('Topic not found');
    }
    const existingUser = this.databaseService.user.findUnique({
      where: { idUser },
    });

    if (!existingUser) {
      throw new BadRequestException('User not found');
    }

    const data = this.databaseService.topic.update({
      where: { idTopic },
      data: { nameTopic, idUser },
    });
    return {
      message: 'Topic updated successfully',
      data: data,
      status: 200,
    };
  }

  async remove(idTopic: string) {
    const existingTopic = this.databaseService.topic.findUnique({
      where: { idTopic },
    });
    if (!existingTopic) {
      throw new BadRequestException('Topic not found');
    }
    await this.databaseService.topic.delete({ where: { idTopic } });

    return {
      message: 'Topic deleted successfully',
      status: 200,
    };
  }

  //Lay tu vung trong topic
  async getVocabulariesInTopic(idTopic: string) {
    const existingTopic = await this.databaseService.topic.findUnique({
      where: { idTopic },
    });
    if (!existingTopic) {
      throw new BadRequestException('Topic not found');
    }
    const data = await this.databaseService.vocabulary.findMany({
      where: { idTopic },
    });
    return {
      message: 'Vocabularies retrieved successfully',
      data: data,
      status: 200,
    };
  }

  /**
   * List topics for the practice screen. Returns default topics first
   * (idUser=null), then user's own. Each entry carries counts so the FE
   * can render "X từ · Y cloze" badges without extra round-trips.
   */
  async getPracticeList(idUser: string) {
    const user = await this.databaseService.user.findUnique({ where: { idUser } });
    if (!user) throw new BadRequestException('User not found');

    const topics = await this.databaseService.topic.findMany({
      where: {
        OR: [{ idUser: null }, { idUser }],
      },
      include: {
        _count: {
          select: {
            vocabSeeds: true,
            clozePassages: { where: { isActive: true } },
          },
        },
      },
      orderBy: [{ isDefault: 'desc' }, { nameTopic: 'asc' }],
    });

    return {
      message: 'Practice topics retrieved',
      data: topics.map((t) => ({
        idTopic: t.idTopic,
        nameTopic: t.nameTopic,
        isDefault: t.isDefault,
        idUser: t.idUser,
        vocabSeedCount: t._count.vocabSeeds,
        clozePassageCount: t._count.clozePassages,
      })),
      status: 200,
    };
  }

  /**
   * List VocabSeed IDs assigned to a topic via TopicVocabSeed. Used by
   * practice tabs (Flashcard / MCQ / Fill) to fetch the curated word list.
   *
   * Authorization: user must be able to see this topic — default topics
   * (idUser=null) are visible to all; user-owned topics require ownership.
   */
  async getSeedsForUser(idTopic: string, idUser: string) {
    const topic = await this.databaseService.topic.findUnique({
      where: { idTopic },
    });
    if (!topic) throw new BadRequestException('Topic not found');
    if (topic.idUser !== null && topic.idUser !== idUser) {
      throw new BadRequestException('Topic not accessible');
    }

    const assignments = await this.databaseService.topicVocabSeed.findMany({
      where: { idTopic },
      include: {
        vocabSeed: {
          select: {
            idSeed: true,
            word: true,
            meaning: true,
            phonetic: true,
            VocabType: true,
            tier: true,
          },
        },
      },
      orderBy: { assignedAt: 'asc' },
    });

    return {
      message: 'Seeds retrieved',
      data: assignments.map((a) => a.vocabSeed),
      status: 200,
    };
  }
}
