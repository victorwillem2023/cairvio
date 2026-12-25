/**
 * How the characters of a game look. A character has one file, characters/<name>.md, that the story and this page share: here only the part
 * "Looks" is written. Everybody who isn't a person, such as a robot or a cat, is drawn in flat shapes instead of put together from choices.
 */
import { BEARDS, COLOURS, drawFigure, mix, PARTS, topOf, VIEWS, type Figure, type Mood, type Part, type View } from './figure';

/** `d`: a path in a box of 100 by 100, with the feet at the bottom in the middle. `part`: which colour it has, `shade` lighter or darker than that. */
export interface Stroke { d: string; part: string; shade: number }
export interface Look extends Figure { /** What stays the same in every picture and model. */ always: string[]; /** Not a person: the drawing itself. The choices of a person don't count then. */ drawn?: Record<View, Stroke[]> }
export const WAYS = { model: '3D model', sprites: 'Sprites' };
export type Way = keyof typeof WAYS;
/** `mark`: the look it was asked for. */
export interface Card { number: number; mark: string }
export interface Member {
  key: string; name: string; who: string; look: Look | null;
  /** The cards that ask for it. */
  cards: Partial<Record<Way, Card>>;
  /** What the game uses, when it is there. */
  file?: string;
  /** The look the model was made from. */
  from?: string;
  /** The story has something in this file too. */
  story?: true;
}
export interface Cast { people: Member[]; /** What it was read from. A change counts only on top of the same. */ mark: string; /** What is wrong with the files, in words for the person. */ odd?: string[]; /** The game is made with Godot, so Cairvio can have it make pictures. */ godot?: true }
export const CHANGED = 'The characters changed somewhere else meanwhile. Here is how they are now. Undo puts yours back.';
export interface Proposal { title: string; why: string; look: Look }
export interface Change { look: Look; said: string }
/** A picture from the game: all sides in one, in rows. `scene`: where the character stands. */
export interface Shot { src: string; columns: number; frames: number; width: number; height: number; by: string; at: number; /** Of a movement: how long one round takes. */ seconds?: number; /** The model or the scene is another one since. */ old?: true; note?: string; /** What the engine said was wrong meanwhile. */ errors?: string[] }
export interface InGame { scenes: string[]; scene: string; shot?: Shot }

export interface CastApi {
  get(project: string): Promise<Cast>;
  /** Refused when the files changed since `cast` was read. */
  save(project: string, cast: Cast): Promise<Cast>;
  three(project: string, key: string, wish: string): Promise<Proposal[]>;
  /** A change in the person's own words. */
  change(project: string, key: string, wish: string): Promise<Change>;
  /** Puts making it on the board, and gives its card. */
  card(project: string, key: string, way: Way): Promise<Card>;
  /** The scenes of the game, and the last picture of this character in one of them. */
  seen(project: string, key: string, scene: string): Promise<InGame>;
  /** Has the engine make that picture. */
  show(project: string, key: string, scene: string): Promise<InGame>;
  /** The person leaves the page: what changed is committed. */
  leave(project: string): Promise<void>;
}

export const LEAST = 20, MOST = 400;
export const START: Look = { height: 170, head: 38, shoulders: 36, shapes: { hat: 'none', hair: 'short', coat: 'shirt', beard: 'none', extra: 'none' }, colours: { skin: '#d9a583', hair: '#4a3328', hat: '#35457a', coat: '#3f7f76', extra: '#e0a94f', legs: '#39405e', boots: '#4a3a33' }, always: [] };
const HEX = /^#[0-9a-f]{6}$/i, PART = /^[a-z][a-z0-9_]{0,29}$/;
/** Only what a path is made of: it goes into files of the project and into the window. */
const PATH = /^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE\s,.+-]{3,3000}$/;
const between = (v: unknown, least: number, most: number, or: number) => { const x = typeof v === 'string' && v.trim() ? Number(v) : v; return typeof x === 'number' && Number.isFinite(x) ? Math.round(Math.min(most, Math.max(least, x)) * 10) / 10 : or; };
/** The name of a choice, from its name or from how it is called: a file can be written by hand. */
const choice = (part: Part, v: unknown, or: string) => { const t = String(v ?? '').trim().toLowerCase(), all = Object.entries(PARTS[part]); return all.find(([k, label]) => k === t || label.toLowerCase() === t)?.[0] ?? or; };

