import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { STYLES } from '../src/shared/style';
import { backUp, backupsIn, putBack, type Around } from '../src/engine/backup';
import { Store } from '../src/engine/store';
import { handleBackup } from '../src/main/backup';
import type { SessionInfo } from '../src/shared/types';

/** `file` can't be read to its end: what copies it leaves half of it, and fails. `folder` can't be looked into for a moment. */
const bad = vi.hoisted(() => ({ file: null as string | null, folder: null as string | null }));
vi.mock('node:fs/promises', async (real) => {
  const fs = await real<typeof import('node:fs/promises')>();
  const fail = () => { throw Object.assign(Error('EIO: i/o error, read'), { code: 'EIO' }); };
  const look = (at: unknown) => { if (bad.folder && String(at).replaceAll('\\', '/').includes(bad.folder.replaceAll('\\', '/'))) fail(); };
  return { ...fs,
    stat: async (at: string) => { look(at); return fs.stat(at); },
    readdir: async (at: string, o?: object) => { look(at); return fs.readdir(at, o as never); },
    copyFile: async (from: string, to: string) => { if (bad.file && from.endsWith(bad.file)) { await fs.writeFile(to, 'ha'); fail(); } await fs.copyFile(from, to); },
    cp: async (from: string, to: string, o: object) => { await fs.cp(from, to, o); if (bad.file && (await fs.readdir(from, { recursive: true }).catch(() => [] as string[])).some((f) => f.endsWith(bad.file!))) fail(); } };
});
const electron = vi.hoisted(() => ({ picked: '', asked: [] as string[], again: 0 }));
vi.mock('electron', () => ({ app: { getPath: () => '/nowhere', relaunch: () => { electron.again++; }, quit: () => {} }, dialog: {
  showOpenDialog: async () => ({ filePaths: [electron.picked] }), showMessageBox: async (_w: unknown, o: { message: string }) => { electron.asked.push(o.message); return { response: 1 }; } } }));

const program = resolve(__dirname, '../../bin/cairvio.mjs');
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
afterEach(() => { vi.unstubAllEnvs(); bad.file = null; bad.folder = null; });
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
  put(join(a.data, 'studio/d1.json'), '{}'); put(join(a.data, 'kept/k1.json'), '{}'); put(join(a.data, 'Cache/big'), 'x');
  expect(await a.on(() => backUp(folder, 'PC a1b2', a.around()))).toEqual({ missed: [] });
  const from = (await backupsIn(folder))[0]!.from;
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
  expect(existsSync(join(b.data, 'kept/k1.json'))).toBe(true);
  expect(await b.on(() => cairvio(b.project, ['board', '--list']))).toContain('Shorter walks');
}, 60_000);

test('nothing that is here is written over, and a project that is away is named', async () => {
  const a = computer(), folder = temp();
  a.store.addSession(session(a.project));
  await a.on(async () => { await cairvio(a.project, ['init']); await cairvio(a.project, ['board', '--use', 'cairvio']); await cairvio(a.project, ['board', '--add', 'Old', '--label', 'feature']); });
  put(join(a.data, 'studio/d1.json'), 'old');
  await a.on(() => backUp(folder, 'PC a1b2', a.around()));
  put(join(a.data, 'studio/d1.json'), 'new');
  await a.on(() => cairvio(a.project, ['board', '--add', 'Newer', '--label', 'feature']));
  a.store.sessions[0]!.title = 'Renamed';
  const from = (await backupsIn(folder))[0]!.from;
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
  expect(await backUp(folder, 'PC a1b2', broken, Date.UTC(2026, 0, 1))).toEqual({ missed: ['the plan history of app'] });
  put(talk, 'short');
  for (let day = 2; day < 14; day++) await backUp(folder, 'PC a1b2', broken, Date.UTC(2026, 0, day));
  const all = join(folder, 'Cairvio backup');
  expect(readdirSync(join(all, 'PC a1b2')).filter((n) => /^\d{4}/.test(n))).toHaveLength(10);
  expect(readFileSync(join(all, 'talks/claude/x', `${ID}.jsonl`), 'utf8')).toBe('a long talk');
  await expect(backUp(join(folder, 'gone'), 'PC a1b2', broken)).rejects.toThrow('connect that first');
  expect(await backupsIn(temp())).toEqual([]);
});

