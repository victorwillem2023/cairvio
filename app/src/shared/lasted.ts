/** So long without anything new is worth saying. */
export const QUIET = 120_000;
/** "40 seconds", "3 minutes", "1 hour and 5 minutes". */
export function lasted(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000)), of = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (s < 60) return of(s, 'second');
  const m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h ? `${of(h, 'hour')}${m % 60 ? ` and ${of(m % 60, 'minute')}` : ''}` : of(m, 'minute');
}
