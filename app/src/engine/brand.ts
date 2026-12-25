import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { coloursOf, plainly, svgOf, type Brand, type Colour, type Logo, type NameIdea, type Paint, type Seen, type Shape, type ToneRule } from '../shared/brand';
import { bare, toWeb } from './names';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { saveFile } from './save';

/** Said when the person wants the brand in the app. What they chose stands in a file. */
export const USE = '/work Put my brand in this app: the logo, the app icon, the slogan, the colours and the way it talks. First look up every place that shows them, make a plan with those places in it, and change nothing before I said yes to it.';

export type Made = Pick<Brand, 'logos' | 'colours' | 'letters' | 'slogans' | 'tone'>;
export interface Designer {
  make(folder: string, feel: string): Promise<Made>;
  redraw(folder: string, logo: Logo, part: string, wish: string): Promise<Shape[]>;
  names(folder: string, about: string, had: string[]): Promise<NameIdea[]>;
  web(name: string): Promise<Seen>;
}

const text = { type: 'string' } as const;
const PAINTS: Paint[] = ['main', 'accent', 'back'];
const many = (properties: Record<string, unknown>) => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } });
const all = (properties: Record<string, unknown>) => list(properties, Object.keys(properties));
const SHAPE = { part: text, d: text, paint: { type: 'string', enum: PAINTS }, line: { type: 'number' } };
const LOGO = { name: text, why: text, good: text, bad: text, best: { type: 'boolean' }, shapes: many(SHAPE) };
const MADE = all({ letters: text, colours: many({ name: text, value: text, use: { type: 'string', enum: [...PAINTS, 'other'] } }), slogans: many({ text, why: text }), tone: many({ rule: text, better: text, now: text, where: text }), logos: many(LOGO) });
const LOGOS = all(LOGO), SHAPES = all(SHAPE), NAMES = all({ name: text, why: text, but: text }), WEB = all({ what: text, url: text, how: { type: 'string', enum: ['same', 'near'] } });

const PLAIN = 'Write for the owner, who doesn’t read code: plain words and short sentences.';
const DRAW = `How a logo is drawn: a list of shapes in a box of 100 by 100, the first one at the back.
- "d" is an SVG path, with only path letters and numbers in it. A circle is two arcs.
- "line" is how thick the line is, and 0 means the shape is filled.
- "paint" is "main", "accent" or "back". "back" is the colour behind the logo, for holes and gaps.
- "part" is what a person would call it, 1 to 3 words, like "Horseshoe". Shapes that change together have the same part.
A good logo has one idea and 1 to 6 shapes, nothing thinner than 6, and fills the box from about 8 to 92. It must stay clear at 16 pixels and in one colour. No letters or words in it, and nothing that looks like a logo that exists.`;

export const makePrompt = (feel: string) => `Make a brand for the app in this folder. Read first what it does, who it is for and how it looks now: its README, its style, its texts on the screen, its icon.
${DATA}
${PLAIN}
Give one point with:
- "colours": 3 to 6, as #rrggbb. Take the ones the app already uses. Exactly one has "use" "main", one "accent" and one "back": together they colour the logo, so "main" and "accent" must stand out well on "back". The rest is "other". "name" is 1 to 3 plain words.
- "letters": the family of letters the app uses for titles, and empty when it uses the letters of the computer.
- "slogans": 4, each at most 7 words, about what only this app does. No "unleash", "effortless" or "next level". "why" in at most 18 words, with what is weak about it when something is.
- "tone": 3 rules for how the app talks. "better" is a text that follows the rule. "now" is a text in the app that breaks it, exactly as it stands there, with its file and line in "where". Both empty when every text keeps to it.
- "logos": exactly 3, from three different ideas that each come from what is special in this app. "name" is 1 to 3 words, "why" where the idea comes from, "good" and "bad" what is strong and weak about it, each at most 14 words. "best" is true for the one you would take.

${DRAW}
${feel ? `\nHow the owner wants it to feel:\n${fence('feel', feel)}` : ''}`;

export const lookPrompt = (logos: Logo[]) => `These are three logos for one app, and sheet.png shows how they came out. Each row is one logo, in this order: large, as an app icon, small, very small, and in one colour. Open the picture and look at it as a stranger would.
${DATA}
Ask for each one: what would someone think this is? Is it one clear thing, does it hang together, does it fill its box, is it still clear when very small? Draw again what isn't good, and leave alone what is. Keep the three ideas and their names, and correct "good" and "bad" to what you see now.
${DRAW}
Give the three logos again as three points, in the same order.

${fence('logos', JSON.stringify(logos.map(({ best, before: _before, ...l }) => ({ ...l, best: best === true })), null, 1))}`;

