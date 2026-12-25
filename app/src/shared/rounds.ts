// What a project is made of: mechanics, characters, places, pages. Each part goes its own way and can come back to an earlier step, so a
// project of many parts has no single line from idea to finished.

export const PART_STEPS = ['dream', 'try', 'shape', 'test', 'good'] as const;
export type PartStep = (typeof PART_STEPS)[number];
/** One time that somebody worked on it: when, on which step it came, and why. */
export interface Round { at: string; step: PartStep; why: string }
export interface Piece {
  key: string; name: string; kind: string;
  /** Left out: nobody said it yet, as with a character that only has a page in the story. */
  step?: PartStep;
  /** Keys of the parts it leans on. */
  uses: string[];
  /** When somebody last tried it. */
  tested?: string;
  /** The oldest first. */
  rounds: Round[];
}
export interface Pieces { pieces: Piece[]; /** Pages that can't be read, in words. */ odd: string[] }

const rank = (p: Piece) => (p.step ? PART_STEPS.indexOf(p.step) : 0);
export const isBack = (from: PartStep | undefined, to: PartStep) => !!from && PART_STEPS.indexOf(to) < PART_STEPS.indexOf(from);
export const usedBy = (all: readonly Piece[], key: string) => all.filter((p) => p.key !== key && p.uses.includes(key));
/** Everything that leans on it, also by way of something else. Two parts may lean on each other. */
export function leaning(all: readonly Piece[], key: string): Piece[] {
  const found = new Set<Piece>(), go = (k: string) => { for (const p of usedBy(all, k)) if (p.key !== key && !found.has(p)) { found.add(p); go(p.key); } };
  go(key);
  return [...found];
}
/** What it uses that was worked on after somebody last tried it. It is worked out each time, so it can't be out of date itself. */
export const changedBelow = (all: readonly Piece[], p: Piece): Piece[] => (rank(p) < 3 || !p.tested ? [] : all.filter((u) => u.key !== p.key && p.uses.includes(u.key) && (u.rounds.at(-1)?.at ?? '') > p.tested!));

export interface PartAdvice { part: string; id: 'first' | 'again' | 'test'; title: string; why: string; /** What it depends on. */ print: string }
const names = (all: Piece[]) => { const l = all.length > 3 ? [...all.slice(0, 2).map((p) => p.name), `${all.length - 2} more`] : all.map((p) => p.name); return l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)!}` : l[0] ?? ''; };
/** What helps most, over all parts: first what others stand on while it is unsure itself, then what changed below something that was fine, then what nobody tried. */
export function adviceOf(all: readonly Piece[], game: boolean): PartAdvice[] {
  const play = game ? 'play' : 'use';
  return all.flatMap((p): (PartAdvice & { score: number })[] => {
    if (!p.step) return [];
    const ahead = usedBy(all, p.key).filter((x) => rank(x) > rank(p) && rank(x) > 1), far = leaning(all, p.key).length, old = changedBelow(all, p), print = `${p.step} ${p.rounds.length}`;
    if (rank(p) < 2 && ahead.length) return [{ part: p.key, id: 'first', score: 3000 + ahead.length * 20 + far, print: `${print} ${ahead.length}`, title: p.step === 'dream' ? `Decide what “${p.name}” is` : `Find out if “${p.name}” ${game ? 'is fun' : 'works'}`, why: `${names(ahead)} ${ahead.length === 1 ? 'leans' : 'lean'} on it already. If it changes later, ${ahead.length === 1 ? 'that changes' : 'they change'} too.` }];
    if (old.length) return [{ part: p.key, id: 'again', score: 2000 + far, print: `${print} ${old.map((o) => o.rounds.at(-1)!.at).join(' ')}`, title: `Try “${p.name}” again`, why: `${names(old)} changed after somebody last tried it.` }];
    if (p.step === 'test') return [{ part: p.key, id: 'test', score: 1000 + far, print, title: `Let somebody ${play} “${p.name}”`, why: far ? `${far} ${far === 1 ? 'part leans' : 'parts lean'} on it. It needs somebody who didn’t make it.` : 'It is made, and it needs somebody who didn’t make it.' }];
    return [];
  }).sort((a, b) => b.score - a.score).map(({ score: _, ...a }) => a);
}

/** Something that is there or still has to come. */
export interface Tick { text: string; done: boolean }
export const NEEDS = ['Moves', 'Look', 'Sounds', 'Effects', 'Numbers', 'Scenes', 'Screens'] as const;
/** All that stands on the page of a part. A heading that isn't there is empty here. */
export interface PieceMore {
  is: string; not: string;
  questions: (Tick & { answer: string })[];
  made: Tick[];
  versions: { name: string; why: string; chosen: boolean }[];
  /** For Numbers the names of the numbers and never their values: those stand in the game. */
  needs: { kind: (typeof NEEDS)[number]; all: Tick[] }[];
  /** The newest first. */
  tests: { at: string; people: number; what: string }[];
}
/** What has to be good before others get it. `parts`: how far each of them has to come. */
export interface NextVersion { name: string; why: string; parts: { key: string; step: PartStep }[] }
