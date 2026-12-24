import type { Actor, Idea } from '../shared/types';

/** Where everything stands on the map in "How it works". Nothing here is drawn. */
export const ROOM = 1100;
const TALL = 54, GAP = 46, MOST = 6;
/** With less room than this the parts get slim: the icon stands above the name, and they stand closer. Below `LEAST` the map is wider than its room. */
const SLIM = 940, LEAST = 470, SLIM_TALL = 70, SLIM_GAP = 14;

export interface Node { key: string; kind: Actor; name: string; /** Every idea it serves, with the step it is there. */ ideas: { name: string; step: number }[]; column: number; x: number; y: number }
export interface Line { idea: string; from: string; to: string }
export interface Atlas { nodes: Map<string, Node>; lines: Line[]; /** Lines the agent told and the code doesn't show. They aren't drawn. */ gone: number; /** Lines nobody could look for in the code. They aren't drawn either. */ unread: number; wide: number; tall: number; high: number; /** How much room it takes from side to side. */ room: number; /** How far a line between two parts of one column goes out: not behind the next column. */ bend: number; slim: boolean }

/** What comes out carries the name of its idea, so no two of them fall together. */
const keyOf = (i: Idea, n: number) => { const s = i.steps[n]!; return s.kind === 'result' ? `result ${i.name}` : s.kind === 'you' ? 'you' : s.who.toLowerCase(); };

/** Every part stands right of all that leads to it. A way that comes back to where it was doesn't count, or it would never end. */
function columns(nodes: Map<string, Node>, ways: Line[]) {
  const after = new Map<string, Set<string>>([...nodes.keys()].map((k) => [k, new Set()]));
  const leads = (from: string, to: string): boolean => from === to || [...after.get(from)!].some((k) => leads(k, to));
  for (const w of ways) if (!leads(w.to, w.from)) after.get(w.from)!.add(w.to);
  const push = (key: string, column: number) => { const n = nodes.get(key)!; if (column <= n.column && column) return; n.column = Math.max(n.column, column); for (const k of after.get(key)!) push(k, n.column + 1); };
  for (const key of nodes.keys()) push(key, 0);
}

/** Every idea laid over the others: a part that serves more ideas stands there once, so you see what the app leans on. `given`: how wide the page is. */
export function layout(ideas: Idea[], given = ROOM): Atlas {
  const slim = given < SLIM;
  const room = slim ? Math.max(given, LEAST) : ROOM;
  const [tall, gap] = slim ? [SLIM_TALL, SLIM_GAP] : [TALL, GAP];
  const down = tall + (slim ? 18 : 28);
  const nodes = new Map<string, Node>();
  const told: (Line & { sure: boolean | null })[] = [];
  for (const i of ideas) i.steps.forEach((s, n) => {
    const key = keyOf(i, n);
    const node = nodes.get(key) ?? { key, kind: s.kind, name: s.kind === 'result' ? i.name : s.who, ideas: [], column: 0, x: 0, y: 0 };
    if (!node.ideas.some((x) => x.name === i.name)) node.ideas.push({ name: i.name, step: n });
    nodes.set(key, node);
    if (n && keyOf(i, n - 1) !== key) told.push({ idea: i.name, from: keyOf(i, n - 1), to: key, sure: i.sure?.[n - 1] ?? null });
  });
  columns(nodes, told);
  const last = Math.max(...[...nodes.values()].map((n) => n.column));
  // more columns than fit: they are pressed together, and what comes out stays on the right
  for (const n of nodes.values()) n.column = n.kind === 'result' ? Math.min(last, MOST - 1) : last < MOST ? n.column : Math.round((n.column * (MOST - 2)) / (last - 1 || 1));
  const at = (n: Node) => n.ideas.reduce((sum, i) => sum + ideas.findIndex((x) => x.name === i.name), 0) / n.ideas.length;
  const rows = [...new Set([...nodes.values()].map((n) => n.column))].sort((a, b) => a - b).map((c) => [...nodes.values()].filter((n) => n.column === c).sort((a, b) => at(a) - at(b)));
  const high = Math.max(Math.max(...rows.map((r) => r.length)) * down, 300);
  const wide = Math.min(slim ? 120 : 216, (room - gap * (rows.length - 1)) / rows.length);
  rows.forEach((r, i) => {
    // a short column is spread over the height, so its lines stay apart
    const each = Math.min(high / r.length, down * 1.7);
    r.forEach((n, j) => { n.x = rows.length > 1 ? (i * (room - wide)) / (rows.length - 1) : 0; n.y = (high - each * r.length) / 2 + each * j + (each - tall) / 2; });
  });
  const lines = told.filter((l) => l.sure).map(({ sure: _sure, ...l }) => l);
  return { nodes, lines, gone: told.filter((l) => l.sure === false).length, unread: told.filter((l) => l.sure === null).length, wide, tall, high, room, bend: slim ? SLIM_GAP : 42, slim };
}

/** A name over at most two lines, as far as it fits in its box. `size` says how long a piece of text is; without it that is its letters. */
export function twoLines(name: string, most: number, size = (text: string) => text.length): string[] {
  const lines = name.split(' ').reduce<string[]>((l, w) => (l.length && size(`${l.at(-1)} ${w}`) <= most ? [...l.slice(0, -1), `${l.at(-1)} ${w}`] : [...l, w]), []);
  const cut = (l: string) => { let n = l.length; while (n > 1 && size(`${l.slice(0, n).trimEnd()}…`) > most) n--; return `${l.slice(0, n).trimEnd()}…`; };
  return (lines.length > 2 ? [lines[0]!, lines.slice(1).join(' ')] : lines).map((l) => (size(l) > most ? cut(l) : l));
}
