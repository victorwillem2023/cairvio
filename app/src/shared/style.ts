/** A whole style, laid over an app that knows nothing of it. Everything in it is a colour or one of a few words, so a style an agent made can never carry code of its own into a page. */
export interface Colours { paper: string; ink: string; /** What stands out, and two more beside it. */ accents: [string, string, string] }
export const CORNERS = ['own', 'square', 'small', 'round', 'wavy'] as const;
export const EDGES = ['own', 'thin', 'thick', 'bevel', 'shifting'] as const;
export const DEPTHS = ['own', 'flat', 'hard', 'soft', 'glow'] as const;
export const GROUNDS = ['own', 'mist', 'lines', 'waves', 'grain'] as const;
export const LETTERS = ['own', 'pixel', 'book', 'soft', 'tech', 'poster'] as const;
export interface Shape { corners: typeof CORNERS[number]; edge: typeof EDGES[number]; depth: typeof DEPTHS[number]; ground: typeof GROUNDS[number]; /** Panels one can see a little through. */ glass?: true }
export interface Style {
  id: string; name: string; what: string;
  /** For a dark and for a light screen. Null: the app keeps its own colours. */
  dark: Colours | null; light: Colours | null;
  shape: Shape; letters: typeof LETTERS[number];
  /** The person made it with their own words. */
  words?: string;
}
/** What the person chose: one or two styles, how much of the second one's colours, and which of them gives the shapes and the letters. */
export interface Mix { styles: string[]; blend: number; shape: 0 | 1; letters: 0 | 1; /** How far it goes. */ far: 0 | 1 | 2 }
/** Text on the screen that is hard to read now. `was`: how well it could be read without the style. */
export interface Hard { text: string; now: number; was: number }
/** What came of trying a style on the app. `reached`: how many of its colours a style can get at. */
export interface Tried { reached: number; hard: Hard[]; /** Text on a picture, which can't be measured. */ onPicture: number }
/** A picture someone brings along, to take the style from. `colours`: measured in it, the largest first. */
export interface Shown { jpg: Uint8Array; colours: string[] }
export interface StyleApi {
  /** The styles the person made. */
  own(): Promise<Style[]>;
  /** The last mix of this project. */
  last(session: string): Promise<Mix | null>;
  /** Lays a mix over the app that is open. Null takes it off, and then nothing of it stays. */
  wear(session: string, mix: Mix | null): Promise<Tried | null>;
  /** Makes a style of the person's words, with Claude. `from`: the style to change. */
  make(session: string, words: string, from?: string, shown?: Shown): Promise<Style>;
  forget(id: string): Promise<Style[]>;
  /** The mix for the agent, with a picture of the app as it is and one with the mix on it. */
  hand(session: string, mix: Mix): Promise<import('./types').Pointed>;
}

const c = (paper: string, ink: string, a: string, b: string, d: string): Colours => ({ paper: `#${paper}`, ink: `#${ink}`, accents: [`#${a}`, `#${b}`, `#${d}`] });
const NEON = c('0d0718', 'f7efff', 'ff4fae', '3fe0ff', 'b78bff'), HANDHELD = 'cddc8c', LCD = '122c22';
export const STYLES: Style[] = [
  { id: 'pixel', name: 'Pixel art', what: 'Square corners, hard shadows and pixel letters. It keeps your own colours.', dark: null, light: null, shape: { corners: 'square', edge: 'thick', depth: 'hard', ground: 'own' }, letters: 'pixel' },
  { id: 'handheld', name: 'Old handheld', what: 'Only four greens, like a small old screen.', dark: c(LCD, HANDHELD, HANDHELD, '9db566', '7a9e4a'), light: c('c3d481', LCD, '32623e', '28523a', '3f7447'), shape: { corners: 'square', edge: 'thick', depth: 'hard', ground: 'lines' }, letters: 'pixel' },
  { id: 'paper', name: 'Old paper map', what: 'Brown ink on warm paper, thin lines and book letters.', dark: c('2f241a', 'f6ecd4', 'd9724f', '8fb3bd', 'd6b56a'), light: c('efe2c4', '35261a', 'a03c24', '2c5a70', '7a5a1e'), shape: { corners: 'small', edge: 'thin', depth: 'flat', ground: 'grain' }, letters: 'book' },
  { id: 'fog', name: 'Foggy evening', what: 'Soft edges, dusk blue and the last warm light.', dark: c('2b3446', 'f5eee8', 'f3ad7f', 'f3a0b4', 'a9c4f5'), light: c('e4e0e6', '2b3446', 'b4592a', 'b23f68', '3d5fa0'), shape: { corners: 'round', edge: 'own', depth: 'soft', ground: 'mist', glass: true }, letters: 'soft' },
  { id: 'neon', name: 'Neon night', what: 'Glowing pink and blue in the dark.', dark: NEON, light: NEON, shape: { corners: 'small', edge: 'thin', depth: 'glow', ground: 'own' }, letters: 'tech' },
  { id: 'console', name: 'Early 2000s console', what: 'Deep blue haze, see-through panels and chunky edges.', dark: c('060a1c', 'e6ecff', '6fa0ff', '58d6d0', 'a58bff'), light: c('060a1c', 'e6ecff', '6fa0ff', '58d6d0', 'a58bff'), shape: { corners: 'small', edge: 'bevel', depth: 'soft', ground: 'mist', glass: true }, letters: 'tech' },
  { id: 'psychedelic', name: 'Psychedelic', what: 'Clashing colours, wavy shapes and edges that slowly shift.', dark: c('2a0a3a', 'fff3d6', 'ff7a1a', 'ff3fa4', '4be3a0'), light: c('ffe08a', '3a0a3f', 'c2185b', 'a83a00', '6a1fb0'), shape: { corners: 'wavy', edge: 'shifting', depth: 'flat', ground: 'waves' }, letters: 'poster' },
];
export const BLENDS: { name: string; mix: Mix }[] = [
  { name: 'Psychedelic console', mix: { styles: ['console', 'psychedelic'], blend: 45, shape: 0, letters: 0, far: 2 } },
  { name: 'Pixel art in the fog', mix: { styles: ['pixel', 'fog'], blend: 100, shape: 0, letters: 0, far: 2 } },
  { name: 'A paper map in pixels', mix: { styles: ['paper', 'pixel'], blend: 0, shape: 1, letters: 0, far: 2 } },
];
export const stylesWith = (own: Style[]) => [...own, ...STYLES];
/** The name the person reads for what they chose. */
export const nameOf = (mix: Mix, all: Style[]) => {
  const names = mix.styles.map((id) => all.find((s) => s.id === id)?.name ?? '').filter(Boolean);
  return names.length > 1 ? `${names[0]} with ${names[1]!.toLowerCase()}` : names[0] ?? '';
};

