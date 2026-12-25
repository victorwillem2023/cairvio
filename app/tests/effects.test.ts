import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { keepPart, shelfOf } from '../../src/parts.mjs';
import { Clips } from '../src/engine/clips';
import { clipOf, methodOf, type Filmer } from '../src/engine/effects';
import { partsHint, takenBy } from '../src/engine/parts';
import { layPracticeEffect, practiceEffects } from '../src/engine/practice-effects';
import { handleParts } from '../src/main/parts';
import type { ClipNow } from '../src/shared/clip';
import type { PartsNow } from '../src/shared/types';

const root = mkdtempSync(join(tmpdir(), 'cairvio effects '));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const fresh = () => mkdtempSync(join(root, 'x '));
const lay = (dir: string, files: Record<string, string>) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); } return dir; };
const soon = async (look: () => Promise<ClipNow>) => { let now = await look(); for (let i = 0; i < 100 && now.state === 'making'; i++) { await new Promise((r) => setTimeout(r, 5)); now = await look(); } return now; };
const FACTS = { width: 480, height: 300, frames: 36, columns: 6, fps: 12 };

/** Stands in for Godot. */
function studio(godot: string | null = '4.8') {
  const shot: string[] = [], s = { godot, wrong: '', shot, version: async () => s.godot, film: (async (_f, part, method, into) => {
    if (s.wrong) throw Error(s.wrong);
    shot.push(`${part.main} ${method}`);
    for (const how of ['dark', 'day']) writeFileSync(join(into, `${how}.webp`), `${how} ${shot.length}`);
    return FACTS;
  }) as Filmer['film'] };
  return s;
}
const seen = (n: ClipNow) => Buffer.from(n.src?.split(',')[1] ?? '', 'base64').toString();

function page(films = studio()) {
  const home = fresh(), notes = fresh(), game = lay(fresh(), { 'game/project.godot': '[rendering]\nrenderer/rendering_method="gl_compatibility"\n' }), app = fresh(), calls = new Map<string, (...x: never[]) => unknown>();
  const started: { words: string; sent: string }[] = [];
  handleParts((name, run) => { calls.set(name, run as never); }, {
    home, notes, demo: false, mayChange: (p) => p, known: (p) => p, projects: () => [{ path: game, name: 'Boat' }] as never,
    sessions: () => [{ id: 'mine', project: game, title: '', state: 'quiet', stages: [], updated: 0 }], start: (_p, words, _t, send) => { started.push({ words, sent: send('new') }); return 'new'; },
    films: { ...films, version: () => films.version(), clips: new Clips(fresh()), script: '/kit/film.mjs' },
  });
  const ask = async <T,>(name: string, ...x: unknown[]) => (await (calls.get(name) as (...y: unknown[]) => unknown)(...x)) as T;
  return { home, notes, game, app, ask, started, films };
}

describe('the film of an effect', () => {
  it('still comes when the files moved to the shelf while it waited its turn', async () => {
    const clips = new Clips(fresh());
    let go!: () => void;
    const busy = new Promise<void>((r) => { go = r; });
    clips.keep('other', 1, () => busy);
    const gone = async () => { throw Error('ENOENT'); }, there = async () => 'filmed';
    expect(clips.keep('laid', 2, gone).state).toBe('making');
    expect(clips.keep('shelf', 2, there).state).toBe('making');
    go();
    await expect.poll(() => clips.keep('shelf', 2, there)).toMatchObject({ state: 'ready', kept: { what: 'filmed' } });
  });
  it('is tried again some time after it failed', async () => {
    const clips = new Clips(fresh()), now = vi.spyOn(Date, 'now');
    try {
      now.mockReturnValue(1000);
      clips.keep('a', 1, async () => { throw Error('no engine'); });
      const good = async () => 'filmed';
      await expect.poll(() => clips.last('a') ?? clips.keep('a', 1, good)).toMatchObject({ state: 'none', why: 'no engine' });
      now.mockReturnValue(62_000);
      expect(clips.keep('a', 1, good).state).toBe('making');
      await expect.poll(() => clips.keep('a', 1, good)).toMatchObject({ state: 'ready' });
    } finally { now.mockRestore(); }
  });
  it('comes from the engine, once, and is made again when the effect, the engine or the way it draws changes', async () => {
    const s = studio(), clips = new Clips(fresh()), folder = lay(fresh(), { 'a.tscn': 'one' }), part = { kind: 'effect', main: 'a.tscn', files: ['a.tscn'] } as never;
    const look = (method = 'gl_compatibility', how: 'dark' | 'day' = 'dark') => () => clipOf(clips, s, 'shelf a', folder, part, method, how);
    expect((await look()()).state).toBe('making');
    const now = await soon(look());
    expect(now).toMatchObject({ state: 'ready', facts: FACTS, by: 'Godot 4.8', web: true });
    expect([seen(now), seen(await soon(look(undefined, 'day'))), s.shot.length]).toEqual(['dark 1', 'day 1', 1]);
    writeFileSync(join(folder, 'a.tscn'), 'two');
    const old = await look()();
    expect([old.state, old.old, seen(old)]).toEqual(['making', true, 'dark 1']);
    expect(seen(await soon(look()))).toBe('dark 2');
    s.godot = '4.9';
    expect((await look()()).old).toBe(true);
    expect((await soon(look())).by).toBe('Godot 4.9');
    expect((await soon(look('forward_plus'))).web).toBe(false);
    expect(s.shot.at(-1)).toBe('a.tscn forward_plus');
  });
  it('isn’t replaced by anything else when there is no engine, or when it fails', async () => {
    const s = studio(null), clips = new Clips(fresh()), folder = lay(fresh(), { 'a.tscn': 'one' }), part = { kind: 'effect', main: 'a.tscn', files: ['a.tscn'] } as never;
    const look = () => clipOf(clips, s, 'a', folder, part, 'mobile', 'dark');
    expect(await look()).toEqual({ state: 'none', why: expect.stringContaining('Godot isn’t on this computer') });
    s.godot = '4.8'; await soon(look); s.godot = null;
    expect(await look()).toMatchObject({ state: 'ready', by: 'Godot 4.8' });
    writeFileSync(join(folder, 'a.tscn'), 'two');
    expect(await look()).toMatchObject({ state: 'none', old: true, by: 'Godot 4.8' });
    s.godot = '4.8'; s.wrong = 'Nothing of this effect can be seen.';
    expect(await soon(look)).toMatchObject({ state: 'none', old: true, why: s.wrong });
  });
  it('keeps no films nobody can ask for', async () => {
    const at = fresh(), clips = new Clips(at);
    for (const v of [1, 2, 3]) { clips.keep('a', v, async () => v); await expect.poll(() => clips.keep('a', v, async () => v).state).toBe('ready'); }
    expect(readdirSync(at).filter((f) => f !== 'ids.json')).toHaveLength(1);
    clips.keep('b', 3, async () => 0);
    clips.keep('a', 4, async () => 4); await expect.poll(() => clips.last('a')?.what).toBe(4);
    expect(clips.last('b')?.what).toBe(3);
  });
});