test('a new computer’s empty backup is not the one to put back, and never pushes out the others', async () => {
  const a = computer(), b = computer(), folder = temp();
  a.store.addSession(session(a.project));
  const none = (c: typeof a): Around => ({ ...c.around(), cairvio: async () => { throw Error('no'); } });
  await backUp(folder, 'OLD a1b2', none(a), Date.UTC(2026, 0, 1));
  for (let day = 2; day < 14; day++) await backUp(folder, 'NEW c3d4', { ...none(b), data: join(b.home, 'empty') }, Date.UTC(2026, 0, day));
  // the folder itself, the one in it, and the one of a computer all lead there
  for (const at of [folder, join(folder, 'Cairvio backup'), join(folder, 'Cairvio backup/OLD a1b2')]) expect(await backupsIn(at)).toMatchObject([{ computer: 'OLD', projects: 1, sessions: 1 }]);
  await backUp(join(folder, 'Cairvio backup'), 'OLD a1b2', none(a));
  expect(readdirSync(join(folder, 'Cairvio backup')).sort()).toEqual(['NEW c3d4', 'OLD a1b2', 'talks'].filter((n) => existsSync(join(folder, 'Cairvio backup', n))));
});

test('two projects of one name never mix, and a project’s own files and conversations follow it to its new place', async () => {
  const stamp = (path: string) => createHash('sha256').update(path).digest('hex').slice(0, 16), as = (path: string) => path.replace(/[^a-z0-9]/gi, '-');
  const a = computer('one'), folder = temp(), two = join(a.home, 'one2'), work = join(a.home, 'work/same'), other = join(a.home, 'home/same');
  for (const p of [two, work, other]) { put(join(p, 'cairvio.json'), '{}'); a.store.addProject(p); }
  a.store.addSession(session(a.project)); a.store.addSession({ ...session(two), id: 's2', agentId: OTHER, earlier: [] });
  put(join(a.data, 'storm', `${stamp(two)}.json`), '{"thought":1}');
  put(join(a.data, 'studio/d1/drawing.json'), JSON.stringify({ project: two }));
  put(join(a.env.CLAUDE_CONFIG_DIR, 'projects', as(two), `${OTHER}.jsonl`), 'about two');
  const asked: string[] = [], quiet = async (cwd: string, args: string[]) => { asked.push(`${args[0]} ${cwd}`); return args.includes('--where') ? '{"here":null}' : ''; };
  await backUp(folder, 'PC a1b2', { ...a.around(), cairvio: quiet });
  renameSync(a.home, `${a.home}-gone`);
  const b = computer('one'), there = join(b.home, 'x/one2'), mine = join(b.home, 'same');
  for (const p of [there, mine]) { mkdirSync(p, { recursive: true }); b.store.addProject(p); }
  asked.length = 0;
  const says = await putBack((await backupsIn(folder))[0]!.from, { ...b.around(), cairvio: quiet }, (k) => b.store.takeBack(k));
  expect(asked).toEqual([`history ${there}`]);
  expect(says[1]).toContain('Not on this computer: same, same.');
  expect(readFileSync(join(b.data, 'storm', `${stamp(there)}.json`), 'utf8')).toBe('{"thought":1}');
  expect(JSON.parse(readFileSync(join(b.data, 'studio/d1/drawing.json'), 'utf8'))).toEqual({ project: there });
  expect(readFileSync(join(b.env.CLAUDE_CONFIG_DIR, 'projects', as(there), `${OTHER}.jsonl`), 'utf8')).toBe('about two');
});

test('a project that is away keeps what the last backup had of it', async () => {
  const a = computer(), folder = temp();
  put(join(a.project, 'cairvio.json'), '{}');
  const around = { ...a.around(), cairvio: async (_: string, args: string[]) => { if (args[1] === '--export') put(args[2]!, 'kept'); return args.includes('--where') ? '{"here":{}}' : ''; } };
  await backUp(folder, 'PC a1b2', around, Date.UTC(2026, 0, 1));
  renameSync(a.project, `${a.project}-away`);
  for (let day = 2; day < 14; day++) await backUp(folder, 'PC a1b2', around, Date.UTC(2026, 0, day));
  expect(readFileSync(join((await backupsIn(folder))[0]!.from, 'projects/1 app/board.json'), 'utf8')).toBe('kept');
  // the same while it is there but can't be read
  renameSync(`${a.project}-away`, a.project);
  const broken = { ...around, cairvio: async () => { throw Error('no'); } };
  expect(await backUp(folder, 'PC a1b2', broken, Date.UTC(2026, 1, 1))).toEqual({ missed: ['the newest plan history of app', 'the newest cards of app'] });
  expect(readFileSync(join((await backupsIn(folder))[0]!.from, 'projects/1 app/history.json'), 'utf8')).toBe('kept');
});

