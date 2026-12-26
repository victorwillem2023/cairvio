// The map of a project: every part a card that lies where the person put it, with smaller parts inside. A project begins with one part, and
// the rest stays out of sight until the person turns it on, or until something in the project is a reason to offer it.
import { list, NOTHING, type Content } from './content';
import { grownOf, sizeOf } from './gamemap';
import type { Ground } from './world';
import type { PartCode } from './partcode';
import { changedBelow, codeMoved, inside, isBack, names, stageOf, usedBy, usesOf, type How, type NextVersion, type Piece, type PieceMore, type Pieces, type PartStep, type When } from './rounds';
import type { JourneyNow, Plan } from './journey';
import { worthAsking } from './together';

/** Views beside the map, which is always there. Only what is really built stands here. */
export const VIEWS = ['next', 'pairs', 'systems', 'journey', 'stages', 'days'] as const;
export type ViewKey = (typeof VIEWS)[number];
/** What can stand on the page of a part. Any other name is a heading of the person's own. */
export const BLOCKS = ['is', 'inside', 'asks', 'needs', 'tests', 'days', 'near', 'meets', 'versions', 'code'] as const;
export type BlockKey = (typeof BLOCKS)[number];
/** `b`: a block Cairvio knows, or `own:` with the heading on the page. */
export interface Block { b: string; wide?: true; /** Taken off: it stands in the list so it doesn't come back by itself. */ off?: true }
export type Spot = [number, number];
/** A group the person named themselves. `meets`: its parts can affect each other and other rules in Together. */
export interface MapGroup { key: string; name: string; meets?: true }
/** How the person looks at the parts. It says nothing about the parts themselves, so it stays out of their pages. */
export interface MapKept {
  at: Record<string, Spot>;
  blocks: Record<string, Block[]>;
  on: ViewKey[];
  /** What got "Not now", with what it was about then. */
  later: Record<string, string>;
  /** Groups the person named, also while nothing is in them. */
  groups: MapGroup[];
  /** The sessions that work on a part, the newest last. */
  work: Record<string, string[]>;
  /** The shelves that stand beside each other in Systems, by name. Left out: those that meet most. */
  shelves?: string[];
  /** The suggestions are folded away. */
  quiet?: true;
}
export const NOTHING_KEPT: MapKept = { at: {}, blocks: {}, on: [], later: {}, groups: [], work: {} };
export interface MapNow extends Pieces { game: boolean; kept: MapKept; /** Null: nobody chose what goes in it. */ next: NextVersion | null }
export interface PartNow { piece: Piece; more: PieceMore; /** What was there before the last change can still come back. */ back: boolean }
/** A part that Claude thought of. It is nothing yet, until the person keeps it. */
export interface Thought { kind: string; name: string; is: string }
export interface NewPart { kind: string; name: string; is?: string; not?: string; within?: string; uses?: string[] }
/** What can be changed on the page of a part. `was`: how the person saw it, so what an agent wrote meanwhile isn't lost. */
export type Edit =
  | { step: PartStep; from: PartStep | undefined } | { why: string } | { still: true } | { uses: string[] } | { within: string | null }
  | { line: 'What it is' | 'Must not become'; text: string; was: string } | { head: string; text: string; was: string }
  /** "none": what has its name isn't it. Empty: found by the name again. */
  | { code: 'none' | '' }
  /** What happens when it meets that other part; null takes the answer away. `was`: the date of the answer they saw, or nothing. */
  | { meet: string; to: { how: How; says: string } | null; was: string }
  /** The person makes it alone, or agents may work on it again. */
  | { mine: boolean }
  | { ask: string } | { answer: string; to: string } | { made: string; done: boolean } | { grow: string } | { tried: string; people: number };
