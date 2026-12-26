import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const partitionsSeen: string[] = [];
vi.mock('electron', () => ({
  nativeImage: { createEmpty: () => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }) }) },
  shell: { openExternal: vi.fn() },
  session: {
    fromPartition: vi.fn((p: string) => {
      partitionsSeen.push(p);
      return {
        setPermissionRequestHandler: vi.fn(),
        webRequest: { onSendHeaders: vi.fn() },
      };
    }),
  },
  WebContentsView: vi.fn(function (this: Record<string, unknown>, opts: { webPreferences: { partition: string } }) {
    this.partition = opts.webPreferences.partition;
    this.setVisible = vi.fn();
    this.setBounds = vi.fn();
    this.setBorderRadius = vi.fn();
    this.webContents = {
      id: 1,
      on: vi.fn(),
      off: vi.fn(),
      ipc: { on: vi.fn() },
      setWindowOpenHandler: vi.fn(),
      setZoomFactor: vi.fn(),
      loadURL: vi.fn(async () => undefined),
      getURL: vi.fn(() => 'http://127.0.0.1:8788/'),
      isLoading: vi.fn(() => false),
      isDestroyed: vi.fn(() => false),
      navigationHistory: { canGoBack: vi.fn(() => false), goBack: vi.fn() },
      close: vi.fn(),
    };
  }),
}));

import { cleanSessionCaches, discardSessionWorktree, inspectSessionDiscard, isWorktreeFolder, sessionCacheDirs } from '../src/engine/discard';
import { serve, shouldIsolateData } from '../src/engine/live';
import { dropVersion } from '../src/engine/otherway';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { toFound, type Talked } from '../src/engine/quick';
import { Served, type Work } from '../src/engine/served';
import { Starts, type First } from '../src/engine/starting';
import { Store } from '../src/engine/store';
import { makeFolder, Workshop } from '../src/engine/workshop';
import { mainRepoOfWorktree, preparePreviewData, samePath, worktreeBase } from '../src/engine/worktree-env';
import { handleDiscard } from '../src/main/discard';
import { LiveApp, placeOf } from '../src/main/live';
import type { SessionInfo } from '../src/shared/types';

const roots: string[] = [];
const temp = () => {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-life-')));
  roots.push(dir);
  return dir;
};
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function makeProject(extra: Record<string, unknown> = {}) {
  const root = temp(), dir = join(root, 'shop');
  mkdirSync(join(dir, 'node_modules', 'pkg'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', 'pkg', 'index.js'), 'export const ok = 1;\n');
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'shop', scripts: { dev: 'node server.mjs' }, ...extra }));
  writeFileSync(join(dir, '.gitignore'), 'node_modules/\n.env\ndata/\n');
  writeFileSync(join(dir, 'index.js'), 'console.log(1);\n');
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return { root, dir };
}

beforeAll(() => {
  for (const [k, v] of [['GIT_AUTHOR_NAME', 'T'], ['GIT_AUTHOR_EMAIL', 't@example.invalid'], ['GIT_COMMITTER_NAME', 'T'], ['GIT_COMMITTER_EMAIL', 't@example.invalid']] as const) process.env[k] = v;
});

