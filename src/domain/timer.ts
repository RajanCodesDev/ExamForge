export function createDeadlineIso(nowMs: number, durationSeconds: number): string {
  return new Date(nowMs + durationSeconds * 1_000).toISOString();
}

export function remainingMs(deadlineAt: string, nowMs: number = Date.now()): number {
  const deadline = Date.parse(deadlineAt);
  if (Number.isNaN(deadline)) {
    throw new Error(`Invalid deadline: ${deadlineAt}`);
  }
  return Math.max(0, deadline - nowMs);
}

export function isExpired(deadlineAt: string, nowMs: number = Date.now()): boolean {
  return remainingMs(deadlineAt, nowMs) === 0;
}

export function elapsedSeconds(startedAt: string, endMs: number = Date.now()): number {
  const started = Date.parse(startedAt);
  if (Number.isNaN(started)) {
    throw new Error(`Invalid start time: ${startedAt}`);
  }
  return Math.max(0, Math.floor((endMs - started) / 1_000));
}

/** Clamp actual elapsed time to the allotted duration for result records. */
export function timeTakenSeconds(
  startedAt: string,
  durationSeconds: number,
  submittedAtMs: number = Date.now(),
  pausedSeconds: number = 0,
): number {
  const activeSeconds = elapsedSeconds(startedAt, submittedAtMs) - Math.max(0, Math.floor(pausedSeconds));
  return Math.min(durationSeconds, Math.max(0, activeSeconds));
}

/**
 * Remaining time frozen at the pause instant. A paused exam keeps the same value no
 * matter how long the app stays closed; resume shifts the stored deadline instead.
 */
export function pausedRemainingMs(
  deadlineAt: string,
  pausedAt: string,
  nowMs: number = Date.now(),
): number {
  const frozenAt = Date.parse(pausedAt);
  if (Number.isNaN(frozenAt)) {
    throw new Error(`Invalid pause time: ${pausedAt}`);
  }
  return remainingMs(deadlineAt, Math.min(nowMs, frozenAt));
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3_600);
  const minutes = Math.floor((safe % 3_600) / 60);
  const seconds = safe % 60;
  const pad = (value: number) => value.toString().padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

export function formatClockFromMs(ms: number): string {
  return formatClock(Math.ceil(ms / 1_000));
}

export interface TimerSnapshot {
  deadlineAt: string;
  durationSeconds: number;
  remainingMs: number;
  remainingSeconds: number;
  isExpired: boolean;
}

export function getTimerSnapshot(
  deadlineAt: string,
  durationSeconds: number,
  nowMs: number = Date.now(),
): TimerSnapshot {
  const remaining = remainingMs(deadlineAt, nowMs);
  return {
    deadlineAt,
    durationSeconds,
    remainingMs: remaining,
    remainingSeconds: Math.ceil(remaining / 1_000),
    isExpired: remaining === 0,
  };
}