/** `only` what is given changes; a spot or a list of null is forgotten. */
export type KeptChange = { at?: Record<string, Spot | null>; blocks?: Record<string, Block[] | null>; on?: ViewKey[]; later?: Record<string, string>; group?: { key: string; name: string; meets?: boolean }; work?: { key: string; session: string }; quiet?: boolean; /** Null: those that meet most again. */ shelves?: string[] | null };
export interface MapApi {
  get(project: string): Promise<MapNow>;
  part(project: string, key: string): Promise<PartNow>;
  make(project: string, part: NewPart): Promise<PartNow>;
  edit(project: string, key: string, edit: Edit): Promise<PartNow>;
  /** Puts the page back as it was before the last change here, or brings back a part that was thrown away. */
  back(project: string, key: string): Promise<void>;
  remove(project: string, key: string): Promise<void>;
  keep(project: string, change: KeptChange): Promise<MapKept>;
  /** What the code says about every part. It takes longer than the pages, so it comes after them. */
  code(project: string): Promise<Record<string, PartCode>>;
  /** What the game's own files hold. `mark`: what the window has already; null when that is still so. */
  content(project: string, mark: string): Promise<Content | null>;
  /** The tiles of one level. Null when it can't be drawn. */
  ground(project: string, file: string, part?: string): Promise<Ground | null>;
  /** Pictures of the game, by their file. */
  pictures(project: string, files: string[]): Promise<Record<string, string>>;
  /** What belongs to the whole journey, and what players really did. */
  journey(project: string): Promise<JourneyNow>;
  plan(project: string, to: Plan, was: Plan | null): Promise<Plan>;
  /** When parts come; null takes them off the line. `was`: how the person saw each of them. */
  when(project: string, to: Record<string, When | null>, was: Record<string, When | null>): Promise<void>;
  /** `was`: how the person saw it. */
  next(project: string, to: NextVersion, was: NextVersion | null): Promise<NextVersion | null>;
  /** The version went to somebody: its name and its parts stay on the page, and the next one can be chosen. */
  finish(project: string, was: NextVersion): Promise<null>;
  /** A few parts to begin with, out of what the project says about itself. */
  think(project: string): Promise<Thought[]>;
  /** The person leaves the page: what they changed is committed. */
  leave(project: string): Promise<void>;
}

const KINDS = {
  game: { mechanic: 'What you do', system: 'What runs below', place: 'Places', quest: 'Story', character: 'Characters' },
  app: { action: 'What you do', page: 'Screens', system: 'What runs below' },
} as const;
const BUILTIN = new Set([...Object.keys(KINDS.game), ...Object.keys(KINDS.app), 'other']);
/** Whether a group is one the person made themselves, rather than one of Cairvio's built-in kinds. */
export const isOwnGroup = (kind: string) => !BUILTIN.has(kind);
/** The groups a new part can go in, with the person's own after them. */
export const kindsOf = (game: boolean, groups: MapKept['groups'] = []): [string, string][] => { const all = Object.entries(KINDS[game ? 'game' : 'app']); return [...all, ...groups.filter((g) => !all.some(([k]) => k === g.key)).map((g): [string, string] => [g.key, g.name])]; };
export const kindName = (kind: string, kinds: readonly [string, string][]) => kinds.find(([k]) => k === kind)?.[1] ?? (kind === 'other' ? 'Other parts' : { ...KINDS.game, ...KINDS.app }[kind as 'system'] ?? `${kind.charAt(0).toUpperCase()}${kind.slice(1).replaceAll('_', ' ')}`);
export const groupKey = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[_\d]+|_+$/g, '').slice(0, 40);

export const STEP_NAMES: Record<string, string> = { dream: 'Dream', try: 'Try', shape: 'Shape', test: 'Test', good: 'Good for now' };
export const stepName = (s: PartStep | undefined) => (s === undefined ? '' : Object.hasOwn(STEP_NAMES, s) ? STEP_NAMES[s]! : s);

/** The parts around it, the outermost first. A page can name a part that is gone, or two can name each other: then it lies on top. */
export function around(all: ReadonlyMap<string, Piece>, key: string): string[] {
  const out: string[] = [];
  for (let up = all.get(key)?.within; up && all.has(up); up = all.get(up)!.within) { if (up === key || out.includes(up)) return []; out.unshift(up); }
  return out;
}

/** Who lies in whom, looked up once for all parts. */
export function lookIn(pieces: readonly Piece[]) {
  const of = new Map(pieces.map((p) => [p.key, p])), up = new Map(pieces.map((p) => [p.key, around(of, p.key)])), layers = new Map<string, Piece[]>();
  for (const p of pieces) { const at = up.get(p.key)!.at(-1) ?? '', l = layers.get(at); if (l) l.push(p); else layers.set(at, [p]); }
  return {
    of, up: (key: string) => up.get(key) ?? [], in: (key: string) => layers.get(key) ?? [],
    /** The card on a layer that holds a part. Empty: it lies somewhere else. */
    on: (key: string, layer: string) => { const l = [...(up.get(key) ?? []), key], i = layer ? l.indexOf(layer) + 1 : 0; return layer && !i ? '' : l[i] ?? ''; },
  };
}
export type Looked = ReturnType<typeof lookIn>;

// the numbers at which something is worth an offer are guesses, so they stand together
const LIMITS = { stages: 8, steps: 3, days: 3, places: 3, more: 7, made: 3, all: 12 };
/** So many suggestions at once: one as long as there is little, so the first day isn't a list. */
export const mostIdeas = (parts: number) => (parts > LIMITS.more ? 3 : 1);
/** Search and "Show all" come when there is something to search in. */
export const NEEDS = { search: 8, all: 4 };
export const isAgain = (p: Piece) => p.rounds.some((r, i) => i > 0 && isBack(p.rounds[i - 1]!.step, r.step));

