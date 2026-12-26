import { MOST_PARTS, stretches, type Part } from './colours';

// One thing that was made, with everything it was before. It can stand in more than one place: on the map, in a prompt, as a file in the project.

/** How a drawing looks, wherever it lies: its line is counted from its own top left corner. */
export interface Look { line: number[]; hue?: string; parts?: Part[] }
export interface DrawnStep { at: number; look: Look }
/** Where it was written in the project, and which step that was. */
export interface DrawnFiles { svg: string; png: string; step: number }
/** A 3D model made from a step of this drawing, kept in the project. */
export interface DrawnModel { file: string; step: number; how: 'raised' | 'built' }
export interface Drawn { id: string; name: string; steps: DrawnStep[]; /** The step it is on now. Later ones are kept, until something else is changed. */ now: number; files?: DrawnFiles; models?: DrawnModel[] }
export interface DrawnApi {
  get(project: string): Promise<Drawn[]>;
  /** Takes over how it looks now, and gives the thing. Without `id`, or with one that is gone, it is a new thing. */
  hold(project: string, id: string | undefined, name: string, look: Look): Promise<Drawn>;
  /** Writes it in the project, as lines (svg) and as a picture (png). */
  save(project: string, id: string, png: Uint8Array): Promise<Drawn>;
  /** Takes the last save back: the files are what they were before. */
  unsave(project: string, id: string): Promise<void>;
  /** Whether Blender was found on this computer, and about how many seconds raising takes. */
  blender(): Promise<{ here: boolean; seconds: number }>;
  /** Raises the drawing into a flat 3D shape with depth, through Blender without a window. */
  raise(project: string, id: string): Promise<{ thing: Drawn; file: string }>;
  /** Takes the last raised 3D file back: puts back what was there before. */
  unraise(project: string, id: string): Promise<void>;
  /** Checks Blender and picks a free `drawings/<name>.glb` path before the maker starts building. */
  plan(project: string, id: string): Promise<{ file: string; step: number }>;
  /** Watches for a built `.glb` file and adds it to the drawing only once it is really on disk. */
  watch(project: string, id: string, file: string, step: number, session: string): Promise<void>;
  /** Stops watching for a background build that was taken back. */
  unbuild(project: string, id: string, session: string): Promise<void>;
}
export const MOST_STEPS = 40, MOST_MODELS = 40, OWN_HUE = '#e5ae52';
/** The folder in the project. */
export const DRAWINGS = 'drawings';

/** Shifts a saved step index when `over` middle steps were trimmed after the first. */
export const shiftStep = (n: number, over: number) => (over > 0 && n > 0 ? (n > over ? n - over : -1) : n);

/** The look of something that was drawn, without the place where it lies. */
export function lookOf({ line, hue, parts }: { line: readonly number[]; hue?: string | undefined; parts?: Part[] | undefined }): Look {
  const least = (odd: 0 | 1) => line.reduce((l, n, i) => (i % 2 === odd ? Math.min(l, n) : l), Infinity), left = least(0), top = least(1);
  return { line: line.map((n, i) => Math.round((n - (i % 2 ? top : left)) * 10) / 10), ...(hue ? { hue } : {}), ...(parts?.length ? { parts: parts.slice(0, MOST_PARTS) } : {}) };
}
const key = ({ line, hue, parts }: Look) => JSON.stringify([line, hue ?? '', (parts ?? []).map((p) => [p.name, p.from, p.hue ?? ''])]);
/** The same thing with another look. A look it had before is gone back to; a new one comes after the step it is on. */
export function stepped(m: Drawn, look: Look, at: number): Drawn {
  const same = key(look);
  if (m.steps[m.now] && key(m.steps[m.now]!.look) === same) return m;
  const had = m.steps.findLastIndex((s) => key(s.look) === same);
  if (had >= 0) return { ...m, now: had };
  const all = [...m.steps, { at, look }], over = Math.max(0, all.length - MOST_STEPS), { files, models, ...bare } = m;
  // the first one is how it began, so the ones after it go first
  const steps = over ? [all[0]!, ...all.slice(1 + over)] : all;
  return { ...bare, steps, now: steps.length - 1, ...(files ? { files: { ...files, step: shiftStep(files.step, over) } } : {}), ...(models ? { models: models.map((x) => ({ ...x, step: shiftStep(x.step, over) })) } : {}) };
}
/** The file in the project shows how it looks now. */
export const isSaved = (m: Drawn) => m.files?.step === m.now;

export interface Sheet { wide: number; tall: number; pen: number; lines: { points: [number, number][]; hue: string }[] }
/** What a picture of it is made of, with some air around it. */
export function sheetOf(look: Look): Sheet {
  const points = Array.from({ length: Math.floor(look.line.length / 2) }, (_, i): [number, number] => [look.line[i * 2]!, look.line[i * 2 + 1]!]);
  const wide = Math.max(1, ...points.map((p) => p[0])), tall = Math.max(1, ...points.map((p) => p[1])), pen = Math.max(2, Math.round(Math.max(wide, tall) / 60)), air = pen * 2;
  return { wide: Math.ceil(wide + air * 2), tall: Math.ceil(tall + air * 2), pen, lines: stretches(points, look, OWN_HUE).map((s) => ({ hue: s.hue, points: s.points.map(([x, y]): [number, number] => [x + air, y + air]) })) };
}
const safe = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export function svgOf(name: string, look: Look): string {
  const { wide, tall, pen, lines } = sheetOf(look), n = (v: number) => String(Math.round(v * 10) / 10);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${tall}" width="${wide}" height="${tall}" fill="none" stroke-width="${pen}" stroke-linecap="round" stroke-linejoin="round">\n  <title>${safe(name)}</title>\n${lines.map((l) => `  <path stroke="${safe(l.hue)}" d="${l.points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('')}"/>`).join('\n')}\n</svg>\n`;
}
