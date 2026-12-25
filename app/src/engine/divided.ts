import { partsOf, type Because, type Divided, type Instead, type ShapeRow } from '../shared/divided';

// The shape an agent chose for the code, as it wrote it down for a card (chatcards.ts). A drawing that isn't whole says something else
// than the agent meant, so it is taken as it is or not at all.

const AS = ['sheets', 'floors', 'drawers'] as const;
const MOST_ROWS = 2, MOST_PARTS = 6, BESIDE = 3, NAME = 24, MOST_WISHES = 4, MOST_OTHERS = 3;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const raw = (v: unknown) => (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;

type Line = (v: unknown, most: number) => string;
/** A sentence that is too long ends at a whole word, and shows that it goes on. */
const short = (v: unknown, most: number, line: Line) => { const all = line(v, 1000); return all.length <= most ? all : `${all.slice(0, most - 1).replace(/\s+\S*$/, '')}…`; };
/** A name that has to be cut would no longer be the one that is pointed at. */
const named = (v: unknown, line: Line) => { const all = line(v, 200); return all.length <= NAME ? all : ''; };

function toRows(v: unknown, line: Line): ShapeRow[] | null {
  const rows = list(v).map((x): ShapeRow | null => {
    const r = raw(x), as = AS.find((a) => a === r.as), on = named(r.on, line);
    const parts = list(r.parts).map((p) => (Array.isArray(p) ? p : [p]).map((n) => named(n, line)));
    if (!as || !parts.length || parts.flat().length > MOST_PARTS || parts.some((p) => !p.length || p.length > (as === 'floors' ? BESIDE : 1) || p.includes(''))) return null;
    return r.on === undefined ? { as, parts } : on && as === 'drawers' ? { as, parts, on } : null;
  });
  const whole = rows.filter((r) => r !== null), names = partsOf(whole);
  return whole.length && whole.length === rows.length && rows.length <= MOST_ROWS && new Set(names).size === names.length ? whole : null;
}

/** `line`: how the words of a card are read. */
export function toDivided(v: unknown, line: Line): Divided | null {
  const r = raw(v), name = line(r.name, 40), rows = toRows(r.rows, line);
  if (!name || !rows) return null;
  /** The parts it points at, or null when one isn't in the drawing. */
  const there = (parts: unknown, all: ShapeRow[]) => { const got = list(parts).map((p) => line(p, NAME)), known = partsOf(all); return got.length && got.every((p) => known.includes(p)) ? got : null; };
  const because = list(r.because).map((x): Because | null => {
    const b = raw(x), want = short(b.want, 80, line), so = short(b.so, 100, line), why = short(b.why, 260, line), parts = there(b.parts, rows);
    return want && so && parts ? { want, so, parts, ...(why ? { why } : {}) } : null;
  });
  const instead = list(r.instead).map((x): Instead | null => {
    const o = raw(x), its = toRows(o.rows, line), other = line(o.name, 40), but = short(o.but, 240, line), parts = its && there(o.parts, its);
    return its && other && other !== name && but && parts ? { name: other, but, rows: its, parts } : null;
  });
  if (!because.length || because.length > MOST_WISHES || !instead.length || instead.length > MOST_OTHERS || because.includes(null) || instead.includes(null)) return null;
  const others = instead as Instead[];
  return new Set(others.map((o) => o.name)).size === others.length ? { name, rows, because: because as Because[], instead: others } : null;
}

export const saidInDivided = (d: Divided): string[] => [d.name, ...partsOf(d.rows), ...d.because.flatMap((b) => [b.want, b.so, b.why ?? '']), ...d.instead.flatMap((o) => [o.name, o.but, ...partsOf(o.rows)])];

/** The shape as a choice that can be weighed, in the way the ones on "How it works" are. */
export const asChoice = (title: string, d: Divided) => ({
  idea: { name: title, idea: `What the owner wants: ${d.because.map((b) => b.want).join('; ')}`, steps: [], decisions: [] },
  choice: { about: `How should the code be divided? ${d.name} means: ${d.rows.map((r) => `${r.as} (${r.parts.map((p) => p.join(' beside ')).join(', ')})${r.on ? ` on ${r.on}` : ''}`).join(' and ')}. Nothing of it is built yet.`, options: [{ what: d.name, good: d.because.map((b) => b.so).join('; '), bad: '', chosen: true as const }, ...d.instead.map((o) => ({ what: o.name, good: '', bad: o.but }))] },
});
/** What the person wants instead. It begins like every answer on a card, so it never counts as a yes to a step. */
export const otherShape = (title: string, d: Divided, to: string, doubt?: string) => `On your card “${title}” I answered:\n${doubt ? `- “What bothers you?”: “${doubt}”\n` : ''}- “How should the code be divided, instead of ${d.name}?”: “${to}”`;
