import type { World } from './world';
import { names, usesOf, type Piece, type When } from './rounds';
import { isRule } from './together';

// The way through a game, along one line. When something comes is a plan that stands on the page of the part itself. All else is worked out
// each time: what comes too early, which way the doors in the level files go, and when real players got somewhere.

export const UNITS = { minute: 'minutes', hour: 'hours', day: 'days', level: 'levels', chapter: 'chapters' } as const;
export type Unit = keyof typeof UNITS;
/** Only what belongs to no part. `feel`: how tense the person wants it, from 1 to 5; empty until they draw it. */
export interface Plan { unit: Unit; long: number; feel: number[] }
export const LONGEST = 100;
/** One time that somebody played it, with the places the game itself named. */
export interface Play { ms: number; places: { at: number; name: string }[]; /** The game isn't the one they played anymore. */ older: boolean }
export interface JourneyNow { plan: Plan | null; plays: Play[] }

export const isOn = (p: Piece): p is Piece & { when: When } => p.when !== undefined;
export type Lane = 'where' | 'learn' | 'about';
export const laneOf = (p: Piece): Lane => (p.kind === 'place' || p.kind === 'page' ? 'where' : isRule(p) ? 'learn' : 'about');
/** The plan as it is drawn: the line is always long enough for what stands on it. */
export function planOf(kept: Plan | null, pieces: readonly Piece[], game: boolean): Plan {
  const { unit, long, feel } = kept ?? { unit: game ? 'minute' : 'day', long: 10, feel: [] } as Plan, all = Math.min(LONGEST, Math.max(long, ...pieces.map((p) => p.when?.[1] ?? 1)));
  return { unit, long: all, feel: feel.length ? Array.from({ length: all }, (_, i) => feel[i] ?? feel.at(-1)!) : [] };
}
export const sayWhen = ([from, to]: When, unit: Unit) => (from === to ? `${unit} ${from}` : `${unit} ${from} to ${to}`);

const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(?:the|a|an) /, '');
/** The levels of the game that belong to each part, by the files of the part or by the name. */
export function levelsOf(pieces: readonly Piece[], world: World): Map<string, number[]> {
  const out = new Map<string, number[]>(), alone = new Map<string, number>();
  for (const l of world.places) alone.set(l.file, (alone.get(l.file) ?? 0) + 1);
  for (const p of pieces) {
    if (laneOf(p) !== 'where') continue;
    const files = new Set(p.real?.files.map((f) => f.path)), is = plain(p.name), its = world.places.filter((l) => (is && plain(l.name) === is) || (alone.get(l.file) === 1 && files.has(l.file)));
    if (its.length) out.set(p.key, its.map((l) => l.id));
  }
  return out;
}
/** Levels that no part is about. */
export const newLevels = (pieces: readonly Piece[], world: World) => { const had = new Set([...levelsOf(pieces, world).values()].flat()), seen = new Set<string>(); return world.places.filter((l) => !had.has(l.id) && plain(l.name) && !seen.has(plain(l.name)) && seen.add(plain(l.name))); };

const doorsOf = (world: World) => { const to = new Map<number, number[]>(); for (const w of world.ways) for (const [a, b] of [[w.from, w.to], [w.to, w.from]] as const) { const l = to.get(a); if (l) l.push(b); else to.set(a, [b]); } return to; };
/** Every level that can be reached, with the one it was reached from. The nearest come first. */
function walk(doors: ReadonlyMap<number, number[]>, from: readonly number[], open: (id: number) => boolean): Map<number, number | null> {
  const by = new Map<number, number | null>(from.map((id) => [id, null])), next = [...by.keys()];
  for (let i = 0; i < next.length; i++) for (const to of doors.get(next[i]!) ?? []) if (!by.has(to) && open(to)) { by.set(to, next[i]!); next.push(to); }
  return by;
}
const byTime = (a: { when: When }, b: { when: When }) => a.when[0] - b.when[0] || a.when[1] - b.when[1];

/** A name, what a script counted, and what it is about. It holds for the plan as it is now. `print`: what it depends on, so "It's meant so" ends when that changes. */
export interface Note { id: string; print: string; tone: 'bad' | 'ask'; title: string; why: string; part?: string }
/** So many new things at once, so long nothing new, and the tension so long the same, before it is worth a line. Guesses, not tested with anyone. */
const LIMITS = { new: 3, quiet: 4, flat: 4 };

