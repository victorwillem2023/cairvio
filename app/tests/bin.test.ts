import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { readdir, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { changedSince, DAYS, foldersOf, lookAt } from '../src/engine/bin';
import { Store } from '../src/engine/store';
import { handleBin } from '../src/main/bin';
import type { Binned, SessionInfo } from '../src/shared/types';

afterEach(() => { vi.useRealTimers(); });
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });
const temp = () => realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-bin-')));
function project(path: string) {
  mkdirSync(path, { recursive: true });
  git(path, 'init', '-q', '-b', 'main'); writeFileSync(join(path, 'a.txt'), 'a'); git(path, 'add', '.'); git(path, 'commit', '-qm', 'a');
  return path;
}
const session = (project: string, id: string, more: Partial<SessionInfo> = {}): SessionInfo => ({ id, project, title: id, state: 'quiet', stages: [], updated: 1, ...more });

/** The bin with a made-up window around it, and a folder that stands for the computer's own bin. */
function desk() {
  const root = temp(), file = join(root, 'data', 'cairvio.json'), trashed = join(root, 'computer-bin');
  mkdirSync(trashed);
  const app = project(join(root, 'app')), other = project(join(root, 'other'));
  const store = new Store(file);
  store.addProject(other); store.addProject(app);
  store.addSession(session(app, 's1')); store.addSession(session(other, 's2'));
  const calls = new Map<string, (...a: never[]) => unknown>(), gone: unknown[] = [];
  const state = { locked: '', made: undefined as string | undefined, last: [] as Binned[], quiet: [] as string[], woke: [] as string[], unlinked: [] as string[], cant: '' };
  const { daily, open } = handleBin((name, run) => { calls.set(name, run as never); }, {
    store: () => store, made: () => state.made, never: () => [join(root, 'home')],
    known: (p) => { if (!store.projects.some((x) => x.path === p)) throw Error('Add this project first.'); return p; }, mayChange: (p) => { if (!store.projects.some((x) => x.path === p)) throw Error('Add this project first.'); return p; },
    trash: async (f) => { if (state.locked && f === state.locked) throw Error('EBUSY'); await rename(f, join(trashed, basename(f))); },
    unlink: async (p) => { if (state.cant) throw Error(state.cant); state.unlinked.push(p); },
    busy: (p) => (store.sessions.some((s) => s.project === p && s.state === 'working') ? 'An agent is still working.' : null),
    quiet: async (_p, all) => { state.quiet = all.map((s) => s.id); }, woke: (all) => { state.woke = all.map((s) => s.id); },
    forget: async (p, ids) => { gone.push([p, ids]); }, tell: (all) => { state.last = all; },
  });
  const ask = async <T>(name: string, ...a: unknown[]) => await (calls.get(name) as (...a: unknown[]) => T)(...a);
  return { root, file, trashed, app, other, store, state, gone, ask, daily, open };
}
const later = (days: number) => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(Date.now() + days * 86_400_000); };

test('a project in the bin is out of sight, also after a start, and comes back as it was', async () => {
  const d = desk();
  await d.ask('bin-put', d.app, true);
  expect(d.state.quiet).toEqual(['s1']);
  const again = new Store(d.file);
  expect(again.projects.map((p) => p.path)).toEqual([d.other]);
  expect(again.sessions.map((s) => s.id)).toEqual(['s2']);
  expect(existsSync(join(d.app, 'a.txt'))).toBe(true);
  await d.ask('bin-back', d.app);
  expect(d.store.projects.map((p) => p.path)).toEqual([d.app, d.other]);
  expect(d.store.sessions.map((s) => s.id).sort()).toEqual(['s1', 's2']);
  expect(d.state.last).toEqual([]);
});

