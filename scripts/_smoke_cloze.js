// Smoke test for R2 cloze: create 1 passage via Prisma typed API
const { PrismaClient, ClozeAuthor } = require('@prisma/client');

(async () => {
  const p = new PrismaClient();
  try {
    // Clean any prior smoke passage from previous runs
    await p.clozeBlank.deleteMany({ where: { passage: { title: 'Smoke Test - The Cat' } } });
    await p.clozePassage.deleteMany({ where: { title: 'Smoke Test - The Cat' } });

    const passage = await p.clozePassage.create({
      data: {
        title: 'Smoke Test - The Cat',
        passageText: 'The {{1}} sat on the {{2}}. It {{3}} in the sun.',
        difficulty: 1,
        isActive: true,
        createdBy: ClozeAuthor.ADMIN,
        blanks: {
          create: [
            { position: 1, correctAnswer: 'cat' },
            { position: 2, correctAnswer: 'mat' },
            { position: 3, correctAnswer: 'slept' },
          ],
        },
      },
      include: { blanks: true },
    });

    console.log('Created passage:', passage.idClozePassage);
    console.log('Title:', passage.title);
    console.log('passageText:', passage.passageText);
    console.log('Blanks:', passage.blanks.map(b => ({ position: b.position, correctAnswer: b.correctAnswer })));
    console.log('Total active passages:', await p.clozePassage.count({ where: { isActive: true } }));
  } finally {
    await p.$disconnect();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
