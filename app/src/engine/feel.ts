import { readFile, realpath, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import type { Feel, Knob } from '../shared/game';
import { git } from './changes';
import { FEEL_FILE } from './feel-words';
import { HOOK } from './inside';

/**
 * The numbers that decide how a game feels, kept in one file of the game: `feel.json`. The game reads them while it runs, and puts the
 * same object on its window (window.__cairvio.feel). So a slider here changes the running game at once, and "Keep" writes that file.
 *
 *   { "gravity": { "name": "Gravity", "value": 32, "min": 5, "max": 80, "step": 1, "under": "Jumping" } }
 */
const MOST = 40;

/** Runs inside the page, as text. Only plain values come out. */
export function feelPage(hook: string, most: number): unknown {
  const f = (window as unknown as Record<string, { feel?: Record<string, Record<string, unknown>> } | undefined>)[hook]?.feel;
  if (!f || typeof f !== 'object') return null;
  const out: unknown[] = [];
  for (const key of Object.keys(f).slice(0, most)) {
    try {
      const k = f[key];
      if (k && typeof k === 'object') out.push({ key, ...Object.fromEntries(['name', 'under', 'unit', 'value', 'min', 'max', 'step'].map((n) => [n, typeof k[n] === 'number' || typeof k[n] === 'string' ? k[n] : null])) });
    } catch { /* the next one may work */ }
  }
  return out;
}
/** Runs inside the page: gives the game another number, and tells it when it wants to know. */
export function turnPage(hook: string, key: string, value: number): boolean {
  const h = (window as unknown as Record<string, { feel?: Record<string, { value?: unknown }>; felt?: (key: string) => void } | undefined>)[hook];
  if (!h?.feel || !Object.prototype.hasOwnProperty.call(h.feel, key) || typeof h.feel[key]!.value !== 'number') return false;
  h.feel[key]!.value = value;
  try { h.felt?.(key); } catch { /* the number is in, and that is what was asked */ }
  return true;
}
export const lookFeel = () => `(${feelPage.toString()})(${JSON.stringify(HOOK)}, ${MOST})`;
export const turnFeel = (key: string, value: number) => `(${turnPage.toString()})(${JSON.stringify(HOOK)}, ${JSON.stringify(key)}, ${Number(value)})`;

const line = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ').trim().slice(0, most) : '');
const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const spoken = (key: string) => { const s = key.replace(/([\p{Ll}\d])(\p{Lu})/gu, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim(); return s.slice(0, 1).toUpperCase() + s.slice(1); };

/** One number as a slider. Without limits of its own it goes from nothing to three times as much. */
export function knobOf(key: string, v: unknown): Knob | null {
  const k = (typeof v === 'object' && v ? v : {}) as Record<string, unknown>;
  if (!real(k.value) || !key || key.length > 80) return null;
  const wide = Math.abs(k.value) || 1;
  const low = real(k.min) ? k.min : Math.min(0, k.value * 3), high = real(k.max) ? k.max : Math.max(wide, k.value * 3);
  // a value outside its own limits still has to stand on the line
  const min = Math.min(low, high, k.value), max = Math.max(low, high, k.value);
  if (min === max) return null;
  const step = real(k.step) && k.step > 0 && k.step <= max - min ? k.step : 10 ** Math.floor(Math.log10((max - min) / 50));
  const under = line(k.under, 40), unit = line(k.unit, 16);
  return { key, name: line(k.name, 40) || spoken(key).slice(0, 40), ...(under ? { under } : {}), ...(unit ? { unit } : {}), value: k.value, kept: k.value, min, max, step };
}
/** What the page gave. Null when this game has no sliders. */
export function readFeel(from: unknown): Knob[] | null {
  if (!Array.isArray(from)) return null;
  const all = from.slice(0, MOST).flatMap((v: unknown) => { const key = (v as { key?: unknown } | null)?.key; const k = typeof key === 'string' ? knobOf(key, v) : null; return k ? [k] : []; });
  return all.length ? all : null;
}

const parse = (text: string): Record<string, { value?: unknown }> | null => {
  try { const v: unknown = JSON.parse(text.replace(/^\uFEFF/, '')); return typeof v === 'object' && v && !Array.isArray(v) ? v as Record<string, { value?: unknown }> : null; } catch { return null; }
};
/** The file with these numbers, in the folder the game runs from: the one that knows most of them. */
export async function feelFile(folder: string, keys: string[]): Promise<{ path: string; text: string } | null> {
  const all = (await git(folder, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', FEEL_FILE, `**/${FEEL_FILE}`]).catch(() => '')).split('\0').filter(Boolean);
  let best: { path: string; text: string } | null = null, most = 0;
  const home = await realpath(folder).catch(() => folder);
  for (const path of new Set(all)) {
    // a link can lead to a file that isn't the game's
    if (!(await realpath(join(folder, path)).catch(() => '')).startsWith(home + sep)) continue;
    const text = await readFile(join(folder, path), 'utf8').catch(() => ''), v = parse(text);
    const knows = v ? keys.filter((k) => Object.hasOwn(v, k) && real(v[k]?.value)).length : 0;
    if (knows > most) { best = { path, text }; most = knows; }
  }
  return best;
}
/** What the game has now beside what its code says. `before`: what a slider was before it was moved, for one that isn't in a file. */
export async function feelOf(folder: string | null, page: unknown, before?: ReadonlyMap<string, number>): Promise<Feel | null> {
  const knobs = readFeel(page);
  if (!knobs) return null;
  const file = folder ? await feelFile(folder, knobs.map((k) => k.key)) : null, kept = file && parse(file.text);
  return { file: file?.path ?? null, knobs: knobs.map((k) => { const v = kept && Object.hasOwn(kept, k.key) ? kept[k.key]?.value : undefined; return { ...k, kept: real(v) ? v : before?.get(k.key) ?? k.kept }; }) };
}

/** Floating numbers are never written as 0.30000000000000004. */
export const round = (v: number, step: number) => { const places = Math.min(8, Math.max(0, Math.ceil(-Math.log10(step)) + 1)); return Number(v.toFixed(places)); };

/**
 * The same file with other values. Only those numbers change: how the file is laid out, and everything else in it, stays. So what git shows
 * afterwards is exactly what the person moved.
 */
export function withValues(text: string, values: Record<string, number>): string {
  let now = text;
  for (const [key, value] of Object.entries(values)) {
    const at = placeOf(now, key);
    if (!at) throw Error(`“${key}” isn’t in the file with these numbers anymore.`);
    now = now.slice(0, at[0]) + String(value) + now.slice(at[1]);
  }
  return now;
}
/** Where the number of this key stands: the "value" directly in the object of that key at the top. */
function placeOf(text: string, wanted: string): [number, number] | null {
  let i = 0, found: [number, number] | null = null;
  const space = () => { while (/[\s\uFEFF]/.test(text[i] ?? '')) i++; };
  const word = (): string => { const from = i++; while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1; i++; return JSON.parse(text.slice(from, i)) as string; };
  const value = (path: string[]): void => {
    space();
    const c = text[i];
    if (c === '{' || c === '[') {
      const end = c === '{' ? '}' : ']';
      i++;
      for (space(); i < text.length && text[i] !== end; space()) {
        let key = '';
        if (c === '{') { key = word(); space(); i++; }
        value([...path, key]);
        space();
        if (text[i] === ',') i++;
      }
      i++;
    } else if (c === '"') word();
    else {
      const from = i;
      while (i < text.length && !/[\s,}\]]/.test(text[i]!)) i++;
      if (path.length === 2 && path[0] === wanted && path[1] === 'value') found = [from, i];
    }
  };
  value([]);
  return found;
}

/** Puts what the person chose in the game's own code. `picked`: the sliders they moved, and to where: another number can differ because the agent just changed it there. Says what stands there now, and which of them the file doesn't have (`missing`). */
export async function keepFeel(folder: string, page: unknown, picked: ReadonlyMap<string, number>, before?: ReadonlyMap<string, number>): Promise<{ feel: Feel; missing: string[] }> {
  const now = await feelOf(folder, page, before);
  if (!now) throw Error('Your game doesn’t say its numbers right now. Try it again once it runs.');
  if (!now.file) throw Error('The file with these numbers wasn’t found in your game. Ask your agent to put them in one “feel.json”.');
  const file = (await feelFile(folder, now.knobs.map((k) => k.key)))!, there = parse(file.text)!;
  // a slider that wasn't touched stays exactly as it is written
  const has = (key: string) => Object.hasOwn(there, key) && real(there[key]?.value) && now.knobs.some((k) => k.key === key);
  const put = new Map(now.knobs.flatMap((k) => { const v = picked.get(k.key); return v !== undefined && has(k.key) ? [[k.key, round(v, k.step)] as const] : []; }));
  const changed = [...put].filter(([k, v]) => there[k]!.value !== v);
  if (changed.length) await writeFile(join(folder, file.path), withValues(file.text, Object.fromEntries(changed)));
  return { feel: { file: now.file, knobs: now.knobs.map((k) => { const v = put.get(k.key); return v === undefined ? k : { ...k, value: v, kept: v }; }) }, missing: [...picked.keys()].filter((k) => !has(k)) };
}
