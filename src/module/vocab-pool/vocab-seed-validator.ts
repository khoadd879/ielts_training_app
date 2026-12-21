import { BadRequestException } from '@nestjs/common';

const VIETNAMESE_CHAR_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
const VALID_ENGLISH_WORD_RE = /^[A-Za-z][A-Za-z\s'-]*[A-Za-z]$|^[A-Za-z]{2,}$/;
const PLACEHOLDER_RE = /^(n\/a|none|null|undefined|tbd|\.\.\.|-)$/i;
const HTML_TAG_RE = /<[^>]+>|&nbsp;|&amp;/i;

export interface VocabSeedQualityInput {
  word?: string;
  meaning?: string;
  phonetic?: string | null;
  ipa?: string | null;
  example?: string | null;
  imageUrl?: string | null;
}

export function cleanTextField(value: string): string {
  return value
    .replace(/[‘’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateVocabSeedFields(
  input: VocabSeedQualityInput,
): string | null {
  if (input.word !== undefined) {
    const w = cleanTextField(input.word);
    if (!w) return 'Từ vựng (word) không được để trống.';
    if (/^\/.*\/$/.test(w) || w.includes('/')) {
      return `Từ vựng không hợp lệ (dính ký hiệu IPA "/"): "${w}"`;
    }
    if (VIETNAMESE_CHAR_RE.test(w)) {
      return `Từ vựng phải là tiếng Anh, không chứa tiếng Việt: "${w}"`;
    }
    if (!VALID_ENGLISH_WORD_RE.test(w)) {
      return `Từ vựng chứa ký tự không hợp lệ: "${w}"`;
    }
  }

  if (input.meaning !== undefined) {
    const m = cleanTextField(input.meaning);
    if (!m) return 'Nghĩa (meaning) không được để trống.';
    if (/^\/.*\/$/.test(m)) {
      return `Nghĩa không hợp lệ (đang chứa phiên âm IPA): "${m}"`;
    }
    if (PLACEHOLDER_RE.test(m) || HTML_TAG_RE.test(m)) {
      return `Nghĩa chứa dữ liệu rác/placeholder: "${m}"`;
    }
    if (input.word !== undefined && m.toLowerCase() === cleanTextField(input.word).toLowerCase()) {
      return `Nghĩa không được trùng nguyên xi với từ vựng: "${m}"`;
    }
  }

  for (const field of ['phonetic', 'ipa'] as const) {
    const raw = input[field];
    if (typeof raw === 'string' && raw.trim().length > 0) {
      const p = cleanTextField(raw);
      if (VIETNAMESE_CHAR_RE.test(p)) {
        return `Phiên âm (${field}) không được chứa tiếng Việt (nghi lệch cột): "${p}"`;
      }
      if (HTML_TAG_RE.test(p) || PLACEHOLDER_RE.test(p)) {
        return `Phiên âm (${field}) không hợp lệ: "${p}"`;
      }
    }
  }

  if (typeof input.example === 'string' && input.example.trim().length > 0) {
    const ex = cleanTextField(input.example);
    if (HTML_TAG_RE.test(ex) || PLACEHOLDER_RE.test(ex)) {
      return `Câu ví dụ chứa dữ liệu không hợp lệ: "${ex}"`;
    }
  }

  if (typeof input.imageUrl === 'string' && input.imageUrl.trim().length > 0) {
    const url = input.imageUrl.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      return `URL ảnh (imageUrl) phải bắt đầu bằng http:// hoặc https://: "${url}"`;
    }
  }

  return null;
}

export function assertValidVocabSeedFields(input: VocabSeedQualityInput): void {
  const err = validateVocabSeedFields(input);
  if (err) {
    throw new BadRequestException(err);
  }
}

export function sanitizeVocabSeedDto<T extends VocabSeedQualityInput>(dto: T): T {
  const out = { ...dto };
  if (typeof out.word === 'string') out.word = cleanTextField(out.word);
  if (typeof out.meaning === 'string') out.meaning = cleanTextField(out.meaning);
  if (typeof out.phonetic === 'string') out.phonetic = cleanTextField(out.phonetic);
  if (typeof out.ipa === 'string') out.ipa = cleanTextField(out.ipa);
  if (typeof out.example === 'string') out.example = cleanTextField(out.example);
  if (typeof out.imageUrl === 'string') {
    const trimmed = out.imageUrl.trim();
    out.imageUrl = trimmed.length > 0 ? trimmed : null;
  }
  assertValidVocabSeedFields(out);
  return out;
}
