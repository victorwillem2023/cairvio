/**
 * How a character moves. The walk of someone on two legs is kept as a few numbers a person can feel, and the poses they changed by hand;
 * Blender makes the movement of it, in the model of the game. Every other movement is made by an agent in Blender, and only played here.
 */
import type { InGame } from './cast';

export const GAIT = {
  stride: [3, 22, 'half the length of a step'], lift: [0, 20, 'how high a foot comes'], bounce: [0, 9, 'how much the body goes up and down'], sink: [0, 12, 'how deep the knees stay bent'], sway: [0, 6, 'how far the hips go over the foot that stands'],
  twist: [0, 25, 'degrees the hips turn with the step'], roll: [0, 12, 'degrees the hips tilt'], lean: [-15, 30, 'degrees the body leans forward, minus is back'], duty: [.51, .75, 'which part of the time a foot stands: higher is heavier and more careful'],
  heel: [0, 40, 'degrees the toes are up when the foot lands'], toe: [0, 55, 'degrees the heel is up when the foot leaves'], swing: [0, 60, 'degrees the arms swing'], armback: [-30, 30, 'degrees the arms hang to the back'], armout: [0, 40, 'degrees the arms are away from the body'],
  elbow: [0, 100, 'degrees the elbows are bent'], nod: [0, 8, 'degrees the head nods'], look: [-30, 30, 'degrees the head looks down, minus is up'], weight: [0, 1.4, 'how heavy each step lands'], out: [-10, 30, 'degrees the feet point outward'],
} as const satisfies Record<string, readonly [least: number, most: number, what: string]>;
export type Gait = Record<keyof typeof GAIT, number>;
/** What can be pulled at by hand. */
export const PULLS = { handL: 'Left hand', handR: 'Right hand', footL: 'Left foot', footR: 'Right foot', hips: 'Hips', head: 'Head' };
export type Pull = keyof typeof PULLS;
export const ACROSS: Record<Pull, Pull> = { handL: 'handR', handR: 'handL', footL: 'footR', footR: 'footL', hips: 'hips', head: 'head' };
export type Spot = [x: number, y: number, z: number];
/** What was changed by hand in each of the eight poses, by its number. */
export type Pulled = Record<string, Partial<Record<Pull, Spot>>>;
export const POSES = ['Left foot lands', 'Sinks', 'Feet pass', 'Rises', 'Right foot lands', 'Sinks', 'Feet pass', 'Rises'];
/** Lengths count for legs of 39 cm and grow with the character. `frames`: how long two steps take, 30 to a second. */
export interface Walk { take: string; gait: Gait; frames: number; pulled: Pulled }
const BASE: Gait = { stride: 12.5, lift: 6, bounce: 3, sink: 3.2, sway: 1.3, twist: 7, roll: 3, lean: 3, duty: .56, heel: 20, toe: 32, swing: 27, armback: 2, armout: 2, elbow: 14, nod: 1.6, look: 0, weight: .3, out: 6 };
export const TAKES: Record<string, { name: string; why: string; frames: number; gait: Gait }> = {
  cheerful: { name: 'Cheerful', why: 'Light on the feet, arms swinging, looking up.', frames: 24, gait: { ...BASE, lift: 7.5, bounce: 4.2, sink: 2.8, swing: 34, elbow: 24, lean: 1, look: -4, sway: 1.6, duty: .53, stride: 15.5 } },
  heavy: { name: 'Heavy', why: 'A long day. The feet drag and the head hangs.', frames: 36, gait: { ...BASE, stride: 10.5, lift: 4, sink: 5.6, sway: 3, twist: 5, roll: 5.5, lean: 9, duty: .62, heel: 12, toe: 22, swing: 13, armback: -3, armout: 4, elbow: 8, nod: 3, look: 9, weight: 1 } },
  brave: { name: 'Brave', why: 'Long quick steps, chest forward, straight ahead.', frames: 20, gait: { ...BASE, stride: 17, lift: 6.5, sink: 4.4, sway: 1.2, twist: 10, roll: 2.5, lean: 6, duty: .53, heel: 26, toe: 38, swing: 36, elbow: 30, look: -6, nod: 1.2 } },
};
export const walkOf = (take: string): Walk => { const t = TAKES[take] ?? TAKES.cheerful!; return { take: take in TAKES ? take : 'cheerful', gait: { ...t.gait }, frames: t.frames, pulled: {} }; };
export const LEAST_FRAMES = 12, MOST_FRAMES = 72, REACH = 45;

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => v !== null && typeof v === 'object' && !Array.isArray(v);
const between = (v: unknown, least: number, most: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(most, Math.max(least, v)) * 100) / 100 : or);
/** A walk with only what it can hold. What doesn't fit stays as it was. */
export function soundWalk(v: unknown, was: Walk = walkOf('cheerful')): Walk {
  const o = isObject(v) ? v : {}, g = isObject(o.gait) ? o.gait : {}, given = isObject(o.pulled) ? o.pulled : was.pulled;
  const pulled = Object.fromEntries(POSES.flatMap((_, i) => {
    const one = (given as Loose)[i], spots = Object.entries(isObject(one) ? one : {}).flatMap(([k, s]) => (k in PULLS && Array.isArray(s) && s.length === 3 && s.some((x) => between(x, -REACH, REACH, 0)) ? [[k, s.map((x) => between(x, -REACH, REACH, 0))]] : []));
    return spots.length ? [[i, Object.fromEntries(spots)]] : [];
  })) as Pulled;
  return { take: typeof o.take === 'string' && o.take in TAKES ? o.take : was.take, frames: Math.round(between(o.frames, LEAST_FRAMES, MOST_FRAMES, was.frames)), gait: Object.fromEntries(Object.entries(GAIT).map(([k, [least, most]]) => [k, between(g[k], least, most, was.gait[k as keyof Gait])])) as Gait, pulled };
}
/** The same movement gives the same print, whatever take it began with. */
export const printOf = ({ gait, frames, pulled }: Walk) => JSON.stringify([Object.keys(GAIT).map((k) => gait[k as keyof Gait]), frames, POSES.map((_, i) => Object.keys(PULLS).map((k) => pulled[i]?.[k as Pull] ?? 0))]);
export const isTake = (w: Walk) => printOf(w) === printOf(walkOf(w.take));

