/** Something on the screen that can be named out loud. `also`: other words people use for it. */
export interface Named { id: string; name: string; also?: string[]; /** How it is shown when its name alone doesn’t tell which one it is. */ show?: string; /** A group of things, or something that was drawn. */ sort?: 'group' | 'mark'; /** What kind of thing it is, in one word. */ kind?: string; /** What it belongs to, and who made it. */ about?: string }

export const plainWords = (t: string) => t.toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
const EMPTY = new Set(['the', 'a', 'an', 'idea', 'card', 'thought', 'one', 'note', 'about', 'with', 'of', 'that', 'this', 'my', 'our', 'page', 'where', 'which', 'is', 'to', 'in', 'on', 'your', 'you', 'it', 'and', 'for']);
/** The words that tell one thing from another; all of them when nothing else is left. */
const telling = (t: string) => { const all = plainWords(t), left = all.filter((w) => !EMPTY.has(w)); return left.length ? left : all; };

function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length]!;
}
/** A word as it sounds, roughly: “knight” and “night” are the same here. */
const sound = (w: string) => w.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/ph/g, 'f').replace(/gh(?=t|$)/g, '').replace(/ck|q|c(?![eiyh])/g, 'k').replace(/c(?=[eiy])|z/g, 's').replace(/(.)\1/g, '$1').replace(/(?<=.)[aeiouy]+/g, 'a').replace(/a$/, '');
const near = (a: string, b: string) => {
  if (a === b) return 1;
  const written = 1 - apart(a, b) / Math.max(a.length, b.length), [x, y] = [sound(a), sound(b)], heard = 1 - apart(x, y) / Math.max(x.length, y.length, 1);
  // one letter more or less at the end is mostly a plural
  if (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) < 3) return 0.95;
  return Math.max(written, heard * 0.93 - (Math.min(x.length, y.length) < 3 ? 0.2 : 0));
};
function fits(said: string, name: string): number {
  const [a, b] = [telling(said), telling(name)];
  if (!a.length || !b.length) return 0;
  // a name can be heard as two words, or two as one
  if (a.length !== b.length && near(a.join(''), b.join('')) > 0.88) return 0.97;
  const each = a.map((w) => Math.max(...b.map((x) => near(w, x)))), sure = each.reduce((n, x) => n + x, 0) / a.length;
  return Math.min(...each) < 0.5 ? sure * 0.7 : sure - 0.06 * (1 - Math.min(1, a.length / b.length));
}
const SURE = 0.74, CLOSE = 0.05;
export const likeness = (said: string, n: Named) => Math.max(...[n.name, ...(n.also ?? [])].map((x) => fits(said, x)));
/** What somebody means with a name: one thing, a few that it could be, or nothing here. */
export function namedBy<T extends Named>(said: string, all: T[]): T[] {
  const by = all.map((n) => ({ n, is: likeness(said, n) })).filter((x) => x.is >= SURE).sort((a, b) => b.is - a.is), best = by[0]?.is ?? 0;
  return by.filter((x) => best - x.is <= CLOSE).slice(0, 4).map((x) => x.n);
}
/** The few that come closest to a name nothing here has, for when it was heard wrong. */
export function nearest<T extends Named>(said: string, all: T[]): T[] {
  const by = all.map((n) => ({ n, is: likeness(said, n) })).filter((x) => x.is >= 0.5).sort((a, b) => b.is - a.is);
  return by.filter((x) => by[0]!.is - x.is < 0.2).slice(0, 3).map((x) => x.n);
}
