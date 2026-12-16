import { buildSpeakingFeedback, getAcousticScores } from '../services/acoustic-scoring';
import { Channel } from 'amqplib';
import { downloadSpeakingAudio } from '../services/speaking-audio';
import { GradingSpeakMessage } from '@ai-workers/shared/types/messages';
import { createGroqService } from '../services/groq.service';
import { createNeonService } from '../services/neon.service';
import { buildSpeakingPrompt, SpeakingGradingResult } from '../prompts/speaking.prompt';

const RETRY_CONFIG = {
  maxRetries: 3,
  backoffMs: [1000, 2000, 4000],
};

export async function processSpeakGrading(
  msg: GradingSpeakMessage,
  channel: Channel,
): Promise<void> {
  const groq = createGroqService();
  const neon = createNeonService();

  let transcript = msg.transcript?.trim();
  let audioBuffer: Buffer | undefined;
  let lastError: unknown;

  // Step 1: Transcribe audio if no transcript provided
  if (!transcript) {
    for (let attempt = 0; attempt < RETRY_CONFIG.maxRetries; attempt++) {
      try {
        console.log(`Transcribing audio for: ${msg.submissionId}`);
        audioBuffer ??= await downloadSpeakingAudio(msg.audioUrl);
        transcript = (await groq.transcribeAudio(audioBuffer)).trim();
        console.log(`Transcription completed: ${transcript.substring(0, 50)}...`);
        if (!transcript) throw new Error('Transcript is empty');
        break;
      } catch (error) {
        lastError = error;
        console.error(`Transcription attempt ${attempt + 1} failed:`, error);

        if (attempt < RETRY_CONFIG.maxRetries - 1) {
          await new Promise((resolve) =>
            setTimeout(resolve, RETRY_CONFIG.backoffMs[attempt]),
          );
        }
      }
    }

    if (!transcript) {
      console.error('Transcription failed after all retries');
      const applied = await neon.updateSpeakingSubmission(msg.submissionId, msg.gradingRevision, {
        aiGradingStatus: 'FAILED',
        aiOverallScore: 0,
        aiDetailedFeedback: {
          error: 'Transcription failed',
        },
        gradedAt: new Date(),
      });
      if (!applied) {
        await neon.disconnect();
        return;
      }

      // Refund credits or subscription quota for failed grading
      try {
        const submission = await neon.getSpeakingSubmissionWithRefund(msg.submissionId);

        if (submission) {
          // REFUND OPTION 1: Subscription quota (if was used)
          if (msg.usedSubscriptionQuota) {
            await neon.refundSubscriptionQuota(submission.idUser, 2);
            console.log(`Refunded 2 subscription quota for user ${submission.idUser}`);
          }

          // REFUND OPTION 2: Credits (if credit transaction was used)
          if (submission.idCreditTransaction) {
            await neon.refundCredits(submission.idUser, 0, undefined, msg.submissionId);
            console.log(`Refunded credits for user ${submission.idUser}`);
          }
        }
      } catch (refundError) {
        console.error('Failed to refund credits/quota:', refundError);
      }
      // Don't rethrow - grading already failed, we don't want to retry the refund

      await neon.disconnect();
      return;
    }
  }

  const acoustic = getAcousticScores(msg.audioUrl, transcript, audioBuffer);

  // Step 2: Grade the transcript
  for (let attempt = 0; attempt < RETRY_CONFIG.maxRetries; attempt++) {
    try {
      const grammarList = await neon.getGrammarList();
      const prompt = buildSpeakingPrompt(
        transcript,
        msg.taskTitle,
        msg.questionsText,
        grammarList,
      );

      const responseText = await groq.chatcompletion(prompt);

      const cleanJson = responseText
        .replace(/```json/gi, '')
        .replace(/```/g, '')
        .trim();

      const result = JSON.parse(cleanJson) as SpeakingGradingResult;

      const applied = await neon.updateSpeakingSubmission(msg.submissionId, msg.gradingRevision, {
        aiGradingStatus: 'COMPLETED',
        transcript,
        ...buildSpeakingFeedback(result, await acoustic),
        gradedAt: new Date(),
      });
      if (!applied) {
        await neon.disconnect();
        return;
      }

      // Save grammar violations for tracking
      if (result.grammarViolations && result.grammarViolations.length > 0) {
        await neon.saveGrammarViolations(
          msg.userId,
          'SPEAKING',
          msg.submissionId,
          result.grammarViolations,
        );
      }

      await neon.disconnect();
      return;
    } catch (error) {
      lastError = error;
      console.error(`Grading attempt ${attempt + 1} failed:`, error);

      if (attempt < RETRY_CONFIG.maxRetries - 1) {
        await new Promise((resolve) =>
          setTimeout(resolve, RETRY_CONFIG.backoffMs[attempt]),
        );
      }
    }
  }

  // All retries failed
  const applied = await neon.updateSpeakingSubmission(msg.submissionId, msg.gradingRevision, {
    aiGradingStatus: 'FAILED',
    transcript,
    aiOverallScore: 0,
    aiDetailedFeedback: {
      error: lastError instanceof Error ? lastError.message : String(lastError),
    },
    gradedAt: new Date(),
  });
  if (!applied) {
    await neon.disconnect();
    return;
  }

  // Refund credits or subscription quota for failed grading
  try {
    const submission = await neon.getSpeakingSubmissionWithRefund(msg.submissionId);

    if (submission) {
      // REFUND OPTION 1: Subscription quota (if was used)
      if (msg.usedSubscriptionQuota) {
        await neon.refundSubscriptionQuota(submission.idUser, 2);
        console.log(`Refunded 2 subscription quota for user ${submission.idUser}`);
      }

      // REFUND OPTION 2: Credits (if credit transaction was used)
      if (submission.idCreditTransaction) {
        await neon.refundCredits(submission.idUser, 0, undefined, msg.submissionId);
        console.log(`Refunded credits for user ${submission.idUser}`);
      }
    }
  } catch (refundError) {
    console.error('Failed to refund credits/quota:', refundError);
  }
  // Don't rethrow - grading already failed, we don't want to retry the refund

  await neon.disconnect();
}
