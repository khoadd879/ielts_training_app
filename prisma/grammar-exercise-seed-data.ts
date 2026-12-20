export type GrammarExerciseType =
  | 'error_correction'
  | 'cloze'
  | 'transformation'
  | 'multiple_choice';

export interface GrammarExerciseSeedItem {
  idGrammar: string;
  type: GrammarExerciseType;
  order: number;
  content: Record<string, unknown>;
}

/**
 * 95 verified, unambiguous IELTS Grammar exercises across all 19 core topics
 * (5 exercises per topic covering multiple_choice, cloze, error_correction, transformation).
 * Every cloze has exactly ONE blank with root cues where needed; every item has a clear
 * Vietnamese explanation and acceptedAnswers for legitimate grammatical variants.
 */
export const GRAMMAR_EXERCISE_SEED_DATA: GrammarExerciseSeedItem[] = [
  // 1. Conditionals (5)
  {
    idGrammar: 'conditionals',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu điều kiện loại 2 đúng ngữ pháp:',
      options: [
        'If I was you, I would apply for the scholarship.',
        'If I were you, I would apply for the scholarship.',
        'If I am you, I would apply for the scholarship.',
        'If I were you, I will apply for the scholarship.',
      ],
      correct: 1,
      explanation:
        'Câu điều kiện loại 2 diễn tả giả định không có thật ở hiện tại: dùng "were" cho mọi ngôi ở mệnh đề If và "would + V" ở mệnh đề chính.',
    },
  },
  {
    idGrammar: 'conditionals',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'If the government ___ (invest) more in public transport, traffic congestion will decrease.',
      answer: 'invests',
      acceptedAnswers: ['invests'],
      hint: 'Câu điều kiện loại 1 (có thể xảy ra ở tương lai): If + Hiện tại đơn (ngôi thứ 3 số ít).',
      explanation: 'Mệnh đề chính dùng "will decrease" (loại 1) nên mệnh đề If chia hiện tại đơn: "invests".',
    },
  },
  {
    idGrammar: 'conditionals',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'If she ___ (study) harder last semester, she would have passed the IELTS exam.',
      answer: 'had studied',
      acceptedAnswers: ['had studied'],
      hint: 'Câu điều kiện loại 3 (giả định trái quá khứ): If + Quá khứ hoàn thành.',
      explanation: 'Mệnh đề chính dùng "would have passed" (loại 3) nên mệnh đề If dùng Quá khứ hoàn thành: "had studied".',
    },
  },
  {
    idGrammar: 'conditionals',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'If people recycled more plastic, pollution will drop significantly.',
      correct: 'If people recycled more plastic, pollution would drop significantly.',
      acceptedAnswers: [
        'If people recycled more plastic, pollution would drop significantly.',
        'If people recycle more plastic, pollution will drop significantly.',
      ],
      hint: 'Chú ý sự hòa hợp thì giữa mệnh đề If (quá khứ đơn "recycled") và mệnh đề chính.',
      explanation: 'Mệnh đề If đang chia quá khứ đơn ("recycled" — loại 2) nên mệnh đề chính phải dùng "would drop" thay vì "will drop".',
    },
  },
  {
    idGrammar: 'conditionals',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'If you do not practice speaking daily, your fluency will not improve.',
      instruction: 'Viết lại câu bắt đầu bằng "Unless" (giữ nguyên nghĩa).',
      correct: 'Unless you practice speaking daily, your fluency will not improve.',
      acceptedAnswers: [
        'Unless you practice speaking daily, your fluency will not improve.',
        "Unless you practice speaking daily, your fluency won't improve.",
        'Unless you practise speaking daily, your fluency will not improve.',
        "Unless you practise speaking daily, your fluency won't improve.",
      ],
      explanation: '"Unless" = "If ... not", vì vậy bỏ trợ động từ phủ định "do not" sau Unless.',
    },
  },

  // 2. Tenses (5)
  {
    idGrammar: 'tenses',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu chia thì Hiện tại hoàn thành đúng ngữ pháp:',
      options: [
        'She has went to London three times.',
        'She has gone to London three times.',
        'She has been to London three times.',
        'She went to London since 2020.',
      ],
      correct: 2,
      explanation: 'Dùng "has been to" để diễn tả trải nghiệm đã từng đi đâu và đã quay về ("three times"). "has went" sai phân từ 2.',
    },
  },
  {
    idGrammar: 'tenses',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'Renewable energy production ___ (increase) steadily since 2010.',
      answer: 'has increased',
      acceptedAnswers: ['has increased', 'has been increasing'],
      hint: 'Có dấu hiệu "since 2010" → hành động bắt đầu từ quá khứ kéo dài đến hiện tại.',
      explanation: 'Với "since + mốc thời gian", dùng Hiện tại hoàn thành ("has increased") hoặc Hiện tại hoàn thành tiếp diễn ("has been increasing").',
    },
  },
  {
    idGrammar: 'tenses',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'By the time the train arrived, all the passengers ___ (already / leave) the platform.',
      answer: 'had already left',
      acceptedAnswers: ['had already left'],
      hint: 'Hành động xảy ra xong TRƯỚC một mốc quá khứ ("arrived") → Quá khứ hoàn thành.',
      explanation: 'Cấu trúc "By the time + S + V2, S + had + V3": dùng "had already left".',
    },
  },
  {
    idGrammar: 'tenses',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'I have graduated from university in 2022.',
      correct: 'I graduated from university in 2022.',
      acceptedAnswers: ['I graduated from university in 2022.'],
      hint: 'Chú ý mốc thời gian quá khứ xác định "in 2022".',
      explanation: 'Khi có mốc thời gian quá khứ xác định ("in 2022"), bắt buộc dùng Quá khứ đơn ("graduated"), không dùng Hiện tại hoàn thành.',
    },
  },
  {
    idGrammar: 'tenses',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'She began working at this hospital in 2019, and she still works there.',
      instruction: 'Viết lại câu dùng thì Hiện tại hoàn thành với "since 2019".',
      correct: 'She has worked at this hospital since 2019.',
      acceptedAnswers: [
        'She has worked at this hospital since 2019.',
        'She has been working at this hospital since 2019.',
      ],
      explanation: 'Hành động bắt đầu năm 2019 và vẫn tiếp diễn ở hiện tại dùng "has worked / has been working ... since 2019".',
    },
  },

  // 3. Articles (5)
  {
    idGrammar: 'articles',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu sử dụng mạo từ (a/an/the) đúng ngữ pháp:',
      options: [
        'He is a honest engineer.',
        'He is an honest engineer.',
        'He is honest engineer.',
        'He is an university student.',
      ],
      correct: 1,
      explanation: '"Honest" có âm "h" câm, phát âm bắt đầu bằng nguyên âm /ɒ/ nên dùng "an". Ngược lại "university" bắt đầu bằng phụ âm /j/ nên dùng "a".',
    },
  },
  {
    idGrammar: 'articles',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'She won a scholarship to study at ___ university in Melbourne.',
      answer: 'a',
      acceptedAnswers: ['a'],
      hint: 'Mạo từ không xác định trước âm phụ âm /j/ ("university").',
      explanation: 'Dù viết bằng chữ "u", "university" phát âm là /ˌjuːnɪˈvɜːsəti/ (bắt đầu bằng phụ âm /j/) nên dùng "a".',
    },
  },
  {
    idGrammar: 'articles',
    type: 'cloze',
    order: 2,
    content: {
      sentence: '___ sun provides renewable energy for the entire planet.',
      answer: 'The',
      acceptedAnswers: ['The', 'the'],
      hint: 'Mạo từ dùng cho vật thể duy nhất trên thế giới.',
      explanation: 'Các vật thể duy nhất như "the sun", "the moon", "the earth" luôn dùng mạo từ xác định "The".',
    },
  },
  {
    idGrammar: 'articles',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'The education plays a vital role in economic growth.',
      correct: 'Education plays a vital role in economic growth.',
      acceptedAnswers: ['Education plays a vital role in economic growth.'],
      hint: 'Danh từ không đếm được nói chung ("education") có cần "The" không?',
      explanation: 'Không dùng "the" trước danh từ trừu tượng / không đếm được khi nói khái quát chung.',
    },
  },
  {
    idGrammar: 'articles',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'Water is essential for life, and the water in this river is polluted.',
      instruction: 'Viết lại câu ngắn gọn hơn khi nói về sự ô nhiễm của con sông này, bắt đầu bằng "The water in this river".',
      correct: 'The water in this river is polluted.',
      acceptedAnswers: ['The water in this river is polluted.'],
      explanation: 'Khi danh từ không đếm được ("water") đã được xác định cụ thể ("in this river"), ta dùng mạo từ xác định "The".',
    },
  },

  // 4. Passive Voice (5)
  {
    idGrammar: 'passive-voice',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu bị động thì Quá khứ đơn đúng ngữ pháp:',
      options: [
        'The official report was send yesterday.',
        'The official report was sent yesterday.',
        'The official report is sent yesterday.',
        'The official report was sending yesterday.',
      ],
      correct: 1,
      explanation: 'Bị động Quá khứ đơn: "was/were + V3". Phân từ 2 của "send" là "sent".',
    },
  },
  {
    idGrammar: 'passive-voice',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'In the final stage, the coffee beans ___ (pack) into sealed bags for export.',
      answer: 'are packed',
      acceptedAnswers: ['are packed'],
      hint: 'Mô tả quy trình Writing Task 1 → Bị động Hiện tại đơn (số nhiều).',
      explanation: '"Coffee beans" là chủ ngữ số nhiều và mô tả quy trình chung nên dùng bị động Hiện tại đơn: "are packed".',
    },
  },
  {
    idGrammar: 'passive-voice',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'A new metro line ___ (build) in the city center at the moment.',
      answer: 'is being built',
      acceptedAnswers: ['is being built'],
      hint: 'Có "at the moment" → Bị động Hiện tại tiếp diễn (is/are + being + V3).',
      explanation: 'Hành động đang diễn ra ("at the moment") ở thể bị động dùng "is being built".',
    },
  },
  {
    idGrammar: 'passive-voice',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'Over two million tons of plastic waste was recycled in 2023.',
      correct: 'Over two million tons of plastic waste were recycled in 2023.',
      acceptedAnswers: ['Over two million tons of plastic waste were recycled in 2023.'],
      hint: 'Chú ý động từ to be cho chủ ngữ số nhiều "two million tons".',
      explanation: 'Danh từ trung tâm là "tons" (số nhiều) nên động từ bị động phải chia "were recycled".',
    },
  },
  {
    idGrammar: 'passive-voice',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'The local council closed the old bridge last month.',
      instruction: 'Chuyển sang câu bị động bắt đầu bằng "The old bridge".',
      correct: 'The old bridge was closed by the local council last month.',
      acceptedAnswers: [
        'The old bridge was closed by the local council last month.',
        'The old bridge was closed last month by the local council.',
        'The old bridge was closed last month.',
      ],
      explanation: 'Chuyển tân ngữ "The old bridge" lên làm chủ ngữ + "was closed" (quá khứ đơn bị động).',
    },
  },

  // 5. Subject-Verb Agreement (5)
  {
    idGrammar: 'subject_verb',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu hòa hợp Chủ ngữ – Động từ đúng ngữ pháp:',
      options: [
        'Everyone in the seminar have their own opinion.',
        'Everyone in the seminar has their own opinion.',
        'Everyone in the seminar are having their own opinion.',
        'Everyone in the seminar were agreeing.',
      ],
      correct: 1,
      explanation: 'Đại từ bất định ("Everyone", "Someone", "Each") luôn đi với động từ chia ở ngôi thứ 3 số ít: "has".',
    },
  },
  {
    idGrammar: 'subject_verb',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'Neither the students nor the teacher ___ (be) satisfied with the noisy classroom.',
      answer: 'is',
      acceptedAnswers: ['is', 'was'],
      hint: 'Cấu trúc "Neither A nor B" chia động từ theo chủ ngữ gần nhất (B = "the teacher").',
      explanation: 'Với "Neither...nor", động từ chia theo chủ ngữ đứng gần động từ nhất ("the teacher" — số ít) → "is" (hoặc "was").',
    },
  },
  {
    idGrammar: 'subject_verb',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'The number of university graduates ___ (have) doubled over the past decade.',
      answer: 'has',
      acceptedAnswers: ['has'],
      hint: '"The number of + N số nhiều" luôn đi với động từ số ít.',
      explanation: '"The number of..." nhấn mạnh "con số" nên luôn đi với động từ số ít ("has"), khác với "A number of..." (nhiều — số nhiều).',
    },
  },
  {
    idGrammar: 'subject_verb',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'The rise in housing prices have forced many young families to rent.',
      correct: 'The rise in housing prices has forced many young families to rent.',
      acceptedAnswers: ['The rise in housing prices has forced many young families to rent.'],
      hint: 'Xác định danh từ chính của cụm chủ ngữ "The rise in housing prices".',
      explanation: 'Danh từ chính là "The rise" (số ít), còn "in housing prices" chỉ là cụm giới từ bổ nghĩa → phải dùng "has forced".',
    },
  },
  {
    idGrammar: 'subject_verb',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'Many applicants are competing for this scholarship.',
      instruction: 'Viết lại câu bắt đầu bằng "A large number of applicants".',
      correct: 'A large number of applicants are competing for this scholarship.',
      acceptedAnswers: ['A large number of applicants are competing for this scholarship.'],
      explanation: '"A large number of + N số nhiều" mang nghĩa "nhiều" nên động từ chia số nhiều: "are competing".',
    },
  },

  // 6. Prepositions (5)
  {
    idGrammar: 'prepositions',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn giới từ đúng đi kèm tính từ "good":',
      options: [
        'She is very good at analyzing statistical charts.',
        'She is very good in analyzing statistical charts.',
        'She is very good with analyzing statistical charts.',
        'She is very good for analyzing statistical charts.',
      ],
      correct: 0,
      explanation: 'Cụm cố định "be good at + N/V-ing" diễn tả giỏi về một kỹ năng/lĩnh vực nào đó.',
    },
  },
  {
    idGrammar: 'prepositions',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'The annual climate conference will begin ___ Monday morning.',
      answer: 'on',
      acceptedAnswers: ['on'],
      hint: 'Giới từ chỉ thời gian đi với thứ/ngày cụ thể.',
      explanation: 'Dùng "on" cho các ngày trong tuần và buổi của một ngày cụ thể ("on Monday morning").',
    },
  },
  {
    idGrammar: 'prepositions',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'Many rural areas still depend heavily ___ agriculture for their income.',
      answer: 'on',
      acceptedAnswers: ['on', 'upon'],
      hint: 'Giới từ đi cố định với động từ "depend".',
      explanation: 'Cụm động từ cố định: "depend on / upon + N" (phụ thuộc vào).',
    },
  },
  {
    idGrammar: 'prepositions',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'The IELTS exam takes place at Saturday at 8 a.m.',
      correct: 'The IELTS exam takes place on Saturday at 8 a.m.',
      acceptedAnswers: ['The IELTS exam takes place on Saturday at 8 a.m.'],
      hint: 'Kiểm tra giới từ đứng trước thứ trong tuần ("Saturday").',
      explanation: 'Dùng "on" trước thứ trong tuần ("on Saturday") và "at" trước giờ cụ thể ("at 8 a.m.").',
    },
  },
  {
    idGrammar: 'prepositions',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'The price of oil rose from $60 to $90 between 2020 and 2022.',
      instruction: 'Viết lại câu thay "between 2020 and 2022" bằng cấu trúc "from ... to ...".',
      correct: 'The price of oil rose from $60 to $90 from 2020 to 2022.',
      acceptedAnswers: ['The price of oil rose from $60 to $90 from 2020 to 2022.'],
      explanation: 'Hai cặp giới từ mốc thời gian chuẩn Writing Task 1 là "between A and B" và "from A to B" (không trộn "between A to B").',
    },
  },

  // 7. Relative Clauses (5)
  {
    idGrammar: 'relative_clauses',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn đại từ quan hệ đúng để hoàn thành câu: "The researcher ___ discovered the vaccine won a global award."',
      options: ['which', 'who', 'whom', 'whose'],
      correct: 1,
      explanation: '"The researcher" chỉ người và đóng vai trò chủ ngữ của động từ "discovered" → dùng "who".',
    },
  },
  {
    idGrammar: 'relative_clauses',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'Students ___ parents encourage reading often develop stronger vocabulary.',
      answer: 'whose',
      acceptedAnswers: ['whose'],
      hint: 'Đại từ quan hệ chỉ sở hữu ("bố mẹ CỦA học sinh").',
      explanation: 'Dùng "whose + danh từ" để diễn tả quan hệ sở hữu ("students whose parents...").',
    },
  },
  {
    idGrammar: 'relative_clauses',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'Air pollution, ___ affects millions of urban residents, requires urgent regulation.',
      answer: 'which',
      acceptedAnswers: ['which'],
      hint: 'Mệnh đề quan hệ không xác định (có dấu phẩy) chỉ sự vật — KHÔNG được dùng "that".',
      explanation: 'Sau dấu phẩy trong mệnh đề quan hệ không xác định chỉ vật, bắt buộc dùng "which", tuyệt đối không dùng "that".',
    },
  },
  {
    idGrammar: 'relative_clauses',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'The main reason why young people move to cities is because they seek better jobs.',
      correct: 'The main reason why young people move to cities is that they seek better jobs.',
      acceptedAnswers: [
        'The main reason why young people move to cities is that they seek better jobs.',
      ],
      hint: 'Sau "The reason why ... is", không lặp nghĩa nguyên nhân bằng "because".',
      explanation: 'Cấu trúc chuẩn học thuật là "The reason (why) ... is that ...", tránh dùng "is because" gây thừa nghĩa.',
    },
  },
  {
    idGrammar: 'relative_clauses',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'I read an insightful article. It explained the impact of remote work.',
      instruction: 'Gộp 2 câu thành 1 câu dùng mệnh đề quan hệ với "which".',
      correct: 'I read an insightful article which explained the impact of remote work.',
      acceptedAnswers: [
        'I read an insightful article which explained the impact of remote work.',
        'I read an insightful article that explained the impact of remote work.',
      ],
      explanation: 'Thay đại từ "It" bằng "which" để nối mệnh đề bổ nghĩa cho danh từ chỉ vật "an insightful article".',
    },
  },

  // 8. Connectors (5)
  {
    idGrammar: 'connectors',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn từ nối đúng ngữ nghĩa: "Electric cars reduce emissions; ___, their batteries remain expensive to recycle."',
      options: ['therefore', 'however', 'moreover', 'consequently'],
      correct: 1,
      explanation: 'Hai vế đối lập nhau (lợi ích giảm khí thải vs. nhược điểm tái chế pin đắt) → dùng trạng từ nối tương phản "however".',
    },
  },
  {
    idGrammar: 'connectors',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'She felt exhausted after the long flight; ___, she went to bed early.',
      answer: 'therefore',
      acceptedAnswers: ['therefore', 'consequently', 'thus', 'hence'],
      hint: 'Từ nối chỉ KẾT QUẢ ("mệt nên đi ngủ sớm", đặt giữa dấu ";" và dấu ",").',
      explanation: 'Quan hệ nguyên nhân – kết quả giữa 2 mệnh đề độc lập dùng "; therefore," hoặc "; consequently,".',
    },
  },
  {
    idGrammar: 'connectors',
    type: 'cloze',
    order: 2,
    content: {
      sentence: '___ the heavy investment in roads, urban traffic remains congested.',
      answer: 'Despite',
      acceptedAnswers: ['Despite', 'despite'],
      hint: 'Giới từ chỉ sự nhượng bộ đứng trước CỤM DANH TỪ ("the heavy investment"), 1 từ.',
      explanation: '"Despite + cụm danh từ" diễn tả sự nhượng bộ (mặc dù). Không dùng "Although" vì phía sau không có động từ chia thì.',
    },
  },
  {
    idGrammar: 'connectors',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'Although the high cost of tuition, many students study abroad.',
      correct: 'Despite the high cost of tuition, many students study abroad.',
      acceptedAnswers: [
        'Despite the high cost of tuition, many students study abroad.',
        'In spite of the high cost of tuition, many students study abroad.',
      ],
      hint: '"the high cost of tuition" là một CỤM DANH TỪ, không phải mệnh đề (S + V).',
      explanation: '"Although" chỉ đi với mệnh đề (S + V). Trước cụm danh từ phải dùng "Despite" hoặc "In spite of".',
    },
  },
  {
    idGrammar: 'connectors',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'Although the weather was severe, the expedition continued.',
      instruction: 'Viết lại câu bắt đầu bằng "Despite the severe weather".',
      correct: 'Despite the severe weather, the expedition continued.',
      acceptedAnswers: ['Despite the severe weather, the expedition continued.'],
      explanation: 'Chuyển mệnh đề "Although the weather was severe" thành cụm danh từ "Despite the severe weather".',
    },
  },

  // 9. Word Forms (5)
  {
    idGrammar: 'word_forms',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn dạng từ đúng: "Rapid technological ___ has transformed modern communication."',
      options: ['develop', 'developed', 'development', 'developing'],
      correct: 2,
      explanation: 'Sau cụm tính từ "Rapid technological" cần một danh từ làm chủ ngữ → "development".',
    },
  },
  {
    idGrammar: 'word_forms',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'The government\'s ___ (decide) to subsidize solar panels was widely praised.',
      answer: 'decision',
      acceptedAnswers: ['decision'],
      hint: 'Danh từ xuất phát từ động từ "decide" (sau sở hữu cách "government\'s").',
      explanation: 'Sau sở hữu cách cần danh từ: động từ "decide" → danh từ "decision".',
    },
  },
  {
    idGrammar: 'word_forms',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'It is ___ (importance) for policymakers to balance growth with sustainability.',
      answer: 'important',
      acceptedAnswers: ['important'],
      hint: 'Cấu trúc "It is + TÍNH TỪ + for sb + to V".',
      explanation: 'Sau "It is" cần tính từ: danh từ "importance" → tính từ "important".',
    },
  },
  {
    idGrammar: 'word_forms',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'The rapid grow of urban populations puts pressure on infrastructure.',
      correct: 'The rapid growth of urban populations puts pressure on infrastructure.',
      acceptedAnswers: [
        'The rapid growth of urban populations puts pressure on infrastructure.',
      ],
      hint: 'Kiểm tra loại từ của "grow" sau "The rapid".',
      explanation: 'Sau mạo từ + tính từ ("The rapid") phải dùng danh từ "growth", không dùng động từ "grow".',
    },
  },
  {
    idGrammar: 'word_forms',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'The factory operates efficiently.',
      instruction: 'Viết lại câu dùng danh từ "efficiency", bắt đầu bằng "The factory operates with".',
      correct: 'The factory operates with efficiency.',
      acceptedAnswers: [
        'The factory operates with efficiency.',
        'The factory operates with high efficiency.',
      ],
      explanation: 'Chuyển trạng từ "efficiently" thành cụm giới từ + danh từ "with efficiency" để đa dạng hóa văn phong học thuật.',
    },
  },

  // 10. Indirect Speech (5)
  {
    idGrammar: 'indirect_speech',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu gián tiếp lùi thì đúng cho câu gốc: He said, "I will submit the essay tomorrow."',
      options: [
        'He said that he will submit the essay the next day.',
        'He said that he would submit the essay the next day.',
        'He said that he submits the essay the next day.',
        'He said that he would submitted the essay the next day.',
      ],
      correct: 1,
      explanation: 'Khi động từ tường thuật ở quá khứ ("said"), "will" lùi thành "would" (+ V nguyên mẫu) và "tomorrow" đổi thành "the next day".',
    },
  },
  {
    idGrammar: 'indirect_speech',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'She told me that she ___ (visit) Kyoto two years earlier.',
      answer: 'had visited',
      acceptedAnswers: ['had visited'],
      hint: 'Câu gián tiếp lùi từ Quá khứ đơn / Hiện tại hoàn thành → Quá khứ hoàn thành.',
      explanation: 'Trong lời nói gián tiếp với động từ "told", sự việc xảy ra trước đó ("two years earlier") lùi về Quá khứ hoàn thành: "had visited".',
    },
  },
  {
    idGrammar: 'indirect_speech',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'The examiner asked me whether I ___ (enjoy) living in my hometown.',
      answer: 'enjoyed',
      acceptedAnswers: ['enjoyed'],
      hint: 'Lùi thì Hiện tại đơn sang Quá khứ đơn sau "asked".',
      explanation: 'Câu hỏi Yes/No gián tiếp dùng "whether/if + S + V (lùi thì)": "enjoyed".',
    },
  },
  {
    idGrammar: 'indirect_speech',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'The professor asked where did the data come from.',
      correct: 'The professor asked where the data came from.',
      acceptedAnswers: ['The professor asked where the data came from.'],
      hint: 'Câu hỏi gián tiếp giữ trật tự câu khẳng định (S + V), không đảo trợ động từ "did".',
      explanation: 'Trong câu hỏi gián tiếp, KHÔNG đảo trợ động từ "did" lên trước chủ ngữ; dùng trật tự "where + S + V2" → "where the data came from".',
    },
  },
  {
    idGrammar: 'indirect_speech',
    type: 'transformation',
    order: 4,
    content: {
      prompt: '"I am preparing for the IELTS exam," Minh said.',
      instruction: 'Chuyển sang câu gián tiếp bắt đầu bằng "Minh said that he".',
      correct: 'Minh said that he was preparing for the IELTS exam.',
      acceptedAnswers: ['Minh said that he was preparing for the IELTS exam.'],
      explanation: 'Lùi thì Hiện tại tiếp diễn ("am preparing") thành Quá khứ tiếp diễn ("was preparing") và đổi đại từ "I" → "he".',
    },
  },

  // 11. Modals (5)
  {
    idGrammar: 'modals',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu dùng động từ khuyết thiếu (Modal verb) đúng ngữ pháp:',
      options: [
        'Governments should to invest in renewable energy.',
        'Governments should invest in renewable energy.',
        'Governments should investing in renewable energy.',
        'Governments should invests in renewable energy.',
      ],
      correct: 1,
      explanation: 'Sau động từ khuyết thiếu ("should", "must", "can", "might") luôn là động từ nguyên mẫu không "to".',
    },
  },
  {
    idGrammar: 'modals',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'Candidates ___ bring a valid passport to the IELTS test center; it is mandatory.',
      answer: 'must',
      acceptedAnswers: ['must', 'have to'],
      hint: 'Động từ khuyết thiếu diễn tả quy định BẮT BUỘC ("mandatory").',
      explanation: 'Với quy định bắt buộc ("mandatory"), dùng "must" (hoặc "have to").',
    },
  },
  {
    idGrammar: 'modals',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'She looks exhausted; she ___ (work) late last night.',
      answer: 'must have worked',
      acceptedAnswers: ['must have worked', 'might have worked', 'may have worked'],
      hint: 'Suy đoán về quá khứ: modal + have + V3.',
      explanation: 'Dùng "must have + V3" (chắc hẳn đã) hoặc "might/may have + V3" (có thể đã) để suy đoán về sự việc trong quá khứ.',
    },
  },
  {
    idGrammar: 'modals',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'Students must not to use mobile phones during the examination.',
      correct: 'Students must not use mobile phones during the examination.',
      acceptedAnswers: [
        'Students must not use mobile phones during the examination.',
        "Students mustn't use mobile phones during the examination.",
      ],
      hint: 'Kiểm tra từ "to" sau "must not".',
      explanation: 'Sau "must not" dùng trực tiếp động từ nguyên mẫu ("use"), không thêm "to".',
    },
  },
  {
    idGrammar: 'modals',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'It is advisable for parents to limit children\'s screen time.',
      instruction: 'Viết lại câu dùng "should", bắt đầu bằng "Parents should".',
      correct: 'Parents should limit children\'s screen time.',
      acceptedAnswers: [
        "Parents should limit children's screen time.",
        "Parents should limit their children's screen time.",
      ],
      explanation: '"It is advisable for sb to V" tương đương với lời khuyên "S + should + V nguyên mẫu".',
    },
  },

  // 12. Reported Speech (5)
  {
    idGrammar: 'reported_speech',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu tường thuật đúng cho câu gốc: The doctor told him, "Exercise regularly."',
      options: [
        'The doctor told him exercise regularly.',
        'The doctor told him to exercise regularly.',
        'The doctor told him exercising regularly.',
        'The doctor told to him exercise regularly.',
      ],
      correct: 1,
      explanation: 'Tường thuật câu mệnh lệnh/khuyên bảo dùng cấu trúc "tell/ask/advise + O + to V": "told him to exercise".',
    },
  },
  {
    idGrammar: 'reported_speech',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'She asked me if I ___ (can) help her review the essay the following day.',
      answer: 'could',
      acceptedAnswers: ['could'],
      hint: 'Lùi thì của "can" trong câu tường thuật quá khứ.',
      explanation: 'Trong câu tường thuật với động từ "asked", "can" lùi thành "could".',
    },
  },
  {
    idGrammar: 'reported_speech',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'The manager promised ___ (improve) working conditions by next quarter.',
      answer: 'to improve',
      acceptedAnswers: ['to improve'],
      hint: 'Động từ tường thuật "promise" đi với "to V" hay "V-ing"?',
      explanation: 'Cấu trúc "promise + to V" (hứa sẽ làm gì) → "to improve".',
    },
  },
  {
    idGrammar: 'reported_speech',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'She suggested to reduce plastic packaging in supermarkets.',
      correct: 'She suggested reducing plastic packaging in supermarkets.',
      acceptedAnswers: [
        'She suggested reducing plastic packaging in supermarkets.',
        'She suggested that supermarkets reduce plastic packaging.',
      ],
      hint: 'Kiểm tra dạng động từ đi sau "suggest" (V-ing, không dùng to V).',
      explanation: 'Động từ "suggest" đi với V-ing ("suggest reducing") hoặc mệnh đề "suggest that + S + V", KHÔNG dùng "suggest to V".',
    },
  },
  {
    idGrammar: 'reported_speech',
    type: 'transformation',
    order: 4,
    content: {
      prompt: '"Don\'t forget to check your spelling," the teacher reminded us.',
      instruction: 'Chuyển sang câu tường thuật bắt đầu bằng "The teacher reminded us".',
      correct: 'The teacher reminded us to check our spelling.',
      acceptedAnswers: [
        'The teacher reminded us to check our spelling.',
        'The teacher reminded us not to forget to check our spelling.',
      ],
      explanation: 'Cấu trúc "remind + O + to V" dùng để tường thuật lời nhắc nhở, đồng thời đổi "your" → "our".',
    },
  },

  // 13. Quantifiers (5)
  {
    idGrammar: 'quantifiers',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn lượng từ đúng đi với danh từ không đếm được "information":',
      options: [
        'There are many information on this website.',
        'There is a large amount of information on this website.',
        'There are a few information on this website.',
        'There is several information on this website.',
      ],
      correct: 1,
      explanation: '"Information" là danh từ không đếm được nên đi với "a large amount of" và động từ số ít "is". ("many", "a few", "several" chỉ dùng với danh từ đếm được số nhiều).',
    },
  },
  {
    idGrammar: 'quantifiers',
    type: 'cloze',
    order: 1,
    content: {
      sentence: '___ (few / little) commuters chose to drive after the congestion charge was introduced.',
      answer: 'Fewer',
      acceptedAnswers: ['Fewer', 'fewer', 'Few', 'few'],
      hint: '"Commuters" là danh từ đếm được số nhiều → chọn họ "few/fewer" (không dùng little/less).',
      explanation: '"Commuters" đếm được số nhiều nên dùng "Few" / "Fewer" (ít / ít hơn).',
    },
  },
  {
    idGrammar: 'quantifiers',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'We have very ___ (little / few) time left to finish Task 2.',
      answer: 'little',
      acceptedAnswers: ['little'],
      hint: '"Time" là danh từ không đếm được.',
      explanation: 'Trước danh từ không đếm được "time", dùng "little" (rất ít, gần như không đủ).',
    },
  },
  {
    idGrammar: 'quantifiers',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'Each of the participants have received a detailed feedback sheet.',
      correct: 'Each of the participants has received a detailed feedback sheet.',
      acceptedAnswers: [
        'Each of the participants has received a detailed feedback sheet.',
      ],
      hint: 'Cấu trúc "Each of + N số nhiều" đi với động từ số ít hay số nhiều?',
      explanation: '"Each of + danh từ số nhiều" luôn đi với động từ chia ở số ít: "has received".',
    },
  },
  {
    idGrammar: 'quantifiers',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'Not many residents support the new landfill project.',
      instruction: 'Viết lại câu ngắn gọn hơn bắt đầu bằng "Few residents".',
      correct: 'Few residents support the new landfill project.',
      acceptedAnswers: ['Few residents support the new landfill project.'],
      explanation: '"Few + N số nhiều" mang nghĩa phủ định ("rất ít, không nhiều") và rất tự nhiên trong IELTS Writing.',
    },
  },

  // 14. Comparisons (5)
  {
    idGrammar: 'comparisons',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu so sánh hơn nhất đúng ngữ pháp:',
      options: [
        'Solar power was the most cheap option in the chart.',
        'Solar power was the cheapest option in the chart.',
        'Solar power was the more cheapest option in the chart.',
        'Solar power was cheapest than coal in the chart.',
      ],
      correct: 1,
      explanation: '"Cheap" là tính từ 1 âm tiết nên so sánh nhất là "the cheapest" (không dùng "most cheap" hay lặp "more cheapest").',
    },
  },
  {
    idGrammar: 'comparisons',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'Public transit is significantly ___ (affordable) than owning a private car.',
      answer: 'more affordable',
      acceptedAnswers: ['more affordable'],
      hint: '"Affordable" là tính từ dài (4 âm tiết) + có "than" → so sánh hơn.',
      explanation: 'Tính từ dài trong cấu trúc so sánh hơn dùng "more + adj + than": "more affordable".',
    },
  },
  {
    idGrammar: 'comparisons',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'The new electric model is not as ___ (noisy) as the older diesel engine.',
      answer: 'noisy',
      acceptedAnswers: ['noisy'],
      hint: 'Cấu trúc so sánh ngang bằng: "(not) as + tính từ nguyên mẫu + as".',
      explanation: 'Giữa "as ... as" luôn dùng tính từ nguyên mẫu ("noisy"), không thêm "-er" hay "more".',
    },
  },
  {
    idGrammar: 'comparisons',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'Air quality in the industrial zone is getting more worse every winter.',
      correct: 'Air quality in the industrial zone is getting worse every winter.',
      acceptedAnswers: [
        'Air quality in the industrial zone is getting worse every winter.',
        'Air quality in the industrial zone is getting much worse every winter.',
      ],
      hint: '"Worse" đã là dạng so sánh hơn bất quy tắc của "bad".',
      explanation: 'Không đặt "more" trước dạng so sánh hơn "worse" (dùng "worse" hoặc nhấn mạnh bằng "much worse").',
    },
  },
  {
    idGrammar: 'comparisons',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'If people exercise more regularly, they become healthier.',
      instruction: 'Viết lại bằng cấu trúc so sánh kép bắt đầu bằng "The more regularly people exercise,".',
      correct: 'The more regularly people exercise, the healthier they become.',
      acceptedAnswers: [
        'The more regularly people exercise, the healthier they become.',
      ],
      explanation: 'Cấu trúc so sánh kép "The + so sánh hơn + S + V, the + so sánh hơn + S + V" giúp nâng điểm GRA rõ rệt.',
    },
  },

  // 15. Cleft Sentences (5)
  {
    idGrammar: 'cleft_sentences',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu chẻ (It-cleft) chuẩn học thuật dùng để nhấn mạnh nguyên nhân:',
      options: [
        'It is lack of funding what delays rural schools.',
        'It is lack of funding that delays rural schools.',
        'It was lack of funding who delays rural schools.',
        'It is lack of funding which delaying rural schools.',
      ],
      correct: 1,
      explanation: 'Cấu trúc câu chẻ chuẩn: "It is/was + thành phần nhấn mạnh + that/who + mệnh đề còn lại". Không dùng "what" trong It-cleft.',
    },
  },
  {
    idGrammar: 'cleft_sentences',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'It was the rapid rise in rent ___ forced small shops to relocate.',
      answer: 'that',
      acceptedAnswers: ['that', 'which'],
      hint: 'Từ nối chuẩn trong cấu trúc câu chẻ "It was + N + ___ + V".',
      explanation: 'Cấu trúc It-cleft dùng "that" (hoặc "who" cho người) sau thành phần được nhấn mạnh.',
    },
  },
  {
    idGrammar: 'cleft_sentences',
    type: 'cloze',
    order: 2,
    content: {
      sentence: '___ students need most before the exam is consistent daily practice.',
      answer: 'What',
      acceptedAnswers: ['What', 'what'],
      hint: 'Câu chẻ Wh-cleft (Pseudo-cleft): "___ + S + V + is/was + ...".',
      explanation: 'Câu chẻ Wh-cleft mở đầu bằng "What" ("Điều mà học sinh cần nhất là...").',
    },
  },
  {
    idGrammar: 'cleft_sentences',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'What motivates most employees are fair wages and career growth.',
      correct: 'What motivates most employees is fair wages and career growth.',
      acceptedAnswers: [
        'What motivates most employees is fair wages and career growth.',
      ],
      hint: 'Mệnh đề danh ngữ "What motivates most employees" được xem là chủ ngữ số ít.',
      explanation: 'Trong câu chẻ Wh-cleft, mệnh đề "What + V..." thường đi với động từ số ít "is" khi nhấn mạnh một tập hợp yếu tố chung.',
    },
  },
  {
    idGrammar: 'cleft_sentences',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'The government introduced the green tax in 2021.',
      instruction: 'Nhấn mạnh chủ ngữ "the government" bằng câu chẻ bắt đầu bằng "It was".',
      correct: 'It was the government that introduced the green tax in 2021.',
      acceptedAnswers: [
        'It was the government that introduced the green tax in 2021.',
        'It was the government who introduced the green tax in 2021.',
      ],
      explanation: 'Đưa "the government" vào giữa "It was ... that/who ..." để nhấn mạnh tác nhân hành động.',
    },
  },

  // 16. Inversion (5)
  {
    idGrammar: 'inversion',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu đảo ngữ đúng ngữ pháp:',
      options: [
        'Not only the policy reduces waste, but it also saves money.',
        'Not only does the policy reduce waste, but it also saves money.',
        'Not only reduces the policy waste, but it also saves money.',
        'Not only did the policy reduces waste, but it also saves money.',
      ],
      correct: 1,
      explanation: 'Khi đặt "Not only" đầu câu, phải đảo trợ động từ lên trước chủ ngữ: "Not only + does + S + V nguyên mẫu".',
    },
  },
  {
    idGrammar: 'inversion',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'Rarely ___ (have / I) encountered such a well-structured argument.',
      answer: 'have I',
      acceptedAnswers: ['have I'],
      hint: 'Đảo ngữ sau trạng từ phủ định "Rarely": trợ động từ + chủ ngữ.',
      explanation: 'Sau "Rarely" ở đầu câu, đảo trợ động từ "have" lên trước chủ ngữ "I": "Rarely have I encountered...".',
    },
  },
  {
    idGrammar: 'inversion',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'No ___ had the policy been announced than public protests began.',
      answer: 'sooner',
      acceptedAnswers: ['sooner'],
      hint: 'Cấu trúc đảo ngữ cố định đi với "than": "No ___ + had + S + V3 + than...".',
      explanation: 'Cặp cấu trúc cố định: "No sooner ... than" (vừa mới ... thì đã).',
    },
  },
  {
    idGrammar: 'inversion',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'Never before the city has experienced such extreme heatwaves.',
      correct: 'Never before has the city experienced such extreme heatwaves.',
      acceptedAnswers: [
        'Never before has the city experienced such extreme heatwaves.',
      ],
      hint: 'Đảo trợ động từ "has" lên trước chủ ngữ "the city" sau "Never before".',
      explanation: 'Khi trạng từ phủ định "Never before" đứng đầu câu, bắt buộc đảo trợ động từ "has" lên trước chủ ngữ.',
    },
  },
  {
    idGrammar: 'inversion',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'We only realized the severity of the drought after the harvest failed.',
      instruction: 'Viết lại câu đảo ngữ bắt đầu bằng "Only after the harvest failed".',
      correct: 'Only after the harvest failed did we realize the severity of the drought.',
      acceptedAnswers: [
        'Only after the harvest failed did we realize the severity of the drought.',
        'Only after the harvest failed did we realise the severity of the drought.',
      ],
      explanation: 'Với "Only after + mệnh đề", phần đảo ngữ nằm ở MỆNH ĐỀ CHÍNH phía sau: "did we realize".',
    },
  },

  // 17. Ellipsis (5)
  {
    idGrammar: 'ellipsis',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu dùng tỉnh lược (Ellipsis) tự nhiên và đúng ngữ pháp:',
      options: [
        'She passed the speaking test, and so did her brother.',
        'She passed the speaking test, and so passed her brother.',
        'She passed the speaking test, and neither did her brother.',
        'She passed the speaking test, and so her brother did.',
      ],
      correct: 0,
      explanation: 'Để đồng tình với mệnh đề khẳng định ở quá khứ đơn, dùng "so + did + chủ ngữ" thay vì lặp lại động từ "passed".',
    },
  },
  {
    idGrammar: 'ellipsis',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'I have never visited Antarctica, and ___ has my colleague.',
      answer: 'neither',
      acceptedAnswers: ['neither', 'nor'],
      hint: 'Từ nối đồng tình với vế phủ định ("never"): ___ + trợ động từ + S.',
      explanation: 'Với mệnh đề trước mang nghĩa phủ định ("never"), dùng "neither/nor + has + S" để tránh lặp lại động từ.',
    },
  },
  {
    idGrammar: 'ellipsis',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'Some commuters prefer cycling to work, while others prefer ___ (take) the train.',
      answer: 'taking',
      acceptedAnswers: ['taking', 'to take'],
      hint: 'Chú ý cấu trúc song song với "cycling" ở vế đầu.',
      explanation: 'Giữ cấu trúc song song "prefer cycling ... while others prefer taking" (hoặc "to take") giúp câu cô đọng, mạch lạc.',
    },
  },
  {
    idGrammar: 'ellipsis',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'She can speak French fluently, and so cannot her sister.',
      correct: 'She can speak French fluently, but her sister cannot.',
      acceptedAnswers: [
        'She can speak French fluently, but her sister cannot.',
        "She can speak French fluently, but her sister can't.",
      ],
      hint: 'Hai vế trái ngược nhau (có thể vs. không thể) nên dùng "but", không dùng "and so".',
      explanation: '"So + aux + S" chỉ dùng khi đồng tình khẳng định; khi đối lập phải dùng "but + S + aux phủ định".',
    },
  },
  {
    idGrammar: 'ellipsis',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'Students can submit the assignment online, or students can submit the assignment in person.',
      instruction: 'Rút gọn câu bằng phép tỉnh lược (bỏ phần lặp "students can submit the assignment").',
      correct: 'Students can submit the assignment online or in person.',
      acceptedAnswers: [
        'Students can submit the assignment online or in person.',
        'Students can submit the assignment either online or in person.',
      ],
      explanation: 'Tỉnh lược chủ ngữ và động từ lặp lại sau "or" giúp câu văn gọn gàng, đạt điểm Coherence & Cohesion cao hơn.',
    },
  },

  // 18. Subjunctive (5)
  {
    idGrammar: 'subjunctive',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu giả định (Subjunctive) chuẩn IELTS Writing Task 2:',
      options: [
        'It is essential that every citizen protects the environment.',
        'It is essential that every citizen protect the environment.',
        'It is essential that every citizen protecting the environment.',
        'It is essential that every citizen to protect the environment.',
      ],
      correct: 1,
      explanation: 'Sau "It is essential / vital / imperative that + S", dùng động từ nguyên mẫu không chia ("protect") bất kể chủ ngữ số ít.',
    },
  },
  {
    idGrammar: 'subjunctive',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'The committee recommended that the new curriculum ___ (be) piloted in five schools first.',
      answer: 'be',
      acceptedAnswers: ['be', 'should be'],
      hint: 'Bị động thức giả định sau "recommend that": (should) + be + V3.',
      explanation: 'Sau "recommend that + S", dùng nguyên mẫu "be" (hoặc "should be"), không chia "is/was".',
    },
  },
  {
    idGrammar: 'subjunctive',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'If only the city ___ (invest) in flood barriers ten years ago.',
      answer: 'had invested',
      acceptedAnswers: ['had invested'],
      hint: 'Ước muốn trái với QUÁ KHỨ ("ten years ago") → If only + Quá khứ hoàn thành.',
      explanation: 'Cấu trúc "If only + S + had + V3" diễn tả sự tiếc nuối về một việc trong quá khứ.',
    },
  },
  {
    idGrammar: 'subjunctive',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'Experts insist that the company reduces its carbon footprint immediately.',
      correct: 'Experts insist that the company reduce its carbon footprint immediately.',
      acceptedAnswers: [
        'Experts insist that the company reduce its carbon footprint immediately.',
        'Experts insist that the company should reduce its carbon footprint immediately.',
      ],
      hint: 'Sau "insist that + S", động từ để dạng nguyên mẫu không thêm "-s".',
      explanation: 'Thức giả định sau "insist that" dùng động từ nguyên mẫu "reduce" (hoặc "should reduce"), không chia "reduces".',
    },
  },
  {
    idGrammar: 'subjunctive',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'The government needs to regulate artificial intelligence strictly.',
      instruction: 'Viết lại câu dùng thức giả định bắt đầu bằng "It is vital that the government".',
      correct: 'It is vital that the government regulate artificial intelligence strictly.',
      acceptedAnswers: [
        'It is vital that the government regulate artificial intelligence strictly.',
        'It is vital that the government should regulate artificial intelligence strictly.',
      ],
      explanation: 'Cấu trúc "It is vital that + S + V nguyên mẫu" rất trang trọng và ăn điểm cao trong câu kết bài Task 2.',
    },
  },

  // 19. Causative Passive (5)
  {
    idGrammar: 'causal_passive',
    type: 'multiple_choice',
    order: 0,
    content: {
      question: 'Chọn câu bị động sai khiến (Causative passive) đúng ngữ pháp:',
      options: [
        'We had our solar panels install last week.',
        'We had our solar panels installing last week.',
        'We had our solar panels installed last week.',
        'We had installed our solar panels by last week.',
      ],
      correct: 2,
      explanation: 'Cấu trúc bị động sai khiến: "have/get + tân ngữ (vật) + V3" (thuê/nhờ ai làm gì cho mình).',
    },
  },
  {
    idGrammar: 'causal_passive',
    type: 'cloze',
    order: 1,
    content: {
      sentence: 'Before moving in, they had the entire apartment ___ (repaint) by professionals.',
      answer: 'repainted',
      acceptedAnswers: ['repainted'],
      hint: 'Cấu trúc "have + something + V3".',
      explanation: 'Sau "had + tân ngữ chỉ vật (the entire apartment)", dùng phân từ 2 ("repainted").',
    },
  },
  {
    idGrammar: 'causal_passive',
    type: 'cloze',
    order: 2,
    content: {
      sentence: 'You should get your eyesight ___ (check) at least once a year.',
      answer: 'checked',
      acceptedAnswers: ['checked'],
      hint: 'Cấu trúc "get + something + V3".',
      explanation: 'Cấu trúc "get + something + V3" diễn tả việc nhờ chuyên gia kiểm tra/sửa chữa: "checked".',
    },
  },
  {
    idGrammar: 'causal_passive',
    type: 'error_correction',
    order: 3,
    content: {
      wrong: 'She had her laptop repairing at the service center yesterday.',
      correct: 'She had her laptop repaired at the service center yesterday.',
      acceptedAnswers: [
        'She had her laptop repaired at the service center yesterday.',
      ],
      hint: 'Kiểm tra dạng động từ "repairing" trong cấu trúc "have + vật + V3".',
      explanation: '"Her laptop" chịu tác động (được sửa) nên phải dùng phân từ 2 "repaired", không dùng V-ing.',
    },
  },
  {
    idGrammar: 'causal_passive',
    type: 'transformation',
    order: 4,
    content: {
      prompt: 'A mechanic serviced my car yesterday.',
      instruction: 'Viết lại bằng cấu trúc bị động sai khiến bắt đầu bằng "I had my car".',
      correct: 'I had my car serviced yesterday.',
      acceptedAnswers: [
        'I had my car serviced yesterday.',
        'I had my car serviced by a mechanic yesterday.',
      ],
      explanation: 'Dùng "I had my car serviced yesterday" (have + O + V3) để nhấn mạnh việc nhờ thợ bảo dưỡng xe.',
    },
  },
];
