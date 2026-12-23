import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { backUp, newestIn, putBack, type Around } from '../src/engine/backup';
import { Store } from '../src/engine/store';
import type { SessionInfo } from '../src/shared/types';

const program = resolve(__dirname, '../../bin/cairvio.mjs');
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
afterEach(() => vi.unstubAllEnvs());
const put = (file: string, text: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e', OLD = '7c9e6679-7425-40de-944b-e07fc1f90ae7', OTHER = '11111111-1111-4111-8111-111111111111';
const cairvio = async (cwd: string, args: string[]) => execFileSync(process.execPath, [program, ...args], { cwd, encoding: 'utf8' });

/** One computer: a home, a project with a card on it, and a session about it. */
function computer(name = 'app') {
  const home = temp(), project = join(home, name), data = join(home, 'data');
  mkdirSync(project); execFileSync('git', ['init', '-q'], { cwd: project });
  const env = { CLAUDE_CONFIG_DIR: join(home, '.claude'), CODEX_HOME: join(home, '.codex') };
  const on = <T>(run: () => Promise<T>) => { vi.stubEnv('CAIRVIO_HOME', join(home, '.cairvio')); return run(); };
  const store = new Store(join(data, 'cairvio.json'));
  store.addProject(project);
  const around = (): Around => ({ data, env, cairvio, kept: { projects: store.projects.map((p) => p.path), sessions: store.sessions } });
  return { home, project, data, env, on, store, around };
}
const session = (project: string): SessionInfo => ({ id: 's1', project, title: 'A route', agentId: ID, earlier: [{ agent: 'codex', agentId: OLD }], state: 'working', stages: [], updated: 1 });

test('what is backed up on one computer comes back on another, where the project stands somewhere else', async () => {
  const a = computer(), folder = temp();
  a.store.addSession(session(a.project));
  await a.on(async () => { await cairvio(a.project, ['init']); await cairvio(a.project, ['board', '--use', 'cairvio']); await cairvio(a.project, ['board', '--add', 'Shorter walks', '--label', 'feature']); });
  const claude = join(a.env.CLAUDE_CONFIG_DIR, 'projects', a.project.replace(/[^a-z0-9]/gi, '-'));
  put(join(claude, `${ID}.jsonl`), 'said'); put(join(claude, `${OTHER}.jsonl`), 'not from here');
  put(join(a.env.CODEX_HOME, `sessions/2026/12/01/rollout-2026-12-01T10-00-00-${OLD}.jsonl`), 'codex said');
  put(join(a.data, 'studio/d1.json'), '{}'); put(join(a.data, 'Cache/big'), 'x');
  expect(await a.on(() => backUp(folder, a.around()))).toEqual({ missed: [] });
  const from = (await newestIn(folder))!;
  expect(existsSync(join(from, 'app/Cache'))).toBe(false);
  expect(JSON.stringify(readdirSync(join(folder, 'Cairvio backup/talks'), { recursive: true }))).not.toContain(OTHER);

  renameSync(a.home, `${a.home}-gone`); // the other computer doesn't have the first one's disk
  const b = computer();
  await b.on(() => cairvio(b.project, ['init']));
  const says = await b.on(() => putBack(from, b.around(), (k) => b.store.takeBack(k)));
  expect(says).toEqual(['Back: 1 session, the plan history of 1 project, the cards of 1 project.']);
  expect(b.store.sessions).toMatchObject([{ id: 's1', project: b.project, state: 'quiet' }]);
  expect(readFileSync(join(b.env.CLAUDE_CONFIG_DIR, 'projects', b.project.replace(/[^a-z0-9]/gi, '-'), `${ID}.jsonl`), 'utf8')).toBe('said');
  expect(existsSync(join(b.env.CODEX_HOME, `sessions/2026/12/01/rollout-2026-12-01T10-00-00-${OLD}.jsonl`))).toBe(true);
  expect(existsSync(join(b.data, 'studio/d1.json'))).toBe(true);
  expect(await b.on(() => cairvio(b.project, ['board', '--list']))).toContain('Shorter walks');
}, 60_000);

test('nothing that is here is written over, and a project that is away is named', async () => {
  const a = computer(), folder = temp();
  a.store.addSession(session(a.project));
  await a.on(async () => { await cairvio(a.project, ['init']); await cairvio(a.project, ['board', '--use', 'cairvio']); await cairvio(a.project, ['board', '--add', 'Old', '--label', 'feature']); });
  put(join(a.data, 'studio/d1.json'), 'old');
  await a.on(() => backUp(folder, a.around()));
  put(join(a.data, 'studio/d1.json'), 'new');
  await a.on(() => cairvio(a.project, ['board', '--add', 'Newer', '--label', 'feature']));
  a.store.sessions[0]!.title = 'Renamed';
  const from = (await newestIn(folder))!;
  await a.on(() => putBack(from, a.around(), (k) => a.store.takeBack(k)));
  expect(readFileSync(join(a.data, 'studio/d1.json'), 'utf8')).toBe('new');
  expect(a.store.sessions.map((s) => s.title)).toEqual(['Renamed']);
  expect(await a.on(() => cairvio(a.project, ['board', '--list']))).toContain('Newer');
  const b = computer('another');
  // the first project is still on this disk, so it is moved out of the way for this
  const list = join(from, 'backup.json'); writeFileSync(list, readFileSync(list, 'utf8').replaceAll(JSON.stringify(a.project).slice(1, -1), '/gone/app'));
  expect((await b.on(() => putBack(from, b.around(), () => ({ sessions: 0 })))).join(' ')).toContain('Not on this computer: app.');
}, 60_000);

test('it keeps the last ten, never the shorter copy of a conversation, and says what it couldn’t take', async () => {
  const a = computer(), folder = temp();
  a.store.addSession(session(a.project));
  const talk = join(a.env.CLAUDE_CONFIG_DIR, 'projects/x', `${ID}.jsonl`);
  put(join(a.project, 'cairvio.json'), '{}');
  const broken = { ...a.around(), cairvio: async () => { throw Error('no'); } };
  put(talk, 'a long talk');
  expect(await backUp(folder, broken, Date.UTC(2026, 0, 1))).toEqual({ missed: ['the plan history of app'] });
  put(talk, 'short');
  for (let day = 2; day < 14; day++) await backUp(folder, broken, Date.UTC(2026, 0, day));
  const all = join(folder, 'Cairvio backup');
  expect(readdirSync(all).filter((n) => /^\d{4}/.test(n))).toHaveLength(10);
  expect(readFileSync(join(all, 'talks/claude/x', `${ID}.jsonl`), 'utf8')).toBe('a long talk');
  await expect(backUp(join(folder, 'gone'), broken)).rejects.toThrow('connect that first');
  expect(await newestIn(temp())).toBeNull();
});