test('its folder goes to the computer’s own bin after thirty days and not a day before', async () => {
  const d = desk();
  git(d.app, 'worktree', 'add', '-q', '-b', 'walks', join(d.root, 'app-walks'));
  expect(await d.ask('bin-look', d.app)).toEqual({ made: false, linked: false, online: 'none', sessions: 1 });
  await d.ask('bin-put', d.app, true);
  later(DAYS - 1); await d.daily();
  expect(existsSync(d.app)).toBe(true);
  later(1.1); await d.daily();
  expect(existsSync(d.app)).toBe(false);
  expect((await readdir(d.trashed)).sort()).toEqual(['app', 'app-walks']);
  expect(d.gone).toEqual([[d.app, ['s1']]]);
  // a new project in the same place starts with nothing of the old one
  project(d.app); d.store.addProject(d.app);
  expect(d.store.sessions.map((s) => s.id)).toEqual(['s2']);
});

test('one that was only taken out keeps its folder, and loses Cairvio’s files after thirty days', async () => {
  const d = desk();
  await d.ask('bin-put', d.app, false);
  later(DAYS - 1); await d.daily();
  expect(d.state.unlinked).toEqual([]);
  d.state.cant = 'It has changes.'; later(1.1); await d.daily();
  expect(d.state.last).toMatchObject([{ why: 'It has changes.', files: false }]);
  d.state.cant = ''; await d.daily(); await d.daily();
  expect(d.state.unlinked).toEqual([d.app]);
  expect(existsSync(d.app)).toBe(true);
  // out of the bin, and still out of sight
  expect(d.state.last).toEqual([]);
  expect(d.store.projects.map((p) => p.path)).toEqual([d.other]);
  await expect(d.ask('bin-back', d.app)).rejects.toThrow('anymore');
  // opening the folder again is a way back too
  d.open(d.app);
  expect(d.state.last).toEqual([]); expect(d.state.woke).toEqual(['s1']);
  expect(d.store.bin).toEqual([]);
  expect(d.store.sessions).toHaveLength(2);
});

test('work that came after it was thrown away holds it, until the person says so', async () => {
  const d = desk();
  await d.ask('bin-put', d.app, true);
  later(DAYS + 1);
  writeFileSync(join(d.app, 'b.txt'), 'new'); utimesSync(join(d.app, 'b.txt'), new Date(), new Date());
  await d.daily();
  expect(existsSync(d.app)).toBe(true);
  expect(d.state.last[0]!.why).toContain('changed');
  await d.ask('bin-now', d.app);
  expect(existsSync(d.app)).toBe(false);
});

test('a folder that is still open somewhere stays whole, and so does the project in the bin', async () => {
  const d = desk();
  git(d.app, 'worktree', 'add', '-q', '-b', 'walks', join(d.root, 'app-walks'));
  await d.ask('bin-put', d.app, true);
  d.state.locked = d.app;
  await expect(d.ask('bin-now', d.app)).rejects.toThrow('still be open');
  expect(existsSync(join(d.root, 'app-walks'))).toBe(true);
  expect(d.store.bin).toHaveLength(1);
  expect(d.gone).toEqual([]);
});

test('a session folder that is still open is told, and goes with the next try', async () => {
  const d = desk(), walks = join(d.root, 'app-walks');
  git(d.app, 'worktree', 'add', '-q', '-b', 'walks', walks);
  await d.ask('bin-put', d.app, true);
  d.state.locked = walks;
  await expect(d.ask('bin-now', d.app)).rejects.toThrow(walks);
  expect(d.gone).toEqual([]);
  later(DAYS + 1); await d.daily();
  expect(existsSync(walks)).toBe(true);
  expect(d.state.last[0]!.why).toContain(walks);
  d.state.locked = '';
  await d.ask('bin-now', d.app);
  expect(existsSync(walks)).toBe(false);
  expect(d.store.bin).toEqual([]);
});

test('a session folder inside the project goes along with it', async () => {
  const d = desk();
  git(d.app, 'worktree', 'add', '-q', '-b', 'walks', join(d.app, 'trees/walks'));
  await d.ask('bin-put', d.app, true);
  await d.ask('bin-now', d.app);
  expect(d.store.bin).toEqual([]);
});

test('a folder that is on its way out can’t be opened again halfway', async () => {
  const d = desk();
  await d.ask('bin-put', d.app, true);
  const going = d.ask('bin-now', d.app);
  expect(() => d.open(d.app)).toThrow('right now');
  await going;
  expect(d.store.projects.map((p) => p.path)).toEqual([d.other]);
});

