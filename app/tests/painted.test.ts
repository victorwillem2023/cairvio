import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findBlender, onCleanPath, runBlenderUnwrap } from '../src/engine/blender';
import { handlePaintOut, type PaintOutNeeds } from '../src/main/paint-out';
import { barycentric, checkUvArrays, dilateRgba, modelPathOf, NO_UV, packBakeGroups, paintedName, rasterizeUvTriangles, tangentOf, unwrappedName, uvBounds, uvRectOf, uvRectsOverlap, uvTriangles, type PaintSaved } from '../src/shared/painted';

/** Minimal valid glTF 2.0 binary `.glb` carrying JSON metadata (for testing headers, textures and file safety). */
function makeGlb(json: Record<string, unknown>, bin = Buffer.alloc(0)): Uint8Array {
  let j = Buffer.from(JSON.stringify(json), 'utf8');
  while (j.length % 4) j = Buffer.concat([j, Buffer.from(' ')]);
  let b = bin;
  while (b.length % 4) b = Buffer.concat([b, Buffer.from([0])]);
  const total = 12 + 8 + j.length + (b.length ? 8 + b.length : 0);
  const out = Buffer.alloc(total);
  out.write('glTF', 0, 'latin1'); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(j.length, 12); out.writeUInt32LE(0x4e4f534a, 16); j.copy(out, 20);
  if (b.length) {
    const off = 20 + j.length;
    out.writeUInt32LE(b.length, off); out.writeUInt32LE(0x004e4942, off + 4); b.copy(out, off + 8);
  }
  return new Uint8Array(out);
}

const PNG_1X1 = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c63606060f80f00010401001c79c59d0000000049454e44ae426082', 'hex');

let dir = '', kept = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cairvio-paint-out-'));
  kept = mkdtempSync(join(tmpdir(), 'cairvio-paint-kept-'));
});
afterEach(() => {
  for (const d of [dir, kept]) rmSync(d, { recursive: true, force: true });
});

function open(overrides: Partial<PaintOutNeeds> = {}) {
  const all = new Map<string, (...a: unknown[]) => unknown>();
  const script = join(kept, 'unwrap.py');
  writeFileSync(script, '# test stub\n');
  const back = handlePaintOut((name, run) => { all.set(name, run as (...a: unknown[]) => unknown); }, {
    file: join(kept, 'paint-out.json'), known: (p) => p, mayChange: (p) => p, script,
    find: () => '/fake/blender',
    unwrap: async (_b, _s, _in, out) => { writeFileSync(out, makeGlb({ asset: { version: '2.0' }, extras: { uv: true } })); },
    ...overrides,
  });
  return {
    ...back,
    call: <T = unknown>(name: string, ...a: unknown[]) => all.get(`paint-${name}`)!(...a) as T,
  };
}

describe('naming painted and unwrapped models', () => {
  it('places `<model name> painted.glb` and `<model name> uv.glb` beside the model', () => {
    expect(paintedName('car.glb')).toBe('car painted.glb');
    expect(paintedName('models/car.glb')).toBe('models/car painted.glb');
    expect(paintedName('models\\Truck.GLB')).toBe('models/Truck painted.glb');
    expect(unwrappedName('models/car.glb')).toBe('models/car uv.glb');
  });

  it('skips taken names case-insensitively so nothing is ever overwritten', () => {
    const taken = new Set(['models/Car Painted.glb', 'models/car painted 2.glb']);
    expect(paintedName('models/car.glb', taken)).toBe('models/car painted 3.glb');
    expect(unwrappedName('models/car.glb', new Set(['models/car uv.glb']))).toBe('models/car uv 2.glb');
  });

  it('refuses paths outside the project, dot segments, double slashes, or non-glb names', () => {
    for (const bad of ['../car.glb', './car.glb', 'models/./car.glb', 'models//car.glb', '/etc/car.glb', 'C:/car.glb', 'models/car.obj', '']) {
      expect(() => modelPathOf(bad)).toThrow(/isn’t in this project/);
    }
  });
});

