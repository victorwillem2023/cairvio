import { spawn } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readKept, saveFile } from '../engine/save';
import { DRAWINGS, svgOf, type Drawn, type DrawnModel } from '../shared/drawn';
import { fileNameOf, type handleDrawn } from './drawn';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type DrawnStore = Pick<ReturnType<typeof handleDrawn>, 'of' | 'one' | 'keep' | 'onGet'>;
interface Wrote { file: string; was: Buffer | null; is: Buffer; before: DrawnModel[] | undefined }
interface Pending { project: string; id: string; file: string; step: number; session: string }

/** Measured on this computer with headless Blender 5.3.1 (5-6 s warm, ~10 s cold start). */
export const RAISE_SECONDS = 6;
const GLB_MAGIC = Buffer.from([0x67, 0x6c, 0x54, 0x46]);
const GLB_PATH = new RegExp(`^${DRAWINGS}/[^/\\\\:.][^/\\\\:]*\\.glb$`);
const BLENDER_MISSING = 'Blender isn’t on this computer yet. It is free at https://www.blender.org/download/';
const TIMEOUT_MS = 120_000;

/** True when the bytes hold a real binary glTF (.glb) header. */
export const isGlb = (buf: Buffer | null | undefined): boolean => Boolean(buf && buf.length >= 12 && buf.subarray(0, 4).equals(GLB_MAGIC));

