/** The points of a plan a person can change: the lines of its lists. Without a list, its sentences. */
export function pointsOf(plan: string): string[] {
  const bare = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').trim();
  const lines = [...plan.matchAll(/^ {0,3}(?:[-*+]|\d+[.)])\s+(.+)$/gm)].map((m) => bare(m[1]!)).filter((l) => l.length > 3);
  return (lines.length ? lines : bare(plan.replace(/^#.*$/gm, '')).split(/(?<=[.!?])\s+/).filter((l) => l.length > 12)).slice(0, 14);
}
