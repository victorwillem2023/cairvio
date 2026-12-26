import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';
import { isForGame } from '../src/engine/menus';
import { linesIn, firstRules } from '../src/engine/quick';
import { productPage } from '../src/engine/starting';
import { startOther } from '../src/engine/otherway';
import { askOther, canCompare, madeWith, namedIn, pairOf, wayOf } from '../src/shared/ways';
import type { Quick, Start } from '../src/shared/types';

vi.mock('electron', () => ({ session: {}, WebContentsView: class {} , nativeImage: {}, shell: {} }));
const { ours, pressOf } = await import('../src/main/both'), { handleWays, madeOf } = await import('../src/main/ways');

const dir = mkdtempSync(join(tmpdir(), 'ways-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const BY = { GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const kit = async (cwd: string, args: string[]) => execFileSync(process.execPath, [resolve('../bin/cairvio.mjs'), ...args], { cwd, encoding: 'utf8', stdio: 'pipe', env: { ...process.env, CAIRVIO_HOME: join(dir, 'home') } });

test('a program that is named in the idea is heard, and what they picked goes before it', () => {
  expect(['A 3D game in Godot', 'a Unity game about bees', 'a shooter using Unreal', 'an app about unity in teams', 'A game where you roll a lantern'].map(namedIn)).toEqual(['godot', 'unity', 'unreal', null, null]);
  expect(madeWith({ words: 'a game in Godot' })).toBe('godot');
  expect(madeWith({ words: 'a game in Godot', made: { with: 'code', add: [] } })).toBe('code');
  expect(madeWith({ words: 'a game with a lantern', made: { with: 'godot', add: [] } })).toBe('godot');
  expect([canCompare({ words: 'an app for our dinners' }), canCompare({ words: 'a small game' })]).toEqual([false, true]);
});

test('beside a version stands the newest one of the other way, in the order they were made', () => {
  const v = (session: string, made: 'code' | 'godot') => ({ session, folder: '', topic: '', made });
  const q = { parent: '', versions: [v('a', 'code'), v('b', 'code'), v('c', 'godot')] } as Quick;
  const of = (quick: Quick, words = 'a game with a lantern') => ({ words, quick });
  expect([pairOf(of(q), 'a'), pairOf(of(q), 'b'), pairOf(of(q), 'c')]).toEqual([['a', 'c'], ['b', 'c'], ['b', 'c']]);
  expect(pairOf(of({ parent: '', versions: [v('a', 'code')] }), 'a')).toBeNull();
  expect(pairOf(of({ parent: '', versions: [v('a', 'code'), v('b', 'code')] }), 'a')).toEqual(['a', 'b']);
  // a version from before this was kept has no way of its own: it goes by the words
  const { made: _made, ...rest } = v('a', 'code'), old: Quick['versions'][number] = rest;
  expect([wayOf(of(q), old), wayOf({ words: 'a game in Godot' }, old)]).toEqual(['code', 'godot']);
  expect(pairOf(of({ parent: '', versions: [old, v('b', 'code'), v('c', 'godot')] }), 'a')).toEqual(['a', 'c']);
  expect(pairOf(of({ parent: '', versions: [old, v('b', 'godot'), v('c', 'code')] }, 'a game in Godot'), 'a')).toEqual(['a', 'c']);
});

test('what the window says is picked can only name what Cairvio brings', () => {
  expect(madeOf({ with: 'godot', add: [{ name: 'godot', print: 'x' }, { name: '../evil', print: 'x' }, { name: 'blender' }, null] })).toEqual({ with: 'godot', add: [{ name: 'godot', print: 'x' }] });
  expect([madeOf({ with: 'unity' }), madeOf(null), madeOf({ with: 'code', add: 'x' })]).toEqual([undefined, undefined, { with: 'code', add: [] }]);
});

test('starting-made-with ignores the word "game" when docs/PRODUCT.md says it is an app', async () => {
  const appDir = join(dir, 'balance-app');
  mkdirSync(join(appDir, 'docs'), { recursive: true });
  const s: Start = {
    id: 's1', at: 1, name: 'Balance', words: 'A tool that helps me balance my game', wishes: [],
    heard: { kind: 'app', says: 'A game balancing tool', told: {}, skip: [], asks: [] },
    answers: { kind: 'app', who: 'me', where: 'computer', offline: 'no', first: 'Edit unit stats' },
  };
  writeFileSync(join(appDir, 'docs', 'PRODUCT.md'), productPage(s));
  const run = new Map<string, (...a: unknown[]) => unknown>();
  handleWays((name, f) => { run.set(name, f as never); }, {
    other: async () => '', known: (p: string) => p, temp: dir,
    here: async () => [], get: async () => false, picked: () => undefined,
    isForGame, plugins: async () => [], win: () => null,
  } as never);
  expect(await run.get('starting-made-with')!(appDir)).toBeNull();
});

test('a key goes on by its place on the keyboard, and 1, 2, 3 and Escape are for Cairvio', () => {
  const key = (code: string, k = code, more = {}) => ({ type: 'keyDown', key: k, code, isAutoRepeat: false, alt: false, control: false, meta: false, shift: false, ...more }) as Parameters<typeof pressOf>[0];
  expect(pressOf(key('KeyW', 'z'))).toMatchObject({ type: 'rawKeyDown', key: 'z', code: 'KeyW', modifiers: 0 });
  expect(pressOf(key('ArrowUp', 'ArrowUp', { type: 'keyUp', shift: true }))).toMatchObject({ type: 'keyUp', windowsVirtualKeyCode: 38, modifiers: 8 });
  expect([ours(key('Digit2', 'é')), ours(key('Escape')), ours(key('Digit2', '2', { control: true })), ours(key('Digit4'))]).toEqual(['2', 'Escape', null, null]);
});

test('the rules of a first version fit how it is made', () => {
  const at = { folder: '/x', topic: 't', sees: false, others: ['/y'] };
  const godot = firstRules({ ...at, made: 'godot', game: true }), code = firstRules({ ...at, made: 'code', game: true }), app = firstRules({ ...at, made: 'code' });
  expect(godot).toContain('in the folder `game`'); expect(godot).not.toContain('npm,');
  expect(code).toContain('plays in a browser'); expect(app).not.toContain('plays in a browser'); expect(app).not.toContain('JSON');
  expect(askOther('godot')).toContain('in Godot');
});

test('a version gets the start of the other way and back, and keeps the rules and scripts of its project', async () => {
  await kit(dir, ['new', 'lantern', '--lang', 'typescript', '--agents', 'claude']);
  const at = join(dir, 'lantern'), json = (f: string) => JSON.parse(readFileSync(join(at, f), 'utf8')) as { modules: string[]; profile: string; scripts: object; commands: object };
  await kit(at, ['module', 'add', 'ui']);
  const before = json('cairvio.json'), git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd: at, encoding: 'utf8' });
  git('add', '-A'); git('commit', '-qm', 'start');
  await startOther(at, 'godot', 'lantern', kit, BY);
  expect(git('status', '--porcelain')).toBe('');
  expect(existsSync(join(at, 'game/project.godot'))).toBe(true);
  expect(existsSync(join(at, 'tsconfig.json')) || existsSync(join(at, 'src/index.ts'))).toBe(false);
  expect(json('package.json')).toMatchObject({ scripts: { dev: 'node tools/preview.mjs game', look: expect.any(String) } });
  expect(json('package.json').scripts).not.toHaveProperty('typecheck');
  expect(json('cairvio.json')).toMatchObject({ language: 'godot', profile: before.profile, modules: before.modules, commands: { test: 'npm test' }, roots: ['game', 'tests', 'tools'] });
  expect(json('cairvio.json').commands).not.toHaveProperty('typecheck');
  writeFileSync(join(at, 'game/main.gd'), 'extends Node\n');
  expect(await linesIn(at)).toBeLessThan(40);
  // what isn't saved yet can't be found back, so it stays
  await expect(startOther(at, 'code', 'lantern', kit, BY)).rejects.toThrow('game/main.gd');
  expect(existsSync(join(at, 'game/main.gd'))).toBe(true);
  git('add', '-A'); git('commit', '-qm', 'by hand');
  await startOther(at, 'code', 'lantern', kit, BY);
  expect(existsSync(join(at, 'game'))).toBe(false);
  expect(existsSync(join(at, 'tsconfig.json'))).toBe(true);
  expect(json('cairvio.json')).toMatchObject({ language: 'typescript', commands: { typecheck: 'npm run typecheck' } });
  expect(json('cairvio.json')).not.toHaveProperty('roots');
}, 60_000);
