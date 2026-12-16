// Exchange names
export const EXCHANGES = {
  GRADING: 'grading.exchange',
  CHATBOT: 'chatbot.exchange',
} as const;

// Queues
export const QUEUES = {
  GRADING_WRITE: 'grading.write',
  GRADING_SPEAK: 'grading.speak',
  GRADING_TRACK_PERF: 'grading.track_perf',
  CHATBOT_ASK: 'chatbot.ask',
  CHATBOT_EMBED: 'chatbot.embed',
  CHATBOT_REPLY: 'chatbot.reply',
  GRADING_FAILED: 'grading.failed',
} as const;

// Routing keys
export const ROUTING_KEYS = {
  WRITE: 'grading.write',
  SPEAK: 'grading.speak',
  TRACK_PERF: 'grading.track_perf',
  ASK: 'chatbot.ask',
  EMBED: 'chatbot.embed',
  REPLY: 'chatbot.reply',
  FAILED: 'grading.failed',
} as const;

// Message types
export interface GradingWriteMessage {
  gradingRevision?: string;
  submissionId: string;
  userId: string;
  type: 'TASK1' | 'TASK2' | 'Task1' | 'Task2';
  submissionText: string;
  prompt: string;
  imageUrl?: string;
  usedSubscriptionQuota?: boolean;
  idCreditTransaction?: string;
}

export interface GradingSpeakMessage {
  gradingRevision?: string;
  submissionId: string;
  userId: string;
  audioUrl: string;
  transcript?: string;
  taskTitle: string;
  questionsText: string;
  usedSubscriptionQuota?: boolean;
  idCreditTransaction?: string;
}

export interface ChatbotAskMessage {
  sessionId: string;
  userId: string;
  message: string;
  conversationHistory?: Array<{sender: 'user' | 'bot'; message: string}>;
}

export interface ChatbotEmbedMessage {
  documentId: string;
  content: string;
  metadata: {
    source: string;
    category: 'ielts_tips' | 'grammar' | 'vocabulary' | 'sample_answers';
    userId?: string;
  };
}

export interface ChatbotReplyMessage {
  sessionId: string;
  userId: string;
  reply: string;
}

export interface GradingFailedMessage {
  originalMessage: GradingWriteMessage | GradingSpeakMessage;
  error: string;
  failedAt: string;
}

export interface ModerationForumMessage {
  postId: string;
  userId: string;
  content: string;
  threadTitle: string;
  hasAttachment: boolean;
  enqueuedAt: string;
}

export interface VocabSuggestMessage {
  jobId: string;
  word: string;
  requestedByUserId: string;
  enqueuedAt: string;
}