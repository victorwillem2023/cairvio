import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { handleDrawn } from '../src/main/drawn';
import { findBlender, handleDrawn3d, isGlb, RAISE_SECONDS, type RunBlender } from '../src/main/drawn-3d';
import { buildDrawn, buildPrompt, modelNote, raiseDrawn, type Drawn3dDeps } from '../src/renderer/useDrawn3d';
import { Drawn3dRow } from '../src/renderer/Drawn3dRow';
import { lookOf, MOST_STEPS, stepped, type Drawn, type DrawnApi, type DrawnModel, type Look } from '../src/shared/drawn';
import type { MapMark } from '../src/shared/mapink';
import type { FreeTool, Plugin } from '../src/shared/types';

let dir = '', kept = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio 3d ')); kept = mkdtempSync(join(tmpdir(), 'cairvio 3d kept ')); });
afterEach(() => { for (const d of [dir, kept]) rmSync(d, { recursive: true, force: true }); });

const HOUSE = [100, 200, 200, 200, 200, 120, 150, 60, 100, 120, 100, 200];
const HOUSE_PARTS = [{ name: 'walls', from: 0, hue: '#5fae62' }, { name: 'roof', from: 2, hue: '#c0392b' }];
const look = (hue?: string, parts = HOUSE_PARTS): Look => lookOf({ line: HOUSE, hue, parts });
const mark = (more: Partial<MapMark> = {}): MapMark => ({ id: 'm1', name: 'house', on: [], layer: '', at: [0, 0], near: [], said: [], no: [], line: HOUSE, parts: HOUSE_PARTS, ...more });
/** Minimal valid binary glTF 2.0 header ("glTF" + version 2 + length) with a tag byte so tests can distinguish files. */
const glb = (tag: number) => Buffer.from([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 16, 0, 0, 0, tag, 0, 0, 0]);
const fakePng = () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])], { type: 'image/png' });

interface OpenOpts { blender?: string | null; run?: RunBlender }
function open({ blender = '/fake/blender', run }: OpenOpts = {}) {
  const all = new Map<string, (...a: unknown[]) => unknown>();
  const seenSvg: string[] = [];
  const defaultRun: RunBlender = async ({ svg, out }) => {
    seenSvg.push(readFileSync(svg, 'utf8'));
    writeFileSync(out, glb(seenSvg.length));
  };
  const drawn = handleDrawn((name, fn) => { all.set(name, fn as (...a: unknown[]) => unknown); }, { file: join(kept, 'drawn.json'), known: (p) => p, mayChange: (p) => p, open: async () => '' });
  const three = handleDrawn3d((name, fn) => { all.set(name, fn as (...a: unknown[]) => unknown); }, {
    drawn, file: join(kept, 'drawn-building.json'), known: (p) => p, mayChange: (p) => p,
    find: () => blender, run: run ?? defaultRun,
  });
  const call = <T = unknown>(name: string, ...a: unknown[]) => all.get(`drawn-${name}`)!(...a) as T;
  const drawnApi: DrawnApi = {
    get: async (p) => call<Drawn[]>('get', p),
    hold: async (p, id, name, l) => call<Drawn>('hold', p, id, name, l),
    save: async (p, id, png) => call<Drawn>('save', p, id, png),
    unsave: async (p, id) => { call('unsave', p, id); },
    page: async (p, id) => call<Drawn>('page', p, id),
    unpage: async (p, id) => { call('unpage', p, id); },
    show: async (p, id) => { await call('show', p, id); },
    blender: async () => call('blender'),
    raise: async (p, id) => call('raise', p, id),
    unraise: async (p, id) => call('unraise', p, id),
    plan: async (p, id) => call('plan', p, id),
    watch: async (p, id, file, step, session) => call('watch', p, id, file, step, session),
    unbuild: async (p, id, session) => call('unbuild', p, id, session),
  };
  return { drawn, three, call, drawnApi, seenSvg };
}

