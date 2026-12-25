// The figures of the tools that the window draws itself. The data comes from the tool, never from the words of an agent.

export type Lane = 'doing' | 'start' | 'waits' | 'later';
/** `id`: its number, or the name of its repository with it. `why`: why it waits. `frees`: how many cards of this figure wait for it. */
export interface BoardCard { id: string; title: string; size?: string; type?: string; goal?: true; why?: string; frees?: number }
/** `command`: starts these cards together. */
export interface BoardGroup { command?: string; cards: BoardCard[] }
/** `n`: how many there are in all, which can be more than are shown. */
export interface BoardLane { lane: Lane; n: number; sub: string; groups: BoardGroup[] }
export interface BoardFigure { goal?: string; lanes: BoardLane[] }

export type Mark = 'changed' | 'new' | 'removed';
/** One part of the app with the files in it that change. `n`: how many in all. */
export interface ChangePart { name: string; n: number; files: { title: string; mark: Mark }[] }
/** `way`: how a request goes through the app. `still`: the parts that stay as they are, `quiet` of them in all. */
export interface ChangeFigure { headline?: string; watch?: string; fits?: string; way: { name: string; does?: string; changes?: true }[]; parts: ChangePart[]; still: string[]; quiet: number; looks: { what: string; says: string }[] }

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
