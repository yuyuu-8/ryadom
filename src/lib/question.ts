// Which question belongs to a day. The day comes from the server ("YYYY-MM-DD",
// UTC), so both phones land on the same question.

/** The number of the question for a day, out of `total`; 0 for a day that cannot be read. */
export function questionFor(day: string, total: number): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match || total <= 0) return 0;
  const days = Math.floor(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000);
  return ((days % total) + total) % total;
}