describe('Drawn models field and strict reading', () => {
  it('reads an old drawn.json without models and preserves valid models strictly', () => {
    const legacy = { [dir]: [{ id: 'old1', name: 'house', steps: [{ at: 1, look: look() }], now: 0 }] };
    writeFileSync(join(kept, 'drawn.json'), JSON.stringify(legacy));
    const list = open().call<Drawn[]>('get', dir);
    expect(list).toHaveLength(1);
    expect(list[0]!.models).toBeUndefined();

    const mixed = {
      [dir]: [{
        id: 'm1', name: 'house', steps: [{ at: 1, look: look() }, { at: 2, look: look('#5fae62') }], now: 1,
        models: [
          { file: 'drawings/house.glb', step: 0, how: 'raised' },
          { file: 'drawings/house 2.glb', step: 1, how: 'built' },
          { file: '../evil.glb', step: 0, how: 'raised' },
          { file: 'other/house.glb', step: 0, how: 'raised' },
          { file: 'drawings/house.obj', step: 0, how: 'raised' },
          { file: 'drawings/a..b.glb', step: 0, how: 'raised' },
          { file: 'drawings/bad-how.glb', step: 0, how: 'sculpted' },
          { file: 'drawings/bad-step.glb', step: 99, how: 'raised' },
          { file: 'drawings/float-step.glb', step: 0.5, how: 'raised' },
          { file: 'drawings/neg-step.glb', step: -2, how: 'raised' },
          { file: 'drawings/trimmed.glb', step: -1, how: 'raised' },
        ],
      }],
    };
    writeFileSync(join(kept, 'drawn.json'), JSON.stringify(mixed));
    const strict = open().call<Drawn[]>('get', dir);
    expect(strict[0]!.models).toEqual([
      { file: 'drawings/house.glb', step: 0, how: 'raised' },
      { file: 'drawings/house 2.glb', step: 1, how: 'built' },
      { file: 'drawings/trimmed.glb', step: -1, how: 'raised' },
    ]);
  });

  it('tracks which step a model came from across step trims and notes earlier versions', () => {
    let m: Drawn = {
      id: 'a', name: 'house', steps: [{ at: 1, look: look() }], now: 0,
      models: [{ file: 'drawings/house.glb', step: 0, how: 'raised' }],
    };
    for (let i = 0; i < MOST_STEPS + 5; i++) {
      m = stepped(m, look(`#0000${String(i + 10)}`), i);
      if (i === 20) m = { ...m, models: [...m.models!, { file: 'drawings/house 2.glb', step: m.now, how: 'built' }] };
      if (i === 2) m = { ...m, models: [...m.models!, { file: 'drawings/old.glb', step: m.now, how: 'raised' }] };
    }
    expect(m.steps).toHaveLength(MOST_STEPS);
    expect(m.models![0]!.step).toBe(0);
    expect(m.models![1]!.step).toBe(-1);
    expect(m.steps[m.models![2]!.step]!.look.hue).toBe('#000030');
    expect(modelNote(m, m.models![0]!)).toContain('made from an earlier version');
    expect(modelNote(m, m.models![1]!)).toContain('made from an earlier version');
    const latest: DrawnModel = { file: 'drawings/now.glb', step: m.now, how: 'raised' };
    expect(modelNote(m, latest)).not.toContain('earlier version');
  });
});

