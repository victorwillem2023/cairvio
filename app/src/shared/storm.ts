/** A thought on the ideas board. `from`: the thoughts it grew out of; one that isn't there anymore is skipped. */
export interface Thought {
  id: string;
  text: string;
  /** What it would be like, in one sentence. */
  more?: string;
  by: 'you' | 'claude';
  from: string[];
  /** The strange one of its round. */
  odd?: true;
  x: number;
  y: number;
  at: number;
  /** Its sketch in the studio. */
  drawing?: string;
  /** What the person did with it, and the session that does it. */
  went?: { as: Goes; session: string };
}
export type Goes = 'try' | 'real' | 'keep';
/** `wild`: far apart from each other; `wilder`: further than this one; `more`: close to it; `mix`: out of two. */
export type How = 'wild' | 'wilder' | 'more' | 'mix';
export interface Spot { x: number; y: number }
/** Asked for, and not here yet. Without `from` it starts from the app itself. */
export interface Coming { key: string; how: How; from: string[]; spots: Spot[] }
/** `spots`: where the person put an idea that was tried and has no thought here, by its session or its page. */
export interface Storm { thoughts: Thought[]; spots: Record<string, Spot>; coming: Coming[]; /** The thought that was dropped last can come back. */ back?: true }

export interface StormApi {
  get(project: string): Promise<Storm>;
  add(project: string, text: string, at: Spot): Promise<string>;
  say(project: string, id: string, text: string): Promise<void>;
  move(project: string, id: string, to: Spot): Promise<void>;
  drop(project: string, id: string): Promise<void>;
  undrop(project: string): Promise<void>;
  /** Asks a small model for other takes. It uses a little of the person's plan. */
  wild(project: string, how: How, from: string[]): Promise<void>;
  /** One quick drawing of it, in the studio. */
  sketch(project: string, id: string): Promise<void>;
  /** The session that goes on with it. */
  went(project: string, id: string, as: Goes, session: string): Promise<void>;
  onChange(cb: (now: { project: string; storm: Storm }) => void): () => void;
}

/** How big a card is at least taken to be when a place for the next one is looked for. */
export const WIDE = 240, TALL = 164;
const SKETCH = 160, AIR = 26, /** What a tried idea can need, where its words aren't known. */ TRIED = 250, /** And what is still to be thought up. */ COMES = 210;
export const COUNT: Record<How, number> = { wild: 5, wilder: 4, more: 3, mix: 3 };
export interface Box extends Spot { tall: number }
/** How tall a card gets with these words, rather a line too many than one too few. */
export const tallOf = (text = '', more = '') => Math.max(TALL, 54 + Math.ceil(text.length / 23) * 20 + (more ? 6 + Math.ceil(more.length / 26) * 21 : 0));
export const boxOf = (t: Spot & Partial<Pick<Thought, 'text' | 'more' | 'drawing'>>): Box => ({ x: t.x, y: t.y, tall: tallOf(t.text, t.more) + (t.drawing ? SKETCH : 0) });
export const comingBox = (at: Spot): Box => ({ x: at.x, y: at.y, tall: COMES });
export const triedBox = (at: Spot): Box => ({ x: at.x, y: at.y, tall: TRIED });

export const hits = (a: Box, b: Box, air = AIR) => a.x < b.x + WIDE + air && b.x < a.x + WIDE + air && a.y < b.y + b.tall + air && b.y < a.y + a.tall + air;
/** The free place nearest to where it was dropped, for a card this tall. */
export function freeSpot(want: Spot, taken: Box[], tall = TALL): Spot {
  for (let ring = 0; ring < 40; ring++) {
    for (let i = 0; i < Math.max(1, ring * 6); i++) {
      const a = (i / Math.max(1, ring * 6)) * 2 * Math.PI + Math.PI / 2;
      const at = { x: Math.round(want.x + Math.cos(a) * ring * 70), y: Math.round(want.y + Math.sin(a) * ring * 52) };
      if (!taken.some((b) => hits({ ...at, tall }, b))) return at;
    }
  }
  return want;
}
/** The places that cards get: a new one a free place, and one that lies on an earlier card a place beside it. The rest stays where the person put it. */
export function settle(cards: { key: string; tall: number; at?: Spot | undefined }[], taken: Box[]): Map<string, Spot> {
  const all = [...taken], moves = new Map<string, Spot>(), homeless: typeof cards = [];
  for (const t of cards) {
    const box = t.at && { ...t.at, tall: t.tall };
    // the height is a guess on the safe side, so cards that only just touch are left alone
    if (box && !all.some((b) => hits(box, b, -24))) all.push(box); else homeless.push(t);
  }
  for (const t of homeless) {
    const at = freeSpot(t.at ?? { x: -515, y: -250 }, all, t.tall);
    all.push({ ...at, tall: t.tall });
    moves.set(t.key, at);
  }
  return moves;
}
/** Places for new thoughts around the ones they grow out of: all round for a first one, and outward from where that came from for the next. */
export function spread(from: Box[], n: number, taken: Box[], before?: Spot): Spot[] {
  const mid = from.length ? { x: from.reduce((s, b) => s + b.x, 0) / from.length, y: from.reduce((s, b) => s + b.y, 0) / from.length } : { x: 0, y: 0 };
  const out = before && (before.x !== mid.x || before.y !== mid.y) ? Math.atan2(mid.y - before.y, mid.x - before.x) : null;
  const all = [...taken];
  return Array.from({ length: n }, (_, i) => {
    const a = out === null ? -Math.PI / 2 + (i / n) * 2 * Math.PI : out + (n > 1 ? (i / (n - 1) - 0.5) * Math.PI * 0.95 : 0);
    let at: Spot = mid;
    for (let far = from.length ? 1 : 0.75; far < 9; far += 0.12) {
      at = { x: Math.round(mid.x + Math.cos(a) * 350 * far), y: Math.round(mid.y + Math.sin(a) * 235 * far) };
      if (!all.some((b) => hits({ ...at, tall: COMES }, b))) break;
    }
    all.push({ ...at, tall: COMES });
    return at;
  });
}

/** What the agent gets: the words from the box, and the plan the dialog promised. Without Cairvio nothing else holds the agent back, so it is said in the message. */
export const makeIt = (words: string, cairvio: boolean) => (cairvio ? `/work ${/^#?\d/.test(words.trim()) ? 'This is an idea, not a card: ' : ''}${words.trim()}` : `${words.trim()}\n\nMake a plan first, and wait for my yes before you change anything.`);
