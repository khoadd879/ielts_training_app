// Smoke test 2: simulate submitAttempt at DB level
const { PrismaClient } = require('@prisma/client');
const { randomUUID } = require('crypto');

(async () => {
  const p = new PrismaClient();
  try {
    const passage = await p.clozePassage.findFirst({
      where: { title: 'Smoke Test - The Cat' },
      include: { blanks: { orderBy: { position: 'asc' } } },
    });
    if (!passage) throw new Error('Smoke passage missing — run _smoke_cloze.js first');
    console.log('Passage:', passage.idClozePassage);
    console.log('Blanks:', passage.blanks.map(b => ({ pos: b.position, ans: b.correctAnswer })));

    // Get or create a test user
    let user = await p.user.findFirst({ where: { email: 'smoke@test.local' } });
    if (!user) {
      user = await p.user.create({
        data: {
          idUser: randomUUID(),
          email: 'smoke@test.local',
          password: 'x',
          nameUser: 'Smoke Test User',
        },
      });
      console.log('Created test user:', user.idUser);
    } else {
      console.log('Reusing test user:', user.idUser);
    }

    // Start attempt
    const attempt = await p.clozeAttempt.create({
      data: { idUser: user.idUser, idClozePassage: passage.idClozePassage, totalBlanks: passage.blanks.length },
    });
    console.log('Started attempt:', attempt.idClozeAttempt);

    // Simulate submit: 2 correct, 1 wrong
    const userAnswers = ['Cat', 'dog', 'SLEPT']; // b1=correct, b2=wrong, b3=correct
    let correctCount = 0;
    const results = [];
    for (let i = 0; i < passage.blanks.length; i++) {
      const blank = passage.blanks[i];
      const userNorm = userAnswers[i].trim().toLowerCase();
      const expected = (blank.correctAnswer || '').trim().toLowerCase();
      const isCorrect = expected.length > 0 && userNorm === expected;
      if (isCorrect) correctCount++;
      results.push({ blankId: blank.idClozeBlank, userAnswer: userAnswers[i], isCorrect, expected });
    }

    await p.$transaction(async (tx) => {
      for (const r of results) {
        await tx.clozeBlankResult.create({
          data: {
            idClozeAttempt: attempt.idClozeAttempt,
            idClozeBlank: r.blankId,
            userAnswer: r.userAnswer,
            isCorrect: r.isCorrect,
          },
        });
      }
      await tx.clozeAttempt.update({
        where: { idClozeAttempt: attempt.idClozeAttempt },
        data: { correctCount, finishedAt: new Date() },
      });
    });

    console.log('Grading results:', results);
    console.log('correctCount:', correctCount, '/', passage.blanks.length);

    // Verify
    const reloaded = await p.clozeAttempt.findUnique({
      where: { idClozeAttempt: attempt.idClozeAttempt },
      include: { results: { orderBy: { blank: { position: 'asc' } } } },
    });
    console.log('Persisted attempt.correctCount:', reloaded.correctCount);
    console.log('Persisted attempt.finishedAt set:', reloaded.finishedAt !== null);
    console.log('Persisted results count:', reloaded.results.length);

    // Cleanup test user (keep test passage for FE testing)
    await p.clozeBlankResult.deleteMany({ where: { idClozeAttempt: attempt.idClozeAttempt } });
    await p.clozeAttempt.delete({ where: { idClozeAttempt: attempt.idClozeAttempt } });
    await p.user.delete({ where: { idUser: user.idUser } });
    console.log('Cleaned up attempt + user. Passage retained for FE test.');
  } finally {
    await p.$disconnect();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
