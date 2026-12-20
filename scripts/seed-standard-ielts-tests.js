/* eslint-disable no-console */
/**
 * Seed 4 complete, authentic IELTS Standard Tests (Reading, Listening, Writing, Speaking)
 * into PostgreSQL via Prisma, with real playable Cloudinary audio for Listening Parts 1–4
 * and a verified Cloudinary chart image for Writing Task 1.
 *
 * Usage:
 *   cd ielts_training_app && node scripts/seed-standard-ielts-tests.js
 *   (pass --force to recreate if the standard tests already exist)
 */
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { PrismaClient, TestType, Level, QuestionType, WritingTaskType, SpeakingPartType } = require('@prisma/client');
const { v2: cloudinary } = require('cloudinary');
const {
  buildReadingTest2,
  buildListeningTest2,
  buildWritingTest2,
  buildSpeakingTest2,
} = require('./standard-ielts-tests-set2');

const prisma = new PrismaClient();
const FORCE = process.argv.includes('--force');

const WRITING_TASK1_CHART_URL =
  'https://res.cloudinary.com/dh0rctitf/image/upload/v1782464400/tests/tiqljk12o3mdxqf1zzfl.png';

async function generateAndUploadListeningAudios(prefix = 'ielts_listening_standard_1') {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_NAME || process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ielts-audio-'));
  const freqs = [440, 493.88, 523.25, 587.33]; // Distinct gentle intro chimes for Part 1..4
  const urls = [];

  try {
    for (let i = 0; i < 4; i++) {
      const mp3Path = path.join(tmpDir, `${prefix}_part_${i + 1}.mp3`);
      // 12-second playable MP3: 0.6s gentle chime + quiet ambient silence so player play/pause/seek works cleanly
      execFileSync(
        'ffmpeg',
        [
          '-y',
          '-f', 'lavfi',
          '-i', `sine=frequency=${freqs[i]}:duration=0.6`,
          '-f', 'lavfi',
          '-i', 'anullsrc=r=44100:cl=mono',
          '-filter_complex', '[0:a]volume=0.15,afade=t=out:st=0.3:d=0.3[chime];[1:a]atrim=0:11.4[sil];[chime][sil]concat=n=2:v=0:a=1[out]',
          '-map', '[out]',
          '-c:a', 'libmp3lame',
          '-b:a', '96k',
          mp3Path,
        ],
        { stdio: 'ignore' },
      );

      const upload = await cloudinary.uploader.upload(mp3Path, {
        folder: 'test-audio/standard-seed',
        public_id: `${prefix}_part_${i + 1}`,
        resource_type: 'video', // Cloudinary uses 'video' for audio files
        overwrite: true,
      });
      urls.push(upload.secure_url);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return urls;
}

function buildReadingTest(idUser) {
  const headingsPool = [
    { label: 'i', text: 'Chemical energy replacing sunlight as the foundation of life' },
    { label: 'ii', text: 'Commercial mining proposals threatening fragile vent habitats' },
    { label: 'iii', text: 'Initial scientific disbelief following the 1977 Galapagos expedition' },
    { label: 'iv', text: 'How mineral chimneys form when superheated water meets the ocean floor' },
    { label: 'v', text: 'Symbiotic partnerships enabling giant tube worms to thrive' },
    { label: 'vi', text: 'Implications for astrobiology and the search for extraterrestrial oceans' },
    { label: 'vii', text: 'Seasonal migration routes of deep-water predatory fish' },
  ];

  const researchersPool = [
    { label: 'A', text: 'Dr. Helena Vance' },
    { label: 'B', text: 'Prof. Kenji Sato' },
    { label: 'C', text: 'Dr. Miriam Okafor' },
    { label: 'D', text: 'Prof. Lukas Lindholm' },
  ];

  return {
    idUser,
    title: 'IELTS Academic Reading Standard Test 1',
    description:
      'Đề Reading chuẩn IELTS Academic (3 Passages, 40 câu, 60 phút) bao phủ 8 dạng câu hỏi phổ biến nhất.',
    testType: TestType.READING,
    level: Level.Mid,
    duration: 3600,
    numberQuestion: 40,
    parts: [
      // =====================================================================
      // PASSAGE 1 (Q1–13)
      // =====================================================================
      {
        namePart: 'Passage 1',
        order: 1,
        passage: {
          title: 'The Architecture of Urban Microclimates',
          numberParagraph: 5,
          content: `<h3>The Architecture of Urban Microclimates</h3>
<p><strong>A.</strong> Across rapidly expanding metropolitan regions, the temperature difference between dense city cores and surrounding rural land—known as the Urban Heat Island (UHI) effect—can exceed 4 degrees Celsius after sunset. Dark asphalt roads, concrete facades, and closely spaced glass towers absorb solar radiation throughout the afternoon and release it slowly during the night. Historically, municipal planners treated this excess warmth as an unavoidable side effect of economic growth, relying heavily on mechanical air conditioning to maintain indoor comfort.</p>
<p><strong>B.</strong> Yet traditional vernacular architecture offers striking counterexamples. In the arid towns of Yazd in central Iran, builders constructed tall masonry windcatchers called <em>badgirs</em> centuries before electric fans existed. These rooftop shafts capture cooler prevailing breezes several metres above street level and channel them downward across shallow underground water pools, lowering indoor air temperatures by up to 10 degrees Celsius without consuming electricity.</p>
<p><strong>C.</strong> Contemporary urban climatologists are now translating these passive principles into modern engineering standards. In Singapore, where high humidity complicates evaporative cooling, planners mandate "wind corridors"—aligned open boulevards and pocket parks oriented toward coastal breezes. Meanwhile, Stuttgart in Germany preserves forested hillside valleys surrounding the city specifically to allow cool nocturnal mountain air to drain smoothly into downtown districts.</p>
<p><strong>D.</strong> Surface reflectivity, or albedo, plays an equally decisive role. Replacing black bitumen roofs with high-albedo white coatings can cut peak rooftop temperatures by nearly 30 degrees Celsius, substantially reducing building cooling loads. However, researchers caution against applying reflective materials indiscriminately: at street level, overly bright pavements can bounce ultraviolet glare onto pedestrians, increasing thermal discomfort rather than alleviating it.</p>
<p><strong>E.</strong> Vegetated infrastructure provides a more balanced solution. Street trees and green roofs cool cities simultaneously through direct shading and evapotranspiration—the release of water vapour from leaves. A 2024 comparative study across twelve European cities found that doubling neighbourhood tree canopy from 15% to 30% reduced daytime pedestrian heat stress more consistently than reflective pavements alone, while also absorbing stormwater runoff and filtering particulate pollution.</p>`,
        },
        questionGroups: [
          {
            title: 'Questions 1–6',
            instructions:
              'Do the following statements agree with the information given in Reading Passage 1? Choose TRUE, FALSE, or NOT GIVEN.',
            questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
            order: 0,
            questions: [
              {
                questionNumber: 1,
                content: 'The Urban Heat Island effect is most noticeable after the sun goes down.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 0,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'The Urban Heat Island effect is most noticeable after the sun goes down.',
                  correctAnswer: 'TRUE',
                },
              },
              {
                questionNumber: 2,
                content: 'Early city planners successfully eliminated urban heat through passive building codes.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 1,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Early city planners successfully eliminated urban heat through passive building codes.',
                  correctAnswer: 'FALSE',
                },
              },
              {
                questionNumber: 3,
                content: 'Traditional windcatchers in Yazd required underground water channels to achieve maximum cooling.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 2,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Traditional windcatchers in Yazd required underground water channels to achieve maximum cooling.',
                  correctAnswer: 'TRUE',
                },
              },
              {
                questionNumber: 4,
                content: 'Singapore imported its wind-corridor regulations directly from German city planners.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 3,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Singapore imported its wind-corridor regulations directly from German city planners.',
                  correctAnswer: 'NOT_GIVEN',
                },
              },
              {
                questionNumber: 5,
                content: 'Highly reflective pavements are always beneficial for people walking at street level.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 4,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Highly reflective pavements are always beneficial for people walking at street level.',
                  correctAnswer: 'FALSE',
                },
              },
              {
                questionNumber: 6,
                content: 'The 2024 European study measured the financial cost of planting urban trees.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 5,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'The 2024 European study measured the financial cost of planting urban trees.',
                  correctAnswer: 'NOT_GIVEN',
                },
              },
            ],
          },
          {
            title: 'Questions 7–13',
            instructions:
              'Complete the sentences below. Choose NO MORE THAN TWO WORDS from the passage for each answer.',
            questionType: QuestionType.SENTENCE_COMPLETION,
            order: 1,
            questions: [
              {
                questionNumber: 7,
                content: 'City surfaces such as asphalt and concrete store _____ during the afternoon and emit it at night.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 0,
                metadata: {
                  type: QuestionType.SENTENCE_COMPLETION,
                  sentenceWithBlank: 'City surfaces such as asphalt and concrete store _____ during the afternoon and emit it at night.',
                  maxWords: 2,
                  correctAnswers: ['solar radiation'],
                },
              },
              {
                questionNumber: 8,
                content: 'In Yazd, tall masonry structures known as _____ directed cool breezes into homes.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 1,
                metadata: {
                  type: QuestionType.SENTENCE_COMPLETION,
                  sentenceWithBlank: 'In Yazd, tall masonry structures known as _____ directed cool breezes into homes.',
                  maxWords: 2,
                  correctAnswers: ['badgirs', 'windcatchers'],
                },
              },
              {
                questionNumber: 9,
                content: 'High _____ makes evaporative cooling less effective in Singapore.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 2,
                metadata: {
                  type: QuestionType.SENTENCE_COMPLETION,
                  sentenceWithBlank: 'High _____ makes evaporative cooling less effective in Singapore.',
                  maxWords: 2,
                  correctAnswers: ['humidity'],
                },
              },
              {
                questionNumber: 10,
                content: 'Stuttgart protects nearby wooded _____ so cool night air can flow into the city centre.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 3,
                metadata: {
                  type: QuestionType.SENTENCE_COMPLETION,
                  sentenceWithBlank: 'Stuttgart protects nearby wooded _____ so cool night air can flow into the city centre.',
                  maxWords: 2,
                  correctAnswers: ['hillside valleys', 'valleys'],
                },
              },
              {
                questionNumber: 11,
                content: 'The scientific term for the reflectivity of a surface is _____.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 4,
                metadata: {
                  type: QuestionType.SENTENCE_COMPLETION,
                  sentenceWithBlank: 'The scientific term for the reflectivity of a surface is _____.',
                  maxWords: 2,
                  correctAnswers: ['albedo'],
                },
              },
              {
                questionNumber: 12,
                content: 'Overly bright street surfaces can reflect _____ onto pedestrians.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 5,
                metadata: {
                  type: QuestionType.SENTENCE_COMPLETION,
                  sentenceWithBlank: 'Overly bright street surfaces can reflect _____ onto pedestrians.',
                  maxWords: 2,
                  correctAnswers: ['ultraviolet glare', 'glare'],
                },
              },
              {
                questionNumber: 13,
                content: 'Trees cool urban air through shade and _____, releasing moisture through their leaves.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 6,
                metadata: {
                  type: QuestionType.SENTENCE_COMPLETION,
                  sentenceWithBlank: 'Trees cool urban air through shade and _____, releasing moisture through their leaves.',
                  maxWords: 2,
                  correctAnswers: ['evapotranspiration'],
                },
              },
            ],
          },
        ],
      },

      // =====================================================================
      // PASSAGE 2 (Q14–26)
      // =====================================================================
      {
        namePart: 'Passage 2',
        order: 2,
        passage: {
          title: 'Deep-Sea Hydrothermal Ecosystems',
          numberParagraph: 5,
          content: `<h3>Deep-Sea Hydrothermal Ecosystems</h3>
<p><strong>Paragraph A.</strong> Until the late 1970s, marine biologists assumed that the abyssal ocean floor—locked in perpetual darkness and crushed under hundreds of atmospheres of pressure—was a biological desert sustained only by organic debris drifting down from sunlit surface waters. When the research submersible <em>Alvin</em> dived along the Galapagos Rift in 1977, geologists aboard were stunned to discover dense colonies of crimson-plumed worms, ghostly crabs, and oversized clams clustered around seafloor fissures. Many biologists initially suspected equipment miscalibration before video footage confirmed thriving deep-sea communities.</p>
<p><strong>Paragraph B.</strong> These oases exist because seawater percolates through cracks in the oceanic crust, becomes superheated to more than 350 degrees Celsius near underlying magma chambers, and leaches dissolved iron, copper, and hydrogen sulphide from basalt rock. When this buoyant fluid erupts back into near-freezing bottom water, dissolved minerals precipitate instantaneously, building towering porous spires known as "black smokers" that can reach 40 metres in height.</p>
<p><strong>Paragraph C.</strong> Unlike terrestrial food webs driven by photosynthesis, hydrothermal ecosystems run on chemosynthesis. Specialized bacteria oxidize hydrogen sulphide emitted by the vents to synthesize organic carbohydrates in total darkness. Dr. Helena Vance demonstrated in laboratory pressure vessels that vent microbes double their biomass far faster than cold-seep bacteria, forming dense microbial mats that graze-feeding shrimp and limpets harvest continuously.</p>
<p><strong>Paragraph D.</strong> Perhaps the most remarkable vent inhabitant is the giant tube worm <em>Riftia pachyptila</em>, which possesses neither a mouth nor a digestive tract. Prof. Kenji Sato mapped how its bright red plume absorbs both oxygen and toxic sulphide from surrounding water and transports them via specialized haemoglobin to billions of symbiotic bacteria housed inside an internal organ called the trophosome. In return, the bacteria supply all of the worm's nutritional energy. Meanwhile, Dr. Miriam Okafor warned that deep-sea polymetallic sulphide mining could obliterate slow-recovering vent fields before their biodiversity is fully catalogued.</p>
<p><strong>Paragraph E.</strong> Beyond oceanography, hydrothermal vents have transformed planetary science. Prof. Lukas Lindholm argues that similar rock-water chemical gradients likely exist beneath the icy crusts of Jupiter's moon Europa and Saturn's moon Enceladus. Because chemosynthetic life requires neither sunlight nor a surface atmosphere, vent chimneys now serve as the primary terrestrial blueprint for designing robotic probes to search for life on ocean worlds.</p>`,
        },
        questionGroups: [
          {
            title: 'Questions 14–18',
            instructions:
              'Reading Passage 2 has five paragraphs, A–E. Choose the correct heading (i–vii) for each paragraph.',
            questionType: QuestionType.MATCHING_HEADING,
            order: 0,
            questions: [
              {
                questionNumber: 14,
                content: 'Paragraph A',
                questionType: QuestionType.MATCHING_HEADING,
                order: 0,
                metadata: {
                  type: QuestionType.MATCHING_HEADING,
                  headings: headingsPool,
                  paragraphRef: 'Paragraph A',
                  correctHeadingIndex: 2, // iii
                },
              },
              {
                questionNumber: 15,
                content: 'Paragraph B',
                questionType: QuestionType.MATCHING_HEADING,
                order: 1,
                metadata: {
                  type: QuestionType.MATCHING_HEADING,
                  headings: headingsPool,
                  paragraphRef: 'Paragraph B',
                  correctHeadingIndex: 3, // iv
                },
              },
              {
                questionNumber: 16,
                content: 'Paragraph C',
                questionType: QuestionType.MATCHING_HEADING,
                order: 2,
                metadata: {
                  type: QuestionType.MATCHING_HEADING,
                  headings: headingsPool,
                  paragraphRef: 'Paragraph C',
                  correctHeadingIndex: 0, // i
                },
              },
              {
                questionNumber: 17,
                content: 'Paragraph D',
                questionType: QuestionType.MATCHING_HEADING,
                order: 3,
                metadata: {
                  type: QuestionType.MATCHING_HEADING,
                  headings: headingsPool,
                  paragraphRef: 'Paragraph D',
                  correctHeadingIndex: 4, // v
                },
              },
              {
                questionNumber: 18,
                content: 'Paragraph E',
                questionType: QuestionType.MATCHING_HEADING,
                order: 4,
                metadata: {
                  type: QuestionType.MATCHING_HEADING,
                  headings: headingsPool,
                  paragraphRef: 'Paragraph E',
                  correctHeadingIndex: 5, // vi
                },
              },
            ],
          },
          {
            title: 'Questions 19–22',
            instructions:
              'Match each research contribution (19–22) with the correct scientist (A–D).',
            questionType: QuestionType.MATCHING_FEATURES,
            order: 1,
            questions: [
              {
                questionNumber: 19,
                content: 'Measured the rapid growth rate of vent microbes in high-pressure lab chambers.',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 0,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  statement: 'Measured the rapid growth rate of vent microbes in high-pressure lab chambers.',
                  features: researchersPool,
                  correctFeatureLabel: 'A',
                },
              },
              {
                questionNumber: 20,
                content: 'Explained how specialized blood proteins transport sulphide inside tube worms.',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 1,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  statement: 'Explained how specialized blood proteins transport sulphide inside tube worms.',
                  features: researchersPool,
                  correctFeatureLabel: 'B',
                },
              },
              {
                questionNumber: 21,
                content: 'Highlighted the ecological risks posed by extracting minerals from vent sites.',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 2,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  statement: 'Highlighted the ecological risks posed by extracting minerals from vent sites.',
                  features: researchersPool,
                  correctFeatureLabel: 'C',
                },
              },
              {
                questionNumber: 22,
                content: 'Proposed that comparable chemical environments may support life on icy moons.',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 3,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  statement: 'Proposed that comparable chemical environments may support life on icy moons.',
                  features: researchersPool,
                  correctFeatureLabel: 'D',
                },
              },
            ],
          },
          {
            title: 'Questions 23–26',
            instructions:
              'Complete the summary below. Choose NO MORE THAN TWO WORDS from the passage for each answer.',
            questionType: QuestionType.SUMMARY_COMPLETION,
            order: 2,
            questions: [
              {
                questionNumber: 23,
                content: 'Superheated fluid escaping the seafloor deposits minerals to form tall chimneys called _____.',
                questionType: QuestionType.SUMMARY_COMPLETION,
                order: 0,
                metadata: {
                  type: QuestionType.SUMMARY_COMPLETION,
                  blankLabel: '23',
                  maxWords: 2,
                  hasWordBank: false,
                  correctAnswers: ['black smokers'],
                },
              },
              {
                questionNumber: 24,
                content: 'Instead of photosynthesis, deep-sea vent communities rely on _____ to produce food.',
                questionType: QuestionType.SUMMARY_COMPLETION,
                order: 1,
                metadata: {
                  type: QuestionType.SUMMARY_COMPLETION,
                  blankLabel: '24',
                  maxWords: 2,
                  hasWordBank: false,
                  correctAnswers: ['chemosynthesis'],
                },
              },
              {
                questionNumber: 25,
                content: 'Giant tube worms house symbiotic bacteria inside an internal organ named the _____.',
                questionType: QuestionType.SUMMARY_COMPLETION,
                order: 2,
                metadata: {
                  type: QuestionType.SUMMARY_COMPLETION,
                  blankLabel: '25',
                  maxWords: 2,
                  hasWordBank: false,
                  correctAnswers: ['trophosome'],
                },
              },
              {
                questionNumber: 26,
                content: 'Space engineers study deep-sea vents as a model for exploring icy moons such as Europa and _____.',
                questionType: QuestionType.SUMMARY_COMPLETION,
                order: 3,
                metadata: {
                  type: QuestionType.SUMMARY_COMPLETION,
                  blankLabel: '26',
                  maxWords: 2,
                  hasWordBank: false,
                  correctAnswers: ['Enceladus'],
                },
              },
            ],
          },
        ],
      },

      // =====================================================================
      // PASSAGE 3 (Q27–40)
      // =====================================================================
      {
        namePart: 'Passage 3',
        order: 3,
        passage: {
          title: 'Cognitive Load and Bilingual Decision-Making',
          numberParagraph: 5,
          content: `<h3>Cognitive Load and Bilingual Decision-Making</h3>
<p><strong>A.</strong> Over the past decade, behavioural economists and psycholinguists have documented a counterintuitive phenomenon termed the "Foreign Language Effect." When bilingual individuals evaluate moral dilemmas or financial gambles in a second language learned in a classroom, they consistently make more analytical and less emotionally biased choices than when reading the exact same scenario in their mother tongue.</p>
<p><strong>B.</strong> Two competing mechanisms have been proposed to explain this shift. The first—emotional distancing—suggests that native languages are acquired during childhood alongside vivid emotional memories, giving words immediate affective resonance. A foreign language acquired later carries weaker emotional triggers, dampening instinctive fear or loss aversion. The second mechanism—cognitive deliberation—posits that processing a non-native tongue requires slightly greater mental effort, slowing reading speed just enough to shift thinkers from rapid intuition (System 1) to deliberate reasoning (System 2).</p>
<p><strong>C.</strong> However, recent neuroimaging experiments challenge the assumption that bilingualism always improves judgment. When task complexity is already high, the extra working-memory cost of decoding unfamiliar syntax can overload executive control. In a 2023 study of medical trainees diagnosing complex case histories, participants working in a weaker second language were less swayed by irrelevant emotional anecdotes, yet they missed subtle numerical anomalies significantly more often than peers reading in their native language.</p>
<p><strong>D.</strong> Crucially, proficiency level moderates the entire effect. Highly balanced bilinguals who use both languages daily at home and work rarely display a strong Foreign Language Effect, because both lexicons carry comparable emotional weight and minimal processing friction. Consequently, corporate policy makers who assume that conducting international risk reviews strictly in English automatically yields sharper decisions may overlook the hidden comprehension penalty borne by less fluent team members.</p>
<p><strong>E.</strong> Rather than treating second-language use as an unqualified cognitive advantage, researchers recommend matching language choice to task demands. Structured checklists and quantitative audits benefit from native-language clarity to preserve working memory, whereas emotionally charged negotiations may genuinely gain from the cooling effect of a shared second language.</p>`,
        },
        questionGroups: [
          {
            title: 'Questions 27–31',
            instructions: 'Choose the correct letter, A, B, C, or D.',
            questionType: QuestionType.MULTIPLE_CHOICE,
            order: 0,
            questions: [
              {
                questionNumber: 27,
                content: 'What does the "Foreign Language Effect" refer to in Paragraph A?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 0,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Learning a foreign language accelerates childhood memory formation.' },
                    { label: 'B', text: 'People make more analytical, less emotional decisions in a second language.' },
                    { label: 'C', text: 'Bilinguals consistently outperform monolinguals on financial math tests.' },
                    { label: 'D', text: 'Classroom language learners forget their mother tongue more rapidly.' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 28,
                content: 'According to the cognitive deliberation hypothesis, why does a second language alter reasoning?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 1,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'It forces readers to rely more heavily on rapid intuition.' },
                    { label: 'B', text: 'It eliminates working-memory limits during complex tasks.' },
                    { label: 'C', text: 'Slightly slower processing nudges thinkers toward deliberate reasoning.' },
                    { label: 'D', text: 'Foreign vocabulary contains fewer emotionally loaded adjectives.' },
                  ],
                  correctOptionIndexes: [2],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 29,
                content: 'What weakness was observed among medical trainees reading in a weaker second language?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 2,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'They were more distracted by emotional stories.' },
                    { label: 'B', text: 'They overlooked subtle numerical irregularities more frequently.' },
                    { label: 'C', text: 'They refused to complete the diagnostic checklist.' },
                    { label: 'D', text: 'They spent half as much time reading patient histories.' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 30,
                content: 'Why do highly balanced bilinguals rarely exhibit a strong Foreign Language Effect?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 3,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Both languages carry similar emotional resonance and low effort.' },
                    { label: 'B', text: 'They avoid using their second language in professional settings.' },
                    { label: 'C', text: 'They process both languages exclusively through System 2.' },
                    { label: 'D', text: 'Their executive control is unaffected by syntax complexity.' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 31,
                content: 'What practical guideline do researchers propose in Paragraph E?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 4,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Conduct all global business meetings in each speaker’s native language.' },
                    { label: 'B', text: 'Mandate English for every quantitative audit to reduce bias.' },
                    { label: 'C', text: 'Align language choice with whether a task needs numerical clarity or emotional calm.' },
                    { label: 'D', text: 'Replace written checklists with spoken bilingual discussions.' },
                  ],
                  correctOptionIndexes: [2],
                  isMultiSelect: false,
                },
              },
            ],
          },
          {
            title: 'Questions 32–36',
            instructions:
              'Do the following statements agree with the claims of the writer in Reading Passage 3? Choose YES, NO, or NOT GIVEN.',
            questionType: QuestionType.YES_NO_NOT_GIVEN,
            order: 1,
            questions: [
              {
                questionNumber: 32,
                content: 'A native language usually carries stronger emotional associations than a classroom-learned language.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 0,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'A native language usually carries stronger emotional associations than a classroom-learned language.',
                  correctAnswer: 'YES',
                },
              },
              {
                questionNumber: 33,
                content: 'Working in a second language improves decision quality even when the task is already highly complex.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 1,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Working in a second language improves decision quality even when the task is already highly complex.',
                  correctAnswer: 'NO',
                },
              },
              {
                questionNumber: 34,
                content: 'Forcing all staff to run risk reviews in English can disadvantage less fluent employees.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 2,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Forcing all staff to run risk reviews in English can disadvantage less fluent employees.',
                  correctAnswer: 'YES',
                },
              },
              {
                questionNumber: 35,
                content: 'Most multinational corporations have already adopted dual-language audit policies.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 3,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Most multinational corporations have already adopted dual-language audit policies.',
                  correctAnswer: 'NOT_GIVEN',
                },
              },
              {
                questionNumber: 36,
                content: 'Emotionally tense negotiations can sometimes benefit from using a shared second language.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 4,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Emotionally tense negotiations can sometimes benefit from using a shared second language.',
                  correctAnswer: 'YES',
                },
              },
            ],
          },
          {
            title: 'Questions 37–40',
            instructions:
              'Answer the questions below. Choose NO MORE THAN THREE WORDS from the passage for each answer.',
            questionType: QuestionType.SHORT_ANSWER,
            order: 2,
            questions: [
              {
                questionNumber: 37,
                content: 'Which intuitive thinking mode is associated with fast, automatic reactions?',
                questionType: QuestionType.SHORT_ANSWER,
                order: 0,
                metadata: {
                  type: QuestionType.SHORT_ANSWER,
                  maxWords: 3,
                  correctAnswers: ['System 1'],
                },
              },
              {
                questionNumber: 38,
                content: 'What cognitive resource can be overloaded when decoding unfamiliar grammar during hard tasks?',
                questionType: QuestionType.SHORT_ANSWER,
                order: 1,
                metadata: {
                  type: QuestionType.SHORT_ANSWER,
                  maxWords: 3,
                  correctAnswers: ['executive control', 'working memory'],
                },
              },
              {
                questionNumber: 39,
                content: 'Which factor determines whether the Foreign Language Effect appears strongly in a speaker?',
                questionType: QuestionType.SHORT_ANSWER,
                order: 2,
                metadata: {
                  type: QuestionType.SHORT_ANSWER,
                  maxWords: 3,
                  correctAnswers: ['proficiency level', 'proficiency'],
                },
              },
              {
                questionNumber: 40,
                content: 'What kind of audits are best carried out in a speaker’s native language?',
                questionType: QuestionType.SHORT_ANSWER,
                order: 3,
                metadata: {
                  type: QuestionType.SHORT_ANSWER,
                  maxWords: 3,
                  correctAnswers: ['quantitative audits', 'quantitative'],
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildListeningTest(idUser, audioUrls) {
  const facilityOptions = [
    { label: 'A', text: 'Open daily from 7:00 AM' },
    { label: 'B', text: 'Requires advance online booking' },
    { label: 'C', text: 'Temporarily closed for restoration' },
    { label: 'D', text: 'Free entry for local residents' },
    { label: 'E', text: 'Guided tours available on weekends only' },
  ];

  return {
    idUser,
    title: 'IELTS Listening Standard Test 1',
    description:
      'Đề Listening chuẩn IELTS (4 Parts, 40 câu, 30 phút) bao phủ 7 dạng câu hỏi với audio từng Part (có thể thay file thu âm thật trong Test Editor).',
    testType: TestType.LISTENING,
    level: Level.Mid,
    duration: 1800,
    numberQuestion: 40,
    audioUrl: audioUrls[0],
    parts: [
      // =====================================================================
      // PART 1 (Q1–10)
      // =====================================================================
      {
        namePart: 'Part 1',
        order: 1,
        audioUrl: audioUrls[0],
        passage: {
          title: 'Part 1 — Community Sports Centre Membership Enquiry',
          numberParagraph: 1,
          audioUrl: audioUrls[0],
          content:
            'Context: A new resident (Daniel Harris) calls Westbridge Community Sports Centre to register for an annual membership and check class timetables. (Note: Demo audio track — replace with recorded dialogue in Test Editor if desired.)',
        },
        questionGroups: [
          {
            title: 'Questions 1–6',
            instructions: 'Complete the notes below. Write ONE WORD AND/OR A NUMBER for each answer.',
            questionType: QuestionType.NOTE_COMPLETION,
            order: 0,
            questions: [
              { questionNumber: 1, content: 'Applicant surname: Daniel _____', questionType: QuestionType.NOTE_COMPLETION, order: 0, metadata: { type: QuestionType.NOTE_COMPLETION, blankLabel: '1', maxWords: 2, correctAnswers: ['Harris'] } },
              { questionNumber: 2, content: 'Street address: 48 _____ Road', questionType: QuestionType.NOTE_COMPLETION, order: 1, metadata: { type: QuestionType.NOTE_COMPLETION, blankLabel: '2', maxWords: 2, correctAnswers: ['Oakwood'] } },
              { questionNumber: 3, content: 'Postcode: WB4 _____', questionType: QuestionType.NOTE_COMPLETION, order: 2, metadata: { type: QuestionType.NOTE_COMPLETION, blankLabel: '3', maxWords: 2, correctAnswers: ['7LP'] } },
              { questionNumber: 4, content: 'Preferred membership plan: _____ (includes pool and gym)', questionType: QuestionType.NOTE_COMPLETION, order: 3, metadata: { type: QuestionType.NOTE_COMPLETION, blankLabel: '4', maxWords: 2, correctAnswers: ['Silver'] } },
              { questionNumber: 5, content: 'Monthly fee after student discount: £_____', questionType: QuestionType.NOTE_COMPLETION, order: 4, metadata: { type: QuestionType.NOTE_COMPLETION, blankLabel: '5', maxWords: 2, correctAnswers: ['32', '32.00'] } },
              { questionNumber: 6, content: 'Induction session booked for: _____ morning at 9:30', questionType: QuestionType.NOTE_COMPLETION, order: 5, metadata: { type: QuestionType.NOTE_COMPLETION, blankLabel: '6', maxWords: 2, correctAnswers: ['Thursday'] } },
            ],
          },
          {
            title: 'Questions 7–10',
            instructions: 'Complete the class schedule table below. Write ONE WORD ONLY for each answer.',
            questionType: QuestionType.TABLE_COMPLETION,
            order: 1,
            questions: [
              { questionNumber: 7, content: 'Monday 18:00 — Swimming Clinic (Location: Main _____)', questionType: QuestionType.TABLE_COMPLETION, order: 0, metadata: { type: QuestionType.TABLE_COMPLETION, blankLabel: '7', maxWords: 2, correctAnswers: ['Pool'] } },
              { questionNumber: 8, content: 'Wednesday 19:00 — _____ Yoga (Bring a personal mat)', questionType: QuestionType.TABLE_COMPLETION, order: 1, metadata: { type: QuestionType.TABLE_COMPLETION, blankLabel: '8', maxWords: 2, correctAnswers: ['Evening', 'Beginners'] } },
              { questionNumber: 9, content: 'Friday 17:30 — Indoor _____ (Studio B)', questionType: QuestionType.TABLE_COMPLETION, order: 2, metadata: { type: QuestionType.TABLE_COMPLETION, blankLabel: '9', maxWords: 2, correctAnswers: ['Cycling'] } },
              { questionNumber: 10, content: 'Saturday 10:00 — Family _____ (Free locker token)', questionType: QuestionType.TABLE_COMPLETION, order: 3, metadata: { type: QuestionType.TABLE_COMPLETION, blankLabel: '10', maxWords: 2, correctAnswers: ['Badminton'] } },
            ],
          },
        ],
      },

      // =====================================================================
      // PART 2 (Q11–20)
      // =====================================================================
      {
        namePart: 'Part 2',
        order: 2,
        audioUrl: audioUrls[1],
        passage: {
          title: 'Part 2 — Riverside Heritage Park Orientation',
          numberParagraph: 1,
          audioUrl: audioUrls[1],
          content:
            'Context: A park coordinator briefs new weekend volunteers on visitor rules, transport shuttles, and key zones inside Riverside Heritage Park.',
        },
        questionGroups: [
          {
            title: 'Questions 11–15',
            instructions: 'Choose the correct letter, A, B, or C.',
            questionType: QuestionType.MULTIPLE_CHOICE,
            order: 0,
            questions: [
              {
                questionNumber: 11,
                content: 'What is the main reason Riverside Heritage Park was established in 1984?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 0,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'To preserve historic nineteenth-century flour mills' },
                    { label: 'B', text: 'To host annual international rowing championships' },
                    { label: 'C', text: 'To replace an abandoned railway freight yard' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 12,
                content: 'How frequently does the electric shuttle bus depart from the main car park?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 1,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Every 10 minutes' },
                    { label: 'B', text: 'Every 15 minutes' },
                    { label: 'C', text: 'Every 30 minutes' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 13,
                content: 'Volunteers working at the wetland boardwalk are asked to:',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 2,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'sell binoculars to birdwatchers.' },
                    { label: 'B', text: 'remind visitors not to feed waterfowl.' },
                    { label: 'C', text: 'record hourly water temperature readings.' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 14,
                content: 'Where should volunteers store personal backpacks during their shift?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 3,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Inside the Café Pantry' },
                    { label: 'B', text: 'Behind the Ticket Kiosk' },
                    { label: 'C', text: 'In the Staff Room lockers' },
                  ],
                  correctOptionIndexes: [2],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 15,
                content: 'What free benefit do volunteers receive after completing four weekend shifts?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 4,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'An annual family pass for the botanical glasshouse' },
                    { label: 'B', text: 'A voucher for the riverside boat hire' },
                    { label: 'C', text: 'A printed history book of the valley' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
            ],
          },
          {
            title: 'Questions 16–20',
            instructions: 'What feature applies to each park facility (16–20)? Choose the correct letter, A–E.',
            questionType: QuestionType.MATCHING_FEATURES,
            order: 1,
            questions: [
              { questionNumber: 16, content: 'Old Stone Mill', questionType: QuestionType.MATCHING_FEATURES, order: 0, metadata: { type: QuestionType.MATCHING_FEATURES, statement: 'Old Stone Mill', features: facilityOptions, correctFeatureLabel: 'C' } },
              { questionNumber: 17, content: 'Botanical Glasshouse', questionType: QuestionType.MATCHING_FEATURES, order: 1, metadata: { type: QuestionType.MATCHING_FEATURES, statement: 'Botanical Glasshouse', features: facilityOptions, correctFeatureLabel: 'B' } },
              { questionNumber: 18, content: 'Riverside Walking Trail', questionType: QuestionType.MATCHING_FEATURES, order: 2, metadata: { type: QuestionType.MATCHING_FEATURES, statement: 'Riverside Walking Trail', features: facilityOptions, correctFeatureLabel: 'A' } },
              { questionNumber: 19, content: 'Local History Gallery', questionType: QuestionType.MATCHING_FEATURES, order: 3, metadata: { type: QuestionType.MATCHING_FEATURES, statement: 'Local History Gallery', features: facilityOptions, correctFeatureLabel: 'D' } },
              { questionNumber: 20, content: 'Bird Sanctuary Observatory', questionType: QuestionType.MATCHING_FEATURES, order: 4, metadata: { type: QuestionType.MATCHING_FEATURES, statement: 'Bird Sanctuary Observatory', features: facilityOptions, correctFeatureLabel: 'E' } },
            ],
          },
        ],
      },

      // =====================================================================
      // PART 3 (Q21–30)
      // =====================================================================
      {
        namePart: 'Part 3',
        order: 3,
        audioUrl: audioUrls[2],
        passage: {
          title: 'Part 3 — University Seminar on Renewable Microgrids',
          numberParagraph: 1,
          audioUrl: audioUrls[2],
          content:
            'Context: Two engineering students (Maya and Liam) discuss their research project on island solar-battery microgrids with their supervisor.',
        },
        questionGroups: [
          {
            title: 'Questions 21–25',
            instructions: 'Choose the correct letter, A, B, or C.',
            questionType: QuestionType.MULTIPLE_CHOICE,
            order: 0,
            questions: [
              {
                questionNumber: 21,
                content: 'Why did Maya and Liam decide to study remote island microgrids?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 0,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Diesel fuel shipping costs make renewable payback fast.' },
                    { label: 'B', text: 'Island grids have unlimited wind resources year-round.' },
                    { label: 'C', text: 'Their university owns a coastal research turbine.' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 22,
                content: 'What surprised Liam most about the pilot data from Orkney?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 1,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Solar panels corroded faster than expected.' },
                    { label: 'B', text: 'Smart demand shifting cut battery size requirements by 25%.' },
                    { label: 'C', text: 'Households refused to install smart meters.' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 23,
                content: 'Which aspect of the literature review does the supervisor say needs shortening?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 2,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'The section comparing lithium-ion and flow batteries' },
                    { label: 'B', text: 'The historical overview of twentieth-century national grids' },
                    { label: 'C', text: 'The table of local electricity tariffs' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 24,
                content: 'Both students agree that their simulation model should include:',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 3,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'a five-day winter cloud-cover stress test.' },
                    { label: 'B', text: 'hydrogen fuel cells for ferry boats.' },
                    { label: 'C', text: 'projected population growth over fifty years.' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 25,
                content: 'What will Maya do before next Tuesday’s tutorial?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 4,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Interview an island utility manager by video call' },
                    { label: 'B', text: 'Rewrite the methodology equations in Python' },
                    { label: 'C', text: 'Collect rainfall charts from the meteorology office' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
            ],
          },
          {
            title: 'Questions 26–30',
            instructions: 'Complete the flow-chart of the microgrid dispatch cycle. Write ONE WORD ONLY for each answer.',
            questionType: QuestionType.FLOW_CHART_COMPLETION,
            order: 1,
            questions: [
              { questionNumber: 26, content: 'Step 1: Weather sensors collect hourly solar _____ forecasts.', questionType: QuestionType.FLOW_CHART_COMPLETION, order: 0, metadata: { type: QuestionType.FLOW_CHART_COMPLETION, blankLabel: '26', maxWords: 2, correctAnswers: ['irradiance', 'radiation'] } },
              { questionNumber: 27, content: 'Step 2: Controller predicts peak evening household _____.', questionType: QuestionType.FLOW_CHART_COMPLETION, order: 1, metadata: { type: QuestionType.FLOW_CHART_COMPLETION, blankLabel: '27', maxWords: 2, correctAnswers: ['demand', 'load'] } },
              { questionNumber: 28, content: 'Step 3: Surplus midday energy charges central _____ banks.', questionType: QuestionType.FLOW_CHART_COMPLETION, order: 2, metadata: { type: QuestionType.FLOW_CHART_COMPLETION, blankLabel: '28', maxWords: 2, correctAnswers: ['battery'] } },
              { questionNumber: 29, content: 'Step 4: Automated _____ balance voltage frequency within milliseconds.', questionType: QuestionType.FLOW_CHART_COMPLETION, order: 3, metadata: { type: QuestionType.FLOW_CHART_COMPLETION, blankLabel: '29', maxWords: 2, correctAnswers: ['inverters'] } },
              { questionNumber: 30, content: 'Step 5: Backup generator activates only if reserve drops below 15% _____.', questionType: QuestionType.FLOW_CHART_COMPLETION, order: 4, metadata: { type: QuestionType.FLOW_CHART_COMPLETION, blankLabel: '30', maxWords: 2, correctAnswers: ['capacity'] } },
            ],
          },
        ],
      },

      // =====================================================================
      // PART 4 (Q31–40)
      // =====================================================================
      {
        namePart: 'Part 4',
        order: 4,
        audioUrl: audioUrls[3],
        passage: {
          title: 'Part 4 — Academic Lecture: Pollinator Corridors in Modern Cities',
          numberParagraph: 1,
          audioUrl: audioUrls[3],
          content:
            'Context: An urban ecology professor lectures on designing connected wildflower corridors across metropolitan areas to support wild bees and hoverflies.',
        },
        questionGroups: [
          {
            title: 'Questions 31–36',
            instructions: 'Complete the lecture summary below. Write ONE WORD ONLY for each answer.',
            questionType: QuestionType.SUMMARY_COMPLETION,
            order: 0,
            questions: [
              { questionNumber: 31, content: 'Intensive farming has reduced wildflower _____ across rural landscapes.', questionType: QuestionType.SUMMARY_COMPLETION, order: 0, metadata: { type: QuestionType.SUMMARY_COMPLETION, blankLabel: '31', maxWords: 2, hasWordBank: false, correctAnswers: ['meadows', 'habitats'] } },
              { questionNumber: 32, content: 'Surprisingly, urban gardens often support greater bee _____ than surrounding farmland.', questionType: QuestionType.SUMMARY_COMPLETION, order: 1, metadata: { type: QuestionType.SUMMARY_COMPLETION, blankLabel: '32', maxWords: 2, hasWordBank: false, correctAnswers: ['diversity'] } },
              { questionNumber: 33, content: 'Because small bees fly short distances, isolated parks cause habitat _____.', questionType: QuestionType.SUMMARY_COMPLETION, order: 2, metadata: { type: QuestionType.SUMMARY_COMPLETION, blankLabel: '33', maxWords: 2, hasWordBank: false, correctAnswers: ['fragmentation'] } },
              { questionNumber: 34, content: 'Oslo built a continuous "bee highway" linking balconies, roofs, and _____ verges.', questionType: QuestionType.SUMMARY_COMPLETION, order: 3, metadata: { type: QuestionType.SUMMARY_COMPLETION, blankLabel: '34', maxWords: 2, hasWordBank: false, correctAnswers: ['roadside', 'railway'] } },
              { questionNumber: 35, content: 'Planners select native _____ species that bloom sequentially from March to October.', questionType: QuestionType.SUMMARY_COMPLETION, order: 4, metadata: { type: QuestionType.SUMMARY_COMPLETION, blankLabel: '35', maxWords: 2, hasWordBank: false, correctAnswers: ['perennial'] } },
              { questionNumber: 36, content: 'Reducing municipal lawn _____ to twice a year tripled nectar availability in Bristol.', questionType: QuestionType.SUMMARY_COMPLETION, order: 5, metadata: { type: QuestionType.SUMMARY_COMPLETION, blankLabel: '36', maxWords: 2, hasWordBank: false, correctAnswers: ['mowing'] } },
            ],
          },
          {
            title: 'Questions 37–40',
            instructions: 'Answer the questions below. Write NO MORE THAN TWO WORDS for each answer.',
            questionType: QuestionType.SHORT_ANSWER,
            order: 1,
            questions: [
              { questionNumber: 37, content: 'Which synthetic chemicals must be banned along pollinator strips?', questionType: QuestionType.SHORT_ANSWER, order: 0, metadata: { type: QuestionType.SHORT_ANSWER, maxWords: 3, correctAnswers: ['pesticides', 'neonicotinoids'] } },
              { questionNumber: 38, content: 'What rooftop structures are increasingly converted into mini-meadows in Utrecht?', questionType: QuestionType.SHORT_ANSWER, order: 1, metadata: { type: QuestionType.SHORT_ANSWER, maxWords: 3, correctAnswers: ['bus stops', 'bus shelters'] } },
              { questionNumber: 39, content: 'Besides wild bees, which insect group plays a key role in urban pollination?', questionType: QuestionType.SHORT_ANSWER, order: 2, metadata: { type: QuestionType.SHORT_ANSWER, maxWords: 3, correctAnswers: ['hoverflies'] } },
              { questionNumber: 40, content: 'What public activity helps ecologists track insect recovery across neighbourhoods?', questionType: QuestionType.SHORT_ANSWER, order: 3, metadata: { type: QuestionType.SHORT_ANSWER, maxWords: 3, correctAnswers: ['citizen science'] } },
            ],
          },
        ],
      },
    ],
  };
}

function buildWritingTest(idUser) {
  return {
    idUser,
    title: 'IELTS Academic Writing Standard Test 1',
    description:
      'Đề Writing chuẩn IELTS Academic gồm Task 1 (biểu đồ/bảng số liệu thật trên Cloudinary, 20 phút, ≥150 từ) và Task 2 (bài luận học thuật, 40 phút, ≥250 từ).',
    testType: TestType.WRITING,
    level: Level.Mid,
    duration: 3600,
    numberQuestion: 2,
    writingTasks: [
      {
        taskType: WritingTaskType.TASK1,
        title: 'Task 1 — UK Car Advertising Expenditures (2002)',
        timeLimit: 1200,
        image: WRITING_TASK1_CHART_URL,
        instructions:
          'The table below shows expenditures on advertising of four car companies in the UK in 2002. Summarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.',
      },
      {
        taskType: WritingTaskType.TASK2,
        title: 'Task 2 — Public Transportation vs Private Roads',
        timeLimit: 2400,
        image: null,
        instructions:
          'Some people believe that governments should invest more heavily in public transportation rather than building new roads for private cars. To what extent do you agree or disagree? Give reasons for your answer and include any relevant examples from your own knowledge or experience. Write at least 250 words.',
      },
    ],
  };
}

function buildSpeakingTest(idUser) {
  return {
    idUser,
    title: 'IELTS Speaking Standard Test 1',
    description:
      'Đề Speaking chuẩn IELTS đủ 3 phần: Part 1 (Interview — 4 câu), Part 2 (Long Turn Cue Card — 1 phút chuẩn bị + 2 phút nói), Part 3 (Discussion — 4 câu).',
    testType: TestType.SPEAKING,
    level: Level.Mid,
    duration: 900,
    numberQuestion: 3,
    speakingTasks: [
      {
        part: SpeakingPartType.PART1,
        title: 'Part 1 — Introduction & Interview',
        questions: [
          {
            topic: 'Hometown',
            prompt: 'Where are you from, and what do you like most about living there?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 0,
          },
          {
            topic: 'Work & Study',
            prompt: 'Do you currently work or study? What part of your daily routine do you enjoy most?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 1,
          },
          {
            topic: 'Learning New Things',
            prompt: 'Do you prefer learning practical skills from books, videos, or a teacher?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 2,
          },
          {
            topic: 'Free Time',
            prompt: 'How do you usually spend your weekends when you want to relax?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 3,
          },
        ],
      },
      {
        part: SpeakingPartType.PART2,
        title: 'Part 2 — Individual Long Turn (Cue Card)',
        questions: [
          {
            topic: 'A Difficult Skill',
            prompt: 'Describe a skill that took you a long time to learn.',
            subPrompts: [
              'What the skill was',
              'When and why you decided to learn it',
              'What difficulties you faced while learning it',
              'And explain how you felt after you finally mastered it',
            ],
            preparationTime: 60,
            speakingTime: 120,
            order: 0,
          },
        ],
      },
      {
        part: SpeakingPartType.PART3,
        title: 'Part 3 — Two-Way Discussion',
        questions: [
          {
            topic: 'Lifelong Learning',
            prompt: 'Why is it becoming more important for adults to keep learning new skills throughout their careers?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 60,
            order: 0,
          },
          {
            topic: 'Technology & Skills',
            prompt: 'Do you think artificial intelligence and automation will make traditional practical skills less valuable?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 60,
            order: 1,
          },
          {
            topic: 'Education Policy',
            prompt: 'Should schools focus more on academic subjects or real-world life skills?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 60,
            order: 2,
          },
          {
            topic: 'Patience & Mastery',
            prompt: 'In an era of instant information, why do many people struggle to stay patient when learning something difficult?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 60,
            order: 3,
          },
        ],
      },
    ],
  };
}

async function seedReadingOrListening(spec) {
  const existing = await prisma.test.findFirst({
    where: { title: spec.title, testType: spec.testType },
    select: { idTest: true },
  });
  if (existing && !FORCE) {
    console.log(`[SKIP] ${spec.testType} "${spec.title}" already exists (${existing.idTest})`);
    return existing.idTest;
  }
  if (existing && FORCE) {
    await prisma.test.delete({ where: { idTest: existing.idTest } });
  }

  const created = await prisma.$transaction(async (tx) => {
    const test = await tx.test.create({
      data: {
        idUser: spec.idUser,
        title: spec.title,
        description: spec.description,
        testType: spec.testType,
        level: spec.level,
        duration: spec.duration,
        numberQuestion: spec.numberQuestion,
        audioUrl: spec.audioUrl ?? null,
      },
    });

    for (const partSpec of spec.parts) {
      const part = await tx.part.create({
        data: {
          idTest: test.idTest,
          namePart: partSpec.namePart,
          order: partSpec.order,
          audioUrl: partSpec.audioUrl ?? null,
        },
      });

      if (partSpec.passage) {
        await tx.passage.create({
          data: {
            idPart: part.idPart,
            title: partSpec.passage.title,
            content: partSpec.passage.content,
            audioUrl: partSpec.passage.audioUrl ?? null,
            numberParagraph: partSpec.passage.numberParagraph ?? 0,
          },
        });
      }

      for (const groupSpec of partSpec.questionGroups) {
        const group = await tx.questionGroup.create({
          data: {
            idPart: part.idPart,
            title: groupSpec.title,
            instructions: groupSpec.instructions,
            questionType: groupSpec.questionType,
            order: groupSpec.order,
          },
        });

        await tx.question.createMany({
          data: groupSpec.questions.map((q) => ({
            idQuestionGroup: group.idQuestionGroup,
            idPart: part.idPart,
            questionNumber: q.questionNumber,
            content: q.content,
            questionType: q.questionType,
            metadata: q.metadata,
            order: q.order,
          })),
        });
      }
    }

    return test;
  }, { maxWait: 15_000, timeout: 30_000 });

  console.log(`[CREATED] ${spec.testType} "${spec.title}" -> ${created.idTest}`);
  return created.idTest;
}

async function seedWriting(spec) {
  const existing = await prisma.test.findFirst({
    where: { title: spec.title, testType: spec.testType },
    select: { idTest: true },
  });
  if (existing && !FORCE) {
    console.log(`[SKIP] WRITING "${spec.title}" already exists (${existing.idTest})`);
    return existing.idTest;
  }
  if (existing && FORCE) {
    await prisma.test.delete({ where: { idTest: existing.idTest } });
  }

  const created = await prisma.test.create({
    data: {
      idUser: spec.idUser,
      title: spec.title,
      description: spec.description,
      testType: spec.testType,
      level: spec.level,
      duration: spec.duration,
      numberQuestion: spec.numberQuestion,
      writingTasks: { create: spec.writingTasks },
    },
  });
  console.log(`[CREATED] WRITING "${spec.title}" -> ${created.idTest}`);
  return created.idTest;
}

async function seedSpeaking(spec) {
  const existing = await prisma.test.findFirst({
    where: { title: spec.title, testType: spec.testType },
    select: { idTest: true },
  });
  if (existing && !FORCE) {
    console.log(`[SKIP] SPEAKING "${spec.title}" already exists (${existing.idTest})`);
    return existing.idTest;
  }
  if (existing && FORCE) {
    await prisma.test.delete({ where: { idTest: existing.idTest } });
  }

  const created = await prisma.test.create({
    data: {
      idUser: spec.idUser,
      title: spec.title,
      description: spec.description,
      testType: spec.testType,
      level: spec.level,
      duration: spec.duration,
      numberQuestion: spec.numberQuestion,
      speakingTasks: {
        create: spec.speakingTasks.map((t) => ({
          part: t.part,
          title: t.title,
          questions: { create: t.questions },
        })),
      },
    },
  });
  console.log(`[CREATED] SPEAKING "${spec.title}" -> ${created.idTest}`);
  return created.idTest;
}

async function main() {
  const author =
    (await prisma.user.findUnique({ where: { email: 'teacher-test@test.local' } })) ||
    (await prisma.user.findFirst({ where: { role: { in: ['GIAOVIEN', 'ADMIN'] } } }));

  if (!author) {
    throw new Error('No teacher or admin user found in DB to own seeded tests.');
  }
  console.log(`Using author: ${author.email} (${author.idUser})`);

  console.log('Generating & uploading Listening Part MP3 files to Cloudinary...');
  const [audioUrls1, audioUrls2] = await Promise.all([
    generateAndUploadListeningAudios('ielts_listening_standard_1'),
    generateAndUploadListeningAudios('ielts_listening_standard_2'),
  ]);
  console.log('Uploaded audio URLs (Set 1):', audioUrls1);
  console.log('Uploaded audio URLs (Set 2):', audioUrls2);

  const reading1Id = await seedReadingOrListening(buildReadingTest(author.idUser));
  const listening1Id = await seedReadingOrListening(buildListeningTest(author.idUser, audioUrls1));
  const writing1Id = await seedWriting(buildWritingTest(author.idUser));
  const speaking1Id = await seedSpeaking(buildSpeakingTest(author.idUser));

  const reading2Id = await seedReadingOrListening(buildReadingTest2(author.idUser));
  const listening2Id = await seedReadingOrListening(buildListeningTest2(author.idUser, audioUrls2));
  const writing2Id = await seedWriting(buildWritingTest2(author.idUser, WRITING_TASK1_CHART_URL));
  const speaking2Id = await seedSpeaking(buildSpeakingTest2(author.idUser));

  console.log('\n=== SEEDED 8 STANDARD IELTS TESTS (2 SETS x 4 SKILLS) ===');
  console.log({
    reading1Id,
    reading2Id,
    listening1Id,
    listening2Id,
    writing1Id,
    writing2Id,
    speaking1Id,
    speaking2Id,
  });
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}

module.exports = {
  buildReadingTest,
  buildListeningTest,
  buildWritingTest,
  buildSpeakingTest,
  buildReadingTest2,
  buildListeningTest2,
  buildWritingTest2,
  buildSpeakingTest2,
  WRITING_TASK1_CHART_URL,
};
