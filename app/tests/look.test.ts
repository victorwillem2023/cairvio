import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionInfo } from '../src/shared/types';

/** What the hidden window would have shown. */
const calls: string[] = [];
let slow = 0, differ = 999, handed: string | undefined, fast = false;
vi.mock('electron', () => ({ nativeImage: { createFromPath: () => ({ isEmpty: () => false }) } }));
vi.mock('../src/main/beside', () => ({ canLook: () => true }));
vi.mock('../src/main/shoot', () => ({
  SIZE: {}, small: (x: unknown) => x, differs: () => differ, clipSheet: (f: unknown[]) => f[0],
  unseen: async (_p: string, url: string) => { calls.push(await (await fetch(url)).text()); await new Promise((r) => setTimeout(r, slow)); const shot = { toJPEG: () => Buffer.from('x') }; return { url, title: '', errors: [], shot, frames: [shot], away: false }; },
}));
const { handleSeen } = await import('../src/main/seen');
const { pageOn, Workshop } = await import('../src/engine/workshop');
const { launchedIn, runsIn, startedIn, whose } = await import('../src/engine/whose');
const { freePort } = await import('../src/engine/ports');

vi.setConfig({ testTimeout: 60_000 });
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir });
const put = (dir: string, path: string, text: string) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** So long the first look at the files may take before something changes. Git is slow to start on Windows. */
const READS = process.platform === 'win32' ? 2000 : 700;
const none = new AbortController().signal, nothing = { known: [], shot: 0 };
const ends: (() => void)[] = [];
let waking: Promise<unknown> | undefined;
afterEach(() => { for (const end of ends.splice(0)) end(); calls.length = 0; slow = 0; differ = 999; handed = undefined; waking = undefined; fast = false; vi.restoreAllMocks(); });

/** A small app that shows its folder and its text, read again for each page, or once at its start. */
function app(watches = true) {
  const root = mkdtempSync(join(tmpdir(), 'cairvio-test-')), dir = join(root, 'p');
  const read = "readFileSync('src/page.js', 'utf8')";
  put(dir, 'server.mjs', `import { createServer } from 'http'; import { readFileSync } from 'fs'; const once = ${read}; createServer((q, r) => r.end(process.cwd() + ' ' + ${watches ? read : 'once'})).listen(process.env.PORT, '127.0.0.1');`);
  put(dir, 'package.json', JSON.stringify({ scripts: { dev: watches ? 'nodemon server.mjs || node --watch server.mjs' : 'node server.mjs' } }));
  put(dir, 'src/page.js', 'OLD'); put(dir, 'src/a.css', 'a{}');
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'one');
  const shop = new Workshop(() => process.env);
  ends.push(() => shop.stopAll());
  const { see } = handleSeen({ shop, keep: join(root, 'keep'), notes: join(root, 'notes'), live: () => null, handed: () => handed, settled: async () => undefined, waking: () => waking, isGame: async () => true, mayChange: (p) => p });
  const info: SessionInfo = { id: 's1', project: dir, title: 'T', state: 'quiet', stages: [], updated: 0 };
  const speak = async (topic?: string) => { see.before(info, { topic }); await rest(READS); };
  return { dir, shop, see, info, speak };
}

/** Another project's app, running already. */
async function other(from?: string, at = 0) {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-test-')), port = at || await freePort('127.0.0.1');
  // a project of its own; one that runs from elsewhere says nothing about where
  if (!from) mkdirSync(join(dir, '.git'));
  put(dir, 'server.mjs', "import { createServer } from 'http'; createServer((q, r) => r.end('OTHER PROJECT PRIVATE')).listen(process.env.PORT, '127.0.0.1');");
  const ran = spawn(process.execPath, [join(dir, 'server.mjs')], { cwd: from ?? dir, env: { ...process.env, PORT: String(port) } });
  ends.push(() => ran.kill());
  const url = `http://127.0.0.1:${port}/`;
  await vi.waitFor(async () => { await fetch(url); }, { timeout: 5000 });
  return { dir, port, url };
}

it('an app that slept is pictured as it was, once it is back', async () => {
  const { dir, shop, see, info } = app();
  info.beside = { folder: dir } as NonNullable<SessionInfo['beside']>;
  waking = shop.start('s1', dir, { command: 'npm run dev' });
  see.before(info, {});
  await vi.waitFor(() => expect(calls).toEqual([expect.stringContaining('p OLD')]), { timeout: 10_000 });
});

