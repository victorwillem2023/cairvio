import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, expect, test, vi } from 'vitest';
import { areaPath } from '../src/engine/areas';
import { listStarts } from '../src/engine/plugins';
import { firstRules } from '../src/engine/quick';
import { maker } from '../src/engine/starting';
import { canCompare, madeFrom, madeWith, notStarted, startNamed } from '../src/shared/ways';
import type { Heard, Start } from '../src/shared/types';

vi.mock('electron', () => ({ session: {}, WebContentsView: class {} , nativeImage: {}, shell: {} }));
const { addFirst, madeOf } = await import('../src/main/ways');

const dir = mkdtempSync(join(tmpdir(), 'starts-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const AGENT = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'AI_AGENT', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'CODEX_CI', 'OPENCODE', 'ANTIGRAVITY_AGENT', 'PI_SESSION_ID', 'CAIRVIO_AGENT'];
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !AGENT.includes(k))), CAIRVIO_HOME: join(dir, 'home'), GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' };
const kit = async (cwd: string, args: string[]) => execFileSync(process.execPath, [resolve('../bin/cairvio.mjs'), ...args], { cwd, encoding: 'utf8', stdio: 'pipe', env });
const starts = await listStarts(kit, dir), love = starts.find((t) => t.name === 'love')!;
const named = (engine: string) => ({ words: 'a game about bats', heard: { kind: 'game', engine } as unknown as Heard });

test('an engine they name is found by what people call it, and one nobody can start says so', () => {
  expect(love).toMatchObject({ title: 'LÖVE', kind: 'game', folder: 'game', shown: true, ours: true });
  expect(['LÖVE', 'Love2D', 'love 2d', 'Love2D engine', 'GameMaker', 'Unity'].map((e) => startNamed(named(e), starts)?.name ?? null)).toEqual(['love', 'love', 'love', 'love', null, null]);
  expect(['a game in Love2D about bats', 'a game in LÖVE', 'a game about bats in love', 'a game with love in it'].map((words) => startNamed({ words }, starts)?.name ?? null)).toEqual(['love', 'love', null, null]);
  expect(notStarted(named('GameMaker'))).toContain('this starts from code');
});

test('what goes along with the press comes from the plugin as it is now', () => {
  expect(madeOf({ with: 'plugin', start: { plugin: 'love', print: love.print, title: 'Not this' } }, starts)).toEqual(madeFrom(love));
  expect(() => madeOf({ with: 'plugin', start: { plugin: 'love', print: 'x' } }, starts)).toThrow('not what you were shown');
  expect(madeOf({ with: 'plugin' }, starts)).toBeUndefined();
});

test('it is told to the agent, keeps its own folders, and is not compared with Godot', () => {
  const s = { words: 'a game about bats', made: madeFrom(love) } as Start;
  expect([madeWith(s), canCompare(s), areaPath(s, { folder: 'night-bats' } as Parameters<typeof areaPath>[1])]).toEqual(['plugin', false, 'game/night_bats']);
  const rules = (start: typeof s.made) => firstRules({ folder: '/x', topic: 't', sees: false, others: [], made: 'plugin', game: true, start: start!.start });
  expect(rules(s.made)).toContain('It is a game in LÖVE');
  expect(rules(s.made)).toContain('opens beside this talk'); expect(rules(s.made)).not.toContain('npm,'); expect(rules(s.made)).not.toContain('made from code');
  expect(rules({ ...s.made!, start: { ...s.made!.start!, shown: false } })).toContain('a window of its own'); expect(rules({ ...s.made!, start: { ...s.made!.start!, shown: false } })).not.toContain('beside this talk by itself');
});

test('the project is really made in it, and the plugin is on there', async () => {
  const s = { id: 'one', name: 'Night Bats', words: 'a game about bats', answers: {}, made: madeFrom(love) } as unknown as Start;
  const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, env });
  git('--version');
  Object.assign(process.env, { GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.invalid' });
  const path = await maker(kit, () => ['claude'], async () => undefined).make(s, dir);
  expect(existsSync(join(path, 'game/main.lua'))).toBe(true);
  expect(JSON.parse(readFileSync(join(path, 'cairvio.json'), 'utf8'))).toMatchObject({ language: 'other', madeWith: { title: 'LÖVE' }, modules: ['ui'], commands: { typecheck: 'node tools/check.mjs' } });
  expect(await addFirst(kit, path, s.made!.add)).toEqual([]);
  expect(await kit(path, ['plugin', 'list'])).toContain('love 1.0.0: on for this project');
}, 60_000);
