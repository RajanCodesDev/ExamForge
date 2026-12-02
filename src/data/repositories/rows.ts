import type { SqlValue } from '@/data/driver';

export function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || raw.length === 0) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function requireJson<T>(raw: unknown, label: string): T {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new Error(`Stored ${label} is missing or empty`);
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`Stored ${label} is not valid JSON`);
  }
}

export function toBoolean(value: unknown): boolean {
  return value === 1 || value === true || value === '1';
}

export function toNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function nullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function nullableString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function likeTerm(term: string): string {
  return `%${term.replace(/[%_]/g, (match) => `\\${match}`)}%`;
}

export type Params = SqlValue[];
