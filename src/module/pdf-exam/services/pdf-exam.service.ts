import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from '@nestjs/cache-manager';
import { Prisma, QuestionType } from '@prisma/client';
import { GoogleGenAI } from '@google/genai';
import { v4 as uuidv4 } from 'uuid';
import { CloudinaryService } from '../../../cloudinary/cloudinary.service';
import { DatabaseService } from '../../../database/database.service';
import { TestType, UploadPdfDto } from '../dto/upload-pdf.dto';
import {
  ExtractionResultDto,
  ExtractedRawDataDto,
  SaveResultDto,
  UpdateSessionDto,
  VerificationChangeDto,
} from '../dto/extraction-result.dto';
import { PdfParserService } from './pdf-parser.service';
import {
  ExtractedExamData,
  TextBlock,
  ParsedDocumentProfile,
} from './pdf-parser.service';
import { StructureAnalyzerService } from './structure-analyzer.service';
import { DoclingService } from './docling.service';

// In-memory session storage (replace with Redis in production)
interface ExtractionSession {
  idSession: string;
  idUser?: string;
  testType: TestType;
  rawPdfUrl?: string;
  sourceText?: string;
  rawData?: ExtractedRawDataDto;
  verifiedData?: ExtractedRawDataDto;
  status:
    | 'PENDING'
    | 'PROCESSING'
    | 'READY_FOR_VERIFICATION'
    | 'NEEDS_MANUAL_ENTRY'
    | 'READY_FOR_REVIEW'
    | 'REVIEWED'
    | 'APPROVED'
    | 'DISCARDED';
  confidence: number;
  warnings: string[];
  createdAt: Date;
  updatedAt: Date;
}

type ExtractedPart = NonNullable<ExtractedRawDataDto['parts']>[number];
type ExtractedPassage = NonNullable<ExtractedPart['passage']>;
type ExtractedQuestionGroup = ExtractedPart['questionGroups'][number];
type ExtractedQuestion = ExtractedQuestionGroup['questions'][number];
type ExtractedWritingTask = NonNullable<
  ExtractedRawDataDto['writingTasks']
>[number];
type ExtractedSpeakingTask = NonNullable<
  ExtractedRawDataDto['speakingTasks']
>[number];
type ExtractedSpeakingQuestion = ExtractedSpeakingTask['questions'][number];
type LooseRecord = Record<string, unknown>;

const QUESTION_TYPE_VALUES = new Set<string>(Object.values(QuestionType));
const WRITING_TASK_TYPES = new Set(['TASK1', 'TASK2']);
const SPEAKING_PART_TYPES = new Set(['PART1', 'PART2', 'PART3']);
const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

@Injectable()
export class PdfExamService {
  private readonly logger = new Logger(PdfExamService.name);
  private readonly groqApiUrl =
    'https://api.groq.com/openai/v1/chat/completions';
  private readonly defaultGroqModel = 'openai/gpt-oss-120b';
  private readonly maxVerificationSourceChars = 50000;

  private getGroqModel(): string {
    return (
      this.configService?.get<string>('GROQ_PDF_MODEL')?.trim() ||
      this.configService?.get<string>('GROQ_MODEL')?.trim() ||
      this.defaultGroqModel
    );
  }

  // Circuit breaker state
  private groqFailureCount = 0;
  private groqLastFailureTime = 0;
  private readonly GROQ_CIRCUIT_BREAKER_THRESHOLD = 5;
  private readonly GROQ_CIRCUIT_BREAKER_RESET_MS = 30000; // 30 seconds
  private readonly GROQ_REQUEST_TIMEOUT_MS = 30000; // 30 second timeout

  // Session storage - use Redis via cache manager
  private readonly sessions = new Map<string, ExtractionSession>();
  private readonly sessionTtlMs = 2 * 60 * 60 * 1000; // 2 hours
  private cacheManager: Cache | null = null;

  constructor(
    private readonly pdfParserService: PdfParserService,
    private readonly structureAnalyzerService: StructureAnalyzerService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly doclingService: DoclingService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
  ) {
    this.cacheManager = cache as any;
  }

