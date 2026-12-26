import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { findBlender, runBlenderUnwrap } from '../engine/blender';
import { readKept, saveFile } from '../engine/save';
import { modelPathOf, paintedName, unwrappedName, type PaintSaved } from '../shared/painted';
import { bytes, putBack, type Wrote } from './drawn-files';
import { sumOf } from './drawn-page';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
const MOST_BYTES = 150_000_000;

interface KeptOut { file: string; sum: string }
const keptIn = (v: unknown): KeptOut | null => {
  if (!isObject(v) || typeof v.file !== 'string' || typeof v.sum !== 'string' || !/^[0-9a-f]{64}$/.test(v.sum)) return null;
  try { return { file: modelPathOf(v.file), sum: v.sum }; } catch { return null; }
};
const isGlb = (b: Buffer) => b.length >= 20 && b.length <= MOST_BYTES && b.subarray(0, 4).toString('latin1') === 'glTF' && b.readUInt32LE(4) === 2;

/** Verifies `model` is a real `.glb` inside `project` (not through a link outside) and returns both paths. */
function sourceOf(project: string, model: string): { rel: string; abs: string } {
  const rel = modelPathOf(model);
  let root: string, abs: string;
  try { root = realpathSync(project); abs = realpathSync(join(project, rel)); } catch { throw Error('That model isn’t there anymore.'); }
  const way = relative(root, abs);
  if (way.startsWith('..') || way === '' || /^(?:[a-z]:|[\\/])/i.test(way) || !statSync(abs).isFile()) {
    throw Error('That model isn’t in this project.');
  }
  return { rel, abs };
}

/** Project-relative paths of every file already standing beside `model`, so nothing is ever overwritten. */
function takenBeside(project: string, model: string): Set<string> {
  const folder = dirname(join(project, model)), prefix = dirname(model);
  try { return new Set(readdirSync(folder).map((name) => (prefix === '.' ? name : `${prefix}/${name}`))); } catch { return new Set(); }
}

/** Cairvio's own record of painted exports (in userData, never in the project). */
function outStore(file: string) {
  const all = (): Loose => {
    const kept = readKept(file);
    if (kept === null) return {};
    try { const v: unknown = JSON.parse(kept); if (isObject(v)) return v; } catch { /* keep a copy before overwriting */ }
    copyFileSync(file, `${file}.broken`);
    return {};
  };
  const of = (project: string): Record<string, KeptOut> => {
    const a = all(), raw = Object.hasOwn(a, project) && isObject(a[project]) ? a[project] : {};
    return Object.fromEntries(Object.entries(raw).flatMap(([k, v]) => { const ok = keptIn(v); return ok ? [[k, ok]] : []; }));
  };
  const keep = (project: string, model: string, entry: KeptOut | undefined) => {
    const had = of(project), { [model]: _, ...rest } = had;
    saveFile(file, JSON.stringify({ ...all(), [project]: entry ? { ...rest, [model]: entry } : rest }));
  };
  const forget = (project: string) => { const { [project]: gone, ...rest } = all(); if (gone !== undefined) saveFile(file, JSON.stringify(rest)); };
  return { of, keep, forget };
}

async function runUnwrap(
  project: string,
  rel: string,
  abs: string,
  blender: string,
  script: string,
  mayChange: (project: string) => string,
  unwrap: NonNullable<PaintOutNeeds['unwrap']>,
): Promise<{ target: string; wrote: Wrote }> {
  const stage = mkdtempSync(join(tmpdir(), 'cairvio-uv-'));
  try {
    const tmpOut = join(stage, `${randomUUID()}.glb`);
    await unwrap(blender, script, abs, tmpOut);
    const buf = readFileSync(tmpOut);
    if (!isGlb(buf)) throw Error('Blender finished, but the unwrapped file isn’t a valid .glb.');
    const p = mayChange(project), target = unwrappedName(rel, takenBeside(p, rel)), dst = join(p, target);
    if (existsSync(dst)) throw Error('Another file appeared there while Blender ran. Try again.');
    saveFile(dst, buf);
    return { target, wrote: { file: dst, was: null, is: buf } };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

export interface PaintOutNeeds {
  /** Cairvio's own record of painted exports (kept in userData, never in the project). */
  file: string;
  known: (project: string) => string;
  mayChange: (project: string) => string;
  /** Path to `beside/unwrap.py`. */
  script: string;
  /** Finds Blender on this computer. Replaceable in tests. */
  find?: () => string | null;
  /** Runs headless Blender unwrap. Replaceable in tests. */
  unwrap?: (blender: string, script: string, inputGlb: string, outputGlb: string) => Promise<void>;
}

/** Writes baked painted models and Blender-unwrapped copies beside the original, never over somebody else's file, each with one undo. */
export function handlePaintOut(handle: Handle, { file, mayChange, script, find = () => findBlender(), unwrap = runBlenderUnwrap }: PaintOutNeeds) {
  const store = outStore(file), saved = new Map<string, { wrote: Wrote; before: KeptOut | undefined }>(), unwrapped = new Map<string, Wrote>();
  const keyOf = (p: string, m: string) => `${p}\0${m.toLowerCase()}`;

  handle('paint-blender', () => Boolean(find()));

  handle('paint-save', (project: string, model: string, glb: Uint8Array): PaintSaved => {
    const p = mayChange(project), { rel } = sourceOf(p, model), buf = Buffer.from(glb);
    if (!isGlb(buf)) throw Error('The painted model couldn’t be packed as a .glb file.');
    const prev = store.of(p)[rel], had = prev && prev.file.toLowerCase() !== rel.toLowerCase() ? bytes(join(p, prev.file)) : null;
    const ours = Boolean(prev && had && sumOf(had) === prev.sum);
    const target = ours ? prev!.file : paintedName(rel, takenBeside(p, rel));
    const abs = join(p, target), was = bytes(abs);
    if (!ours && existsSync(abs)) throw Error('Another file already stands there, so nothing was overwritten.');
    saveFile(abs, buf);
    saved.set(keyOf(p, rel), { wrote: { file: abs, was, is: buf }, before: prev });
    store.keep(p, rel, { file: target, sum: sumOf(buf) });
    return { file: target };
  });

  handle('paint-unsave', (project: string, model: string) => {
    const p = mayChange(project), rel = modelPathOf(model), k = keyOf(p, rel), last = saved.get(k);
    if (!last) throw Error('That can’t be taken back anymore.');
    if (!bytes(last.wrote.file)?.equals(last.wrote.is)) throw Error('The file was changed since, so it stays as it is.');
    putBack([last.wrote]); saved.delete(k); store.keep(p, rel, last.before);
  });

  handle('paint-unwrap', async (project: string, model: string): Promise<PaintSaved> => {
    const p = mayChange(project), { rel, abs } = sourceOf(p, model), blender = find();
    if (!blender) throw Error('Blender isn’t on this computer yet. Install Blender to make a UV layout.');
    const { target, wrote } = await runUnwrap(project, rel, abs, blender, script, mayChange, unwrap);
    unwrapped.set(keyOf(p, target), wrote);
    return { file: target };
  });

  handle('paint-ununwrap', (project: string, model: string) => {
    const p = mayChange(project), rel = modelPathOf(model), k = keyOf(p, rel), last = unwrapped.get(k);
    if (!last) throw Error('That can’t be taken back anymore.');
    if (!bytes(last.file)?.equals(last.is)) throw Error('The file was changed since, so it stays as it is.');
    putBack([last]); unwrapped.delete(k);
  });

  return { forget: store.forget };
}
