/**
 * Set 2 of complete, authentic IELTS Standard Tests (Reading 2, Listening 2, Writing 2, Speaking 2).
 * Combined with Set 1 in seed-standard-ielts-tests.js, these 8 standard tests cover:
 *  - 14/14 QuestionType enum values across Reading Standard Tests 1 & 2 (40 questions each)
 *  - 10/10 authentic IELTS Listening QuestionTypes across Listening Standard Tests 1 & 2 (40 questions each)
 *  - 2 full Writing tests (Task 1 + Task 2) & 2 full Speaking tests (Part 1, 2, 3)
 */
const { TestType, Level, QuestionType, WritingTaskType, SpeakingPartType } = require('@prisma/client');

function buildReadingTest2(idUser) {
  const diagramWordBank = [
    { id: 'A', text: 'Production well' },
    { id: 'B', text: 'Heat exchanger' },
    { id: 'C', text: 'Secondary turbine' },
    { id: 'D', text: 'Cooling condenser' },
    { id: 'E', text: 'Injection well' },
    { id: 'F', text: 'Steam vent chimney' },
  ];

  const sentenceEndings = [
    { label: 'A', text: 'made complex multiplication significantly faster than earlier additive tally systems.' },
    { label: 'B', text: 'was originally prohibited by European merchant guilds due to fears of forgery.' },
    { label: 'C', text: 'required a distinct symbol to mark an empty column before it could operate reliably.' },
    { label: 'D', text: 'survived primarily because clay tablets could not store alphabetical scripts.' },
    { label: 'E', text: 'spread along Mediterranean trade ports through practical accounting manuals.' },
    { label: 'F', text: 'replaced base-60 astronomy tables in Mesopotamia within a single decade.' },
    { label: 'G', text: 'allowed astronomers and bookkeepers to share a single compact notation across empires.' },
  ];

  return {
    idUser,
    title: 'IELTS Academic Reading Standard Test 2',
    description:
      'Đề Reading chuẩn IELTS Academic (3 Passages, 40 câu, 60 phút) phủ trọn 6 dạng nâng cao (Note/Table/Flow-chart Completion, Matching Information, Diagram Labeling, Matching Sentence Endings) cùng TFNG, YNNG và MCQ.',
    testType: TestType.READING,
    level: Level.High,
    duration: 3600,
    numberQuestion: 40,
    parts: [
      // =====================================================================
      // PASSAGE 1 (Q1–13): NOTE_COMPLETION, TABLE_COMPLETION, TRUE_FALSE_NOT_GIVEN
      // =====================================================================
      {
        namePart: 'Passage 1',
        order: 1,
        passage: {
          title: 'Vertical Farming and Controlled-Environment Agriculture',
          numberParagraph: 5,
          content: `<h3>Vertical Farming and Controlled-Environment Agriculture</h3>
<p><strong>A.</strong> As urban populations expand and arable land faces mounting pressure from soil erosion and erratic rainfall, agricultural engineers have turned to indoor vertical farming. Instead of spreading crops horizontally across open fields, vertical farms stack hydroponic or aeroponic trays inside insulated warehouses, former factories, or repurposed shipping containers. Because every environmental variable—light spectrum, humidity, carbon dioxide concentration, and nutrient solution—is regulated by software sensors, facilities can harvest leafy greens up to twelve times per year regardless of outside weather.</p>
<p><strong>B.</strong> Water conservation is one of the sector’s most measurable achievements. Conventional open-field lettuce loses much of its irrigation water through deep percolation and surface evaporation. By contrast, closed-loop hydroponic systems capture condensation from plant transpiration and recirculate mineral-rich water back to the roots, cutting freshwater consumption by roughly 92% compared with traditional farming. In aeroponic towers, where exposed roots are misted at timed intervals, water savings can reach 95% while oxygen uptake improves root vigour.</p>
<p><strong>C.</strong> Despite these ecological advantages, energy demand remains the primary economic bottleneck. Natural sunlight is free, whereas stacked racks rely on banks of light-emitting diodes (LEDs) running for 14 to 16 hours daily alongside climate-control units that remove excess heat. In regions powered predominantly by fossil fuels, the carbon footprint of indoor lighting can outweigh the emissions saved from shorter urban delivery routes. Operators in Iceland and parts of Quebec have mitigated this barrier by siting farms near hydroelectric or geothermal grids, where electricity prices stay stable year-round.</p>
<p><strong>D.</strong> Crop selection also dictates commercial viability. Fast-growing, high-margin crops with compact canopies—such as basil, arugula, microgreens, and strawberries—generate consistent revenue per square metre. Staple cereal crops like wheat, maize, and rice require far more luminous energy per calorie produced and occupy taller vertical volumes, making them unprofitable indoors at current electricity tariffs. Consequently, most agronomists view vertical farming not as a replacement for broad-acre agriculture, but as a resilient urban supplement for perishable produce.</p>
<p><strong>E.</strong> Recent advances in automation are steadily lowering labour costs, which previously accounted for nearly 35% of operating budgets. Robotic seeding arms, optical disease-detection cameras, and automated harvesting conveyors allow a team of six technicians to supervise a facility producing 180 tonnes of salad greens annually. Combined with rooftop solar arrays and waste-heat recovery from adjacent data centres, next-generation urban farms aim to narrow the price gap with field-grown vegetables within the next decade.</p>`,
        },
        questionGroups: [
          {
            title: 'Questions 1–5',
            instructions:
              'Complete the notes below. Choose NO MORE THAN TWO WORDS AND/OR A NUMBER from the passage for each answer.',
            questionType: QuestionType.NOTE_COMPLETION,
            order: 0,
            questions: [
              {
                questionNumber: 1,
                content: 'Vertical farms stack growing trays inside warehouses, old factories, or converted _________.',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 0,
                metadata: {
                  type: QuestionType.NOTE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['shipping containers'],
                },
              },
              {
                questionNumber: 2,
                content: 'Controlled indoor facilities can produce up to _________ harvests of leafy greens every year.',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 1,
                metadata: {
                  type: QuestionType.NOTE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['twelve', '12'],
                },
              },
              {
                questionNumber: 3,
                content: 'Closed-loop hydroponic systems recycle moisture collected from plant _________.',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 2,
                metadata: {
                  type: QuestionType.NOTE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['transpiration'],
                },
              },
              {
                questionNumber: 4,
                content: 'Previously, staff wages represented almost _________ of a vertical farm’s operating budget.',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 3,
                metadata: {
                  type: QuestionType.NOTE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['35%', '35 percent'],
                },
              },
              {
                questionNumber: 5,
                content: 'Future facilities plan to pair solar panels with _________ captured from neighbouring data centres.',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 4,
                metadata: {
                  type: QuestionType.NOTE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['waste-heat', 'waste heat'],
                },
              },
            ],
          },
          {
            title: 'Questions 6–9',
            instructions:
              'Complete the comparison table below. Choose NO MORE THAN TWO WORDS AND/OR A NUMBER from the passage for each answer.',
            questionType: QuestionType.TABLE_COMPLETION,
            order: 1,
            questions: [
              {
                questionNumber: 6,
                content: 'Hydroponic system — Freshwater reduction compared with field farming: approximately _________.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 0,
                metadata: {
                  type: QuestionType.TABLE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['92%', '92 percent'],
                },
              },
              {
                questionNumber: 7,
                content: 'Aeroponic towers — Exposed roots receive timed mist, boosting _________ uptake.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 1,
                metadata: {
                  type: QuestionType.TABLE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['oxygen'],
                },
              },
              {
                questionNumber: 8,
                content: 'Indoor lighting — LEDs typically operate between _________ hours each day.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 2,
                metadata: {
                  type: QuestionType.TABLE_COMPLETION,
                  maxWords: 3,
                  correctAnswers: ['14 to 16', '14-16'],
                },
              },
              {
                questionNumber: 9,
                content: 'Automated facility — Six technicians oversee an annual yield of _________ of salad greens.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 3,
                metadata: {
                  type: QuestionType.TABLE_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['180 tonnes'],
                },
              },
            ],
          },
          {
            title: 'Questions 10–13',
            instructions:
              'Do the following statements agree with the information given in Reading Passage 1? Choose TRUE, FALSE, or NOT GIVEN.',
            questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
            order: 2,
            questions: [
              {
                questionNumber: 10,
                content: 'Shorter urban transport distances always guarantee lower total emissions for vertical farms.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 0,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Shorter urban transport distances always guarantee lower total emissions for vertical farms.',
                  correctAnswer: 'FALSE',
                },
              },
              {
                questionNumber: 11,
                content: 'Wheat and rice are currently unprofitable in vertical farms because of their energy and space needs.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 1,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Wheat and rice are currently unprofitable in vertical farms because of their energy and space needs.',
                  correctAnswer: 'TRUE',
                },
              },
              {
                questionNumber: 12,
                content: 'Quebec provides government tax exemptions exclusively for indoor strawberry growers.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 2,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Quebec provides government tax exemptions exclusively for indoor strawberry growers.',
                  correctAnswer: 'NOT_GIVEN',
                },
              },
              {
                questionNumber: 13,
                content: 'Most agronomists expect vertical farming to complement rather than replace conventional farming.',
                questionType: QuestionType.TRUE_FALSE_NOT_GIVEN,
                order: 3,
                metadata: {
                  type: QuestionType.TRUE_FALSE_NOT_GIVEN,
                  statement: 'Most agronomists expect vertical farming to complement rather than replace conventional farming.',
                  correctAnswer: 'TRUE',
                },
              },
            ],
          },
        ],
      },

      // =====================================================================
      // PASSAGE 2 (Q14–26): MATCHING_INFORMATION, FLOW_CHART_COMPLETION, DIAGRAM_LABELING
      // =====================================================================
      {
        namePart: 'Passage 2',
        order: 2,
        passage: {
          title: 'Binary-Cycle Geothermal Power Generation',
          numberParagraph: 6,
          content: `<h3>Binary-Cycle Geothermal Power Generation</h3>
<p><strong>A.</strong> Unlike solar and wind installations whose output fluctuates with cloud cover and seasonal breezes, geothermal plants generate continuous baseload electricity day and night. Early twentieth-century geothermal stations could only be built where rare underground reservoirs exceeded 200 degrees Celsius and released dry natural steam directly through surface fractures. Modern binary-cycle technology has dramatically expanded the geographic map of viable geothermal energy by harvesting moderate-temperature brine between 100 and 175 degrees Celsius.</p>
<p><strong>B.</strong> The process begins deep below ground at the <strong>production well</strong>, where submersible pumps draw pressurized hot geothermal brine upward from porous volcanic rock. Keeping the brine under pressure prevents it from flashing prematurely into steam and avoids mineral scaling inside the steel casing. As the hot fluid reaches surface piping, it flows into a sealed metallic <strong>heat exchanger</strong> rather than entering the turbine directly.</p>
<p><strong>C.</strong> Inside the heat exchanger, thermal energy passes across thin titanium plates from the geothermal brine into a completely separate closed loop filled with an organic working fluid, typically isobutane or isopentane. Because this working fluid has a much lower boiling point than water, it vaporizes rapidly into high-pressure gas even at moderate temperatures. Meanwhile, the cooled geothermal brine never touches the outside air.</p>
<p><strong>D.</strong> The vaporized organic gas expands forcefully through the blades of a <strong>secondary turbine</strong> coupled to an electrical generator, producing grid-ready power. Immediately downstream, the low-pressure vapour enters a <strong>cooling condenser</strong> chilled by air fans or river water, where it reverts to liquid form and is pumped back to the heat exchanger to repeat the cycle indefinitely.</p>
<p><strong>E.</strong> Once the geothermal brine has transferred its heat, it is directed downward through a separate <strong>injection well</strong> back into the deep reservoir. Reinjection serves two critical purposes: it maintains underground reservoir pressure so the field can supply energy for decades, and it traps dissolved gases such as hydrogen sulfide underground, giving binary-cycle plants near-zero surface emissions.</p>
<p><strong>F.</strong> Although upfront drilling costs can exceed 40% of total project capital, operational expenses remain remarkably predictable once wells are commissioned. Several municipalities in northern Europe now cascade the residual 60-degree-Celsius warmth leaving the power station into district heating networks, warming schools, hospitals, and residential apartments before final reinjection.</p>`,
        },
        questionGroups: [
          {
            title: 'Questions 14–18',
            instructions:
              'Reading Passage 2 has six paragraphs, A–F. Which paragraph contains the following information? Choose the correct letter, A–F.',
            questionType: QuestionType.MATCHING_INFORMATION,
            order: 0,
            questions: [
              {
                questionNumber: 14,
                content: 'An explanation of why pressurized pumping stops mineral deposits from building up inside pipes.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 0,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'An explanation of why pressurized pumping stops mineral deposits from building up inside pipes.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E', 'F'],
                  correctParagraph: 'B',
                },
              },
              {
                questionNumber: 15,
                content: 'A comparison between early dry-steam geothermal sites and moderate-temperature reservoirs.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 1,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'A comparison between early dry-steam geothermal sites and moderate-temperature reservoirs.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E', 'F'],
                  correctParagraph: 'A',
                },
              },
              {
                questionNumber: 16,
                content: 'The dual environmental and pressure-maintenance benefits of returning cooled brine underground.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 2,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'The dual environmental and pressure-maintenance benefits of returning cooled brine underground.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E', 'F'],
                  correctParagraph: 'E',
                },
              },
              {
                questionNumber: 17,
                content: 'A secondary community use for leftover warmth after electricity generation.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 3,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'A secondary community use for leftover warmth after electricity generation.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E', 'F'],
                  correctParagraph: 'F',
                },
              },
              {
                questionNumber: 18,
                content: 'The chemical reason why organic fluids can turn into vapour without reaching 100 degrees Celsius.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 4,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'The chemical reason why organic fluids can turn into vapour without reaching 100 degrees Celsius.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E', 'F'],
                  correctParagraph: 'C',
                },
              },
            ],
          },
          {
            title: 'Questions 19–22',
            instructions:
              'Complete the flow-chart below. Choose NO MORE THAN TWO WORDS from the passage for each answer.',
            questionType: QuestionType.FLOW_CHART_COMPLETION,
            order: 1,
            questions: [
              {
                questionNumber: 19,
                content: 'Step 1: Submersible pumps extract pressurized hot brine from porous _________.',
                questionType: QuestionType.FLOW_CHART_COMPLETION,
                order: 0,
                metadata: {
                  type: QuestionType.FLOW_CHART_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['volcanic rock'],
                },
              },
              {
                questionNumber: 20,
                content: 'Step 2: Heat transfers through thin _________ into a closed loop containing isobutane or isopentane.',
                questionType: QuestionType.FLOW_CHART_COMPLETION,
                order: 1,
                metadata: {
                  type: QuestionType.FLOW_CHART_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['titanium plates'],
                },
              },
              {
                questionNumber: 21,
                content: 'Step 3: Vaporized organic gas drives a turbine linked to an _________.',
                questionType: QuestionType.FLOW_CHART_COMPLETION,
                order: 2,
                metadata: {
                  type: QuestionType.FLOW_CHART_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['electrical generator'],
                },
              },
              {
                questionNumber: 22,
                content: 'Step 4: Cooled brine returns underground, trapping gases such as _________ below the surface.',
                questionType: QuestionType.FLOW_CHART_COMPLETION,
                order: 3,
                metadata: {
                  type: QuestionType.FLOW_CHART_COMPLETION,
                  maxWords: 2,
                  correctAnswers: ['hydrogen sulfide'],
                },
              },
            ],
          },
          {
            title: 'Questions 23–26',
            instructions:
              'Label the binary-cycle geothermal plant diagram below using the Word Bank (A–F). Choose the correct letter for each component.',
            questionType: QuestionType.DIAGRAM_LABELING,
            order: 2,
            questions: [
              {
                questionNumber: 23,
                content: 'Component 1 (Deep intake shaft drawing pressurized geothermal brine upward):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 0,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: diagramWordBank,
                  correctAnswers: ['A', 'Production well'],
                },
              },
              {
                questionNumber: 24,
                content: 'Component 2 (Sealed titanium-plate unit transferring heat from brine to organic fluid):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 1,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: diagramWordBank,
                  correctAnswers: ['B', 'Heat exchanger'],
                },
              },
              {
                questionNumber: 25,
                content: 'Component 3 (Downstream unit converting low-pressure organic vapour back into liquid):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 2,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: diagramWordBank,
                  correctAnswers: ['D', 'Cooling condenser'],
                },
              },
              {
                questionNumber: 26,
                content: 'Component 4 (Return shaft pumping cooled brine back into the reservoir to sustain pressure):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 3,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: diagramWordBank,
                  correctAnswers: ['E', 'Injection well'],
                },
              },
            ],
          },
        ],
      },

      // =====================================================================
      // PASSAGE 3 (Q27–40): MATCHING_SENTENCE_ENDINGS, YES_NO_NOT_GIVEN, MULTIPLE_CHOICE
      // =====================================================================
      {
        namePart: 'Passage 3',
        order: 3,
        passage: {
          title: 'Positional Notation and the Invention of Zero',
          numberParagraph: 5,
          content: `<h3>Positional Notation and the Invention of Zero</h3>
<p><strong>A.</strong> Modern mathematics rests on a deceptively simple cognitive breakthrough: positional notation, in which a digit’s value depends on where it stands rather than merely on its shape. In Roman numerals, the symbol X always means ten, forcing scribes to invent new characters for larger magnitudes and rendering long multiplication cumbersome. Positional systems compressed arbitrarily large numbers into a handful of symbols, making complex multiplication significantly faster than earlier additive tally systems.</p>
<p><strong>B.</strong> Early Babylonian astronomers employed a base-60 place-value grid more than three millennia ago, yet for centuries they lacked a dedicated marker for an empty column. Readers had to deduce from context whether two wedges meant 61 or 3,601. Only when Indian mathematicians formalized zero—initially as a small dot called <em>shunya</em> and later as a full numerical operand with explicit arithmetic rules in Brahmagupta’s seventh-century treatise—did positional notation become unambiguous. A place-value system required a distinct symbol to mark an empty column before it could operate reliably across everyday commerce.</p>
<p><strong>C.</strong> The Hindu-Arabic decimal system travelled westward through Baghdad’s House of Wisdom, where the Persian scholar al-Khwarizmi composed influential manuals demonstrating step-by-step calculation methods. Far from being an ivory-tower curiosity, the notation allowed astronomers and bookkeepers to share a single compact notation across empires, uniting star catalogues, tax ledgers, and currency conversions under one computational grammar.</p>
<p><strong>D.</strong> When the Italian mathematician Leonardo of Pisa—better known as Fibonacci—published <em>Liber Abaci</em> in 1202, he targeted Mediterranean merchants rather than university philosophers. Through worked examples of profit sharing and foreign exchange, the system spread along Mediterranean trade ports through practical accounting manuals. Yet adoption was hardly instantaneous: in 1299, the guild of Florence temporarily banned Hindu-Arabic digits in official banking records, fearing that an unscrupulous clerk could easily alter a zero into a six or nine with a single pen stroke.</p>
<p><strong>E.</strong> Historians of science point out that resistance faded once double-entry bookkeeping and printed commercial tables revealed the overwhelming efficiency of written algorithms over bead-based abacuses. Ironically, the very feature that medieval regulators distrusted—compactness and ease of manipulation—became the cornerstone of modern finance, scientific computation, and ultimately binary digital computing, where just two positional symbols encode the entirety of contemporary software.</p>`,
        },
        questionGroups: [
          {
            title: 'Questions 27–31',
            instructions:
              'Complete each sentence with the correct ending, A–G, below.',
            questionType: QuestionType.MATCHING_SENTENCE_ENDINGS,
            order: 0,
            questions: [
              {
                questionNumber: 27,
                content: 'Compressing large quantities into positional digits',
                questionType: QuestionType.MATCHING_SENTENCE_ENDINGS,
                order: 0,
                metadata: {
                  type: QuestionType.MATCHING_SENTENCE_ENDINGS,
                  sentenceBeginning: 'Compressing large quantities into positional digits',
                  endings: sentenceEndings,
                  correctEndingLabel: 'A',
                },
              },
              {
                questionNumber: 28,
                content: 'An unambiguous place-value system',
                questionType: QuestionType.MATCHING_SENTENCE_ENDINGS,
                order: 1,
                metadata: {
                  type: QuestionType.MATCHING_SENTENCE_ENDINGS,
                  sentenceBeginning: 'An unambiguous place-value system',
                  endings: sentenceEndings,
                  correctEndingLabel: 'C',
                },
              },
              {
                questionNumber: 29,
                content: 'The decimal manuals produced in Baghdad',
                questionType: QuestionType.MATCHING_SENTENCE_ENDINGS,
                order: 2,
                metadata: {
                  type: QuestionType.MATCHING_SENTENCE_ENDINGS,
                  sentenceBeginning: 'The decimal manuals produced in Baghdad',
                  endings: sentenceEndings,
                  correctEndingLabel: 'G',
                },
              },
              {
                questionNumber: 30,
                content: 'Following Fibonacci’s 1202 book, Hindu-Arabic arithmetic',
                questionType: QuestionType.MATCHING_SENTENCE_ENDINGS,
                order: 3,
                metadata: {
                  type: QuestionType.MATCHING_SENTENCE_ENDINGS,
                  sentenceBeginning: 'Following Fibonacci’s 1202 book, Hindu-Arabic arithmetic',
                  endings: sentenceEndings,
                  correctEndingLabel: 'E',
                },
              },
              {
                questionNumber: 31,
                content: 'In late thirteenth-century Florence, the new numerical system',
                questionType: QuestionType.MATCHING_SENTENCE_ENDINGS,
                order: 4,
                metadata: {
                  type: QuestionType.MATCHING_SENTENCE_ENDINGS,
                  sentenceBeginning: 'In late thirteenth-century Florence, the new numerical system',
                  endings: sentenceEndings,
                  correctEndingLabel: 'B',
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
                content: 'Early Babylonian scribes always used an explicit zero symbol to prevent misreading numbers.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 0,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Early Babylonian scribes always used an explicit zero symbol to prevent misreading numbers.',
                  correctAnswer: 'NO',
                },
              },
              {
                questionNumber: 33,
                content: 'Fibonacci wrote Liber Abaci primarily for merchants rather than academic philosophers.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 1,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Fibonacci wrote Liber Abaci primarily for merchants rather than academic philosophers.',
                  correctAnswer: 'YES',
                },
              },
              {
                questionNumber: 34,
                content: 'Florentine bankers worried that written Hindu-Arabic digits were too easy to falsify.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 2,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Florentine bankers worried that written Hindu-Arabic digits were too easy to falsify.',
                  correctAnswer: 'YES',
                },
              },
              {
                questionNumber: 35,
                content: 'Al-Khwarizmi personally travelled to Italy to teach decimal accounting in person.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 3,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Al-Khwarizmi personally travelled to Italy to teach decimal accounting in person.',
                  correctAnswer: 'NOT_GIVEN',
                },
              },
              {
                questionNumber: 36,
                content: 'Modern binary computing relies on the same positional principle as decimal arithmetic.',
                questionType: QuestionType.YES_NO_NOT_GIVEN,
                order: 4,
                metadata: {
                  type: QuestionType.YES_NO_NOT_GIVEN,
                  statement: 'Modern binary computing relies on the same positional principle as decimal arithmetic.',
                  correctAnswer: 'YES',
                },
              },
            ],
          },
          {
            title: 'Questions 37–40',
            instructions: 'Choose the correct letter, A, B, C, or D.',
            questionType: QuestionType.MULTIPLE_CHOICE,
            order: 2,
            questions: [
              {
                questionNumber: 37,
                content: 'Why were Roman numerals poorly suited to large-scale multiplication?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 0,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Each symbol kept a fixed value regardless of position.' },
                    { label: 'B', text: 'They used too many curved letters on clay.' },
                    { label: 'C', text: 'They could not represent numbers above one hundred.' },
                    { label: 'D', text: 'They were banned in ancient Mediterranean trade.' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 38,
                content: 'What major contribution did Brahmagupta make in the seventh century?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 1,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'He invented the wooden bead abacus.' },
                    { label: 'B', text: 'He defined explicit arithmetic rules treating zero as a number.' },
                    { label: 'C', text: 'He translated Fibonacci’s manuals into Sanskrit.' },
                    { label: 'D', text: 'He introduced base-60 timekeeping to Florence.' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 39,
                content: 'What finally overcame European resistance to Hindu-Arabic numerals?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 2,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Royal decrees outlawing Roman stone inscriptions' },
                    { label: 'B', text: 'Double-entry bookkeeping and printed commercial tables' },
                    { label: 'C', text: 'A shortage of wooden beads for abacus frames' },
                    { label: 'D', text: 'Mandatory university exams in Latin astronomy' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 40,
                content: 'What irony does the author highlight in the final paragraph?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 3,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Abacuses are still faster than computers for finance.' },
                    { label: 'B', text: 'Binary code eliminated the need for zero.' },
                    { label: 'C', text: 'The compactness once distrusted by guilds became essential to modern computing.' },
                    { label: 'D', text: 'Medieval merchants understood software better than scholars.' },
                  ],
                  correctOptionIndexes: [2],
                  isMultiSelect: false,
                },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildListeningTest2(idUser, audioUrls) {
  const pavilionWordBank = [
    { id: 'A', text: 'Cloud Forest Dome' },
    { id: 'B', text: 'Seed Vault Gallery' },
    { id: 'C', text: 'Pollinator Courtyard' },
    { id: 'D', text: 'Hydroponic Terrace' },
    { id: 'E', text: 'Orchid Conservatory' },
    { id: 'F', text: 'Visitor Lecture Hall' },
  ];

  const researchAspects = [
    { label: 'A', text: 'Needs a larger sample size before publication' },
    { label: 'B', text: 'Already supported by strong field measurements' },
    { label: 'C', text: 'Should be removed from the final presentation' },
    { label: 'D', text: 'Requires assistance from the chemistry lab' },
  ];

  return {
    idUser,
    title: 'IELTS Listening Standard Test 2',
    description:
      'Đề Listening chuẩn IELTS (4 Parts, 40 câu, 30 phút) phủ nốt Sentence Completion, Diagram Labeling và Matching Information kết hợp Note/Table Completion, MCQ và Matching Features.',
    testType: TestType.LISTENING,
    level: Level.High,
    duration: 1800,
    numberQuestion: 40,
    audioUrl: audioUrls[0],
    parts: [
      // =====================================================================
      // PART 1 (Q1–10): NOTE_COMPLETION + SENTENCE_COMPLETION
      // =====================================================================
      {
        namePart: 'Part 1',
        order: 1,
        audioUrl: audioUrls[0],
        passage: {
          title: 'Part 1 — Community Science Workshop Registration',
          audioUrl: audioUrls[0],
          numberParagraph: 1,
          content:
            '<p><em>You will hear a phone call between a parent and a coordinator at the Riverside Discovery Centre about registering for a weekend robotics workshop.</em></p><p><strong>Transcript highlights:</strong> Participant surname: <strong>Patel</strong> · Workshop group: <strong>Junior Robotics</strong> · Room: <strong>Lab 204</strong> · Start date: <strong>14 October</strong> · Fee including starter kit: <strong>£45</strong> · Dietary note: <strong>nut-free</strong>. Students must bring a <strong>notebook</strong>, wear <strong>closed shoes</strong> in the workshop, collect a <strong>safety badge</strong> at reception, and attend the parent showcase in the <strong>atrium</strong>.</p>',
        },
        questionGroups: [
          {
            title: 'Questions 1–6',
            instructions:
              'Complete the registration notes below. Write ONE WORD AND/OR A NUMBER for each answer.',
            questionType: QuestionType.NOTE_COMPLETION,
            order: 0,
            questions: [
              {
                questionNumber: 1,
                content: 'Participant surname: _________',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 0,
                metadata: { type: QuestionType.NOTE_COMPLETION, maxWords: 1, correctAnswers: ['Patel'] },
              },
              {
                questionNumber: 2,
                content: 'Selected course: Junior _________',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 1,
                metadata: { type: QuestionType.NOTE_COMPLETION, maxWords: 1, correctAnswers: ['Robotics'] },
              },
              {
                questionNumber: 3,
                content: 'Session room number: Lab _________',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 2,
                metadata: { type: QuestionType.NOTE_COMPLETION, maxWords: 1, correctAnswers: ['204'] },
              },
              {
                questionNumber: 4,
                content: 'Course start date: 14 _________',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 3,
                metadata: { type: QuestionType.NOTE_COMPLETION, maxWords: 1, correctAnswers: ['October'] },
              },
              {
                questionNumber: 5,
                content: 'Total fee (including starter kit): £ _________',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 4,
                metadata: { type: QuestionType.NOTE_COMPLETION, maxWords: 1, correctAnswers: ['45'] },
              },
              {
                questionNumber: 6,
                content: 'Lunch requirement: _________ snacks only',
                questionType: QuestionType.NOTE_COMPLETION,
                order: 5,
                metadata: { type: QuestionType.NOTE_COMPLETION, maxWords: 2, correctAnswers: ['nut-free', 'nut free'] },
              },
            ],
          },
          {
            title: 'Questions 7–10',
            instructions:
              'Complete the sentences below. Write NO MORE THAN TWO WORDS for each answer.',
            questionType: QuestionType.SENTENCE_COMPLETION,
            order: 1,
            questions: [
              {
                questionNumber: 7,
                content: 'Every participant should bring a personal _________ for recording circuit sketches.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 0,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 2, correctAnswers: ['notebook'] },
              },
              {
                questionNumber: 8,
                content: 'For laboratory safety, students are required to wear _________ at all times.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 1,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 2, correctAnswers: ['closed shoes'] },
              },
              {
                questionNumber: 9,
                content: 'Upon arrival, visitors must pick up a _________ from the main reception desk.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 2,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 2, correctAnswers: ['safety badge'] },
              },
              {
                questionNumber: 10,
                content: 'The final afternoon demonstration for parents takes place in the _________.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 3,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 2, correctAnswers: ['atrium'] },
              },
            ],
          },
        ],
      },

      // =====================================================================
      // PART 2 (Q11–20): DIAGRAM_LABELING + MATCHING_INFORMATION
      // =====================================================================
      {
        namePart: 'Part 2',
        order: 2,
        audioUrl: audioUrls[1],
        passage: {
          title: 'Part 2 — Harbor Botanical Pavilion Map & Zones',
          audioUrl: audioUrls[1],
          numberParagraph: 1,
          content:
            '<p><em>You will hear a senior curator introducing the layout and special zones of the newly renovated Harbor Botanical Pavilion.</em></p><p><strong>Transcript highlights:</strong> North glass sphere: <strong>A (Cloud Forest Dome)</strong> · Underground cold room: <strong>B (Seed Vault Gallery)</strong> · Open sunny garden beside east gate: <strong>C (Pollinator Courtyard)</strong> · Rooftop vertical racks: <strong>D (Hydroponic Terrace)</strong> · Humid west wing: <strong>E (Orchid Conservatory)</strong>. Zone features: Zone A hosts misted highland ferns; Zone B stores drought-resistant seeds at -18°C; Zone C runs weekend beekeeping talks; Zone D supplies herbs to the café; Zone E requires timed entry tickets.</p>',
        },
        questionGroups: [
          {
            title: 'Questions 11–15',
            instructions:
              'Label the pavilion map below using the Word Bank (A–F). Choose the correct letter for each map point.',
            questionType: QuestionType.DIAGRAM_LABELING,
            order: 0,
            questions: [
              {
                questionNumber: 11,
                content: 'Map Point 1 (Tall glass sphere at the northern entrance with indoor waterfall):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 0,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: pavilionWordBank,
                  correctAnswers: ['A', 'Cloud Forest Dome'],
                },
              },
              {
                questionNumber: 12,
                content: 'Map Point 2 (Subterranean temperature-controlled archive below the central plaza):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 1,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: pavilionWordBank,
                  correctAnswers: ['B', 'Seed Vault Gallery'],
                },
              },
              {
                questionNumber: 13,
                content: 'Map Point 3 (Open-air wildflower garden next to the east pedestrian gate):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 2,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: pavilionWordBank,
                  correctAnswers: ['C', 'Pollinator Courtyard'],
                },
              },
              {
                questionNumber: 14,
                content: 'Map Point 4 (Upper-deck soilless cultivation beds overlooking the harbour):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 3,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: pavilionWordBank,
                  correctAnswers: ['D', 'Hydroponic Terrace'],
                },
              },
              {
                questionNumber: 15,
                content: 'Map Point 5 (Warm, humid west glasshouse displaying rare tropical blooms):',
                questionType: QuestionType.DIAGRAM_LABELING,
                order: 4,
                metadata: {
                  type: QuestionType.DIAGRAM_LABELING,
                  wordBank: pavilionWordBank,
                  correctAnswers: ['E', 'Orchid Conservatory'],
                },
              },
            ],
          },
          {
            title: 'Questions 16–20',
            instructions:
              'Which pavilion zone (A–E) matches each visitor feature below? Choose the correct letter, A–E.',
            questionType: QuestionType.MATCHING_INFORMATION,
            order: 1,
            questions: [
              {
                questionNumber: 16,
                content: 'Requires visitors to book a timed entry slot to control humidity levels.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 0,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'Requires visitors to book a timed entry slot to control humidity levels.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E'],
                  correctParagraph: 'E',
                },
              },
              {
                questionNumber: 17,
                content: 'Supplies fresh culinary herbs directly to the pavilion café.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 1,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'Supplies fresh culinary herbs directly to the pavilion café.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E'],
                  correctParagraph: 'D',
                },
              },
              {
                questionNumber: 18,
                content: 'Preserves drought-resistant heritage seeds at minus 18 degrees Celsius.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 2,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'Preserves drought-resistant heritage seeds at minus 18 degrees Celsius.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E'],
                  correctParagraph: 'B',
                },
              },
              {
                questionNumber: 19,
                content: 'Hosts live weekend demonstrations on urban beekeeping.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 3,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'Hosts live weekend demonstrations on urban beekeeping.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E'],
                  correctParagraph: 'C',
                },
              },
              {
                questionNumber: 20,
                content: 'Recreates misty mountain conditions for rare highland ferns.',
                questionType: QuestionType.MATCHING_INFORMATION,
                order: 4,
                metadata: {
                  type: QuestionType.MATCHING_INFORMATION,
                  statement: 'Recreates misty mountain conditions for rare highland ferns.',
                  paragraphLabels: ['A', 'B', 'C', 'D', 'E'],
                  correctParagraph: 'A',
                },
              },
            ],
          },
        ],
      },

      // =====================================================================
      // PART 3 (Q21–30): MULTIPLE_CHOICE + MATCHING_FEATURES
      // =====================================================================
      {
        namePart: 'Part 3',
        order: 3,
        audioUrl: audioUrls[2],
        passage: {
          title: 'Part 3 — Seminar Discussion on Coastal Microplastics Research',
          audioUrl: audioUrls[2],
          numberParagraph: 1,
          content:
            '<p><em>You will hear two marine-science students, Maya and Liam, reviewing their coastal microplastics fieldwork with their tutor.</em></p><p><strong>Transcript highlights:</strong> Survey focused on tidal estuaries after winter storms; synthetic clothing fibres were the most frequent particle type; glass jars replaced plastic bags to avoid contamination; tutor recommends narrowing the slides to 12 minutes and adding spectroscopy verification from the chemistry lab.</p>',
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
                content: 'Why did Maya and Liam schedule their sampling right after winter storms?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 0,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Beaches had fewer tourists.' },
                    { label: 'B', text: 'Runoff washes concentrated debris into estuaries.' },
                    { label: 'C', text: 'University boats were cheaper to rent.' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 22,
                content: 'Which type of microplastic appeared most frequently in their sediment cores?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 1,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Synthetic textile fibres' },
                    { label: 'B', text: 'Fishing net pellets' },
                    { label: 'C', text: 'Crushed beverage caps' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 23,
                content: 'Why did the team switch from polyethylene bags to sealed glass jars?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 2,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Glass jars floated better in shallow water.' },
                    { label: 'B', text: 'Plastic bags were out of stock locally.' },
                    { label: 'C', text: 'To prevent sample contamination from packaging.' },
                  ],
                  correctOptionIndexes: [2],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 24,
                content: 'What mistake did Liam admit making during the first week of lab sorting?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 3,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Leaving petri dishes uncovered near air vents' },
                    { label: 'B', text: 'Forgetting to weigh wet sand samples' },
                    { label: 'C', text: 'Using the wrong microscope lens' },
                  ],
                  correctOptionIndexes: [0],
                  isMultiSelect: false,
                },
              },
              {
                questionNumber: 25,
                content: 'What change does the tutor suggest for their seminar presentation?',
                questionType: QuestionType.MULTIPLE_CHOICE,
                order: 4,
                metadata: {
                  type: QuestionType.MULTIPLE_CHOICE,
                  options: [
                    { label: 'A', text: 'Include raw spreadsheets for every site' },
                    { label: 'B', text: 'Keep the talk concise within 12 minutes' },
                    { label: 'C', text: 'Present the findings without visual charts' },
                  ],
                  correctOptionIndexes: [1],
                  isMultiSelect: false,
                },
              },
            ],
          },
          {
            title: 'Questions 26–30',
            instructions:
              'What do the students and tutor decide about each section of the study? Choose the correct letter, A–D.',
            questionType: QuestionType.MATCHING_FEATURES,
            order: 1,
            questions: [
              {
                questionNumber: 26,
                content: 'Infrared polymer identification test',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 0,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  item: 'Infrared polymer identification test',
                  features: researchAspects,
                  correctFeatureLabel: 'D',
                },
              },
              {
                questionNumber: 27,
                content: 'Comparison of upstream vs downstream estuary sites',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 1,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  item: 'Comparison of upstream vs downstream estuary sites',
                  features: researchAspects,
                  correctFeatureLabel: 'B',
                },
              },
              {
                questionNumber: 28,
                content: 'Seasonal shellfish ingestion survey',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 2,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  item: 'Seasonal shellfish ingestion survey',
                  features: researchAspects,
                  correctFeatureLabel: 'A',
                },
              },
              {
                questionNumber: 29,
                content: 'Historical timeline of global plastic production',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 3,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  item: 'Historical timeline of global plastic production',
                  features: researchAspects,
                  correctFeatureLabel: 'C',
                },
              },
              {
                questionNumber: 30,
                content: 'Tidal current speed correlation charts',
                questionType: QuestionType.MATCHING_FEATURES,
                order: 4,
                metadata: {
                  type: QuestionType.MATCHING_FEATURES,
                  item: 'Tidal current speed correlation charts',
                  features: researchAspects,
                  correctFeatureLabel: 'B',
                },
              },
            ],
          },
        ],
      },

      // =====================================================================
      // PART 4 (Q31–40): TABLE_COMPLETION + SENTENCE_COMPLETION
      // =====================================================================
      {
        namePart: 'Part 4',
        order: 4,
        audioUrl: audioUrls[3],
        passage: {
          title: 'Part 4 — Acoustic Architecture in Ancient Theatres',
          audioUrl: audioUrls[3],
          numberParagraph: 1,
          content:
            '<p><em>You will hear an architecture lecture examining why unamplified voices carry clearly across ancient Greek amphitheatres such as Epidaurus.</em></p><p><strong>Transcript highlights:</strong> Epidaurus seats <strong>14,000</strong> spectators; carved <strong>limestone</strong> benches act as an acoustic filter suppressing low-frequency <strong>background noise</strong> below 500 Hz; steep <strong>30-degree</strong> slope preserves direct sightlines and sound paths; actors wore lightweight <strong>masks</strong> and stood on a central circular <strong>orchestra</strong> floor. Modern tests show wind direction affects <strong>clarity</strong>, stone ridges dampen crowd <strong>murmur</strong>, and modern halls borrow stepped <strong>diffusers</strong> inspired by ancient seating geometry, proving acoustics relied on <strong>geometry</strong> rather than hidden bronze vessels.</p>',
        },
        questionGroups: [
          {
            title: 'Questions 31–35',
            instructions:
              'Complete the lecture table below. Write ONE WORD AND/OR A NUMBER for each answer.',
            questionType: QuestionType.TABLE_COMPLETION,
            order: 0,
            questions: [
              {
                questionNumber: 31,
                content: 'Epidaurus Theatre — Seating capacity: approximately _________ spectators.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 0,
                metadata: { type: QuestionType.TABLE_COMPLETION, maxWords: 1, correctAnswers: ['14,000', '14000'] },
              },
              {
                questionNumber: 32,
                content: 'Seating material — Corrugated rows carved from local _________.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 1,
                metadata: { type: QuestionType.TABLE_COMPLETION, maxWords: 1, correctAnswers: ['limestone'] },
              },
              {
                questionNumber: 33,
                content: 'Acoustic filter — Suppresses low-frequency _________ under 500 Hz.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 2,
                metadata: { type: QuestionType.TABLE_COMPLETION, maxWords: 2, correctAnswers: ['background noise'] },
              },
              {
                questionNumber: 34,
                content: 'Tier angle — Steep _________ slope maintains unobstructed sound travel.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 3,
                metadata: { type: QuestionType.TABLE_COMPLETION, maxWords: 2, correctAnswers: ['30-degree', '30 degree'] },
              },
              {
                questionNumber: 35,
                content: 'Performance floor — Actors projected from the circular _________ area.',
                questionType: QuestionType.TABLE_COMPLETION,
                order: 4,
                metadata: { type: QuestionType.TABLE_COMPLETION, maxWords: 1, correctAnswers: ['orchestra'] },
              },
            ],
          },
          {
            title: 'Questions 36–40',
            instructions:
              'Complete the sentences below. Write ONE WORD ONLY for each answer.',
            questionType: QuestionType.SENTENCE_COMPLETION,
            order: 1,
            questions: [
              {
                questionNumber: 36,
                content: 'Performers wore lightweight _________ that helped direct high-frequency speech forward.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 0,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 1, correctAnswers: ['masks'] },
              },
              {
                questionNumber: 37,
                content: 'Recent field measurements demonstrate that shifting wind direction can reduce vocal _________.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 1,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 1, correctAnswers: ['clarity'] },
              },
              {
                questionNumber: 38,
                content: 'Regularly spaced stone ridges help absorb low-pitched audience _________.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 2,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 1, correctAnswers: ['murmur'] },
              },
              {
                questionNumber: 39,
                content: 'Contemporary concert halls sometimes install stepped _________ modelled on ancient seating.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 3,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 1, correctAnswers: ['diffusers'] },
              },
              {
                questionNumber: 40,
                content: 'Overall, the theatre’s acoustic excellence depended primarily on careful _________.',
                questionType: QuestionType.SENTENCE_COMPLETION,
                order: 4,
                metadata: { type: QuestionType.SENTENCE_COMPLETION, maxWords: 1, correctAnswers: ['geometry'] },
              },
            ],
          },
        ],
      },
    ],
  };
}