export function notesOf(pieces: readonly Piece[], plan: Plan, world: World, plays: readonly Play[]): Note[] {
  const of = new Map(pieces.map((p) => [p.key, p])), on = pieces.filter(isOn).sort(byTime), out: Note[] = [], { unit } = plan;
  if (on.length < 2) return [];
  const say = (id: string, tone: Note['tone'], title: string, why: string, print: string, part?: string) => out.push({ id, tone, title, why, print, ...(part ? { part } : {}) });
  for (const p of on) for (const k of usesOf(p)) {
    const need = of.get(k);
    if (!need || need === p || !isRule(need) || !isOn(need) || need.when[0] <= p.when[1]) continue;
    say(`early ${p.key} ${k}`, 'bad', `“${p.name}” needs ${need.name} too early`, `It is over after ${unit} ${p.when[1]}, and ${need.name} only comes in ${unit} ${need.when[0]}.`, `${p.when[1]} ${need.when[0]}`, p.key);
  }
  out.push(...doorNotes(pieces, unit, world), ...playNotes(pieces, unit, plays));
  const rules = on.filter((p) => isRule(p));
  for (const at of new Set(rules.map((p) => p.when[0]))) {
    const now = rules.filter((p) => p.when[0] === at);
    if (now.length >= LIMITS.new) say(`many ${at}`, 'ask', `${now.length} new things in ${unit} ${at}`, `${names(now)}. That is a lot to learn at once.`, now.map((p) => p.key).join(' '));
  }
  const quiet = Math.max(LIMITS.quiet, Math.ceil(plan.long / 5)), starts = [...new Set(rules.map((p) => p.when[0]))].sort((a, b) => a - b);
  if (starts.length > 1) for (const [i, at] of starts.entries()) {
    const next = starts[i + 1] ?? plan.long + 1, long = next - at - 1;
    if (long >= quiet) say(`quiet ${at}`, 'ask', `Nothing new to do for ${long} ${UNITS[unit]}`, `From ${unit} ${at + 1} to ${next - 1}, only the places and the story change.`, `${at} ${next}`);
  }
  for (let i = 0; i < plan.feel.length;) {
    let to = i;
    while (to + 1 < plan.feel.length && plan.feel[to + 1] === plan.feel[i]) to++;
    if (to - i + 1 >= Math.max(LIMITS.flat, Math.ceil(plan.long / 5))) say(`flat ${i + 1}`, 'ask', 'The tension stays the same', `From ${unit} ${i + 1} to ${to + 1} you want it to go neither up nor down.`, `${i} ${to}`);
    i = to + 1;
  }
  return out;
}

/** A place that is planned before one that every way leads through. A door that only the code knows isn't seen, so it says where it looked. */
function doorNotes(pieces: readonly Piece[], unit: Unit, world: World): Note[] {
  if (!world.ways.length) return [];
  const levels = levelsOf(pieces, world), on = pieces.filter((p): p is Piece & { when: When } => isOn(p) && levels.has(p.key)).sort(byTime), first = on[0];
  if (!first) return [];
  const doors = doorsOf(world), from = levels.get(first.key)!, whole = walk(doors, from, () => true), owner = new Map(on.flatMap((p) => levels.get(p.key)!.map((id) => [id, p] as const)));
  return on.slice(1).flatMap((p): Note[] => {
    const its = levels.get(p.key)!, reached = its.find((id) => whole.has(id));
    const now = walk(doors, from, (id) => (owner.get(id)?.when[0] ?? 0) <= p.when[1]);
    if (reached === undefined || its.some((id) => now.has(id))) return [];
    const between = new Set<Piece & { when: When }>();
    for (let id: number | null = whole.get(reached)!; id !== null; id = whole.get(id)!) { const x = owner.get(id); if (x && x !== p && x.when[0] > p.when[1]) between.add(x); }
    const l = [...between].reverse();
    return l.length ? [{ id: `door ${p.key}`, tone: 'bad', part: p.key, print: `${p.when[1]} ${l.map((x) => `${x.key} ${x.when[0]}`).join(' ')}`, title: `In your game, the way to “${p.name}” leads through ${names(l)}`, why: `You planned ${l.length > 1 ? 'those' : 'that one'} later, from ${unit} ${l[0]!.when[0]}. The doors in the level files show no other way from ${first.name}.` }] : [];
  });
}
/** The other places in the order somebody can reach them, behind the last one on the line. */
export function byDoors(pieces: readonly Piece[], world: World): Record<string, When> {
  const levels = levelsOf(pieces, world), where = pieces.filter((p) => levels.has(p.key)), on = where.filter(isOn).sort(byTime);
  if (!on.length) return {};
  const order = [...walk(doorsOf(world), levels.get(on[0]!.key)!, () => true).keys()], free = where.filter((p) => !isOn(p)).flatMap((p) => { const at = levels.get(p.key)!.map((id) => order.indexOf(id)).filter((i) => i >= 0); return at.length ? [{ p, at: Math.min(...at) }] : []; }).sort((a, b) => a.at - b.at);
  const last = Math.max(...on.map((p) => p.when[1])), each = last + free.length * 2 <= LONGEST ? 2 : 1;
  return Object.fromEntries(free.map(({ p }, i) => [p.key, [last + 1 + i * each, last + (i + 1) * each] as When] as const).filter(([, w]) => w[1] <= LONGEST));
}

