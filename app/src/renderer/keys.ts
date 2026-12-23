/** Where a key takes you in a list, or null when the key isn't for the list. `at` is -1 when nothing in it is chosen yet. */
export function stepTo(key: string, at: number, labels: string[]): number | null {
  const n = labels.length;
  if (!n) return null;
  if (key === 'ArrowDown') return (at + 1) % n;
  if (key === 'ArrowUp') return at <= 0 ? n - 1 : at - 1;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  if (key.length !== 1 || key === ' ') return null;
  // a letter goes to the next one that starts with it, and round again
  for (let i = 1; i <= n; i++) { const to = (Math.max(at, -1) + i) % n; if (labels[to]!.toLowerCase().startsWith(key.toLowerCase())) return to; }
  return null;
}
