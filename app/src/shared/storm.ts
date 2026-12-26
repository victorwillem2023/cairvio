import type { Mark } from './ink';
import { FIND_KINDS, type FindKind, type Shown } from './finds';

/** The three that think along on the wall, each with a voice of its own. */
export const MINDS = ['dreamer', 'user', 'doubter'] as const;
export type Mind = (typeof MINDS)[number];
/** Somebody of the person's own team, who joins a board when the person asks. */
export type Own = `own-${string}`;
export type Voice = Mind | Own;
export interface Guest { id: Own; name: string; does: string; hue: string; /** It thinks along on this board. */ on?: true; /** It can't be asked now: paused, or taken out of the team. What it said stays. */ away?: true }
export const isMind = (v: unknown): v is Mind => (MINDS as readonly unknown[]).includes(v);
/** What a thought is about, when that asks for other people at the table: `look` is how it looks and moves. */
export type Topic = 'look';
const AT_LOOK: Record<Mind, string> = { dreamer: 'The art director', user: 'The daily user', doubter: 'The animator' };
/** `play`: it is about a game. */
export const mindName = (m: Voice, play = false, topic?: Topic, guests: readonly Guest[] = []) => (!isMind(m) ? guests.find((g) => g.id === m)?.name ?? 'Somebody who left' : (topic ? AT_LOOK : { dreamer: 'The dreamer', user: play ? 'The player' : 'The user', doubter: 'The doubter' })[m]);
export const MIND_DOES: Record<Mind, string> = { dreamer: 'Takes it somewhere new', user: 'Thinks as someone using it', doubter: 'Finds what goes wrong, and a way out' };
export const FIND_NAMES: Record<FindKind, string> = { colours: 'Colours', light: 'Light', mood: 'Mood', movement: 'Movement', made: 'How it’s made', idea: 'The idea in it' };
export const isFindKind = (v: unknown): v is FindKind => FIND_KINDS.some((k) => k === v);
/** A note on an idea: from one of the three, or from the person to them. */
export interface Remark { by: Voice | 'you'; text: string }
export const MOST_NOTES = 5, NOTE_WORDS = 300;
export const noteFrom = (by: Remark['by'], play = false, topic?: Topic, guests: readonly Guest[] = []) => (by === 'you' ? 'You' : mindName(by, play, topic, guests));

/** Where a card comes from: what players say about a game. `said`: in so many of the `of` reviews that were read. */
export interface Source { name: string; link: string; side: 'praise' | 'complaint'; said: number; of: number }
export const sourceName = (s: Pick<Source, 'side'>) => (s.side === 'praise' ? 'Players like' : 'Players complain');
export interface Asks { answers: string[]; given?: string }
/** A thought on the ideas board. `from`: the thoughts it grew out of; one that isn't there anymore is skipped. */
export interface Thought {
  id: string;
  text: string;
  /** What it would be like, in one sentence. */
  more?: string;
  by: 'you' | 'claude';
  from: string[];
  /** Which of the three it came from. */
  mind?: Voice;
  /** The person wants to go on with it. */
  kept?: true;
  notes?: Remark[];
  /** Its picture: a sketch as svg, or what the person brought as the address of a small jpg. */
  art?: string;
  /** It was found in a picture, and what kind of thing it is. */
  find?: FindKind;
  /** Measured in the picture, not guessed. */
  colours?: string[];
  source?: Source;
  topic?: Topic;
  /** It is a question to the person, with answers to choose from, and what they chose. */
  asks?: Asks;
  x: number;
  y: number;
  at: number;
  /** Its sketch in the studio. */
  drawing?: string;
  /** What the person did with it, and the session that does it. */
  went?: { as: Goes; session: string };
}
export type Goes = 'try' | 'real' | 'keep';
/** `wild`: all three answer; `wilder`: further than this one; `more`: variations of it, or on from what several have in common; `mix`: out of two or more; `change`: the same one, with something different; `answer`: to a note of the person on it. */
export type How = 'wild' | 'wilder' | 'more' | 'mix' | 'change' | 'answer';
export interface Spot { x: number; y: number }
/** Asked for, and not here yet. Without `from` it starts from the app itself. */
export interface Coming { key: string; how: How; from: string[]; spots: Spot[]; /** Missing: it looks for ideas in a picture, or in what players say. */ mind?: Voice; about?: 'players' }
/** What came in so far of what is on its way, also halfway a sketch. */
export interface Part { text: string; more: string; art?: string }
export interface Live { project: string; key: string; parts: Part[] }
/** One small thing to try, made out of what was kept. `of`: the thoughts it came from; `page`: where it stands, once it is made. */
export interface Concept { of: string[]; at: number; name: string; say: string; page?: string; /** So many lines are written. */ lines?: number }
/** `spots`: where the person put an idea that was tried and has no thought here, by its session or its page. */
export interface Storm { thoughts: Thought[]; spots: Record<string, Spot>; coming: Coming[]; /** These don't think along now. */ off: Mind[]; /** Those of the person's own team, also who left but said something here. */ guests?: Guest[]; concept?: Concept; /** The thought that was dropped last can come back. */ back?: true; /** What the person drew on it. */ marks?: Mark[]; /** What the person connected. */ ties?: [string, string][]; /** Whether the ideas are about a game. Left out: only the words tell. */ play?: boolean }