describe('effects on the shelf', () => {
  it('are made and kept from a Godot game, and wait for a yes with what Godot shows', async () => {
    const { ask, game, notes, started, home, films } = page();
    expect((await ask<PartsNow>('parts', game)).godot).toBe(true);
    await ask('part-effect', game, 'green flames', true);
    await ask('part-effect', game, 'the fire', false);
    expect(started.map((s) => s.words)).toEqual(['Make a new effect or material for my games in Godot: green flames', 'Make a loose copy of an effect or a material of this game, for my other games: the fire']);
    for (const { sent } of started) { expect(sent).toContain('node "/kit/film.mjs" show FILE --web'); expect(sent).toContain(`It stands in ${join(notes, 'new', 'part')}.`); }
    layPracticeEffect(join(notes, 'mine', 'part'));
    const { laid: [one] } = await ask<PartsNow>('parts', game);
    expect([one!.why, one!.part!.kind, one!.part!.shows]).toEqual([undefined, 'effect', undefined]);
    expect((await soon(() => ask<ClipNow>('part-clip', game, { id: one!.id }, 'dark'))).state).toBe('ready');
    await ask('part-keep', game, one!.id, one!.print);
    expect(shelfOf(home).map((p) => p.name)).toEqual(['spirit-flame']);
    expect((await ask<ClipNow>('part-clip', game, { name: 'spirit-flame' }, 'day')).state).toBe('ready');
    expect(films.shot).toHaveLength(1);
    await ask('part-use', game, 'spirit-flame', 'in the lantern');
    expect(started.at(-1)!.words).toBe('Use my effect “spirit-flame” in this app: in the lantern');
  });
  it('are offered only where there is a Godot game, and nothing else is filmed', async () => {
    const { ask, app, game, home, notes } = page();
    expect((await ask<PartsNow>('parts', app)).godot).toBeUndefined();
    await expect(ask('part-effect', app, 'fire', true)).rejects.toThrow('no Godot game');
    await expect(ask('part-effect', game, ' ', true)).rejects.toThrow('Say how it should look');
    keepPart(home, lay(fresh(), { 'part.json': JSON.stringify({ name: 'menu', title: 'Menu', description: 'x', version: '1.0.0', license: 'MIT', files: ['a.ts'] }), 'a.ts': '1' }));
    await expect(ask('part-clip', game, { name: 'menu' }, 'dark')).rejects.toThrow('Only an effect');
    lay(notes, { 'theirs/part/x/part.json': '{}' });
    for (const id of ['theirs/x', '../x', 'mine/gone', undefined]) await expect(ask('part-clip', game, { id }, 'dark')).rejects.toThrow('anymore');
  });
  it('are named to an agent apart from scripts and pictures', () => {
    const home = fresh(); practiceEffects(home);
    expect(partsHint(home)).toBe('For games in Godot they keep effects and materials: lantern-fire, wet-stone. When a game needs one that one of these can be, say that it is there.');
  });
  it('count for the project also when its other parts stand elsewhere', async () => {
    const git = (await import('node:child_process')).execFileSync, had = (name: string) => JSON.stringify({ cairvio: 'parts', parts: { [name]: { version: '1.0.0', files: {} } } });
    const dir = lay(fresh(), { 'src/parts/parts.json': had('menu'), 'game/effects/parts.json': had('fire') });
    git('git', ['init', '-q'], { cwd: dir });
    expect(Object.keys(await takenBy(dir)).sort()).toEqual(['fire', 'menu']);
  });
});

it('films a game the way that game draws', () => {
  expect(methodOf(fresh())).toBe('gl_compatibility');
  expect(methodOf(lay(fresh(), { 'project.godot': 'config_version=5\n' }))).toBe('forward_plus');
  expect(methodOf(lay(fresh(), { 'game/project.godot': 'renderer/rendering_method="mobile"\n' }))).toBe('mobile');
});