test('what you plugged in comes along, without what a plugin keeps for itself', async () => {
  const a = computer(), b = computer(), folder = temp(), at = (c: typeof a) => ({ ...c.around(), env: { ...c.env, CAIRVIO_HOME: join(c.home, '.cairvio') } });
  put(join(a.home, '.cairvio/plugins/x/plugin.json'), 'x'); put(join(a.home, '.cairvio/plugins/.data/x'), 'own'); put(join(a.home, '.cairvio/plugins.json'), 'theirs');
  put(join(a.home, '.cairvio/plugins/x/skills/s/.data/list'), 'its own file'); put(join(a.home, '.cairvio/plugins/y/old'), 'old'); put(join(a.home, '.cairvio/plugins/.before/x/plugin.json'), 'before');
  put(join(b.home, '.cairvio/plugins/y/new'), 'new');
  put(join(b.home, '.cairvio/plugins.json'), 'mine');
  put(join(a.home, '.cairvio/models/old-chest.glb'), 'chest'); put(join(a.home, '.cairvio/models/hero.glb'), 'old hero'); put(join(b.home, '.cairvio/models/hero.glb'), 'new hero');
  put(join(a.home, '.cairvio/plugins/.free/x'), ''); put(join(a.home, '.cairvio/plugins/.free/y'), '');
  await backUp(folder, 'PC a1b2', at(a));
  const says = await putBack((await backupsIn(folder))[0]!.from, at(b), (k) => b.store.takeBack(k));
  expect(says[0]).toContain('1 3D model of your own');
  // one of Cairvio's own free tools stays that, and a plugin that was here already is the person's
  expect(readdirSync(join(b.home, '.cairvio/plugins/.free'))).toEqual(['x']);
  expect(['old-chest', 'hero'].map((n) => readFileSync(join(b.home, `.cairvio/models/${n}.glb`), 'utf8'))).toEqual(['chest', 'new hero']);
  expect(readdirSync(join(b.home, '.cairvio/plugins'))).toEqual(['.before', '.free', 'x', 'y']);
  expect(readFileSync(join(b.home, '.cairvio/plugins/x/skills/s/.data/list'), 'utf8')).toBe('its own file');
  // a newer one that is here is not mixed with the older one
  expect(readdirSync(join(b.home, '.cairvio/plugins/y'))).toEqual(['new']);
  expect(readFileSync(join(b.home, '.cairvio/plugins.json'), 'utf8')).toBe('mine');
});

test('your own 3D models are kept once, and one that can’t be copied holds nothing up', async () => {
  const a = computer(), folder = temp(), at = { ...a.around(), env: { ...a.env, CAIRVIO_HOME: join(a.home, '.cairvio') } }, all = join(folder, 'Cairvio backup/PC a1b2');
  put(join(a.home, '.cairvio/models/chest.glb'), 'chest'); put(join(a.home, '.cairvio/models/hero.glb'), 'hero');
  // something is in the way of the first
  mkdirSync(join(all, 'models/chest.glb.next'), { recursive: true });
  expect((await backUp(folder, 'PC a1b2', at, 1e12)).missed).toContain('one or more of your own 3D models');
  expect(readdirSync(join(all, 'models')).filter((f) => f.endsWith('.glb'))).toEqual(['hero.glb']);
  rmSync(join(all, 'models/chest.glb.next'), { recursive: true });
  expect((await backUp(folder, 'PC a1b2', at, 1e12 + 5000)).missed).toEqual([]);
  expect(readdirSync(join(all, 'models'))).toEqual(['chest.glb', 'hero.glb']);
  // their folder is lost: the backup may be all that is left of them
  rmSync(join(a.home, '.cairvio/models'), { recursive: true });
  // a folder that can't be read is not an empty one
  bad.folder = join(a.home, '.cairvio/models');
  expect((await backUp(folder, 'PC a1b2', at, 1e12 + 7000)).missed).toContain('one or more of your own 3D models');
  bad.folder = null;
  await backUp(folder, 'PC a1b2', at, 1e12 + 9000);
  expect(readdirSync(join(all, 'models'))).toEqual(['chest.glb', 'hero.glb']);
  expect(readdirSync(all).filter((n) => /^2001/.test(n) && existsSync(join(all, n, 'home/models')))).toEqual([]);
});

