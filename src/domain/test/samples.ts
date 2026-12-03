import type { TestDefinition } from '@/domain/test/schema';

export interface TestSample {
  key: 'basic' | 'multiple' | 'all-types' | 'ugc-net';
  name: string;
  description: string;
  definition: TestDefinition;
  json: string;
}

const option = (id: string, text: string) => ({ id, text });
const item = (id: string, text: string) => ({ id, text });

const basic: TestDefinition = {
  schemaVersion: '1.0',
  id: 'sample-basic',
  version: 1,
  title: 'Quick Start — One Question',
  description: 'The smallest complete test file. Use it to check that import, timing, and scoring work on this device.',
  category: 'Sample',
  subject: 'General',
  difficulty: 'easy',
  durationSeconds: 300,
  passingMarks: 0,
  totalMarks: 2,
  negativeMarking: { enabled: false, marks: 0 },
  shuffleQuestions: false,
  shuffleOptions: false,
  scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
  language: 'en',
  tags: ['sample', 'basic'],
  instructions: 'Choose one answer, then submit before the timer ends.',
  sections: [
    {
      id: 'basics',
      title: 'Basics',
      questions: [
        {
          id: 'basic-q1',
          type: 'single_choice',
          prompt: 'Which planet is known as the Red Planet?',
          explanation: 'Iron oxide on the surface gives Mars its reddish appearance.',
          marks: 2,
          tags: ['science'],
          options: [option('a', 'Venus'), option('b', 'Mars'), option('c', 'Jupiter')],
          correctOptionId: 'b',
        },
      ],
    },
  ],
};

const multiple: TestDefinition = {
  schemaVersion: '1.0',
  id: 'sample-multiple',
  version: 1,
  title: 'Practice Set — Multiple Questions',
  description: 'A short multi-question paper with single choice, multiple choice, and true/false items.',
  category: 'Sample',
  subject: 'General Knowledge',
  difficulty: 'easy',
  durationSeconds: 600,
  passingMarks: 3,
  totalMarks: 8,
  negativeMarking: { enabled: false, marks: 0 },
  shuffleQuestions: false,
  shuffleOptions: false,
  scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
  language: 'en',
  tags: ['sample', 'practice'],
  sections: [
    {
      id: 'mixed',
      title: 'Mixed practice',
      questions: [
        {
          id: 'multi-q1',
          type: 'single_choice',
          prompt: 'What is the capital of India?',
          marks: 2,
          tags: ['civics'],
          options: [option('a', 'Mumbai'), option('b', 'New Delhi'), option('c', 'Kolkata')],
          correctOptionId: 'b',
        },
        {
          id: 'multi-q2',
          type: 'multiple_choice',
          prompt: 'Select every even number.',
          marks: 2,
          tags: ['mathematics'],
          options: [option('a', '2'), option('b', '3'), option('c', '4'), option('d', '5')],
          correctOptionIds: ['a', 'c'],
        },
        {
          id: 'multi-q3',
          type: 'true_false',
          prompt: 'Water boils at 100°C at standard sea-level pressure.',
          marks: 2,
          tags: ['science'],
          correctAnswer: true,
        },
        {
          id: 'multi-q4',
          type: 'single_choice',
          prompt: 'Which gas do plants absorb during photosynthesis?',
          marks: 2,
          tags: ['science'],
          options: [option('a', 'Oxygen'), option('b', 'Carbon dioxide'), option('c', 'Nitrogen')],
          correctOptionId: 'b',
        },
      ],
    },
  ],
};

const allTypes: TestDefinition = {
  schemaVersion: '1.0',
  id: 'sample-all-types',
  version: 1,
  title: 'All Six Question Types',
  description: 'Every renderer and scoring rule in one paper: single, multiple, true/false, assertion–reason, matching, and ordering.',
  category: 'Sample',
  subject: 'Reasoning',
  difficulty: 'medium',
  durationSeconds: 1_200,
  passingMarks: 5,
  totalMarks: 12,
  negativeMarking: { enabled: false, marks: 0 },
  shuffleQuestions: false,
  shuffleOptions: false,
  scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0 },
  language: 'en',
  tags: ['sample', 'all-types'],
  sections: [
    {
      id: 'renderers',
      title: 'Question renderers',
      questions: [
        {
          id: 'types-q1',
          type: 'single_choice',
          prompt: 'Which option is a primary colour?',
          marks: 2,
          tags: ['art'],
          options: [option('a', 'Green'), option('b', 'Orange'), option('c', 'Blue')],
          correctOptionId: 'c',
        },
        {
          id: 'types-q2',
          type: 'multiple_choice',
          prompt: 'Select the prime numbers.',
          marks: 2,
          tags: ['mathematics'],
          options: [option('a', '2'), option('b', '4'), option('c', '5'), option('d', '9')],
          correctOptionIds: ['a', 'c'],
        },
        {
          id: 'types-q3',
          type: 'true_false',
          prompt: 'The Sun rises in the east.',
          marks: 2,
          tags: ['science'],
          correctAnswer: true,
        },
        {
          id: 'types-q4',
          type: 'assertion_reason',
          prompt: 'Choose the correct relationship between the assertion and the reason.',
          assertion: 'Ice floats on water.',
          reason: 'Ice is less dense than liquid water.',
          marks: 2,
          tags: ['science'],
          options: [
            option('a', 'Both are true and the reason explains the assertion'),
            option('b', 'Both are true but the reason does not explain the assertion'),
            option('c', 'The assertion is true but the reason is false'),
            option('d', 'The assertion is false but the reason is true'),
          ],
          correctOptionId: 'a',
        },
        {
          id: 'types-q5',
          type: 'match_the_following',
          prompt: 'Match each country with its capital.',
          marks: 2,
          tags: ['geography'],
          leftItems: [item('l1', 'India'), item('l2', 'Japan'), item('l3', 'France')],
          rightItems: [item('r1', 'New Delhi'), item('r2', 'Tokyo'), item('r3', 'Paris')],
          correctPairs: [
            { leftId: 'l1', rightId: 'r1' },
            { leftId: 'l2', rightId: 'r2' },
            { leftId: 'l3', rightId: 'r3' },
          ],
        },
        {
          id: 'types-q6',
          type: 'ordering',
          prompt: 'Arrange the steps of the water cycle in order.',
          marks: 2,
          tags: ['science'],
          items: [
            item('o1', 'Evaporation'),
            item('o2', 'Condensation'),
            item('o3', 'Precipitation'),
            item('o4', 'Collection'),
          ],
          correctOrder: ['o1', 'o2', 'o3', 'o4'],
        },
      ],
    },
  ],
};

