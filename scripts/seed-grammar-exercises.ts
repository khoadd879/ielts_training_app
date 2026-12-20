import { Prisma, PrismaClient } from '@prisma/client';
import { GRAMMAR_EXERCISE_SEED_DATA } from '../prisma/grammar-exercise-seed-data';

const prisma = new PrismaClient();

async function run() {
  const existingTopics = await prisma.grammar.findMany({
    select: { idGrammar: true },
  });
  const validTopicIds = new Set(existingTopics.map((t) => t.idGrammar));

  let upserted = 0;
  let skipped = 0;

  for (const ex of GRAMMAR_EXERCISE_SEED_DATA) {
    if (!validTopicIds.has(ex.idGrammar)) {
      skipped += 1;
      continue;
    }

    const id = `${ex.idGrammar}-${ex.order}`;
    await prisma.grammarExercise.upsert({
      where: { id },
      update: {
        type: ex.type,
        order: ex.order,
        content: ex.content as Prisma.InputJsonValue,
      },
      create: {
        id,
        idGrammar: ex.idGrammar,
        type: ex.type,
        order: ex.order,
        content: ex.content as Prisma.InputJsonValue,
      },
    });
    upserted += 1;
  }

  // Remove stale order=5 seeded exercises left over from the legacy 6-item topics
  // (conditionals, tenses, articles, passive-voice) so every topic has a clean 5-item set.
  const staleIds = [
    'conditionals-5',
    'tenses-5',
    'articles-5',
    'passive-voice-5',
  ];
  const [deletedResults, deletedSr, deleted] = await prisma.$transaction([
    prisma.userGrammarExerciseResult.deleteMany({
      where: { idExercise: { in: staleIds } },
    }),
    prisma.userGrammarExerciseSR.deleteMany({
      where: { idExercise: { in: staleIds } },
    }),
    prisma.grammarExercise.deleteMany({
      where: { id: { in: staleIds } },
    }),
  ]);

  console.log(
    `Upserted ${upserted} grammar exercises (skipped=${skipped}, removedStale=${deleted.count}, cleanedResults=${deletedResults.count}, cleanedSR=${deletedSr.count}).`,
  );
}

run()
  .catch((err) => {
    console.error('Seed grammar exercises failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
