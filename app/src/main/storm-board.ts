import { MOST, WORDS, type Kept, type StormShelf } from '../engine/storm';
import { boxOf, comingBox, triedBox, type Coming, type Storm, type Thought } from '../shared/storm';

export type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
export const GONE = 'This thought isn’t on the board anymore.';
export const wordsOf = (t: Pick<Thought, 'text' | 'more'>) => [t.text, t.more].filter(Boolean).join(': ');
/** A concept that is being made, and how far it is. */
export interface Making { of: string[]; at: number; name: string; say: string; lines: number }
interface With { shelf: StormShelf; known: (project: string) => string; changed: (now: { project: string; storm: Storm }) => void; page: (project: string, at: number) => string }

/** What everything that touches an ideas board shares: what is kept, what is on its way, and telling the window about it. */
export function stormBoard({ shelf, known, changed, page }: With) {
  const coming = new Map<string, Coming[]>(), making = new Map<string, Making>();
  /** What was dropped, the last one last, as long as the program is open. */
  const dropped = new Map<string, { t: Thought; at: number }[]>();
  /** Each stops what it has under way for a board. */
  const ends: ((project: string) => void)[] = [];
  /** Whether a project that began here is about a game. Set once the wall knows the starts. */
  let startPlay: ((project: string) => boolean | undefined) | undefined;
  const now = (project: string): Storm => {
    const { thoughts, spots, off = [], concept, play } = shelf.get(project), busy = making.get(project);
    const made = concept && { of: concept.of, at: concept.at, name: concept.name, say: concept.say, page: page(project, concept.at) };
    const knownPlay = startPlay?.(project) ?? play?.is;
    return { thoughts, spots, off, coming: coming.get(project) ?? [], ...(busy ? { concept: busy } : made ? { concept: made } : {}), ...(dropped.get(project)?.length ? { back: true as const } : {}), ...(knownPlay === undefined ? {} : { play: knownPlay }) };
  };
  const tell = (project: string) => changed({ project, storm: now(project) });
  const change = (project: string, how: (k: Kept) => Kept) => { shelf.keep(project, how(shelf.get(project))); tell(project); };
  const find = (project: string, id: string) => { const t = shelf.get(project).thoughts.find((x) => x.id === id); if (!t) throw Error(GONE); return t; };
  return {
    known, now, tell, change, find, coming, making, dropped, ends,
    setPlay: (fn: (project: string) => boolean | undefined) => { startPlay = fn; },
    kept: (project: string) => shelf.get(project),
    one: (project: string, id: string, how: (t: Thought) => Thought) => { find(project, id); change(project, (k) => ({ ...k, thoughts: k.thoughts.map((t) => (t.id === id ? how(t) : t)) })); },
    said: (text: string) => {
      const t = String(text).trim();
      if (!t) throw Error('Say something first.');
      if (t.length > WORDS) throw Error(`This is too long for one card: at most ${WORDS} letters, and it has ${t.length}. Make two of it, or say it shorter.`);
      return t;
    },
    taken: (project: string) => { const k = shelf.get(project); return [...k.thoughts.map(boxOf), ...Object.values(k.spots).map(triedBox), ...(coming.get(project) ?? []).flatMap((c) => c.spots.map(comingBox))]; },
    room: (k: Kept, more: number) => { if (k.thoughts.length + more > MOST) throw Error('This board is full. Drop a few thoughts first.'); },
  };
}
export type StormBoard = ReturnType<typeof stormBoard>;
