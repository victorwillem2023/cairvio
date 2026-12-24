// A window on a part: a page that runs one part of a project alone, before a change and after it. This is what a part draws there, and what differs between two of those.

export type Spot = [x: number, y: number];
/** Names, so a drawing fits the light and the dark. A colour of its own can be written as #rrggbb. */
export const TONES = ['paper', 'land', 'water', 'green', 'stone', 'way', 'ink', 'soft'] as const;
export type Tone = (typeof TONES)[number] | `#${string}`;
export type Drawn =
  | { line: Spot[]; tone?: Tone; width?: number; dashed?: boolean }
  | { area: Spot[]; tone?: Tone }
  | { dot: Spot; size?: number; tone?: Tone }
  | { text: string; at: Spot; size?: number; tone?: Tone }
  /** Pixels, four numbers for each, laid over this part of the drawing. */
  | { pixels: Uint8ClampedArray; across: number; at: Spot; size: Spot };
export type State = Record<string, number | boolean | string | Spot>;
export type Control = { id: string; label: string } & ({ kind: 'slider'; min: number; max: number; step: number; unit?: string } | { kind: 'switch' } | { kind: 'choice'; of: string[] } | { kind: 'point' });
export type Answer = { shapes: Drawn[]; facts?: Record<string, string | number> } | { why: string };
export interface Frame { view: { x: number; y: number; width: number; height: number }; ground: Drawn[]; controls: Control[]; examples: { name: string; state: State }[]; tries: State[]; unit?: { name: string; is: number } }

export type Kind = 'same' | 'turned' | 'moved' | 'one';
export interface Differs { kind: Kind; /** Only in the first, and only in the second. */ gone: Drawn[]; fresh: Drawn[]; /** How long the new lines are, how many other things came or went, and the share of the pixels that changed. */ length: number; /** Lines on the same place that are drawn in another way. */ restyled: number; came: number; went: number; pixels: number }

/** One thing in a drawing: `look` is how it is drawn, `at` the numbers that say where and how large. */
interface Thing { look: string; at: number[]; shape: Drawn }
const long = ([a, b]: Spot[]) => Math.hypot(a![0] - b![0], a![1] - b![1]);
const steps = (l: Drawn[], grain: number): Thing[] => l.flatMap((d) => ('line' in d ? d.line.slice(1).flatMap((q, i): Thing[] => {
  const p = d.line[i]!;
  return long([p, q]) < grain ? [] : [{ look: `${d.tone ?? ''} ${d.width ?? ''} ${d.dashed === true}`, at: [...p, ...q], shape: { ...d, line: [p, q] } }];
}) : []));
const others = (l: Drawn[]): Thing[] => l.flatMap((d): Thing[] => ('area' in d ? [{ look: `area ${d.tone}`, at: d.area.flat(), shape: d }] : 'dot' in d ? [{ look: `dot ${d.tone}`, at: [...d.dot, d.size ?? 0], shape: d }] : 'text' in d ? [{ look: `text ${d.tone} ${d.text}`, at: [...d.at, d.size ?? 0], shape: d }] : []));
/**
 * What is left on both sides once each thing has found its like on the other. The second of two dots on one place counts too.
 * `both`: a line is also the same the other way round. `any`: how it is drawn doesn't matter.
 */
function pair(a: Thing[], b: Thing[], grain: number, { both = false, any = false } = {}): [gone: Thing[], fresh: Thing[]] {
  const cells = new Map<string, Set<Thing>>(), cell = (n: number) => Math.floor(n / grain), key = (t: Thing, x: number, y: number) => `${any ? '' : t.look}|${t.at.length}|${x}|${y}`;
  for (const t of b) { const k = key(t, cell(t.at[0]!), cell(t.at[1]!)); const has = cells.get(k); if (has) has.add(t); else cells.set(k, new Set([t])); }
  const find = (t: Thing, at: number[]) => {
    for (const x of [0, -1, 1]) for (const y of [0, -1, 1]) {
      const here = cells.get(key(t, cell(at[0]!) + x, cell(at[1]!) + y));
      if (here) for (const o of here) if (o.at.every((n, i) => Math.abs(n - at[i]!) < grain)) { here.delete(o); return true; }
    }
    return false;
  };
  const gone = a.filter((t) => !find(t, t.at) && !(both && find(t, [t.at[2]!, t.at[3]!, t.at[0]!, t.at[1]!]))), left = new Set([...cells.values()].flatMap((c) => [...c]));
  return [gone, b.filter((t) => left.has(t))];
}