/** Somebody thinks along on it. */
export const isAwake = (b: Pick<Storm, 'off' | 'guests'>) => b.off.length < MINDS.length || !!b.guests?.some((g) => g.on);
export interface StormApi {
  get(project: string): Promise<Storm>;
  add(project: string, text: string, at: Spot, topic?: Topic): Promise<string>;
  /** Answers a question on the board. The same answer again takes it back. */
  answer(project: string, id: string, answer: string): Promise<void>;
  /** The board to think about the look of a new project on, and the thought it starts from. `fresh`: nobody answered that yet. */
  lookBoard(start: string): Promise<{ key: string; id: string; fresh: boolean }>;
  say(project: string, id: string, text: string): Promise<void>;
  move(project: string, id: string, to: Spot): Promise<void>;
  drop(project: string, id: string): Promise<void>;
  /** Hangs a note on it without asking anybody something. The same note again takes it away. */
  note(project: string, id: string, text: string): Promise<void>;
  undrop(project: string): Promise<void>;
  /** Lets them think along. It uses a little of the person's plan. `words`: what should be different, for a change. `seen`: a small jpg of these thoughts with what the person drew on them. */
  wild(project: string, how: How, from: string[], words?: string, seen?: string): Promise<void>;
  /** Keeps a line the person drew. `round`: what it goes round. Gives its name. */
  mark(project: string, m: Omit<Mark, 'id'>, round: string[]): Promise<string>;
  unmark(project: string, ids: string[]): Promise<void>;
  /** Connects two thoughts, or not anymore. */
  tie(project: string, a: string, b: string, on: boolean): Promise<void>;
  /** Stops everything that is on its way. */
  stop(project: string): Promise<void>;
  keep(project: string, id: string, on: boolean): Promise<void>;
  /** Lets one of the three think along, or not. */
  mind(project: string, mind: Voice, on: boolean): Promise<void>;
  /** A picture the person brings along. `small`: how it stands on the board. What makes it work comes beside it. */
  picture(project: string, shown: Shown, small: string, name: string, at: Spot): Promise<string>;
  /** Looks again in a picture that is on the board. */
  look(project: string, id: string): Promise<void>;
  /** What players say about similar games on Steam, as cards. `named`: which games; without it, the ones that come close. */
  players(project: string, named: string): Promise<void>;
  /** Makes one small thing to try out of what was kept. */
  concept(project: string): Promise<void>;
  conceptStop(project: string): Promise<void>;
  onLive(cb: (now: Live) => void): () => void;
  /** The boards that have no project yet, the newest first. */
  loose(): Promise<LooseBoard[]>;
  /** A new board without a project. Gives the name it goes by everywhere a project is asked. */
  begin(): Promise<string>;
  /** Throws a board without a project away. */
  away(key: string): Promise<void>;
  /** What a new project would take along from this board. */
  given(key: string): Promise<Given>;
  /** One quick drawing of it, in the studio. */
  sketch(project: string, id: string): Promise<void>;
  /** The session that goes on with it. */
  went(project: string, id: string, as: Goes, session: string): Promise<void>;
  onChange(cb: (now: { project: string; storm: Storm }) => void): () => void;
}

/** A board that stands by itself, before there is a project. */
export const isLoose = (project: string) => /^idea:[\w-]+$/.test(project);
export interface LooseBoard { key: string; title: string; at: number; ideas: number; kept: number }
/** What goes from a board into a new project. `start`: the new project that it is in already, and that isn't made yet. */
export interface Given {
  key: string;
  /** What the person threw in, in their words, the first one first. */
  said: string[];
  kept: { text: string; more: string; art?: string; source?: Pick<Source, 'name' | 'link' | 'side'> }[];
  /** They didn't want these. */
  gone: string[];
  /** The names of ideas they connected. */
  ties?: [string, string][];
  concept?: { name: string; say: string; html: string };
  /** `words`: how the person says it there, which can be other words than on the board. */
  start?: { id: string; words: string };
}
const line = (t: string) => t.replace(/\s+/g, ' ').trim();
/** The board in words, for everyone who thinks along on the project. `words`: what they have already. */
export function givenText(g: Pick<Given, 'said' | 'kept' | 'gone' | 'ties'> & { concept?: { name: string; say: string } | undefined }, words = ''): string {
  const said = g.said.filter((s) => !words.includes(s));
  const all = [
    ...(g.kept.length ? ['I kept these ideas. Build on them:', ...g.kept.map((k) => `- ${line(k.text)}${k.more ? `: ${line(k.more)}` : ''}${k.source ? ` (what players of ${line(k.source.name)} ${k.source.side === 'praise' ? 'like' : 'complain about'}, and what I take from it)` : ''}`)] : []),
    ...(g.ties?.length ? ['I connected these, because they belong together:', ...g.ties.map(([a, b]) => `- ${line(a)} + ${line(b)}`)] : []),
    ...(said.length ? ['I also threw in:', ...said.map((s) => `- ${line(s)}`)] : []),
    ...(g.concept ? [`I brought it together in one small sketch to try, "${line(g.concept.name)}": ${line(g.concept.say)}`] : []),
    ...(g.gone.length ? ['I dropped these, so leave them out:', ...g.gone.map((t) => `- ${line(t)}`)] : []),
  ];
  return all.length ? `From my idea board, where I brainstormed about this first.\n${all.join('\n')}` : '';
}

