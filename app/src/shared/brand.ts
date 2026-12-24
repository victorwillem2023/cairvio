/** What a part of a logo is painted with. The colours themselves stand with the brand, so a logo follows when one changes. */
export type Paint = 'main' | 'accent' | 'back';
/** One shape in a box of 100 by 100. `line`: it is a line this thick; left out, it is filled. */
export interface Shape { part: string; d: string; paint: Paint; line?: number }
/** `best`: the one the agent would take. `before`: how it looked, the last one at the end. */
export interface Logo { name: string; why: string; good: string; bad: string; shapes: Shape[]; best?: true; before?: Shape[][] }
export interface Colour { name: string; value: string; use: Paint | 'other' }
/** `now`: a text that really stands in the app, at `where`. */
export interface ToneRule { rule: string; better: string; now?: string; where?: string }

/** `taken`: something with this name is there. `near`: it comes close. `none`: nothing was found. `unseen`: nobody looked, or it gave no answer. */
export type Found = 'taken' | 'near' | 'none' | 'unseen';
export interface Seen { source: string; found: Found; say: string; url?: string; /** A web address that nobody has registered. */ free?: string }
/** What an address costs, in dollars: the first year and every year after. */
export interface Price { first: number; after: number }
export interface Checked { at: number; seen: Seen[]; price?: Price }
export interface NameIdea { name: string; why: string; but: string; checked?: Checked }

export interface Brand {
  at?: number;
  logos: Logo[]; colours: Colour[]; letters: string;
  slogans: { text: string; why: string }[]; tone: ToneRule[];
  names: NameIdea[];
  /** What the person chose, by name or by its words. */
  picked: { logo?: string; slogan?: string; name?: string };
  /** What an agent is busy with now. */
  busy?: 'brand' | 'names' | 'part';
}

export interface BrandApi {
  get(project: string): Promise<Brand>;
  /** Waits for the agent that is busy with it, and starts nothing. */
  wait(project: string): Promise<Brand>;
  /** Has an agent make the whole brand. It uses some of the person's plan. */
  make(project: string, feel: string): Promise<Brand>;
  /** Has one part of a logo drawn again, or the whole logo when `part` is empty. */
  redraw(project: string, logo: string, part: string, words: string): Promise<Brand>;
  undo(project: string, logo: string): Promise<Brand>;
  pick(project: string, what: 'logo' | 'slogan' | 'name', value: string): Promise<Brand>;
  /** Has an agent think of names. */
  names(project: string, about: string): Promise<Brand>;
  /** Looks one name up everywhere Cairvio can. The name goes to those services. */
  check(project: string, name: string): Promise<Brand>;
  /** The letters of the app as a file the window can show, or null when they aren't in the project. */
  letters(project: string): Promise<string | null>;
  /** Starts a session that puts the brand in the app, and gives its id. */
  use(project: string): Promise<string>;
}

export type Colours = Record<Paint, string>;
export const coloursOf = (b: Pick<Brand, 'colours'>): Colours => {
  const of = (use: Paint, or: string) => b.colours.find((c) => c.use === use)?.value ?? or;
  return { main: of('main', '#ececee'), accent: of('accent', '#7ab0ff'), back: of('back', '#18181b') };
};
/** In one colour: what was in the second colour takes the first, and holes stay holes. */
export const plainly = (main: string, back: string): Colours => ({ main, accent: main, back });

/** A logo as a file of its own. Every value in it was checked when the logo came in. */
export const svgOf = (shapes: Shape[], c: Colours, icon = false) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${icon ? `<rect width="100" height="100" rx="23" fill="${c.back}"/><g transform="translate(18 18) scale(.64)">` : ''}${shapes
  .map((s) => (s.line ? `<path d="${s.d}" fill="none" stroke="${c[s.paint]}" stroke-width="${s.line}" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="${s.d}" fill="${c[s.paint]}"/>`)).join('')}${icon ? '</g>' : ''}</svg>`;

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i]!, 0);
/** How well two colours stand apart, from 1 to 21. */
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p) as [number, number]; return Math.round((x + .05) / (y + .05) * 10) / 10; };

/** The letters of a name that count for an address or an account. */
export const plainName = (name: string) => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** How a name can be written in an address or an account: in one piece, and with a dash when it has more words. */
export const spellings = (name: string): string[] => [...new Set([plainName(name), name.split(/[\s_-]+/).map(plainName).filter(Boolean).join('-')])].filter(Boolean);

/** What a whole check comes down to. It never says that a name is free to use. */
export function verdict({ seen }: Checked): { found: Found; say: string } {
  const looked = seen.filter((s) => s.found !== 'unseen'), many = (n: number) => `${n} place${n === 1 ? '' : 's'}`;
  const taken = looked.filter((s) => s.found === 'taken').length, near = looked.filter((s) => s.found === 'near').length;
  if (!looked.length) return { found: 'unseen', say: 'Nothing answered' };
  if (taken) return { found: 'taken', say: `Taken in ${taken} of ${many(looked.length)}` };
  return near ? { found: 'near', say: `Something close in ${near} of ${many(looked.length)}` } : { found: 'none', say: `Nothing found in ${many(looked.length)}` };
}
