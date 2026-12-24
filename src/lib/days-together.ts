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
