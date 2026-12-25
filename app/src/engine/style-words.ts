import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { CORNERS, DEPTHS, EDGES, GROUNDS, LETTERS, nameOf, stylesWith, toMix, toStyle, type Hard, type Mix, type Style } from '../shared/style';
import type { Shown } from '../shared/finds';
import { besidePicture, LOOK } from './picture';
import { DATA, fence, list, readOnce, rows, type OneShot } from './reader';
import { saveFile, setAside } from './save';
import { contrast, readable } from './style-colours';
import { FAMILY, type Changed } from './style-dress';

/** Makes a style of the person's own words, of a picture they show, or of both. `from`: the one they want changed. */
export type StyleMaker = (folder: string, words: string, from?: Style, shown?: Shown) => Promise<Style>;

const text = { type: 'string' } as const, of = (all: readonly string[]) => ({ type: 'string', enum: all });
const colours = { type: 'object', additionalProperties: false, required: ['paper', 'ink', 'accents'], properties: { paper: text, ink: text, accents: { type: 'array', items: text } } };
const STYLE = list({
  name: text, what: text, dark: colours, light: colours, letters: of(LETTERS),
  shape: { type: 'object', additionalProperties: false, required: ['corners', 'edge', 'depth', 'ground', 'glass'], properties: { corners: of(CORNERS), edge: of(EDGES), depth: of(DEPTHS), ground: of(GROUNDS), glass: { type: 'boolean' } } },
}, ['name', 'what', 'dark', 'light', 'letters', 'shape']);

export const stylePrompt = (words: string, from?: Style, colours?: string[]) => `${colours ? `Someone shows a picture, and wants their app to look like that. Turn it into one style. ${LOOK}
Take over how it is made and how it feels: its light, its colours, how its shapes and edges are drawn, and what kind of letters go with that. Leave what is on it: people, characters, logos, words and products don't come along, also not in the name.
${colours.length ? `Measured in it, most of it first: ${colours.join(', ')}. The paper, or the ink, and at least one accent come from what one sees most in it. A small spot of a bright colour can be the best accent, also when it isn't measured here.\n` : ''}${words ? 'What they say about it goes first.' : 'They say nothing about it.'}` : 'Someone describes how they want their app to look. Turn it into one style. You need no files for this: answer at once.'}
${DATA}
${fence('words', words)}
${from ? `They want this style changed. Keep what they don't mention.\n${fence('style', JSON.stringify({ name: from.name, what: from.what, dark: from.dark, light: from.light, letters: from.letters, shape: from.shape }))}\n` : ''}
A style is a way of drawing, a time or a mood, and never somebody's own logo, character or picture. When they name a product or a maker, take the look of its time and kind, and leave its name out of yours.