type Loose = { [k: string]: unknown };
const isObject = (v: unknown): v is Loose => v !== null && typeof v === 'object' && !Array.isArray(v);
export function strokesOf(v: unknown): Stroke[] {
  return (Array.isArray(v) ? v : []).flatMap((s: unknown): Stroke[] => (isObject(s) && typeof s.d === 'string' && PATH.test(s.d.trim()) && PART.test(String(s.part)) ? [{ d: s.d.trim(), part: String(s.part), shade: between(s.shade, -.8, .8, 0) }] : [])).slice(0, 80);
}
/** A look with only what it can hold. What doesn't fit stays as it was. */
export function soundLook(v: unknown, was: Look = START): Look {
  const o = isObject(v) ? v : {}, shapes = isObject(o.shapes) ? o.shapes : {}, given = isObject(o.colours) ? o.colours : {}, height = between(o.height, LEAST, MOST, was.height);
  const drawn = isObject(o.drawn) ? o.drawn : undefined, views = drawn && Object.fromEntries(VIEWS.map((k) => { const s = strokesOf(drawn[k]); return [k, s.length ? s : was.drawn?.[k] ?? []]; })) as Record<View, Stroke[]> | undefined;
  const colours = Object.fromEntries(Object.entries({ ...was.colours, ...given }).flatMap(([k, c]) => { const hex = HEX.test(String(c)) ? String(c).toLowerCase() : was.colours[k]; return PART.test(k) && hex ? [[k, hex]] : []; }));
  const used = new Set(VIEWS.flatMap((k) => views?.[k].map((s) => s.part) ?? []));
  return {
    height, head: between(o.head, height * .08, height * .7, Math.min(height * .7, Math.max(height * .08, was.head))), shoulders: between(o.shoulders, height * .08, height * .8, Math.min(height * .8, Math.max(height * .08, was.shoulders))),
    shapes: Object.fromEntries((Object.keys(PARTS) as Part[]).map((p) => [p, choice(p, shapes[p], was.shapes[p])])) as Look['shapes'],
    colours: views ? Object.fromEntries([...used].map((k) => [k, colours[k] ?? '#8a8f9c'])) : { ...START.colours, ...Object.fromEntries(Object.entries(colours).filter(([k]) => k in COLOURS)) },
    always: (Array.isArray(o.always) ? o.always : was.always).map((t) => String(t).replace(/\s+/g, ' ').trim()).filter(Boolean), ...(views && VIEWS.every((k) => views[k].length > 2) ? { drawn: views } : {}),
  };
}

/** A short print of a look, to see whether a model was made from this one. The rules in words don't count: they change no shape. */
export function markOf({ always: _, ...l }: Look): string {
  const text = JSON.stringify([l.height, l.drawn ? null : [l.head, l.shoulders, Object.entries(l.shapes).sort()], Object.entries(l.colours).sort(), l.drawn ?? null]);
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 0x01000193); b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995); b ^= b >>> 13; }
  return [a, b].map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('').slice(0, 12);
}
/** The model shows another look than the sheet. False as long as nobody said what it was made from. */
export const isOlder = (m: Member) => Boolean(m.file && m.look && m.from && m.from !== markOf(m.look));

// Drawing

