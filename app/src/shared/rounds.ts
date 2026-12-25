// What a project is made of: mechanics, characters, places, pages. Each part goes its own way and can come back to an earlier step, so a
// project of many parts has no single line from idea to finished.

/** The steps that Cairvio can weigh. A part may skip any of them, go back, or stand on a step the person made up, such as "waiting for music". */
export const PART_STEPS = ['dream', 'try', 'shape', 'test', 'good'] as const;
export type PartStep = (typeof PART_STEPS)[number] | (string & {});
/** One time that somebody worked on it: when, on which step it came, and why. */
export interface Round { at: string; step: PartStep; why: string }
export interface Piece {
  key: string; name: string; kind: string;
  /** Left out: nobody said it yet, as with a character that only has a page in the story. */
  step?: PartStep;
  /** Keys of the parts it leans on. */
  uses: string[];
  /** The part it is a piece of, as deep as the person wants. */
  within?: string;
  /** Fields on top of the page that are the person's or a tool's own. */
  own: Record<string, string>;
  /** When somebody last tried it. */
  tested?: string;
  /** The oldest first. */
  rounds: Round[];
}
export interface Pieces { pieces: Piece[]; /** Pages that can't be read, in words. */ odd: string[] }

const place = (s: PartStep | undefined) => (PART_STEPS as readonly string[]).indexOf(s ?? '');
/** -1 for a step of their own: nothing says whether that is far or not. */
const rank = (p: Piece) => place(p.step);
export const isBack = (from: PartStep | undefined, to: PartStep) => place(to) >= 0 && place(to) < place(from);
/** Who stands in what and who leans on what, looked up once for each list: a big project has thousands of parts. */
interface Around { of: Map<string, Piece>; users: Map<string, Piece[]>; kids: Map<string, Piece[]> }
const looked = new WeakMap<readonly Piece[], Around>();
function lookIn(all: readonly Piece[]): Around {
  const had = looked.get(all);
  if (had) return had;
  const now: Around = { of: new Map(all.map((p) => [p.key, p])), users: new Map(), kids: new Map() };
  const add = (to: Map<string, Piece[]>, key: string, p: Piece) => { if (key === p.key) return; const l = to.get(key); if (l) l.push(p); else to.set(key, [p]); };
  for (const p of all) { for (const u of new Set(p.uses)) add(now.users, u, p); if (p.within) add(now.kids, p.within, p); }
  looked.set(all, now);
  return now;
}
/** What stands in it, one layer deep. */
export const inside = (all: readonly Piece[], key: string): readonly Piece[] => lookIn(all).kids.get(key) ?? [];
export const usedBy = (all: readonly Piece[], key: string): readonly Piece[] => lookIn(all).users.get(key) ?? [];
/** Everything that leans on it, also by way of something else. Two parts may lean on each other. */
export function leaning(all: readonly Piece[], key: string): Piece[] {
  const found = new Set<Piece>(), todo = [key];
  while (todo.length) for (const p of usedBy(all, todo.pop()!)) if (p.key !== key && !found.has(p)) { found.add(p); todo.push(p.key); }
  return [...found];
}
/** What it uses that was worked on after somebody last tried it. It is worked out each time, so it can't be out of date itself. */
export const changedBelow = (all: readonly Piece[], p: Piece): Piece[] => (rank(p) < 3 || !p.tested ? [] : [...new Set(p.uses)].flatMap((k) => { const u = k === p.key ? undefined : lookIn(all).of.get(k); return u && (u.rounds.at(-1)?.at ?? '') > p.tested! ? [u] : []; }));

export interface PartAdvice { part: string; id: 'first' | 'again' | 'test' | 'dream'; title: string; why: string; /** What it depends on. */ print: string }
/** Two or three of them by name, and how many more. */
export const names = (all: readonly Piece[]) => { const l = all.length > 3 ? [...all.slice(0, 2).map((p) => p.name), `${all.length - 2} more`] : all.map((p) => p.name); return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)!}` : l[0] ?? ''; };
/** What helps most, over all parts: first what others stand on while it is unsure itself, then what changed below something that was fine, then what nobody tried. */
export function adviceOf(all: readonly Piece[], game: boolean): PartAdvice[] {
  const play = game ? 'play' : 'use';
  return all.flatMap((p): (PartAdvice & { score: number })[] => {
    if (rank(p) < 0) return [];
    const ahead = usedBy(all, p.key).filter((x) => rank(x) > rank(p) && rank(x) > 1), far = leaning(all, p.key).length, old = changedBelow(all, p), print = `${p.step} ${p.rounds.length}`;
    if (rank(p) < 2 && ahead.length) return [{ part: p.key, id: 'first', score: 3000 + ahead.length * 20 + far, print: `${print} ${ahead.length}`, title: p.step === 'dream' ? `Decide what “${p.name}” is` : `Find out if “${p.name}” ${game ? 'is fun' : 'works'}`, why: `${names(ahead)} ${ahead.length === 1 ? 'leans' : 'lean'} on it already. If it changes later, ${ahead.length === 1 ? 'that changes' : 'they change'} too.` }];
    if (old.length) return [{ part: p.key, id: 'again', score: 2000 + far, print: `${print} ${old.map((o) => o.rounds.at(-1)!.at).join(' ')}`, title: `Try “${p.name}” again`, why: `${names(old)} changed after somebody last tried it.` }];
    if (p.step === 'test') return [{ part: p.key, id: 'test', score: 1000 + far, print, title: `Let somebody ${play} “${p.name}”`, why: far ? `${far} ${far === 1 ? 'part leans' : 'parts lean'} on it. It needs somebody who didn’t make it.` : 'It is made, and it needs somebody who didn’t make it.' }];
    if (p.step === 'dream') return [{ part: p.key, id: 'dream', score: 10 + far, print, title: `Make a rough version of “${p.name}”`, why: `You know more after ${game ? 'playing' : 'using'} it for a minute than after thinking about it for a day.` }];
    return [];
  }).sort((a, b) => b.score - a.score).map(({ score: _, ...a }) => a);
}

/** Something that is there or still has to come. */
export interface Tick { text: string; done: boolean }
/** All that stands on the page of a part. A heading that isn't there is empty here. */
export interface PieceMore {
  is: string; not: string;
  questions: (Tick & { answer: string })[];
  made: Tick[];
  versions: { name: string; why: string; chosen: boolean }[];
  /** Under any heading the person or an agent gave it, in the order of the page. For Numbers the names of the numbers and never their values: those stand in the game. */
  needs: { kind: string; all: Tick[] }[];
  /** The newest first. */
  tests: { at: string; people: number; what: string }[];
  /** Every other heading, as it stands there. */
  others: { head: string; body: string }[];
}
/** What has to be good before others get it. `parts`: how far each of them has to come. */
export interface NextVersion { name: string; why: string; parts: { key: string; step: PartStep }[] }
