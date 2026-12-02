import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { QuestionSnapshot } from '@/domain/questions/shared';

function samplePath(name: 'general' | 'technical'): string {
  return path.resolve(
    process.cwd(),
    name === 'general'
      ? 'public/samples/sample-general-knowledge.json'
      : 'public/samples/sample-technical.json',
  );
}

export function readSample(name: 'general' | 'technical'): unknown {
  return JSON.parse(readFileSync(samplePath(name), 'utf8')) as unknown;
}

export function readSampleText(name: 'general' | 'technical'): string {
  return readFileSync(samplePath(name), 'utf8');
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