  /**
   * Upload PDF and start extraction
   */
  async uploadAndExtract(
    file: Express.Multer.File,
    dto: UploadPdfDto,
    idUser?: string,
  ): Promise<ExtractionResultDto> {
    const correlationId = uuidv4();
    const idSession = uuidv4();

    this.logger.log(
      `[${correlationId}] Starting PDF upload, session: ${idSession}`,
    );

    // Validate file
    this.validateFile(file);

    try {
      // Upload to Cloudinary
      this.logger.log(`[${correlationId}] Uploading to Cloudinary`);
      const uploadResult = await this.cloudinaryService.uploadFile(
        file,
        'pdf-exams',
        'raw',
      );
      const rawPdfUrl = uploadResult.secure_url;

      // Create session
      const session: ExtractionSession = {
        idSession,
        idUser,
        testType: dto.testType,
        rawPdfUrl,
        status: 'PROCESSING',
        confidence: 0,
        warnings: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      this.sessions.set(idSession, session);

      // Primary engine: Direct Gemini Multimodal PDF → Structured JSON (handles
      // text PDFs, scanned PDFs, and hybrid PDFs with embedded table/flowchart images).
      const directGemini = await this.extractExamDirectlyWithGemini(
        file.buffer,
        dto.testType,
        correlationId,
      );

      if (
        directGemini &&
        this.hasUsableExtractedContent(directGemini.data, dto.testType)
      ) {
        const finalData: ExtractedRawDataDto = {
          ...directGemini.data,
          ...(dto.title ? { title: dto.title } : {}),
          ...(dto.level ? { level: dto.level } : {}),
        };
        const { totalQuestions, missingAnswers } =
          this.summarizeQuestionAnswers(finalData, dto.testType);
        const warnings = [...directGemini.warnings];
        if (
          !directGemini.hasAnswerKeyInPdf &&
          dto.testType === TestType.READING &&
          totalQuestions > 0 &&
          missingAnswers < totalQuestions
        ) {
          warnings.push(
            'File PDF không có trang đáp án — AI đã tự giải gợi ý đáp án từ bài đọc, giáo viên vui lòng soát lại trước khi lưu.',
          );
        }
        if (missingAnswers > 0) {
          warnings.push(
            `Còn ${missingAnswers}/${totalQuestions} câu chưa có đáp án — giáo viên có thể bổ sung trực tiếp trước khi lưu.`,
          );
        }

        const answerRatio =
          totalQuestions > 0
            ? (totalQuestions - missingAnswers) / totalQuestions
            : 1;
        session.rawData = finalData;
        session.verifiedData = finalData;
        session.confidence = Number(
          Math.min(0.96, Math.max(0.75, 0.8 + answerRatio * 0.15)).toFixed(2),
        );
        session.warnings = warnings;
        session.status = 'READY_FOR_REVIEW';
        session.updatedAt = new Date();
        this.sessions.set(idSession, session);

        this.logger.log(
          `[${correlationId}] Direct Gemini extraction complete (${directGemini.model}), questions=${totalQuestions}, missingAnswers=${missingAnswers}, confidence=${session.confidence}`,
        );

        return {
          idSession,
          rawData: finalData,
          status: session.status,
          confidence: session.confidence,
          warnings: session.warnings,
          rawPdfUrl,
          createdAt: session.createdAt.toISOString(),
        };
      }

      // Fallback pipeline: Docling / pdfjs-dist -> StructureAnalyzer -> Groq
      let parsedData;
      this.logger.log(`[${correlationId}] Parsing PDF (fallback pipeline)`);
      try {
        if (await this.doclingService.ensureDoclingAvailable()) {
          this.logger.log(`[${correlationId}] Using Docling for PDF parsing`);
          const doclingResult = await this.doclingService.convertPdf(
            file.buffer,
            file.originalname || 'document.pdf',
          );

          // Convert Docling output to pdf-parser format
          parsedData = this.convertDoclingToParsedData(
            doclingResult,
            dto.testType,
          );
        } else {
          this.logger.log(
            `[${correlationId}] Docling unavailable, using pdfjs-dist`,
          );
          parsedData = await this.pdfParserService.parsePdf(
            file.buffer,
            dto.testType,
          );
        }
      } catch (error) {
        // Fall back to pdfjs-dist if Docling fails
        this.logger.warn(
          `[${correlationId}] Docling failed, falling back to pdfjs-dist`,
          error,
        );
        parsedData = await this.pdfParserService.parsePdf(
          file.buffer,
          dto.testType,
        );
      }

      if (this.shouldUseGeminiOcrFallback(parsedData)) {
        const geminiParsed = await this.ocrPdfWithGemini(
          file.buffer,
          dto.testType,
          correlationId,
        );
        if (geminiParsed) {
          parsedData = geminiParsed;
        }
      }

      // Override title if provided
      if (dto.title) {
        parsedData.title = dto.title;
      }
      if (dto.level) {
        parsedData.level = dto.level;
      }

      session.sourceText = this.buildVerificationSource(parsedData.rawText);

      // Analyze structure
      this.logger.log(`[${correlationId}] Analyzing structure`);
      const analysisResult = await this.structureAnalyzerService.analyze(
        parsedData,
        dto.testType,
      );
      const combinedWarnings = [
        ...parsedData.warnings,
        ...analysisResult.warnings,
      ];

      const aiRefinement = await this.refineExtractionWithGroq({
        rawData: analysisResult.data,
        testType: dto.testType,
        sourceText: session.sourceText,
        rawPdfUrl,
      });

      // Update session
      const finalData = aiRefinement.verifiedData || analysisResult.data;
      const hasContent = this.hasUsableExtractedContent(
        finalData,
        dto.testType,
      );
      session.rawData = analysisResult.data;
      session.verifiedData = aiRefinement.verifiedData;
      session.confidence = hasContent
        ? Math.max(analysisResult.confidence, aiRefinement.confidence)
        : Math.min(0.25, analysisResult.confidence);
      session.warnings = [...combinedWarnings, ...aiRefinement.warnings];
      session.status = hasContent ? 'READY_FOR_REVIEW' : 'NEEDS_MANUAL_ENTRY';
      session.updatedAt = new Date();
      this.sessions.set(idSession, session);

      this.logger.log(
        `[${correlationId}] Extraction complete, confidence: ${session.confidence}`,
      );

      return {
        idSession,
        rawData: session.verifiedData || analysisResult.data,
        status: session.status,
        confidence: session.confidence,
        warnings: session.warnings,
        rawPdfUrl,
        createdAt: session.createdAt.toISOString(),
      };
    } catch (error) {
      this.logger.error(`[${correlationId}] Upload failed`, error);
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException('Failed to process PDF');
    }
  }

  /**
   * Get session status and data
   */
  async getSession(idSession: string): Promise<ExtractionResultDto> {
    const session = this.sessions.get(idSession);
    if (!session) {
      throw new NotFoundException(`Session ${idSession} not found`);
    }

    return {
      idSession: session.idSession,
      rawData: session.verifiedData ||
        session.rawData || { title: session.testType },
      status: session.status,
      confidence: session.confidence,
      warnings: session.warnings,
      rawPdfUrl: session.rawPdfUrl,
      createdAt: session.createdAt.toISOString(),
    };
  }

  /**
   * Update session data (manual edits)
   */
  async updateSession(
    idSession: string,
    dto: UpdateSessionDto,
  ): Promise<ExtractionResultDto> {
    const session = this.sessions.get(idSession);
    if (!session) {
      throw new NotFoundException(`Session ${idSession} not found`);
    }

    if (dto.data) {
      if (session.verifiedData) {
        session.verifiedData = dto.data;
      } else {
        session.rawData = dto.data;
      }
    }
    if (dto.status) {
      session.status = dto.status as ExtractionSession['status'];
    }
    session.updatedAt = new Date();
    this.sessions.set(idSession, session);

    return {
      idSession: session.idSession,
      rawData: session.verifiedData ||
        session.rawData || { title: session.testType },
      status: session.status,
      confidence: session.confidence,
      warnings: session.warnings,
      rawPdfUrl: session.rawPdfUrl,
      createdAt: session.createdAt.toISOString(),
    };
  }

  /**
   * Save to database
   */
  async saveSession(idSession: string, idUser: string): Promise<SaveResultDto> {
    const correlationId = uuidv4();
    const session = this.sessions.get(idSession);

    if (!session) {
      throw new NotFoundException(`Session ${idSession} not found`);
    }

    if (
      session.status !== 'READY_FOR_REVIEW' &&
      session.status !== 'REVIEWED'
    ) {
      throw new BadRequestException(
        `Session must be reviewed before saving. Current status: ${session.status}`,
      );
    }

    const dataToSave = session.verifiedData || session.rawData;
    if (!dataToSave) {
      throw new BadRequestException('No data to save');
    }

    this.logger.log(
      `[${correlationId}] Saving session ${idSession} to database`,
    );

    try {
      // Use Prisma transaction for atomic save
      const result = await this.databaseService.$transaction(
        async (tx) => {
          // Create test record
          const test = await tx.test.create({
            data: {
              idUser,
              lastModifiedById: idUser,
              title: dataToSave.title || `IELTS ${session.testType} Practice`,
              description: `Imported from PDF session ${idSession}`,
              testType: session.testType,
              level: dataToSave.level || 'Mid',
              approvalStatus: 'DRAFT',
              duration:
                session.testType === TestType.WRITING
                  ? 3600
                  : session.testType === TestType.SPEAKING
                    ? 900
                    : 3600,
              numberQuestion: this.countQuestions(dataToSave),
            },
          });

          let partsCreated = 0;
          let questionsCreated = 0;
          let writingTasksCreated = 0;
          let speakingTasksCreated = 0;
          let speakingQuestionsCreated = 0;

          // Handle Reading/Listening
          if (dataToSave.parts && dataToSave.parts.length > 0) {
            for (const partData of dataToSave.parts) {
              const part = await tx.part.create({
                data: {
                  idTest: test.idTest,
                  namePart: partData.namePart,
                  order: partData.order || 1,
                  audioUrl: partData.audioUrl,
                },
              });
              partsCreated++;

              // Create passage if exists
              if (partData.passage) {
                await tx.passage.create({
                  data: {
                    idPart: part.idPart,
                    title: partData.passage.title,
                    content: partData.passage.content,
                    image: partData.passage.image,
                    description: partData.passage.description,
                    numberParagraph: partData.passage.numberParagraph || 0,
                  },
                });
              }

              // Create question groups and questions
              for (const groupData of partData.questionGroups) {
                const group = await tx.questionGroup.create({
                  data: {
                    idPart: part.idPart,
                    title: groupData.title,
                    instructions: groupData.instructions,
                    questionType: groupData.questionType || 'MULTIPLE_CHOICE',
                    order: groupData.order || 0,
                  },
                });

                for (const questionData of groupData.questions) {
                  await tx.question.create({
                    data: {
                      idQuestionGroup: group.idQuestionGroup,
                      idPart: part.idPart,
                      questionNumber: questionData.questionNumber,
                      content: questionData.content,
                      questionType:
                        questionData.questionType ||
                        groupData.questionType ||
                        'MULTIPLE_CHOICE',
                      metadata: (questionData.metadata ||
                        {}) as Prisma.InputJsonValue,
                      order: 0,
                    },
                  });
                  questionsCreated++;
                }
              }
            }
          }

          // Handle Writing
          if (dataToSave.writingTasks && dataToSave.writingTasks.length > 0) {
            for (const taskData of dataToSave.writingTasks) {
              await tx.writingTask.create({
                data: {
                  idTest: test.idTest,
                  title: taskData.title,
                  taskType: taskData.taskType,
                  timeLimit:
                    taskData.timeLimit ||
                    (taskData.taskType === 'TASK1' ? 1200 : 2400),
                  image: taskData.image,
                  instructions: taskData.instructions,
                },
              });
              writingTasksCreated++;
            }
          }

          // Handle Speaking
          if (dataToSave.speakingTasks && dataToSave.speakingTasks.length > 0) {
            for (const taskData of dataToSave.speakingTasks) {
              const speakingTask = await tx.speakingTask.create({
                data: {
                  idTest: test.idTest,
                  title: taskData.title,
                  part: taskData.part,
                },
              });
              speakingTasksCreated++;

              for (const questionData of taskData.questions) {
                await tx.speakingQuestion.create({
                  data: {
                    idSpeakingTask: speakingTask.idSpeakingTask,
                    topic: questionData.topic,
                    prompt: questionData.prompt,
                    subPrompts: questionData.subPrompts || [],
                    preparationTime: questionData.preparationTime || 0,
                    speakingTime: questionData.speakingTime || 120,
                    order: questionData.order || 0,
                  },
                });
                speakingQuestionsCreated++;
              }
            }
          }

          return {
            test,
            partsCreated,
            questionsCreated,
            writingTasksCreated,
            speakingTasksCreated,
            speakingQuestionsCreated,
          };
        },
        {
          timeout: 30000, // 30 second timeout
        },
      );

      // Mark session as approved
      session.status = 'APPROVED';
      session.updatedAt = new Date();
      this.sessions.set(idSession, session);

      this.logger.log(
        `[${correlationId}] Save complete, test: ${result.test.idTest}`,
      );

      return {
        idTest: result.test.idTest,
        message: 'Test saved successfully',
        partsCreated: result.partsCreated,
        questionsCreated: result.questionsCreated,
        writingTasksCreated: result.writingTasksCreated,
        speakingTasksCreated: result.speakingTasksCreated,
        speakingQuestionsCreated: result.speakingQuestionsCreated,
      };
    } catch (error) {
      this.logger.error(`[${correlationId}] Save failed`, error);
      throw new BadRequestException('Failed to save test');
    }
  }

  /**
   * Delete session
   */
  async deleteSession(idSession: string): Promise<void> {
    const session = this.sessions.get(idSession);
    if (!session) {
      throw new NotFoundException(`Session ${idSession} not found`);
    }

    session.status = 'DISCARDED';
    this.sessions.set(idSession, session);

    // Clean up after some time (in production, use scheduled cleanup)
    setTimeout(
      () => {
        this.sessions.delete(idSession);
      },
      60 * 60 * 1000,
    ); // Delete after 1 hour
  }

  /**
   * Validate uploaded file
   */
  private validateFile(file: Express.Multer.File): void {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    const allowedMimeTypes = ['application/pdf'];
    if (!allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException('Only PDF files are allowed');
    }

    const maxSize = 20 * 1024 * 1024; // 20MB
    if (file.size > maxSize) {
      throw new BadRequestException('File size exceeds 20MB limit');
    }
  }

  /**
   * Count total questions in extracted data
   */
  private countQuestions(data: ExtractedRawDataDto): number {
    let count = 0;

    if (data.parts) {
      for (const part of data.parts) {
        for (const group of part.questionGroups) {
          count += group.questions.length;
        }
      }
    }

    if (data.speakingTasks) {
      for (const task of data.speakingTasks) {
        count += task.questions.length;
      }
    }

    return count || 1; // Minimum 1 question
  }

  private async refineExtractionWithGroq(params: {
    rawData: ExtractedRawDataDto;
    testType: TestType;
    sourceText?: string;
    rawPdfUrl?: string;
  }): Promise<{
    verifiedData: ExtractedRawDataDto;
    changes: VerificationChangeDto[];
    warnings: string[];
    confidence: number;
  }> {
    const { rawData, testType, sourceText, rawPdfUrl } = params;
    const apiKey = this.configService.get<string>('GROQ_API_KEY');
    if (!apiKey) {
      return {
        verifiedData: rawData,
        changes: [],
        warnings: ['AI refinement skipped: Missing GROQ_API_KEY'],
        confidence: 0,
      };
    }

    try {
      const refinement = await this.runGroqExtractionRefinement(
        rawData,
        testType,
        sourceText,
        rawPdfUrl,
      );

      return {
        ...refinement,
        warnings: refinement.warnings,
        confidence: refinement.confidence,
      };
    } catch (error) {
      this.logger.error('Groq refinement failed during extract', error);
      return {
        verifiedData: rawData,
        changes: [],
        warnings: ['AI refinement failed, falling back to parser output'],
        confidence: 0,
      };
    }
  }

  private async runGroqExtractionRefinement(
    rawData: ExtractedRawDataDto,
    testType: TestType,
    sourceText?: string,
    rawPdfUrl?: string,
  ): Promise<{
    verifiedData: ExtractedRawDataDto;
    changes: VerificationChangeDto[];
    warnings: string[];
    confidence: number;
  }> {
    // Check circuit breaker
    if (this.isGroqCircuitOpen()) {
      throw new ServiceUnavailableException(
        'Groq service temporarily unavailable due to recent failures',
      );
    }

    const apiKey = this.configService.get<string>('GROQ_API_KEY')!;
    const model = this.getGroqModel();
    const isCompoundModel = model.startsWith('groq/compound');
    const requestBody: Record<string, unknown> = {
      model,
      temperature: 0.1,
      seed: 42,
      max_completion_tokens: 4096,
      ...(isCompoundModel && rawPdfUrl
        ? {
            compound_custom: {
              tools: {
                enabled_tools: ['visit_website'],
              },
            },
          }
        : {}),
      messages: [
        {
          role: 'system',
          content: this.buildGroqSystemPrompt(
            testType,
            isCompoundModel && !!rawPdfUrl,
          ),
        },
        {
          role: 'user',
          content: this.buildGroqUserPrompt(
            rawData,
            testType,
            sourceText,
            isCompoundModel ? rawPdfUrl : undefined,
          ),
        },
      ],
    };

    let lastError: Error | null = null;
    const delays = [1000, 2000, 4000]; // exponential backoff

    for (let attempt = 0; attempt <= 3; attempt++) {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        };
        if (isCompoundModel) {
          headers['Groq-Model-Version'] = 'latest';
        }
        const response = await this.fetchWithTimeout(
          this.groqApiUrl,
          {
            method: 'POST',
            headers,
            body: JSON.stringify(requestBody),
          },
          this.GROQ_REQUEST_TIMEOUT_MS,
        );

        const payload = (await response.json().catch(() => null)) as Record<
          string,
          any
        > | null;

        if (!response.ok) {
          const errorMessage =
            payload?.error?.message || payload?.message || 'Unknown Groq error';
          this.logger.error(`Groq verification failed: ${errorMessage}`);
          this.recordGroqFailure();
          throw new ServiceUnavailableException(
            `Groq verification failed: ${errorMessage}`,
          );
        }

        // Success - reset failure count
        this.groqFailureCount = 0;

        const content = payload?.choices?.[0]?.message?.content;
        if (!content || typeof content !== 'string') {
          throw new ServiceUnavailableException(
            'Groq verification returned an empty response',
          );
        }

        let parsedContent: Record<string, unknown>;
        try {
          parsedContent = this.extractJsonObject(content);
        } catch (error) {
          this.logger.error(
            'Failed to parse Groq verification response',
            error,
          );
          throw new ServiceUnavailableException(
            'Groq verification returned invalid JSON',
          );
        }

        const verifiedData = this.normalizeVerifiedData(
          parsedContent.verifiedData ?? parsedContent,
          rawData,
          testType,
        );

        const changes = this.normalizeVerificationChanges(
          parsedContent.changes,
          rawData,
          verifiedData,
        );

        const warnings: string[] = [];
        const executedTools = payload?.choices?.[0]?.message?.executed_tools;
        const usedVisitTool =
          Array.isArray(executedTools) &&
          executedTools.some(
            (tool: Record<string, unknown>) =>
              tool?.type === 'visit' || tool?.type === 'visit_website',
          );

        if (rawPdfUrl && !usedVisitTool) {
          warnings.push(
            'AI refinement did not confirm visiting the original PDF URL; it may have relied on extracted text only',
          );
        }

        return {
          verifiedData,
          changes,
          warnings,
          confidence: usedVisitTool ? 0.92 : 0.82,
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // If this was our last attempt, record failure and rethrow
        if (attempt === 3) {
          this.recordGroqFailure();
          throw lastError;
        }

        // Check if error is non-retryable (circuit open, validation error, etc.)
        if (
          error instanceof ServiceUnavailableException &&
          lastError.message.includes('circuit')
        ) {
          throw lastError;
        }

        // Wait before retry
        await this.sleep(delays[attempt] || 4000);
      }
    }

    // Should never reach here, but TypeScript needs it
    this.recordGroqFailure();
    throw lastError || new Error('Groq extraction failed');
  }

  private isGroqCircuitOpen(): boolean {
    if (this.groqFailureCount < this.GROQ_CIRCUIT_BREAKER_THRESHOLD) {
      return false;
    }

    const now = Date.now();
    if (now - this.groqLastFailureTime > this.GROQ_CIRCUIT_BREAKER_RESET_MS) {
      // Reset circuit - allow request to try again (half-open state)
      this.groqFailureCount = 0;
      return false;
    }

    return true;
  }

  private recordGroqFailure(): void {
    this.groqFailureCount++;
    this.groqLastFailureTime = Date.now();
  }

