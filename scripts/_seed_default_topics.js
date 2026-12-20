/**
 * Seed default topics + assign VocabSeed + link existing cloze passages.
 *
 * Idempotent: re-running won't duplicate topics (checks by name).
 * Run AFTER `_seed_cloze_test_data.js` to re-link passages to default topics.
 *
 * Usage: cd ielts_training_app && node scripts/_seed_default_topics.js
 */
const { PrismaClient } = require('@prisma/client');

const DEFAULT_TOPICS = [
  {
    name: 'Crime',
    words: ['crime', 'police', 'law', 'court', 'theft', 'punishment', 'suspect', 'evidence'],
  },
  {
    name: 'Cooking',
    words: ['cooking', 'recipe', 'ingredient', 'flavor', 'kitchen', 'meal', 'taste', 'nutrition'],
  },
  {
    name: 'Education',
    words: ['education', 'school', 'student', 'teacher', 'university', 'curriculum', 'academic', 'knowledge'],
  },
  {
    name: 'Environment',
    words: ['environment', 'climate', 'pollution', 'nature', 'habitat', 'biodiversity', 'sustainability', 'ecosystem'],
  },
  {
    name: 'Technology',
    words: ['technology', 'digital', 'computer', 'software', 'innovation', 'internet', 'automation', 'data'],
  },
  {
    name: 'Health',
    words: ['health', 'exercise', 'wellness', 'medicine', 'prevention', 'disease', 'nutrition', 'fitness'],
  },
  {
    name: 'Society',
    words: ['society', 'community', 'culture', 'population', 'demographic', 'tradition', 'generation', 'citizen'],
  },
  {
    name: 'Work',
    words: ['employment', 'profession', 'career', 'salary', 'economy', 'business', 'industry', 'workforce'],
  },
  {
    name: 'Sports',
    words: ['sport', 'athlete', 'training', 'competition', 'fitness', 'team', 'tournament', 'stadium'],
  },
  {
    name: 'Arts',
    words: ['art', 'music', 'painting', 'literature', 'theater', 'sculpture', 'gallery', 'performance'],
  },
];

(async () => {
  const p = new PrismaClient();
  try {
    console.log(`\n=== Step 1: Create ${DEFAULT_TOPICS.length} default topics ===\n`);

    const topicByName = new Map();
    for (const def of DEFAULT_TOPICS) {
      const existing = await p.topic.findFirst({
        where: { nameTopic: { equals: def.name, mode: 'insensitive' }, idUser: null },
      });
      let topic;
      if (existing) {
        topic = existing;
        console.log(`  · "${def.name}" already exists (${topic.idTopic})`);
      } else {
        topic = await p.topic.create({
          data: { nameTopic: def.name, idUser: null, isDefault: true },
        });
        console.log(`  ✓ Created "${def.name}" (${topic.idTopic})`);
      }
      topicByName.set(def.name, topic.idTopic);
    }

    console.log(`\n=== Step 2: Assign VocabSeed to each topic ===\n`);
    for (const def of DEFAULT_TOPICS) {
      const idTopic = topicByName.get(def.name);
      const seeds = await p.vocabSeed.findMany({
        where: { word: { in: def.words } },
        select: { idSeed: true, word: true },
      });

      let assigned = 0;
      let missing = [];
      for (const seed of seeds) {
        await p.topicVocabSeed.upsert({
          where: { idTopic_idVocabSeed: { idTopic, idVocabSeed: seed.idSeed } },
          create: { idTopic, idVocabSeed: seed.idSeed },
          update: {},
        });
        assigned++;
      }
      const found = new Set(seeds.map((s) => s.word));
      missing = def.words.filter((w) => !found.has(w));
      console.log(
        `  "${def.name}": assigned ${assigned}/${def.words.length} seeds` +
          (missing.length ? ` (missing: ${missing.join(', ')})` : ''),
      );
    }

    console.log(`\n=== Step 3: Link existing test passages to default topics ===\n`);
    // Map existing cloze passages (from _seed_cloze_test_data.js) to default
    // topics based on title keyword match.
    const PASSAGE_TOPIC_MAP = [
      { passage: 'Modern Education System (Easy)', topic: 'Education' },
      { passage: 'Climate Change Challenges (Medium)', topic: 'Environment' },
      { passage: 'Digital Health Revolution (Hard)', topic: 'Health' },
    ];

    let linked = 0;
    for (const { passage, topic } of PASSAGE_TOPIC_MAP) {
      const pg = await p.clozePassage.findFirst({
        where: { title: passage },
        select: { idClozePassage: true, idTopic: true },
      });
      const idTopic = topicByName.get(topic);
      if (!pg || !idTopic) continue;
      if (pg.idTopic === idTopic) {
        console.log(`  · "${passage}" already linked to "${topic}"`);
        continue;
      }
      await p.clozePassage.update({
        where: { idClozePassage: pg.idClozePassage },
        data: { idTopic },
      });
      console.log(`  ✓ Linked "${passage}" → "${topic}"`);
      linked++;
    }

    console.log(`\n=== Step 4: Summary ===\n`);
    const counts = await Promise.all([
      p.topic.count({ where: { isDefault: true } }),
      p.topicVocabSeed.count(),
      p.clozePassage.count({ where: { isActive: true, idTopic: { not: null } } }),
    ]);
    console.log(`Default topics: ${counts[0]}`);
    console.log(`TopicVocabSeed assignments: ${counts[1]}`);
    console.log(`ClozePassages linked to topic: ${counts[2]} / ${await p.clozePassage.count({ where: { isActive: true } })} total`);

    console.log('\n=== Sample ID for testing ===\n');
    const crime = topicByName.get('Crime');
    console.log(`Crime topic idTopic: ${crime}`);
    console.log(`\nTest commands (replace $TOKEN with student JWT):`);
    console.log(`  curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/topic/practice-list/<userId>`);
    console.log(`  curl -H "Authorization: Bearer $TOKEN" http://localhost:3000/topic/${crime}/seeds/<userId>`);
    console.log(`  curl -H "Authorization: Bearer $TOKEN" "http://localhost:3000/cloze/passages?idTopic=${crime}"`);
  } finally {
    await p.$disconnect();
  }
})().catch((e) => {
  console.error('ERROR:', e.message);
  if (e.code) console.error('Code:', e.code);
  process.exit(1);
});
