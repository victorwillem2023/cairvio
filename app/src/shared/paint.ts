import type { PaintSaved } from './painted';

// Painting a material on a 3D model: every stroke is kept as what the hand did, so it can be hidden, taken back or done again.

/** One stroke. `at`: for each point where it touched the model and how the surface faced there (x, y, z, nx, ny, nz), and how hard, from 0 to 1. */
export interface Stroke { id: string; material: string; /** How wide the brush was, in metres. */ size: number; /** How strong, from 0 to 1. */ power: number; at: number[]; /** Left out for now. */ hidden?: true }
/** What was painted on one model. `amount` and `age`: for each material how much of it shows and how old it looks, for all its strokes at once. */
export interface Painted { strokes: Stroke[]; amount: Record<string, number>; age: Record<string, number> }
/**
 * A material that can be painted, in one file of its own. `glsl` is one function,
 * `void lay(inout Surf s, vec3 p, vec3 n, float m, float amount, float age)`: it changes the surface `s` (colour, roughness, metal, coat, height)
 * at the place `p` that faces `n`, where `m` says how much was painted there. `runs`: it runs down what stands upright.
 */
export interface PaintMaterial { name: string; description: string; runs?: true; glsl: string }
export interface PaintApi {
  get(project: string, model: string): Promise<Painted>;
  keep(project: string, model: string, painted: Painted): Promise<void>;
  /** The .glb files in the project, by their place in it. */
  models(project: string): Promise<string[]>;
  /** What is in one of them. */
  model(project: string, model: string): Promise<Uint8Array>;
  /** Writes `<model name> painted.glb` beside the model, never over somebody else's file. */
  save(project: string, model: string, glb: Uint8Array): Promise<PaintSaved>;
  /** Takes the last saved painted model back. */
  unsave(project: string, model: string): Promise<void>;
  /** Makes a copy of the model with a UV layout beside it, using Blender without a window. */
  unwrap(project: string, model: string): Promise<PaintSaved>;
  /** Takes the unwrapped copy back. */
  ununwrap(project: string, model: string): Promise<void>;
  /** Whether Blender is on this computer. */
  blender(): Promise<boolean>;
}
export const NO_PAINT: Painted = { strokes: [], amount: {}, age: {} };
/** So many numbers a point has. */
export const POINT = 7;
export const MOST_STROKES = 400, MOST_POINTS = 600;
/** “A bit more” is this much more. */
export const STEP = 1.18;
const LEAST = .2, MOST = 3, YOUNG = .35;
const within = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n)), round = (n: number) => Math.round(n * 1000) / 1000;

export const amountOf = (p: Painted, material: string) => p.amount[material] ?? 1;
export const ageOf = (p: Painted, material: string) => p.age[material] ?? YOUNG;
/** One more stroke. Throws when there are too many. */
export function withStroke(p: Painted, s: Stroke): Painted {
  if (p.strokes.length >= MOST_STROKES) throw Error(`There are ${p.strokes.length} strokes on this model. Take some away first.`);
  return { ...p, strokes: [...p.strokes, s] };
}
/** Without its last stroke, and that stroke, to put back. */
export function takenBack(p: Painted): { painted: Painted; stroke: Stroke } | null {
  const stroke = p.strokes.at(-1);
  return stroke ? { painted: { ...p, strokes: p.strokes.slice(0, -1) }, stroke } : null;
}
/** One stroke left out, or shown again. It stays in the list. */
export const shown = (p: Painted, id: string, on: boolean): Painted => ({ ...p, strokes: p.strokes.map((s) => { if (s.id !== id) return s; const { hidden: _, ...bare } = s; return on ? bare : { ...bare, hidden: true as const }; }) });
/** A bit more of a material, or a bit less. `steps`: 1 or -1; half of that for “too much” after a step. */
export const more = (p: Painted, material: string, steps: number): Painted => ({ ...p, amount: { ...p.amount, [material]: round(within(amountOf(p, material) * STEP ** steps, LEAST, MOST)) } });
/** Whether a step that way still changes something. */
export const canMore = (p: Painted, material: string, steps: number) => more(p, material, steps).amount[material] !== round(amountOf(p, material));
export const aged = (p: Painted, material: string, age: number): Painted => ({ ...p, age: { ...p.age, [material]: round(within(age, 0, 1)) } });

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const NAME = /^[\p{L}\p{N} _-]{1,40}$/u;
function strokeIn(v: unknown): Stroke | null {
  if (!isObject(v) || typeof v.id !== 'string' || !v.id || v.id.length > 60 || typeof v.material !== 'string' || !NAME.test(v.material) || !Array.isArray(v.at)) return null;
  const at = v.at.slice(0, MOST_POINTS * POINT), size = Number(v.size), power = Number(v.power);
  if (!at.length || at.length % POINT || !at.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e5) || !(size > 0) || !Number.isFinite(power)) return null;
  return { id: v.id, material: v.material, size: within(size, .001, 100), power: within(power, 0, 1), at: at as number[], ...(v.hidden === true ? { hidden: true as const } : {}) };
}
const numbersIn = (v: unknown, a: number, b: number) => Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter(([k, n]) => NAME.test(k) && typeof n === 'number' && Number.isFinite(n)).slice(0, 60).map(([k, n]) => [k, round(within(n as number, a, b))]));
/** Only what has the right shape comes through, so a damaged file never breaks the window. */
export function paintedIn(v: unknown): Painted {
  if (!isObject(v)) return NO_PAINT;
  return { strokes: (Array.isArray(v.strokes) ? v.strokes : []).slice(0, MOST_STROKES).flatMap((s) => strokeIn(s) ?? []), amount: numbersIn(v.amount, LEAST, MOST), age: numbersIn(v.age, 0, 1) };
}