/** How big a card is at least taken to be when a place for the next one is looked for. */
export const WIDE = 260, TALL = 104;
const /** Two lines that say where it is from. */ SOURCE = 40, /** One answer to choose. */ ANSWER = 42, SKETCH = 164, AIR = 26, /** The notes stick out at the side. */ NOTES = 48, /** Under a thought of the person's own there is room for three. */ NOTE = 66, /** What a tried idea can need, where its words aren't known. */ TRIED = 250, /** And what is still to be thought up. */ COMES = 292;
/** So many thoughts can be taken together. */
export const MOST_TOGETHER = 8;
export const COUNT: Record<Exclude<How, 'wild'>, number> = { wilder: 2, more: 3, mix: 1, change: 1, answer: 1 };
export interface Box extends Spot { tall: number }
/** How tall a card gets with these words, rather a line too many than one too few. */
export const tallOf = (text = '', more = '') => Math.max(TALL, 54 + Math.ceil(text.length / 27) * 20 + (more ? 6 + Math.ceil(more.length / 34) * 19 : 0));
export const boxOf = (t: Spot & Partial<Pick<Thought, 'text' | 'more' | 'drawing' | 'art' | 'notes' | 'by' | 'source' | 'asks'>>): Box => ({ x: t.x, y: t.y, tall: tallOf(t.text, t.more) + (t.source ? SOURCE : 0) + (t.asks?.answers.length ?? 0) * ANSWER + (t.drawing || t.art ? SKETCH : (t.by === 'you' ? 3 : t.notes?.length ?? 0) * NOTE) });
export const comingBox = (at: Spot): Box => ({ x: at.x, y: at.y, tall: COMES });
export const triedBox = (at: Spot): Box => ({ x: at.x, y: at.y, tall: TRIED });

export const hits = (a: Box, b: Box, air = AIR) => Math.abs(a.x - b.x) < WIDE + (air > 0 ? air + NOTES : air) && a.y < b.y + b.tall + air && b.y < a.y + a.tall + air;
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
    const at = freeSpot(t.at ?? { x: -560, y: -250 }, all, t.tall);
    all.push({ ...at, tall: t.tall });
    moves.set(t.key, at);
  }
  return moves;
}
/** One card and what sticks out of it, across and down. */
const [COLUMN, ROW] = [WIDE + NOTES + AIR + 14, COMES + AIR + 22];
/** Places for new thoughts, in rows around the ones they grow out of: first beside them, then above, because a screen is wide. Further on they lead away from where that one came from. */
export function spread(from: Box[], n: number, taken: Box[], before?: Spot): Spot[] {
  const mid = from.length ? { x: from.reduce((s, b) => s + b.x, 0) / from.length, y: from.reduce((s, b) => s + b.y, 0) / from.length } : { x: 0, y: 0 };
  const back = before ? { x: Math.sign(Math.round((before.x - mid.x) / COLUMN)), y: Math.sign(Math.round((before.y - mid.y) / ROW)) } : { x: 0, y: 0 };
  const cells = Array.from({ length: 23 * 23 }, (_, i) => ({ x: (i % 23) - 11, y: Math.floor(i / 23) - 11 }))
    .map((c) => ({ ...c, far: c.x ** 2 + (c.y * (c.y > 0 ? 2 : 1.3)) ** 2 + (c.x * back.x + c.y * back.y > 0 ? 3 : 0) })).sort((a, b) => a.far - b.far || a.x - b.x);
  const all = [...taken], spots: Spot[] = [];
  for (const c of cells) {
    if (spots.length === n) break;
    // not quite in line, as one hangs things on a wall
    const at = { x: Math.round(mid.x + c.x * COLUMN + ((c.y * 5) % 7)), y: Math.round(mid.y + c.y * ROW + ((c.x * 7 + c.y) % 10)) };
    if (all.some((b) => hits({ ...at, tall: COMES }, b))) continue;
    all.push({ ...at, tall: COMES });
    spots.push(at);
  }
  while (spots.length < n) { const at = freeSpot(mid, all, COMES); all.push({ ...at, tall: COMES }); spots.push(at); }
  return spots;
}

/** What the agent gets: the words from the box, and the plan the dialog promised. Without Cairvio nothing else holds the agent back, so it is said in the message. */
export const makeIt = (words: string, cairvio: boolean) => (cairvio ? `/work ${/^#?\d/.test(words.trim()) ? 'This is an idea, not a card: ' : ''}${words.trim()}` : `${words.trim()}\n\nMake a plan first, and wait for my yes before you change anything.`);
