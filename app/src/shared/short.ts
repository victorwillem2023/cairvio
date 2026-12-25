/** A name of at most `most` letters that never stops in the middle of a word. */
export function shortName(text: string, most: number): string {
  const all = text.trim();
  if (all.length <= most) return all;
  const cut = all.slice(0, most), end = cut.search(/\s+\S*$/);
  return `${(end > most / 2 ? cut.slice(0, end) : cut.slice(0, -1)).replace(/[\s,;:–-]+$/, '')}…`;
}
