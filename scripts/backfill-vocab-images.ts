import * as fs from 'node:fs';
import * as path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { CURATED_IELTS_VOCAB_SEEDS } from '../prisma/vocab-seed-data';
import { cleanTextField } from '../src/module/vocab-pool/vocab-seed-validator';

const OUTPUT_PATH = path.resolve(__dirname, '../prisma/vocab-seed-images.json');
const USER_AGENT = 'IELTSTrainingAppVocabBot/1.0 (https://github.com/ielts-training-app)';
const ALLOWED_MIME = /^image\/(jpeg|jpg|png|webp)$/i;

async function fetchWikimediaThumb(query: string): Promise<string | null> {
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
      iiprop: 'url|mime|size',
      iiurlwidth: '480',
    }).toString();

  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
  });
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

async function run() {
  const applyDb = process.argv.includes('--apply-db');
  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const maxItems = limitArg ? Number(limitArg.split('=')[1]) : CURATED_IELTS_VOCAB_SEEDS.length;

  let existing: Record<string, string> = {};
  if (fs.existsSync(OUTPUT_PATH)) {
    existing = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf-8'));
  }

  let fetched = 0;
  let skipped = 0;
  let missed = 0;

  for (let i = 0; i < Math.min(maxItems, CURATED_IELTS_VOCAB_SEEDS.length); i++) {
    const entry = CURATED_IELTS_VOCAB_SEEDS[i];
    const key = cleanTextField(entry.word).toLowerCase();
    if (existing[key]) {
      skipped++;
      continue;
    }

    try {
      const thumb = await fetchWikimediaThumb(entry.word);
      if (thumb) {
        existing[key] = thumb;
        fetched++;
      } else {
        missed++;
      }
    } catch {
      missed++;
    }

    if ((fetched + missed) % 20 === 0) {
      fs.writeFileSync(OUTPUT_PATH, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
      console.log(`Progress ${i + 1}/${maxItems}: fetched=${fetched}, skipped=${skipped}, missed=${missed}`);
    }
    await new Promise((r) => setTimeout(r, 150));
  }

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(existing, null, 2) + '\n', 'utf-8');
  console.log(`Done! Saved ${Object.keys(existing).length} image URLs to ${OUTPUT_PATH}`);

  if (applyDb) {
    const prisma = new PrismaClient();
    try {
      const seeds = await prisma.vocabSeed.findMany({
        where: { imageUrl: null },
        select: { idSeed: true, word: true },
      });
      let updated = 0;
      for (const s of seeds) {
        const url = existing[s.word.trim().toLowerCase()];
        if (!url) continue;
        await prisma.vocabSeed.update({
          where: { idSeed: s.idSeed },
          data: { imageUrl: url },
        });
        updated++;
      }
      console.log(`Applied imageUrl to ${updated} VocabSeed rows in DB.`);
    } finally {
      await prisma.$disconnect();
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
