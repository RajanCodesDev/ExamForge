import type { AttemptHistoryItem } from '@/domain/entities';

export interface CurrentAttemptRef {
  attemptId: string;
  testId: string;
  submittedAt: string;
}

/**
 * Finds the latest submitted attempt on the same test that finished before the
 * current one. In-progress, other-test, and newer attempts are ignored.
 */
export function findPreviousAttempt(
  history: readonly AttemptHistoryItem[],
  current: CurrentAttemptRef,
): AttemptHistoryItem | null {
  const currentTime = Date.parse(current.submittedAt);
  let best: AttemptHistoryItem | null = null;
  let bestTime = Number.NEGATIVE_INFINITY;

  for (const item of history) {
    if (item.attemptId === current.attemptId) continue;
    if (item.testId !== current.testId) continue;
    if (item.status !== 'submitted') continue;
    if (item.percentage === null || item.submittedAt === null) continue;

    const submittedTime = Date.parse(item.submittedAt);
    if (!Number.isFinite(submittedTime)) continue;
    if (Number.isFinite(currentTime) && submittedTime >= currentTime) continue;

    if (submittedTime > bestTime) {
      best = item;
      bestTime = submittedTime;
    }
  }

  return best;
}
