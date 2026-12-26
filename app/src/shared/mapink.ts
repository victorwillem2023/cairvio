// What the person and the agents mark on the map of a project. A mark stands on parts, or on an empty spot, and everything said about it stays there.
import type { Lying, Mark } from './ink';
import { meant, pointsOf, toLine } from './ink';
import type { Helper } from './roles';
import type { Looked, Spot } from './partmap';
import type { Part } from './colours';

export interface Word { by: Helper | 'you'; text: string; /** It is a question, with answers to pick from. */ ask?: string[] }
/** A part somebody suggests. It is nothing in the project until the person keeps it. `uses`: keys of parts. */
export interface Suggested { by: Helper; kind: string; name: string; is: string; uses: string[] }
export interface MapMark {
  id: string;
  /** An agent left it by itself. Missing: the person did. */
  by?: Helper;
  /** Keys of the parts it is about. Empty: a spot where nothing lies. */
  on: string[];
  /** For an empty spot: the layer it lies on, where, and the parts next to it. */
  layer: string; at: Spot; near: string[];
  /** It is about the whole map. */
  whole?: true;
  /** What was drawn, counted from the first part. Without a line the window draws it: a circle for a ring, and an arrow from the first part to the second for two. */
  line?: number[]; ring?: true;
  /** What it is, when somebody asked for it by a word. */
  name?: string;
  /** Its colours. Without them it has the colour of whoever made it. `parts`: which points are what, such as the roof. */
  hue?: string; parts?: Part[];
  said: Word[];
  offer?: Suggested;
  /** Names of parts the person didn't want here. */
  no: string[];
  /** The part that came out of it. */
  made?: string;
  /** The made thing this is the drawing of, once it was saved or used somewhere else. */
  of?: string;
}
export type NewMark = Pick<MapMark, 'on' | 'layer' | 'at' | 'near' | 'line' | 'ring' | 'whole' | 'name' | 'hue' | 'parts'>;
export interface Busy { by: Helper; /** Missing: it waits until another one is done. */ runs?: true }
export interface MapInk {
  marks: MapMark[];
  busy: Record<string, Busy>;
  /** Why no answer came, by mark. */
  failed: Record<string, string>;
  /** The maker looks over the whole map. */
  looking: boolean;
}
export const NO_INK: MapInk = { marks: [], busy: {}, failed: {}, looking: false };
export type InkChange =
  | { put: NewMark } | /** A whole mark as it was, or changed: it keeps its id, and what was said on it. */ { lay: MapMark } | { drop: string } | { say: string; on: string }
  /** The suggested part is refused, or it became this part, or that was taken back. */
  | { refuse: string } | { kept: string; as: string } | { again: string; offer: Suggested };
export interface Called { role: Helper; words: string; on: string[]; /** Where the person is now. */ layer?: string }
export interface MapInkApi {
  get(project: string): Promise<MapInk>;
  /** Gives the id of a new mark, or nothing. */
  change(project: string, change: InkChange): Promise<string>;
  /** Lets one of them answer on these marks. It comes back at once; the answers come through onChange. `seen`: what was drawn, as a jpg for each mark. */
  ask(project: string, ids: string[], by: Helper, seen?: Record<string, string>): Promise<void>;
  /** Calls one of them by its role: it answers on these parts, or about the whole map when there are none. Gives the id of the mark it stands on. `words`: what is asked, without the name. */
  call(project: string, asked: Called): Promise<string>;
  /** The maker looks over the map, and leaves a few marks where it sees something. */
  look(project: string): Promise<void>;
  stop(project: string): Promise<void>;
  onChange(cb: (now: { project: string; ink: MapInk }) => void): () => void;
}

export const MOST_INK = 80, MOST_WORDS = 800, MOST_ASKED = 6;
/** The person said or drew the last thing, and nobody answered yet. */
export const isWaiting = (m: MapMark, busy: MapInk['busy']) => !busy[m.id] && !m.made && (m.said.at(-1)?.by ?? 'you') === 'you';
/** The person makes this part, so agents keep off. It stands on its page, where every agent reads it. */
export const MAKER = 'the person';
export const isMine = (p: { own: Record<string, string> } | undefined) => p?.own.maker === MAKER;

/** What a line on the map stands for. */
export function markOf(points: { x: number; y: number }[], cards: Lying[], layer: string): NewMark {
  const m = meant(points, cards), on = m.as === 'ring' ? m.ids : m.as === 'tie' ? [m.a, m.b] : m.on ? [m.on] : [], first = cards.find((c) => c.id === on[0]), start = points[0]!;
  const far = (c: Lying) => Math.hypot(c.x + c.wide / 2 - start.x, c.y + c.tall / 2 - start.y);
  return {
    on, layer, at: [Math.round(start.x), Math.round(start.y)], near: on.length ? [] : [...cards].sort((a, b) => far(a) - far(b)).slice(0, 2).map((c) => c.id),
    ...(m.as === 'tie' ? {} : { line: toLine(points, first) }), ...(m.as === 'ring' ? { ring: true as const } : {}),
  };
}
/** What was marked, in words. The same words go to the agent. */
export function markSays(m: MapMark, name: (key: string) => string | undefined): string {
  const all = m.on.flatMap((k) => name(k) ?? []), list = all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}` : all[0] ?? '';
  if (m.whole) return 'The whole map';
  if (!all.length) { const near = m.near.flatMap((k) => name(k) ?? []); return `${m.line && m.name ? `The ${m.name}` : 'An empty spot'}${near[0] ? ` near ${near[0]}` : ''}`; }
  return m.on.length === 2 && all.length === 2 && !m.line ? `From ${all[0]!} to ${all[1]!}` : list;
}
/** The marks on one layer. One whose parts are all gone from the project says nothing anymore, and comes back with them. */
export const marksOn = (marks: readonly MapMark[], looked: Looked, layer: string) => marks.flatMap((m): MapMark[] => {
  const on = m.on.filter((k) => looked.of.has(k)), lies = on[0] ? looked.up(on[0]).at(-1) ?? '' : m.layer;
  if ((m.on.length && !on.length) || lies !== layer || (m.layer && !on.length && !looked.of.has(m.layer))) return [];
  // its points are counted from a part that is gone, so what was drawn has no place anymore
  const { line, parts: _of, ...bare } = m;
  return [on.length === m.on.length ? m : { ...(on[0] === m.on[0] || !line ? m : bare), on }];
});
/** The points of a mark on the map, from where its first part lies now. */
export const drawnAt = (m: MapMark, spots: Record<string, Spot>) => { const s = m.on[0] ? spots[m.on[0]] : ([0, 0] as Spot); return m.line && s ? pointsOf(m as Pick<Mark, 'line'>, { x: s[0], y: s[1] }) : []; };
