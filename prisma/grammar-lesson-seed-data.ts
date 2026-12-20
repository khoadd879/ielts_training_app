import { Level } from '@prisma/client';

export interface GrammarExampleSeed {
  sentence: string;
  note: string;
}

export interface GrammarMistakeSeed {
  wrong: string;
  right: string;
  explanation: string;
}

export interface GrammarLessonSeed {
  idGrammar: string;
  title: string;
  level: Level;
  order: number;
  explanation: string;
  examples: GrammarExampleSeed[];
  commonMistakes: GrammarMistakeSeed[];
}

export const GRAMMAR_CATEGORIES_SEED = [
  {
    idGrammarCategory: 'basic-grammar',
    name: 'Basic Grammar',
    description: 'Ngữ pháp cơ bản cho người mới bắt đầu',
  },
  {
    idGrammarCategory: 'intermediate-grammar',
    name: 'Intermediate',
    description: 'Ngữ pháp trung cấp với cấu trúc phức tạp hơn',
  },
  {
    idGrammarCategory: 'advanced-grammar',
    name: 'Advanced',
    description: 'Ngữ pháp nâng cao cho band 7.0+',
  },
];

export const GRAMMAR_CATEGORY_ASSIGNMENTS: Record<string, string[]> = {
  'basic-grammar': [
    'conditionals',
    'tenses',
    'articles',
    'subject_verb',
    'prepositions',
    'modals',
    'quantifiers',
    'comparisons',
  ],
  'intermediate-grammar': [
    'passive-voice',
    'relative_clauses',
    'connectors',
    'word_forms',
    'indirect_speech',
    'reported_speech',
  ],
  'advanced-grammar': [
    'cleft_sentences',
    'inversion',
    'ellipsis',
    'subjunctive',
    'causal_passive',
  ],
};