const between = (v: unknown, most: number, none: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(most, v)) : none);
/** A mix as it can be trusted: it comes from the window or from a file. Null when no style in it exists. */
export function toMix(said: unknown, all: Style[]): Mix | null {
  const m = (said ?? {}) as Partial<Record<keyof Mix, unknown>>;
  const styles = [...new Set(Array.isArray(m.styles) ? m.styles : [])].filter((id): id is string => all.some((s) => s.id === id)).slice(0, 2);
  if (!styles.length) return null;
  const two = styles.length === 2;
  return { styles, blend: two ? between(m.blend, 100, 50) : 0, shape: two && m.shape === 1 ? 1 : 0, letters: two && m.letters === 1 ? 1 : 0, far: Math.round(between(m.far, 2, 2)) as Mix['far'] };
}
const HEX = /^#[\da-f]{6}$/i;
const one = <T extends string>(v: unknown, of: readonly T[]): T => of.find((x) => x === v) ?? of[0]!;
const coloursIn = (v: unknown): Colours | null => {
  const x = (v ?? {}) as Partial<Record<keyof Colours, unknown>>, accents = Array.isArray(x.accents) ? x.accents.filter((a): a is string => HEX.test(String(a))) : [];
  return HEX.test(String(x.paper)) && HEX.test(String(x.ink)) && accents.length ? { paper: String(x.paper), ink: String(x.ink), accents: [accents[0]!, accents[1] ?? accents[0]!, accents[2] ?? accents[0]!] } : null;
};
/** A picture as it can be trusted: a jpg that isn't too large, and nothing but colours beside it. */
export function toShown(said: unknown): Shown | null {
  const { jpg, colours } = (said ?? {}) as Partial<Record<keyof Shown, unknown>>;
  if (!(jpg instanceof Uint8Array) || jpg.length < 100 || jpg.length > 8 << 20 || jpg[0] !== 0xff || jpg[1] !== 0xd8) return null;
  return { jpg, colours: (Array.isArray(colours) ? colours : []).filter((c): c is string => HEX.test(String(c))).slice(0, 6) };
}
const words = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
/** A style that comes from an agent or from a file, with nothing in it but colours and the words above. Null when it is none. */
export function toStyle(said: unknown, id: string): Style | null {
  const x = (said ?? {}) as Record<string, unknown>, s = (x.shape ?? {}) as Record<string, unknown>;
  const name = words(x.name, 40), dark = coloursIn(x.dark), light = coloursIn(x.light);
  if (!name || (!dark && !light)) return null;
  return {
    id, name, what: words(x.what, 140), dark: dark ?? light, light: light ?? dark, letters: one(x.letters, LETTERS), words: words(x.words, 300),
    shape: { corners: one(s.corners, CORNERS), edge: one(s.edge, EDGES), depth: one(s.depth, DEPTHS), ground: one(s.ground, GROUNDS), ...(s.glass === true ? { glass: true as const } : {}) },
  };
}
