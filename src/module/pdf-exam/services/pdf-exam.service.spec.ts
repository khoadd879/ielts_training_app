import { ConfigService } from '@nestjs/config';
import { QuestionType } from '@prisma/client';
import { ExtractedRawDataDto } from '../dto/extraction-result.dto';
import { TestType } from '../dto/upload-pdf.dto';
import { PdfExamService } from './pdf-exam.service';

jest.mock('./pdf-parser.service', () => ({
  PdfParserService: class PdfParserService {},
}));

describe('PdfExamService sanitizer', () => {
  let service: PdfExamService;

  beforeEach(() => {
    service = new PdfExamService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      { get: jest.fn() } as unknown as ConfigService,
    );
  });

  it('aligns question types with metadata and strips unrelated branches', () => {
    const fallback: ExtractedRawDataDto = {
      title: 'IELTS Reading Practice',
      level: 'Mid',
      parts: [
        {
          namePart: 'Part 1',
          order: 1,
          questionGroups: [
            {
              title: 'Questions 1-2',
              questionType: QuestionType.MULTIPLE_CHOICE,
              questions: [
                {
                  questionNumber: 1,
                  content: 'Where will the tour start?',
                  questionType: QuestionType.MULTIPLE_CHOICE,
                  metadata: {
                    type: QuestionType.MULTIPLE_CHOICE,
                    options: [
                      { label: 'A', text: 'At the station' },
                      { label: 'B', text: 'At the museum' },
                    ],
                    correctOptionIndexes: [],
                    isMultiSelect: false,
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    const candidate = {
      title: 'IELTS Reading Practice Set 1',
      level: 'High',
      writingTasks: [
        {
          title: 'Should be removed',
          taskType: 'TASK1',
        },
      ],
      parts: [
        {
          namePart: 'Section 1',
          helper: 'ignore me',
          questionGroups: [
            {
              title: 'Questions 1-2',
              questionType: 'SHORT_ANSWER',
              instructions: 'Choose the correct letter, A, B or C.',
              extraField: 'ignore me too',
              questions: [
                {
                  questionNumber: 1,
                  content: 'Where will the tour start?',
                  questionType: 'SHORT_ANSWER',
                  metadata: {
                    type: 'MULTIPLE_CHOICE',
                    options: [
                      {
                        label: 'A',
                        text: 'At the station',
                        extra: 'remove',
                      },
                      { label: 'B', text: 'At the museum' },
                      'C At the harbour',
                    ],
                    correctOptionIndexes: [0],
                    isMultiSelect: false,
                    extraField: 'remove',
                  },
                  stray: true,
                },
              ],
            },
          ],
        },
      ],
      debug: true,
    };

    const result = (service as any).normalizeVerifiedData(
      candidate,
      fallback,
      TestType.READING,
    ) as ExtractedRawDataDto;

    expect(result.writingTasks).toBeUndefined();
    expect(result.speakingTasks).toBeUndefined();
    expect(result.parts).toHaveLength(1);
    expect(result.parts?.[0].namePart).toBe('Section 1');

    const group = result.parts?.[0].questionGroups[0];
    expect(group?.questionType).toBe(QuestionType.MULTIPLE_CHOICE);
    expect((group as any)?.extraField).toBeUndefined();

    const question = group?.questions[0];
    expect(question?.questionType).toBe(QuestionType.MULTIPLE_CHOICE);
    expect((question as any)?.stray).toBeUndefined();
    expect(question?.metadata).toEqual({
      type: QuestionType.MULTIPLE_CHOICE,
      options: [
        { label: 'A', text: 'At the station' },
        { label: 'B', text: 'At the museum' },
        { label: 'C', text: 'At the harbour' },
      ],
      correctOptionIndexes: [0],
      isMultiSelect: false,
    });
  });

  it('falls back to parser branches when Groq returns empty reading parts', () => {
    const fallback: ExtractedRawDataDto = {
      title: 'IELTS Reading Practice',
      level: 'Mid',
      parts: [
        {
          namePart: 'Part 1',
          order: 1,
          questionGroups: [
            {
              title: 'Questions 1-2',
              questionType: QuestionType.SHORT_ANSWER,
              questions: [
                {
                  questionNumber: 1,
                  content: 'What is the name of the museum?',
                  questionType: QuestionType.SHORT_ANSWER,
                  metadata: {
                    type: QuestionType.SHORT_ANSWER,
                    maxWords: 2,
                    correctAnswers: [],
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    const result = (service as any).normalizeVerifiedData(
      {
        title: 'AI cleanup title',
        parts: [],
      },
      fallback,
      TestType.READING,
    ) as ExtractedRawDataDto;

    expect(result.title).toBe('AI cleanup title');
    expect(result.parts).toHaveLength(1);
    expect(result.parts?.[0].namePart).toBe('Part 1');
    expect(result.parts?.[0].questionGroups[0]).toMatchObject({
      title: 'Questions 1-2',
      questionType: QuestionType.SHORT_ANSWER,
      questions: [
        {
          questionNumber: 1,
          content: 'What is the name of the museum?',
          questionType: QuestionType.SHORT_ANSWER,
          metadata: {
            type: QuestionType.SHORT_ANSWER,
            maxWords: 2,
            correctAnswers: [],
          },
        },
      ],
    });
  });

  it('resolves Groq PDF model from env or falls back to openai/gpt-oss-120b', () => {
    expect((service as any).getGroqModel()).toBe('openai/gpt-oss-120b');

    const customService = new PdfExamService(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {
        get: jest.fn((key: string) =>
          key === 'GROQ_PDF_MODEL' ? 'qwen/qwen3.8-27b' : undefined,
        ),
      } as unknown as ConfigService,
      {} as any,
      {} as any,
    );
    expect((customService as any).getGroqModel()).toBe('qwen/qwen3.8-27b');
  });

  it('triggers Gemini OCR fallback for image-based or low-text PDFs only', () => {
    expect(
      (service as any).shouldUseGeminiOcrFallback({
        rawText: '',
        profile: { likelyImageBased: true },
      }),
    ).toBe(true);
    expect(
      (service as any).shouldUseGeminiOcrFallback({
        rawText: 'short text',
        profile: { likelyImageBased: false },
      }),
    ).toBe(true);
    expect(
      (service as any).shouldUseGeminiOcrFallback({
        rawText: 'A'.repeat(200),
        profile: { likelyImageBased: false },
      }),
    ).toBe(false);
  });

  it('detects empty vs usable extracted exam content', () => {
    expect(
      (service as any).hasUsableExtractedContent(
        { title: 'Empty', parts: [] },
        TestType.READING,
      ),
    ).toBe(false);
    expect(
      (service as any).hasUsableExtractedContent(
        {
          title: 'Valid',
          parts: [
            {
              namePart: 'Part 1',
              order: 1,
              passage: { title: 'P1', content: 'A'.repeat(80) },
              questionGroups: [],
            },
          ],
        },
        TestType.READING,
      ),
    ).toBe(true);
  });

  it('normalizes NOT GIVEN with spaces, MCQ letters, and acceptedAnswers/correctAnswer aliases', () => {
    const normalized = (service as any).normalizeVerifiedData(
      {
        title: 'Test 2',
        parts: [
          {
            namePart: 'Part 1',
            order: 1,
            passage: { title: 'Make That Wine!', content: 'A'.repeat(100) },
            questionGroups: [
              {
                title: 'Questions 1-3',
                questionType: 'TRUE_FALSE_NOT_GIVEN',
                questions: [
                  {
                    questionNumber: 1,
                    content: 'Wine is popular in the Near East.',
                    questionType: 'TRUE_FALSE_NOT_GIVEN',
                    metadata: {
                      type: 'TRUE_FALSE_NOT_GIVEN',
                      correctAnswer: 'NOT GIVEN',
                    },
                  },
                  {
                    questionNumber: 2,
                    content: 'Vintage wines are',
                    questionType: 'MULTIPLE_CHOICE',
                    metadata: {
                      type: 'MULTIPLE_CHOICE',
                      options: [
                        { label: 'A', text: 'mostly better' },
                        { label: 'B', text: 'often preferred' },
                        { label: 'C', text: 'often discussed' },
                      ],
                      correctAnswer: 'C',
                    },
                  },
                  {
                    questionNumber: 3,
                    content: 'Red wines use (5) ______ in fermentation.',
                    questionType: 'TABLE_COMPLETION',
                    metadata: {
                      type: 'TABLE_COMPLETION',
                      maxWords: 2,
                      acceptedAnswers: ['grape skin'],
                    },
                  },
                ],
              },
            ],
          },
        ],
      },
      { title: 'Fallback', level: 'Mid' },
      TestType.READING,
    ) as ExtractedRawDataDto;

    const qs = normalized.parts?.[0].questionGroups[0].questions ?? [];
    expect(qs[0].metadata).toMatchObject({ correctAnswer: 'NOT_GIVEN' });
    expect(qs[1].metadata).toMatchObject({ correctOptionIndexes: [2] });
    expect(qs[2].metadata).toMatchObject({ correctAnswers: ['grape skin'] });

    const summary = (service as any).summarizeQuestionAnswers(
      normalized,
      TestType.READING,
    );
    expect(summary).toEqual({ totalQuestions: 3, missingAnswers: 0 });
  });

  it('uses direct Gemini multimodal extraction first and warns when Reading answers are AI-solved', async () => {
    const mockPdfParser = { parsePdf: jest.fn() };
    const mockStructureAnalyzer = { analyze: jest.fn() };
    const mockCloudinary = {
      uploadFile: jest
        .fn()
        .mockResolvedValue({ secure_url: 'https://cdn.test/exam.pdf' }),
    };
    const mockDocling = { ensureDoclingAvailable: jest.fn() };

    const directService = new PdfExamService(
      mockPdfParser as any,
      mockStructureAnalyzer as any,
      mockCloudinary as any,
      {} as any,
      { get: jest.fn() } as unknown as ConfigService,
      mockDocling as any,
      {} as any,
    );

    jest
      .spyOn(directService as any, 'extractExamDirectlyWithGemini')
      .mockResolvedValue({
        data: {
          title: 'IELTS READING TEST 2',
          level: 'High',
          parts: [
            {
              namePart: 'Part 1',
              order: 1,
              passage: {
                title: 'Make That Wine!',
                content: 'Wine passage content '.repeat(10),
              },
              questionGroups: [
                {
                  title: 'Questions 1-1',
                  questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  questions: [
                    {
                      questionNumber: 1,
                      content: 'Wine is popular in Australia because it is healthy.',
                      questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                      metadata: {
                        type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                        statement:
                          'Wine is popular in Australia because it is healthy.',
                        correctAnswer: 'FALSE',
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        hasAnswerKeyInPdf: false,
        model: 'gemini-2.5-flash',
        warnings: [],
      });

    const result = await directService.uploadAndExtract(
      {
        buffer: Buffer.from('%PDF-1.4 mock'),
        originalname: 'test.pdf',
        mimetype: 'application/pdf',
        size: 1024,
      } as any,
      { testType: TestType.READING },
    );

    expect(result.status).toBe('READY_FOR_REVIEW');
    expect(result.rawData.title).toBe('IELTS READING TEST 2');
    expect(result.warnings?.some((w) => w.includes('AI đã tự giải gợi ý đáp án'))).toBe(
      true,
    );
    expect(mockDocling.ensureDoclingAvailable).not.toHaveBeenCalled();
    expect(mockPdfParser.parsePdf).not.toHaveBeenCalled();
    expect(mockStructureAnalyzer.analyze).not.toHaveBeenCalled();
  });

  it('resolves ordered Gemini OCR model fallback chain', () => {
    expect((service as any).resolveGeminiOcrModels()).toEqual([
      'gemini-2.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-flash-lite-latest',
    ]);
  });
});
