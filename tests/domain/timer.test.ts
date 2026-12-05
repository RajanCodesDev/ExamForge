import { describe, expect, it } from 'vitest';
import {
  createDeadlineIso,
  elapsedSeconds,
  formatClock,
  formatClockFromMs,
  getTimerSnapshot,
  isExpired,
  pausedRemainingMs,
  remainingMs,
  timeTakenSeconds,
} from '@/domain/timer';

const START = Date.parse('2026-12-03T10:00:00.000Z');

function iso(offsetMs: number): string {
  return new Date(START + offsetMs).toISOString();
}

describe('deadline-derived timer', () => {
  it('creates a deadline from the start instant and duration', () => {
    expect(createDeadlineIso(Date.parse('1970-01-01T00:00:00.000Z'), 60)).toBe(
      '1970-01-01T00:01:00.000Z',
    );
    expect(createDeadlineIso(START, 15 * 60)).toBe('2026-12-03T10:15:00.000Z');
  });

  it('derives the exact remaining time without ever going negative', () => {
    const deadline = iso(60_000);
    expect(remainingMs(deadline, START)).toBe(60_000);
    expect(remainingMs(deadline, START + 59_999)).toBe(1);
    expect(remainingMs(deadline, START + 60_000)).toBe(0);
    expect(remainingMs(deadline, START + 600_000)).toBe(0);
  });

  it('treats the deadline instant as expired but one millisecond before as live', () => {
    const deadline = iso(1_000);
    expect(isExpired(deadline, START + 999)).toBe(false);
    expect(isExpired(deadline, START + 1_000)).toBe(true);
    expect(isExpired(deadline, START + 999_999)).toBe(true);
  });

  it('rejects unparseable timestamps instead of silently resetting a timer', () => {
    expect(() => remainingMs('not-a-date', START)).toThrow(/invalid deadline/i);
    expect(() => elapsedSeconds('not-a-date', START)).toThrow(/invalid start time/i);
  });

  it('clamps elapsed and recorded time to the allotted duration', () => {
    expect(elapsedSeconds(iso(0), START + 5_900)).toBe(5);
    expect(elapsedSeconds(iso(0), START - 10_000)).toBe(0);
    expect(elapsedSeconds(iso(0), START + 30_000)).toBe(30);
    expect(timeTakenSeconds(iso(0), 600, START + 30_000)).toBe(30);
    expect(timeTakenSeconds(iso(0), 600, START + 3_600_000)).toBe(600);
    expect(timeTakenSeconds(iso(0), 600, START - 1)).toBe(0);
    expect(timeTakenSeconds(iso(0), 600, START + 300_000, 120)).toBe(180);
    expect(timeTakenSeconds(iso(0), 600, START + 300_000, 900)).toBe(0);
  });

  it('freezes the remaining time at the pause instant', () => {
    const deadline = iso(600_000);
    const pausedAt = iso(120_000);
    expect(pausedRemainingMs(deadline, pausedAt, START + 120_000)).toBe(480_000);
    // Hours may pass while the app is closed; the frozen value must not shrink.
    expect(pausedRemainingMs(deadline, pausedAt, START + 3_600_000)).toBe(480_000);
    // A clock that moves backwards cannot inflate the remaining time either.
    expect(pausedRemainingMs(deadline, pausedAt, START)).toBe(600_000);
    expect(() => pausedRemainingMs(deadline, 'not-a-date')).toThrow(/invalid pause time/i);
  });

  it('formats clocks consistently for short and long durations', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(59)).toBe('00:59');
    expect(formatClock(60)).toBe('01:00');
    expect(formatClock(3_599)).toBe('59:59');
    expect(formatClock(3_600)).toBe('01:00:00');
    expect(formatClock(3_661)).toBe('01:01:01');
    expect(formatClock(-5)).toBe('00:00');
  });

  it('rounds millisecond displays up so the last second is shown in full', () => {
    expect(formatClockFromMs(0)).toBe('00:00');
    expect(formatClockFromMs(1)).toBe('00:01');
    expect(formatClockFromMs(1_000)).toBe('00:01');
    expect(formatClockFromMs(1_001)).toBe('00:02');
    expect(formatClockFromMs(59_999)).toBe('01:00');
  });

  it('returns a complete snapshot for the exam header', () => {
    const deadline = iso(90_500);
    expect(getTimerSnapshot(deadline, 900, START)).toEqual({
      deadlineAt: deadline,
      durationSeconds: 900,
      remainingMs: 90_500,
      remainingSeconds: 91,
      isExpired: false,
    });
    expect(getTimerSnapshot(deadline, 900, START + 90_500)).toMatchObject({
      remainingMs: 0,
      remainingSeconds: 0,
      isExpired: true,
    });
  });
});