describe('raising a drawing into 3D (quick way, pretend Blender)', () => {
  it('writes SVG with part colours, raises into drawings/<name>.glb, keeps drawing intact, and undoes cleanly', async () => {
    const { call, seenSvg } = open();
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    const raised = await call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);

    expect(raised.file).toBe('drawings/house.glb');
    expect(existsSync(join(dir, 'drawings/house.glb'))).toBe(true);
    expect(isGlb(readFileSync(join(dir, 'drawings/house.glb')))).toBe(true);
    expect(seenSvg).toHaveLength(1);
    expect(seenSvg[0]).toContain('stroke="#5fae62"');
    expect(seenSvg[0]).toContain('stroke="#c0392b"');
    expect(raised.thing.steps).toHaveLength(1);
    expect(raised.thing.models).toEqual([{ file: 'drawings/house.glb', step: 0, how: 'raised' }]);

    // second step re-raises into the same file when nobody else changed it
    call<Drawn>('hold', dir, held.id, 'house', look('#5b9be8'));
    const again = await call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);
    expect(again.file).toBe('drawings/house.glb');
    expect(again.thing.models).toEqual([{ file: 'drawings/house.glb', step: 1, how: 'raised' }]);
    expect(readFileSync(join(dir, 'drawings/house.glb'))[12]).toBe(2);

    // undo restores the earlier glb and step
    await call('unraise', dir, held.id);
    expect(readFileSync(join(dir, 'drawings/house.glb'))[12]).toBe(1);
    expect(call<Drawn[]>('get', dir)[0]!.models).toEqual([{ file: 'drawings/house.glb', step: 0, how: 'raised' }]);

    // first raise undone removes the file completely
    const fresh = call<Drawn>('hold', dir, undefined, 'boat', look());
    await call('raise', dir, fresh.id);
    expect(existsSync(join(dir, 'drawings/boat.glb'))).toBe(true);
    await call('unraise', dir, fresh.id);
    expect(existsSync(join(dir, 'drawings/boat.glb'))).toBe(false);
    expect(call<Drawn[]>('get', dir).find((d) => d.id === fresh.id)!.models).toBeUndefined();
  });

  it('never writes over somebody else’s file or a file changed since', async () => {
    mkdirSync(join(dir, 'drawings'), { recursive: true });
    writeFileSync(join(dir, 'drawings/house.glb'), Buffer.from('handcrafted model'));
    const { call } = open();
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    const raised = await call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);
    expect(raised.file).toBe('drawings/house 2.glb');
    expect(readFileSync(join(dir, 'drawings/house.glb'), 'utf8')).toBe('handcrafted model');

    // user edits the file Cairvio wrote -> undo refuses, next raise chooses a new name
    writeFileSync(join(dir, 'drawings/house 2.glb'), Buffer.from('edited in blender'));
    expect(() => call('unraise', dir, held.id)).toThrow(/changed since/);
    const third = await call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);
    expect(third.file).toBe('drawings/house 3.glb');
    expect(readFileSync(join(dir, 'drawings/house 2.glb'), 'utf8')).toBe('edited in blender');
  });

  it('fails cleanly when Blender is missing and reports measured seconds', async () => {
    const { call } = open({ blender: null });
    expect(RAISE_SECONDS).toBeGreaterThan(0);
    expect(call('blender')).toEqual({ here: false, seconds: RAISE_SECONDS });
    expect(findBlender({ PATH: '' })).toBeNull();
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    await expect(call<Promise<unknown>>('raise', dir, held.id)).rejects.toThrow(/Blender/i);
    expect(existsSync(join(dir, 'drawings'))).toBe(false);
    expect(call<Drawn[]>('get', dir)[0]!.models).toBeUndefined();
  });

  it('fails cleanly when Blender errors or writes invalid output, leaving project files untouched', async () => {
    const failing = open({ run: async () => { throw Error('Blender exited with code 1'); } });
    const h1 = failing.call<Drawn>('hold', dir, undefined, 'house', look());
    await expect(failing.call<Promise<unknown>>('raise', dir, h1.id)).rejects.toThrow(/Blender/);
    expect(existsSync(join(dir, 'drawings'))).toBe(false);

    const corrupt = open({ run: async ({ out }) => { writeFileSync(out, 'not a glb'); } });
    const h2 = corrupt.call<Drawn>('hold', dir, undefined, 'boat', look());
    await expect(corrupt.call<Promise<unknown>>('raise', dir, h2.id)).rejects.toThrow(/3D model/);
    expect(existsSync(join(dir, 'drawings'))).toBe(false);
  });
});

