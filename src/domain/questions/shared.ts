import type { Question, ScoringRule } from '@/domain/test/schema';

export type AnswerStatus = 'correct' | 'incorrect' | 'unanswered';

export interface ScoreOutcome {
  status: AnswerStatus;
  marksAwarded: number;
  isPartial: boolean;
}

export type SingleChoiceResponse = { optionId: string };
export type MultipleChoiceResponse = { optionIds: string[] };
export type TrueFalseResponse = { value: boolean };
export type AssertionReasonResponse = { optionId: string };
export type MatchResponse = { pairs: Record<string, string> };
export type OrderingResponse = { order: string[] };

export type QuestionResponse =
  | SingleChoiceResponse
  | MultipleChoiceResponse
  | TrueFalseResponse
  | AssertionReasonResponse
  | MatchResponse
  | OrderingResponse
  | null;

export interface QuestionSnapshotBase {
  sectionId: string;
  sectionTitle: string;
  position: number;
  resolvedNegativeMarks: number;
  resolvedScoring: ScoringRule;
}

export type QuestionSnapshot = Question & QuestionSnapshotBase;

export function roundMarks(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)];
}

export function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((value) => setB.has(value));
}

/** Marks deducted for a fully wrong all-or-nothing answer. Never below zero. */
export function negativeAward(negativeMarks: number): number {
  return -Math.abs(negativeMarks);
}

export function partialAward(
  correctUnits: number,
  wrongUnits: number,
  totalUnits: number,
  marks: number,
  wrongOptionPenalty: number,
): number {
  if (totalUnits <= 0) return 0;
  const raw = (marks / totalUnits) * (correctUnits - wrongUnits * wrongOptionPenalty);
  return roundMarks(Math.min(marks, Math.max(0, raw)));
}

export function hasAnyAnswer(response: unknown): boolean {
  if (response === null || response === undefined) return false;
  if (typeof response === 'string') return response.trim().length > 0;
  if (Array.isArray(response)) return response.length > 0;
  if (isRecord(response)) {
    if (Array.isArray(response.optionIds)) return response.optionIds.length > 0;
    if (Array.isArray(response.order)) return response.order.length > 0;
    if (isRecord(response.pairs)) return Object.keys(response.pairs).length > 0;
    if (typeof response.optionId === 'string') return response.optionId.length > 0;
    if (typeof response.value === 'boolean') return true;
  }
  return false;
}