const MS: Partial<Record<Unit, number>> = { minute: 60_000, hour: 3_600_000 };
export interface Reached { part: Piece; /** The middle one of all players, from 1. */ at: number; people: number }
/** When players really got to a place, for as far as the game says where they are. */
export function reachedOf(pieces: readonly Piece[], unit: Unit, plays: readonly Play[]): Reached[] {
  const ms = MS[unit];
  if (!ms) return [];
  return pieces.flatMap((part): Reached[] => {
    if (laneOf(part) !== 'where') return [];
    const is = plain(part.name), first = plays.flatMap((v) => { const at = v.places.find((x) => plain(x.name) === is)?.at; return at === undefined ? [] : [at]; }).sort((a, b) => a - b);
    return first.length ? [{ part, at: Math.floor(first[Math.floor((first.length - 1) / 2)]! / ms) + 1, people: first.length }] : [];
  }).sort((a, b) => a.at - b.at);
}
function playNotes(pieces: readonly Piece[], unit: Unit, plays: readonly Play[]): Note[] {
  return reachedOf(pieces, unit, plays).flatMap(({ part: p, at, people }): Note[] => {
    if (!isOn(p) || (at >= p.when[0] - 1 && at <= p.when[1] + 1)) return [];
    return [{ id: `played ${p.key}`, tone: 'bad', part: p.key, print: `${p.when.join('-')} ${at}`, title: `Players get to “${p.name}” in ${unit} ${at}`, why: `You planned ${sayWhen(p.when, unit)}. ${people === 1 ? 'One player got there' : `${people} players got there, and this is ${people === 2 ? 'the first of them' : 'the middle one'}`}.` }];
  });
}

/** Where something lands when it is put on the line: a rule when the first part needs it, a place behind the last one. */
export function landsAt(p: Piece, pieces: readonly Piece[]): When {
  const on = pieces.filter(isOn), lane = laneOf(p), uses = new Set(usesOf(p));
  if (lane === 'learn') { const by = on.filter((x) => usesOf(x).includes(p.key)).map((x) => x.when[0]), at = by.length ? Math.min(...by) : 1; return [at, at]; }
  const at = lane === 'about' ? on.filter((x) => laneOf(x) === 'where' && uses.has(x.key)).sort(byTime)[0]?.when : undefined;
  if (at) return at;
  const from = Math.min(LONGEST, Math.max(0, ...on.filter((x) => laneOf(x) === lane).map((x) => x.when[1])) + 1);
  return [from, Math.min(LONGEST, from + (lane === 'where' ? 1 : 0))];
}
/** What isn't on the line yet, and what is needed on it first. */
export function freeOf(pieces: readonly Piece[]): Piece[] {
  const need = new Set(pieces.filter(isOn).flatMap(usesOf)), score = (p: Piece) => (need.has(p.key) ? 2 : 0) + (laneOf(p) === 'where' ? 1 : 0);
  return pieces.filter((p) => !isOn(p)).sort((a, b) => score(b) - score(a));
}
