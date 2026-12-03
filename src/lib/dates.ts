/**
 * Date inputs are calendar days in the user's local timezone. Build local midnight and
 * local end-of-day, then convert to ISO so database timestamp comparisons are still
 * string-comparable. This keeps a late-night submission inside the selected day even in
 * timezones ahead of or behind UTC.
 */
export function localDateBoundary(value: string | undefined, endOfDay: boolean): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}

export function localDayStartIso(value: string | undefined): string | undefined {
  const boundary = localDateBoundary(value, false);
  return boundary === null ? undefined : new Date(boundary).toISOString();
}

export function localDayEndIso(value: string | undefined): string | undefined {
  const boundary = localDateBoundary(value, true);
  return boundary === null ? undefined : new Date(boundary).toISOString();
}