describe('another project on the same port', () => {
  const way = { command: 'npm run dev' };
  it('is never in the picture: the port of the session folder', async () => {
    const { dir, see, info, speak } = app(), o = await other();
    git(dir, 'worktree', 'add', '-q', '-b', 'city', `${dir}-city`);
    put(`${dir}-city`, '.env', `PORT=${o.port}\n`);
    await speak('city'); put(`${dir}-city`, 'src/page.js', 'MINE');
    expect(await see.after(info, { ...nothing, topic: 'city' }, none)).not.toBeNull();
    expect(calls).toEqual([expect.stringContaining('p-city MINE')]);
  });

  it('is never in the picture: the port in .env of the main folder', async () => {
    const { dir, shop, see, info, speak } = app(), o = await other();
    mkdirSync(join(dir, '.cairvio')); put(dir, '.env', `PORT=${o.port}\n`);
    await speak(); put(dir, 'src/page.js', 'MINE');
    expect(await see.after(info, nothing, none)).not.toBeNull();
    expect(calls).toEqual([expect.stringContaining('p MINE')]);
    // nor in a talk, that does use the port of its folder
    const got = await shop.start('talk', dir, way);
    expect('url' in got && await (await fetch(got.url)).text()).toContain('p MINE');
  });

  it('is never in the picture: an address that was handed over before', async () => {
    const { dir, see, info } = app(), o = await other();
    see.before(info, { url: o.url }); await rest(READS); put(dir, 'src/page.js', 'MINE');
    expect(await see.after(info, { ...nothing, url: o.url }, none)).not.toBeNull();
    expect(calls).toEqual([expect.stringContaining('p MINE')]);
  });

  it('leaves the port of the folder free, and lets a talk use what runs there from this folder', async () => {
    const { dir, shop, see, info, speak } = app(), o = await other();
    expect([await runsIn(o.url, o.dir), await runsIn(o.url, dir), await runsIn('http://127.0.0.1:9/', dir)]).toEqual([true, false, false]);
    // Windows only knows how it was started, so the folder is in the command
    const own = await shop.start('first', dir, { command: `node --watch "${join(dir, 'server.mjs')}"` });
    if (!('url' in own)) throw Error(own.why);
    mkdirSync(join(dir, '.cairvio')); put(dir, '.env', `PORT=${new URL(own.url).port}\n`);
    const talk = await shop.start('talk', dir, way);
    expect(new URL((talk as { url: string }).url).port).toBe(new URL(own.url).port);
    shop.stop('first'); await rest(500);
    await speak(); put(dir, 'src/a.css', 'a{color:red}'); await see.after(info, nothing, none);
    expect(shop.url(`s1 ${dir}`)).toContain('http');
    expect(new URL(shop.url(`s1 ${dir}`)!).port).not.toBe(new URL(own.url).port);
  });

  it('does not open for the person either, and their page opens in the copy of this app', async () => {
    const { dir, shop } = app(), o = await other(), dead = 'http://127.0.0.1:9/';
    expect(await shop.find('s', dir, [null, dead])).toMatchObject({ url: null, other: false, unknown: false });
    expect(await shop.find('s', dir, [`${o.url}list`, dead], { handed: [`${o.url}list`] })).toMatchObject({ url: null, other: true, unknown: false });
    const { url } = await shop.start('s', dir, way) as { url: string };
    expect(await shop.find('s', dir, [`${o.url}list`, shop.url('s')])).toMatchObject({ url, sure: true, other: true });
    expect(await shop.find('s', dir, [`${url}list`, o.url])).toMatchObject({ url: `${url}list`, sure: true, other: false });
    expect(pageOn('http://127.0.0.1:5/', 'http://localhost:7//q.example/list?a=1#b')).toBe('http://127.0.0.1:5//q.example/list?a=1#b');
  });

  it('is never in the picture: an address that the started app prints but does not have', async () => {
    const o = await other(), serves = "createServer((q, r) => r.end('p ' + readFileSync('src/page.js', 'utf8')))", head = "import { createServer } from 'http'; import { readFileSync } from 'fs';";
    // it only talks to that one
    const talks = app();
    put(talks.dir, 'server.mjs', `${head} console.log('API: ${o.url}'); setTimeout(() => ${serves}.listen(process.env.PORT, '127.0.0.1'), 800);`);
    await talks.speak(); put(talks.dir, 'src/page.js', 'MINE');
    expect(await talks.see.after(talks.info, nothing, none)).not.toBeNull();
    expect(calls).toEqual(['p MINE']);
    // a port of its own that is taken, and a watcher that stays when the app fell over
    const fixed = app(), shop = new Workshop(() => process.env, 4000);
    ends.push(() => shop.stopAll());
    put(fixed.dir, 'server.mjs', `${head} console.log('${o.url}'); ${serves}.listen(${o.port}, '127.0.0.1');`);
    const start = () => shop.start('s', fixed.dir, { command: 'node --watch server.mjs' }, true);
    expect(await start()).toHaveProperty('why');
    // once the port is free, it is the app's own
    ends.shift()!();
    await vi.waitFor(async () => { await expect(fetch(o.url)).rejects.toThrow(); }, { timeout: 5000 });
    expect(await start()).toEqual({ url: o.url });
    expect(await shop.holds('s', o.url, fixed.dir)).toBe(true);
  });

  it('opens for the person when nobody can tell whose it is, but only where the agent handed it over, and gives the agent no picture', async () => {
    const { dir, shop, see, info, speak } = app(), o = await other('/');
    expect(await whose(o.url, dir)).toBe('unknown');
    expect(await shop.find('s', dir, [o.url])).toEqual({ url: null, sure: false, other: false, unknown: true });
    expect(await shop.find('s', dir, [o.url], { handed: [o.url] })).toEqual({ url: o.url, sure: false, other: false, unknown: false });
    await speak(); put(dir, 'src/page.js', 'MINE');
    expect(await see.after(info, { ...nothing, url: o.url }, none)).not.toBeNull();
    expect(calls).toEqual([expect.stringContaining('p MINE')]);
  });

  it('is never opened when it takes the port of this folder while the app starts', async () => {
    const { dir, shop } = app(), s = createServer().listen(0, '127.0.0.1');
    const port = await new Promise<number>((r) => { s.on('listening', () => r((s.address() as { port: number }).port)); });
    await new Promise((r) => { s.close(r); });
    mkdirSync(join(dir, '.cairvio')); put(dir, '.env', `PORT=${port}\n`);
    put(dir, 'slow.mjs', "setTimeout(() => import('./server.mjs'), 2500);");
    for (const command of ['node slow.mjs', 'node --watch slow.mjs']) {
      const starting = shop.start('s', dir, { command });
      await rest(READS);
      const o = await other(undefined, port), got = await starting as { url: string };
      expect(got.url).not.toBe(o.url);
      expect(await (await fetch(got.url)).text()).toContain('p OLD');
      shop.stop('s'); ends.pop()!(); await rest(400);
    }
  });

  it('knows a folder with letters of any language', async () => {
    const o = await other(), dir = join(o.dir, 'René 日本');
    // Windows only knows the command, so the folder has to be in it
    put(dir, 'server.mjs', readFileSync(join(o.dir, 'server.mjs'), 'utf8'));
    const s = createServer().listen(0, '127.0.0.1'), port = await new Promise<number>((r) => { s.on('listening', () => r((s.address() as { port: number }).port)); });
    await new Promise((r) => { s.close(r); });
    const ran = spawn(process.execPath, [join(dir, 'server.mjs')], { cwd: dir, env: { ...process.env, LC_ALL: 'C', PORT: String(port) } });
    ends.push(() => ran.kill());
    await vi.waitFor(async () => { await fetch(`http://127.0.0.1:${port}/`); }, { timeout: 5000 });
    expect(await runsIn(`http://127.0.0.1:${port}/`, dir)).toBe(true);
  });

  it('is not the app of practice, that answers from Cairvio itself', async () => {
    const { dir } = app(), s = createServer().listen(0, '127.0.0.1');
    ends.push(() => { s.close(); });
    const port = await new Promise<number>((r) => { s.on('listening', () => r((s.address() as { port: number }).port)); });
    expect([await runsIn(`http://127.0.0.1:${port}/`, dir, { inside: true }), await runsIn(`http://127.0.0.1:${port}/`, dir)]).toEqual([true, false]);
  });

  it('is told apart on Windows by how it was started', () => {
    const top = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-test-'))), [main, side, else_] = ['p', 'p-city', 'q'].map((n) => join(top, n)) as [string, string, string];
    for (const d of [main, side, else_]) { mkdirSync(join(d, '.git'), { recursive: true }); put(d, 'src/server.js', ''); }
    put(main, 'node_modules/tsx/cli.mjs', ''); symlinkSync(join(main, 'node_modules'), join(side, 'node_modules'), 'junction');
    const one = (command: string, runner = '"node.exe" npm-cli.js run dev', name = 'node.exe') => [{ pid: 3, above: 2, name, command }, { pid: 2, above: 1, name: 'node.exe', command: runner }, { pid: 1, above: 0, name: 'explorer.exe', command: `"${main}"` }];
    const says = (all: ReturnType<typeof one>) => [main, side, else_].map((d) => startedIn(3, all, d));
    expect(says(one(`node "${join(main, 'src/server.js')}"`))).toEqual(['mine', 'other', 'other']);
    expect(says(one(`node "${join(else_, 'src/server.js')}"`))).toEqual(['other', 'other', 'mine']);
    // ordinary ways to start one that name no folder: nobody can tell, and that is no other project
    for (const [command, name] of [['node server.js'], ['node --watch server.js'], ['python -m http.server', 'python.exe'], ['target\\debug\\app.exe', 'app.exe'], ['"/usr/lib/docker/backend"', 'com.docker.backend.exe']] as const) expect(says(one(command, undefined, name)), command).toEqual(['unknown', 'unknown', 'unknown']);
    expect(says(one('node src/server.js', `cmd /c "${main}"`))).toEqual(['unknown', 'unknown', 'unknown']);
    // Cairvio's own program above it, started from the code of another project
    expect(startedIn(3, [{ pid: 3, above: process.pid, name: 'node.exe', command: `node "${join(main, 'src/server.js')}"` }, { pid: process.pid, above: 1, name: 'node.exe', command: `node "${join(else_, 'src/server.js')}"` }], main)).toBe('mine');
    expect(says(one(`php -S localhost:8000 -t "${main}"`, undefined, 'php.exe'))).toEqual(['mine', 'other', 'other']);
    // a name with a loose %
    expect(says(one(`node file://${main}/100%.js "${join(main, 'src/server.js')}"`))).toEqual(['mine', 'other', 'other']);
    // the packages of the main folder, started from the other one
    expect(says(one(`node --import file://${join(main, 'node_modules/tsx/cli.mjs')} src/server.js`, `node "${join(side, 'node_modules/tsx/cli.mjs')}" src/server.js`))).toEqual(['other', 'mine', 'other']);
    // a part of a bigger project, with the packages of the whole
    put(main, 'apps/web/index.html', '');
    expect(startedIn(3, one(`node "${join(main, 'node_modules/tsx/cli.mjs')}"`), join(main, 'apps/web'))).toBe('unknown');
    // Cairvio's own launcher says the folder
    const launcher = (cwd: string) => `"node.exe" "${main}/workflow/tools/lib/hidden.mjs" "${JSON.stringify({ command: 'npm', args: ['run', 'dev'], cwd, log: 'x', shell: true }).replaceAll('"', '\\"')}"`;
    expect(says(one('node server.js', launcher(side)))).toEqual(['other', 'mine', 'other']);
    expect(launchedIn(launcher('C:\\Users\\René\\p-city'))).toBe('C:\\Users\\René\\p-city');
  });
});