type Pixels = Extract<Drawn, { pixels: unknown }>;
/** Where two pictures differ, as one see-through picture on top of them. */
function spots(a: Pixels, b: Pixels, grain: number): { over?: Pixels; share: number } {
  if (a.across !== b.across || a.pixels.length !== b.pixels.length || [...a.at, ...a.size].some((n, i) => Math.abs(n - [...b.at, ...b.size][i]!) >= grain)) return { over: b, share: 1 };
  const out = new Uint8ClampedArray(b.pixels.length);
  let n = 0;
  for (let i = 0; i < out.length; i += 4) if ([0, 1, 2, 3].some((k) => Math.abs(a.pixels[i + k]! - b.pixels[i + k]!) > 2)) { n++; out[i] = 240; out[i + 1] = 180; out[i + 2] = 40; out[i + 3] = 190; }
  return n ? { over: { ...b, pixels: out }, share: n / (out.length / 4) } : { share: 0 };
}

/** `grain`: smaller than this is no difference. */
export function differs(a: Answer, b: Answer, grain: number): Differs {
  const none = { gone: [], fresh: [], length: 0, restyled: 0, came: 0, went: 0, pixels: 0 };
  if ('why' in a || 'why' in b) return { ...none, kind: 'why' in a && 'why' in b ? (a.why === b.why ? 'same' : 'moved') : 'one' };
  const [sa, sb] = [steps(a.shapes, grain), steps(b.shapes, grain)], [goneLines, freshLines] = pair(sa, sb, grain, { both: true });
  // a line on the same place that is only drawn in another way is no new line
  const [, newLines] = pair(goneLines, freshLines, grain, { both: true, any: true });
  const [went, came] = pair(others(a.shapes), others(b.shapes), grain);
  const pics = (l: Drawn[]) => l.filter((d): d is Pixels => 'pixels' in d), [pa, pb] = [pics(a.shapes), pics(b.shapes)];
  const seen = pb.map((p, i) => (pa[i] ? spots(pa[i], p, grain) : { over: p, share: 1 })), pixels = Math.max(0, pa.length > pb.length ? 1 : 0, ...seen.map((s) => s.share));
  const moved = goneLines.length || freshLines.length || went.length || came.length || pixels;
  // as they are shown: two decimals
  const facts = (x: { facts?: Record<string, string | number> }) => JSON.stringify(x.facts ?? {}, (_, v) => (typeof v === 'number' ? +v.toFixed(2) : v));
  const turned = !moved && pair(sa, sb, grain)[0].length > 0;
  return {
    kind: moved ? 'moved' : turned ? 'turned' : facts(a) !== facts(b) ? 'moved' : 'same',
    gone: [...goneLines, ...went].map((t) => t.shape), fresh: [...[...freshLines, ...came].map((t) => t.shape), ...seen.flatMap((s) => (s.over ? [s.over] : []))],
    length: newLines.reduce((n, { shape }) => n + ('line' in shape ? long(shape.line) : 0), 0), restyled: freshLines.length - newLines.length, came: came.length, went: went.length, pixels,
  };
}

const things = (n: number) => (n === 1 ? 'one thing' : `${n} things`);
/** The difference in one sentence. */
export function sentence(d: Differs, a: Answer, unit?: Frame['unit']): string {
  if (d.kind === 'same') return 'Nothing changed here.';
  if (d.kind === 'one') return 'why' in a ? 'Only the new version gives something here.' : 'Only the old version gives something here.';
  if (d.kind === 'turned') return 'The same lines, but they run in another direction.';
  const said = [
    d.length && unit ? `${(d.length / unit.is).toFixed(1)} ${unit.name} is new` : d.length || (!d.restyled && d.gone.some((g) => 'line' in g)) ? 'other lines' : '',
    d.restyled ? 'some lines are drawn in another way' : '',
    d.came ? `${things(d.came)} came in` : '', d.went ? `${things(d.went)} went away` : '', d.pixels ? `${d.pixels < 0.01 ? 'less than 1' : Math.round(d.pixels * 100)}% of the picture changed` : '',
  ].filter(Boolean).join(', ');
  return said ? `${said[0]!.toUpperCase()}${said.slice(1)}.` : 'It looks the same, but the numbers below it changed.';
}

/** What a page of a window is made from. `was`: missing when there is only the code of now. */
export interface PaneSides { was?: string; now: string }

export interface PaneChange { id: string; title: string; /** When it came in, for one that is in the project. */ at?: number; /** The work it is still being made in. */ session?: string; /** The code that runs here stayed the same in it, as after new comments. */ same?: true }
/** One window. `why`: it can't be opened. `session`: the work it is being made in, as long as there is no window yet. */
export interface PaneRow { id: string; title: string; does: string; why?: string; session?: string }
/** A part that is worth one. `times`: how often it changed in the last month. */
export interface PaneIdea { find: string; name: string; shows: string; times: number }
export interface PanesNow { panes: PaneRow[]; idea?: PaneIdea }
/** `page`: where the window stands. `note`: what the person has to know to read it right. */
export interface PaneOpen { page: string; changes: PaneChange[]; change?: string; note?: string }
