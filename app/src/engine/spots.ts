import { posix } from 'node:path';

// Finds a number where the game keeps it already, such as the health of a wolf in data/enemies.json, so it never has to be written down twice.

type Plain = Record<string, unknown>;
const plain = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v);
const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** `names`: what stood at each `*`. `row`: the same for a person. */
export interface Spot { names: string[]; row: string[]; value: number; from: number; to: number }

const ID = ['id', 'slug', 'key', 'item', 'name'];
const idOf = (v: unknown) => { const id = plain(v) ? ID.map((k) => v[k]).find((x) => typeof x === 'string' || real(x)) : undefined; return id === undefined ? undefined : String(id); };
const spoken = (key: string) => { const s = key.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim(); return s.slice(0, 1).toUpperCase() + s.slice(1); };
const calledIn = (v: unknown, key: string) => { const n = plain(v) ? ['name', 'title', 'display_name'].map((k) => v[k]).find((x) => typeof x === 'string' && x.trim()) : undefined; return typeof n === 'string' ? n.trim() : spoken(key); };

/** Where every number of a JSON file stands, by the way to it. */
function numbersIn(text: string): Map<string, [number, number]> {
  const found = new Map<string, [number, number]>();
  let i = 0;
  const space = () => { while (/[\s\uFEFF]/.test(text[i] ?? '')) i++; };
  const word = (): string => { const from = i++; while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1; i++; return JSON.parse(text.slice(from, i)) as string; };
  const value = (path: string[]): void => {
    space();
    const c = text[i];
    if (c === '"') { word(); return; }
    if (c !== '{' && c !== '[') { const from = i; while (i < text.length && !/[\s,\]}]/.test(text[i]!)) i++; if (/[-\d]/.test(c ?? '')) found.set(JSON.stringify(path), [from, i]); return; }
    const end = c === '{' ? '}' : ']';
    i++;
    let nth = 0;
    for (space(); i < text.length && text[i] !== end; space()) {
      let key = String(nth++);
      if (c === '{') { key = word(); space(); i++; }
      value([...path, key]);
      space();
      if (text[i] === ',') i++;
    }
    i++;
  };
  value([]);
  return found;
}
function inJson(text: string, way: string[]): Spot[] {
  // first the strict reader: a file that is broken stops there, and the search for spots only sees a whole one
  const all: unknown = JSON.parse(text.replace(/^\uFEFF/, '')), at = numbersIn(text), out: Spot[] = [];
  const go = (v: unknown, i: number, path: string[], names: string[], row: string[]): void => {
    if (i === way.length) { const place = at.get(JSON.stringify(path)); if (real(v) && place) out.push({ names, row, value: v, from: place[0], to: place[1] }); return; }
    const step = way[i]!, its: [raw: string, id: string, v: unknown][] = Array.isArray(v) ? v.map((x, n) => [String(n), idOf(x) ?? String(n), x]) : plain(v) ? Object.entries(v).map(([k, x]) => [k, k, x]) : [];
    if (step === '*') { for (const [raw, id, x] of its) go(x, i + 1, [...path, raw], [...names, id], [...row, calledIn(x, id)]); return; }
    const one = its.find(([, id]) => id === step) ?? its.find(([raw]) => raw === step);
    if (one) go(one[2], i + 1, [...path, one[0]], names, row);
  };
  go(all, 0, [], [], []);
  return out;
}
/** A Godot resource: only what it says about itself, and not the smaller ones inside it. */
function inGodot(text: string, way: string[]): Spot[] {
  const start = /^\[resource\][^\n]*$/m.exec(text);
  if (!start || way.length !== 1) return [];
  const own = text.slice(start.index), m = new RegExp(`^${way[0]!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} = (-?\\d+(?:\\.\\d+)?)[ \\t]*\\r?$`, 'm').exec(own);
  if (!m) return [];
  const from = start.index + m.index + m[0].indexOf('= ') + 2;
  return [{ names: [], row: [], value: Number(m[1]), from, to: from + m[1]!.length }];
}
const CAN = /\.(?:json|tres)$/i;
/** The numbers that `way` names in the text of a file. "wolf.hp" is one, "*.hp" the health of everything in it. */
export function spotsIn(text: string, file: string, way: string): Spot[] {
  if (!CAN.test(file)) return [];
  const steps = way.split('.').filter(Boolean);
  return !steps.length ? [] : /\.tres$/i.test(file) ? inGodot(text, steps) : inJson(text, steps);
}
/** What a person calls the thing in a resource: its own name, or that of its file. */
export const resourceName = (text: string, file: string) => /^(?:name|display_name|title) = "([^"\n]+)"/m.exec(text.slice(Math.max(0, text.search(/^\[resource\]/m))))?.[1]?.trim() ?? spoken(posix.basename(file).replace(/\.[^.]+$/, ''));
/** The same text with another number in this spot. A Godot number with a fraction keeps one, or it becomes another sort of number. */
export const withSpot = (text: string, file: string, s: Spot, value: number) => { const is = text.slice(s.from, s.to), put = /\.tres$/i.test(file) && is.includes('.') && Number.isInteger(value) ? `${value}.0` : String(value); return text.slice(0, s.from) + put + text.slice(s.to); };