  private async fetchWithTimeout(
    url: string,
    options: RequestInit,
    timeoutMs: number,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      return response;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private buildGroqSystemPrompt(
    testType: TestType,
    hasPdfUrl: boolean,
  ): string {
    return [
      'You are an IELTS PDF extraction normalizer.',
      'Return one valid JSON object only. No markdown fences. No commentary.',
      `Target test type: ${testType}. Never convert it into another test type.`,
      hasPdfUrl
        ? 'If a PDF URL is provided and accessible, treat it as the highest-priority source.'
        : 'No PDF URL is available, so rely on parser output and extracted text.',
      'Preserve parser output unless the PDF clearly proves it is wrong.',
      'Never invent missing questions, options, passages, images, audio URLs, or answer keys.',
      'Use only supported application fields. Do not add extra keys.',
      'questionType and metadata.type must match whenever metadata exists.',
      'For unknown answer keys, keep the schema shape but leave answer-bearing fields empty or null instead of guessing.',
      'Return exactly these top-level keys: verifiedData, changes.',
      'Each change item must contain: field, before, after, confidence.',
    ].join(' ');
  }

  private buildGroqUserPrompt(
    rawData: ExtractedRawDataDto,
    testType: TestType,
    sourceText?: string,
    rawPdfUrl?: string,
  ): string {
    const sourceSection = sourceText?.trim()
      ? sourceText
      : 'No PDF source text is available. Only do conservative cleanup.';

    const pdfSection = rawPdfUrl
      ? `Original PDF URL: ${rawPdfUrl}
Visit this URL and inspect the original PDF if you can access it. Use it to confirm structure and fix parser mistakes.`
      : 'Original PDF URL: not available.';

    return [
      '### Role',
      'You refine raw IELTS extraction into the application schema used by the backend.',
      '',
      '### Instructions',
      '1. Read the parser JSON first to understand the existing structure.',
      '2. If the PDF URL is accessible, inspect the original file and use it to correct parser mistakes.',
      '3. Keep array order stable unless the PDF clearly shows a different order.',
      '4. Do not hallucinate answer keys, image URLs, audio URLs, or missing questions.',
      '5. Do not add unsupported metadata fields such as free-form helper notes.',
      '6. Return one JSON object only with keys verifiedData and changes.',
      '',
      '### Output Contract',
      this.buildGroqRootSchemaPrompt(testType),
      '',
      '### Metadata Contract',
      this.buildGroqMetadataSchemaPrompt(testType),
      '',
      '### Normalization Rules',
      this.buildGroqNormalizationRules(testType),
      '',
      '### Source PDF',
      pdfSection,
      '',
      '### Parser Output JSON',
      JSON.stringify(rawData, null, 2),
      '',
      '### Extracted PDF Text',
      sourceSection,
      '',
      '### Required Output Shape',
      '{"verifiedData": { ... }, "changes": [{"field": "verifiedData.path", "before": "...", "after": "...", "confidence": 0.0}]}',
    ].join('\n');
  }

  private buildGroqRootSchemaPrompt(testType: TestType): string {
    switch (testType) {
      case TestType.READING:
      case TestType.LISTENING:
        return [
          'verifiedData must be:',
          '{',
          '  "title": string,',
          '  "level": "Low" | "Mid" | "High" | "Great",',
          '  "parts": [',
          '    {',
          '      "namePart": string,',
          '      "order": number,',
          '      "passage"?: {',
          '        "title": string,',
          '        "content": string,',
          '        "image"?: string,',
          '        "description"?: string,',
          '        "numberParagraph"?: number',
          '      },',
          '      "questionGroups": [',
          '        {',
          '          "title": string,',
          '          "instructions"?: string,',
          '          "questionType": QuestionType,',
          '          "order"?: number,',
          '          "questions": ExtractedQuestion[]',
          '        }',
          '      ],',
          '      "audioUrl"?: string',
          '    }',
          '  ]',
          '}',
        ].join('\n');
      case TestType.WRITING:
        return [
          'verifiedData must be:',
          '{',
          '  "title": string,',
          '  "level": "Low" | "Mid" | "High" | "Great",',
          '  "writingTasks": [',
          '    {',
          '      "title": string,',
          '      "taskType": "TASK1" | "TASK2",',
          '      "timeLimit"?: number,',
          '      "image"?: string,',
          '      "instructions"?: string',
          '    }',
          '  ]',
          '}',
        ].join('\n');
      case TestType.SPEAKING:
        return [
          'verifiedData must be:',
          '{',
          '  "title": string,',
          '  "level": "Low" | "Mid" | "High" | "Great",',
          '  "speakingTasks": [',
          '    {',
          '      "title": string,',
          '      "part": "PART1" | "PART2" | "PART3",',
          '      "questions": [',
          '        {',
          '          "topic"?: string,',
          '          "prompt"?: string,',
          '          "subPrompts"?: string[],',
          '          "preparationTime"?: number,',
          '          "speakingTime"?: number,',
          '          "order"?: number',
          '        }',
          '      ]',
          '    }',
          '  ]',
          '}',
        ].join('\n');
      default:
        return 'verifiedData must follow the existing parser output shape exactly.';
    }
  }

  private buildGroqMetadataSchemaPrompt(testType: TestType): string {
    if (testType === TestType.WRITING || testType === TestType.SPEAKING) {
      return 'No question metadata section is needed for this test type.';
    }

    return [
      'Each ExtractedQuestion must contain:',
      '{ "questionNumber": number, "content": string, "questionType"?: QuestionType, "metadata"?: object }',
      '',
      'Supported metadata shapes:',
      'MULTIPLE_CHOICE => { "type":"MULTIPLE_CHOICE", "options":[{"label":string,"text":string}], "correctOptionIndexes": [], "isMultiSelect": boolean }',
      'TRUE_FALSE_NOT_GIVEN => { "type":"TRUE_FALSE_NOT_GIVEN", "statement": string, "correctAnswer": null }',
      'YES_NO_NOT_GIVEN => { "type":"YES_NO_NOT_GIVEN", "statement": string, "correctAnswer": null }',
      'MATCHING_HEADING => { "type":"MATCHING_HEADING", "headings":[{"label":string,"text":string}], "paragraphRef": string, "correctHeadingIndex": null }',
      'MATCHING_INFORMATION => { "type":"MATCHING_INFORMATION", "statement": string, "paragraphLabels":[string], "correctParagraph": null }',
      'MATCHING_FEATURES => { "type":"MATCHING_FEATURES", "statement": string, "features":[{"label":string,"text":string}], "correctFeatureLabel": null }',
      'MATCHING_SENTENCE_ENDINGS => { "type":"MATCHING_SENTENCE_ENDINGS", "sentenceStem": string, "endings":[{"label":string,"text":string}], "correctEndingLabel": null }',
      'SENTENCE_COMPLETION => { "type":"SENTENCE_COMPLETION", "sentenceWithBlank": string, "maxWords": number, "correctAnswers": [] }',
      'SUMMARY_COMPLETION => { "type":"SUMMARY_COMPLETION", "blankLabel": string, "maxWords": number, "hasWordBank": boolean, "wordBank"?: [{"id":string,"text":string}], "correctAnswers": [], "fullParagraph"?: string }',
      'NOTE_COMPLETION => { "type":"NOTE_COMPLETION", "noteContext": string, "maxWords": number, "correctAnswers": [], "fullNoteText"?: string }',
      'TABLE_COMPLETION => { "type":"TABLE_COMPLETION", "rowIndex": number, "columnIndex": number, "maxWords": number, "correctAnswers": [] }',
      'FLOW_CHART_COMPLETION => { "type":"FLOW_CHART_COMPLETION", "stepLabel": string, "maxWords": number, "hasWordBank": boolean, "wordBank"?: [{"id":string,"text":string}], "correctAnswers": [], "fullFlowText"?: string }',
      'SHORT_ANSWER => { "type":"SHORT_ANSWER", "maxWords": number, "correctAnswers": [] }',
      'Avoid DIAGRAM_LABELING unless the source truly provides a usable image URL and point labels.',
      'Do not add unsupported keys inside metadata.',
    ].join('\n');
  }

  private buildGroqNormalizationRules(testType: TestType): string {
    const commonRules = [
      '- Keep title/level if parser values already look correct.',
      '- Keep id fields if they already exist; do not invent new ids.',
      '- Omit sections unrelated to the current testType.',
      '- Keep question numbering exactly as shown in the PDF.',
      '- Preserve [number] placeholders for completion tasks.',
      '- group.questionType should match the dominant type of its questions.',
      '- question.questionType should match metadata.type if metadata exists.',
      '- Use empty arrays for unknown answer lists and null for unknown singular answer keys.',
      '- If the parser already extracted passage content well, do not rewrite it stylistically.',
      '- Keep changes concise and only include actual field-level corrections.',
    ];

    if (testType === TestType.READING || testType === TestType.LISTENING) {
      commonRules.push(
        '- Root output must contain parts and must not contain writingTasks or speakingTasks.',
        '- For Listening, prefer Section labels if the PDF uses Section; for Reading, prefer Part labels if the PDF uses Part.',
        '- Put IELTS instruction text into questionGroups[].instructions, not inside metadata.',
        '- For multiple choice, each question should contain only its own option set.',
      );
    }

    if (testType === TestType.WRITING) {
      commonRules.push(
        '- Root output must contain writingTasks only.',
        '- Keep taskType strictly TASK1 or TASK2.',
      );
    }

    if (testType === TestType.SPEAKING) {
      commonRules.push(
        '- Root output must contain speakingTasks only.',
        '- Keep speaking part strictly PART1, PART2, or PART3.',
      );
    }

    return commonRules.join('\n');
  }

  private extractJsonObject(content: string): Record<string, unknown> {
    // Try multiple extraction strategies
    const strategies = [
      // Strategy 1: Direct JSON parse (clean content)
      () => {
        const cleaned = content
          .replace(/```json\n?/gi, '')
          .replace(/```\n?/g, '')
          .trim();
        return JSON.parse(cleaned) as Record<string, unknown>;
      },
      // Strategy 2: Extract from markdown code block
      () => {
        const match = content.match(/```json\s*(\{[\s\S]*?\})\s*```/i);
        if (match) {
          return JSON.parse(match[1]) as Record<string, unknown>;
        }
        return null;
      },
      // Strategy 3: Find first JSON object using brace matching
      () => {
        const cleaned = content
          .replace(/```json/gi, '')
          .replace(/```/g, '')
          .trim();

        // Find the outermost braces using a stack approach
        const firstBrace = cleaned.indexOf('{');
        if (firstBrace === -1) {
          return null;
        }

        let braceCount = 0;
        let start = firstBrace;
        let end = cleaned.length;

        for (let i = firstBrace; i < cleaned.length; i++) {
          if (cleaned[i] === '{') {
            if (braceCount === 0) start = i;
            braceCount++;
          } else if (cleaned[i] === '}') {
            braceCount--;
            if (braceCount === 0) {
              end = i + 1;
              break;
            }
          }
        }

        if (braceCount === 0 && end > start) {
          return JSON.parse(cleaned.slice(start, end)) as Record<
            string,
            unknown
          >;
        }
        return null;
      },
      // Strategy 4: Extract top-level verifiedData field using regex
      () => {
        const verifiedDataMatch = content.match(
          /"verifiedData"\s*:\s*(\{[\s\S]*?\})(?:,|\s*\}|$)/,
        );
        if (verifiedDataMatch) {
          // Try to parse what's around verifiedData
          const start = content.indexOf('"verifiedData"');
          const afterVerified = content.slice(start);
          const braceMatch = afterVerified.match(
            /^\"verifiedData\"\s*:\s*(\{)/,
          );
          if (braceMatch) {
            const idx = start + afterVerified.indexOf('{');
            let braceCount = 0;
            for (let i = 0; i < afterVerified.length; i++) {
              if (afterVerified[i] === '{') braceCount++;
              else if (afterVerified[i] === '}') {
                braceCount--;
                if (braceCount === 0) {
                  return JSON.parse(content.slice(idx, idx + i + 1)) as Record<
                    string,
                    unknown
                  >;
                }
              }
            }
          }
        }
        return null;
      },
    ];

    const errors: string[] = [];
    for (const strategy of strategies) {
      try {
        const result = strategy();
        if (result && typeof result === 'object') {
          return result;
        }
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }

    // Last resort: try to find any JSON object with verifiedData
    try {
      const verifiedDataMatch = content.match(
        /\{[\s\S]*?"verifiedData"[\s\S]*?\}/m,
      );
      if (verifiedDataMatch) {
        return JSON.parse(verifiedDataMatch[0]) as Record<string, unknown>;
      }
    } catch {
      // Ignore
    }

    this.logger.error(
      `All JSON extraction strategies failed. Errors: ${errors.join('; ')}`,
    );
    throw new Error('No valid JSON object found in content');
  }

  private buildVerificationSource(rawText: string): string {
    const normalized = rawText.replace(/\s+\n/g, '\n').trim();
    if (normalized.length <= this.maxVerificationSourceChars) {
      return normalized;
    }

    const truncated = normalized.slice(0, this.maxVerificationSourceChars);
    return `${truncated}\n\n[TRUNCATED FOR VERIFICATION]`;
  }

  private normalizeVerifiedData(
    candidate: unknown,
    fallback: ExtractedRawDataDto,
    testType: TestType,
  ): ExtractedRawDataDto {
    const sanitizedFallback = this.sanitizeExtractedData(
      fallback,
      fallback,
      testType,
    );

    if (!candidate || typeof candidate !== 'object') {
      return sanitizedFallback;
    }

    return this.sanitizeExtractedData(
      candidate as Partial<ExtractedRawDataDto>,
      sanitizedFallback,
      testType,
    );
  }

  private sanitizeExtractedData(
    candidate: Partial<ExtractedRawDataDto> | undefined,
    fallback: ExtractedRawDataDto,
    testType: TestType,
  ): ExtractedRawDataDto {
    const sanitized: ExtractedRawDataDto = {};
    const title = this.pickNonEmptyString(candidate?.title, fallback.title);
    const candidateLevel = candidate?.level;
    const level = this.isValidLevel(candidateLevel)
      ? candidateLevel
      : fallback.level;

    if (title) {
      sanitized.title = title;
    }
    if (level) {
      sanitized.level = level;
    }

    if (testType === TestType.READING || testType === TestType.LISTENING) {
      const parts = this.sanitizeParts(
        candidate?.parts,
        fallback.parts,
        testType,
      );
      if (parts.length > 0) {
        sanitized.parts = parts;
      }
      return sanitized;
    }

    if (testType === TestType.WRITING) {
      const writingTasks = this.sanitizeWritingTasks(
        candidate?.writingTasks,
        fallback.writingTasks,
      );
      if (writingTasks.length > 0) {
        sanitized.writingTasks = writingTasks;
      }
      return sanitized;
    }

    if (testType === TestType.SPEAKING) {
      const speakingTasks = this.sanitizeSpeakingTasks(
        candidate?.speakingTasks,
        fallback.speakingTasks,
      );
      if (speakingTasks.length > 0) {
        sanitized.speakingTasks = speakingTasks;
      }
      return sanitized;
    }

    return sanitized;
  }

  private sanitizeParts(
    candidate: unknown,
    fallback: ExtractedRawDataDto['parts'] | undefined,
    testType: TestType,
  ): ExtractedPart[] {
    return this.sanitizeList(candidate, fallback, (item, fallbackItem, index) =>
      this.sanitizePart(item, fallbackItem, index, testType),
    );
  }

  private sanitizePart(
    candidate: unknown,
    fallback: ExtractedPart | undefined,
    index: number,
    testType: TestType,
  ): ExtractedPart | null {
    const raw = this.toRecord(candidate);
    if (!raw && !fallback) {
      return null;
    }

    const part: ExtractedPart = {
      namePart:
        this.pickNonEmptyString(raw?.namePart, fallback?.namePart) ||
        this.defaultPartName(testType, index),
      questionGroups: this.sanitizeQuestionGroups(
        raw?.questionGroups,
        fallback?.questionGroups,
      ),
      order: this.pickPositiveInt(raw?.order, fallback?.order, index + 1),
    };

    const idPart = this.pickNonEmptyString(raw?.idPart, fallback?.idPart);
    if (idPart) {
      part.idPart = idPart;
    }

    const passage = this.sanitizePassage(raw?.passage, fallback?.passage);
    if (passage) {
      part.passage = passage;
    }

    const audioUrl = this.pickNonEmptyString(raw?.audioUrl, fallback?.audioUrl);
    if (audioUrl) {
      part.audioUrl = audioUrl;
    }

    if (part.questionGroups.length === 0 && !part.passage) {
      return null;
    }

    return part;
  }

  private sanitizePassage(
    candidate: unknown,
    fallback: ExtractedPart['passage'] | undefined,
  ): ExtractedPassage | undefined {
    const raw = this.toRecord(candidate);
    if (!raw && !fallback) {
      return undefined;
    }

    const title = this.pickNonEmptyString(raw?.title, fallback?.title);
    const content = this.pickNonEmptyString(raw?.content, fallback?.content);

    if (!content) {
      return undefined;
    }

    const passage: ExtractedPassage = {
      title: title || 'Passage',
      content,
    };

    const image = this.pickNonEmptyString(raw?.image, fallback?.image);
    if (image) {
      passage.image = image;
    }

    const description = this.pickNonEmptyString(
      raw?.description,
      fallback?.description,
    );
    if (description) {
      passage.description = description;
    }

    const numberParagraph = this.pickPositiveInt(
      raw?.numberParagraph,
      fallback?.numberParagraph,
      this.countParagraphs(content),
    );
    if (numberParagraph) {
      passage.numberParagraph = numberParagraph;
    }

    return passage;
  }

  private sanitizeQuestionGroups(
    candidate: unknown,
    fallback: ExtractedPart['questionGroups'] | undefined,
  ): ExtractedQuestionGroup[] {
    return this.sanitizeList(candidate, fallback, (item, fallbackItem, index) =>
      this.sanitizeQuestionGroup(item, fallbackItem, index),
    );
  }

  private sanitizeQuestionGroup(
    candidate: unknown,
    fallback: ExtractedQuestionGroup | undefined,
    index: number,
  ): ExtractedQuestionGroup | null {
    const raw = this.toRecord(candidate);
    if (!raw && !fallback) {
      return null;
    }

    const rawInstructions = this.pickNonEmptyString(
      raw?.instructions,
      fallback?.instructions,
    );
    const fallbackType = this.resolveQuestionType(
      fallback?.questionType,
      this.extractMetadataType(fallback?.questions?.[0]?.metadata),
    );
    const hintedType = this.resolveQuestionType(
      raw?.questionType,
      fallbackType,
    );

    const questions = this.sanitizeQuestions(
      raw?.questions,
      fallback?.questions,
      rawInstructions,
      hintedType,
    );
    if (questions.length === 0) {
      return null;
    }

    const dominantType = this.findDominantQuestionType(questions);
    const questionType =
      dominantType ||
      hintedType ||
      fallbackType ||
      QuestionType.MULTIPLE_CHOICE;

    const group: ExtractedQuestionGroup = {
      title:
        this.pickNonEmptyString(raw?.title, fallback?.title) ||
        this.buildQuestionRangeTitle(questions) ||
        `Questions ${index + 1}`,
      questionType,
      questions,
      order: this.pickNonNegativeInt(raw?.order, fallback?.order, index),
    };

    const idQuestionGroup = this.pickNonEmptyString(
      raw?.idQuestionGroup,
      fallback?.idQuestionGroup,
    );
    if (idQuestionGroup) {
      group.idQuestionGroup = idQuestionGroup;
    }

    if (rawInstructions) {
      group.instructions = rawInstructions;
    }

    return group;
  }

  private sanitizeQuestions(
    candidate: unknown,
    fallback: ExtractedQuestionGroup['questions'] | undefined,
    groupInstructions: string | undefined,
    groupType: QuestionType | undefined,
  ): ExtractedQuestion[] {
    return this.sanitizeList(candidate, fallback, (item, fallbackItem, index) =>
      this.sanitizeQuestion(
        item,
        fallbackItem,
        index,
        groupInstructions,
        groupType,
      ),
    );
  }

  private sanitizeQuestion(
    candidate: unknown,
    fallback: ExtractedQuestion | undefined,
    index: number,
    groupInstructions: string | undefined,
    groupType: QuestionType | undefined,
  ): ExtractedQuestion | null {
    const raw = this.toRecord(candidate);
    if (!raw && !fallback) {
      return null;
    }

    const fallbackType = this.resolveQuestionType(
      this.extractMetadataType(fallback?.metadata),
      fallback?.questionType,
      groupType,
    );
    const resolvedType =
      this.resolveQuestionType(
        this.extractMetadataType(raw?.metadata),
        raw?.questionType,
        fallbackType,
      ) || QuestionType.MULTIPLE_CHOICE;
    const questionNumber =
      this.pickPositiveInt(
        raw?.questionNumber,
        fallback?.questionNumber,
        index + 1,
      ) || index + 1;
    const content = this.buildQuestionContent(
      raw?.content,
      fallback?.content,
      raw?.metadata,
      fallback?.metadata,
      questionNumber,
    );
    if (!content) {
      return null;
    }

    const metadata = this.sanitizeQuestionMetadata(
      raw?.metadata,
      resolvedType,
      content,
      questionNumber,
      groupInstructions,
      fallback?.metadata,
    );
    const finalType =
      this.resolveQuestionType(
        this.extractMetadataType(metadata),
        resolvedType,
        fallbackType,
      ) || QuestionType.MULTIPLE_CHOICE;

    const question: ExtractedQuestion = {
      questionNumber,
      content,
      questionType: finalType,
    };

    const idQuestion = this.pickNonEmptyString(
      raw?.idQuestion,
      fallback?.idQuestion,
    );
    if (idQuestion) {
      question.idQuestion = idQuestion;
    }

    if (metadata) {
      question.metadata = metadata;
    }

    const confidence = this.pickConfidence(
      raw?.confidence,
      fallback?.confidence,
    );
    if (confidence !== undefined) {
      question.confidence = confidence;
    }

    const warnings = this.sanitizeStringArray(
      raw?.warnings,
      fallback?.warnings,
    );
    if (warnings.length > 0) {
      question.warnings = warnings;
    }

    return question;
  }

  private sanitizeQuestionMetadata(
    candidate: unknown,
    questionType: QuestionType,
    questionContent: string,
    questionNumber: number,
    groupInstructions: string | undefined,
    fallback: unknown,
  ): Record<string, unknown> | undefined {
    return (
      this.sanitizeQuestionMetadataShape(
        candidate,
        questionType,
        questionContent,
        questionNumber,
        groupInstructions,
      ) ||
      this.sanitizeQuestionMetadataShape(
        fallback,
        questionType,
        questionContent,
        questionNumber,
        groupInstructions,
      )
    );
  }

  private sanitizeQuestionMetadataShape(
    candidate: unknown,
    questionType: QuestionType,
    questionContent: string,
    questionNumber: number,
    groupInstructions: string | undefined,
  ): Record<string, unknown> | undefined {
    const raw = this.toRecord(candidate);
    if (!raw) {
      return undefined;
    }

    const inferredMaxWords = this.inferMaxWords(
      groupInstructions,
      questionContent,
    );

    switch (questionType) {
      case QuestionType.MULTIPLE_CHOICE: {
        const options = this.sanitizeOptionList(raw.options);
        const correctOptionIndexes = this.sanitizeMcqOptionIndexes(
          raw,
          options,
        );
        return {
          type: QuestionType.MULTIPLE_CHOICE,
          options,
          correctOptionIndexes,
          isMultiSelect:
            typeof raw.isMultiSelect === 'boolean'
              ? raw.isMultiSelect
              : this.inferMultiSelect(groupInstructions, correctOptionIndexes),
        };
      }
      case QuestionType.TRUE_FALSE_NOT_GIVEN:
        return {
          type: QuestionType.TRUE_FALSE_NOT_GIVEN,
          statement:
            this.pickNonEmptyString(raw.statement, questionContent) ||
            questionContent,
          correctAnswer: this.pickEnumValue(raw.correctAnswer, [
            'TRUE',
            'FALSE',
            'NOT_GIVEN',
          ]),
        };
      case QuestionType.YES_NO_NOT_GIVEN:
        return {
          type: QuestionType.YES_NO_NOT_GIVEN,
          statement:
            this.pickNonEmptyString(raw.statement, questionContent) ||
            questionContent,
          correctAnswer: this.pickEnumValue(raw.correctAnswer, [
            'YES',
            'NO',
            'NOT_GIVEN',
          ]),
        };
      case QuestionType.MATCHING_HEADING: {
        const headings = this.sanitizeOptionList(raw.headings);
        const directHeadingIndex = this.pickNonNegativeInt(
          raw.correctHeadingIndex,
        );
        const resolvedHeadingIndex =
          directHeadingIndex !== undefined
            ? directHeadingIndex
            : this.resolveOptionIndexFromLabel(
                raw.correctHeading ?? raw.correctAnswer,
                headings,
              );
        return {
          type: QuestionType.MATCHING_HEADING,
          headings,
          paragraphRef:
            this.pickNonEmptyString(raw.paragraphRef) ||
            `Paragraph ${questionNumber}`,
          correctHeadingIndex: resolvedHeadingIndex ?? null,
        };
      }
      case QuestionType.MATCHING_INFORMATION:
        return {
          type: QuestionType.MATCHING_INFORMATION,
          statement:
            this.pickNonEmptyString(raw.statement, questionContent) ||
            questionContent,
          paragraphLabels: this.sanitizeStringArray(raw.paragraphLabels),
          correctParagraph:
            this.pickNonEmptyString(raw.correctParagraph, raw.correctAnswer) ||
            null,
        };
      case QuestionType.MATCHING_FEATURES:
        return {
          type: QuestionType.MATCHING_FEATURES,
          statement:
            this.pickNonEmptyString(raw.statement, questionContent) ||
            questionContent,
          features: this.sanitizeOptionList(raw.features),
          correctFeatureLabel:
            this.pickNonEmptyString(
              raw.correctFeatureLabel,
              raw.correctAnswer,
            ) || null,
        };
      case QuestionType.MATCHING_SENTENCE_ENDINGS:
        return {
          type: QuestionType.MATCHING_SENTENCE_ENDINGS,
          sentenceStem:
            this.pickNonEmptyString(raw.sentenceStem, questionContent) ||
            questionContent,
          endings: this.sanitizeOptionList(raw.endings),
          correctEndingLabel:
            this.pickNonEmptyString(
              raw.correctEndingLabel,
              raw.correctAnswer,
            ) || null,
        };
      case QuestionType.SENTENCE_COMPLETION:
        return {
          type: QuestionType.SENTENCE_COMPLETION,
          sentenceWithBlank:
            this.pickNonEmptyString(raw.sentenceWithBlank, questionContent) ||
            questionContent,
          maxWords: this.pickPositiveInt(raw.maxWords, inferredMaxWords) || 1,
          correctAnswers: this.sanitizeCompletionAnswers(raw),
        };
      case QuestionType.SUMMARY_COMPLETION:
        return {
          type: QuestionType.SUMMARY_COMPLETION,
          blankLabel:
            this.pickNonEmptyString(raw.blankLabel) ||
            String(
              this.extractBracketedQuestionNumber(questionContent) ??
                questionNumber,
            ),
          maxWords: this.pickPositiveInt(raw.maxWords, inferredMaxWords) || 1,
          hasWordBank: this.inferHasWordBank(raw, groupInstructions),
          wordBank: this.sanitizeWordBankList(raw.wordBank),
          correctAnswers: this.sanitizeCompletionAnswers(raw),
          fullParagraph: this.pickNonEmptyString(raw.fullParagraph),
        };
      case QuestionType.NOTE_COMPLETION:
        return {
          type: QuestionType.NOTE_COMPLETION,
          noteContext:
            this.pickNonEmptyString(raw.noteContext, questionContent) ||
            questionContent,
          maxWords: this.pickPositiveInt(raw.maxWords, inferredMaxWords) || 1,
          correctAnswers: this.sanitizeCompletionAnswers(raw),
          fullNoteText: this.pickNonEmptyString(raw.fullNoteText),
        };
      case QuestionType.TABLE_COMPLETION:
        return {
          type: QuestionType.TABLE_COMPLETION,
          rowIndex: this.pickNonNegativeInt(raw.rowIndex, 0) || 0,
          columnIndex: this.pickNonNegativeInt(raw.columnIndex, 0) || 0,
          maxWords: this.pickPositiveInt(raw.maxWords, inferredMaxWords) || 1,
          correctAnswers: this.sanitizeCompletionAnswers(raw),
        };
      case QuestionType.FLOW_CHART_COMPLETION:
        return {
          type: QuestionType.FLOW_CHART_COMPLETION,
          stepLabel:
            this.pickNonEmptyString(raw.stepLabel, questionContent) ||
            questionContent,
          maxWords: this.pickPositiveInt(raw.maxWords, inferredMaxWords) || 1,
          hasWordBank: this.inferHasWordBank(raw, groupInstructions),
          wordBank: this.sanitizeWordBankList(raw.wordBank),
          correctAnswers: this.sanitizeCompletionAnswers(raw),
          fullFlowText: this.pickNonEmptyString(raw.fullFlowText),
        };
      case QuestionType.DIAGRAM_LABELING: {
        const imageUrl = this.pickNonEmptyString(raw.imageUrl);

        if (!imageUrl) {
          return undefined;
        }

        // Prefer multi-label `labels[]` from FE/crawler. Fall back to wrapping
        // legacy single-point fields (`pointLabel` + `labelCoordinate` +
        // `correctAnswers`) into a single-element labels array so old data
        // doesn't break.
        const rawLabels = Array.isArray(raw.labels) ? raw.labels : [];
        let labels;
        if (rawLabels.length > 0) {
          labels = rawLabels
            .map((l) => {
              const pointLabel = this.pickNonEmptyString(l?.pointLabel);
              const labelCoordinate = this.sanitizeCoordinate(
                l?.labelCoordinate,
              );
              const correctAnswers = this.sanitizeStringArray(
                l?.correctAnswers,
              );
              if (!pointLabel || !labelCoordinate || !correctAnswers.length) {
                return undefined;
              }
              return { pointLabel, labelCoordinate, correctAnswers };
            })
            .filter(Boolean);
        } else {
          const pointLabel = this.pickNonEmptyString(raw.pointLabel);
          const labelCoordinate = this.sanitizeCoordinate(raw.labelCoordinate);
          const correctAnswers = this.sanitizeStringArray(raw.correctAnswers);
          if (!pointLabel || !labelCoordinate || !correctAnswers.length) {
            return undefined;
          }
          labels = [{ pointLabel, labelCoordinate, correctAnswers }];
        }

        if (!labels.length) {
          return undefined;
        }

        const rawKind = raw.kind;
        const kind =
          rawKind === 'diagram' || rawKind === 'map' || rawKind === 'plan'
            ? rawKind
            : undefined;

        return {
          type: QuestionType.DIAGRAM_LABELING,
          imageUrl,
          ...(kind ? { kind } : {}),
          labels,
          hasWordBank: this.inferHasWordBank(raw, groupInstructions),
          wordBank: this.sanitizeWordBankList(raw.wordBank),
        };
      }
      case QuestionType.SHORT_ANSWER:
        return {
          type: QuestionType.SHORT_ANSWER,
          maxWords: this.pickPositiveInt(raw.maxWords, inferredMaxWords) || 1,
          correctAnswers: this.sanitizeCompletionAnswers(raw),
        };
      default:
        return undefined;
    }
  }

  private sanitizeWritingTasks(
    candidate: unknown,
    fallback: ExtractedRawDataDto['writingTasks'] | undefined,
  ): ExtractedWritingTask[] {
    return this.sanitizeList(candidate, fallback, (item, fallbackItem, index) =>
      this.sanitizeWritingTask(item, fallbackItem, index),
    );
  }

  private sanitizeWritingTask(
    candidate: unknown,
    fallback: ExtractedWritingTask | undefined,
    index: number,
  ): ExtractedWritingTask | null {
    const raw = this.toRecord(candidate);
    if (!raw && !fallback) {
      return null;
    }

    const taskType =
      this.extractWritingTaskType(raw?.taskType) ||
      this.extractWritingTaskType(fallback?.taskType) ||
      this.inferWritingTaskType(
        raw?.title,
        raw?.instructions,
        fallback?.title,
      ) ||
      (index === 0 ? 'TASK1' : 'TASK2');

    const title =
      this.pickNonEmptyString(raw?.title, fallback?.title) ||
      `IELTS Writing ${taskType}`;

    const task: ExtractedWritingTask = {
      title,
      taskType,
    };

    const idWritingTask = this.pickNonEmptyString(
      raw?.idWritingTask,
      fallback?.idWritingTask,
    );
    if (idWritingTask) {
      task.idWritingTask = idWritingTask;
    }

    const timeLimit = this.pickPositiveInt(raw?.timeLimit, fallback?.timeLimit);
    if (timeLimit) {
      task.timeLimit = timeLimit;
    }

    const image = this.pickNonEmptyString(raw?.image, fallback?.image);
    if (image) {
      task.image = image;
    }

    const instructions = this.pickNonEmptyString(
      raw?.instructions,
      fallback?.instructions,
    );
    if (instructions) {
      task.instructions = instructions;
    }

    return task;
  }

  private sanitizeSpeakingTasks(
    candidate: unknown,
    fallback: ExtractedRawDataDto['speakingTasks'] | undefined,
  ): ExtractedSpeakingTask[] {
    return this.sanitizeList(candidate, fallback, (item, fallbackItem, index) =>
      this.sanitizeSpeakingTask(item, fallbackItem, index),
    );
  }

  private sanitizeSpeakingTask(
    candidate: unknown,
    fallback: ExtractedSpeakingTask | undefined,
    index: number,
  ): ExtractedSpeakingTask | null {
    const raw = this.toRecord(candidate);
    if (!raw && !fallback) {
      return null;
    }

    const part =
      this.extractSpeakingPart(raw?.part) ||
      this.extractSpeakingPart(fallback?.part) ||
      this.inferSpeakingPart(raw?.title, fallback?.title) ||
      (['PART1', 'PART2', 'PART3'][index] as 'PART1' | 'PART2' | 'PART3');
    const questions = this.sanitizeSpeakingQuestions(
      raw?.questions,
      fallback?.questions,
    );

    if (questions.length === 0) {
      return null;
    }

    const task: ExtractedSpeakingTask = {
      title:
        this.pickNonEmptyString(raw?.title, fallback?.title) ||
        `Speaking ${part.replace('PART', 'Part ')}`,
      part,
      questions,
    };

    const idSpeakingTask = this.pickNonEmptyString(
      raw?.idSpeakingTask,
      fallback?.idSpeakingTask,
    );
    if (idSpeakingTask) {
      task.idSpeakingTask = idSpeakingTask;
    }

    return task;
  }

  private sanitizeSpeakingQuestions(
    candidate: unknown,
    fallback: ExtractedSpeakingTask['questions'] | undefined,
  ): ExtractedSpeakingQuestion[] {
    return this.sanitizeList(candidate, fallback, (item, fallbackItem, index) =>
      this.sanitizeSpeakingQuestion(item, fallbackItem, index),
    );
  }

  private sanitizeSpeakingQuestion(
    candidate: unknown,
    fallback: ExtractedSpeakingQuestion | undefined,
    index: number,
  ): ExtractedSpeakingQuestion | null {
    const raw = this.toRecord(candidate);
    if (!raw && !fallback) {
      return null;
    }

    const topic = this.pickNonEmptyString(raw?.topic, fallback?.topic);
    const prompt = this.pickNonEmptyString(raw?.prompt, fallback?.prompt);
    const subPrompts = this.sanitizeStringArray(
      raw?.subPrompts,
      fallback?.subPrompts,
    );

    if (!topic && !prompt && subPrompts.length === 0) {
      return null;
    }

    const question: ExtractedSpeakingQuestion = {
      order: this.pickNonNegativeInt(raw?.order, fallback?.order, index),
    };

    const idSpeakingQuestion = this.pickNonEmptyString(
      raw?.idSpeakingQuestion,
      fallback?.idSpeakingQuestion,
    );
    if (idSpeakingQuestion) {
      question.idSpeakingQuestion = idSpeakingQuestion;
    }
    if (topic) {
      question.topic = topic;
    }
    if (prompt) {
      question.prompt = prompt;
    }
    if (subPrompts.length > 0) {
      question.subPrompts = subPrompts;
    }

    const preparationTime = this.pickPositiveInt(
      raw?.preparationTime,
      fallback?.preparationTime,
    );
    if (preparationTime) {
      question.preparationTime = preparationTime;
    }

    const speakingTime = this.pickPositiveInt(
      raw?.speakingTime,
      fallback?.speakingTime,
    );
    if (speakingTime) {
      question.speakingTime = speakingTime;
    }

    return question;
  }

  private sanitizeList<T>(
    candidate: unknown,
    fallback: T[] | undefined,
    sanitizer: (
      item: unknown,
      fallbackItem: T | undefined,
      index: number,
    ) => T | null,
  ): T[] {
    const fallbackItems = Array.isArray(fallback) ? fallback : [];
    const sourceItems =
      Array.isArray(candidate) && candidate.length > 0
        ? candidate
        : fallbackItems;

    const sanitized = sourceItems
      .map(
        (item, index) =>
          sanitizer(item, fallbackItems[index], index) ||
          (fallbackItems[index]
            ? sanitizer(fallbackItems[index], fallbackItems[index], index)
            : null),
      )
      .filter((item): item is T => item !== null);

    if (sanitized.length > 0) {
      return sanitized;
    }

    return fallbackItems
      .map((item, index) => sanitizer(item, item, index))
      .filter((item): item is T => item !== null);
  }

  private sanitizeOptionList(candidate: unknown): Array<{
    label: string;
    text: string;
  }> {
    if (!Array.isArray(candidate)) {
      return [];
    }

    return candidate
      .map((item) => {
        if (typeof item === 'string') {
          const match = item.trim().match(/^([A-Za-z0-9]+)[).:]?\s+(.+)$/);
          if (!match) {
            return null;
          }

          return {
            label: match[1].trim(),
            text: match[2].trim(),
          };
        }

        const raw = this.toRecord(item);
        const label = this.pickNonEmptyString(raw?.label);
        const text = this.pickNonEmptyString(raw?.text);
        if (!label || !text) {
          return null;
        }

        return { label, text };
      })
      .filter(
        (
          item,
        ): item is {
          label: string;
          text: string;
        } => item !== null,
      );
  }