test('a drive that isn’t connected loses nothing, and a folder taken away by hand is forgotten', async () => {
  const d = desk(), drive = join(d.root, 'drive'), far = project(join(drive, 'far'));
  d.store.addProject(far);
  await d.ask('bin-put', far, true);
  later(DAYS + 1);
  renameSync(drive, `${drive}-off`); await d.daily();
  expect(d.store.bin).toHaveLength(1);
  renameSync(`${drive}-off`, drive); rmSync(far, { recursive: true }); await d.daily();
  expect(d.store.bin).toEqual([]);
  expect(existsSync(dirname(far))).toBe(true);
});

test('nothing goes while an agent works in it', async () => {
  const d = desk();
  d.store.sessions.find((s) => s.id === 's1')!.state = 'working';
  await expect(d.ask('bin-put', d.app, false)).rejects.toThrow('working');
  expect(d.store.bin).toEqual([]);
});

test('a folder that can hold more than the project stays', async () => {
  const root = temp(), app = project(join(root, 'app'));
  mkdirSync(join(app, 'inside')); mkdirSync(join(root, 'plain'));
  expect(await foldersOf(join(app, 'inside'), [])).toHaveProperty('stays');
  expect(await foldersOf(join(root, 'plain'), [])).toHaveProperty('stays');
  expect(await foldersOf(app, [join(app, 'inside')])).toHaveProperty('stays');
  git(app, 'worktree', 'add', '-q', '-b', 'x', join(root, 'app-x'));
  expect(await foldersOf(join(root, 'app-x'), [])).toHaveProperty('stays');
  expect(await foldersOf(app, [join(root, 'app-x')])).toHaveProperty('stays');
  expect(await foldersOf(app, [join(root, 'app-other'), root])).toHaveProperty('folders');
});

test('a damaged project never takes the session folders of the one around it', async () => {
  const root = temp(), app = project(join(root, 'app')), sub = join(app, 'sub');
  git(app, 'worktree', 'add', '-q', '-b', 'x', join(root, 'app-x'));
  mkdirSync(join(sub, '.git'), { recursive: true });
  expect(await foldersOf(sub, [])).toHaveProperty('stays');
});

test('it says whether the work is somewhere else too', async () => {
  const root = temp(), app = project(join(root, 'app')), online = join(root, 'online.git');
  const now = async () => (await lookAt(app, [], true)).online;
  expect(await now()).toBe('none');
  git(root, 'init', '-q', '--bare', online); git(app, 'remote', 'add', 'origin', online); git(app, 'push', '-q', 'origin', 'main');
  expect(await now()).toBe('all');
  writeFileSync(join(app, 'a.txt'), 'b');
  expect(await now()).toBe('part');
  git(app, 'commit', '-qam', 'b');
  expect(await now()).toBe('part');
  git(app, 'push', '-q', 'origin', 'main');
  const loose = join(root, 'app-loose');
  git(app, 'worktree', 'add', '-q', '--detach', loose);
  expect(await now()).toBe('all');
  git(loose, 'commit', '-q', '--allow-empty', '-m', 'on no branch');
  expect(await now()).toBe('part');
});

test('an old file that is moved in counts as work, though it keeps its times', async () => {
  const root = temp(), app = project(join(root, 'app')), wait = () => new Promise((done) => setTimeout(done, 60));
  mkdirSync(join(app, 'docs')); writeFileSync(join(root, 'letter.txt'), 'x');
  await wait();
  const at = Date.now() - 5 * 60_000;
  await wait();
  expect(await changedSince([app], at)).toBe(false);
  renameSync(join(root, 'letter.txt'), join(app, 'docs/letter.txt'));
  expect(await changedSince([app], at)).toBe(true);
});

test('packages that were fetched later don’t count as work, a commit does', async () => {
  const app = project(join(temp(), 'app')), at = Date.now() + 1000;
  later(1);
  const touch = (f: string) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, 'x'); utimesSync(f, new Date(), new Date()); };
  touch(join(app, 'node_modules/x/index.js'));
  expect(await changedSince([app], at)).toBe(false);
  touch(join(app, '.git/logs/HEAD'));
  expect(await changedSince([app], at)).toBe(true);
});