describe('where a picture comes from', () => {
  it('shows the folder the work is in, also when that began later', async () => {
    const { dir, see, info, speak } = app();
    await speak(); put(dir, 'src/page.js', 'IN MAIN');
    expect(await see.after(info, nothing, none)).toMatchObject({ seen: { page: '/', frames: 1 } });
    expect(calls.at(-1)).toContain('IN MAIN');
    git(dir, 'stash', '-q');
    git(dir, 'worktree', 'add', '-q', '-b', 'big', `${dir}-big`);
    await speak(); put(`${dir}-big`, 'src/page.js', 'IN ITS OWN');
    expect(await see.after(info, { ...nothing, topic: 'big' }, none)).not.toBeNull();
    expect(calls.at(-1)).toContain('p-big IN ITS OWN');
  });

  it('never shows old code: it starts its own again, and leaves one alone that ran already', async () => {
    const mine = app(false);
    await mine.speak(); put(mine.dir, 'src/page.js', 'ONE'); await mine.see.after(mine.info, nothing, none);
    await mine.speak(); put(mine.dir, 'src/page.js', 'TWO'); await mine.see.after(mine.info, nothing, none);
    expect(calls.at(-1)).toContain('TWO');
    const { dir, see, info, speak } = app(false);
    const s = createServer().listen(0), port = await new Promise<number>((r) => { s.on('listening', () => r((s.address() as { port: number }).port)); });
    await new Promise((r) => { s.close(r); });
    mkdirSync(join(dir, '.cairvio')); put(dir, '.env', `PORT=${port}\n`);
    const ran = spawn(process.execPath, [join(dir, 'server.mjs')], { cwd: dir, env: { ...process.env, PORT: String(port) } });
    ends.push(() => ran.kill());
    await rest(600); await speak(); put(dir, 'src/page.js', 'NEW');
    expect(await see.after(info, { ...nothing, url: `http://127.0.0.1:${port}/` }, none)).toBeNull();
  });

  it('keeps a change new until it has a picture, also after a stop', async () => {
    const { dir, see, info, speak } = app();
    await speak(); put(dir, 'src/a.css', 'a{color:red}');
    const stop = new AbortController(); slow = 1500;
    const first = see.after(info, nothing, stop.signal);
    await rest(300); stop.abort();
    expect(await first).toBeNull();
    slow = 0; await speak();
    expect(await see.after(info, nothing, none)).not.toBeNull();
    await speak();
    expect(await see.after(info, nothing, none)).toBeNull();
  });

  it('compares with how it was before a change whose picture was stopped', async () => {
    const { dir, see, info, speak } = app();
    await speak(); put(dir, 'src/page.js', 'ONE'); await see.after(info, nothing, none);
    // how it was then, kept before the change
    const keep = join(dirname(dir), 'keep', 's1'), before = readdirSync(keep);
    await speak(); await vi.waitFor(() => expect(readdirSync(keep).some((d) => !before.includes(d) && existsSync(join(keep, d, '0.jpg')))).toBe(true), { timeout: 15_000 }); await rest(50);
    put(dir, 'src/page.js', 'TWO');
    const stop = new AbortController(); slow = 1000;
    const first = see.after(info, nothing, stop.signal);
    await rest(300); stop.abort(); await first; await rest(1000);
    slow = 0; const seen = calls.length;
    await speak();
    expect(calls).toHaveLength(seen);
    expect(await see.after(info, nothing, none)).toMatchObject({ same: false, seen: { was: expect.any(String) } });
  });

  it('forgets a stopped picture when the change is gone, so what the person edits is not taken for the agent’s', async () => {
    const { dir, see, info, speak } = app();
    await speak(); put(dir, 'src/a.css', 'a{color:red}');
    const stop = new AbortController(); slow = 1000;
    const first = see.after(info, nothing, stop.signal);
    await rest(300); stop.abort(); await first; slow = 0;
    put(dir, 'src/a.css', 'a{}'); await speak();
    expect(await see.after(info, nothing, none)).toBeNull();
    put(dir, 'src/a.css', 'a{color:blue}'); await speak();
    expect(await see.after(info, nothing, none)).toBeNull();
  });

  it('lets go of an app it started, but not of one that was handed over', async () => {
    const real = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((f: () => void, ms?: number) => real(f, fast && ms === 90_000 ? 800 : ms)) as never);
    fast = true;
    const { dir, shop, see, info, speak } = app(), url = () => shop.url(`s1 ${dir}`);
    await speak(); put(dir, 'src/a.css', 'a{color:red}'); await see.after(info, nothing, none);
    handed = url()!;
    expect(handed).toContain('http');
    await rest(2000);
    expect(url()).toBe(handed);
    handed = undefined;
    await rest(1200);
    expect(url()).toBeNull();
  });

  it('takes none when the agent took one itself, and a new screenshot is no change', async () => {
    const { dir, see, info, speak } = app();
    await speak(); put(dir, 'src/a.css', 'a{color:red}'); await rest(30); put(dir, 'shot.png', 'png');
    expect(await see.after(info, { known: [], shot: statSync(join(dir, 'shot.png')).mtimeMs }, none)).toBeNull();
    put(dir, 'shots/after.png', 'png');
    expect(await see.after(info, nothing, none)).toBeNull();
    expect(calls).toEqual([]);
  });
});
