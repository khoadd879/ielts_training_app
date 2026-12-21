import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaClient, VocabType } from '@prisma/client';
import {
  CURATED_IELTS_VOCAB_SEEDS,
  CURATED_IELTS_VOCAB_TOPICS,
} from '../prisma/vocab-seed-data';
import { cleanTextField } from '../src/module/vocab-pool/vocab-seed-validator';

const prisma = new PrismaClient();
const SEED_IMAGES_PATH = path.resolve(__dirname, '../prisma/vocab-seed-images.json');
const SEED_IMAGE_MAP: Record<string, string> = fs.existsSync(SEED_IMAGES_PATH)
  ? JSON.parse(fs.readFileSync(SEED_IMAGES_PATH, 'utf-8'))
  : {};

const CORRUPTED_USER_VOCAB_WORD_RE =
  /^\/.*\/$|[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

const MANUAL_USER_VOCAB_FIXES: Record<
  string,
  {
    word?: string;
    VocabType?: VocabType;
    phonetic?: string;
    meaning?: string;
    example?: string;
  }
> = {
  modernist: {
    phonetic: '/ˈmɒdənɪst/',
    meaning: 'người theo chủ nghĩa hiện đại',
    example: 'The gallery opened a major exhibition of twentieth-century modernist architecture.',
  },
  abandon: {
    VocabType: VocabType.VERB,
    phonetic: '/əˈbændən/',
    meaning: 'từ bỏ, bỏ rơi',
    example: 'Prolonged drought forced many farmers to abandon their traditional crops.',
  },
  add: {
    word: 'add',
    VocabType: VocabType.VERB,
    phonetic: '/æd/',
    meaning: 'thêm vào, bổ sung',
    example: 'Chefs add fresh herbs just before serving to preserve their natural aroma.',
  },
  prey: {
    phonetic: '/preɪ/',
    meaning: 'con mồi',
    example: 'Owls rely on acute night vision to locate small prey across open fields.',
  },
  bleak: {
    phonetic: '/bliːk/',
    meaning: 'ảm đạm, ảm đạm thiếu hy vọng',
    example: 'Without rapid emission cuts, climate scientists paint a bleak picture for coastal towns.',
  },
  alternative: {
    phonetic: '/ɔːlˈtɜːnətɪv/',
    meaning: 'phương án thay thế',
    example: 'Rail travel offers a greener alternative to short-haul domestic flights.',
  },
  specific: {
    phonetic: '/spəˈsɪfɪk/',
    meaning: 'cụ thể, riêng biệt',
    example: 'Examiners reward essays that support arguments with specific real-world examples.',
  },
  'belongs to': {
    phonetic: '/bɪˈlɒŋz tuː/',
    meaning: 'thuộc về',
    example: 'This architectural style belongs to the late nineteenth-century revival period.',
  },
  'advent of': {
    phonetic: '/ˈædvent əv/',
    meaning: 'sự ra đời, xuất hiện của',
    example: 'The advent of high-speed broadband transformed how rural students access courses.',
  },
  love: {
    phonetic: '/lʌv/',
    meaning: 'yêu thích, yêu thương',
    example: 'Many travellers love exploring regional street markets for authentic local food.',
  },
};

async function run() {
  // 1. Ensure all 10 official default topics exist
  const topicIdByName = new Map<string, string>();
  for (const nameTopic of CURATED_IELTS_VOCAB_TOPICS) {
    let topic = await prisma.topic.findFirst({
      where: { nameTopic, isDefault: true, idUser: null },
    });
    if (!topic) {
      topic = await prisma.topic.create({
        data: { nameTopic, isDefault: true, idUser: null },
      });
    }
    topicIdByName.set(nameTopic, topic.idTopic);
  }

  // 2. Upsert all 350 curated VocabSeed rows (preserving idSeed for existing ClozeBlank FKs!)
  const curatedSeedIds: string[] = [];
  const seedByLowerWord = new Map<
    string,
    { idSeed: string; word: string; VocabType: VocabType; phonetic: string; meaning: string; example: string }
  >();

  let upsertedSeeds = 0;
  for (let i = 0; i < CURATED_IELTS_VOCAB_SEEDS.length; i++) {
    const entry = CURATED_IELTS_VOCAB_SEEDS[i];
    const word = cleanTextField(entry.word);
    const phonetic = cleanTextField(entry.phonetic);
    const ipa = phonetic.replace(/^\/|\/$/g, '');
    const meaning = cleanTextField(entry.meaning);
    const example = cleanTextField(entry.example);
    const fallbackImageUrl = SEED_IMAGE_MAP[word.toLowerCase()] ?? null;

    const record = await prisma.vocabSeed.upsert({
      where: {
        word_VocabType: {
          word,
          VocabType: entry.VocabType,
        },
      },
      update: {
        phonetic,
        ipa,
        meaning,
        example,
        tier: entry.tier,
        frequencyRank: i + 1,
        isVerified: true,
      },
      create: {
        word,
        VocabType: entry.VocabType,
        phonetic,
        ipa,
        meaning,
        example,
        imageUrl: fallbackImageUrl,
        tier: entry.tier,
        frequencyRank: i + 1,
        isVerified: true,
      },
    });
    if (!record.imageUrl && fallbackImageUrl) {
      await prisma.vocabSeed.update({
        where: { idSeed: record.idSeed },
        data: { imageUrl: fallbackImageUrl },
      });
    }

    curatedSeedIds.push(record.idSeed);
    seedByLowerWord.set(word.toLowerCase(), {
      idSeed: record.idSeed,
      word,
      VocabType: entry.VocabType,
      phonetic,
      meaning,
      example,
    });
    upsertedSeeds += 1;
  }

  // 3. Verify no ClozeBlank references any seed outside curatedSeedIds before pruning
  const danglingBlanks = await prisma.clozeBlank.findMany({
    where: {
      idVocabSeed: { not: null, notIn: curatedSeedIds },
    },
    select: { idClozeBlank: true, idVocabSeed: true },
  });
  if (danglingBlanks.length > 0) {
    throw new Error(
      `Aborting prune: ${danglingBlanks.length} ClozeBlank rows reference seeds outside curated set.`,
    );
  }

  // 4. Delete all dirty/legacy VocabSeed rows outside the curated 350 set
  const deletedSeeds = await prisma.vocabSeed.deleteMany({
    where: { idSeed: { notIn: curatedSeedIds } },
  });

  // 5. Rebuild TopicVocabSeed cleanly for all 10 default topics (35 words each = 350 links)
  const defaultTopicIds = Array.from(topicIdByName.values());
  await prisma.topicVocabSeed.deleteMany({
    where: { idTopic: { in: defaultTopicIds } },
  });

  const linkData = CURATED_IELTS_VOCAB_SEEDS.map((entry) => {
    const idTopic = topicIdByName.get(entry.topic)!;
    const seed = seedByLowerWord.get(cleanTextField(entry.word).toLowerCase())!;
    return { idTopic, idVocabSeed: seed.idSeed };
  });
  const createdLinks = await prisma.topicVocabSeed.createMany({
    data: linkData,
    skipDuplicates: true,
  });

  // 6. Clean user Vocabulary rows: delete corrupted shifted-column rows, backfill clean fields
  const userVocabs = await prisma.vocabulary.findMany();
  let deletedCorruptedUserVocabs = 0;
  let cleanedUserVocabs = 0;

  for (const v of userVocabs) {
    const trimmedWord = cleanTextField(v.word);
    if (CORRUPTED_USER_VOCAB_WORD_RE.test(trimmedWord)) {
      await prisma.vocabulary.delete({ where: { idVocab: v.idVocab } });
      deletedCorruptedUserVocabs += 1;
      continue;
    }

    const lower = trimmedWord.toLowerCase();
    const matchedSeed = seedByLowerWord.get(lower);
    const manualFix = MANUAL_USER_VOCAB_FIXES[lower];

    const nextWord = manualFix?.word ?? trimmedWord;
    const nextMeaning = cleanTextField(
      matchedSeed?.meaning ?? manualFix?.meaning ?? v.meaning,
    );
    const nextPhonetic =
      matchedSeed?.phonetic ?? manualFix?.phonetic ?? (v.phonetic ? cleanTextField(v.phonetic) : null);
    const nextExample =
      matchedSeed?.example ?? manualFix?.example ?? (v.example ? cleanTextField(v.example) : null);
    const nextType = matchedSeed?.VocabType ?? manualFix?.VocabType ?? v.VocabType;
    const nextSourceSeedId = matchedSeed?.idSeed ?? v.sourceSeedId;

    // Check if renaming trimmedWord could collide with another (idUser, word) row
    let safeWord = nextWord;
    if (safeWord !== v.word) {
      const collision = await prisma.vocabulary.findFirst({
        where: {
          idUser: v.idUser,
          word: safeWord,
          idVocab: { not: v.idVocab },
        },
      });
      if (collision) {
        await prisma.vocabulary.delete({ where: { idVocab: v.idVocab } });
        deletedCorruptedUserVocabs += 1;
        continue;
      }
    }

    await prisma.vocabulary.update({
      where: { idVocab: v.idVocab },
      data: {
        word: safeWord,
        VocabType: nextType,
        phonetic: nextPhonetic,
        meaning: nextMeaning,
        example: nextExample,
        sourceSeedId: nextSourceSeedId,
      },
    });
    cleanedUserVocabs += 1;
  }

  console.log(
    JSON.stringify(
      {
        upsertedSeeds,
        deletedLegacySeeds: deletedSeeds.count,
        topicSeedLinksCreated: createdLinks.count,
        deletedCorruptedUserVocabs,
        cleanedUserVocabs,
      },
      null,
      2,
    ),
  );
}

run()
  .catch((err) => {
    console.error('Clean and seed vocab failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
