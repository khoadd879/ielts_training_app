import axios from 'axios';
import { WRITING_SYSTEM_PROMPT } from '../prompts/writing.prompt';

export class WritingModelBusyError extends Error {}

export function createLocalLLMService(
  endpoint = process.env.WRITING_MODEL_URL || 'http://127.0.0.1:11435',
  timeoutMs = Number(process.env.WRITING_MODEL_TIMEOUT_MS || '540000'),
) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error('WRITING_MODEL_TIMEOUT_MS must be a positive integer');
  }
  const url = new URL('/grade-writing', endpoint);

  return {
    async isReady(): Promise<boolean> {
      try {
        const { data } = await axios.get<{ ready?: unknown }>(new URL('/health', url).href, {
          timeout: 3000, maxRedirects: 0, proxy: false,
        });
        return data?.ready === true;
      } catch {
        return false;
      }
    },
    async chatcompletion(prompt: string, compactResponse = false): Promise<string> {
      let data: { text?: unknown };
      try {
        ({ data } = await axios.post<{ text?: unknown }>(url.href, {
          system: compactResponse
            ? `${WRITING_SYSTEM_PROMPT} Output a complete, compact object. Use one short sentence per criterion and leave both correction arrays empty.`
            : WRITING_SYSTEM_PROMPT,
          prompt,
        }, { timeout: timeoutMs, maxRedirects: 0, proxy: false }));
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 503) {
          throw new WritingModelBusyError('Local Writing model is busy');
        }
        const reason = axios.isAxiosError(error)
          ? error.response?.status ?? error.code ?? 'request failed'
          : 'request failed';
        throw new Error(`Local Writing model request failed (${reason})`);
      }

      if (typeof data?.text !== 'string' || !data.text.trim()) {
        throw new Error('Local Writing model returned an empty response');
      }
      return data.text;
    },
  };
}
