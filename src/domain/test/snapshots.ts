import type { Question, TestDefinition } from '@/domain/test/schema';
import { resolveScoring } from '@/domain/questions';
import type { QuestionSnapshot } from '@/domain/questions/shared';

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    const current = result[index];
    const swap = result[swapIndex];
    if (current === undefined || swap === undefined) continue;
    result[index] = swap;
    result[swapIndex] = current;
  }
  return result;
}

function shuffleOptions(question: Question, random: () => number): Question {
  if (question.type === 'single_choice' || question.type === 'multiple_choice') {
    return { ...question, options: shuffle(question.options, random) };
  }
  if (question.type === 'match_the_following') {
    return { ...question, rightItems: shuffle(question.rightItems, random) };
  }
  return question;
}

/**
 * Creates the immutable per-attempt view of the test. Display order and option order are
 * baked into the snapshot so review always matches what the candidate saw.
 */
export function buildQuestionSnapshots(
  test: TestDefinition,
  random: () => number = Math.random,
): QuestionSnapshot[] {
  const snapshots: QuestionSnapshot[] = [];
  let position = 0;

  test.sections.forEach((section) => {
    const questions = test.shuffleQuestions ? shuffle(section.questions, random) : section.questions;
    questions.forEach((sourceQuestion) => {
      const question = test.shuffleOptions ? shuffleOptions(sourceQuestion, random) : sourceQuestion;
      const scoring = resolveScoring(question, test.scoring);
      const negativeMarks =
        question.negativeMarks ?? (test.negativeMarking.enabled ? test.negativeMarking.marks : 0);

      snapshots.push({
        ...question,
        sectionId: section.id,
        sectionTitle: section.title,
        position,
        resolvedNegativeMarks: negativeMarks,
        resolvedScoring: scoring,
      });
      position += 1;
    });
  });

  return snapshots;
}

export function findSnapshot(
  snapshots: readonly QuestionSnapshot[],
  questionId: string,
): QuestionSnapshot | undefined {
  return snapshots.find((snapshot) => snapshot.id === questionId);
}
