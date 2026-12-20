import { setTimeout as delay } from 'node:timers/promises';
import type { GradingWriteMessage } from '@ai-workers/shared/types/messages';
import { createLocalLLMService, WritingModelBusyError } from '../services/local-llm.service';
import { createNeonService } from '../services/neon.service';
import { parseWritingResult } from '../services/writing-result';
import { buildWritingPrompt } from '../prompts/writing.prompt';

const MAX_ATTEMPTS = 3;

export async function processWriteGrading(msg: GradingWriteMessage): Promise<void> {
  const neon = createNeonService();

  try {
    const llm = createLocalLLMService();
    const grammarList = await neon.getGrammarList();
    const prompt = buildWritingPrompt(msg.submissionText, msg.prompt, msg.type, grammarList);
    const revision = [msg.submissionId, msg.submissionText, msg.gradingRevision] as const;
    let result: ReturnType<typeof parseWritingResult> | undefined;
    let compactResponse = false;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const response = await llm.chatcompletion(prompt, compactResponse);
        compactResponse = true;
        result = parseWritingResult(response);
        break;
      } catch (error) {
        if (error instanceof WritingModelBusyError) throw error;
        console.error(`Local Writing grading attempt ${attempt}/${MAX_ATTEMPTS} failed`, {
          submissionId: msg.submissionId,
          error: error instanceof SyntaxError ? 'Invalid model JSON' : (error as Error).message,
        });
        if (attempt < MAX_ATTEMPTS) await delay(1000 * attempt);
      }
    }

    if (result) {
      const applied = await neon.updateWritingSubmission(...revision, {
        aiGradingStatus: 'COMPLETED',
        aiOverallScore: result.overallScore,
        aiDetailedFeedback: result.feedback,
        gradedAt: new Date(),
      });

      if (applied && result.grammarViolations.length) {
        try {
          await neon.saveGrammarViolations(msg.userId, 'WRITING', msg.submissionId, result.grammarViolations);
        } catch (error) {
          console.error('Failed to store Writing grammar violations:', error);
        }
      }
      return;
    }

    const applied = await neon.updateWritingSubmission(...revision, {
      aiGradingStatus: 'FAILED',
      aiOverallScore: 0,
      aiDetailedFeedback: { error: 'Local Writing model could not grade the submission' },
      gradedAt: new Date(),
    });
    if (!applied) return;

    try {
      const submission = await neon.getWritingSubmissionWithRefund(msg.submissionId);
      if (!submission) return;
      if (msg.usedSubscriptionQuota) await neon.refundSubscriptionQuota(submission.idUser, 1);
      if (submission.idCreditTransaction) await neon.refundCredits(submission.idUser, 0, msg.submissionId);
    } catch (error) {
      console.error('Failed to refund Writing grading credits or quota:', error);
    }
  } finally {
    await neon.disconnect();
  }
}