afterEach(() => {
  partitionsSeen.length = 0;
  for (const r of roots.splice(0)) { try { rmSync(r, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* Windows handle release */ } }
});

describe('per-session Chromium partition isolation (live.ts)', () => {
  it('gives each session its own partition, reuses it for the same session, and falls back to project partition for main', () => {
    const mainA = placeOf('/projects/alpha');
    const sess1 = placeOf('/projects/alpha', 'session-1');
    const sess1Again = placeOf('/projects/alpha', 'session-1');
    const sess2 = placeOf('/projects/alpha', 'session-2');
    expect(mainA).toMatch(/^persist:app-[0-9a-f]{16}$/);
    expect(sess1).toBe(`${mainA}-session-1`);
    expect(sess1Again).toBe(sess1);
    expect(sess2).toBe(`${mainA}-session-2`);
    expect(sess1).not.toBe(sess2);
    expect(sess1).not.toBe(mainA);
  });

  it('LiveApp.open isolates sessions into distinct Chromium partitions while main uses project partition', async () => {
    const win = { isDestroyed: () => false, contentView: { addChildView: vi.fn(), removeChildView: vi.fn() } } as never;
    const live = new LiveApp(win, () => undefined);
    await live.open('http://127.0.0.1:8788/', '/projects/alpha', '/tmp/n/s1', false, 's1');
    await live.open('http://127.0.0.1:8789/', '/projects/alpha', '/tmp/n/s2', false, 's2');
    await live.open('http://127.0.0.1:8787/', '/projects/alpha', '/tmp/n/main', false);
    expect(partitionsSeen[0]).toBe(placeOf('/projects/alpha', 's1'));
    expect(partitionsSeen[1]).toBe(placeOf('/projects/alpha', 's2'));
    expect(partitionsSeen[2]).toBe(placeOf('/projects/alpha'));
    expect(partitionsSeen[0]).not.toBe(partitionsSeen[1]);
    live.close();
  });

  it('samePath normalizes slashes and Windows drive/folder casing so main is never mistaken for a session worktree', () => {
    const { dir } = makeProject();
    expect(samePath(dir, dir.replace(/\\/g, '/'))).toBe(true);
    if (process.platform === 'win32') expect(samePath(dir, dir.toUpperCase())).toBe(true);
    expect(samePath(dir, join(dir, 'sub'))).toBe(false);
  });
});

describe('rejected QuickVersion worktree auto-cleanup', () => {
  it('automatically removes rejected quick-version worktrees and branches after picking a winner, without touching main', async () => {
    const dir = temp(), file = join(dir, 'starts.json'), talks = new Map<string, Talked>(), stopped: string[] = [];
    const first: First = {
      make: async (s, nth, asked) => {
        const session = `${nth}aaaaaaa-s`, at = await makeFolder(s.path!, session, undefined, true);
        mkdirSync(join(at.folder, 'node_modules', 'big'), { recursive: true });
        writeFileSync(join(at.folder, 'node_modules', 'big', 'index.js'), 'x');
        writeFileSync(join(at.folder, 'app.js'), `// version ${nth}\n`);
        talks.set(session, { said: [asked ? `${s.words}\n\n${asked}` : s.words], told: 'Ready.' });
        return { session, ...at };
      },
      talked: async (id) => talks.get(id) ?? { said: [], told: '' },
      busy: () => false,
      judge: async (_f, t) => toFound({ base: 'good', because: 'Clean.', points: [] }, t.said),
      over: async (all) => { stopped.push(...all); },
      packages: async () => undefined,
    };
    const all = new Starts(file, { think: practiceThinker(0), maker: practiceMaker(), first, place: async () => undefined, made: () => undefined, changed: () => undefined, draw: {} as never });
    const id = all.quick('A dinner planner app', dir);
    await vi.waitFor(() => { expect(all.get(id).quick!.versions).toHaveLength(1); expect(all.get(id).doing).toBeUndefined(); }, { timeout: 30_000 });
    await all.another(id, 'Simpler layout');
    await all.another(id, 'Dark theme');
    const [v1, v2, v3] = all.get(id).quick!.versions;
    expect([existsSync(v1!.folder), existsSync(v2!.folder), existsSync(v3!.folder)]).toEqual([true, true, true]);

    await all.buildOn(id, v2!.session);
    await all.goOn(id);
    const projectPath = all.get(id).path!;
    expect(stopped).toEqual([v1!.session, v2!.session, v3!.session]);
    expect(existsSync(v1!.folder)).toBe(false);
    expect(existsSync(v3!.folder)).toBe(false);
    expect(git(projectPath, 'branch', '--list', v1!.topic)).toBe('');
    expect(git(projectPath, 'branch', '--list', v3!.topic)).toBe('');
    expect(readFileSync(join(projectPath, 'app.js'), 'utf8')).toContain('version 2');
  });
});

describe('default data isolation for session previews', () => {
  it('engine/live.ts delegates default data isolation to session-live.mjs without forcing --copy-data (preserving .env DATA_DIR and idle --rest)', async () => {
    const { dir } = makeProject();
    const program = join(temp(), 'stub.mjs');
    writeFileSync(program, 'console.error(process.argv.slice(2).join(" ")); process.exit(1);');

    expect(shouldIsolateData(dir)).toBe(false);
    expect(await serve(dir, 'feat', program)).toEqual({ why: 'session --serve feat --no-ui-loop' });

    mkdirSync(join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'data', 'db.json'), '{"seed":1}');
    expect(shouldIsolateData(dir)).toBe(true);
    // serve() does not force explicit --copy-data so session-live.mjs auto-copies without setting dev.apart or overriding session .env
    expect(await serve(dir, 'feat', program)).toEqual({ why: 'session --serve feat --no-ui-loop' });

    // Explicit DATA_DIR in session.env disables shouldIsolateData
    writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ session: { env: { DATA_DIR: '{main}/data' } } }));
    expect(shouldIsolateData(dir)).toBe(false);
  });

  it('Workshop isolates DATA_DIR into a temp copy for worktree previews and cleans it up on stop', async () => {
    const { dir } = makeProject();
    mkdirSync(join(dir, 'data'), { recursive: true });
    writeFileSync(join(dir, 'data', 'db.json'), '{"hello":"world"}');
    const { folder } = await makeFolder(dir, 'abcd1234');
    const prep = preparePreviewData(folder);
    expect(prep.env.DATA_DIR).toBeTruthy();
    expect(resolve(prep.env.DATA_DIR!).toLowerCase()).not.toBe(resolve(join(dir, 'data')).toLowerCase());
    expect(readFileSync(join(prep.env.DATA_DIR!, 'db.json'), 'utf8')).toBe('{"hello":"world"}');
    prep.cleanup();
    expect(existsSync(prep.env.DATA_DIR!)).toBe(false);

    // End-to-end with Workshop spawning a server
    writeFileSync(join(folder, 'server.mjs'), `import { createServer } from 'node:http'; createServer((_q, a) => a.end(process.env.DATA_DIR || 'none')).listen(Number(process.env.PORT), '127.0.0.1');`);
    const shop = new Workshop(() => process.env, 8000);
    try {
      const started = await shop.start('s1', folder, { command: 'node server.mjs' }) as { url: string };
      expect(started.url).toBeTruthy();
      const got = await (await fetch(started.url)).text();
      expect(got).not.toBe('none');
      expect(readFileSync(join(got, 'db.json'), 'utf8')).toBe('{"hello":"world"}');
      shop.stop('s1');
      await vi.waitFor(() => expect(existsSync(got)).toBe(false), { timeout: 5000 });
    } finally {
      shop.stopAll();
    }
  });
});