Give one point:
- "name": 1 to 3 everyday words. "what": what one sees, at most 14 words, no jargon.
- "dark" and "light": the colours for a dark and for a light screen, as #rrggbb. "paper" is what everything stands on, "ink" the text, and "accents" three colours that stand out from the paper and from each other. When the style only works in the dark, or only in the light, give the same colours twice. Dare to choose: a pale version of a strong idea is a wrong answer. Only ink on paper stays calm to read.
- "letters": own (keeps the app's), pixel, book (a serif for reading), soft (round), tech (squared, like a machine), poster (fat and curly, only for titles and buttons).
- "shape": "corners" own, square, small, round or wavy. "edge" own, thin, thick, bevel (raised, like old console menus) or shifting (a rim that slowly changes colour). "depth" own, flat, hard (a sharp shadow), soft or glow. "ground" own, mist, lines (an old screen), waves or grain (paper). "glass": panels one can see a little through.`;

/** What an agent answered, as a style that can be read. */
export function madeStyle(out: unknown, words: string): Style {
  const s = toStyle({ ...rows(out)[0], words }, `own-${randomUUID().slice(0, 8)}`);
  if (!s) throw Error('Claude gave no style back. Try other words.');
  for (const side of ['dark', 'light'] as const) { const c = s[side]; if (c && contrast(c.ink, c.paper) < 7) s[side] = { ...c, ink: readable(c.ink, [c.paper], 7) }; }
  return s;
}
export const styleMaker = (query: OneShot, env?: Record<string, string | undefined>): StyleMaker => async (folder, words, from, shown) => {
  const ask = async (at: string) => madeStyle(await readOnce(query, at, stylePrompt(words, from, shown?.colours), STYLE, { model: 'sonnet', maxTurns: 6, ...(shown ? { tools: ['Read'] } : {}), ...(env ? { env } : {}) }, 2), words);
  return shown ? besidePicture(shown.jpg, ask) : ask(folder);
};

/** What Claude would make in the practice window. It is always the same one there. */
export const practiceStyles = (): StyleMaker => async (_folder, words, from, shown) => {
  await new Promise((r) => setTimeout(r, 900));
  const c = { paper: '#0a0820', ink: '#f2ecff', accents: ['#ff5fb0', '#5cf0d0', '#ffb347'] };
  // a picture gives its own colours, so one sees that it was looked at
  if (shown?.colours.length) { const [paper, ...rest] = shown.colours, its = { paper: paper!, ink: readable('#808080', [paper!], 7), accents: rest.length ? rest.slice(0, 3) : c.accents }; return madeStyle({ points: [{ name: from ? from.name : 'Your picture', what: 'A practice style, with the colours of your picture.', dark: its, light: its, letters: 'book', shape: { corners: 'round', edge: 'thin', depth: 'soft', ground: 'mist', glass: false } }] }, words); }
  return madeStyle({ points: [{ name: from ? from.name : 'Melting console', what: 'A practice style: deep blue haze with edges that slowly change colour.', dark: c, light: c, letters: 'tech', shape: { corners: 'wavy', edge: 'shifting', depth: 'soft', ground: 'waves', glass: true } }] }, words);
};

const MOST = 24;
/** The styles the person made, for all projects, and the last mix of each. */
interface Saved { own: Style[]; last: Record<string, unknown> }
/** What the file says. A damaged one throws. */
export function readStyles(text: string): Saved {
  const k = JSON.parse(text) as { own?: unknown; last?: unknown } | null;
  if (!k || typeof k !== 'object' || Array.isArray(k)) throw Error('No styles in it.');
  return { own: (Array.isArray(k.own) ? k.own : []).flatMap((s: { id?: unknown } | null) => toStyle(s, String(s?.id)) ?? []), last: k.last && typeof k.last === 'object' ? k.last as Record<string, unknown> : {} };
}
/** What a backup has and isn't here is added. What is here stays as it is. */
export const withStyles = (here: Saved, back: Saved): Saved => ({ own: [...here.own, ...back.own.filter((s) => !here.own.some((o) => o.id === s.id))].slice(0, MOST), last: { ...back.last, ...here.last } });

export class StyleShelf {
  constructor(private readonly file: string) {}
  /** For a change: a file that can't be read now stops it, so it is never written over. A damaged one is set aside. */
  private get(): Saved {
    let text: string;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { own: [], last: {} };
      throw Error('Your own styles can’t be read right now. Try again in a moment.');
    }
    try { return readStyles(text); } catch { renameSync(this.file, `${this.file}.unreadable`); return { own: [], last: {} }; }
  }
  /** Only to look: nothing there is changed, whatever is wrong with it. */
  private read(): Saved { try { return readStyles(readFileSync(this.file, 'utf8')); } catch { return { own: [], last: {} }; } }
  /** Whether something can be kept now. */
  check() { this.get(); }
  /** For the person's other computers. Null: nothing was ever kept here, or it was damaged and set aside, which isn't the same as throwing all away. */
  shared(): Style[] | null { const k = this.get(); return existsSync(this.file) ? k.own : null; }
  /** When a damaged one was last set aside. */
  broken(): number { return setAside(`${this.file}.unreadable`); }
  share(own: Style[]) { saveFile(this.file, JSON.stringify({ ...this.get(), own })); }
  get own(): Style[] { return this.read().own; }
  get all(): Style[] { return stylesWith(this.own); }
  last(project: string): Mix | null { return toMix(this.read().last[project], this.all); }
  /** Null: it is being built, so it isn't laid over the app once more. */
  use(project: string, mix: Mix | null) { const k = this.get(), { [project]: _was, ...others } = k.last; saveFile(this.file, JSON.stringify({ ...k, last: mix ? { ...others, [project]: mix } : others })); }
  keep(style: Style) { const k = this.get(); saveFile(this.file, JSON.stringify({ ...k, own: [style, ...k.own.filter((s) => s.id !== style.id)].slice(0, Math.max(MOST, k.own.length)) })); } // two computers together can have more
  forget(id: string) { const k = this.get(); saveFile(this.file, JSON.stringify({ ...k, own: k.own.filter((s) => s.id !== id) })); }
}

const FAR = ['a hint of it', 'clearly', 'all the way'];
/** What the agent finds in the file about the mix. */
export function aboutMix(mix: Mix, all: Style[], changed: Changed[], hard: Hard[]) {
  const [a, b] = [0, 1].map((i) => all.find((s) => s.id === mix.styles[i])), shape = mix.shape ? b! : a!, letters = mix.letters ? b! : a!;
  const plain = (s: Style) => ({ name: s.name, what: s.what, ...(s.words ? { words: s.words } : {}), dark: s.dark ?? 'your own colours', light: s.light ?? 'your own colours' });
  return {
    look: nameOf(mix, all), styles: [a, b].filter((s): s is Style => Boolean(s)).map(plain), ...(b ? { colours: `${100 - mix.blend}% ${a!.name}, ${mix.blend}% ${b.name}` } : {}), howFar: FAR[mix.far],
    shape: { from: shape.name, ...shape.shape }, letters: letters.letters === 'own' ? 'the letters the app has' : { kind: letters.letters, preview: FAMILY[letters.letters].free, licence: 'OFL' },
    coloursInThePreview: changed.slice(0, 200), hardToReadInThePreview: hard,
  };
}
