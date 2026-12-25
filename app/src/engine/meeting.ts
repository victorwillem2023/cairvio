import { createHash } from 'node:crypto';
import type { Brand, Logo } from '../shared/brand';
import type { Idea } from '../shared/types';
import type { Style } from '../shared/style';
import type { Kept } from './storm';

// What was changed on two computers, in one. Always with three: what both had last (`was`), what is here and what comes from the other. What only one
// of them changed counts. Where both changed the same words, both stay.

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const one = <T>(was: T | undefined, here: T, there: T): T => (same(here, was) ? there : here);

/** A list of things with a name of their own. `both`: what stays when both changed the same one. */
export function lists<T>(was: T[], here: T[], there: T[], key: (x: T) => string, both: (was: T | undefined, here: T, there: T) => T[]): T[] {
  const w = new Map(was.map((x) => [key(x), x])), t = new Map(there.map((x) => [key(x), x])), h = new Set(here.map(key)), order = (l: T[]) => l.map(key).join('\n');
  const out = here.flatMap((x) => {
    const k = key(x), before = w.get(k), other = t.get(k);
    // gone there: it goes here too, unless it was changed here since
    if (other === undefined) return before !== undefined && same(before, x) ? [] : [x];
    if (same(x, other) || same(other, before)) return [x];
    return same(x, before) ? [other] : both(before, x, other);
  });
  const all = [...out, ...there.filter((x) => !h.has(key(x)) && !(w.has(key(x)) && same(w.get(key(x)), x)))];
  // the order of the other computer, unless it was only changed here: with an order of its own each would send the list back again and again
  if (order(there) === order(was)) return all;
  const at = new Map(there.map((x, i) => [key(x), i])), place = (x: T) => at.get(key(x)) ?? there.length;
  return all.sort((a, b) => place(a) - place(b));
}
/** Each part of a thing by itself: one can have been moved here and got a picture there. */
function parts<T extends object>(was: T | undefined, here: T, there: T): T {
  const out: Record<string, unknown> = {}, [w, h, t] = [was ?? {}, here, there] as Record<string, unknown>[];
  for (const k of new Set([...Object.keys(t!), ...Object.keys(h!)])) { const v = one(w![k], h![k], t![k]); if (v !== undefined) out[k] = v; }
  return out as T;
}
const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])];

export function boards(was: Kept | null, here: Kept, there: Kept): Kept {
  const thoughts = lists(was?.thoughts ?? [], here.thoughts, there.thoughts, (t) => t.id, (w, h, t) => {
    const mix = parts(w, h, t);
    // other words are another thought: the one of the other computer hangs beside it, with the same name of its own whoever joins them
    return h.text === t.text || t.text === w?.text || h.text === w?.text ? [mix] : [h, { ...t, id: createHash('sha256').update(`${t.id}\n${t.text}`).digest('hex').slice(0, 32), x: t.x + 40, y: t.y + 40 }];
  });
  const seen = new Set<string>(), once = thoughts.filter((t) => !seen.has(t.id) && seen.add(t.id)); // joined before, and once more after a stop halfway
  const spots = Object.fromEntries(lists(Object.entries(was?.spots ?? {}), Object.entries(here.spots), Object.entries(there.spots), ([k]) => k, (_w, h) => [h]));
  const gone = union(there.gone, here.gone?.filter((g) => !was?.gone?.includes(g))).slice(-60), off = one(was?.off, here.off, there.off);
  const concept = same(here.concept, was?.concept) ? there.concept : same(there.concept, was?.concept) ? here.concept : (there.concept?.at ?? 0) > (here.concept?.at ?? 0) ? there.concept : here.concept;
  return { thoughts: once, spots, ...(off?.length ? { off } : {}), ...(gone.length ? { gone } : {}), ...(concept ? { concept } : {}) };
}

export function brands(was: Brand | null, here: Brand, there: Brand): Brand {
  // a logo changed on both stays twice, the other one under a name of its own
  const both = (_w: Logo | undefined, h: Logo, t: Logo) => [h, { ...t, name: `${t.name} (from the other computer)` }], names = new Set<string>();
  const all = <T extends object>(k: (b: Brand) => T[]) => lists(was ? k(was) : [], k(here), k(there), (x) => { const o = x as { name?: string; text?: string; rule?: string }; return o.name ?? o.text ?? o.rule ?? ''; }, (_w, h) => [h]);
  return { ...parts(was ?? undefined, here, there), logos: lists(was?.logos ?? [], here.logos, there.logos, (l) => l.name, both).filter((l) => !names.has(l.name) && names.add(l.name)), colours: all((b) => b.colours), slogans: all((b) => b.slogans), tone: all((b) => b.tone), names: all((b) => b.names), picked: parts(was?.picked, here.picked, there.picked) };
}

/** The looks the person kept, for all projects. All of them, also when that is more than one computer makes by itself. */
export const looks = (was: Style[] | null, here: Style[], there: Style[]): Style[] => lists(was ?? [], here, there, (s) => s.id, (_w, h) => [h]);

export interface Ideas { at: number; ideas: Idea[] }
/** What only one computer changed counts, whatever its clock says. They are thought up anew as a whole, so of two new lists the newest does; of one list each idea counts by itself. */
export function newest(was: Ideas | null, here: Ideas, there: Ideas): Ideas {
  if (same(here, there) || (was && same(was, here))) return there;
  if (was && same(was, there)) return here;
  if (here.at !== there.at) return there.at > here.at ? there : here;
  // both changed the same idea: on each computer the same one stays, or they would go on sending it to each other
  return { at: here.at, ideas: lists(was?.at === here.at ? was.ideas : [], here.ideas, there.ideas, (i) => i.name, (_w, h, t) => [JSON.stringify(h) > JSON.stringify(t) ? h : t]) };
}