  private sanitizeWordBankList(candidate: unknown):
    | Array<{
        id: string;
        text: string;
      }>
    | undefined {
    if (!Array.isArray(candidate)) {
      return undefined;
    }

    const items = candidate
      .map((item, index) => {
        if (typeof item === 'string' && item.trim()) {
          return {
            id: String(index + 1),
            text: item.trim(),
          };
        }

        const raw = this.toRecord(item);
        const text = this.pickNonEmptyString(raw?.text);
        if (!text) {
          return null;
        }

        return {
          id: this.pickNonEmptyString(raw?.id) || String(index + 1),
          text,
        };
      })
      .filter(
        (
          item,
        ): item is {
          id: string;
          text: string;
        } => item !== null,
      );

    return items.length > 0 ? items : undefined;
  }

  private sanitizeCoordinate(
    candidate: unknown,
  ): { x: number; y: number } | undefined {
    const raw = this.toRecord(candidate);
    if (!raw) {
      return undefined;
    }

    const x = this.coerceFiniteNumber(raw.x);
    const y = this.coerceFiniteNumber(raw.y);
    if (x === undefined || y === undefined) {
      return undefined;
    }

    return {
      x: Math.min(100, Math.max(0, x)),
      y: Math.min(100, Math.max(0, y)),
    };
  }