test('the parts on the shelf come back one by one, also beside those that are here', async () => {
  const a = computer(), b = computer(), folder = temp(), at = (c: typeof a) => ({ ...c.around(), env: { ...c.env, CAIRVIO_HOME: join(c.home, '.cairvio') } });
  const shelf = (c: typeof a, name: string) => join(c.home, '.cairvio/plugins/my-parts/com.cairvio/parts', name, 'part.json');
  put(shelf(a, 'menu'), 'theirs'); put(shelf(a, 'card'), 'theirs'); put(join(a.home, '.cairvio/parts-before/menu~1/part.json'), 'older');
  put(shelf(b, 'menu'), 'mine');
  await backUp(folder, 'PC a1b2', at(a));
  const says = await putBack((await backupsIn(folder))[0]!.from, at(b), (k) => b.store.takeBack(k));
  expect(says[0]).toBe('Back: 1 part on your shelf.');
  expect([readFileSync(shelf(b, 'menu'), 'utf8'), readFileSync(shelf(b, 'card'), 'utf8')]).toEqual(['mine', 'theirs']);
  expect(readFileSync(join(b.home, '.cairvio/parts-before/menu~1/part.json'), 'utf8')).toBe('older');
});

test('the proof pages of a project come along once, and go to where the project stands now', async () => {
  const a = computer(), folder = temp(), page = join(a.project, '.git/cairvio-proof/route.html');
  a.store.addSession(session(a.project));
  put(page, 'first'); put(join(a.project, '.git/cairvio-proof/older/x.html'), 'old');
  await backUp(folder, 'PC a1b2', a.around(), Date.UTC(2026, 0, 1));
  put(page, 'second one'); await backUp(folder, 'PC a1b2', a.around(), Date.UTC(2026, 0, 2));
  renameSync(a.home, `${a.home}-gone`);
  const b = computer(); put(join(b.project, '.git/cairvio-proof/mine.html'), 'mine');
  const from = (await backupsIn(folder))[0]!.from;
  put(join(dirname(from), 'proof/x.html.next'), 'half');
  expect(await putBack(from, b.around(), () => ({ sessions: 0 }))).toEqual(['Back: 1 proof page.']);
  expect(readdirSync(join(b.project, '.git/cairvio-proof')).sort()).toEqual(['mine.html', 'route.html']);
  expect(readFileSync(join(b.project, '.git/cairvio-proof/route.html'), 'utf8')).toBe('second one');
});

test('a project at its most pages never loses one it still has, and a page that can’t come back holds nothing up', async () => {
  const a = computer(), folder = temp(), dir = join(a.project, '.git/cairvio-proof'), copy = () => readdirSync(join(folder, 'Cairvio backup/PC a1b2/proof', readdirSync(join(folder, 'Cairvio backup/PC a1b2/proof'))[0]!));
  a.store.addSession(session(a.project));
  for (let i = 0; i < 125; i++) put(join(dir, `t${i}.html`), 'x');
  await backUp(folder, 'PC a1b2', a.around(), Date.UTC(2026, 0, 1));
  renameSync(join(dir, 't0.html'), join(dir, 'new.html'));
  await backUp(folder, 'PC a1b2', a.around(), Date.UTC(2026, 0, 2));
  expect(readdirSync(dir).filter((f) => !copy().includes(f))).toEqual([]);
  renameSync(a.home, `${a.home}-gone`);
  const b = computer(); put(join(b.project, '.git/cairvio-proof'), 'not a folder');
  const says = await putBack((await backupsIn(folder))[0]!.from, b.around(), (k) => b.store.takeBack(k));
  expect(says.slice(0, 2)).toEqual(['Back: 1 session.', 'Not all proof pages of app could be put back.']);
});

