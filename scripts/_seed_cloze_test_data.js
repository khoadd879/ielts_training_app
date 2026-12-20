/**
 * Seed test data cho Cloze module — chạy thủ công khi DB online.
 *
 * Usage:
 *   cd ielts_training_app && node scripts/_seed_cloze_test_data.js
 *
 * Output: in ra console các passage IDs + verified seed IDs để test FE / API.
 *
 * Idempotent: chạy lại nhiều lần OK — dùng title unique + upsert isVerified.
 * KHÔNG xóa data cũ (để không phá test passage khác).
 */
const { PrismaClient, ClozeAuthor } = require('@prisma/client');

// 30 từ vựng IELTS phổ biến — đa dạng 4 topic (education, environment,
// technology, health). Đánh verified để admin endpoint chấp nhận tạo
// passage link tới.
const VERIFY_WORDS = [
  // Education
  'education', 'study', 'learn', 'student', 'teacher', 'school', 'university',
  'knowledge', 'curriculum', 'academic',
  // Environment
  'environment', 'pollution', 'climate', 'nature', 'ecosystem', 'sustainability',
  'biodiversity', 'habitat', 'conservation',
  // Technology
  'technology', 'digital', 'computer', 'internet', 'innovation', 'software',
  'automation', 'data', 'network',
  // Health
  'health', 'exercise', 'nutrition', 'medicine', 'wellness', 'prevention',
];

// 3 passage IELTS-style với placeholders {{N}} matching blanks[].position
const PASSAGES = [
  {
    title: 'Modern Education System (Easy)',
    difficulty: 1,
    passageText:
      'The {{1}} system in modern {{2}} relies heavily on {{3}} and {{4}} to prepare students for future challenges. Traditional {{5}} methods are being supplemented by digital tools.',
    blanks: [
      { position: 1, word: 'education' },
      { position: 2, word: 'society' },     // fallback correctAnswer nếu không có seed
      { position: 3, word: 'technology' },
      { position: 4, word: 'innovation' },
      { position: 5, word: 'curriculum' },
    ],
  },
  {
    title: 'Climate Change Challenges (Medium)',
    difficulty: 2,
    passageText:
      '{{1}} change is one of the most pressing issues of our time. Rising {{2}} levels, destruction of {{3}}, and loss of {{4}} all threaten {{5}} on Earth.',
    blanks: [
      { position: 1, word: 'Climate' },     // intentional capitalize để test case-insensitive
      { position: 2, word: 'pollution' },
      { position: 3, word: 'habitat' },
      { position: 4, word: 'biodiversity' },
      { position: 5, word: 'life' },
    ],
  },
  {
    title: 'Digital Health Revolution (Hard)',
    difficulty: 3,
    passageText:
      'The {{1}} revolution has transformed how we approach {{2}} and {{3}}. With {{4}} tracking and {{5}} insights, individuals can take greater control of their {{6}}.',
    blanks: [
      { position: 1, word: 'digital' },
      { position: 2, word: 'health' },
      { position: 3, word: 'wellness' },
      { position: 4, word: 'data' },
      { position: 5, word: 'nutrition' },
      { position: 6, word: 'prevention' },
    ],
  },
];

