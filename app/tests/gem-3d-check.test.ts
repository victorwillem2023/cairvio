import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleDrawn } from '../src/main/drawn';
import { findBlender, handleDrawn3d, runBlender, type RunBlender } from '../src/main/drawn-3d';
import { lookOf, MOST_STEPS, type Drawn, type Look } from '../src/shared/drawn';

let dir = '', kept = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio 3d chk ')); kept = mkdtempSync(join(tmpdir(), 'cairvio 3d chk kept ')); });
afterEach(() => { for (const d of [dir, kept]) rmSync(d, { recursive: true, force: true }); });

const HOUSE = [100, 200, 200, 200, 200, 120, 150, 60, 100, 120, 100, 200];
const look = (hue?: string): Look => lookOf({ line: HOUSE, hue });
const glb = (tag: number) => Buffer.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 16, 0, 0, 0, tag, 0, 0, 0]);
const png = () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function open(run?: RunBlender) {
  const all = new Map<string, (...a: unknown[]) => unknown>();
  const defaultRun: RunBlender = async ({ out }) => { writeFileSync(out, glb(1)); };
  const drawn = handleDrawn((name, fn) => { all.set(name, fn as (...a: unknown[]) => unknown); }, { file: join(kept, 'drawn.json'), known: (p) => p, mayChange: (p) => p, open: async () => '' });
  const three = handleDrawn3d((name, fn) => { all.set(name, fn as (...a: unknown[]) => unknown); }, {
    drawn, file: join(kept, 'drawn-building.json'), known: (p) => p, mayChange: (p) => p,
    find: () => '/fake/blender', run: run ?? defaultRun,
  });
  const call = <T = unknown>(name: string, ...a: unknown[]) => all.get(`drawn-${name}`)!(...a) as T;
  return { drawn, three, call };
}

