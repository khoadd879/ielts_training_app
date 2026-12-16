import { File } from 'node:buffer';
import axios from 'axios';

export async function downloadSpeakingAudio(url: string): Promise<Buffer> {
  const { data } = await axios.get<ArrayBuffer>(url, {
    responseType: 'arraybuffer', timeout: 20_000, maxContentLength: 25 * 1024 * 1024,
  });
  return Buffer.from(data);
}

export function speakingAudioFile(audio: Buffer): File {
  const wav = audio.subarray(0, 4).toString() === 'RIFF' &&
    audio.subarray(8, 12).toString() === 'WAVE';
  return new File([Uint8Array.from(audio)], wav ? 'audio.wav' : 'audio.webm', {
    type: wav ? 'audio/wav' : 'audio/webm',
  });
}
