import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { markOf as lineOf } from '../engine/ink';
import { readKept, saveFile } from '../engine/save';
import { isHue, partsIn } from '../shared/colours';
import { DRAWINGS, MOST_MODELS, MOST_STEPS, lookOf, stepped, svgOf, type Look, type Drawn, type DrawnFiles, type DrawnModel, type DrawnPage, type DrawnStep } from '../shared/drawn';
import type { MapMark } from '../shared/mapink';
import { bytes, fileNameOf, putBack, type Wrote } from './drawn-files';
import { handleDrawnPage } from './drawn-page';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, most: number) => (typeof v === 'string' ? v.trim().slice(0, most) : '');
const MOST_THINGS = 300, MOST_BYTES = 20_000_000, PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function lookIn(v: unknown): Look | null {
  if (!isObject(v)) return null;
  const line = lineOf({ line: v.line })?.line;
  return line ? lookOf({ line, hue: isHue(v.hue) ? v.hue : undefined, parts: partsIn(v.parts, line.length / 2) }) : null;
}
const FILE = new RegExp(`^${DRAWINGS}/[^/\\\\:]+\\.(?:svg|png)$`);
const GLB = new RegExp(`^${DRAWINGS}/[^/\\\\:.][^/\\\\:]*\\.glb$`);
const filesIn = (v: unknown): DrawnFiles | null => (isObject(v) && typeof v.svg === 'string' && FILE.test(v.svg) && typeof v.png === 'string' && FILE.test(v.png) && Number.isInteger(v.step) ? { svg: v.svg, png: v.png, step: v.step as number } : null);
const PAGE = new RegExp(`^${DRAWINGS}/[^/\\\\:]+\\.html$`);
const pageIn = (v: unknown): DrawnPage | null => (isObject(v) && typeof v.file === 'string' && PAGE.test(v.file) && Number.isInteger(v.step) && typeof v.sum === 'string' && /^[0-9a-f]{64}$/.test(v.sum) ? { file: v.file, step: v.step as number, sum: v.sum } : null);
const modelsIn = (v: unknown, count: number): DrawnModel[] => (Array.isArray(v) ? v : []).flatMap((x: unknown): DrawnModel[] => (isObject(x) && typeof x.file === 'string' && GLB.test(x.file) && !x.file.includes('..') && Number.isInteger(x.step) && (x.step as number) >= -1 && (x.step as number) < count && (x.how === 'raised' || x.how === 'built') ? [{ file: x.file, step: x.step as number, how: x.how }] : [])).slice(-MOST_MODELS);
/** Only what has the right shape comes through, so a damaged file never breaks the window. */
function drawnIn(v: unknown): Drawn | null {
  if (!isObject(v)) return null;
  const steps = (Array.isArray(v.steps) ? v.steps : []).slice(0, MOST_STEPS).flatMap((s: unknown): DrawnStep[] => { const look = isObject(s) ? lookIn(s.look) : null; return look ? [{ at: Number((s as Loose).at) || 0, look }] : []; }), id = text(v.id, 60), files = filesIn(v.files), page = pageIn(v.page), models = modelsIn(v.models, steps.length);
  if (!id || !steps.length) return null;
  return { id, name: text(v.name, 60) || 'drawing', steps, now: Number.isInteger(v.now) && steps[v.now as number] ? v.now as number : steps.length - 1, ...(files ? { files } : {}), ...(page ? { page } : {}), ...(models.length ? { models } : {}) };
}


interface Needs { file: string; known: (project: string) => string; mayChange: (project: string) => string; /** Opens a file with the program the person has for it. Gives why it couldn't, or nothing. */ open: (file: string) => Promise<string> }

