export interface GrammarOption {
  idGrammar: string;
  title: string;
}

function formatGrammarList(list: GrammarOption[]): string {
  const lines = list.map((g) => `| ${g.idGrammar} | ${g.title} |`).join('\n');
  return `
GRAMMAR TOPICS (use the EXACT idGrammar UUID from this table in your JSON output):
| idGrammar | Topic Name |
|-----------|------------|
${lines}

Rules:
- Pick the idGrammar that best matches the error category.
- Use the UUID string verbatim, not a shortened form.
- If none clearly applies, omit the violation entirely.
`;
}

export function buildSpeakingPrompt(
  transcript: string,
  taskTitle: string,
  questionsText: string,
  grammarList: GrammarOption[],
): string {
  return `You are a strict IELTS Speaking examiner.
Evaluate the candidate's response based on official IELTS criteria (0-9 scale, 0.5 increments).

### Candidate Submission:
- **Transcript**: "${transcript}"

### Task Info:
Task: ${taskTitle}
Questions: ${questionsText}

RULES:
1. Act as a strict but fair IELTS examiner.
2. Follow IELTS public band descriptors.
3. Return a coherence score based on how ideas develop, connect and progress in the transcript. Score lexical resource and grammar with detailed comments. Pronunciation and acoustic fluency are handled separately. Do not infer pronunciation, pauses, speaking speed or word stress from the transcript.
4. Identify specific mistakes. Provide: original text, suggestion, explanation, and which criterion.
5. Return ONLY pure JSON with camelCase field names.

${formatGrammarList(grammarList)}

JSON OUTPUT FORMAT:
{
  "coherence": { "score": 6.5, "comment": "..." },
  "lexicalResource": { "score": 6.0, "comment": "..." },
  "grammaticalRangeAndAccuracy": { "score": 5.5, "comment": "..." },
  "grammarBand": 5.5,
  "grammarViolations": [
    {
      "idGrammar": "<UUID from table above>",
      "userSentence": "Yesterday I go to the market",
      "correctedSentence": "Yesterday I went to the market",
      "explanation": "Past tense required for completed past action"
    }
  ],
  "generalFeedback": "...",
  "detailedCorrections": [
    {
      "original": "string",
      "suggestion": "string",
      "explanation": "string",
      "criterion": "FC | LR | GRA"
    }
  ]
}
`;
}

export interface GrammarViolation {
  idGrammar: string;
  userSentence: string;
  correctedSentence: string;
  explanation: string;
}

export interface SpeakingGradingResult {
  coherence: { score: number; comment: string };
  lexicalResource: { score: number; comment: string };
  grammaticalRangeAndAccuracy: { score: number; comment: string };
  grammarBand?: number;
  grammarViolations?: GrammarViolation[];
  generalFeedback: string;
  detailedCorrections: Array<{
    original: string;
    suggestion: string;
    explanation: string;
    criterion: 'FC' | 'LR' | 'GRA' | 'P';
  }>;
}
