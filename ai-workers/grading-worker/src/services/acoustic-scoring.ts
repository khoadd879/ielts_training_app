import axios from 'axios';
import { SpeakingGradingResult } from '../prompts/speaking.prompt';
import { downloadSpeakingAudio, speakingAudioFile } from './speaking-audio';

interface AcousticScores {
  pronunciationBand: number;
  fluencyBand: number;
  diagnostics: string[];
}

function isBand(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 9;
}

export async function getAcousticScores(
  audioUrl: string,
  transcript: string,
  downloadedAudio?: Buffer,
  serviceUrl = process.env.AUDIO_PRON_SERVICE_URL,
): Promise<AcousticScores | null> {
  if (!serviceUrl?.trim()) return null;
  try {
    const audio = downloadedAudio ?? await downloadSpeakingAudio(audioUrl);
    const body = new FormData();
    body.set('file', speakingAudioFile(audio));
    body.set('transcript', transcript);
    const { data } = await axios.post<Partial<AcousticScores>>(
      `${serviceUrl.trim().replace(/\/+$/, '')}/api/v1/score-speaking-acoustic`,
      body,
      { timeout: 60_000 },
    );
    if (!isBand(data?.pronunciationBand) || !isBand(data?.fluencyBand)) return null;
    return {
      pronunciationBand: data.pronunciationBand,
      fluencyBand: data.fluencyBand,
      diagnostics: Array.isArray(data.diagnostics)
        ? data.diagnostics.filter((entry) => typeof entry === 'string')
        : [],
    };
  } catch (error) {
    console.warn('Speaking acoustic scoring unavailable:', axios.isAxiosError(error)
      ? error.code ?? error.response?.status
      : (error as Error).message);
    return null;
  }
}

export function buildSpeakingFeedback(result: SpeakingGradingResult, acoustic: AcousticScores | null) {
  const coherenceScore = result.coherence?.score;
  if (!isBand(coherenceScore)) {
    throw new Error('Invalid Speaking coherence score');
  }
  const fluencyAndCoherence = {
    score: acoustic
      ? Math.round(((70 * acoustic.fluencyBand + 30 * coherenceScore) / 100) * 2) / 2
      : coherenceScore,
    comment: acoustic
      ? `Mạch lạc theo bản chép lời. ${result.coherence.comment}`
      : `Nhận xét dựa trên bản chép lời. ${result.coherence.comment}`,
    coherenceScore,
    acousticFluencyScore: acoustic?.fluencyBand ?? null,
  };

  const pronunciation = acoustic
    ? {
        score: acoustic.pronunciationBand,
        comment: acoustic.diagnostics.join(' ') || 'Điểm phát âm dựa trên bản ghi âm.',
      }
    : null;
  const scores = [
    fluencyAndCoherence.score,
    result.lexicalResource.score,
    result.grammaticalRangeAndAccuracy.score,
    ...(pronunciation ? [pronunciation.score] : []),
  ];
  if (scores.some((score) => !isBand(score))) throw new Error('Invalid Speaking criterion score');

  return {
    aiOverallScore: Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 2) / 2,
    aiDetailedFeedback: {
      fluencyAndCoherence,
      lexicalResource: result.lexicalResource,
      grammaticalRangeAndAccuracy: result.grammaticalRangeAndAccuracy,
      pronunciation,
      scoreBasis: acoustic ? 'acoustic_and_transcript' : 'transcript_only',
      generalFeedback: result.generalFeedback,
      detailedCorrections: (result.detailedCorrections ?? []).filter(
        (correction) => correction.criterion?.toUpperCase() !== 'P',
      ),
    },
  };
}