describe('voice functions and background agent build (pretend agent, no Claude calls)', () => {
  function pretendEnv(opts: { blender?: string | null; pluginState?: 'off' | 'on'; freeAdded?: FreeTool['added'] } = {}) {
    const { drawnApi } = open({ blender: opts.blender === undefined ? '/fake/blender' : opts.blender });
    let scanSeq = 0;
    const scans: { id: string; label: string; name: string }[] = [];
    const addedFree: string[] = [];
    const switchedOn: { name: string; print: string; where: string }[] = [];
    const begun: { what: { project: string; text: string; title?: string }; scans: string[]; session: string }[] = [];
    const shutSessions: string[] = [];
    let pluginState = opts.pluginState ?? 'off';
    const freeAdded = opts.freeAdded ?? 'no';
    const PRINT = 'a'.repeat(64);
    const api: Drawn3dDeps['api'] = {
      drawn: drawnApi,
      plugins: {
        free: async () => ({
          game: true,
          tools: [{ name: 'blender', title: 'Blender', use: '3D', does: '3D', by: 'free', needs: [], added: freeAdded, print: PRINT }],
        }),
        list: async () => (pluginState === 'on'
          ? [{ name: 'blender', version: '1', description: '', state: 'on', everywhere: false, print: PRINT, here: true, elsewhere: 0, project: true, skills: [], tools: [], parts: [], reach: [], unused: [], problems: [] } as Plugin]
          : []),
        addFree: async (_p, name) => { addedFree.push(name); return []; },
        on: async (_p, name, print, where) => { switchedOn.push({ name, print, where }); pluginState = 'on'; return []; },
      },
      scan: {
        list: async () => scans.map((s) => ({ id: s.id, label: s.label })),
        add: async (_into, file) => { scans.push({ id: `scan-${++scanSeq}`, label: file.name, name: file.name }); },
        drop: async (id) => { const i = scans.findIndex((s) => s.id === id); if (i >= 0) scans.splice(i, 1); },
      },
      begin: async (what, attached = []) => {
        const session = `pretend-session-${begun.length + 1}`;
        begun.push({ what: what as { project: string; text: string; title?: string }, scans: attached, session });
        return session;
      },
      shut: async (id) => { shutSessions.push(id); return true; },
    };
    const laid: MapMark[] = [];
    const change = vi.fn(async (c: { lay?: MapMark }) => { if (c.lay) laid.push(c.lay); return 'm1'; });
    return { api, drawnApi, change, laid, addedFree, switchedOn, begun, shutSessions, scans, PRINT };
  }

  it('raiseDrawn holds the drawing, returns Done with file path, and undo takes it back', async () => {
    const { api, drawnApi, change, laid } = pretendEnv();
    const done = await raiseDrawn(dir, mark(), change as never, { api, toPng: async () => fakePng() });
    expect(done.say).toContain('drawings/house.glb');
    expect(done.made).toBe('mark m1');
    expect(laid[0]?.of).toBeTruthy();
    expect(existsSync(join(dir, 'drawings/house.glb'))).toBe(true);
    await done.undo?.();
    expect(existsSync(join(dir, 'drawings/house.glb'))).toBe(false);
    expect((await drawnApi.get(dir))[0]!.models).toBeUndefined();
  });

  it('buildDrawn turns on Blender plugin, attaches png, starts pretend maker, and adds model ONLY when glb appears', async () => {
    mkdirSync(join(dir, 'drawings'), { recursive: true });
    writeFileSync(join(dir, 'drawings/house.glb'), Buffer.from('existing file'));
    const env = pretendEnv();
    const done = await buildDrawn(dir, mark(), env.change as never, { api: env.api, toPng: async () => fakePng() });

    expect(env.addedFree).toEqual(['blender']);
    expect(env.switchedOn).toEqual([{ name: 'blender', print: env.PRINT, where: 'here' }]);
    expect(env.begun).toHaveLength(1);
    expect(env.begun[0]!.scans).toEqual(['scan-1']);
    expect(env.begun[0]!.what.text).toContain('drawings/house 2.glb');
    expect(buildPrompt('house', 'drawings/house 2.glb')).toContain('simple 3D model');
    expect(done.say).toMatch(/maker/i);
    expect(done.made).toBe('mark m1');

    // Before the pretend maker writes the file, Drawn.models MUST NOT list it
    expect((await env.drawnApi.get(dir))[0]!.models).toBeUndefined();

    // Even if a non-GLB file is written, it must not be added
    writeFileSync(join(dir, 'drawings/house 2.glb'), Buffer.from('half written'));
    expect((await env.drawnApi.get(dir))[0]!.models).toBeUndefined();

    // User edits the drawing to a newer step while the maker works
    const id = env.laid[0]!.of!;
    await env.drawnApi.hold(dir, id, 'house', look('#5b9be8'));

    // Once the pretend maker writes a real GLB, Cairvio adds it on the step it started from
    writeFileSync(join(dir, 'drawings/house 2.glb'), glb(7));
    const after = (await env.drawnApi.get(dir))[0]!;
    expect(after.models).toEqual([{ file: 'drawings/house 2.glb', step: 0, how: 'built' }]);
    expect(modelNote(after, after.models![0]!)).toContain('made from an earlier version');
  });

  it('buildDrawn undo shuts the background talk and stops watching for the file', async () => {
    const env = pretendEnv({ pluginState: 'on', freeAdded: 'yes' });
    const done = await buildDrawn(dir, mark(), env.change as never, { api: env.api, toPng: async () => fakePng() });
    expect(env.addedFree).toEqual([]);
    expect(env.switchedOn).toEqual([]);
    await done.undo?.();
    expect(env.shutSessions).toEqual(['pretend-session-1']);
    mkdirSync(join(dir, 'drawings'), { recursive: true });
    writeFileSync(join(dir, 'drawings/house.glb'), glb(9));
    expect((await env.drawnApi.get(dir))[0]!.models).toBeUndefined();
  });

  it('buildDrawn refuses when Blender is missing or the user has their own conflicting blender plugin', async () => {
    const missing = pretendEnv({ blender: null });
    await expect(buildDrawn(dir, mark(), missing.change as never, { api: missing.api, toPng: async () => fakePng() })).rejects.toThrow(/Blender/i);
    expect(missing.begun).toHaveLength(0);

    const other = pretendEnv({ freeAdded: 'other' });
    await expect(buildDrawn(dir, mark(), other.change as never, { api: other.api, toPng: async () => fakePng() })).rejects.toThrow(/Blender plugin/i);
    expect(other.begun).toHaveLength(0);
  });

  it('gives two concurrent builds distinct free file names, rejects bad watch paths, and detects Blender from env', async () => {
    const env = pretendEnv({ pluginState: 'on', freeAdded: 'yes' });
    await buildDrawn(dir, mark(), env.change as never, { api: env.api, toPng: async () => fakePng() });
    const id = env.laid[0]!.of!;
    await buildDrawn(dir, mark({ of: id }), env.change as never, { api: env.api, toPng: async () => fakePng() });
    expect(env.begun[0]!.what.text).toContain('drawings/house.glb');
    expect(env.begun[1]!.what.text).toContain('drawings/house 2.glb');
    await expect(env.drawnApi.watch(dir, id, '../escape.glb', 0, 's9')).rejects.toThrow(/tracked/);

    const fakeBin = join(kept, 'blender.exe');
    writeFileSync(fakeBin, 'bin');
    expect(findBlender({ BLENDER: fakeBin }, 'win32')).toBe(fakeBin);
    expect(findBlender({ BLENDER: `"${fakeBin}"` }, 'win32')).toBe(fakeBin);

    // Cross-platform PATH delimiter: ':' on linux/darwin even when tested on Windows
    const nixBinDir = join(kept, 'nix-bin');
    mkdirSync(nixBinDir, { recursive: true });
    writeFileSync(join(nixBinDir, 'blender'), 'bin');
    const prevCwd = process.cwd();
    process.chdir(nixBinDir);
    try {
      expect(findBlender({ PATH: '/nonexistent:.' }, 'linux')).toBe('blender');
    } finally { process.chdir(prevCwd); }

    // WindowsApps store install under LOCALAPPDATA
    const storeDir = join(kept, 'local', 'Microsoft', 'WindowsApps');
    mkdirSync(storeDir, { recursive: true });
    const storeExe = join(storeDir, 'blender.exe');
    writeFileSync(storeExe, 'alias');
    expect(findBlender({ PATH: '', LOCALAPPDATA: join(kept, 'local') }, 'win32')).toBe(storeExe);
  });

  it('never overwrites an edited own file during an async re-raise, and shifts step on trim while raising or before undo', async () => {
    let finish!: () => void;
    let gate = new Promise<void>((r) => { finish = r; });
    const { call } = open({
      run: async ({ out }) => { await gate; writeFileSync(out, glb(4)); },
    });
    const held = call<Drawn>('hold', dir, undefined, 'house', look());
    call<Drawn>('hold', dir, held.id, 'house', look('#111111')); // step 1

    // First raise finishes cleanly at drawings/house.glb (step 1)
    finish();
    const first = await call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);
    expect(first.file).toBe('drawings/house.glb');

    // Second raise starts while user edits drawings/house.glb and trims steps past MOST_STEPS
    gate = new Promise<void>((r) => { finish = r; });
    const second = call<Promise<{ thing: Drawn; file: string }>>('raise', dir, held.id);
    writeFileSync(join(dir, 'drawings/house.glb'), Buffer.from('edited while re-raising'));
    for (let i = 0; i < MOST_STEPS + 2; i++) call<Drawn>('hold', dir, held.id, 'house', look(`#3000${String(i + 10)}`));
    finish();
    const res = await second;

    expect(readFileSync(join(dir, 'drawings/house.glb'), 'utf8')).toBe('edited while re-raising');
    expect(res.file).toBe('drawings/house 2.glb');
    expect(res.thing.models?.find((m) => m.file === 'drawings/house 2.glb')?.step).toBe(-1);
  });
});