(async () => {
  const p = new PrismaClient();
  try {
    // ── 1. Mark verified ────────────────────────────────────────────────
    console.log(`\n=== Step 1: Mark ${VERIFY_WORDS.length} words as isVerified ===\n`);
    const verifiedSeeds = await p.vocabSeed.findMany({
      where: { word: { in: VERIFY_WORDS } },
      select: { idSeed: true, word: true, tier: true, isVerified: true },
    });

    let newlyVerified = 0;
    for (const seed of verifiedSeeds) {
      if (!seed.isVerified) {
        await p.vocabSeed.update({
          where: { idSeed: seed.idSeed },
          data: { isVerified: true },
        });
        newlyVerified++;
      }
    }

    console.log(`Found ${verifiedSeeds.length}/${VERIFY_WORDS.length} target words in VocabSeed`);
    console.log(`Newly verified: ${newlyVerified} (already verified: ${verifiedSeeds.length - newlyVerified})`);
    if (verifiedSeeds.length < VERIFY_WORDS.length) {
      const missing = VERIFY_WORDS.filter(
        (w) => !verifiedSeeds.find((s) => s.word.toLowerCase() === w.toLowerCase()),
      );
      console.log(`Missing words (skipped): ${missing.join(', ')}`);
    }

    // Build a quick lookup: word (lowercase) → idSeed
    const wordToSeed = new Map();
    for (const s of verifiedSeeds) {
      wordToSeed.set(s.word.toLowerCase(), s.idSeed);
    }

    // ── 2. Create passages ──────────────────────────────────────────────
    console.log(`\n=== Step 2: Create ${PASSAGES.length} test passages ===\n`);

    const createdPassages = [];
    for (const passage of PASSAGES) {
      // Idempotent: xóa passage cũ cùng title trước khi tạo
      const existing = await p.clozePassage.findFirst({
        where: { title: passage.title },
        select: { idClozePassage: true },
      });
      if (existing) {
        await p.clozeBlank.deleteMany({ where: { idClozePassage: existing.idClozePassage } });
        await p.clozePassage.delete({ where: { idClozePassage: existing.idClozePassage } });
        console.log(`Replaced existing: "${passage.title}"`);
      }

      const blanksData = passage.blanks.map((b) => {
        const seedId = wordToSeed.get(b.word.toLowerCase());
        return {
          position: b.position,
          idVocabSeed: seedId ?? null,
          correctAnswer: seedId ? null : b.word,
        };
      });

      const created = await p.clozePassage.create({
        data: {
          title: passage.title,
          passageText: passage.passageText,
          difficulty: passage.difficulty,
          isActive: true,
          createdBy: ClozeAuthor.ADMIN,
          blanks: { create: blanksData },
        },
        include: { blanks: { orderBy: { position: 'asc' } } },
      });

      createdPassages.push(created);
      console.log(`\n✓ Created: "${created.title}"`);
      console.log(`  idClozePassage: ${created.idClozePassage}`);
      console.log(`  difficulty: ${created.difficulty}`);
      console.log(`  total blanks: ${created.blanks.length}`);
      console.log(`  blanks:`);
      for (const b of created.blanks) {
        const linkedWord = b.idVocabSeed
          ? verifiedSeeds.find((s) => s.idSeed === b.idVocabSeed)?.word
          : null;
        console.log(
          `    position=${b.position}  ` +
            (linkedWord
              ? `→ VocabSeed "${linkedWord}" (verified)`
              : `→ correctAnswer="${b.correctAnswer}" (no seed)`),
        );
      }
    }

    // ── 3. Summary + test commands ──────────────────────────────────────
    console.log('\n=== Step 3: Summary ===\n');
    console.log(`Total active passages now: ${await p.clozePassage.count({ where: { isActive: true } })}`);
    console.log(`Total verified VocabSeed rows: ${await p.vocabSeed.count({ where: { isVerified: true } })}`);

    console.log('\n=== Test commands (replace TOKEN with your student JWT) ===\n');
    console.log('# 1. List passages');
    console.log(`curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/cloze/passages\n`);
    console.log('# 2. Get passage detail (anti-cheat: strips correctAnswer)');
    const firstId = createdPassages[0]?.idClozePassage;
    if (firstId) {
      console.log(`curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/cloze/passages/${firstId}\n`);
    }
    console.log('# 3. Start attempt');
    if (firstId) {
      console.log(`curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \\`);
      console.log(`  -d '{"idClozePassage":"${firstId}"}' http://localhost:3000/cloze/attempts\n`);
    }
    console.log('# 4. Or just open the FE: http://localhost:5173/cloze');
    console.log('   - Login as student, navigate to /cloze');
    console.log('   - Click any passage above to play');
    console.log('   - Submit answers, verify result page shows per-blank feedback');
    console.log('   - Check DB: ClozeAttempt + ClozeBlankResult rows created');
    console.log('   - Check VocabMastery for linked seeds: nextReviewAt should change');
  } finally {
    await p.$disconnect();
  }
})().catch((e) => {
  console.error('ERROR:', e.message);
  if (e.code) console.error('Code:', e.code);
  process.exit(1);
});