function buildWritingTest2(idUser, chartImageUrl) {
  return {
    idUser,
    title: 'IELTS Academic Writing Standard Test 2',
    description:
      'Đề Writing chuẩn IELTS Academic (Task 1 biểu đồ số liệu + Task 2 bài luận tranh luận về AI và giáo dục đại học, 60 phút).',
    testType: TestType.WRITING,
    level: Level.High,
    duration: 3600,
    numberQuestion: 2,
    writingTasks: [
      {
        taskType: WritingTaskType.TASK1,
        title: 'Task 1 — Urban Commuting & Renewable Energy Trends',
        timeLimit: 1200,
        image: chartImageUrl,
        instructions:
          'The chart below illustrates the distribution of key indicators across major categories over the surveyed period. Summarise the information by selecting and reporting the main features, and make comparisons where relevant. Write at least 150 words.',
      },
      {
        taskType: WritingTaskType.TASK2,
        title: 'Task 2 — Artificial Intelligence in Higher Education',
        timeLimit: 2400,
        image: null,
        instructions:
          'Some educators argue that universities should restrict the use of generative artificial intelligence tools in student coursework to preserve independent critical thinking. Others believe that integrating AI literacy into every degree programme is essential for future careers. Discuss both these views and give your own opinion. Write at least 250 words.',
      },
    ],
  };
}

