import 'dotenv/config';
import { PrismaClient, Prisma } from '@prisma/client';
import {
  GRAMMAR_CATEGORIES_SEED,
  GRAMMAR_CATEGORY_ASSIGNMENTS,
  GRAMMAR_LESSON_SEED_DATA,
} from '../prisma/grammar-lesson-seed-data';

const prisma = new PrismaClient();

const toJson = (v: unknown) => v as Prisma.InputJsonValue;

async function main() {
  console.log('🌿  Upserting Grammar Categories & Lesson Content...');

  for (const cat of GRAMMAR_CATEGORIES_SEED) {
    await prisma.grammarCategory.upsert({
      where: { idGrammarCategory: cat.idGrammarCategory },
      update: {
        name: cat.name,
        description: cat.description,
      },
      create: {
        ...cat,
        idUser: null,
      },
    });
  }

  for (const topic of GRAMMAR_LESSON_SEED_DATA) {
    await prisma.grammar.upsert({
      where: { idGrammar: topic.idGrammar },
      update: {
        title: topic.title,
        explanation: topic.explanation,
        level: topic.level,
        order: topic.order,
        examples: toJson(topic.examples),
        commonMistakes: toJson(topic.commonMistakes),
      },
      create: {
        idGrammar: topic.idGrammar,
        title: topic.title,
        explanation: topic.explanation,
        level: topic.level,
        order: topic.order,
        examples: toJson(topic.examples),
        commonMistakes: toJson(topic.commonMistakes),
      },
    });
  }

  for (const [categoryId, grammarIds] of Object.entries(
    GRAMMAR_CATEGORY_ASSIGNMENTS,
  )) {
    for (const idGrammar of grammarIds) {
      await prisma.grammarsOnCategories.upsert({
        where: {
          idGrammarCategory_idGrammar: {
            idGrammarCategory: categoryId,
            idGrammar,
          },
        },
        update: {},
        create: {
          idGrammarCategory: categoryId,
          idGrammar,
          assignedBy: 'system-seed',
        },
      });
    }
  }

  console.log(
    `✔  Upserted ${GRAMMAR_CATEGORIES_SEED.length} categories and ${GRAMMAR_LESSON_SEED_DATA.length} grammar lessons (with examples & commonMistakes).`,
  );
}

main()
  .catch((err) => {
    console.error('❌  Failed to seed grammar lessons:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
