// Day counter for "we have been together N days".
// Dates are calendar dates ("YYYY-MM-DD") in the phone's own time zone, so the
// counter turns over at local midnight and never depends on the time of day.

function parseDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null; // e.g. 2024-02-31
  }
  return { year, month, day };
}

/**
 * Whole days from `since` to today; the first day counts as day 1.
 * Returns null for an invalid date or a date in the future.
 */
export function daysTogether(since: string, now: Date = new Date()): number | null {
  const start = parseDate(since);
  if (!start) return null;
  // Compare calendar dates as UTC midnights: no daylight-saving surprises.
  const startDay = Date.UTC(start.year, start.month - 1, start.day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today - startDay) / 86_400_000);
  return days < 0 ? null : days + 1;
}

/** The calendar date ("YYYY-MM-DD") a moment falls on in the phone's own time zone. */
export function toCalendarDate(moment: Date): string {
  const pad = (n: number, width: number) => String(n).padStart(width, '0');
  return `${pad(moment.getFullYear(), 4)}-${pad(moment.getMonth() + 1, 2)}-${pad(moment.getDate(), 2)}`;
}

/**
 * Local noon of a calendar date, for showing it in a date picker. Noon, so
 * that a daylight-saving shift cannot move it to the neighbouring day.
 * Null for an invalid date.
 */
export function fromCalendarDate(value: string): Date | null {
  const date = parseDate(value);
  return date ? new Date(date.year, date.month - 1, date.day, 12) : null;
}