  private sanitizeNumberArray(candidate: unknown): number[] {
    if (!Array.isArray(candidate)) {
      return [];
    }

    return [
      ...new Set(
        candidate
          .map((value) => this.pickNonNegativeInt(value))
          .filter((value): value is number => value !== undefined),
      ),
    ];
  }

  private pickConfidence(...values: unknown[]): number | undefined {
    for (const value of values) {
      const numberValue = this.coerceFiniteNumber(value);
      if (numberValue !== undefined) {
        return Math.min(1, Math.max(0, numberValue));
      }
    }

    return undefined;
  }

  private buildQuestionContent(
    candidateContent: unknown,
    fallbackContent: unknown,
    candidateMetadata: unknown,
    fallbackMetadata: unknown,
    questionNumber: number,
  ): string {
    return (
      this.pickNonEmptyString(candidateContent, fallbackContent) ||
      this.extractMetadataText(candidateMetadata) ||
      this.extractMetadataText(fallbackMetadata) ||
      `Question ${questionNumber}`
    );
  }

  private extractMetadataText(candidate: unknown): string | undefined {
    const raw = this.toRecord(candidate);
    if (!raw) {
      return undefined;
    }

    return this.pickNonEmptyString(
      raw.statement,
      raw.sentenceStem,
      raw.sentenceWithBlank,
      raw.noteContext,
      raw.fullParagraph,
      raw.fullNoteText,
      raw.fullFlowText,
      raw.stepLabel,
      raw.pointLabel,
    );
  }