/** What can be turned by feel: each one is one or more of the numbers. */
export interface Feel { name: string; get: (w: Walk) => number; set: (w: Walk, v: number) => Walk; least: number; most: number; step: number; words: (v: number, size: number) => string }
const gait = (w: Walk, set: Partial<Gait>): Walk => ({ ...w, gait: { ...w.gait, ...set } });
export const FEELS: Feel[] = [
  { name: 'Speed', get: (w) => 60 / w.frames, set: (w, v) => ({ ...w, frames: Math.round(60 / v) }), least: 60 / MOST_FRAMES, most: 60 / LEAST_FRAMES, step: .05, words: (v) => `${v.toFixed(1)} steps a second` },
  { name: 'Step', get: (w) => w.gait.stride, set: (w, stride) => gait(w, { stride }), least: 5, most: 20, step: .5, words: (v, size) => `${Math.round(v * 2 * size)} cm` },
  { name: 'Bounce', get: (w) => w.gait.bounce, set: (w, bounce) => gait(w, { bounce, lift: Math.max(0, w.gait.lift + (bounce - w.gait.bounce) * 1.1) }), least: 0, most: 8, step: .1, words: (v) => (v < 1.5 ? 'flat' : v < 4 ? 'a little' : 'a lot') },
  { name: 'Weight', get: (w) => w.gait.weight, set: (w, weight) => { const d = weight - w.gait.weight, g = w.gait; return gait(w, { weight, sink: Math.max(1, g.sink + d * 4), roll: Math.max(0, g.roll + d * 4), sway: Math.max(0, g.sway + d * 2) }); }, least: 0, most: 1.4, step: .05, words: (v) => (v < .25 ? 'light' : v < .75 ? 'normal' : 'heavy') },
  { name: 'Leans', get: (w) => w.gait.lean, set: (w, lean) => gait(w, { lean }), least: -10, most: 25, step: 1, words: (v) => (v < -1 ? 'back' : v < 3 ? 'upright' : 'forward') },
  { name: 'Arms', get: (w) => w.gait.swing, set: (w, swing) => gait(w, { swing }), least: 0, most: 60, step: 1, words: (v) => (v < 10 ? 'still' : v < 30 ? 'calm' : 'wide') },
  { name: 'Looks', get: (w) => -w.gait.look, set: (w, v) => gait(w, { look: -v }), least: -25, most: 20, step: 1, words: (v) => (v < -4 ? 'down' : v < 3 ? 'ahead' : 'up') },
];
const by = (w: Walk, ...all: [name: string, d: number][]) => all.reduce((x, [name, d]) => { const f = FEELS.find((y) => y.name === name)!; return f.set(x, Math.min(f.most, Math.max(f.least, f.get(x) + d))); }, w);
/** One press, without an agent. */
export const NUDGES: [label: string, how: (w: Walk) => Walk][] = [
  ['Heavier', (w) => by(w, ['Weight', .4], ['Leans', 4], ['Looks', -5], ['Arms', -8], ['Speed', -.4])], ['Lighter', (w) => by(w, ['Weight', -.4], ['Bounce', 1.2], ['Looks', 4], ['Leans', -3])], ['Faster', (w) => by(w, ['Speed', .5])], ['Slower', (w) => by(w, ['Speed', -.5])],
  ['Bigger steps', (w) => by(w, ['Step', 2.5])], ['Smaller steps', (w) => by(w, ['Step', -2.5])], ['Calmer arms', (w) => by(w, ['Arms', -12])], ['Sneaky', (w) => by(w, ['Leans', 9], ['Arms', -22], ['Speed', -.6], ['Bounce', -2], ['Looks', 4])],
];
/** Pulls at a part in one pose; with `both` the other side does the same half a round later. */
export function pull(w: Walk, pose: number, part: Pull, by: Spot, both: boolean): Walk {
  const pulled: Pulled = structuredClone(w.pulled), add = (i: number, p: Pull, d: Spot) => { const at = pulled[i] ??= {}, was = at[p] ?? [0, 0, 0]; at[p] = was.map((x, n) => Math.max(-REACH, Math.min(REACH, x + d[n]!))) as Spot; };
  add(pose, part, by);
  if (both) add((pose + 4) % 8, ACROSS[part], [-by[0], by[1], by[2]]);
  return { ...w, pulled };
}
export function putBack(w: Walk, pose: number, both: boolean): Walk { const { [pose]: _, ...rest } = w.pulled; if (both) delete rest[(pose + 4) % 8]; return { ...w, pulled: rest }; }