export const redrawPrompt = (logo: Logo, part: string, wish: string) => `The owner of an app wants something changed in its logo. ${part ? `It is about the part "${part}". Leave the other parts exactly as they are, unless they would no longer fit together.` : 'It is about the whole logo. Keep its idea.'}
${DATA}
${DRAW}
Give every shape of the logo, one point each, also the ones that stay the same.

${fence('wish', wish)}

${fence('logo', JSON.stringify({ name: logo.name, idea: logo.why, shapes: logo.shapes.map((s) => ({ ...s, line: s.line ?? 0 })) }, null, 1))}`;

export const namesPrompt = (about: string, had: string[]) => `Think of 6 names for an app or a game. ${about ? 'The owner says below what it is.' : 'Read in this folder what it is.'}
${DATA}
${PLAIN}
A good name is easy to say, to spell after hearing it once and to remember, has 1 to 3 words, uses only letters from a to z and says something about this one. Prefer names that nobody is likely to have: no single common word, and no two words that every startup puts together.
"why" is where the name comes from and "but" what is weak about it, each at most 14 words.
${about ? `\n${fence('about', about)}` : ''}${had.length ? `\nThese were thought of already. Give other ones:\n${fence('had', had.join('\n'))}` : ''}`;

export const webPrompt = (name: string) => `Search the web for an app, a game, a company or a brand that already uses the name below, or one that sounds or looks almost the same. Search a few times: the name alone, with "app", with "game" and with "company".
${DATA}
Give at most 3 points, the most important first, and only what stands in a search result. "what" says who uses it in one plain sentence of at most 16 words, "url" is the address of that result, and "how" is "same" for the same name and "near" for almost the same. A page that only uses the words in a sentence doesn't count. No points when there is nothing.

${fence('name', name)}`;

type Raw = Record<string, unknown>;
const inner = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => typeof x === 'object' && x !== null) : []);
const once = <T>(l: T[], key: (x: T) => string) => l.filter((x, i) => l.findIndex((y) => key(y) === key(x)) === i);