describe('UV layout inspection and UV-space rasterization', () => {
  it('detects missing, short, non-finite, or collapsed UV layouts with the plain-English prompt', () => {
    const goodUv = new Float32Array([0, 0, 1, 0, 0, 1]);
    expect(checkUvArrays([{ positions: 3, uv: goodUv }])).toEqual({ hasUv: true, meshes: 1, missing: 0 });
    expect(checkUvArrays([{ positions: 3, uv: null }])).toEqual({ hasUv: false, meshes: 1, missing: 1, message: NO_UV });
    expect(checkUvArrays([{ positions: 3, uv: new Float32Array([0, 0, 0, 0, 0, 0]) }])).toEqual({ hasUv: false, meshes: 1, missing: 1, message: NO_UV });
    expect(checkUvArrays([{ positions: 3, uv: new Float32Array([0, 0, NaN, 1, 1, 0]) }])).toEqual({ hasUv: false, meshes: 1, missing: 1, message: NO_UV });
    expect(checkUvArrays([{ positions: 3, uv: goodUv }, { positions: 3, uv: null }])).toMatchObject({ hasUv: false, meshes: 2, missing: 1, message: NO_UV });
  });

  it('extracts UV triangles, bounds, barycentrics, and rasterizes a full quad accurately', () => {
    const uv = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
    const idx = new Uint16Array([0, 1, 2, 0, 2, 3, 0, 0, 1]); // last triangle is degenerate
    const tris = uvTriangles(idx, uv, 4);
    expect(tris).toHaveLength(2);
    expect(uvBounds(tris[0]!, 16)).toEqual([0, 15, 0, 15]);
    const inside = barycentric(.75, .25, tris[0]!);
    expect(inside).not.toBeNull();
    expect(inside![0] + inside![1] + inside![2]).toBeCloseTo(1, 5);
    expect(barycentric(.1, .9, tris[0]!)).toBeNull();

    const hit = new Uint8Array(16 * 16);
    const total = rasterizeUvTriangles(tris, 16, (x, y) => { hit[y * 16 + x] = 1; });
    expect(total).toBeGreaterThanOrEqual(256);
    expect(hit.every((v) => v === 1)).toBe(true);
  });

  it('dilates seam pixels into empty background without changing painted pixels', () => {
    const size = 4, pixels = new Uint8Array(size * size * 4), mask = new Uint8Array(size * size);
    const center = 1 * size + 1;
    mask[center] = 1;
    pixels[center * 4] = 200; pixels[center * 4 + 1] = 100; pixels[center * 4 + 2] = 50; pixels[center * 4 + 3] = 255;
    dilateRgba(pixels, mask, size, 1);
    const right = 1 * size + 2;
    expect([pixels[right * 4], pixels[right * 4 + 1], pixels[right * 4 + 2], pixels[right * 4 + 3]]).toEqual([200, 100, 50, 255]);
    expect([pixels[center * 4], pixels[center * 4 + 1], pixels[center * 4 + 2]]).toEqual([200, 100, 50]);
  });

  it('computes an orthonormal glTF 2.0 / OpenGL tangent frame (+Y up = -dV)', () => {
    // glTF UV quad facing +Z: (0,0) top-left -> (0,1,0), (1,0) top-right -> (1,1,0), (0,1) bottom-left -> (0,0,0)
    const t = tangentOf([0, 1, 0], [1, 1, 0], [0, 0, 0], [0, 0], [1, 0], [0, 1], [0, 0, 1]);
    expect(t[0]).toBeCloseTo(1, 5);
    expect(t[1]).toBeCloseTo(0, 5);
    expect(t[2]).toBeCloseTo(0, 5);
    expect(t[3]).toBe(1);
    // Mirrored UV flips handedness to -1
    const mirrored = tangentOf([0, 1, 0], [1, 1, 0], [0, 0, 0], [1, 0], [0, 0], [1, 1], [0, 0, 1]);
    expect(mirrored[0]).toBeCloseTo(-1, 5);
    expect(mirrored[3]).toBe(-1);
  });

  it('splits overlapping multi-mesh UVs into separate bake groups while keeping disjoint atlases together', () => {
    const left = uvRectOf(new Float32Array([0, 0, .45, 0, .45, 1, 0, 1]));
    const right = uvRectOf(new Float32Array([.55, 0, 1, 0, 1, 1, .55, 1]));
    const full = uvRectOf(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]));
    expect(uvRectsOverlap(left, right)).toBe(false);
    expect(uvRectsOverlap(left, full)).toBe(true);
    expect(packBakeGroups([{ rect: left, item: 'A' }, { rect: right, item: 'B' }])).toEqual([['A', 'B']]);
    expect(packBakeGroups([{ rect: full, item: 'A' }, { rect: full, item: 'B' }])).toEqual([['A'], ['B']]);
  });
});