test('a project without git has no proof pages, and nothing is said about it', async () => {
  const a = computer(), folder = temp(), plain = join(a.home, 'plain');
  mkdirSync(plain);
  expect(await backUp(folder, 'PC a1b2', { ...a.around(), kept: { projects: [plain], sessions: [] } })).toEqual({ missed: [] });
});

test('own kinds and what was refused are added to the ones that are here, under the place a project has now', async () => {
  const a = computer(), b = computer(), folder = temp();
  const kind = (id: string, name: string) => ({ id, name, gives: 'x', holds: ['y'], width: 800, height: 600 });
  a.store.addSession(session(a.project));
  put(join(a.data, 'kinds.json'), JSON.stringify({ kinds: [kind('1', 'Poster'), kind('2', 'Menu')], quiet: { [a.project]: { at: 5, names: ['Radio', 'Maps'] } } }));
  put(join(a.data, 'likes.json'), JSON.stringify({ lines: [{ id: 'l', text: 'Calm' }], picks: [{ id: 'p', project: a.project, about: 'screen', picked: [{ name: 'Map' }], not: [] }], gone: [] }));
  put(join(b.data, 'likes.json'), JSON.stringify({ lines: [{ id: 'm', text: 'Round' }] }));
  const style = (id: string) => ({ ...STYLES.find((s) => s.id === 'fog')!, id }), fog = { styles: ['fog'], blend: 0, shape: 0, letters: 0, far: 1 };
  put(join(a.data, 'styles.json'), JSON.stringify({ own: [style('mine'), style('both')], last: { [a.project]: fog } }));
  put(join(b.data, 'styles.json'), JSON.stringify({ own: [style('both'), style('here')], last: {} }));
  await a.on(() => backUp(folder, 'PC a1b2', a.around()));
  renameSync(a.home, `${a.home}-gone`);
  put(join(b.data, 'kinds.json'), JSON.stringify({ kinds: [kind('9', 'poster')], quiet: { [b.project]: { at: 9, names: ['radio'] } } }));
  await b.on(async () => putBack((await backupsIn(folder))[0]!.from, b.around(), (k) => b.store.takeBack(k)));
  const now = JSON.parse(readFileSync(join(b.data, 'kinds.json'), 'utf8'));
  expect(now.kinds.map((k: { id: string }) => k.id)).toEqual(['9', '2']);
  expect(now.quiet).toEqual({ [b.project]: { at: 9, names: ['Maps', 'radio'] } });
  const likes = JSON.parse(readFileSync(join(b.data, 'likes.json'), 'utf8'));
  expect([likes.lines.map((l: { text: string }) => l.text), likes.picks.map((p: { project: string }) => p.project)]).toEqual([['Round', 'Calm'], [b.project]]);
  const styles = JSON.parse(readFileSync(join(b.data, 'styles.json'), 'utf8'));
  expect([styles.own.map((s: { id: string }) => s.id), styles.last]).toEqual([['both', 'here', 'mine'], { [b.project]: fog }]);
}, 60_000);

test('what breaks off halfway leaves nothing behind that counts, so the next time brings it back', async () => {
  const a = computer(), b = computer(), folder = temp(), at = (c: typeof a) => ({ ...c.around(), env: { ...c.env, CAIRVIO_HOME: join(c.home, '.cairvio') } });
  const parts = '.cairvio/plugins/my-parts/com.cairvio/parts', talk = `.claude/projects/${a.project.replace(/[^a-z0-9]/gi, '-')}/${ID}.jsonl`;
  a.store.addSession(session(a.project));
  put(join(a.home, '.cairvio/plugins/x/plugin.json'), 'x'); put(join(a.home, '.cairvio/plugins/x/skills/bad1'), 'skill');
  put(join(a.home, parts, 'menu/part.json'), 'part'); put(join(a.home, parts, 'menu/bad2'), 'part');
  put(join(a.data, 'studio/d1/bad3'), 'drawing'); put(join(a.home, talk), 'said');
  put(join(b.home, parts, 'card/part.json'), 'mine');
  await backUp(folder, 'PC a1b2', at(a));
  const { from } = (await backupsIn(folder))[0]!, back = () => putBack(from, at(b), (k) => b.store.takeBack(k));
  const files = () => (readdirSync(b.home, { recursive: true }) as string[]).filter((f) => !f.includes('.git')).map((f) => f.replaceAll('\\', '/'));
  for (const [file, name] of [['bad1', 'plugins/x'], ['bad2', 'parts/menu'], ['bad3', 'studio/d1/bad3'], [`${ID}.jsonl`, `${ID}.jsonl`]] as const) {
    bad.file = file;
    await expect(back()).rejects.toThrow('EIO');
    expect(files().filter((f) => f.endsWith(name) || f.endsWith('.next'))).toEqual([]);
  }
  bad.file = null;
  expect((await back())[0]).toContain('Back: 1 session');
  expect(readFileSync(join(b.home, parts, 'menu/bad2'), 'utf8')).toBe('part');
  expect(readFileSync(join(b.data, 'studio/d1/bad3'), 'utf8')).toBe('drawing');
});