/** The drawing in centimetres: the feet stand at 0, and up is minus. */
export function drawLook(l: Look, view: View = 'front', mood: Mood = 'calm'): string {
  if (!l.drawn) return drawFigure(l, view, mood);
  const k = l.height / 100;
  return `<g transform="scale(${+k.toFixed(4)}) translate(-50 -100)">${l.drawn[view].map((s) => `<path d="${s.d}" fill="${mix(l.colours[s.part] ?? '#8a8f9c', s.shade)}"/>`).join('')}</g>`;
}
export const tallOf = (l: Look) => (l.drawn ? l.height : topOf(l));
/** About how wide it gets, to give each one room. */
export const wideOf = (l: Look) => (l.drawn ? l.height : Math.max(l.shoulders * ({ poncho: 1.95, dress: 1.75 }[l.shapes.coat] ?? 1.45), l.head * (l.shapes.hat === 'rain' ? 1.9 : 1.3)));
/** Only the outline: who can still be told apart? */
export const outline = (svg: string, colour: string) => svg.replace(/fill="(?!none)[^"]*"/g, `fill="${colour}"`).replace(/stroke="(?!none)[^"]*"/g, `stroke="${colour}"`);
/** One view as a file, one unit for each centimetre, so that Blender takes it in at its real size. */
export function sheetFile(l: Look, view: View): string {
  const high = Math.ceil(tallOf(l)) + 4, half = Math.ceil(wideOf(l) / 2) + 8;
  // a drawing keeps its own shapes in the file: there is no other place that holds them
  const body = l.drawn ? `<g transform="translate(-50 -100)">\n${l.drawn[view].map((s) => `<path data-part="${s.part}" data-shade="${s.shade}" d="${s.d}" fill="${mix(l.colours[s.part] ?? '#8a8f9c', s.shade)}"/>`).join('\n')}\n</g>` : drawFigure(l, view);
  return l.drawn ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-54 -104 108 108" width="${+(l.height * 1.08).toFixed(1)}" height="${+(l.height * 1.08).toFixed(1)}">\n${body}\n</svg>\n` : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-half} ${-high} ${half * 2} ${high + 4}" width="${half * 2}" height="${high + 4}">\n${body}\n</svg>\n`;
}
export const strokesIn = (svg: string): Stroke[] => strokesOf([...svg.matchAll(/<path data-part="([^"]*)" data-shade="([^"]*)" d="([^"]*)"/g)].map(([, part, shade, d]) => ({ part, shade: Number(shade), d })));

/** Which colours there are to change: a hat that isn't worn has none. */
export const coloursOf = (l: Look): [part: string, label: string][] => (l.drawn ? Object.keys(l.colours).map((k) => [k, k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())])
  : (Object.entries(COLOURS) as [keyof typeof COLOURS, string][]).filter(([k]) => ((k === 'hat' || k === 'extra') ? l.shapes[k] !== 'none' : k === 'hair' ? l.shapes.hair !== 'bald' || l.shapes.beard !== 'none' : true)).map(([k, label]) => [k, k === 'hat' || k === 'extra' || k === 'coat' ? (PARTS[k] as Record<string, string>)[l.shapes[k]]! : label]));
const low = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const PLACES: Record<Part, string> = { hat: 'On the head', hair: 'Hair', coat: 'Body', beard: 'Beard', extra: 'Worn or carried' };
const far = (a: string, b: string) => Math.hypot(...[1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)));
/** What is different in `now`, in words. */
export function changesIn(was: Look, now: Look): string[] {
  const out: string[] = [];
  if (Boolean(was.drawn) !== Boolean(now.drawn) || (now.drawn && JSON.stringify(was.drawn) !== JSON.stringify(now.drawn))) out.push('Another drawing.');
  if (!now.drawn && !was.drawn) for (const p of Object.keys(PARTS) as Part[]) if (was.shapes[p] !== now.shapes[p]) out.push(`${PLACES[p]}: ${low((PARTS[p] as Record<string, string>)[now.shapes[p]]!)}, and it was ${low((PARTS[p] as Record<string, string>)[was.shapes[p]]!)}.`);
  if (was.height !== now.height) out.push(`${now.height > was.height ? 'Taller' : 'Smaller'}: ${now.height} cm, and it was ${was.height} cm.`);
  if (!now.drawn && Math.abs(was.shoulders - now.shoulders) > .5 && Math.abs(was.shoulders / was.height - now.shoulders / now.height) > .004) out.push(now.shoulders / now.height > was.shoulders / was.height ? 'Broader.' : 'Slimmer.');
  if (!now.drawn && Math.abs(was.head / was.height - now.head / now.height) > .004) out.push(now.head / now.height > was.head / was.height ? 'A larger head.' : 'A smaller head.');
  for (const [k, label] of coloursOf(now)) if (was.colours[k] && far(was.colours[k], now.colours[k]!) > 6) out.push(`${label}: another colour.`);
  return out;
}
/** Another height with the same build. */
export const tall = (l: Look, height: number): Look => { const k = height / l.height, r = (v: number) => Math.round(v * k * 10) / 10; return { ...l, height, head: r(l.head), shoulders: r(l.shoulders) }; };
export const beardless = (l: Look) => l.shapes.beard === Object.keys(BEARDS)[0];
