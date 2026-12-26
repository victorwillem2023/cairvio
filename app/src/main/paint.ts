import { copyFileSync } from 'node:fs';
import { readKept, saveFile } from '../engine/save';
import { NO_PAINT, paintedIn, type Painted } from '../shared/paint';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const MOST_MODELS = 200;
/** A model is named by its place in the project, with plain slashes. */
const modelOf = (v: unknown) => { const m = typeof v === 'string' ? v.replace(/\\/g, '/') : ''; if (!m || m.length > 300 || m.startsWith('/') || /(?:^|\/)\.\.(?:\/|$)|:/.test(m)) throw Error('That model isn’t in this project.'); return m; };

/** What was painted on the models of each project. It is Cairvio's own: nothing of it stands in the project. */
export function handlePaint(handle: Handle, { file, known }: { file: string; known: (project: string) => string }) {
  const all = (): Loose => {
    const kept = readKept(file);
    if (kept === null) return {};
    try { const v: unknown = JSON.parse(kept); if (isObject(v)) return v; } catch { /* the next save would write over it */ }
    copyFileSync(file, `${file}.broken`);
    return {};
  };
  const of = (project: string): Loose => { const a = all(); return Object.hasOwn(a, project) && isObject(a[project]) ? a[project] : {}; };
  handle('paint-get', (project: string, model: string): Painted => { const p = of(known(project)), m = modelOf(model); return Object.hasOwn(p, m) ? paintedIn(p[m]) : NO_PAINT; });
  handle('paint-keep', (project: string, model: string, painted: Painted) => {
    const key = known(project), had = of(key), m = modelOf(model), now = paintedIn(painted), { [m]: _, ...others } = had;
    const empty = !now.strokes.length && !Object.keys(now.amount).length && !Object.keys(now.age).length;
    if (!empty && Object.keys(others).length >= MOST_MODELS) throw Error(`${MOST_MODELS} models are painted in this project already.`);
    saveFile(file, JSON.stringify({ ...all(), [key]: empty ? others : { ...others, [m]: now } }));
  });
  return { /** The project is gone from Cairvio. */ forget(project: string) { const { [project]: gone, ...rest } = all(); if (gone !== undefined) saveFile(file, JSON.stringify(rest)); } };
}
