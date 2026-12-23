/**
 * A 3D scene as a file of plain data: no code, so an agent can write it and nothing in it can run.
 * Sizes are in metres, turns in degrees, y is up and the floor is at 0. `at` is the middle of the underside of a thing or a part.
 */
import type { From } from './found';

export type Three = [number, number, number];
export type Form = 'box' | 'cylinder' | 'cone' | 'shade' | 'ball' | 'ring';
export type Grain = 'none' | 'wood' | 'cloth' | 'stone';
/** `metal`, `rough`, `clear` (see-through) and `shine` (gives light itself, when the thing is on) go from 0 to 1. */
export interface Material { name: string; colour: string; metal: number; rough: number; clear: number; shine: number; grain: Grain; photo: Photo | null }
/** A real surface, photographed. `across`: how many metres one picture covers. The colour of the material colours it; white leaves it as it is. */
export interface Photo { from: From; name: string; across: number }
export type EffectKind = 'glow' | 'smoke' | 'rain' | 'dust' | 'sparks';
/** `amount` goes from 0 to 1, `size` is how far it reaches in metres, `speed` is 1 for natural. */
export interface Effect { name: string; kind: EffectKind; colour: string; amount: number; size: number; speed: number }
/** `size`: width, height and depth. */
export interface Part { form: Form; size: Three; at: Three; turn: Three; material: string }
/** A ready-made model. `changed`: what is ours about it, by the name its maker gave a surface: another colour over it, or one of our materials instead. */
export interface Model { from: From; name: string; title: string; changed: Record<string, { tint: string | null; material: string | null }> }
/** One thing made of the others, used as often as you like. It can be a model, parts, or a model with parts of ours added. `does`: what it does in the app, in the person's words. */
export interface Blueprint { name: string; does: string; model: Model | null; parts: Part[]; effects: { effect: string; at: Three }[] }
export interface Thing { id: number; blueprint: string; at: Three; turn: number; scale: number; on: boolean }
/** What a scene is going for: it sets the light, and which models fit in it. */
export type Style = 'soft' | 'cartoon' | 'real';
export interface Scene {
  style: Style;
  room: { size: Three; floor: string; walls: string } | null;
  materials: Record<string, Material>;
  effects: Record<string, Effect>;
  blueprints: Record<string, Blueprint>;
  things: Thing[];
  /** The highest number a thing ever had here. A number isn't given twice, because notes hang on it. */
  last: number;
}

/** The floor and the walls of the room can be pointed at like a thing. They have the numbers no thing has. */
export const FLOOR = 0, WALLS = -1;
export const roomPart = (id: number): 'floor' | 'walls' | null => (id === FLOOR ? 'floor' : id === WALLS ? 'walls' : null);

export const FORMS: Form[] = ['box', 'cylinder', 'cone', 'shade', 'ball', 'ring'];
export const GRAINS: Grain[] = ['none', 'wood', 'cloth', 'stone'];
export const STYLES: Style[] = ['soft', 'cartoon', 'real'];
const SOURCE: From[] = ['kaykit', 'polyhaven'];
export const EFFECTS: EffectKind[] = ['glow', 'smoke', 'rain', 'dust', 'sparks'];
const MOST = { things: 200, blueprints: 80, materials: 60, effects: 30, parts: 60, drawn: 3000, moving: 24, text: 250_000 };
const FAR = 200;

/** Materials that are always there to choose. One comes into the scene when it is used. */
export const READY: Record<string, Material> = {
  brass: { name: 'Brass', colour: '#c9973f', metal: 1, rough: 0.28, clear: 0, shine: 0, grain: 'none', photo: null },
  steel: { name: 'Steel', colour: '#a9b0ba', metal: 1, rough: 0.35, clear: 0, shine: 0, grain: 'none', photo: null },
  oak: { name: 'Oak', colour: '#b5814f', metal: 0, rough: 0.6, clear: 0, shine: 0, grain: 'wood', photo: null },
  linen: { name: 'Linen', colour: '#d8cdb8', metal: 0, rough: 0.95, clear: 0, shine: 0, grain: 'cloth', photo: null },
  marble: { name: 'Marble', colour: '#e4e2de', metal: 0, rough: 0.2, clear: 0, shine: 0, grain: 'stone', photo: null },
  glass: { name: 'Glass', colour: '#cfe6ea', metal: 0, rough: 0.05, clear: 0.7, shine: 0, grain: 'none', photo: null },
};