const ugcNet: TestDefinition = {
  schemaVersion: '1.0',
  id: 'sample-ugc-net',
  version: 1,
  title: 'UGC NET Paper I — Practice',
  description: 'A short UGC NET Paper I style set covering teaching aptitude, research methods, ICT, and logical reasoning.',
  category: 'UGC NET',
  subject: 'Teaching and Research Aptitude',
  difficulty: 'medium',
  durationSeconds: 1_800,
  passingMarks: 6,
  totalMarks: 12,
  negativeMarking: { enabled: true, marks: 0.5 },
  shuffleQuestions: false,
  shuffleOptions: false,
  scoring: { mode: 'all_or_nothing', wrongOptionPenalty: 0.25 },
  language: 'bilingual',
  tags: ['ugc-net', 'paper-1', 'sample'],
  instructions: 'This is a practice set, not an official UGC NET paper. Negative marking is enabled for demonstration.',
  sections: [
    {
      id: 'paper-one',
      title: 'Paper I practice',
      questions: [
        {
          id: 'net-q1',
          type: 'single_choice',
          prompt: 'Which of the following is a learner-centred teaching approach?',
          marks: 2,
          tags: ['teaching-aptitude'],
          options: [
            option('a', 'Lecture-only instruction'),
            option('b', 'Inquiry-based learning'),
            option('c', 'Rote memorisation'),
            option('d', 'Silent reading without feedback'),
          ],
          correctOptionId: 'b',
        },
        {
          id: 'net-q2',
          type: 'single_choice',
          prompt: 'A hypothesis in research is best described as:',
          marks: 2,
          tags: ['research-methods'],
          options: [
            option('a', 'A proven conclusion'),
            option('b', 'A testable tentative statement'),
            option('c', 'A random observation'),
            option('d', 'A list of references'),
          ],
          correctOptionId: 'b',
        },
        {
          id: 'net-q3',
          type: 'multiple_choice',
          prompt: 'Which of these are examples of ICT tools used in teaching?',
          marks: 2,
          tags: ['ict'],
          options: [
            option('a', 'Learning management system'),
            option('b', 'Interactive whiteboard'),
            option('c', 'Chalkboard only'),
            option('d', 'Online quiz platform'),
          ],
          correctOptionIds: ['a', 'b', 'd'],
        },
        {
          id: 'net-q4',
          type: 'assertion_reason',
          prompt: 'Choose the correct option about the two statements.',
          assertion: 'Formative assessment improves learning.',
          reason: 'It provides feedback while teaching is still in progress.',
          marks: 2,
          tags: ['evaluation'],
          options: [
            option('a', 'Both are true and the reason explains the assertion'),
            option('b', 'Both are true but the reason does not explain the assertion'),
            option('c', 'The assertion is true but the reason is false'),
            option('d', 'The assertion is false but the reason is true'),
          ],
          correctOptionId: 'a',
        },
        {
          id: 'net-q5',
          type: 'match_the_following',
          prompt: 'Match each research term with its meaning.',
          marks: 2,
          tags: ['research-methods'],
          leftItems: [item('l1', 'Validity'), item('l2', 'Reliability'), item('l3', 'Sampling')],
          rightItems: [
            item('r1', 'Consistency of measurement'),
            item('r2', 'Selecting a representative subset'),
            item('r3', 'Measuring what is intended'),
          ],
          correctPairs: [
            { leftId: 'l1', rightId: 'r3' },
            { leftId: 'l2', rightId: 'r1' },
            { leftId: 'l3', rightId: 'r2' },
          ],
        },
        {
          id: 'net-q6',
          type: 'true_false',
          prompt: 'A random sample always guarantees that the sample is representative.',
          marks: 2,
          tags: ['research-methods'],
          correctAnswer: false,
        },
      ],
    },
  ],
};

function sample(
  key: TestSample['key'],
  name: string,
  description: string,
  definition: TestDefinition,
): TestSample {
  return {
    key,
    name,
    description,
    definition,
    json: `${JSON.stringify(definition, null, 2)}\n`,
  };
}

export const testSamples: readonly TestSample[] = [
  sample('basic', 'Basic', 'One question, ideal for a first import.', basic),
  sample('multiple', 'Multiple questions', 'Four questions with mixed response types.', multiple),
  sample('all-types', 'All six types', 'Every renderer, including matching and ordering.', allTypes),
  sample('ugc-net', 'UGC NET style', 'Paper I practice with negative marking.', ugcNet),
];