describe('per-session cache cleanup, Electron discard IPC, and Served quit cleanup', () => {
  it('cleans cairvio-pointed/<id>, seen/<id>, and used/<id> without touching other sessions', async () => {
    const data = temp(), tmp = temp();
    for (const id of ['sess-a', 'sess-b']) {
      for (const d of sessionCacheDirs(id, { data, temp: tmp })) {
        mkdirSync(d, { recursive: true });
        writeFileSync(join(d, 'file.txt'), id);
      }
    }
    await cleanSessionCaches('sess-a', { data, temp: tmp });
    for (const d of sessionCacheDirs('sess-a', { data, temp: tmp })) expect(existsSync(d)).toBe(false);
    for (const d of sessionCacheDirs('sess-b', { data, temp: tmp })) expect(existsSync(join(d, 'file.txt'))).toBe(true);
  });

  it('discard IPC refuses dirty/unmerged sessions until sure=true, then cleans worktree, branch, caches, and store', async () => {
    const { dir } = makeProject();
    const { folder, topic } = await makeFolder(dir, 'cafe0001');
    writeFileSync(join(folder, 'draft.txt'), 'uncommitted');
    const data = temp(), tmp = temp(), store = new Store(join(data, 'cairvio.json'));
    store.addProject(dir);
    const info: SessionInfo = { id: 'cafe0001', project: dir, title: 'Draft', state: 'quiet', stages: [], updated: 1, closed: 1, beside: { folder, topic } };
    store.addSession(info);
    for (const d of sessionCacheDirs(info.id, { data, temp: tmp })) { mkdirSync(d, { recursive: true }); writeFileSync(join(d, 'a.txt'), '1'); }

    const handlers = new Map<string, (...a: unknown[]) => unknown>(), stopped: string[] = [];
    handleDiscard((name, run) => { handlers.set(name, run as never); }, {
      sessions: () => store.sessions,
      topicOf: () => topic,
      stop: async (id) => { stopped.push(id); },
      remove: (id) => store.removeSession(id),
      data, temp: tmp,
    });
    const discard = handlers.get('discard') as (id: string, sure?: boolean) => Promise<{ discarded: boolean; loose?: string[] }>;

    // Without sure: refuses and leaves everything intact
    const first = await discard(info.id, false);
    expect(first).toMatchObject({ discarded: false, hasChanges: true, loose: ['draft.txt'] });
    expect(existsSync(folder)).toBe(true);
    expect(store.sessions.some((s) => s.id === info.id)).toBe(true);
    expect(stopped).toEqual([]);

    // With sure=true: stops, removes worktree & branch, cleans caches, removes from store, preserves main/node_modules
    const second = await discard(info.id, true);
    expect(second).toEqual({ discarded: true });
    expect(stopped).toEqual([info.id]);
    expect(existsSync(folder)).toBe(false);
    expect(git(dir, 'branch', '--list', topic)).toBe('');
    expect(store.sessions.some((s) => s.id === info.id)).toBe(false);
    for (const d of sessionCacheDirs(info.id, { data, temp: tmp })) expect(existsSync(d)).toBe(false);
    expect(existsSync(join(dir, 'node_modules', 'pkg', 'index.js'))).toBe(true);

    // Direct helper check on missing worktree is a safe no-op
    expect((await inspectSessionDiscard(dir, folder, topic)).hasChanges).toBe(false);
    await discardSessionWorktree(dir, folder, topic);
  });

  it('rejects foreign-repo worktrees and git submodules in isWorktreeFolder, discardSessionWorktree, and dropVersion', async () => {
    const projA = makeProject();
    const projB = makeProject();
    const foreignWt = await makeFolder(projB.dir, 'bbbb1111');
    writeFileSync(join(foreignWt.folder, 'important.txt'), 'do not delete');

    // Foreign worktree belongs to projB, NOT projA
    expect(isWorktreeFolder(projB.dir, foreignWt.folder)).toBe(true);
    expect(isWorktreeFolder(projA.dir, foreignWt.folder)).toBe(false);

    // Passing projB's worktree to projA's discard/drop MUST leave it completely untouched
    await discardSessionWorktree(projA.dir, foreignWt.folder, foreignWt.topic);
    await dropVersion(projA.dir, foreignWt);
    expect(existsSync(join(foreignWt.folder, 'important.txt'))).toBe(true);
    expect(git(projB.dir, 'branch', '--list', foreignWt.topic)).toBeTruthy();

    // A git submodule (.git file pointing into .git/modules/sub) is never mistaken for a worktree
    const subDir = join(projA.dir, 'sub');
    mkdirSync(join(projA.dir, '.git', 'modules', 'sub'), { recursive: true });
    mkdirSync(subDir, { recursive: true });
    writeFileSync(join(subDir, '.git'), 'gitdir: ../.git/modules/sub\n');
    expect(mainRepoOfWorktree(subDir)).toBeNull();
    expect(isWorktreeFolder(projA.dir, subDir)).toBe(false);
  });

  it('filters staged rename entries cleanly in inspectSessionDiscard and keeps shared non-beside topic worktrees on discard', async () => {
    const { dir } = makeProject();
    const { folder, topic } = await makeFolder(dir, 'cafe0002');
    git(folder, 'mv', 'index.js', 'renamed.js');
    const look = await inspectSessionDiscard(dir, folder, topic);
    expect(look.loose).toEqual(['renamed.js']);

    // Two non-beside sessions sharing the same topic: discarding one must keep the worktree for the other
    const data = temp(), tmp = temp(), store = new Store(join(data, 'cairvio.json'));
    store.addProject(dir);
    store.addSession({ id: 's-one', project: dir, title: 'One', state: 'quiet', stages: [], updated: 1, closed: 1 });
    store.addSession({ id: 's-two', project: dir, title: 'Two', state: 'quiet', stages: [], updated: 2 });
    const handlers = new Map<string, (...a: unknown[]) => unknown>();
    handleDiscard((name, run) => { handlers.set(name, run as never); }, {
      sessions: () => store.sessions,
      topicOf: () => topic,
      stop: async () => undefined,
      remove: (id) => store.removeSession(id),
      data, temp: tmp,
    });
    const discard = handlers.get('discard') as (id: string, sure?: boolean) => Promise<{ discarded: boolean }>;
    expect(await discard('s-one', true)).toEqual({ discarded: true });
    expect(existsSync(folder)).toBe(true);
  });

  it('Served.stopAll stops listening dev servers on quit while skipping sessions marked keepRunning', async () => {
    const root = temp(), main = join(root, 'shop');
    mkdirSync(main);
    git(main, 'init', '-q', '-b', 'main');
    git(main, 'commit', '-q', '--allow-empty', '-m', 'x');
    for (const [t, p] of [['a', 8810], ['b', 8811]] as const) {
      git(main, 'worktree', 'add', '-q', '-b', t, `${main}-${t}`);
      mkdirSync(join(`${main}-${t}`, '.cairvio'));
      writeFileSync(join(`${main}-${t}`, '.env'), `PORT=${p}\n`);
    }
    const rested: { topic: string; force?: boolean }[] = [];
    const served = new Served({
      works: (): Work[] => [
        { id: 's-a', project: main, topic: 'a' },
        { id: 's-b', project: main, topic: 'b', keepRunning: true },
      ],
      needed: () => false,
      connected: async () => false,
      listens: async () => true,
      gone: () => undefined,
      rest: async (_p, topic, force) => { rested.push({ topic, force }); return `The dev server of ${topic} rests.`; },
    }, 0);
    await served.stopAll();
    expect(rested).toEqual([{ topic: 'a', force: true }]);
  });
});

describe('custom worktreesDir in Workshop with sibling backwards compatibility', () => {
  it('places new worktrees in configured session.worktreesDir while existing sibling worktrees remain usable', async () => {
    const { root, dir } = makeProject();
    // Create a sibling worktree before setting worktreesDir
    const legacy = await makeFolder(dir, '11111111');
    expect(resolve(join(legacy.folder, '..')).toLowerCase()).toBe(resolve(root).toLowerCase());

    const customDir = join(root, 'custom-wt');
    writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ session: { worktreesDir: customDir } }));
    expect(resolve(worktreeBase(dir)).toLowerCase()).toBe(resolve(customDir).toLowerCase());

    const managed = await makeFolder(dir, '22222222');
    expect(resolve(join(managed.folder, '..')).toLowerCase()).toBe(resolve(customDir).toLowerCase());
    expect(basename(managed.folder)).toBe('shop-live-22222222');
    expect(existsSync(legacy.folder)).toBe(true);
    expect(existsSync(managed.folder)).toBe(true);
  });
});