describe('3D buttons and status in DrawnRow', () => {
  it('shows the two 3D buttons with seconds and plan notice only when Blender is found, and notes earlier versions', () => {
    const thing: Drawn = {
      id: 'd1', name: 'house', steps: [{ at: 1, look: look() }, { at: 2, look: look('#5b9be8') }], now: 1,
      models: [{ file: 'drawings/house.glb', step: 0, how: 'raised' }],
    };
    const withBlender = renderToStaticMarkup(createElement(Drawn3dRow, { blender: { here: true, seconds: RAISE_SECONDS }, busy: false, thing, onRaise: () => {}, onBuild: () => {} }));
    expect(withBlender).toContain('Raise it into 3D (a flat shape with depth)');
    expect(withBlender).toContain('Build a 3D model');
    expect(withBlender).toContain(`${RAISE_SECONDS} seconds`);
    expect(withBlender).toContain('uses your plan');
    expect(withBlender).toContain('drawings/house.glb');
    expect(withBlender).toContain('made from an earlier version');

    const withoutBlender = renderToStaticMarkup(createElement(Drawn3dRow, { blender: { here: false, seconds: RAISE_SECONDS }, busy: false, thing: null, onRaise: () => {}, onBuild: () => {} }));
    expect(withoutBlender).not.toContain('Raise it into 3D');
    expect(withoutBlender).not.toContain('Build a 3D model');
    expect(withoutBlender).toContain('Blender is needed');
  });
});