/** Only what a path is made of: the drawing goes into the window and into files of the app. */
const PATH = /^[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE\s,.+-]{3,3000}$/;
export function toShapes(v: unknown): Shape[] {
  return inner(v).flatMap((r): Shape[] => {
    const d = typeof r.d === 'string' ? r.d.trim() : '', part = words(r.part, 30), paint = PAINTS.find((p) => p === r.paint);
    const line = typeof r.line === 'number' && r.line > 0 ? Math.min(60, Math.round(r.line * 10) / 10) : 0;
    return PATH.test(d) && part && paint ? [{ part, d, paint, ...(line ? { line } : {}) }] : [];
  }).slice(0, 16);
}
export function toLogos(v: unknown): Logo[] {
  const logos = once(inner(v).flatMap((r): Logo[] => {
    const name = words(r.name, 40), shapes = toShapes(r.shapes);
    // a part that can't be drawn leaves another logo than the agent meant
    return name && shapes.some((s) => s.paint !== 'back') && shapes.length === Math.min(16, inner(r.shapes).length) ? [{ name, why: words(r.why, 160), good: words(r.good, 140), bad: words(r.bad, 140), shapes, ...(r.best === true ? { best: true as const } : {}) }] : [];
  }), (l) => l.name).slice(0, 3);
  const best = logos.findIndex((l) => l.best);
  return logos.map(({ best: _best, ...l }, i) => (i === best ? { ...l, best: true } : l));
}
export function toMade(out: unknown): Made {
  const [r = {}] = rows(out) as Raw[];
  const colours = once(inner(r.colours).flatMap((c): Colour[] => {
    const value = words(c.value, 7).toLowerCase(), name = words(c.name, 30), use = [...PAINTS, 'other' as const].find((u) => u === c.use);
    return /^#[0-9a-f]{6}$/.test(value) && name && use ? [{ name, value, use }] : [];
  }), (c) => (c.use === 'other' ? c.value : c.use)).slice(0, 6);
  const logos = toLogos(r.logos);
  if (logos.length < 2 || PAINTS.some((p) => !colours.some((c) => c.use === p))) throw Error('There was no brand in it.');
  return {
    logos, colours, letters: words(r.letters, 60),
    slogans: once(inner(r.slogans).map((s) => ({ text: words(s.text, 80), why: words(s.why, 160) })).filter((s) => s.text), (s) => s.text).slice(0, 5),
    tone: inner(r.tone).flatMap((t): ToneRule[] => {
      const [rule, better, now, where] = [words(t.rule, 80), words(t.better, 160), words(t.now, 160), words(t.where, 200)];
      return rule && better ? [{ rule, better, ...(now && where ? { now, where } : {}) }] : [];
    }).slice(0, 4),
  };
}
export const toNames = (out: unknown, had: string[] = []): NameIdea[] => once((rows(out) as Raw[]).flatMap((r): NameIdea[] => {
  const name = words(r.name, 40);
  return /^[a-z][a-z0-9 '&-]+$/i.test(name) && !had.some((h) => h.toLowerCase() === name.toLowerCase()) ? [{ name, why: words(r.why, 160), but: words(r.but, 160) }] : [];
}), (n) => n.name.toLowerCase()).slice(0, 8);

/** The logos as the agent looks at them again: the same tests as the person sees. */
export function sheetOf(logos: Logo[], b: Pick<Brand, 'colours'>): string {
  const c = coloursOf(b), at = (svg: string, size: number) => svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
  return `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#fff}div{display:grid;grid-template-columns:260px 200px 130px 90px 200px;align-items:center;justify-items:center;height:240px}span{display:grid;place-items:center;width:240px;height:220px;background:${c.back}}</style>${logos
    .map((l) => `<div><span>${at(svgOf(l.shapes, c), 180)}</span>${at(svgOf(l.shapes, c, true), 128)}${at(svgOf(l.shapes, c, true), 40)}${at(svgOf(l.shapes, plainly('#111111', '#ffffff')), 16)}${at(svgOf(l.shapes, plainly('#111111', '#ffffff')), 130)}</div>`).join('')}`;
}
export const SHEET = { width: 880, height: 720 };

/** The same agent, with the addresses its searches gave kept in `results`. A search that failed gives none. */
const heard = (query: OneShot, results: Set<string>): OneShot => async function* (p) {
  for await (const m of query(p)) {
    const found = m.type === 'user' ? (m.tool_use_result as { results?: unknown } | undefined)?.results : undefined;
    for (const r of inner(found)) for (const { url } of inner(r.content)) if (typeof url === 'string') results.add(bare(url));
    yield m;
  }
};

/** `photo`: takes a picture of a page, so the agent sees what it drew. Left out, the first drawing stands. */
export function designer(query: OneShot, env?: Record<string, string | undefined>, photo?: (html: string, size: typeof SHEET) => Promise<Uint8Array>): Designer {
  const how = (model: string, maxTurns: number) => ({ model, maxTurns, ...(model === 'opus' ? { fallbackModel: 'sonnet' } : {}), ...(env ? { env } : {}) });
  return {
    async make(folder, feel) {
      const made = toMade(await readOnce(query, folder, makePrompt(feel), MADE, how('opus', 60), 12));
      if (!photo) return made;
      const look = mkdtempSync(join(tmpdir(), 'cairvio-logos-'));
      try {
        writeFileSync(join(look, 'sheet.png'), await photo(sheetOf(made.logos, made), SHEET));
        const again = toLogos(rows(await readOnce(query, look, lookPrompt(made.logos), LOGOS, how('opus', 10), 8)));
        return again.length === made.logos.length ? { ...made, logos: again } : made;
      } catch { return made; } finally { rmSync(look, { recursive: true, force: true }); }
    },
    async redraw(folder, logo, part, wish) {
      const out = rows(await readOnce(query, folder, redrawPrompt(logo, part, wish), SHAPES, how('opus', 4), 5)), shapes = toShapes(out);
      if (shapes.length !== Math.min(16, out.length) || !shapes.some((s) => s.paint !== 'back')) throw Error('There was no logo in it.');
      return shapes;
    },
    async names(folder, about, had) {
      const names = toNames(await readOnce(query, folder, namesPrompt(about, had), NAMES, how('sonnet', 20), 5), had);
      if (!names.length) throw Error('There were no names in it.');
      return names;
    },
    async web(name) {
      const results = new Set<string>();
      return toWeb(rows(await readOnce(heard(query, results), tmpdir(), webPrompt(name), WEB, { ...how('haiku', 14), tools: ['WebSearch'], allowedTools: ['WebSearch'] }, 3)), name, results);
    },
  };
}

const EMPTY: Brand = { logos: [], colours: [], letters: '', slogans: [], tone: [], names: [], picked: {} };
/** The brand of each project, in a file of its own. */
export class BrandShelf {
  constructor(private readonly folder: string) {}
  private file(project: string) { return join(this.folder, `${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`); }
  get(project: string): Brand {
    const file = this.file(project);
    let kept: Partial<Brand> | null;
    try { kept = JSON.parse(readFileSync(file, 'utf8')) as Partial<Brand> | null; } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return EMPTY;
      throw Error(`Cairvio can’t read the brand of this project, so it leaves it alone. It is in ${file}.`);
    }
    if (!Array.isArray(kept?.logos) || !Array.isArray(kept.names)) throw Error(`Cairvio doesn’t understand the brand of this project, so it leaves it alone. It is in ${file}.`);
    return { ...EMPTY, ...kept };
  }
  /** Null when nothing was ever made for it. */
  read(project: string): Brand | null { return existsSync(this.file(project)) ? this.get(project) : null; }
  /** Looked up again when it is written: an agent can have been busy for minutes before it. */
  change(project: string, how: (now: Brand) => Brand) { saveFile(this.file(project), JSON.stringify(how(this.get(project)))); }
}