  private resolveQuestionType(...values: unknown[]): QuestionType | undefined {
    for (const value of values) {
      const questionType = this.extractQuestionType(value);
      if (questionType) {
        return questionType;
      }
    }

    return undefined;
  }

  private extractQuestionType(value: unknown): QuestionType | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }

    const normalized = value.trim().toUpperCase();
    if (!QUESTION_TYPE_VALUES.has(normalized)) {
      return undefined;
    }

    return normalized as QuestionType;
  }

  private extractMetadataType(value: unknown): QuestionType | undefined {
    const raw = this.toRecord(value);
    return this.extractQuestionType(raw?.type);
  }

  private findDominantQuestionType(
    questions: ExtractedQuestion[],
  ): QuestionType | undefined {
    const counts = new Map<QuestionType, number>();

    for (const question of questions) {
      const questionType = this.resolveQuestionType(
        question.questionType,
        this.extractMetadataType(question.metadata),
      );
      if (!questionType) {
        continue;
      }

      counts.set(questionType, (counts.get(questionType) || 0) + 1);
    }

    return [...counts.entries()].sort(
      (left, right) => right[1] - left[1],
    )[0]?.[0];
  }

  private buildQuestionRangeTitle(
    questions: ExtractedQuestion[],
  ): string | undefined {
    if (questions.length === 0) {
      return undefined;
    }

    const first = questions[0]?.questionNumber;
    const last = questions[questions.length - 1]?.questionNumber;

    if (!first || !last) {
      return undefined;
    }

    return first === last ? `Question ${first}` : `Questions ${first}-${last}`;
  }

  private defaultPartName(testType: TestType, index: number): string {
    return testType === TestType.LISTENING
      ? `Section ${index + 1}`
      : `Part ${index + 1}`;
  }

  private countParagraphs(content: string): number | undefined {
    const paragraphs = content
      .split(/\n{2,}/)
      .map((paragraph) => paragraph.trim())
      .filter(Boolean);

    return paragraphs.length > 0 ? paragraphs.length : undefined;
  }

  private inferMaxWords(...texts: Array<unknown>): number | undefined {
    const combined = texts
      .filter((value): value is string => {
        return typeof value === 'string' && value.trim().length > 0;
      })
      .join(' ')
      .toLowerCase();

    if (!combined) {
      return undefined;
    }

    const match =
      combined.match(
        /no more than\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+words?/,
      ) ||
      combined.match(
        /(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+words?\s+(?:and\/or\s+a\s+number|only)/,
      ) ||
      combined.match(
        /write\s+(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+word/,
      );

    if (!match) {
      return undefined;
    }

    return this.parseNumberToken(match[1]);
  }

  private inferMultiSelect(
    instructions: string | undefined,
    correctOptionIndexes: number[],
  ): boolean {
    if (correctOptionIndexes.length > 1) {
      return true;
    }

    if (!instructions) {
      return false;
    }

    return /choose\s+(two|three|\d+)/i.test(instructions);
  }

  private inferHasWordBank(
    metadata: LooseRecord,
    instructions: string | undefined,
  ): boolean {
    if (Array.isArray(metadata.wordBank) && metadata.wordBank.length > 0) {
      return true;
    }

    if (!instructions) {
      return false;
    }

    return /(box|word bank|list of words|choose from the list)/i.test(
      instructions,
    );
  }

  private extractBracketedQuestionNumber(text: string): number | undefined {
    const match = text.match(/\[(\d+)\]/);
    return match ? Number(match[1]) : undefined;
  }

  private inferWritingTaskType(
    ...values: Array<unknown>
  ): 'TASK1' | 'TASK2' | undefined {
    const combined = values
      .filter((value): value is string => {
        return typeof value === 'string' && value.trim().length > 0;
      })
      .join(' ')
      .toUpperCase();

    if (combined.includes('TASK 1') || combined.includes('TASK1')) {
      return 'TASK1';
    }
    if (combined.includes('TASK 2') || combined.includes('TASK2')) {
      return 'TASK2';
    }

    return undefined;
  }

  private inferSpeakingPart(
    ...values: Array<unknown>
  ): 'PART1' | 'PART2' | 'PART3' | undefined {
    const combined = values
      .filter((value): value is string => {
        return typeof value === 'string' && value.trim().length > 0;
      })
      .join(' ')
      .toUpperCase();

    if (combined.includes('PART 1') || combined.includes('PART1')) {
      return 'PART1';
    }
    if (combined.includes('PART 2') || combined.includes('PART2')) {
      return 'PART2';
    }
    if (combined.includes('PART 3') || combined.includes('PART3')) {
      return 'PART3';
    }

    return undefined;
  }

  private extractWritingTaskType(
    value: unknown,
  ): 'TASK1' | 'TASK2' | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }

    const normalized = value.trim().toUpperCase().replace(/\s+/g, '');
    if (!WRITING_TASK_TYPES.has(normalized)) {
      return undefined;
    }

    return normalized as 'TASK1' | 'TASK2';
  }

  private extractSpeakingPart(
    value: unknown,
  ): 'PART1' | 'PART2' | 'PART3' | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }

    const normalized = value.trim().toUpperCase().replace(/\s+/g, '');
    if (!SPEAKING_PART_TYPES.has(normalized)) {
      return undefined;
    }

    return normalized as 'PART1' | 'PART2' | 'PART3';
  }

  private pickNonEmptyString(...values: unknown[]): string | undefined {
    for (const value of values) {
      if (typeof value === 'string' && value.trim()) {
        return value.trim();
      }
    }

    return undefined;
  }

  private pickEnumValue<T extends string>(
    value: unknown,
    allowedValues: readonly T[],
  ): T | null {
    if (typeof value !== 'string') {
      return null;
    }

    let normalized = value
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    if (normalized === 'NG' || normalized === 'NOTGIVEN') {
      normalized = 'NOT_GIVEN';
    }
    if (normalized === 'T' && allowedValues.includes('TRUE' as T)) {
      normalized = 'TRUE';
    }
    if (normalized === 'F' && allowedValues.includes('FALSE' as T)) {
      normalized = 'FALSE';
    }
    if (normalized === 'Y' && allowedValues.includes('YES' as T)) {
      normalized = 'YES';
    }
    if (normalized === 'N' && allowedValues.includes('NO' as T)) {
      normalized = 'NO';
    }
    return allowedValues.includes(normalized as T) ? (normalized as T) : null;
  }

  private sanitizeCompletionAnswers(raw: LooseRecord): string[] {
    const fromCorrect = this.sanitizeStringArray(raw.correctAnswers);
    if (fromCorrect.length > 0) return fromCorrect;

    const fromAccepted = this.sanitizeStringArray(raw.acceptedAnswers);
    if (fromAccepted.length > 0) return fromAccepted;

    if (typeof raw.correctAnswer === 'string' && raw.correctAnswer.trim()) {
      return [raw.correctAnswer.trim()];
    }
    return [];
  }

  private resolveOptionIndexFromLabel(
    value: unknown,
    options: Array<{ label: string; text: string }>,
  ): number | undefined {
    const numeric = this.pickNonNegativeInt(value);
    if (numeric !== undefined) {
      return options.length === 0 || numeric < options.length
        ? numeric
        : undefined;
    }
    if (typeof value !== 'string' || !value.trim()) return undefined;
    const token = value.trim();
    const upper = token.toUpperCase();
    const byLabel = options.findIndex(
      (opt) => opt.label.trim().toUpperCase() === upper,
    );
    if (byLabel >= 0) return byLabel;

    const letterMatch = upper.match(/^([A-Z])(?:\b|[.):])/);
    if (letterMatch) {
      const idx = letterMatch[1].charCodeAt(0) - 65;
      if (idx >= 0 && (options.length === 0 || idx < options.length)) {
        return idx;
      }
    }

    const byText = options.findIndex(
      (opt) => opt.text.trim().toLowerCase() === token.toLowerCase(),
    );
    return byText >= 0 ? byText : undefined;
  }

  private sanitizeMcqOptionIndexes(
    raw: LooseRecord,
    options: Array<{ label: string; text: string }>,
  ): number[] {
    const indexes: number[] = [];
    if (Array.isArray(raw.correctOptionIndexes)) {
      for (const entry of raw.correctOptionIndexes) {
        const resolved = this.resolveOptionIndexFromLabel(entry, options);
        if (resolved !== undefined) indexes.push(resolved);
      }
    }
    if (indexes.length === 0 && raw.correctOptionIndex !== undefined) {
      const resolved = this.resolveOptionIndexFromLabel(
        raw.correctOptionIndex,
        options,
      );
      if (resolved !== undefined) indexes.push(resolved);
    }
    if (indexes.length === 0 && typeof raw.correctAnswer === 'string') {
      const tokens = raw.correctAnswer
        .split(/[,/]/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const token of tokens) {
        const resolved = this.resolveOptionIndexFromLabel(token, options);
        if (resolved !== undefined) indexes.push(resolved);
      }
    }
    return [...new Set(indexes)];
  }

  private pickPositiveInt(...values: unknown[]): number | undefined {
    for (const value of values) {
      const numberValue = this.coerceFiniteNumber(value);
      if (
        numberValue !== undefined &&
        Number.isInteger(numberValue) &&
        numberValue > 0
      ) {
        return numberValue;
      }
    }

    return undefined;
  }

  private pickNonNegativeInt(...values: unknown[]): number | undefined {
    for (const value of values) {
      const numberValue = this.coerceFiniteNumber(value);
      if (
        numberValue !== undefined &&
        Number.isInteger(numberValue) &&
        numberValue >= 0
      ) {
        return numberValue;
      }
    }

    return undefined;
  }

  private sanitizeStringArray(
    candidate: unknown,
    fallback?: string[],
  ): string[] {
    const source = Array.isArray(candidate)
      ? candidate
      : Array.isArray(fallback)
        ? fallback
        : [];

    return source
      .filter((value): value is string => {
        return typeof value === 'string' && value.trim().length > 0;
      })
      .map((value) => value.trim());
  }

  private parseNumberToken(value: string): number | undefined {
    if (/^\d+$/.test(value)) {
      return Number(value);
    }

    return NUMBER_WORDS[value.toLowerCase()];
  }

  private coerceFiniteNumber(value: unknown): number | undefined {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }

    return undefined;
  }

  private toRecord(value: unknown): LooseRecord | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return undefined;
    }

    return value as LooseRecord;
  }

  private normalizeVerificationChanges(
    candidate: unknown,
    before: ExtractedRawDataDto,
    after: ExtractedRawDataDto,
  ): VerificationChangeDto[] {
    if (Array.isArray(candidate)) {
      const normalized = candidate
        .map((change) => this.normalizeVerificationChange(change))
        .filter((change): change is VerificationChangeDto => change !== null);

      if (normalized.length > 0) {
        return normalized;
      }
    }

    return this.computeVerificationChanges(before, after);
  }

  private normalizeVerificationChange(
    candidate: unknown,
  ): VerificationChangeDto | null {
    if (!candidate || typeof candidate !== 'object') {
      return null;
    }

    const raw = candidate as Record<string, unknown>;
    if (typeof raw.field !== 'string' || !raw.field.trim()) {
      return null;
    }

    return {
      field: raw.field.trim(),
      before: this.stringifyChangeValue(raw.before),
      after: this.stringifyChangeValue(raw.after),
      confidence: this.normalizeConfidence(raw.confidence),
    };
  }

  private computeVerificationChanges(
    before: unknown,
    after: unknown,
    path = 'verifiedData',
  ): VerificationChangeDto[] {
    if (this.areDeepEqual(before, after)) {
      return [];
    }

    const beforeIsObject =
      before !== null && typeof before === 'object' && !Array.isArray(before);
    const afterIsObject =
      after !== null && typeof after === 'object' && !Array.isArray(after);

    if (Array.isArray(before) && Array.isArray(after)) {
      const maxLength = Math.max(before.length, after.length);
      const changes: VerificationChangeDto[] = [];

      for (let index = 0; index < maxLength; index++) {
        changes.push(
          ...this.computeVerificationChanges(
            before[index],
            after[index],
            `${path}[${index}]`,
          ),
        );
      }

      return changes;
    }

    if (beforeIsObject && afterIsObject) {
      const keys = new Set([
        ...Object.keys(before as Record<string, unknown>),
        ...Object.keys(after as Record<string, unknown>),
      ]);

      const changes: VerificationChangeDto[] = [];
      for (const key of keys) {
        changes.push(
          ...this.computeVerificationChanges(
            (before as Record<string, unknown>)[key],
            (after as Record<string, unknown>)[key],
            `${path}.${key}`,
          ),
        );
      }
      return changes;
    }

    return [
      {
        field: path,
        before: this.stringifyChangeValue(before),
        after: this.stringifyChangeValue(after),
        confidence: 0.8,
      },
    ];
  }

  private keepOnlyRelevantSections(
    data: ExtractedRawDataDto,
    testType: TestType,
  ): ExtractedRawDataDto {
    const normalized = this.deepClone(data);

    if (testType === TestType.READING || testType === TestType.LISTENING) {
      delete normalized.writingTasks;
      delete normalized.speakingTasks;
    }

    if (testType === TestType.WRITING) {
      delete normalized.parts;
      delete normalized.speakingTasks;
    }

    if (testType === TestType.SPEAKING) {
      delete normalized.parts;
      delete normalized.writingTasks;
    }

    return normalized;
  }

  private stringifyChangeValue(value: unknown): string {
    if (value === undefined) {
      return 'undefined';
    }

    if (typeof value === 'string') {
      return value;
    }

    return JSON.stringify(value);
  }

  private normalizeConfidence(value: unknown): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return Math.min(1, Math.max(0, value));
    }

    return 0.8;
  }

  private isValidLevel(value: unknown): value is ExtractedRawDataDto['level'] {
    return (
      value === 'Low' ||
      value === 'Mid' ||
      value === 'High' ||
      value === 'Great'
    );
  }

  private deepClone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  private areDeepEqual(left: unknown, right: unknown): boolean {
    return JSON.stringify(left) === JSON.stringify(right);
  }

  private shouldUseGeminiOcrFallback(parsedData: ExtractedExamData): boolean {
    const trimmedLen = (parsedData?.rawText || '').trim().length;
    return Boolean(parsedData?.profile?.likelyImageBased) || trimmedLen < 150;
  }

  private hasUsableExtractedContent(
    data: ExtractedRawDataDto | undefined,
    testType: TestType,
  ): boolean {
    if (!data) return false;
    if (testType === TestType.WRITING) {
      return (data.writingTasks || []).some((t) => Boolean(t.title?.trim()));
    }
    if (testType === TestType.SPEAKING) {
      return (data.speakingTasks || []).some(
        (t) => Boolean(t.title?.trim()) || (t.questions || []).length > 0,
      );
    }
    return (data.parts || []).some((p) => {
      const hasPassage = (p.passage?.content || '').trim().length >= 50;
      const hasQuestions = (p.questionGroups || []).some(
        (g) => (g.questions || []).length > 0,
      );
      return hasPassage || hasQuestions;
    });
  }

  private resolveGeminiOcrModels(): string[] {
    const primary =
      this.configService?.get<string>('GEMINI_OCR_MODEL')?.trim() ||
      'gemini-2.5-flash';
    const fallback =
      this.configService?.get<string>('GEMINI_OCR_FALLBACK_MODEL')?.trim() ||
      'gemini-3.5-flash-lite';
    const extraFallback = 'gemini-flash-lite-latest';
    return Array.from(
      new Set([primary, fallback, extraFallback].filter(Boolean)),
    );
  }

  private buildGeminiDirectExtractionPrompt(testType: TestType): string {
    if (testType === TestType.WRITING) {
      return [
        'You are an expert IELTS Academic Writing PDF extractor.',
        'Inspect ALL pages of the attached PDF visually (including images, charts, tables, diagrams) and extract the Writing tasks into STRICT JSON.',
        'Return ONLY a single JSON object with this exact shape:',
        '{',
        '  "title": "string",',
        '  "level": "Low" | "Mid" | "High" | "Great",',
        '  "hasAnswerKeyInPdf": false,',
        '  "writingTasks": [',
        '    { "title": "string", "taskType": "TASK1" | "TASK2", "timeLimit": 1200 | 2400, "instructions": "full verbatim prompt text" }',
        '  ]',
        '}',
        'Rules:',
        '- Transcribe task prompts verbatim. Strip website URLs, headers, and page numbers.',
        '- Task 1 timeLimit = 1200 seconds (20 min), Task 2 timeLimit = 2400 seconds (40 min).',
        '- Output valid JSON only, no markdown fences.',
      ].join('\n');
    }

    if (testType === TestType.SPEAKING) {
      return [
        'You are an expert IELTS Speaking PDF extractor.',
        'Inspect ALL pages of the attached PDF visually and extract all Speaking parts (Part 1, Part 2 cue card, Part 3) into STRICT JSON.',
        'Return ONLY a single JSON object with this exact shape:',
        '{',
        '  "title": "string",',
        '  "level": "Low" | "Mid" | "High" | "Great",',
        '  "hasAnswerKeyInPdf": false,',
        '  "speakingTasks": [',
        '    {',
        '      "title": "Speaking Part 1",',
        '      "part": "PART1" | "PART2" | "PART3",',
        '      "questions": [',
        '        { "topic": "string", "prompt": "question text", "subPrompts": ["bullet 1"], "preparationTime": 0, "speakingTime": 120, "order": 1 }',
        '      ]',
        '    }',
        '  ]',
        '}',
        'Rules: strip website headers/footers, keep all questions verbatim, output valid JSON only.',
      ].join('\n');
    }

    const isReading = testType === TestType.READING;
    return [
      `You are an expert IELTS ${testType} exam extractor with multimodal vision.`,
      'Inspect EVERY page of the attached PDF visually — including embedded IMAGES of tables, flow charts, diagrams, boxes, and multi-column layouts.',
      'Return ONLY a single valid JSON object (no markdown fences, no commentary) matching this exact schema:',
      '{',
      '  "title": "Exam title from PDF",',
      '  "level": "Low" | "Mid" | "High" | "Great",',
      '  "hasAnswerKeyInPdf": true | false,',
      '  "parts": [',
      '    {',
      '      "namePart": "Part 1",',
      '      "order": 1,',
      isReading
        ? '      "passage": { "title": "Exact passage title", "content": "FULL VERBATIM passage text with paragraphs separated by \\n\\n", "numberParagraph": 8 },'
        : '      "passage": null,',
      '      "questionGroups": [',
      '        {',
      '          "title": "Questions 1-4",',
      '          "instructions": "Exact instructions from PDF (e.g., Choose NO MORE THAN TWO WORDS from the passage for each answer.)",',
      '          "questionType": "TRUE_FALSE_NOT_GIVEN" | "YES_NO_NOT_GIVEN" | "MULTIPLE_CHOICE" | "MATCHING_HEADING" | "MATCHING_INFORMATION" | "MATCHING_FEATURES" | "MATCHING_SENTENCE_ENDINGS" | "SENTENCE_COMPLETION" | "SUMMARY_COMPLETION" | "NOTE_COMPLETION" | "TABLE_COMPLETION" | "FLOW_CHART_COMPLETION" | "SHORT_ANSWER",',
      '          "order": 0,',
      '          "questions": [',
      '            {',
      '              "questionNumber": 1,',
      '              "content": "Complete readable question prompt",',
      '              "questionType": "same QuestionType enum",',
      '              "metadata": { ... }',
      '            }',
      '          ]',
      '        }',
      '      ]',
      '    }',
      '  ]',
      '}',
      '',
      'EXACT metadata shapes by questionType:',
      '- TRUE_FALSE_NOT_GIVEN: { "type": "TRUE_FALSE_NOT_GIVEN", "statement": "...", "correctAnswer": "TRUE" | "FALSE" | "NOT_GIVEN" }',
      '- YES_NO_NOT_GIVEN: { "type": "YES_NO_NOT_GIVEN", "statement": "...", "correctAnswer": "YES" | "NO" | "NOT_GIVEN" }',
      '- MULTIPLE_CHOICE: { "type": "MULTIPLE_CHOICE", "options": [{"label":"A","text":"..."}, ...], "correctOptionIndexes": [0], "isMultiSelect": false } (0-based index: A=0, B=1, C=2, D=3)',
      '- MATCHING_HEADING: { "type": "MATCHING_HEADING", "headings": [{"label":"i","text":"..."}], "paragraphRef": "Paragraph A", "correctHeadingIndex": 0 }',
      '- MATCHING_INFORMATION: { "type": "MATCHING_INFORMATION", "statement": "...", "paragraphLabels": ["A","B","C"], "correctParagraph": "B" }',
      '- MATCHING_FEATURES: { "type": "MATCHING_FEATURES", "statement": "...", "features": [{"label":"A","text":"..."}], "correctFeatureLabel": "A" }',
      '- MATCHING_SENTENCE_ENDINGS: { "type": "MATCHING_SENTENCE_ENDINGS", "sentenceStem": "...", "endings": [{"label":"A","text":"..."}], "correctEndingLabel": "A" }',
      '- SENTENCE_COMPLETION: { "type": "SENTENCE_COMPLETION", "sentenceWithBlank": "...", "maxWords": 2, "correctAnswers": ["exact answer"] }',
      '- SUMMARY_COMPLETION: { "type": "SUMMARY_COMPLETION", "blankLabel": "5", "maxWords": 2, "hasWordBank": false, "correctAnswers": ["exact answer"], "fullParagraph": "..." }',
      '- NOTE_COMPLETION: { "type": "NOTE_COMPLETION", "noteContext": "...", "maxWords": 2, "correctAnswers": ["exact answer"] }',
      '- TABLE_COMPLETION: { "type": "TABLE_COMPLETION", "rowIndex": 0, "columnIndex": 1, "maxWords": 2, "correctAnswers": ["exact answer"] }',
      '- FLOW_CHART_COMPLETION: { "type": "FLOW_CHART_COMPLETION", "stepLabel": "Step description with (18) ______", "maxWords": 3, "hasWordBank": false, "correctAnswers": ["exact answer"], "fullFlowText": "Full flow chart overview" }',
      '- SHORT_ANSWER: { "type": "SHORT_ANSWER", "maxWords": 2, "correctAnswers": ["exact answer"] }',
      '',
      'CRITICAL EXTRACTION RULES:',
      '1. NEVER skip questions inside images (tables, flow charts, boxes). Visually read EVERY cell/box and create ONE question object for EVERY numbered blank (e.g., 1 through 40 with ZERO gaps).',
      '2. For TABLE_COMPLETION and FLOW_CHART_COMPLETION questions inside images, carefully read ALL column headers and ALL cells in the same row (including the left column and right-hand example column!). Make each question "content" completely self-contained by including the exact column header and row context around the blank (e.g., "Classification based on: Colour | Associated fact: Red wines use (5) ______ in fermentation. | Related example: (6) ______").',
      '3. Strip website URLs, watermarks, page headers/footers (e.g. "Page 1", "http://..."), and IGNORE stray tasks belonging to other skills (e.g., a Writing Task 2 prompt at the bottom of a Reading PDF).',
      isReading
        ? '4. Split passages into Part 1, Part 2, Part 3 even if "READING PASSAGE 1/2/3" headings are absent (detect each new passage title and its questions). Keep EVERY passage 100% VERBATIM — never summarize or shorten paragraphs.'
        : '4. Group Listening questions into Part 1 (1-10), Part 2 (11-20), Part 3 (21-30), Part 4 (31-40) matching the PDF sections.',
      isReading
        ? '5. ANSWERS RULE: First check if the PDF contains an Answer Key page. If YES, copy all answers verbatim and set "hasAnswerKeyInPdf": true. If NO Answer Key exists in the PDF, set "hasAnswerKeyInPdf": false AND carefully solve EVERY question (1-40) directly from the passages! Before writing each answer, double-check: (a) STRICT WORD LIMIT: count words in every completion/short-answer and NEVER exceed maxWords (e.g. NO MORE THAN TWO WORDS -> 1 or 2 words max, NEVER 3 words); (b) GRAMMATICAL & ROW FIT: plug your answer into the blank sentence and verify it fits grammatically (noun/verb/adjective) AND matches the other columns in that table row (e.g. the example in the right column); (c) TRUE/FALSE/NOT_GIVEN: FALSE means the passage explicitly contradicts the statement, NOT_GIVEN means no information on that claim; (d) MULTIPLE_CHOICE: verify the 0-based index matches the exact option letter.'
        : '5. ANSWERS RULE: If the PDF contains an Answer Key or transcript with clear answers, fill them and set "hasAnswerKeyInPdf": true. Otherwise set "hasAnswerKeyInPdf": false and leave correctAnswers as [] / correctOptionIndexes as [] / correctAnswer as null — NEVER guess Listening answers without audio/transcript.',
    ].join('\n');
  }

  private summarizeQuestionAnswers(
    data: ExtractedRawDataDto,
    testType: TestType,
  ): { totalQuestions: number; missingAnswers: number } {
    if (testType === TestType.WRITING || testType === TestType.SPEAKING) {
      return { totalQuestions: 0, missingAnswers: 0 };
    }
    let totalQuestions = 0;
    let missingAnswers = 0;
    for (const part of data.parts || []) {
      for (const group of part.questionGroups || []) {
        for (const q of group.questions || []) {
          totalQuestions += 1;
          if (!this.hasResolvedAnswer(q.metadata)) {
            missingAnswers += 1;
          }
        }
      }
    }
    return { totalQuestions, missingAnswers };
  }

  private hasResolvedAnswer(metadata: Record<string, unknown> | undefined): boolean {
    if (!metadata || typeof metadata !== 'object') return false;
    if (typeof metadata.correctAnswer === 'string' && metadata.correctAnswer.trim()) {
      return true;
    }
    if (Array.isArray(metadata.correctAnswers) && metadata.correctAnswers.length > 0) {
      return true;
    }
    if (
      Array.isArray(metadata.correctOptionIndexes) &&
      metadata.correctOptionIndexes.length > 0
    ) {
      return true;
    }
    if (typeof metadata.correctHeadingIndex === 'number') {
      return true;
    }
    if (
      typeof metadata.correctParagraph === 'string' &&
      metadata.correctParagraph.trim()
    ) {
      return true;
    }
    if (
      typeof metadata.correctFeatureLabel === 'string' &&
      metadata.correctFeatureLabel.trim()
    ) {
      return true;
    }
    if (
      typeof metadata.correctEndingLabel === 'string' &&
      metadata.correctEndingLabel.trim()
    ) {
      return true;
    }
    if (Array.isArray(metadata.labels) && metadata.labels.length > 0) {
      return true;
    }
    return false;
  }

  private async extractExamDirectlyWithGemini(
    fileBuffer: Buffer,
    testType: TestType,
    correlationId: string,
  ): Promise<{
    data: ExtractedRawDataDto;
    hasAnswerKeyInPdf: boolean;
    model: string;
    warnings: string[];
  } | null> {
    const apiKey = this.configService?.get<string>('GEMINI_API_KEY')?.trim();
    if (!apiKey) {
      return null;
    }
    const maxBytes = 20 * 1024 * 1024;
    if (fileBuffer.length > maxBytes) {
      this.logger.warn(
        `[${correlationId}] PDF size (${fileBuffer.length} bytes) exceeds 20MB Gemini inline limit; falling back to local parser`,
      );
      return null;
    }

    const models = this.resolveGeminiOcrModels();
    const prompt = this.buildGeminiDirectExtractionPrompt(testType);
    const ai = new GoogleGenAI({ apiKey });
    const base64Pdf = fileBuffer.toString('base64');

    for (let idx = 0; idx < models.length; idx++) {
      const model = models[idx];
      try {
        this.logger.log(
          `[${correlationId}] Running direct Gemini multimodal extraction (${model})`,
        );
        const config: Record<string, unknown> = {
          temperature: 0,
          responseMimeType: 'application/json',
          maxOutputTokens: 32768,
        };
        // Gemini 2.5 models support thinkingConfig.thinkingBudget; cap it tightly
        // so verbatim passages + 40 questions never exhaust output tokens.
        if (model.startsWith('gemini-2.5')) {
          config.thinkingConfig = {
            thinkingBudget: testType === TestType.READING ? 1024 : 0,
          };
        }
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: base64Pdf,
                  },
                },
                { text: prompt },
              ],
            },
          ],
          config,
        });

        const rawText = (response.text || '').trim();
        if (!rawText) {
          const finishReason =
            (response as any)?.candidates?.[0]?.finishReason || 'UNKNOWN';
          this.logger.warn(
            `[${correlationId}] Gemini (${model}) returned empty response (finishReason=${finishReason})`,
          );
          continue;
        }

        const parsed = this.extractJsonObject(rawText);
        if (!parsed) {
          this.logger.warn(
            `[${correlationId}] Gemini (${model}) returned unparseable JSON`,
          );
          continue;
        }

        const fallbackEmpty: ExtractedRawDataDto = {
          title: `IELTS ${testType} Practice Test`,
          level: 'Mid',
        };
        const sanitized = this.normalizeVerifiedData(
          parsed,
          fallbackEmpty,
          testType,
        );

        if (!this.hasUsableExtractedContent(sanitized, testType)) {
          this.logger.warn(
            `[${correlationId}] Gemini (${model}) produced unusable exam content`,
          );
          continue;
        }

        const warnings: string[] = [];
        if (idx > 0) {
          warnings.push(
            `Đã tự động chuyển sang model dự phòng (${model}) để hoàn tất trích xuất.`,
          );
        }

        return {
          data: sanitized,
          hasAnswerKeyInPdf: parsed.hasAnswerKeyInPdf === true,
          model,
          warnings,
        };
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `[${correlationId}] Direct Gemini extraction failed on ${model}: ${errMsg}`,
        );
      }
    }

    return null;
  }

  private async ocrPdfWithGemini(
    fileBuffer: Buffer,
    testType: TestType,
    correlationId: string,
  ): Promise<ExtractedExamData | null> {
    const apiKey = this.configService?.get<string>('GEMINI_API_KEY')?.trim();
    if (!apiKey) {
      this.logger.warn(
        `[${correlationId}] Image-based PDF detected but GEMINI_API_KEY is missing; skipping Gemini OCR fallback`,
      );
      return null;
    }
    const maxBytes = 20 * 1024 * 1024;
    if (fileBuffer.length > maxBytes) {
      this.logger.warn(
        `[${correlationId}] PDF size (${fileBuffer.length} bytes) exceeds 20MB Gemini inline limit; skipping Gemini OCR fallback`,
      );
      return null;
    }

    const model =
      this.configService?.get<string>('GEMINI_OCR_MODEL')?.trim() ||
      'gemini-2.5-flash';
    this.logger.log(
      `[${correlationId}] Low/no text layer detected; running Gemini PDF OCR fallback (${model})`,
    );

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: fileBuffer.toString('base64'),
                },
              },
              {
                text:
                  `Perform accurate verbatim OCR on this IELTS ${testType} exam PDF. ` +
                  'Transcribe ALL visible text in natural reading order, preserving exact headings, ' +
                  'PASSAGE/PART/SECTION labels, instructions, numbered questions (1., 2., ...), ' +
                  'options (A, B, C, D), and tables. Output plain text only with blank lines between sections. ' +
                  'Do NOT wrap in markdown code fences, do NOT add commentary, and do NOT invent missing text.',
              },
            ],
          },
        ],
      });

      const ocrText = (response.text || '')
        .replace(/^```(?:text|markdown)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      if (ocrText.length < 50) {
        this.logger.warn(
          `[${correlationId}] Gemini OCR returned insufficient text (${ocrText.length} chars)`,
        );
        return null;
      }

      this.logger.log(
        `[${correlationId}] Gemini PDF OCR succeeded (${ocrText.length} chars)`,
      );

      return this.convertDoclingToParsedData(
        {
          text: ocrText,
          markdown: ocrText,
          confidence: Math.min(0.95, Math.max(0.75, ocrText.length / 1000)),
          warnings: [
            'Extracted via Gemini PDF OCR fallback (Docling unavailable)',
          ],
        },
        testType,
      );
    } catch (error) {
      this.logger.warn(
        `[${correlationId}] Gemini PDF OCR fallback failed`,
        error,
      );
      return null;
    }
  }

  private convertDoclingToParsedData(
    doclingResult: {
      text: string;
      markdown: string;
      confidence: number;
      warnings: string[];
    },
    testType: string,
  ): ExtractedExamData {
    // Convert Docling's text output to the format expected by structure-analyzer
    const pageContents = doclingResult.text.split(/\n\n+/).filter(Boolean);
    const pages = pageContents.map((content, index) => ({
      pageNumber: index + 1,
      text: content,
      blocks: [] as TextBlock[],
    }));

    return {
      title: 'IELTS Practice Test',
      level: 'Mid' as const,
      rawText: doclingResult.text,
      pages,
      blocks: [],
      profile: {
        pageCount: pages.length,
        averageCharsPerPage:
          doclingResult.text.length / Math.max(pages.length, 1),
        likelyImageBased: doclingResult.warnings.some((w) =>
          w.includes('image'),
        ),
        likelyMultiColumn: false,
        repeatedArtifacts: [],
      },
      confidence: doclingResult.confidence,
      warnings: doclingResult.warnings,
    };
  }
}