const isFile = (f: string) => { try { return statSync(f).isFile(); } catch { return false; } };
const within = (dir: string) => { try { return readdirSync(dir).filter((d) => /^Blender \d/.test(d)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((d) => join(dir, d, 'blender.exe')); } catch { return []; } };

/** Finds the Blender program on this computer, or null when it isn't installed. */
export function findBlender(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | null {
  const win = platform === 'win32', name = win ? 'blender.exe' : 'blender';
  const places = [
    env.BLENDER,
    ...(env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean).map((d) => join(d, name)),
    ...(win ? [...within(join(env.ProgramFiles ?? '', 'Blender Foundation')), ...within(join(env.LOCALAPPDATA ?? '', 'Programs', 'Blender Foundation')), join(env['ProgramFiles(x86)'] ?? '', 'Steam', 'steamapps', 'common', 'Blender', name)] : []),
    ...(platform === 'darwin' ? ['/Applications/Blender.app/Contents/MacOS/Blender'] : []),
  ];
  return places.filter((p): p is string => Boolean(p)).find(isFile) ?? null;
}

/** Arguments passed when running Blender without a window to raise an SVG into a GLB. */
export interface RunBlenderArgs { blender: string; script: string; svg: string; out: string }
/** Runs Blender in background mode to convert an SVG into a GLB file. */
export type RunBlender = (args: RunBlenderArgs) => Promise<void>;

const defaultScript = () => resolve(dirname(fileURLToPath(import.meta.url)), '../../beside/raise.py').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');

/** Runs Blender without opening a window, using our own raise.py script. */
export function runBlender({ blender, script, svg, out }: RunBlenderArgs): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(blender, ['--background', '--factory-startup', '--disable-autoexec', '--python-exit-code', '1', '--python', script, '--', svg, out], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: string[] = [];
    const timer = setTimeout(() => { child.kill(); fail(Error('Blender took too long and was stopped.')); }, TIMEOUT_MS);
    child.stdout.on('data', (d) => chunks.push(String(d)));
    child.stderr.on('data', (d) => chunks.push(String(d)));
    child.on('error', (e) => { clearTimeout(timer); fail(Error(`Blender couldn’t start: ${e.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) { done(); return; }
      const tail = chunks.join('').split(/\r?\n/).filter((l) => l.trim()).slice(-4).join(' ');
      fail(Error(`Blender couldn’t raise this drawing into 3D.${tail ? ` ${tail}` : ''}`));
    });
  });
}

const bytes = (file: string) => { try { return readFileSync(file); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; } };
const isPending = (v: unknown): v is Pending => typeof v === 'object' && v !== null && typeof (v as Pending).project === 'string' && typeof (v as Pending).id === 'string' && typeof (v as Pending).file === 'string' && GLB_PATH.test((v as Pending).file) && !(v as Pending).file.includes('..') && Number.isInteger((v as Pending).step) && (v as Pending).step >= 0 && typeof (v as Pending).session === 'string' && Boolean((v as Pending).session);
const readPending = (file: string): Pending[] => { const raw = readKept(file); if (raw === null) return []; try { const v: unknown = JSON.parse(raw); return Array.isArray(v) ? v.filter(isPending) : []; } catch { return []; } };
const putBack = (w: Wrote) => { if (w.was) saveFile(w.file, w.was); else rmSync(w.file, { force: true }); };
const withModel = (m: Drawn, next: DrawnModel): Drawn => { const models = [...(m.models ?? []).filter((x) => x.file !== next.file), next]; return { ...m, models }; };
const folderReady = (p: string) => { const f = join(p, DRAWINGS); if (existsSync(f) && !lstatSync(f).isDirectory()) throw Error(`“${DRAWINGS}” in this project isn’t a plain folder, so nothing was saved there.`); };

interface Needs {
  drawn: DrawnStore;
  file: string;
  known: (project: string) => string;
  mayChange: (project: string) => string;
  find?: () => string | null;
  run?: RunBlender;
  script?: string;
}

async function raiseSvgToGlb(m: Drawn, program: string, script: string, run: RunBlender): Promise<Buffer> {
  const tmp = mkdtempSync(join(tmpdir(), 'cairvio-3d-'));
  let glb: Buffer | null = null;
  try {
    const svg = join(tmp, 'drawing.svg'), out = join(tmp, 'out.glb');
    writeFileSync(svg, svgOf(m.name, m.steps[m.now]!.look));
    await run({ blender: program, script, svg, out });
    glb = bytes(out);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  if (!isGlb(glb)) throw Error('Blender didn’t make a valid 3D model from this drawing. Try it again.');
  return glb!;
}

/** Turning a drawing into a 3D model: raised quickly through Blender, or watched until the maker writes a built file. */
export function handleDrawn3d(handle: Handle, { drawn, file, known: _known, mayChange, find = findBlender, run = runBlender, script = defaultScript() }: Needs) {
  const wrote = new Map<string, Wrote>(), made = new Map<string, { file: string; is: Buffer }>(), key = (p: string, id: string) => `${p}\0${id}`;
  const keepPending = (list: Pending[]) => saveFile(file, JSON.stringify(list));
  const pendingFiles = (p: string) => new Set(readPending(file).filter((x) => x.project === p).map((x) => x.file));
  const ours = (p: string, id: string) => { const had = made.get(key(p, id)); return had && bytes(join(p, had.file))?.equals(had.is) ? had.file : null; };
  const freeGlb = (p: string, name: string) => { const base = fileNameOf(name), busy = pendingFiles(p); for (let n = 1; ; n++) { const at = `${DRAWINGS}/${base}${n > 1 ? ` ${n}` : ''}.glb`; if (!existsSync(join(p, at)) && !busy.has(at)) return at; } };

  const settle = (project: string) => {
    const all = readPending(file), keep: Pending[] = [];
    let changed = false;
    for (const item of all) {
      if (item.project !== project || !isGlb(bytes(join(project, item.file)))) { keep.push(item); continue; }
      const m = drawn.of(project).find((x) => x.id === item.id);
      if (m) drawn.keep(project, withModel(m, { file: item.file, step: item.step, how: 'built' }));
      changed = true;
    }
    if (changed) keepPending(keep);
  };
  drawn.onGet(settle);

  handle('drawn-blender', () => ({ here: Boolean(find()), seconds: RAISE_SECONDS }));
  handle('drawn-raise', async (project: string, id: string) => {
    const p = mayChange(project), m = drawn.one(p, id), program = find(), k = key(p, id);
    if (!program) throw Error(BLENDER_MISSING);
    folderReady(p);
    const to = ours(p, id) ?? freeGlb(p, m.name), glb = await raiseSvgToGlb(m, program, script, run);
    const full = join(p, to), was = bytes(full), did: Wrote = { file: full, was, is: glb, before: m.models };
    try { saveFile(full, glb); const thing = drawn.keep(p, withModel(m, { file: to, step: m.now, how: 'raised' })); wrote.set(k, did); made.set(k, { file: to, is: glb }); return { thing, file: to }; } catch (e) { putBack(did); throw e; }
  });
  handle('drawn-unraise', (project: string, id: string) => {
    const p = mayChange(project), k = key(p, id), last = wrote.get(k), { models: _, ...m } = drawn.one(p, id);
    if (!last) throw Error('That can’t be taken back anymore.');
    if (!bytes(last.file)?.equals(last.is)) throw Error('The file was changed since, so it stays as it is.');
    putBack(last); wrote.delete(k);
    if (last.was && made.has(k)) made.set(k, { file: made.get(k)!.file, is: last.was }); else made.delete(k);
    drawn.keep(p, { ...m, ...(last.before?.length ? { models: last.before } : {}) });
  });
  handle('drawn-plan', (project: string, id: string) => { const p = mayChange(project), m = drawn.one(p, id); if (!find()) throw Error(BLENDER_MISSING); folderReady(p); return { file: freeGlb(p, m.name), step: m.now }; });
  handle('drawn-watch', (project: string, id: string, target: string, step: number, session: string) => {
    const p = mayChange(project), m = drawn.one(p, id);
    if (typeof target !== 'string' || !GLB_PATH.test(target) || target.includes('..') || !Number.isInteger(step) || step < 0 || step >= m.steps.length || typeof session !== 'string' || !session.trim()) throw Error('That 3D build couldn’t be tracked.');
    keepPending([...readPending(file).filter((x) => !(x.project === p && x.session === session)), { project: p, id, file: target, step, session }]);
  });
  handle('drawn-unbuild', (project: string, id: string, session: string) => { const p = mayChange(project); keepPending(readPending(file).filter((x) => !(x.project === p && x.id === id && x.session === session))); });
  return { settle, forget(project: string) { for (const map of [wrote, made]) for (const k of map.keys()) if (k.startsWith(`${project}\0`)) map.delete(k); keepPending(readPending(file).filter((x) => x.project !== project)); } };
}