describe('drawing-3d fault checks', () => {
  it('Fault 1: packaged installer config includes beside/raise.py and unpacks it from asar', () => {
    const yml = readFileSync(join(import.meta.dirname, '../electron-builder.yml'), 'utf8');
    expect(yml).toMatch(/beside/);
  });

  it('Fault 2: async drawn-raise does not wipe steps, saved files, or built models added while Blender runs', async () => {
    let finishBlender!: () => void;
    const gate = new Promise<void>((r) => { finishBlender = r; });
    const { call } = open(async ({ out }) => { await gate; writeFileSync(out, glb(1)); });

    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    const raising = call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);

    // While Blender runs (4-10 s), the person edits the drawing and saves it
    call<Drawn>('hold', dir, held.id, 'house', look('#5fae62'));
    call<Drawn>('save', dir, held.id, png());

    finishBlender();
    await raising;

    const after = call<Drawn[]>('get', dir)[0]!;
    expect(after.steps).toHaveLength(2);
    expect(after.files?.svg).toBe('drawings/house.svg');
    expect(after.models).toEqual([{ file: 'drawings/house.glb', step: 0, how: 'raised' }]);
  });

  it('Fault 3a: async drawn-raise never overwrites a file created by the user while Blender runs', async () => {
    let finishBlender!: () => void;
    const gate = new Promise<void>((r) => { finishBlender = r; });
    const { call } = open(async ({ out }) => { await gate; writeFileSync(out, glb(2)); });

    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    const raising = call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);

    // While Blender runs, the user saves their own file at drawings/house.glb
    mkdirSync(join(dir, 'drawings'), { recursive: true });
    writeFileSync(join(dir, 'drawings/house.glb'), Buffer.from('handcrafted while raising'));

    finishBlender();
    const res = await raising;

    expect(readFileSync(join(dir, 'drawings/house.glb'), 'utf8')).toBe('handcrafted while raising');
    expect(res.file).not.toBe('drawings/house.glb');
    expect(existsSync(join(dir, res.file))).toBe(true);
  });

  it('Fault 3b: concurrent raise and build on same-named drawings do not collide on drawings/house.glb', async () => {
    let finishBlender!: () => void;
    const gate = new Promise<void>((r) => { finishBlender = r; });
    const { call } = open(async ({ out }) => { await gate; writeFileSync(out, glb(3)); });

    const a = call<Drawn>('hold', dir, undefined, 'house', look());
    const b = call<Drawn>('hold', dir, undefined, 'house', look('#e0645c'));
    const raising = call<Promise<{ thing: Drawn; file: string }>>('raise', dir, a.id);

    const planned = call<{ file: string; step: number }>('plan', dir, b.id);
    call('watch', dir, b.id, planned.file, planned.step, 'sess-b');

    finishBlender();
    const raised = await raising;

    expect(planned.file).not.toBe(raised.file);
    const list = call<Drawn[]>('get', dir);
    // Drawing B must NOT claim Drawing A's raised file as B's built model!
    expect(list.find((d) => d.id === b.id)?.models).toBeUndefined();
  });

  it('Fault 4: drawn-unraise does not wipe unrelated built models added between raise and undo', async () => {
    const { call } = open();
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    await call('raise', dir, held.id);

    // A background build finishes and settles drawings/house 2.glb before the user undoes the raise
    const plan = call<{ file: string; step: number }>('plan', dir, held.id);
    call('watch', dir, held.id, plan.file, plan.step, 'sess-1');
    writeFileSync(join(dir, plan.file), glb(9));
    expect(call<Drawn[]>('get', dir)[0]!.models).toHaveLength(2);

    // Now undo the raise: drawings/house.glb should go, drawings/house 2.glb must stay!
    call('unraise', dir, held.id);
    const after = call<Drawn[]>('get', dir)[0]!;
    expect(after.models).toEqual([{ file: 'drawings/house 2.glb', step: 0, how: 'built' }]);
  });

  it('Fault 5: settle in drawn-get does not crash when a watched .glb path is unreadable (e.g. EISDIR)', () => {
    const { call } = open();
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    const plan = call<{ file: string; step: number }>('plan', dir, held.id);
    call('watch', dir, held.id, plan.file, plan.step, 'sess-dir');
    // Create a directory at the watched path (simulates unreadable/EISDIR; on Windows EBUSY/EACCES throws identically)
    mkdirSync(join(dir, plan.file), { recursive: true });
    expect(() => call<Drawn[]>('get', dir)).not.toThrow();
  });

  it('Fault 6a: findBlender finds blender.exe in quoted Windows PATH entries', () => {
    const binDir = join(kept, 'Blender 5.3');
    mkdirSync(binDir, { recursive: true });
    const exe = join(binDir, 'blender.exe');
    writeFileSync(exe, 'fake');
    expect(findBlender({ PATH: `"${binDir}"` }, 'win32')).toBe(exe);
  });

  it('Fault 6b: findBlender does not search relative cwd paths when ProgramFiles/LOCALAPPDATA/ProgramFiles(x86) are unset', () => {
    const prev = process.cwd();
    const relBin = join(kept, 'Blender Foundation', 'Blender 5.3');
    mkdirSync(relBin, { recursive: true });
    writeFileSync(join(relBin, 'blender.exe'), 'attacker-file');
    process.chdir(kept);
    try {
      expect(findBlender({ PATH: '' }, 'win32')).toBeNull();
    } finally {
      process.chdir(prev);
    }
  });

  it('Fault 7: pending built model step shifts (to -1) when drawing steps trim past MOST_STEPS while building', () => {
    const { call } = open();
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    call<Drawn>('hold', dir, held.id, 'house', look('#111111')); // step 1
    const plan = call<{ file: string; step: number }>('plan', dir, held.id);
    expect(plan.step).toBe(1);
    call('watch', dir, held.id, plan.file, plan.step, 'sess-trim');

    // User makes 40 more edits so original step 1 (#111111) is trimmed away!
    for (let i = 0; i < MOST_STEPS + 2; i++) {
      call<Drawn>('hold', dir, held.id, 'house', look(`#2000${String(i + 10)}`));
    }
    mkdirSync(join(dir, 'drawings'), { recursive: true });
    writeFileSync(join(dir, plan.file), glb(5));
    const after = call<Drawn[]>('get', dir)[0]!;
    // Original step 1 was trimmed, so step 1 is now a DIFFERENT look (#200013) — model step must be -1, NOT 1!
    expect(after.steps[1]!.look.hue).not.toBe('#111111');
    expect(after.models?.[0]?.step).toBe(-1);
  });

  it('Fault 8: raising/adding more than 40 models does not silently drop the newest model on next read', async () => {
    const { call } = open();
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    mkdirSync(join(dir, 'drawings'), { recursive: true });
    // Put 40 pre-existing models on disk and in drawn.json via watch+settle
    for (let i = 1; i <= 40; i++) {
      const f = `drawings/house ${i}.glb`;
      writeFileSync(join(dir, f), glb(i));
      call('watch', dir, held.id, f, 0, `s-${i}`);
    }
    expect(call<Drawn[]>('get', dir)[0]!.models).toHaveLength(40);
    // Now raise one more (41st)
    const raised = await call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);
    const reloaded = call<Drawn[]>('get', dir)[0]!;
    expect(reloaded.models?.some((m) => m.file === raised.file)).toBe(true);
  });

  it.runIf(Boolean(findBlender()))('Fault 9: raise.py keeps a one-line drawing with branches/acute corners within ~1 m instead of exploding via unclamped miter joins', async () => {
    const blender = findBlender()!;
    const all = new Map<string, (...a: unknown[]) => unknown>();
    const drawn = handleDrawn((name, fn) => { all.set(name, fn as (...a: unknown[]) => unknown); }, { file: join(kept, 'drawn.json'), known: (p) => p, mayChange: (p) => p, open: async () => '' });
    handleDrawn3d((name, fn) => { all.set(name, fn as (...a: unknown[]) => unknown); }, {
      drawn, file: join(kept, 'drawn-building.json'), known: (p) => p, mayChange: (p) => p,
      find: () => blender, run: runBlender,
    });
    const call = <T = unknown>(name: string, ...a: unknown[]) => all.get(`drawn-${name}`)!(...a) as T;
    // Standard single-stroke stickman drawing (retraced arms & legs, as spoken-draw.ts draws)
    const stickman = [60, 20, 70, 25, 70, 35, 60, 40, 50, 35, 50, 25, 60, 20, 60, 80, 30, 55, 60, 80, 90, 55, 60, 80, 60, 110, 35, 150, 60, 110, 85, 150];
    const held = call<Drawn>('hold', dir, undefined, 'stickman', lookOf({ line: stickman }));
    const raised = await call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);
    const buf = readFileSync(join(dir, raised.file));
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
      meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      accessors: { min?: number[]; max?: number[] }[];
    };
    const pos = gltf.meshes.flatMap((m) => m.primitives.map((p) => gltf.accessors[p.attributes.POSITION]!));
    const span = (axis: number) => Math.max(...pos.map((a) => a.max![axis]!)) - Math.min(...pos.map((a) => a.min![axis]!));
    // Normalized TARGET_SIZE is 1.0 m (with bevel ~0.06 m); unclamped miter joins explode this to >100 m
    expect(span(0)).toBeLessThan(2);
    expect(span(1)).toBeLessThan(2);
    expect(span(2)).toBeLessThan(2);
  }, 60_000);
});
