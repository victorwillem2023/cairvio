import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const DEEP = 6, MOST = 200, MOST_SEEN = 20_000, MOST_BYTES = 150_000_000;
/** Folders where the models of a project never are, and that can be huge. */
const NOT = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'Library', 'Temp']);

/** The 3D models (.glb) in a project, by their place in it, the ones nearest the top first. */
export function modelsIn(project: string): string[] {
  const found: string[] = [];
  let seen = 0;
  const look = (folder: string, deep: number) => {
    let all;
    try { all = readdirSync(folder, { withFileTypes: true }); } catch { return; }
    for (const e of all.sort((a, b) => a.name.localeCompare(b.name))) {
      if (found.length >= MOST || ++seen > MOST_SEEN) return;
      if (e.isFile() && /\.glb$/i.test(e.name)) found.push(relative(project, join(folder, e.name)).split(sep).join('/'));
    }
    if (deep < DEEP) for (const e of all) if (e.isDirectory() && !e.name.startsWith('.') && !NOT.has(e.name)) look(join(folder, e.name), deep + 1);
  };
  look(project, 0);
  return found;
}
/** What is in one of them. A link that leads out of the project is refused. */
export function modelFrom(project: string, model: string): Uint8Array {
  if (typeof model !== 'string' || !/\.glb$/i.test(model)) throw Error('That isn’t a model Cairvio can paint on. It needs a .glb file.');
  let at: string, root: string;
  try { root = realpathSync(project); at = realpathSync(join(project, model)); } catch { throw Error('That model isn’t there anymore.'); }
  if (relative(root, at).startsWith('..') || relative(root, at) === '' || /^(?:[a-z]:|[\\/])/i.test(relative(root, at))) throw Error('That model isn’t in this project.');
  const s = statSync(at);
  if (!s.isFile()) throw Error('That model isn’t there anymore.');
  if (s.size > MOST_BYTES) throw Error(`That model is ${Math.round(s.size / 1e6)} MB. That is too big to paint on here.`);
  return readFileSync(at);
}
export function handlePaintModels(handle: Handle, known: (project: string) => string) {
  handle('paint-models', (project: string) => modelsIn(known(project)));
  handle('paint-model', (project: string, model: string) => modelFrom(known(project), model));
}