function buildSpeakingTest2(idUser) {
  return {
    idUser,
    title: 'IELTS Speaking Standard Test 2',
    description:
      'Đề Speaking chuẩn IELTS (Part 1: Thói quen & Giao thông, Part 2: Cue Card Không gian công cộng, Part 3: Đô thị hóa & Công nghệ, 15 phút).',
    testType: TestType.SPEAKING,
    level: Level.High,
    duration: 900,
    numberQuestion: 3,
    speakingTasks: [
      {
        part: SpeakingPartType.PART1,
        title: 'Part 1 — Daily Routines & Public Transport',
        questions: [
          {
            topic: 'Daily Routines',
            prompt: 'Which part of the day do you feel most productive, and why?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 0,
          },
          {
            topic: 'Daily Routines',
            prompt: 'Has your weekday routine changed much over the past few years?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 1,
          },
          {
            topic: 'Public Transport',
            prompt: 'How do you usually travel around your city or hometown?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 2,
          },
          {
            topic: 'Public Transport',
            prompt: 'What improvement would make public transport more convenient where you live?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 45,
            order: 3,
          },
        ],
      },
      {
        part: SpeakingPartType.PART2,
        title: 'Part 2 — Cue Card: A Useful Public Space',
        questions: [
          {
            topic: 'Public Spaces',
            prompt:
              'Describe a public park, library, or community space in your city that you think is particularly valuable.',
            subPrompts: [
              'Where this place is located',
              'What facilities or activities it offers',
              'Who usually visits this place',
              'And explain why you believe it benefits the local community',
            ],
            preparationTime: 60,
            speakingTime: 120,
            order: 0,
          },
        ],
      },
      {
        part: SpeakingPartType.PART3,
        title: 'Part 3 — Urban Living & Community Design',
        questions: [
          {
            topic: 'Urban Planning',
            prompt: 'Why is it important for densely populated cities to protect free public spaces?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 60,
            order: 0,
          },
          {
            topic: 'Urban Planning',
            prompt: 'Should local governments prioritize building green parks or expanding roads and parking?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 60,
            order: 1,
          },
          {
            topic: 'Technology & Community',
            prompt: 'Do digital communities reduce the need for physical neighbourhood gathering places?',
            subPrompts: null,
            preparationTime: 0,
            speakingTime: 60,
            order: 2,
          },
          {
            topic: 'Future Cities',
            prompt: 'How might climate change influence the way cities are designed over the next twenty years?',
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

module.exports = {
  buildReadingTest2,
  buildListeningTest2,
  buildWritingTest2,
  buildSpeakingTest2,
};