test('a proof page that breaks off halfway is not there', async () => {
  const a = computer(), folder = temp();
  put(join(a.project, '.git/cairvio-proof/route.html'), 'whole');
  await backUp(folder, 'PC a1b2', a.around());
  renameSync(a.home, `${a.home}-gone`);
  const b = computer(), { from } = (await backupsIn(folder))[0]!;
  bad.file = 'route.html';
  expect(await putBack(from, b.around(), () => ({ sessions: 0 }))).toContain('Not all proof pages of app could be put back.');
  bad.file = null;
  expect((await putBack(from, b.around(), () => ({ sessions: 0 })))[0]).toBe('Back: 1 proof page.');
  expect(readFileSync(join(b.project, '.git/cairvio-proof/route.html'), 'utf8')).toBe('whole');
});

test('a plugin comes back switched off, until the person says yes on this computer', async () => {
  const a = computer(), b = computer(), folder = temp(), at = (c: typeof a) => ({ ...c.around(), env: { ...c.env, CAIRVIO_HOME: join(c.home, '.cairvio') } });
  for (const name of ['x', 'y']) { const p = join(a.home, 'made', name); put(join(p, 'plugin.json'), JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name, version: '1.0.0', description: 'A test.' })); put(join(p, 'skills/s/SKILL.md'), '---\nname: s\ndescription: A test.\n---\nHi\n'); }
  const ask = (c: typeof a, ...args: string[]) => c.on(() => cairvio(c.project, ['plugin', ...args]));
  const list = async (c: typeof a) => JSON.parse(await ask(c, 'list', '--json')) as { name: string; state: string; print: string }[];
  for (const name of ['x', 'y']) await ask(a, 'add', join(a.home, 'made', name));
  const [x, y] = await list(a);
  // the marks of an agent are taken away, as the window does
  for (const k of ['CLAUDECODE', 'CODEX_SANDBOX', 'CODEX_THREAD_ID', 'CODEX_CI', 'OPENCODE', 'ANTIGRAVITY_AGENT', 'PI_SESSION_ID', 'CAIRVIO_AGENT']) vi.stubEnv(k, undefined);
  await ask(a, 'on', 'x', '--everywhere', '--as', x!.print); await ask(a, 'on', 'y', '--everywhere', '--as', y!.print);
  expect((await list(a)).map((p) => p.state)).toEqual(['on', 'on']);
  await backUp(folder, 'PC a1b2', at(a));
  const { from } = (await backupsIn(folder))[0]!;
  // a backup of an older Cairvio has the yes in it
  put(join(from, 'home/plugins.json'), readFileSync(join(a.home, '.cairvio/plugins.json'), 'utf8'));
  expect(await putBack(from, at(b), () => ({ sessions: 0 }))).toEqual(['Back: 2 plugins.', '2 plugins came back switched off, because you haven’t said yes to them on this computer. You switch them on in Settings, under Plugins.']);
  expect((await list(b)).map((p) => p.state)).toEqual(['off', 'off']);
  // the computer it was said on keeps it
  renameSync(join(a.home, '.cairvio/plugins/x'), join(a.home, 'x-gone'));
  expect(await putBack(from, at(a), () => ({ sessions: 0 }))).toEqual(['Back: 1 plugin.']);
  expect((await list(a)).map((p) => p.state)).toEqual(['on', 'on']);
}, 60_000);

