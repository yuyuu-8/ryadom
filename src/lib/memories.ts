// Dates for "on this day" and for the memories calendar. All in the phone's
// own time zone: a memory belongs to the day it was lived on here.

export type MemoryKind = 'years' | 'halfYear' | 'month' | 'week';

export type MemoryDay = {
  kind: MemoryKind;
  /** How many years ago, for 'years'; 1 otherwise. */
  count: number;
  /** "YYYY-MM-DD" */
  day: string;
};

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

export const dayKey = (date: Date): string => `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The same day of the month `months` earlier, or null when that month has no such day (31st, 29 February). */
function monthsBefore(today: Date, months: number): Date | null {
  const target = new Date(today.getFullYear(), today.getMonth() - months, today.getDate(), 12);
  return target.getDate() === today.getDate() ? target : null;
}

/**
 * The days worth looking back at, the most telling first: a year ago (and two,
 * three…), then half a year, a month, a week. The app shows the first one that
 * has posts, so a young couple still gets "a week ago".
 */
export function memoryDays(today: Date, maxYears = 5): MemoryDay[] {
  const days: MemoryDay[] = [];
  for (let years = 1; years <= maxYears; years++) {
    const date = monthsBefore(today, years * 12);
    if (date) days.push({ kind: 'years', count: years, day: dayKey(date) });
  }
  const half = monthsBefore(today, 6);
  if (half) days.push({ kind: 'halfYear', count: 1, day: dayKey(half) });
  const month = monthsBefore(today, 1);
  if (month) days.push({ kind: 'month', count: 1, day: dayKey(month) });
  const week = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7, 12);
  days.push({ kind: 'week', count: 1, day: dayKey(week) });
  return days;
}

/** The moments a local day starts and ends (exclusive), as ISO strings for a query. Null for a bad key. */
export function dayRange(day: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  const start = new Date(year, month, date);
  if (start.getFullYear() !== year || start.getMonth() !== month || start.getDate() !== date) return null;
  return { from: start.toISOString(), to: new Date(year, month, date + 1).toISOString() };
}

/** A whole month, `month` counted from 0. */
export function monthRange(year: number, month: number): { from: string; to: string } {
  return { from: new Date(year, month, 1).toISOString(), to: new Date(year, month + 1, 1).toISOString() };
}

/**
 * The month as rows of seven cells starting on Monday; null is an empty cell
 * before the 1st or after the last day.
 */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  const cells: (number | null)[] = [...Array<null>(offset).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const rows: (number | null)[][] = [];
  for (let at = 0; at < cells.length; at += 7) rows.push(cells.slice(at, at + 7));
  return rows;
}

/** How many posts fall on each local day, from their timestamps. */
export function countByDay(timestamps: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const stamp of timestamps) {
    const date = new Date(stamp);
    if (Number.isNaN(date.getTime())) continue;
    const key = dayKey(date);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