export const GRAMMAR_LESSON_SEED_DATA: GrammarLessonSeed[] = [
  // ============================================
  // BASIC GRAMMAR
  // ============================================
  {
    idGrammar: 'conditionals',
    title: 'Conditionals',
    level: Level.Low,
    order: 1,
    explanation:
      'Câu điều kiện (Conditionals) diễn tả mối quan hệ điều kiện – kết quả, gồm 4 loại chính:\n\n' +
      '• Type 0 (Zero Conditional): Sự thật hiển nhiên, quy luật — If + Present Simple, Present Simple.\n' +
      '• Type 1 (First Conditional): Tình huống có thật / có thể xảy ra ở hiện tại hoặc tương lai — If + Present Simple, will/can/may + V.\n' +
      '• Type 2 (Second Conditional): Tình huống giả định trái thực tế ở hiện tại — If + Past Simple (were), would/could + V.\n' +
      '• Type 3 (Third Conditional): Giả định trái thực tế trong quá khứ — If + Past Perfect (had + V3), would have + V3.\n\n' +
      'Mẹo IELTS: Dùng Type 2 và Type 3 trong Writing Task 2 để phân tích hệ quả giả định của chính sách sẽ nâng điểm Grammatical Range.',
    examples: [
      {
        sentence: 'If governments invest more in public transport, traffic congestion will decrease significantly.',
        note: 'Type 1 — dự đoán hệ quả có khả năng xảy ra (rất hay dùng trong Writing Task 2).',
      },
      {
        sentence: 'If I were responsible for city planning, I would create more green spaces.',
        note: 'Type 2 — giả định trái hiện tại, dùng "were" cho mọi ngôi trong văn phong học thuật.',
      },
      {
        sentence: 'If the factory had installed filters earlier, the river would not have been polluted.',
        note: 'Type 3 — giả định một sự việc đã không xảy ra trong quá khứ.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'If I was you, I would help.',
        right: 'If I were you, I would help.',
        explanation: 'Trong câu điều kiện loại 2 trang trọng, dùng "were" thay cho "was" cho chủ ngữ I/he/she/it.',
      },
      {
        wrong: 'If she studied harder, she will pass.',
        right: 'If she studied harder, she would pass.',
        explanation: 'Mệnh đề chính của loại 2 phải dùng "would + V", không dùng "will".',
      },
      {
        wrong: 'If it will rain tomorrow, we will stay home.',
        right: 'If it rains tomorrow, we will stay home.',
        explanation: 'Không dùng "will" trong mệnh đề "If" ở câu điều kiện loại 1; dùng thì hiện tại đơn.',
      },
    ],
  },
  {
    idGrammar: 'tenses',
    title: 'Verb Tenses',
    level: Level.Low,
    order: 2,
    explanation:
      'Các thì cốt lõi trong tiếng Anh và IELTS:\n\n' +
      '• Present Simple: Sự thật chung, thói quen, số liệu không có mốc thời gian quá khứ.\n' +
      '• Past Simple: Hành động xảy ra và chấm dứt hoàn toàn tại một mốc thời gian trong quá khứ (Task 1 biểu đồ quá khứ).\n' +
      '• Present Perfect (have/has + V3): Hành động bắt đầu trong quá khứ và kéo dài đến hiện tại hoặc để lại kết quả hiện tại (since/for).\n' +
      '• Past Perfect (had + V3): Hành động hoàn thành trước một hành động/mốc khác trong quá khứ (by the time / before).\n\n' +
      'Mẹo IELTS: Luôn kiểm tra mốc thời gian trên trục hoành biểu đồ Task 1 trước khi chọn thì.',
    examples: [
      {
        sentence: 'Between 2000 and 2015, renewable energy consumption rose steadily.',
        note: 'Past Simple — giai đoạn đã kết thúc hoàn toàn trong quá khứ.',
      },
      {
        sentence: 'Technology has transformed the way people communicate over the past two decades.',
        note: 'Present Perfect — thay đổi bắt đầu trong quá khứ và vẫn tiếp diễn đến nay.',
      },
      {
        sentence: 'By the time the policy took effect in 2020, emissions had already peaked.',
        note: 'Past Perfect — diễn tả hành động đạt đỉnh trước mốc 2020.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'I have went to school.',
        right: 'I have gone to school.',
        explanation: 'Hiện tại hoàn thành dùng quá khứ phân từ (V3: "gone"), không dùng V2 ("went").',
      },
      {
        wrong: 'She yesterday went to the market.',
        right: 'She went to the market yesterday.',
        explanation: 'Trạng ngữ chỉ thời gian như "yesterday" đặt ở cuối câu (hoặc đầu câu có dấu phẩy), không chen giữa chủ ngữ và động từ.',
      },
      {
        wrong: 'I live in Hanoi since 2018.',
        right: 'I have lived in Hanoi since 2018.',
        explanation: 'Khi có "since + mốc thời gian", phải dùng Present Perfect thay vì Present Simple.',
      },
    ],
  },
  {
    idGrammar: 'articles',
    title: 'Articles',
    level: Level.Low,
    order: 3,
    explanation:
      'Mạo từ (a / an / the / Ø) quyết định tính xác định của danh từ:\n\n' +
      '• a / an: Dùng với danh từ đếm được số ít, nhắc lần đầu hoặc chưa xác định. Chọn "an" theo âm nguyên âm (an hour, an honest person), chọn "a" theo âm phụ âm (a university, a European country).\n' +
      '• the: Dùng khi cả người nói và người nghe đều biết rõ đối tượng, đối tượng duy nhất (the sun, the internet), hoặc so sánh nhất (the highest).\n' +
      '• Zero article (Ø): Dùng cho danh từ không đếm được và danh từ số nhiều mang nghĩa khái quát (Education is important; Cars cause pollution).',
    examples: [
      {
        sentence: 'She is pursuing a university degree in environmental science.',
        note: '"university" bắt đầu bằng âm /j/ (phụ âm) nên dùng "a", không dùng "an".',
      },
      {
        sentence: 'The percentage of elderly residents rose sharply in Japan.',
        note: 'Dùng "the" vì đối tượng đã được xác định rõ bởi cụm "of elderly residents".',
      },
      {
        sentence: 'Education plays a vital role in reducing poverty.',
        note: 'Danh từ trừu tượng nói chung ("Education", "poverty") không dùng "the".',
      },
    ],
    commonMistakes: [
      {
        wrong: 'I am a honest person.',
        right: 'I am an honest person.',
        explanation: '"honest" có âm "h" câm, bắt đầu bằng âm nguyên âm /ɒ/ nên phải dùng "an".',
      },
      {
        wrong: 'The life is beautiful.',
        right: 'Life is beautiful.',
        explanation: 'Không dùng "the" trước danh từ trừu tượng mang nghĩa khái quát chung.',
      },
      {
        wrong: 'He bought an useful dictionary.',
        right: 'He bought a useful dictionary.',
        explanation: '"useful" phát âm bắt đầu bằng /juː/ (âm phụ âm) nên dùng "a".',
      },
    ],
  },
  {
    idGrammar: 'subject_verb',
    title: 'Subject-Verb Agreement',
    level: Level.Low,
    order: 4,
    explanation:
      'Chủ ngữ và động từ chính phải hòa hợp về số (số ít / số nhiều):\n\n' +
      '• Chủ ngữ số ít / danh từ không đếm được / V-ing → động từ số ít.\n' +
      '• Chủ ngữ số nhiều (A and B) → động từ số nhiều.\n' +
      '• Các bẫy thường gặp trong IELTS:\n' +
      '  - Cụm giới từ đi kèm (The number of + N số nhiều → V số ít; A number of + N số nhiều → V số nhiều).\n' +
      '  - Đại từ bất định (everyone, somebody, each, neither of + N) → V số ít.\n' +
      '  - Either A or B / Neither A nor B → động từ chia theo chủ ngữ gần nhất (B).',
    examples: [
      {
        sentence: 'The number of university graduates has doubled since 2010.',
        note: '"The number of..." làm chủ ngữ luôn đi với động từ số ít ("has").',
      },
      {
        sentence: 'A large number of residents rely on public buses every day.',
        note: '"A number of..." mang nghĩa "nhiều" nên đi với động từ số nhiều ("rely").',
      },
      {
        sentence: 'Spending too much time on social media affects teenagers\' sleep quality.',
        note: 'Cụm danh động từ (V-ing) làm chủ ngữ luôn chia động từ số ít ("affects").',
      },
    ],
    commonMistakes: [
      {
        wrong: 'Everyone in the office have finished the report.',
        right: 'Everyone in the office has finished the report.',
        explanation: '"Everyone" luôn là chủ ngữ số ít nên phải dùng "has".',
      },
      {
        wrong: 'The list of required documents are on the website.',
        right: 'The list of required documents is on the website.',
        explanation: 'Chủ ngữ chính là "The list" (số ít), không phải "documents".',
      },
      {
        wrong: 'Neither the manager nor the employees was informed.',
        right: 'Neither the manager nor the employees were informed.',
        explanation: 'Với "Neither A nor B", động từ chia theo chủ ngữ gần nhất ("employees" — số nhiều).',
      },
    ],
  },
  {
    idGrammar: 'prepositions',
    title: 'Prepositions',
    level: Level.Low,
    order: 5,
    explanation:
      'Giới từ (Prepositions) chỉ thời gian, nơi chốn và kết hợp từ cố định (collocations):\n\n' +
      '• Thời gian: at (giờ chính xác: at 7 pm), on (ngày/thứ: on Monday, on May 5th), in (tháng/năm/thế kỷ: in 2025, in the morning).\n' +
      '• Không gian: at (điểm cụ thể), on (bề mặt), in (bên trong không gian/thành phố/quốc gia).\n' +
      '• IELTS Task 1 số liệu: increase BY 10% (tăng thêm 10%), increase TO 50% (tăng lên mức 50%), stand AT 30% (ở mức 30%).\n' +
      '• Giới từ đi kèm tính từ/động từ: depend ON, focus ON, contribute TO, result IN, interested IN.',
    examples: [
      {
        sentence: 'Online sales increased by 25% to reach $4 million in 2023.',
        note: 'Task 1: "by" chỉ mức chênh lệch, "in" đi với năm.',
      },
      {
        sentence: 'Public health depends heavily on access to clean water.',
        note: 'Collocation cố định: "depend on" và "access to".',
      },
      {
        sentence: 'The conference will take place on Friday morning at the central hall.',
        note: '"on" cho ngày cụ thể, "at" cho địa điểm cụ thể.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'We discussed about the environmental issue yesterday.',
        right: 'We discussed the environmental issue yesterday.',
        explanation: '"Discuss" là ngoại động từ, đi thẳng với tân ngữ và không dùng "about".',
      },
      {
        wrong: 'The figure rose to 15% (when it went from 20% to 35%).',
        right: 'The figure rose by 15% (to 35%).',
        explanation: 'Dùng "by" cho khoảng tăng thêm (15%) và "to" cho mức đích đạt được (35%).',
      },
      {
        wrong: 'She is good in mathematics.',
        right: 'She is good at mathematics.',
        explanation: 'Cụm cố định là "good at + N/V-ing", không dùng "good in".',
      },
    ],
  },
  {
    idGrammar: 'modals',
    title: 'Modals',
    level: Level.Low,
    order: 6,
    explanation:
      'Động từ khiếm khuyết (Modal Verbs) luôn đi với động từ nguyên mẫu không "to" (Modal + V0):\n\n' +
      '• can / could: Khả năng, đề nghị, mức độ có thể (hedging trong Writing).\n' +
      '• may / might: Khả năng không chắc chắn (rất hữu ích để tránh khẳng định tuyệt đối).\n' +
      '• must / have to: Nghĩa vụ, bắt buộc; "mustn\'t" = cấm đoán, "don\'t have to" = không cần thiết.\n' +
      '• should / ought to: Lời khuyên, khuyến nghị chính sách.\n' +
      '• Modal + have + V3: Suy đoán hoặc tiếc nuối về quá khứ (must have been, should have done).',
    examples: [
      {
        sentence: 'Stricter traffic laws could significantly reduce the number of road accidents.',
        note: 'Dùng "could" để đưa lập luận học thuật mang tính thận trọng (hedging).',
      },
      {
        sentence: 'Students do not have to wear uniforms on Fridays, but they mustn\'t arrive late.',
        note: 'Phân biệt "don\'t have to" (không bắt buộc) và "mustn\'t" (bị cấm).',
      },
      {
        sentence: 'Local authorities should have upgraded the drainage system before the flood.',
        note: '"should have + V3" diễn tả điều đáng lẽ nên làm trong quá khứ nhưng đã không làm.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'He can to swim very well.',
        right: 'He can swim very well.',
        explanation: 'Sau modal verb luôn là động từ nguyên mẫu không "to".',
      },
      {
        wrong: 'She mights be late because of the heavy traffic.',
        right: 'She might be late because of the heavy traffic.',
        explanation: 'Modal verbs không bao giờ thêm "-s/-es" cho ngôi thứ ba số ít.',
      },
      {
        wrong: 'You mustn\'t bring a laptop if you don\'t need one.',
        right: 'You don\'t have to bring a laptop if you don\'t need one.',
        explanation: '"mustn\'t" nghĩa là cấm; diễn tả sự không bắt buộc phải dùng "don\'t have to".',
      },
    ],
  },
  {
    idGrammar: 'quantifiers',
    title: 'Quantifiers',
    level: Level.Low,
    order: 7,
    explanation:
      'Lượng từ (Quantifiers) thay đổi tùy theo danh từ đếm được (countable) hay không đếm được (uncountable):\n\n' +
      '• Danh từ đếm được số nhiều: many, (a) few, several, a number of.\n' +
      '• Danh từ không đếm được: much, (a) little, a great deal of, an amount of.\n' +
      '• Dùng cho cả hai: some, any, a lot of, plenty of, most, all.\n' +
      '• Phân biệt sắc thái: "a few / a little" (một ít, đủ dùng — tích cực) vs. "few / little" (rất ít, gần như không có — tiêu cực).\n' +
      '• each / every + danh từ đếm được số ít + động từ số ít.',
    examples: [
      {
        sentence: 'A great deal of funding is allocated to medical research each year.',
        note: '"a great deal of" đi với danh từ không đếm được ("funding") và động từ số ít.',
      },
      {
        sentence: 'Few citizens were aware of the new recycling regulations.',
        note: '"Few" (không có "a") nhấn mạnh số lượng rất ít, mang sắc thái tiêu cực.',
      },
      {
        sentence: 'Every student is required to submit an original research proposal.',
        note: '"Every" luôn đi với danh từ số ít và động từ số ít.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'I have any money left in my wallet.',
        right: 'I have some money left in my wallet.',
        explanation: 'Dùng "some" trong câu khẳng định; "any" chủ yếu dùng cho câu phủ định và nghi vấn.',
      },
      {
        wrong: 'Few people has attended the workshop.',
        right: 'Few people have attended the workshop.',
        explanation: '"Few + N số nhiều" luôn đi với động từ số nhiều ("have").',
      },
      {
        wrong: 'There are too much cars on the highway.',
        right: 'There are too many cars on the highway.',
        explanation: '"cars" là danh từ đếm được số nhiều nên dùng "many", không dùng "much".',
      },
    ],
  },
  {
    idGrammar: 'comparisons',
    title: 'Comparisons',
    level: Level.Low,
    order: 8,
    explanation:
      'Cấu trúc so sánh cực kỳ quan trọng trong IELTS Writing Task 1 và Speaking:\n\n' +
      '• So sánh hơn: short adj + -er + than / more + long adj + than.\n' +
      '• So sánh nhất: the + short adj + -est / the most + long adj.\n' +
      '• So sánh bằng / gấp lần: as + adj/adv + as; twice/three times as + adj + as.\n' +
      '• So sánh kép (càng... càng...): The + comparative + S + V, the + comparative + S + V.\n' +
      '• Từ nhấn mạnh mức độ so sánh: far / much / significantly / slightly + comparative.',
    examples: [
      {
        sentence: 'Electricity consumption in Germany was twice as high as that in Spain.',
        note: 'Dùng "that" thay cho danh từ số ít đã nhắc trước ("electricity consumption") để so sánh song song.',
      },
      {
        sentence: 'The more people rely on private cars, the worse air pollution becomes.',
        note: 'So sánh kép (The more..., the + comparative...) ghi điểm cao ở Writing Task 2.',
      },
      {
        sentence: 'Public transit is significantly more cost-effective than driving alone.',
        note: 'Dùng trạng từ "significantly" để bổ nghĩa cho so sánh hơn.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'This solution is more better than the previous one.',
        right: 'This solution is much better than the previous one.',
        explanation: 'Không dùng "more" trước tính từ đã ở dạng so sánh hơn ("better"); dùng "much/far".',
      },
      {
        wrong: 'The population of Tokyo is larger than London.',
        right: 'The population of Tokyo is larger than that of London.',
        explanation: 'Phải so sánh cùng đối tượng (dân số với dân số), không so sánh dân số với thành phố.',
      },
      {
        wrong: 'She is the most smartest student in the class.',
        right: 'She is the smartest student in the class.',
        explanation: 'Không kết hợp đồng thời "most" và đuôi "-est" (so sánh nhất kép).',
      },
    ],
  },

  // ============================================
  // INTERMEDIATE GRAMMAR
  // ============================================
  {
    idGrammar: 'passive-voice',
    title: 'Passive Voice',
    level: Level.Mid,
    order: 9,
    explanation:
      'Câu bị động (Passive Voice) nhấn mạnh hành động hoặc đối tượng chịu tác động thay vì chủ thể thực hiện:\n\n' +
      '• Công thức tổng quát: Subject + be (chia theo thì) + V3 (past participle).\n' +
      '• Các thì hay dùng nhất:\n' +
      '  - Present Simple: am/is/are + V3 (mô tả quy trình sản xuất Task 1).\n' +
      '  - Past Simple: was/were + V3 (mô tả thay đổi bản đồ quá khứ).\n' +
      '  - Present Perfect: have/has + been + V3 (thay đổi từ quá khứ đến nay).\n' +
      '  - Modal Passive: can/should/must + be + V3 (đề xuất giải pháp Task 2).\n\n' +
      'Lưu ý: Nội động từ (happen, occur, appear, rise, fall) không bao giờ chia bị động.',
    examples: [
      {
        sentence: 'Once the cocoa beans are harvested, they are fermented and dried in the sun.',
        note: 'Present Simple Passive — cấu trúc chuẩn cho IELTS Writing Task 1 Process.',
      },
      {
        sentence: 'The old factory has been converted into a modern community centre.',
        note: 'Present Perfect Passive — mô tả bản đồ có sự thay đổi tới hiện tại.',
      },
      {
        sentence: 'Strict penalties should be imposed on companies that dump toxic waste.',
        note: 'Modal Passive — tăng tính khách quan học thuật trong Writing Task 2.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'The letter was send yesterday.',
        right: 'The letter was sent yesterday.',
        explanation: 'Câu bị động bắt buộc dùng quá khứ phân từ V3 ("sent"), không dùng nguyên mẫu ("send").',
      },
      {
        wrong: 'A serious accident was happened near the bridge.',
        right: 'A serious accident happened near the bridge.',
        explanation: '"happen" là nội động từ không có tân ngữ nên không bao giờ chia ở dạng bị động.',
      },
      {
        wrong: 'The bridge is building by local engineers right now.',
        right: 'The bridge is being built by local engineers right now.',
        explanation: 'Bị động của thì hiện tại tiếp diễn phải có "being + V3".',
      },
    ],
  },
  {
    idGrammar: 'relative_clauses',
    title: 'Relative Clauses',
    level: Level.Mid,
    order: 10,
    explanation:
      'Mệnh đề quan hệ (Relative Clauses) giúp ghép câu đơn thành câu phức mạch lạc trong IELTS:\n\n' +
      '• who / whom: chỉ người; which: chỉ vật hoặc thay cho cả mệnh đề trước (có dấu phẩy).\n' +
      '• that: thay cho người/vật trong mệnh đề quan hệ xác định (KHÔNG dùng sau dấu phẩy hoặc sau giới từ).\n' +
      '• whose + N: chỉ sở hữu; where / when / why: chỉ nơi chốn, thời gian, lý do.\n' +
      '• Rút gọn mệnh đề quan hệ: dùng V-ing (chủ động) hoặc V3 (bị động) để câu văn cô đọng hơn.',
    examples: [
      {
        sentence: 'Students who study abroad often develop greater cultural awareness.',
        note: 'Mệnh đề quan hệ xác định — không dùng dấu phẩy vì cần thiết để làm rõ "students".',
      },
      {
        sentence: 'Urban traffic has worsened, which has led to higher respiratory illness rates.',
        note: '", which" thay cho cả mệnh đề phía trước — cấu trúc ghi điểm cao trong Writing Task 2.',
      },
      {
        sentence: 'The policies implemented last year have already shown positive outcomes.',
        note: 'Rút gọn mệnh đề quan hệ bị động ("which were implemented" → "implemented").',
      },
    ],
    commonMistakes: [
      {
        wrong: 'The man which lives next door is a retired professor.',
        right: 'The man who lives next door is a retired professor.',
        explanation: 'Dùng "who" cho người, không dùng "which".',
      },
      {
        wrong: 'My hometown, that is located in central Vietnam, is famous for its beaches.',
        right: 'My hometown, which is located in central Vietnam, is famous for its beaches.',
        explanation: 'Không được dùng "that" trong mệnh đề quan hệ không xác định (sau dấu phẩy).',
      },
      {
        wrong: 'The reason why he was late is because he missed the bus.',
        right: 'The reason why he was late is that he missed the bus.',
        explanation: 'Sau "The reason (why) ... is" dùng "that", không dùng "because" (tránh lặp nghĩa).',
      },
    ],
  },
  {
    idGrammar: 'connectors',
    title: 'Connectors/Coherence',
    level: Level.Mid,
    order: 11,
    explanation:
      'Từ nối (Linking Words / Connectors) quyết định trực tiếp điểm Coherence & Cohesion:\n\n' +
      '• Bổ sung ý: moreover, furthermore, in addition (+ S + V).\n' +
      '• Tương phản: however, nevertheless (trạng từ nối); although / even though (+ S + V); despite / in spite of (+ N / V-ing).\n' +
      '• Nguyên nhân – Kết quả: therefore, consequently, as a result (kết quả); because / since (+ S + V); due to / because of (+ N).\n' +
      '• Ví dụ: for example, for instance, such as (+ N).\n\n' +
      'Lưu ý dấu câu: Không dùng dấu phẩy nối 2 mệnh đề độc lập chỉ bằng "however" (phải dùng chấm câu hoặc chấm phẩy: "; however,").',
    examples: [
      {
        sentence: 'Despite the high initial cost, solar panels save households money in the long run.',
        note: '"Despite" đi với cụm danh từ ("the high initial cost"), không đi với mệnh đề S + V.',
      },
      {
        sentence: 'Remote work offers greater flexibility; however, it can also increase feelings of isolation.',
        note: 'Dùng dấu chấm phẩy trước "however" và dấu phẩy sau "however" khi nối hai mệnh đề độc lập.',
      },
      {
        sentence: 'Public funding was cut; consequently, several local libraries had to close.',
        note: '"consequently" diễn tả quan hệ kết quả trang trọng cho Writing Task 2.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'Although it was raining heavily, but we still went hiking.',
        right: 'Although it was raining heavily, we still went hiking.',
        explanation: 'Không dùng đồng thời cả "although" và "but" trong cùng một câu.',
      },
      {
        wrong: 'Despite it rained heavily, the match continued.',
        right: 'Despite the heavy rain, the match continued.',
        explanation: '"Despite" chỉ đi với danh từ / V-ing (hoặc "despite the fact that + S + V").',
      },
      {
        wrong: 'It was raining; moreover, the streets flooded.',
        right: 'It was raining; consequently, the streets flooded.',
        explanation: '"moreover" dùng để thêm ý song song; quan hệ kết quả phải dùng "consequently / therefore".',
      },
    ],
  },
  {
    idGrammar: 'word_forms',
    title: 'Word Forms',
    level: Level.Mid,
    order: 12,
    explanation:
      'Nhận diện đúng từ loại (Danh từ – Động từ – Tính từ – Trạng từ) giúp tránh lỗi câu cơ bản và hỗ trợ danh từ hóa (nominalisation) trong bài viết học thuật:\n\n' +
      '• Danh từ (Noun): Đứng sau mạo từ (a/an/the), tính từ sở hữu, giới từ — hậu tố phổ biến: -tion, -ment, -ity, -ness, -ance/-ence.\n' +
      '• Động từ (Verb): Làm vị ngữ chính sau chủ ngữ / modal — hậu tố: -ize/-ise, -ify, -ate, -en.\n' +
      '• Tính từ (Adjective): Đứng trước danh từ hoặc sau linking verbs (be, become, remain, seem) — hậu tố: -al, -ive, -ful, -ous, -able.\n' +
      '• Trạng từ (Adverb): Bổ nghĩa cho động từ, tính từ hoặc cả câu — thường có đuôi -ly.',
    examples: [
      {
        sentence: 'The rapid development of artificial intelligence has reshaped many industries.',
        note: 'Sau "The + adj" cần danh từ ("development", không phải động từ "develop").',
      },
      {
        sentence: 'Regular exercise contributes significantly to mental well-being.',
        note: 'Bổ nghĩa cho động từ "contributes" cần trạng từ ("significantly").',
      },
      {
        sentence: 'Economic growth remains stable despite global inflation.',
        note: 'Sau linking verb "remains" dùng tính từ ("stable"), không dùng trạng từ ("stably").',
      },
    ],
    commonMistakes: [
      {
        wrong: 'The develop of technology is very rapid.',
        right: 'The development of technology is very rapid.',
        explanation: 'Sau mạo từ "The" cần danh từ "development" thay vì động từ "develop".',
      },
      {
        wrong: 'It is importance to protect endangered species.',
        right: 'It is important to protect endangered species.',
        explanation: 'Cấu trúc "It is + adj + to V" cần tính từ "important", không dùng danh từ "importance".',
      },
      {
        wrong: 'Prices rose dramatic between 2010 and 2015.',
        right: 'Prices rose dramatically between 2010 and 2015.',
        explanation: 'Bổ nghĩa cho động từ thường "rose" phải dùng trạng từ "dramatically".',
      },
    ],
  },
  {
    idGrammar: 'indirect_speech',
    title: 'Indirect Speech',
    level: Level.Mid,
    order: 13,
    explanation:
      'Lời nói gián tiếp (Indirect Speech) thuật lại ý người khác mà không dùng dấu ngoặc kép:\n\n' +
      '• Lùi thì (Tense backshift) khi động từ tường thuật ở quá khứ (said, told, explained):\n' +
      '  - Present Simple → Past Simple | Present Continuous → Past Continuous\n' +
      '  - Past Simple / Present Perfect → Past Perfect | will → would | can → could.\n' +
      '• Đổi đại từ và từ chỉ thời gian/nơi chốn: now → then, today → that day, yesterday → the previous day, here → there.\n' +
      '• Lưu ý: Nếu sự việc vẫn là chân lý hoặc động từ tường thuật ở hiện tại (says, argues) thì KHÔNG cần lùi thì.',
    examples: [
      {
        sentence: 'The researcher explained that air quality had deteriorated over the previous decade.',
        note: 'Động từ tường thuật "explained" ở quá khứ nên lùi về Past Perfect ("had deteriorated").',
      },
      {
        sentence: 'Critics argue that social media platforms do not protect users\' privacy adequately.',
        note: 'Động từ tường thuật "argue" ở hiện tại nên giữ nguyên thì hiện tại đơn.',
      },
      {
        sentence: 'She told me that she would attend the seminar the following week.',
        note: '"told + O + that...", lùi "will → would" và đổi "next week → the following week".',
      },
    ],
    commonMistakes: [
      {
        wrong: 'He said that he is too busy to join the meeting yesterday.',
        right: 'He said that he was too busy to join the meeting the day before.',
        explanation: 'Khi thuật lại lời nói trong quá khứ, cần lùi thì ("is → was") và đổi mốc thời gian.',
      },
      {
        wrong: 'She told that the exam was difficult.',
        right: 'She told me that the exam was difficult. (or: She said that...)',
        explanation: '"tell" bắt buộc có tân ngữ chỉ người phía sau ("told me"); không có tân ngữ thì dùng "said".',
      },
      {
        wrong: 'He said he will submit the assignment tomorrow.',
        right: 'He said he would submit the assignment the next day.',
        explanation: 'Lùi "will → would" và chuyển "tomorrow → the next day" trong lời nói gián tiếp quá khứ.',
      },
    ],
  },
  {
    idGrammar: 'reported_speech',
    title: 'Reported Speech',
    level: Level.Mid,
    order: 14,
    explanation:
      'Câu tường thuật mở rộng cho câu hỏi, mệnh lệnh và động từ tường thuật học thuật:\n\n' +
      '• Câu hỏi Yes/No: S + asked (+ O) + if/whether + S + V (trật tự câu khẳng định, KHÔNG đảo trợ động từ).\n' +
      '• Câu hỏi Wh-: S + asked (+ O) + wh-word + S + V.\n' +
      '• Mệnh lệnh / Yêu cầu: S + told / asked / advised + O + (not) to + V.\n' +
      '• Động từ tường thuật nâng cao: suggest + V-ing / that S (should) V; warn + O + not to V; promise + to V.',
    examples: [
      {
        sentence: 'The examiner asked me whether I preferred living in a city or the countryside.',
        note: 'Câu hỏi Yes/No tường thuật dùng "if/whether" và giữ trật tự S + V ("I preferred").',
      },
      {
        sentence: 'She asked where I had learned to speak English so fluently.',
        note: 'Câu hỏi Wh- tường thuật không đảo "had" lên trước chủ ngữ "I".',
      },
      {
        sentence: 'Doctors advised patients not to ignore early symptoms of stress.',
        note: 'Lời khuyên/mệnh lệnh phủ định dùng "advised + O + not to V".',
      },
    ],
    commonMistakes: [
      {
        wrong: 'She asked me where did I live.',
        right: 'She asked me where I lived.',
        explanation: 'Câu hỏi tường thuật dùng trật tự câu trần thuật (S + V), không đảo trợ động từ "did".',
      },
      {
        wrong: 'He said me to wait outside.',
        right: 'He told me to wait outside.',
        explanation: 'Tường thuật câu mệnh lệnh dùng "tell/ask + O + to V", không dùng "say + O + to V".',
      },
      {
        wrong: 'They suggested me to take the train.',
        right: 'They suggested taking the train. (or: They suggested that I take the train.)',
        explanation: 'Không dùng cấu trúc "suggest + O + to V".',
      },
    ],
  },

  // ============================================
  // ADVANCED GRAMMAR
  // ============================================
  {
    idGrammar: 'cleft_sentences',
    title: 'Cleft Sentences',
    level: Level.High,
    order: 15,
    explanation:
      'Câu chẻ / câu nhấn mạnh (Cleft Sentences) tách một câu thành hai mệnh đề để làm nổi bật thông tin trọng tâm:\n\n' +
      '• It-cleft: It is/was + [thành phần cần nhấn mạnh] + that/who + [phần còn lại].\n' +
      '• Wh-cleft (Pseudo-cleft): What + S + V + is/was + [thành phần cần nhấn mạnh].\n' +
      '• All-cleft: All (that) + S + V + is/was + [thành phần nhấn mạnh].\n\n' +
      'Ứng dụng IELTS: Rất hiệu quả ở câu mở bài hoặc câu chủ đề (topic sentence) Writing Task 2 và Speaking Part 3 để nhấn mạnh nguyên nhân cốt lõi.',
    examples: [
      {
        sentence: 'It is the lack of affordable housing that drives young workers out of major cities.',
        note: 'It-cleft nhấn mạnh nguyên nhân chính trong Writing Task 2.',
      },
      {
        sentence: 'What governments need to prioritize is long-term investment in preventive healthcare.',
        note: 'Wh-cleft ("What ... is ...") tạo câu chủ đề sắc nét, tự nhiên.',
      },
      {
        sentence: 'All students need is a quiet environment and consistent feedback.',
        note: 'All-cleft nhấn mạnh yếu tố tối giản nhưng quyết định.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'It was him who proposed the reform (formal writing).',
        right: 'It was he who proposed the reform.',
        explanation: 'Trong văn phong học thuật trang trọng, ưu tiên đại từ chủ ngữ ("he/she/they") khi nhấn mạnh chủ ngữ.',
      },
      {
        wrong: 'That most commuters want is faster trains.',
        right: 'What most commuters want is faster trains.',
        explanation: 'Câu Wh-cleft bắt đầu bằng "What + S + V + is/was...", không dùng "That".',
      },
      {
        wrong: 'It was in 2015 when the law was passed.',
        right: 'It was in 2015 that the law was passed.',
        explanation: 'Trong It-cleft nhấn mạnh cụm giới từ chỉ thời gian/nơi chốn, luôn dùng "that" thay vì "when/where".',
      },
    ],
  },
  {
    idGrammar: 'inversion',
    title: 'Inversion',
    level: Level.High,
    order: 16,
    explanation:
      'Đảo ngữ (Negative / Restrictive Inversion) đưa trợ động từ lên trước chủ ngữ khi đặt trạng từ phủ định hoặc giới hạn lên đầu câu:\n\n' +
      '• Never / Rarely / Seldom / Little + auxiliary + S + V.\n' +
      '• Not only + auxiliary + S + V + but + S + also + V.\n' +
      '• Only after / Only when / Only by + [cụm/mệnh đề phụ] + auxiliary + S + V (đảo ở mệnh đề chính!).\n' +
      '• No sooner + had + S + V3 + than + S + V2 / Hardly + had + S + V3 + when + S + V2.\n' +
      '• Under no circumstances / On no account + auxiliary + S + V.\n\n' +
      'Ứng dụng IELTS: Dùng 1–2 câu đảo ngữ tự nhiên (đặc biệt "Not only... but also..." và "Only by...") là điểm sáng rõ rệt cho Band 7.5+.',
    examples: [
      {
        sentence: 'Not only does public transport reduce carbon emissions, but it also eases urban congestion.',
        note: 'Đảo ngữ ở vế đầu ("does public transport reduce"), vế sau giữ trật tự bình thường.',
      },
      {
        sentence: 'Only by enforcing strict regulations can governments curb industrial pollution.',
        note: '"Only by + V-ing" đứng đầu câu kéo theo đảo ngữ "can governments curb".',
      },
      {
        sentence: 'Rarely have urban planners faced such rapid demographic shifts.',
        note: '"Rarely" đầu câu + trợ động từ "have" + chủ ngữ + V3.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'Never I have seen such severe air pollution.',
        right: 'Never have I seen such severe air pollution.',
        explanation: 'Khi "Never" đứng đầu câu, bắt buộc đảo trợ động từ ("have") lên trước chủ ngữ ("I").',
      },
      {
        wrong: 'Only after she arrived he left.',
        right: 'Only after she arrived did he leave.',
        explanation: 'Với "Only after + mệnh đề", đảo ngữ xảy ra ở mệnh đề chính ("did he leave"), không đảo ở mệnh đề sau "after".',
      },
      {
        wrong: 'Not only he lost his job, but he also lost his savings.',
        right: 'Not only did he lose his job, but he also lost his savings.',
        explanation: 'Thì quá khứ đơn cần mượn trợ động từ "did" và đưa động từ chính về nguyên mẫu ("lose").',
      },
    ],
  },
  {
    idGrammar: 'ellipsis',
    title: 'Ellipsis & Substitution',
    level: Level.High,
    order: 17,
    explanation:
      'Lược bỏ (Ellipsis) và Thay thế (Substitution) giúp câu văn tránh lặp từ và tăng độ tự nhiên (Cohesion):\n\n' +
      '• Thay thế danh từ: one / ones (đếm được); that / those (trong so sánh trang trọng).\n' +
      '• Thay thế động từ / mệnh đề: do / does / did; so / not (I think so, I hope not).\n' +
      '• Đồng tình đảo ngữ: So + auxiliary + S (khẳng định) / Neither/Nor + auxiliary + S (phủ định).\n' +
      '• Lược bỏ chủ ngữ/trợ động từ trùng lặp sau and / but / or.',
    examples: [
      {
        sentence: 'The salaries of software engineers are higher than those of entry-level teachers.',
        note: 'Dùng "those" thay cho danh từ số nhiều "the salaries" để tránh lặp từ.',
      },
      {
        sentence: 'Public schools face tight budgets, and private ones increasingly do too.',
        note: '"ones" thay cho "schools", "do" thay cho "face tight budgets".',
      },
      {
        sentence: 'Many residents expected housing prices to fall, but they have not.',
        note: 'Lược bỏ "fallen" sau trợ động từ "have not" để câu gọn gàng.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'She can sing well and so can\'t he.',
        right: 'She can sing well, but he can\'t.',
        explanation: '"so + auxiliary + S" chỉ dùng khi hai vế cùng khẳng định; khi đối lập phải dùng "but".',
      },
      {
        wrong: 'I don\'t enjoy crowded places, and neither don\'t my friends.',
        right: 'I don\'t enjoy crowded places, and neither do my friends.',
        explanation: '"neither" đã mang nghĩa phủ định nên trợ động từ đi kèm phải ở dạng khẳng định ("do").',
      },
      {
        wrong: 'Will the new policy succeed? I think that.',
        right: 'Will the new policy succeed? I think so.',
        explanation: 'Để thay thế cả một mệnh đề sau "think/hope/believe", dùng "so" thay vì "that/it".',
      },
    ],
  },
  {
    idGrammar: 'subjunctive',
    title: 'Subjunctive Mood',
    level: Level.High,
    order: 18,
    explanation:
      'Thức giả định (Subjunctive Mood) diễn tả đề xuất, yêu cầu cấp thiết hoặc ước muốn trái thực tế:\n\n' +
      '• Giả định yêu cầu (Mandative Subjunctive): It is vital / essential / imperative / crucial that + S + (should) + V0 (nguyên mẫu không chia).\n' +
      '• Động từ yêu cầu/đề nghị: suggest / recommend / demand / insist / propose + that + S + (should) + V0.\n' +
      '• Dạng bị động giả định: that + S + be + V3.\n' +
      '• Ước muốn: wish / if only + Past Simple (trái hiện tại, ưu tiên "were") / Past Perfect (trái quá khứ).',
    examples: [
      {
        sentence: 'It is imperative that every citizen reduce single-use plastic consumption.',
        note: 'Mandative Subjunctive — dùng động từ nguyên mẫu "reduce" dù chủ ngữ là số ít ("every citizen").',
      },
      {
        sentence: 'The committee recommended that the historic building be preserved rather than demolished.',
        note: 'Thức giả định ở thể bị động: "be + V3" ("be preserved").',
      },
      {
        sentence: 'If only local authorities had invested in flood defenses earlier.',
        note: '"If only + Past Perfect" diễn tả sự tiếc nuối về quá khứ.',
      },
    ],
    commonMistakes: [
      {
        wrong: 'It is essential that he works hard to meet the deadline.',
        right: 'It is essential that he work hard to meet the deadline.',
        explanation: 'Sau "It is essential that + S", dùng động từ nguyên mẫu không chia ("work") hoặc "should work".',
      },
      {
        wrong: 'I wish I was taller.',
        right: 'I wish I were taller.',
        explanation: 'Trong câu ước trái hiện tại trang trọng, dùng "were" cho mọi chủ ngữ.',
      },
      {
        wrong: 'The report suggests that the fund is allocated to rural schools.',
        right: 'The report suggests that the fund be allocated to rural schools.',
        explanation: 'Thức giả định bị động sau "suggest that" dùng "be + V3", không chia "is".',
      },
    ],
  },
  {
    idGrammar: 'causal_passive',
    title: 'Advanced Passive & Causal Passive',
    level: Level.High,
    order: 19,
    explanation:
      'Các cấu trúc bị động nâng cao và thể sai khiến (Causative):\n\n' +
      '• Causative Passive: have / get + something + V3 (nhờ/thuê ai làm gì, hoặc gặp sự cố ngoài ý muốn).\n' +
      '• Causative Active: have + someone + V0 / get + someone + to V / make + someone + V0 (bị động: be made + to V).\n' +
      '• Bị động khách quan (Reporting Passive): It is widely believed that... / S + is believed to + V0 (hoặc to have + V3).\n' +
      '• Gerund Passive: being + V3 (sau giới từ hoặc động từ như avoid, enjoy, risk).',
    examples: [
      {
        sentence: 'Homeowners are encouraged to have their heating systems inspected annually.',
        note: '"have + O + V3" — thuê chuyên gia kiểm tra hệ thống sưởi.',
      },
      {
        sentence: 'Early childhood education is widely believed to have a lasting impact on career success.',
        note: 'Reporting Passive ("is widely believed to + V") cực kỳ tự nhiên trong Writing Task 2.',
      },
      {
        sentence: 'Many consumers worry about their personal data being exploited by advertisers.',
        note: 'Bị động dạng V-ing ("being + V3") sau giới từ "about".',
      },
    ],
    commonMistakes: [
      {
        wrong: 'I had my hair cutting yesterday.',
        right: 'I had my hair cut yesterday.',
        explanation: 'Thể sai khiến bị động dùng "have + vật + V3" ("cut"), không dùng V-ing.',
      },
      {
        wrong: 'Employees were made work overtime without extra pay.',
        right: 'Employees were made to work overtime without extra pay.',
        explanation: 'Chủ động là "make + O + V0", nhưng chuyển sang bị động phải thêm "to": "be made to V".',
      },
      {
        wrong: 'He got his bicycle stealing outside the station.',
        right: 'He got his bicycle stolen outside the station.',
        explanation: 'Diễn tả sự cố ngoài ý muốn dùng "have/get + vật + V3" ("stolen").',
      },
    ],
  },
];