test('it says which conversations can’t come along, and Pi’s follow their project', async () => {
  const a = computer(), folder = temp(), as = (path: string) => `--${path.replace(/^[\\/]/, '').replace(/[\\/:]/g, '-')}`;
  const at = (c: typeof a) => ({ ...c.around(), env: { ...c.env, PI_CODING_AGENT_DIR: join(c.home, 'pi') } });
  const told = (c: typeof a, more: string, id: string) => join(c.home, 'pi/sessions', `${as(c.project)}${more}--`, `2026-12-01T10-00-00-000Z_${id}.jsonl`);
  a.store.addSession({ ...session(a.project), agent: 'pi', earlier: [{ agent: 'opencode', agentId: 'ses_1' }, { agent: 'pi', agentId: OLD }] });
  a.store.addSession({ ...session(a.project), id: 's2', agent: 'antigravity', agentId: OTHER, earlier: [{ agent: 'opencode', agentId: 'ses_2' }] });
  put(told(a, '', ID), 'pi said'); put(told(a, '-in-it', OLD), 'pi said there');
  expect((await backUp(folder, 'PC a1b2', at(a))).missed.sort()).toEqual(['what was said with Antigravity', 'what was said with OpenCode']);
  renameSync(a.home, `${a.home}-gone`);
  const b = computer();
  await putBack((await backupsIn(folder))[0]!.from, at(b), (k) => b.store.takeBack(k));
  expect([readFileSync(told(b, '', ID), 'utf8'), readFileSync(told(b, '-in-it', OLD), 'utf8')]).toEqual(['pi said', 'pi said there']);
});

test('nothing is put back while something is going on, also when it began after the question', async () => {
  const a = computer(), folder = temp(), on = new Map<string, () => Promise<unknown>>();
  a.store.addSession(session(a.project));
  await backUp(folder, 'PC a1b2', a.around());
  electron.picked = folder;
  const says = ['An app for Android is still being made.', null, 'Something is still being drawn in the Studio.'];
  handleBackup((name, run) => { on.set(name, run as never); }, { store: () => a.store, win: () => ({}) as never, cairvio, busy: () => says.shift()!, demo: false });
  await expect(on.get('backup-back')!()).rejects.toThrow('An app for Android is still being made. Let it finish first.');
  expect(electron.asked).toEqual([]);
  vi.spyOn(await import('electron').then((e) => e.dialog), 'showMessageBox').mockResolvedValueOnce({ response: 0 } as never);
  await expect(on.get('backup-back')!()).rejects.toThrow('Something is still being drawn in the Studio. Let it finish first.');
  expect(electron.again).toBe(0);
});

test('the pictures and films beside a drawing are kept once, come back, and go when no backup has their drawing', async () => {
  const a = computer(), folder = temp(), day = 86_400_000, at = Date.now();
  put(join(a.data, 'studio/d1/drawing.json'), '{}'); put(join(a.data, 'studio/d1/a/0123456789abcdef.mp4'), 'a long film');
  put(join(a.data, 'studio/d2/drawing.json'), '{}'); put(join(a.data, 'studio/d2/a/0123456789abcdef.png'), 'a picture');
  for (const n of [0, 1, 2]) await a.on(() => backUp(folder, 'PC a1b2', a.around(), at + n * day));
  const all = join(folder, 'Cairvio backup/PC a1b2'), films = () => (readdirSync(all, { recursive: true }) as string[]).filter((f) => /\.(mp4|png)$/.test(f));
  expect(films()).toHaveLength(2);
  const from = (await backupsIn(folder))[0]!.from, b = computer();
  await b.on(() => putBack(from, b.around(), (k) => b.store.takeBack(k)));
  expect(readFileSync(join(b.data, 'studio/d1/a/0123456789abcdef.mp4'), 'utf8')).toBe('a long film');
  rmSync(join(a.data, 'studio/d2'), { recursive: true });
  for (let n = 3; n < 13; n++) await a.on(() => backUp(folder, 'PC a1b2', a.around(), at + n * day));
  expect(films().map((f) => f.slice(-4))).toEqual(['.mp4']);
});

