import { readFileSync } from 'node:fs';
import type { QuestionSnapshot } from '@/domain/questions/shared';

export function readSample(name: 'general' | 'technical'): unknown {
  const file =
    name === 'general'
      ? new URL('../../public/samples/sample-general-knowledge.json', import.meta.url)
      : new URL('../../public/samples/sample-technical.json', import.meta.url);
  return JSON.parse(readFileSync(file, 'utf8')) as unknown;
}

export function readSampleText(name: 'general' | 'technical'): string {
  const file =
    name === 'general'
      ? new URL('../../public/samples/sample-general-knowledge.json', import.meta.url)
      : new URL('../../public/samples/sample-technical.json', import.meta.url);
  return readFileSync(file, 'utf8');
}

export function correctResponse(question: QuestionSnapshot): unknown {
  switch (question.type) {
    case 'single_choice':
    case 'assertion_reason':
      return { optionId: question.correctOptionId };
    case 'multiple_choice':
      return { optionIds: [...question.correctOptionIds] };
    case 'true_false':
      return { value: question.correctAnswer };
    case 'match_the_following':
      return {
        pairs: Object.fromEntries(
          question.correctPairs.map((pair) => [pair.leftId, pair.rightId]),
        ),
      };
    case 'ordering':
      return { order: [...question.correctOrder] };
    default: {
      const exhaustive: never = question;
      throw new Error(`Unsupported question type: ${JSON.stringify(exhaustive)}`);
    }
  }
}
