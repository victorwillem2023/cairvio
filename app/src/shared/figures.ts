// The figures of the tools that the window draws itself. The data comes from the tool, never from the words of an agent.

export type Lane = 'doing' | 'start' | 'waits' | 'later';
/** `id`: its number, or the name of its repository with it. `why`: why it waits. `frees`: how many cards of this figure wait for it. */
export interface BoardCard { id: string; title: string; size?: string; type?: string; goal?: true; why?: string; frees?: number }
/** `command`: starts these cards together. */
export interface BoardGroup { command?: string; cards: BoardCard[] }
/** `n`: how many there are in all, which can be more than are shown. */
export interface BoardLane { lane: Lane; n: number; sub: string; groups: BoardGroup[] }
/** `together`: which cards go well together, and why. */
export interface BoardFigure { goal?: string; lanes: BoardLane[]; together: string[] }

export type Mark = 'changed' | 'new' | 'removed';
/** One part of the app with the files in it that change. `n`: how many in all. */
export interface ChangePart { name: string; n: number; files: { title: string; mark: Mark; /** The plan didn't name it. */ unplanned?: true }[] }
/** A value the change moved. `from` and `to`: the numbers, when both are one. */
export interface Moved { title: string; was?: string; now?: string; from?: number; to?: number; /** The value is the same, and only its lines changed. */ same?: true; lines: string[]; why?: string }
/** `way`: how a request goes through the app. `still`: the parts that stay as they are, `quiet` of them in all. */
/** `built`: it is made, and no plan anymore. Then `moved` was read from the code, and `words` are the agent's own. */
/** `n`: how many parts in all. `of`: the topic it is about. */
export interface ChangeFigure { built?: true; of?: string; n: number; moved: Moved[]; words: { title: string; before: string; now: string; unplanned?: true }[]; about: string[]; headline?: string; watch?: string; fits?: string; way: { name: string; does?: string; changes?: true }[]; parts: ChangePart[]; still: string[]; quiet: number; looks: { what: string; says: string }[] }

/** The parts where the code keeps changing. `of`: over how many changes that was counted. */
export interface TroublePart { name: string; of: number; files: { title: string; changes: number; repairs: number }[]; last: { at: string; says: string; repair?: true }[] }
/** `card`: the title of the card that lands there. */
export interface TroubleFigure { of?: string; card?: string; why: string[]; parts: TroublePart[]; still: string[]; quiet: number }

// What an agent tells in a drawing of the window. The words are the agent's; what is counted or added up is done here.

/** What each advisor thinks of each option. `takes`: the option that one would take. */
export interface ViewsFigure { options: { name: string; says?: string }[]; advisors: { role: string; takes?: string; sees: { option: string; says: string }[] }[]; advise: string; why: string; unsure: string[] }
/** `now` and `later`: what it costs more a month, today and with ten times the users. `checked`: when the price was looked up. */
export interface CostRow { what: string; who?: string; now: number; later: number; once?: number; checked?: string }
export interface CostsFigure { money: string; today?: number; rows: CostRow[] }
export interface StackFigure { rows: { part: string; choice: string; why: string; until?: string }[]; left: { what: string; when: string }[] }
export type Wrong = 'two' | 'flag' | 'none' | 'name';
/** The steps of one way through the app, with where each is done now and where it would be. */
export interface JobsFigure { jobs: { job: string; home: string[]; wrong?: Wrong; to?: string }[]; end: string }

/** The sums of a list of costs, without the crumbs of adding up fractions. */
export function sumsOf(c: CostsFigure): { now: number; later: number; once: number } {
  const sum = (pick: (r: CostRow) => number) => Math.round(c.rows.reduce((n, r) => n + pick(r), 0) * 100) / 100;
  return { now: sum((r) => r.now), later: sum((r) => r.later), once: sum((r) => r.once ?? 0) };
}
export const priceOf = (money: string, n: number) => `${n < 0 ? '−' : ''}${money}${/^[A-Z]{3}$/.test(money) ? ' ' : ''}${Math.abs(n).toLocaleString('en', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).replaceAll(',', ' ')}`;

export interface Tile { x: number; y: number; at: number }
/** So many parts are drawn at most; the rest is told in words. */
export const MOST_TILES = 96;
/** The parts of the app as blocks on a floor, the ones that change in front, so they never stand behind another. */
export function floorOf(changes: number, still: number): { tiles: Tile[]; view: [number, number, number, number]; left: number } {
  const all = changes + still, n = Math.min(all, MOST_TILES), side = Math.max(2, Math.ceil(Math.sqrt(n))), W = 22, H = 11;
  const spots = Array.from({ length: n }, (_, i) => [i % side, Math.floor(i / side)] as const)
    // from the back to the front
    .sort(([a, b], [c, d]) => a + b - (c + d) || a - c);
  const tiles = spots.map(([c, r], i) => ({ x: (c - r) * W, y: (c + r) * H, at: n - 1 - i }));
  const xs = tiles.map((t) => t.x), ys = tiles.map((t) => t.y);
  const x = Math.min(...xs) - W, y = Math.min(...ys) - H - 16;
  return { tiles, view: [x, y, Math.max(...xs) + W - x, Math.max(...ys) + H + 4 - y], left: all - n };
}