test('files of a drawing that can’t be read are said, and never cost the copy that is there', async () => {
  const a = computer(), folder = temp(), day = 86_400_000, at = Date.now(), film = 'studio/d1/a/0123456789abcdef.mp4';
  put(join(a.data, 'studio/d1/drawing.json'), JSON.stringify({ name: 'The cave' })); put(join(a.data, film), 'a long film');
  const all = join(folder, 'Cairvio backup/PC a1b2'), kept = join(all, 'files/d1/a/0123456789abcdef.mp4');
  await a.on(() => backUp(folder, 'PC a1b2', a.around(), at));
  bad.folder = 'data/studio/d1/a';
  expect((await a.on(() => backUp(folder, 'PC a1b2', a.around(), at + day))).missed).toEqual(['some pictures, films or sounds in your drawings']);
  // the drawing is gone here, and the backups that hold it can't be looked into for a moment
  rmSync(join(a.data, 'studio/d1'), { recursive: true });
  bad.folder = 'app/studio/d1';
  await a.on(() => backUp(folder, 'PC a1b2', a.around(), at + 2 * day));
  expect(readFileSync(kept, 'utf8')).toBe('a long film');
  bad.folder = null;

  // one that doesn't come back is named, and the rest does
  const dated = readdirSync(all).filter((n) => /^\d{4}/.test(n)).sort(), b = computer();
  bad.file = '0123456789abcdef.mp4';
  const says = await b.on(() => putBack(join(all, dated[0]!), b.around(), (k) => b.store.takeBack(k)));
  expect(says).toContain('Not all pictures, films and sounds could be put back in “The cave”.');
  expect(existsSync(join(b.data, film))).toBe(false);
  bad.file = null;
  expect(await b.on(() => putBack(join(all, dated[0]!), b.around(), (k) => b.store.takeBack(k)))).not.toContain('Not all pictures, films and sounds could be put back in “The cave”.');
  expect(readFileSync(join(b.data, film), 'utf8')).toBe('a long film');
});

test('the address of a page on claude.ai comes along to where the project stands now, and the page itself does not', async () => {
  const a = computer(), folder = temp(), stamp = (p: string) => createHash('sha256').update(p).digest('hex').slice(0, 16);
  const at = join(a.data, 'shared', stamp(a.project)), link = 'https://claude.ai/artifact/abc';
  put(join(at, 'link.txt'), link); put(join(at, 'index.html'), 'big'); put(join(at, 'sent.txt'), '1 x'); put(join(a.data, 'shared/look/index.html'), 'big');
  await a.on(() => backUp(folder, 'PC a1b2', a.around()));
  const from = (await backupsIn(folder))[0]!.from;
  expect((readdirSync(join(from, 'app/shared'), { recursive: true }) as string[]).filter((f) => /\./.test(f)).map((f) => f.replaceAll('\\', '/'))).toEqual([`${stamp(a.project)}/link.txt`]);
  rmSync(a.home, { recursive: true });
  const b = computer();
  await b.on(() => putBack(from, b.around(), (k) => b.store.takeBack(k)));
  expect(readFileSync(join(b.data, 'shared', stamp(b.project), 'link.txt'), 'utf8')).toBe(link);
});

test('a model that was picked by hand is still known as that when an older backup comes back', async () => {
  const back = async (hands: boolean) => {
    const a = computer(), folder = temp(), b = computer();
    a.store.want('claude', 'opus');
    a.store.addSession({ ...session(a.project), id: 'own', wants: 'haiku' }); a.store.addSession({ ...session(a.project), id: 'usual', wants: 'opus' });
    await a.on(async () => { await cairvio(a.project, ['init']); await backUp(folder, 'PC a1b2', a.around()); });
    const from = (await backupsIn(folder))[0]!.from, list = join(from, 'app/cairvio.json');
    if (!hands) { const { hands: _none, ...old } = JSON.parse(readFileSync(list, 'utf8')); writeFileSync(list, JSON.stringify(old)); }
    renameSync(a.home, `${a.home}-gone`);
    await b.on(async () => { await cairvio(b.project, ['init']); await putBack(from, b.around(), (k) => b.store.takeBack(k)); });
    expect(b.store.sessions).toHaveLength(2);
    return b.store.sessions.filter((s) => s.byHand).map((s) => s.id);
  };
  expect(await back(false)).toEqual(['own']);
  expect(await back(true)).toEqual([]);
}, 60_000);