type Any = Record<string, unknown>;
const isObject = (v: unknown): v is Any => typeof v === 'object' && v !== null && !Array.isArray(v);
const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/i;
const wrong = (where: string, what: string): never => { throw Error(`${where}: ${what}`); };
const object = (v: unknown, where: string): Any => (isObject(v) ? v : wrong(where, 'should be an object'));
function number(v: unknown, where: string, min: number, max: number, otherwise?: number): number {
  if (v === undefined && otherwise !== undefined) return otherwise;
  return typeof v === 'number' && v >= min && v <= max ? v : wrong(where, `should be a number from ${min} to ${max}`);
}
function three(v: unknown, where: string, min: number, max: number, otherwise?: Three): Three {
  if (v === undefined && otherwise) return otherwise;
  if (!Array.isArray(v) || v.length !== 3) return wrong(where, 'should be three numbers');
  return v.map((n, i) => number(n, `${where}[${i}]`, min, max)) as Three;
}
/** One line without control characters: these words are shown to the person. */
function words(v: unknown, where: string, most: number, otherwise?: string): string {
  if (v === undefined && otherwise !== undefined) return otherwise;
  const said = typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, most) : '';
  return said || otherwise !== undefined ? said : wrong(where, 'should be a few words');
}
const named = (v: unknown, where: string): string => (typeof v === 'string' && /^[a-z0-9][\w-]{0,79}$/i.test(v) ? v : wrong(where, 'should be a name that "find" gave'));
const colour = (v: unknown, where: string): string => (typeof v === 'string' && /^#[\da-f]{6}$/i.test(v) ? v.toLowerCase() : wrong(where, 'should be a colour like #c9973f'));
const one = <T extends string>(v: unknown, where: string, all: T[], otherwise?: T): T => (v === undefined && otherwise ? otherwise : all.find((x) => x === v) ?? wrong(where, `should be one of ${all.join(', ')}`));
function table<T>(v: unknown, where: string, most: number, read: (v: Any, where: string) => T): Record<string, T> {
  const all = Object.entries(object(v ?? {}, where));
  if (all.length > most) wrong(where, `holds more than ${most}`);
  return Object.fromEntries(all.map(([k, x]) => [KEY.test(k) ? k : wrong(where, `the name "${k.slice(0, 40)}" should be letters, digits and hyphens`), read(object(x, `${where}.${k}`), `${where}.${k}`)]));
}
function list(v: unknown, where: string, most: number): Any[] {
  if (!Array.isArray(v)) return wrong(where, 'should be a list');
  if (v.length > most) wrong(where, `holds more than ${most}`);
  return v.map((x, i) => object(x, `${where}[${i}]`));
}

/** Reads a scene and keeps only what belongs in one. What is wrong is said with its place, so an agent can repair it. */
export function readScene(text: string): Scene {
  if (text.length > MOST.text) throw Error('This scene is too big. Use blueprints for what comes back.');
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { throw Error(`The scene is not JSON: ${(e as Error).message}`); }
  const s = object(raw, 'scene');
  const materials = table(s.materials, 'materials', MOST.materials, (m, at): Material => ({
    name: words(m.name, `${at}.name`, 40), colour: colour(m.colour, `${at}.colour`), metal: number(m.metal, `${at}.metal`, 0, 1, 0), rough: number(m.rough, `${at}.rough`, 0, 1, 0.7),
    clear: number(m.clear, `${at}.clear`, 0, 1, 0), shine: number(m.shine, `${at}.shine`, 0, 1, 0), grain: one(m.grain, `${at}.grain`, GRAINS, 'none'),
    photo: m.photo == null ? null : ((p) => ({ from: one(p.from, `${at}.photo.from`, SOURCE), name: named(p.name, `${at}.photo.name`), across: number(p.across, `${at}.photo.across`, 0.05, 50, 1) }))(object(m.photo, `${at}.photo`)),
  }));
  const effects = table(s.effects, 'effects', MOST.effects, (e, at): Effect => ({
    name: words(e.name, `${at}.name`, 40), kind: one(e.kind, `${at}.kind`, EFFECTS), colour: colour(e.colour, `${at}.colour`),
    amount: number(e.amount, `${at}.amount`, 0, 1, 0.5), size: number(e.size, `${at}.size`, 0.05, 20, 1), speed: number(e.speed, `${at}.speed`, 0.1, 4, 1),
  }));
  const there = (v: unknown, all: Record<string, unknown>, at: string, what: string): string => (typeof v === 'string' && Object.hasOwn(all, v) ? v : wrong(at, `there is no ${what} "${String(v).slice(0, 40)}"`));
  const blueprints = table(s.blueprints, 'blueprints', MOST.blueprints, (b, at): Blueprint => {
    const m = b.model == null ? null : object(b.model, `${at}.model`);
    const model: Model | null = m && {
      from: one(m.from, `${at}.model.from`, SOURCE), name: named(m.name, `${at}.model.name`), title: words(m.title, `${at}.model.title`, 60, String(m.name)),
      changed: Object.fromEntries(Object.entries(object(m.changed ?? {}, `${at}.model.changed`)).slice(0, 30).map(([k, v]) => { const c = object(v, `${at}.model.changed.${k.slice(0, 80)}`); return [k.slice(0, 80), { tint: c.tint == null ? null : colour(c.tint, `${at}.model.changed.tint`), material: c.material == null ? null : there(c.material, materials, `${at}.model.changed.material`, 'material') }]; })),
    };
    const parts = list(b.parts ?? [], `${at}.parts`, MOST.parts).map((p, i): Part => ({
      form: one(p.form, `${at}.parts[${i}].form`, FORMS), size: three(p.size, `${at}.parts[${i}].size`, 0.001, 50), at: three(p.at, `${at}.parts[${i}].at`, -50, 50, [0, 0, 0]),
      turn: three(p.turn, `${at}.parts[${i}].turn`, -360, 360, [0, 0, 0]), material: there(p.material, materials, `${at}.parts[${i}].material`, 'material'),
    }));
    if (!parts.length && !model) wrong(`${at}.parts`, 'needs at least one part, or a model');
    return { name: words(b.name, `${at}.name`, 40), does: words(b.does, `${at}.does`, 120, ''), model, parts, effects: list(b.effects ?? [], `${at}.effects`, 6).map((e, i) => ({ effect: there(e.effect, effects, `${at}.effects[${i}].effect`, 'effect'), at: three(e.at, `${at}.effects[${i}].at`, -50, 50, [0, 0, 0]) })) };
  });
  const ids = new Set<number>();
  const things = list(s.things, 'things', MOST.things).map((t, i): Thing => {
    const id = number(t.id, `things[${i}].id`, 1, 2e6);
    if (!Number.isInteger(id) || ids.has(id)) wrong(`things[${i}].id`, 'should be a whole number that no other thing has');
    ids.add(id);
    return { id, blueprint: there(t.blueprint, blueprints, `things[${i}].blueprint`, 'blueprint'), at: three(t.at, `things[${i}].at`, -FAR, FAR), turn: number(t.turn, `things[${i}].turn`, -360, 360, 0), scale: number(t.scale, `things[${i}].scale`, 0.05, 20, 1), on: typeof t.on === 'boolean' ? t.on : true };
  });
  if (!things.length) wrong('things', 'needs at least one thing');
  const count = (of: (b: Blueprint) => number) => things.reduce((n, t) => n + of(blueprints[t.blueprint]!), 0);
  if (count((b) => b.parts.length + (b.model ? 5 : 0)) > MOST.drawn) wrong('things', `these make more than ${MOST.drawn} parts together`);
  if (count((b) => b.effects.length) > MOST.moving) wrong('things', `these make more than ${MOST.moving} effects together`);
  const r = s.room == null ? null : object(s.room, 'room');
  return { style: one(s.style, 'style', STYLES, 'soft'), room: r && { size: three(r.size, 'room.size', 0.5, FAR), floor: there(r.floor, materials, 'room.floor', 'material'), walls: there(r.walls, materials, 'room.walls', 'material') }, materials, effects, blueprints, things, last: Math.max(number(s.last, 'last', 0, 2e6, 0), ...ids) };
}
/** Three numbers stay on one line, so a person or an agent can read it. */
export function writeScene(s: Scene): string {
  const text = JSON.stringify(s, null, 1).replace(/\[\n\s*([-\d.e]+),\n\s*([-\d.e]+),\n\s*([-\d.e]+)\n\s*\]/g, '[$1, $2, $3]');
  if (text.length > MOST.text) throw Error('This scene is too big. Use blueprints for what comes back.');
  return text;
}

/** What a person changes in a scene by hand. */
export type Act =
  | { do: 'size'; id: number; by: number }
  | { do: 'turn'; id: number; by: number }
  | { do: 'put'; id: number; at: Three }
  | { do: 'copy' | 'remove' | 'switch'; id: number }
  /** Puts one more of a blueprint in the scene. */
  | { do: 'place'; blueprint: string }
  | { do: 'does'; blueprint: string; text: string }
  /** Every part of the blueprint that has the one material gets the other. `own`: what that material is, when the scene doesn't have it yet. */
  | { do: 'dress'; blueprint: string; from: string; to: string; own?: Material }
  | { do: 'room'; part: 'floor' | 'walls'; to: string; own?: Material }
  /** The first thing of another scene comes in, with everything it is made of. */
  | { do: 'bring'; scene: Scene }
  /** Another ready-made model in the place of the one a blueprint has. */
  | { do: 'swap'; blueprint: string; model: { from: From; name: string; title: string } }
  /** One surface of a model gets another colour or material; both null is as its maker made it. */
  | { do: 'surface'; blueprint: string; surface: string; tint: string | null; material: string | null; own?: Material }
  | { do: 'material'; key: string; set: Partial<Material> }
  | { do: 'effect'; key: string; set: Partial<Effect> };

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const round = (n: number) => Math.round(n * 1000) / 1000;

/** Which materials a scene really shows. */
const usedIn = (s: Scene) => new Set([s.room?.floor, s.room?.walls, ...Object.values(s.blueprints).flatMap((b) => [...b.parts.map((p) => p.material), ...Object.values(b.model?.changed ?? {}).map((c) => c.material)])]);
/** The name something gets when it comes in: its own, unless something else has that already. */
export function nameFor(all: Record<string, unknown>, key: string, what: unknown): string {
  let name = key;
  for (let i = 2; Object.hasOwn(all, name) && JSON.stringify(all[name]) !== JSON.stringify(what); i++) name = `${key.slice(0, 36)}-${i}`;
  return name;
}

/** The scene after one change by hand. The scene it was stays as it is. A change that would break it throws. */
export function act(s: Scene, a: Act): Scene {
  const thing = (how: (t: Thing) => Thing): Scene => ({ ...s, things: s.things.map((t) => ('id' in a && t.id === a.id ? how(t) : t)) });
  const more = (t: Omit<Thing, 'id'>): Scene => ({ ...s, last: s.last + 1, things: [...s.things, { ...t, id: s.last + 1 }] });
  /** The scene with another material in one place. One that came from elsewhere and is no longer used goes, so they don't pile up. */
  const wears = (to: string, own: Material | undefined, was: string | null | undefined, put: (s: Scene, to: string) => Scene): Scene => {
    const comes = own ?? (Object.hasOwn(READY, to) && !Object.hasOwn(s.materials, to) ? READY[to] : undefined), key = comes ? nameFor(s.materials, to, comes) : to;
    const next = put(comes ? { ...s, materials: { ...s.materials, [key]: comes } } : s, key);
    const old = was && was !== key && Object.hasOwn(next.materials, was) ? next.materials[was]! : null;
    if (!old || !(old.photo || Object.hasOwn(READY, was!) || was!.startsWith('kept-')) || usedIn(next).has(was!)) return next;
    const { [was!]: _gone, ...materials } = next.materials;
    return { ...next, materials };
  };
  const next = ((): Scene => {
    switch (a.do) {
      case 'size': return thing((t) => ({ ...t, scale: round(clamp(t.scale * a.by, 0.05, 20)) }));
      case 'turn': return thing((t) => ({ ...t, turn: round((t.turn + a.by) % 360) }));
      case 'put': return thing((t) => ({ ...t, at: a.at.map((n) => round(clamp(n, -FAR, FAR))) as Three }));
      case 'switch': return thing((t) => ({ ...t, on: !t.on }));
      case 'copy': { const t = s.things.find((x) => x.id === a.id); return t ? more({ ...t, at: [round(t.at[0] + 0.6), t.at[1], round(t.at[2] + 0.6)] }) : s; }
      case 'remove': return s.things.length > 1 ? { ...s, things: s.things.filter((t) => t.id !== a.id) } : s;
      case 'place': return more({ blueprint: a.blueprint, at: [0, 0, 0], turn: 0, scale: 1, on: true });
      case 'dress': {
        const b = Object.hasOwn(s.blueprints, a.blueprint) ? s.blueprints[a.blueprint]! : null;
        return b ? wears(a.to, a.own, a.from, (n, to) => ({ ...n, blueprints: { ...n.blueprints, [a.blueprint]: { ...b, parts: b.parts.map((p) => (p.material === a.from ? { ...p, material: to } : p)) } } })) : s;
      }
      case 'room': return s.room ? wears(a.to, a.own, s.room[a.part], (n, to) => ({ ...n, room: { ...s.room!, [a.part]: to } })) : s;
      case 'bring': {
        const { scene, key } = joined(s, a.scene);
        return { ...scene, last: scene.last + 1, things: [...scene.things, { id: scene.last + 1, blueprint: key, at: [0, 0, 0], turn: 0, scale: a.scene.things[0]!.scale, on: true }] };
      }
      case 'swap': { const b = Object.hasOwn(s.blueprints, a.blueprint) ? s.blueprints[a.blueprint]! : null; return b ? { ...s, blueprints: { ...s.blueprints, [a.blueprint]: { ...b, model: { ...a.model, changed: {} } } } } : s; }
      case 'surface': {
        const b = Object.hasOwn(s.blueprints, a.blueprint) ? s.blueprints[a.blueprint]! : null;
        if (!b?.model) return s;
        const model = b.model, { [a.surface]: was, ...rest } = model.changed;
        const put = (n: Scene, material: string | null): Scene => ({ ...n, blueprints: { ...n.blueprints, [a.blueprint]: { ...b, model: { ...model, changed: a.tint || material ? { ...rest, [a.surface]: { tint: a.tint, material } } : rest } } } });
        return a.material ? wears(a.material, a.own, was?.material, put) : put(s, null);
      }
      case 'does': return Object.hasOwn(s.blueprints, a.blueprint) ? { ...s, blueprints: { ...s.blueprints, [a.blueprint]: { ...s.blueprints[a.blueprint]!, does: a.text } } } : s;
      case 'material': return Object.hasOwn(s.materials, a.key) ? { ...s, materials: { ...s.materials, [a.key]: { ...s.materials[a.key]!, ...a.set } } } : s;
      case 'effect': return Object.hasOwn(s.effects, a.key) ? { ...s, effects: { ...s.effects, [a.key]: { ...s.effects[a.key]!, ...a.set } } } : s;
    }
  })();
  return readScene(writeScene(next));
}

/** One thing with only what it is made of, as a scene of its own. */
export function alone(s: Scene, id: number): Scene {
  const thing = s.things.find((t) => t.id === id);
  if (!thing) throw Error('This thing isn’t in the scene anymore.');
  const { blueprint, scale } = thing, b = s.blueprints[blueprint]!;
  const pick = <T>(all: Record<string, T>, keys: (string | null)[]) => Object.fromEntries(Object.entries(all).filter(([k]) => keys.includes(k)));
  return readScene(writeScene({
    style: s.style, room: null, materials: pick(s.materials, [...b.parts.map((p) => p.material), ...Object.values(b.model?.changed ?? {}).map((c) => c.material)]), effects: pick(s.effects, b.effects.map((e) => e.effect)),
    blueprints: { [blueprint]: b }, things: [{ id: 1, blueprint, at: [0, 0, 0], turn: 0, scale, on: true }], last: 1,
  }));
}
/** Two kept scenes with the same text here show the same thing. */
export const lookOf = (s: Scene) => JSON.stringify([s.materials, s.effects, s.blueprints, s.things[0]!.scale]);
/** A material as a scene: a ball that wears it. */
export const onBall = (m: Material, style: Style): Scene => ({ style, room: null, materials: { it: m }, effects: {}, blueprints: { ball: { name: m.name, does: '', model: null, parts: [{ form: 'ball', size: [0.6, 0.6, 0.6], at: [0, 0, 0], turn: [0, 0, 0], material: 'it' }], effects: [] } }, things: [{ id: 1, blueprint: 'ball', at: [0, 0, 0], turn: 0, scale: 1, on: true }], last: 1 });

/** The first blueprint in use in `other`, put into `s`. What has the same name but is something else gets a name of its own. */
function joined(s: Scene, other: Scene): { scene: Scene; key: string } {
  const into = <T>(all: Record<string, T>, more: Record<string, T>) => {
    const next = { ...all }, names = new Map<string, string>();
    for (const [k, x] of Object.entries(more)) {
      const name = nameFor(next, k, x);
      next[name] = x;
      names.set(k, name);
    }
    return { next, name: (k: string) => names.get(k) ?? k };
  };
  const from = other.things[0]!.blueprint, b = other.blueprints[from]!;
  const materials = into(s.materials, other.materials), effects = into(s.effects, other.effects);
  const mine: Blueprint = {
    ...b, parts: b.parts.map((p) => ({ ...p, material: materials.name(p.material) })), effects: b.effects.map((e) => ({ ...e, effect: effects.name(e.effect) })),
    model: b.model && { ...b.model, changed: Object.fromEntries(Object.entries(b.model.changed).map(([k, c]) => [k, { ...c, material: c.material && materials.name(c.material) }])) },
  };
  const blueprints = into(s.blueprints, { [from]: mine });
  return { scene: { ...s, materials: materials.next, effects: effects.next, blueprints: blueprints.next }, key: blueprints.name(from) };
}

/** Where a scene is looked at from: around it and above it in degrees, how far, and the spot it looks at. */
export interface View { around: number; above: number; far: number; at: Three }
export const viewText = (v: View) => [v.around, v.above, v.far, ...v.at].map((n) => round(n)).join(',');
export function readView(text: string | null | undefined): View | null {
  const n = (text ?? '').split(',').map(Number);
  return n.length === 6 && n.every((x) => Number.isFinite(x) && Math.abs(x) < 10_000) && n[2]! > 0 ? { around: n[0]!, above: n[1]!, far: n[2]!, at: [n[3]!, n[4]!, n[5]!] } : null;
}

/** What the page of a scene tells the window. `material`: that of the part that was clicked. */
export type SceneTold =
  /** `surfaces`: what each blueprint's model calls its surfaces. */
  | { cairvio: 'scene'; scene: Scene; changed: boolean; surfaces: Record<string, string[]> }
  | { cairvio: 'chosen'; id: number | null; material: string | null; surface: string | null }
  | { cairvio: 'view'; view: View }
  /** A model is on its way; null when everything is here. */
  | { cairvio: 'fetching'; what: string | null }
  | { cairvio: 'trouble'; why: string };
export type SceneDo = Act | { do: 'choose'; id: number | null } | { do: 'theme'; dark: boolean } | { do: 'notes'; list: { n: number; id: number }[] };