export interface Offer { view: ViewKey; title: string; why: string }
export const VIEW_SAYS: Record<ViewKey, { name: string; says: string }> = {
  next: { name: 'Next version', says: 'The few parts that have to be ready together, and what can wait.' },
  pairs: { name: 'Together', says: 'Which parts meet, where, and what happens then.' },
  systems: { name: 'Game map', says: 'Your places, enemies, items and shops in the shape of your game. It grows along with it.' },
  journey: { name: 'Journey', says: 'When somebody gets where, what they learn on the way, and what comes too early.' },
  stages: { name: 'By stage', says: 'All parts in a row, from dream to good for now.' },
  days: { name: 'What happened', says: 'When a part moved, and why it was opened again.' },
};
export const offerName = (view: ViewKey) => `view ${view}`;
/** One view that would help now, always with a reason out of this project. Once it got "Not now" it is only turned on by hand. */
export function offerOf(pieces: readonly Piece[], kept: MapKept, next: NextVersion | null = null, content: Content = NOTHING): Offer | null {
  const free = (v: ViewKey) => !kept.on.includes(v) && kept.later[offerName(v)] === undefined;
  const steps = new Set(pieces.flatMap((p) => (p.step ? [p.step] : []))).size, again = pieces.filter(isAgain).length;
  const made = pieces.filter((p) => stageOf(p.step) >= 3).length;
  if (free('next') && (made >= LIMITS.made || pieces.length >= LIMITS.all)) return { view: 'next', title: 'Choose what goes in the next version', why: made >= LIMITS.made ? `${made} parts are made. Which few have to be ready together, so somebody can try it?` : `You have ${pieces.length} parts. Nobody can finish all of them at once, so choose the few that come first.` };
  const ask = free('pairs') ? worthAsking(pieces, next, kept.groups) : undefined;
  if (ask) return { view: 'pairs', title: 'See how your parts work together', why: `“${ask.a.name}” and “${ask.b.name}” meet in ${names(ask.via)}. Nobody said yet what happens then.` };
  const no = kept.later[offerName('systems')], grown = !kept.on.includes('systems') && (no === undefined || sizeOf(content) >= Number(no) * 2) ? grownOf(content) : null;
  if (grown) return { view: 'systems', title: 'Your game is big enough for a map', why: grown };
  const places = pieces.filter((p) => p.kind === 'place').length;
  if (free('journey') && places >= LIMITS.places) return { view: 'journey', title: 'See the journey through your game', why: `You have ${places} places. Put them in the order in which somebody gets there, and see what comes too early.` };
  if (free('stages') && pieces.length >= LIMITS.stages && steps >= LIMITS.steps) return { view: 'stages', title: `See your ${pieces.length} parts by stage`, why: `They are on ${steps} different stages by now. In a row you see which ones are still a dream.` };
  if (free('days') && again >= LIMITS.days) return { view: 'days', title: 'Keep the reasons together', why: `${again} parts were opened again. This shows when, and why.` };
  return null;
}

/** The blocks a page has: how the person left them, and otherwise the ones that have something in them. */
export function blocksOf(p: Piece, more: PieceMore, all: readonly Piece[], kept: Block[] | undefined): Block[] {
  const own = more.others.map((o): Block => ({ b: `own:${o.head}` }));
  const full: Record<BlockKey, boolean> = {
    meets: Boolean(p.meets?.length) || all.some((x) => x.meets?.some((m) => m.with === p.key)),
    is: true, inside: more.made.length > 0 || inside(all, p.key).length > 0, asks: more.questions.length > 0, needs: more.needs.length > 0, versions: more.versions.length > 0,
    tests: more.tests.length > 0, days: p.rounds.some((r) => r.why), code: Boolean(p.real?.files.length || p.real?.gone.length), near: usesOf(p).some((u) => all.some((x) => x.key === u)) || usedBy(all, p.key).length > 0,
  };
  const now: Block[] = [...BLOCKS.filter((b) => full[b]).map((b): Block => (b === 'near' || b === 'meets' || b === 'needs' ? { b, wide: true } : { b })), ...own];
  // what an agent added meanwhile comes behind, and a heading that is gone from the page falls off
  return kept ? [...kept.filter((k) => !k.b.startsWith('own:') || own.some((o) => o.b === k.b)), ...now.filter((n) => !kept.some((k) => k.b === n.b))] : now;
}
export const isOld = (all: readonly Piece[], p: Piece) => codeMoved(p) || changedBelow(all, p).length > 0;