/** What was made in each project, with its steps. The steps are Cairvio's own; only what the person saves stands in the project. */
export function handleDrawn(handle: Handle, { file, known, mayChange, open }: Needs) {
  const all = (): Loose => {
    const kept = readKept(file);
    if (kept === null) return {};
    try { const v: unknown = JSON.parse(kept); if (isObject(v)) return v; } catch { /* the next save would write over it */ }
    copyFileSync(file, `${file}.broken`);
    return {};
  };
  const of = (project: string): Drawn[] => { const a = all(); return (Object.hasOwn(a, project) && Array.isArray(a[project]) ? a[project] as unknown[] : []).flatMap((m) => drawnIn(m) ?? []); };
  const keep = (project: string, m: Drawn): Drawn => { const had = of(project), there = had.some((x) => x.id === m.id); if (!there && had.length >= MOST_THINGS) throw Error(`There are ${had.length} drawings kept in this project already.`); saveFile(file, JSON.stringify({ ...all(), [project]: there ? had.map((x) => (x.id === m.id ? m : x)) : [...had, m] })); return m; };
  const one = (project: string, id: string) => { const m = of(project).find((x) => x.id === id); if (!m) throw Error('That drawing isn’t there anymore.'); return m; };
  /** What the last save of each thing did, to take it back. */
  const wrote = new Map<string, { files: Wrote[]; before: DrawnFiles | undefined }>();
  /** What Cairvio wrote itself, so it never writes over what somebody else changed. */
  const ours = (project: string, m: Drawn) => { const step = m.files && m.steps[m.files.step]; return Boolean(m.files && step && bytes(join(project, m.files.svg))?.toString('utf8') === svgOf(m.name, step.look)); };
  const folderFor = (p: string) => { const folder = join(p, DRAWINGS); if (existsSync(folder) && !lstatSync(folder).isDirectory()) throw Error(`“${DRAWINGS}” in this project isn’t a plain folder, so nothing was saved there.`); };
  const free = (project: string, name: string) => { const base = fileNameOf(name); for (let n = 1; ; n++) { const at = `${DRAWINGS}/${base}${n > 1 ? ` ${n}` : ''}`; if (!existsSync(join(project, `${at}.svg`)) && !existsSync(join(project, `${at}.png`))) return { svg: `${at}.svg`, png: `${at}.png` }; } };

  const beforeGet: ((project: string) => void)[] = [], afterTrim: ((project: string, id: string, over: number) => void)[] = [];
  const advance = (p: string, had: Drawn, look: Look) => { const next = stepped(had, look, Date.now()); if (next === had) return had; const over = next.steps === had.steps ? 0 : had.steps.length + 1 - next.steps.length; keep(p, next); if (over > 0) for (const fn of afterTrim) fn(p, had.id, over); return next; };
  handle('drawn-get', (project: string) => { const p = known(project); for (const fn of beforeGet) fn(p); return of(p); });
  handle('drawn-hold', (project: string, id: string | undefined, name: string, look: Look): Drawn => {
    const p = known(project), now = lookIn(look), had = typeof id === 'string' ? of(p).find((x) => x.id === id) : undefined;
    if (!now) throw Error('There is no drawing in that.');
    if (!had) return keep(p, { id: randomUUID(), name: text(name, 60) || 'drawing', steps: [{ at: Date.now(), look: now }], now: 0 });
    return advance(p, had, now);
  });
  handle('drawn-save', (project: string, id: string, png: Uint8Array): Drawn => {
    const p = mayChange(project), m = one(p, id), picture = Buffer.from(png);
    if (picture.length > MOST_BYTES || !picture.subarray(0, 8).equals(PNG)) throw Error('That picture couldn’t be made. Try it again.');
    folderFor(p);
    const to = ours(p, m) ? { svg: m.files!.svg, png: m.files!.png } : free(p, m.name), did: Wrote[] = [];
    try {
      for (const [at, is] of [[to.svg, Buffer.from(svgOf(m.name, m.steps[m.now]!.look))], [to.png, picture]] as const) { const f = join(p, at), was = bytes(f); saveFile(f, is); did.push({ file: f, was, is }); }
    } catch (e) { putBack(did); throw e; }
    wrote.set(id, { files: did, before: m.files });
    return keep(p, { ...m, files: { ...to, step: m.now } });
  });
  handle('drawn-unsave', (project: string, id: string) => {
    const p = mayChange(project), last = wrote.get(id), { files: _, ...m } = one(p, id);
    if (!last) throw Error('That can’t be taken back anymore.');
    if (last.files.some((w) => !bytes(w.file)?.equals(w.is))) throw Error('The file was changed since, so it stays as it is.');
    putBack(last.files);
    wrote.delete(id);
    keep(p, { ...m, ...(last.before ? { files: last.before } : {}) });
  });
  handleDrawnPage(handle, { known, mayChange, open, one, keep, folderFor });
  return {
    /** A drawing on the map was changed there. When it is a thing with steps, this is its next one. */
    laid(project: string, m: MapMark) {
      const had = m.of && m.line ? of(project).find((x) => x.id === m.of) : undefined;
      if (had) advance(project, had, lookOf({ line: m.line!, hue: m.hue, parts: m.parts }));
    },
    of, one, keep, onGet(fn: (project: string) => void) { beforeGet.push(fn); }, onTrim(fn: (project: string, id: string, over: number) => void) { afterTrim.push(fn); },
    forget(project: string) { const { [project]: gone, ...rest } = all(); if (gone !== undefined) saveFile(file, JSON.stringify(rest)); },
  };
}
