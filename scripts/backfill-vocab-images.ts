import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { CURATED_IELTS_VOCAB_SEEDS } from '../prisma/vocab-seed-data';
import { cleanTextField } from '../src/module/vocab-pool/vocab-seed-validator';

const OUTPUT_PATH = path.resolve(__dirname, '../prisma/vocab-seed-images.json');
const USER_AGENT =
  'IELTSTrainingAppVocabBot/1.0 (https://github.com/ielts-training-app; educational-ielts-app)';
const ALLOWED_MIME = /^image\/(jpeg|jpg|png|webp)$/i;

async function fetchWikipediaThumb(query: string): Promise<string | null> {
  const url =
    'https://en.wikipedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      format: 'json',
      generator: 'search',
      gsrsearch: query,
      gsrlimit: '4',
      prop: 'pageimages',
      piprop: 'thumbnail',
      pithumbsize: '480',
    }).toString();

  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) return null;
  const json = (await res.json()) as any;
  const pages = Object.values(json?.query?.pages || {}) as any[];
  pages.sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const page of pages) {
    const src = page?.thumbnail?.source;
    if (
      typeof src === 'string' &&
      /^https:\/\//i.test(src) &&
      /\.(jpe?g|png|webp)(\?|$)/i.test(src)
    ) {
      return src;
    }
  }
  return null;
}

async function fetchWikimediaCommonsThumb(query: string): Promise<string | null> {
  const url =
    'https://commons.wikimedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      format: 'json',
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: `${query} filetype:bitmap`,
      gsrlimit: '5',
      prop: 'imageinfo',
      iiprop: 'url|mime',
      iiurlwidth: '480',
    }).toString();

  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) return null;
  const json = (await res.json()) as any;
  const pages = Object.values(json?.query?.pages || {}) as any[];
  for (const page of pages) {
    const info = page?.imageinfo?.[0];
    if (!info) continue;
    if (!ALLOWED_MIME.test(info.mime || '')) continue;
    const thumb = info.thumburl || info.url;
    if (typeof thumb === 'string' && /^https:\/\//i.test(thumb)) {
      return thumb;
    }
  }
  return null;
}

async function findIllustration(word: string, topic?: string): Promise<string | null> {
  // 1. Wikipedia pageimages for exact word (cleanest editorial photos)
  const wikiExact = await fetchWikipediaThumb(word);
  if (wikiExact) return wikiExact;

  // 2. Wikimedia Commons bitmap search for word
  const commonsExact = await fetchWikimediaCommonsThumb(word);
  if (commonsExact) return commonsExact;

  // 3. Fallback: Wikipedia search with topic context (helps abstract verbs/adjectives)
  if (topic) {
    const wikiTopic = await fetchWikipediaThumb(`${word} ${topic}`);
    if (wikiTopic) return wikiTopic;

    const commonsTopic = await fetchWikimediaCommonsThumb(`${word} ${topic}`);
    if (commonsTopic) return commonsTopic;
  }

  return null;
}

async function run() {
  const applyDb = process.argv.includes('--apply-db');
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const maxItems = limitArg
    ? Number(limitArg.split('=')[1])
    : CURATED_IELTS_VOCAB_SEEDS.length;

  let existing: Record<string, string> = {};
  if (fs.existsSync(OUTPUT_PATH)) {
    existing = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf-8'));
  }

  const entries = CURATED_IELTS_VOCAB_SEEDS.slice(0, maxItems);
  const pending = entries.filter((e) => !existing[cleanTextField(e.word).toLowerCase()]);

  console.log(
    `Total entries: ${entries.length} | Already cached: ${entries.length - pending.length} | To fetch: ${pending.length}`,
  );

  let fetched = 0;
  let missed = 0;
  const CONCURRENCY = 2;

  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    const batch = pending.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (entry) => {
        const key = cleanTextField(entry.word).toLowerCase();
        try {
          const thumb = await findIllustration(entry.word, entry.topic);
          if (thumb) {
            existing[key] = thumb;
            fetched++;
          } else {
            missed++;
          }
        } catch {
          missed++;
        }
      }),
    );

    if ((i + CONCURRENCY) % 25 === 0 || i + CONCURRENCY >= pending.length) {
      fs.writeFileSync(OUTPUT_PATH, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
      console.log(
        `Progress ${Math.min(i + CONCURRENCY, pending.length)}/${pending.length}: fetched=${fetched}, missed=${missed}, totalCached=${Object.keys(existing).length}`,
      );
    }
    await new Promise((r) => setTimeout(r, 400));
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
  console.log(`Saved ${Object.keys(existing).length} image URLs to ${OUTPUT_PATH}`);

  if (applyDb) {
    const prisma = new PrismaClient();
    try {
      const seeds = await prisma.vocabSeed.findMany({
        select: { idSeed: true, word: true, imageUrl: true },
      });
      let updated = 0;
      let alreadyHad = 0;
      for (const s of seeds) {
        if (s.imageUrl) {
          alreadyHad++;
          continue;
        }
        const url = existing[s.word.trim().toLowerCase()];
        if (!url) continue;
        await prisma.vocabSeed.update({
          where: { idSeed: s.idSeed },
          data: { imageUrl: url },
        });
        updated++;
      }
      const finalWithImages = await prisma.vocabSeed.count({
        where: { imageUrl: { not: null } },
      });
      const totalSeeds = await prisma.vocabSeed.count();
      console.log(
        `DB VocabSeed updated: +${updated} (already had ${alreadyHad}) => ${finalWithImages}/${totalSeeds} seeds now have images!`,
      );
    } finally {
      await prisma.$disconnect();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