describe('finding Blender cleanly', () => {
  it('handles quoted PATH folders and unset env vars safely', () => {
    const binDir = join(kept, 'blender bin');
    mkdirSync(binDir, { recursive: true });
    const exe = join(binDir, 'blender.exe');
    writeFileSync(exe, 'stub');
    const env = { PATH: `"${binDir}"${delimiter}""` };
    expect(onCleanPath('blender', env, 'win32')).toBe(exe);
    expect(findBlender({ PATH: '' }, 'win32')).toBeNull();
  });

  it('picks the newest versioned Blender folder under ProgramFiles', () => {
    const pf = join(kept, 'Program Files');
    mkdirSync(join(pf, 'Blender Foundation', 'Blender 4.2'), { recursive: true });
    mkdirSync(join(pf, 'Blender Foundation', 'Blender 5.3'), { recursive: true });
    writeFileSync(join(pf, 'Blender Foundation', 'Blender 4.2', 'blender.exe'), 'old');
    const newer = join(pf, 'Blender Foundation', 'Blender 5.3', 'blender.exe');
    writeFileSync(newer, 'new');
    expect(findBlender({ PATH: '', ProgramFiles: pf }, 'win32')).toBe(newer);
  });

  it('invokes Blender headless with --factory-startup and checks the output GLB', async () => {
    const script = join(kept, 'unwrap.py'), src = join(dir, 'car.glb'), dst = join(dir, 'car uv.glb');
    writeFileSync(script, '# stub'); writeFileSync(src, makeGlb({ asset: { version: '2.0' } }));
    let seenArgs: string[] = [];
    await runBlenderUnwrap('/fake/blender', script, src, dst, async (_f, args) => {
      seenArgs = args;
      writeFileSync(dst, makeGlb({ asset: { version: '2.0' } }));
      return { out: '', err: '' };
    });
    expect(seenArgs).toEqual(['-b', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', src, dst]);
    await expect(runBlenderUnwrap('/fake/blender', join(kept, 'nope.py'), src, dst)).rejects.toThrow(/helper script is missing/);
    await expect(runBlenderUnwrap('/fake/blender', script, src, join(dir, 'bad.glb'), async () => ({ out: '', err: '' }))).rejects.toThrow(/no unwrapped model/);
  });
});

describe('saving baked GLB and unwrapping beside the model', () => {
  const srcBytes = () => makeGlb({ asset: { version: '2.0' }, extras: { original: true } });
  const bakedWithTextures = (tag: string) => makeGlb({
    asset: { version: '2.0' },
    extras: { tag },
    buffers: [{ byteLength: PNG_1X1.length * 3 }],
    bufferViews: [0, 1, 2].map((i) => ({ buffer: 0, byteOffset: i * PNG_1X1.length, byteLength: PNG_1X1.length })),
    images: [0, 1, 2].map((i) => ({ bufferView: i, mimeType: 'image/png' })),
    textures: [0, 1, 2].map((i) => ({ source: i })),
    materials: [{
      name: 'Painted',
      pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 }, roughnessFactor: 1, metallicFactor: 1 },
      normalTexture: { index: 2 },
    }],
  }, Buffer.concat([PNG_1X1, PNG_1X1, PNG_1X1]));

  it('writes `<model name> painted.glb` with all PBR textures, updates its own file, and undoes step by step', () => {
    mkdirSync(join(dir, 'models'), { recursive: true });
    writeFileSync(join(dir, 'models/car.glb'), srcBytes());
    const { call } = open();

    const first = call<PaintSaved>('save', dir, 'models/car.glb', bakedWithTextures('v1'));
    expect(first).toEqual({ file: 'models/car painted.glb' });
    const raw = readFileSync(join(dir, 'models/car painted.glb'));
    const json = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString('utf8'));
    expect(json.materials[0].pbrMetallicRoughness.baseColorTexture).toEqual({ index: 0 });
    expect(json.materials[0].pbrMetallicRoughness.metallicRoughnessTexture).toEqual({ index: 1 });
    expect(json.materials[0].normalTexture).toEqual({ index: 2 });

    // Saving again reuses Cairvio's own file
    const second = call<PaintSaved>('save', dir, 'models/car.glb', bakedWithTextures('v2'));
    expect(second).toEqual({ file: 'models/car painted.glb' });
    expect(readFileSync(join(dir, 'models/car painted.glb')).toString('utf8')).toContain('"v2"');

    // Undo restores v1
    call('unsave', dir, 'models/car.glb');
    expect(readFileSync(join(dir, 'models/car painted.glb')).toString('utf8')).toContain('"v1"');
    // Original model never changed
    expect(readFileSync(join(dir, 'models/car.glb')).toString('utf8')).toContain('"original":true');
  });

  it('removes a newly created painted file on first undo, and never overwrites someone else’s file', () => {
    writeFileSync(join(dir, 'car.glb'), srcBytes());
    const { call } = open();
    call('save', dir, 'car.glb', bakedWithTextures('v1'));
    call('unsave', dir, 'car.glb');
    expect(existsSync(join(dir, 'car painted.glb'))).toBe(false);

    // Someone else already made `car painted.glb`
    writeFileSync(join(dir, 'car painted.glb'), 'hand-made by artist');
    const saved = call<PaintSaved>('save', dir, 'car.glb', bakedWithTextures('v2'));
    expect(saved).toEqual({ file: 'car painted 2.glb' });
    expect(readFileSync(join(dir, 'car painted.glb'), 'utf8')).toBe('hand-made by artist');

    // If someone edits Cairvio's output since, undo refuses and leaves it untouched
    writeFileSync(join(dir, 'car painted 2.glb'), 'edited by user');
    expect(() => call('unsave', dir, 'car.glb')).toThrow(/changed since/);
    expect(call<PaintSaved>('save', dir, 'car.glb', bakedWithTextures('v3'))).toEqual({ file: 'car painted 3.glb' });
    expect(readFileSync(join(dir, 'car painted 2.glb'), 'utf8')).toBe('edited by user');
  });

  it('refuses invalid GLB bytes and survives a corrupted paint-out.json', () => {
    writeFileSync(join(dir, 'car.glb'), srcBytes());
    writeFileSync(join(kept, 'paint-out.json'), '{broken');
    const { call, forget } = open();
    expect(() => call('save', dir, 'car.glb', new Uint8Array([1, 2, 3, 4]))).toThrow(/\.glb/);
    expect(call<PaintSaved>('save', dir, 'car.glb', bakedWithTextures('ok'))).toEqual({ file: 'car painted.glb' });
    expect(existsSync(join(kept, 'paint-out.json.broken'))).toBe(true);
    forget(dir);
  });

  it('unwraps beside the model without touching the original, handles missing Blender, and supports undo', async () => {
    writeFileSync(join(dir, 'car.glb'), srcBytes());
    const missing = open({ find: () => null });
    expect(missing.call<boolean>('blender')).toBe(false);
    await expect(missing.call<Promise<PaintSaved>>('unwrap', dir, 'car.glb')).rejects.toThrow(/Blender isn’t on this computer/);

    const { call } = open();
    expect(call<boolean>('blender')).toBe(true);
    const out1 = await call<Promise<PaintSaved>>('unwrap', dir, 'car.glb');
    expect(out1).toEqual({ file: 'car uv.glb' });
    expect(readFileSync(join(dir, 'car.glb')).toString('utf8')).toContain('"original":true');

    // Second unwrap picks a free name rather than overwriting
    const out2 = await call<Promise<PaintSaved>>('unwrap', dir, 'car.glb');
    expect(out2).toEqual({ file: 'car uv 2.glb' });

    call('ununwrap', dir, 'car uv 2.glb');
    expect(existsSync(join(dir, 'car uv 2.glb'))).toBe(false);
    expect(existsSync(join(dir, 'car uv.glb'))).toBe(true);
  });

  it('never overwrites a user file via ./ prefix and re-checks mayChange after Blender finishes', async () => {
    writeFileSync(join(dir, 'car.glb'), srcBytes());
    writeFileSync(join(dir, 'car painted.glb'), 'user painted');
    const { call } = open();
    expect(() => call('save', dir, './car.glb', bakedWithTextures('bad'))).toThrow(/isn’t in this project/);
    expect(readFileSync(join(dir, 'car painted.glb'), 'utf8')).toBe('user painted');

    let allowed = true;
    const guarded = open({
      mayChange: (p) => { if (!allowed) throw Error('Project became read-only.'); return p; },
      unwrap: async (_b, _s, _in, out) => {
        writeFileSync(out, makeGlb({ asset: { version: '2.0' } }));
        allowed = false;
      },
    });
    await expect(guarded.call<Promise<PaintSaved>>('unwrap', dir, 'car.glb')).rejects.toThrow(/read-only/);
    expect(existsSync(join(dir, 'car uv.glb'))).toBe(false);
  });
});