/** The movement as Blender gets it: how each bone turns from how it stands, in the axes of Blender. `hips`: where they go, in metres. */
export interface Baked { name: string; fps: number; frames: number; metres: number; bones: Record<string, [w: number, x: number, y: number, z: number][]>; hips: Spot[] }
/** `mark`: what it was read from. `print`: the walk that Blender put in the model last, and `stamp` how the model had it then. `asked`: the cards for other movements. */
export interface Moves { walk: Walk | null; mark: string; print?: string; stamp?: string; asked: Record<string, number>; odd?: string[] }
/** The model as the game has it. `stamp`: another file is another one. */
export interface Model { glb: string; stamp: string; /** The file Blender keeps it in. */ blend?: string; /** The print of the walk in it. */ walk?: string }
/** The walk in the model: `none`, `theirs` (Cairvio never put one in), `touched` (somebody changed it after), `since` (the person did), or the `same`. */
export type InModel = 'none' | 'theirs' | 'touched' | 'since' | 'same';
export const inModel = (is: Moves, model: Pick<Model, 'walk'> | null, now: string): InModel => (!model?.walk ? 'none' : !is.print ? 'theirs' : is.stamp !== model.walk ? 'touched' : is.print === now ? 'same' : 'since');
/** `kept`: the name that a walk of somebody else got. `open`: somebody is at work in the model, so no version of it was saved. */
export interface Put { moves: Moves; kept?: string; open?: true }
/** The movements most games need. */
export const USUAL: [name: string, label: string][] = [['idle', 'Stand still'], ['run', 'Run'], ['jump', 'Jump'], ['wave', 'Wave']];
export const MOVE_NAME = /^[a-z][a-z0-9_]{0,39}$/;
export const SKELETON = 'skeleton';
export const labelOf = (name: string) => USUAL.find(([k]) => k === name)?.[1] ?? (name === 'walk' ? 'Walk' : name.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()));
export interface MovesApi {
  get(project: string, key: string): Promise<Moves>;
  /** Refused when the file changed since `moves` was read. */
  save(project: string, key: string, moves: Moves): Promise<Moves>;
  model(project: string, key: string): Promise<Model | null>;
  /** A change in the person's own words. */
  change(project: string, key: string, wish: string): Promise<{ walk: Walk; said: string }>;
  /** Has Blender put it in the model. `print`: the walk it was made of. */
  put(project: string, key: string, baked: Baked, print: string): Promise<Put>;
  /** The last film of a movement in a scene, made by the engine. `make`: a new one. */
  film(project: string, key: string, scene: string, name: string, make: boolean): Promise<InGame>;
  /** Puts making a movement, or a skeleton, on the board and gives the number of its card. */
  card(project: string, key: string, name: string, wish: string): Promise<number>;
  /** Puts pixel pictures in the sprite editor, and gives the id of that drawing. */
  sprite(project: string, name: string, sprite: string): Promise<string>;
  leave(project: string): Promise<void>;
}
