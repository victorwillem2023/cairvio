import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bringIn, canShow, isHot, isServed, savedSince, Settling, type OpenPage, type OpenServer } from '../src/engine/fresh';
import { empty, applyLine, type Running } from '../src/engine/timeline';
import { standsStill, Workshop } from '../src/engine/workshop';

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd, stdio: 'ignore' });
const save = (dir: string, ...files: string[]) => { for (const f of files) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), 'x'); } };
function project(files: string[] = [], dev = 'node server.mjs') {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-fresh-'));
  save(dir, ...files);
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { dev } }));
  writeFileSync(join(dir, '.gitignore'), 'dist/\n');
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'a');
  return dir;
}
/** Now, clearly after what was saved before. */
const later = async () => { await new Promise((r) => setTimeout(r, 200)); return Date.now(); };
/** A project where the agent did this, and since when. */
async function after(files: string[], did: (dir: string) => void) { const dir = project(files), from = await later(); did(dir); return [dir, from] as const; }

describe('showing what the agent saved', () => {
  const page = (o: { since?: number; held?: boolean; hot?: boolean } = {}) => ({ since: () => o.since ?? 0, held: () => o.held ?? false, takesIn: async () => o.hot ?? false, reload: vi.fn() }) satisfies OpenPage;
  const server = (o: { ended?: boolean; old?: boolean } = {}) => ({ ended: () => o.ended ?? false, old: () => o.old ?? false, again: vi.fn(async () => undefined), quiet: vi.fn(async () => undefined) }) satisfies OpenServer;

  it('knows what a page can show, and what only a server reads', () => {
    for (const p of ['public/index.html', 'src/a.ts', 'content/hello.md', 'styles.css', 'public/docs/a.html', 'data.json']) expect(canShow(p), p).toBe(true);
    for (const p of ['tests/a.test.ts', 'src/a.test.ts', 'docs/plan.md', 'README.md', '.github/x.yml', '.gitignore', 'app.log', 'shop.sqlite-wal']) expect(canShow(p), p).toBe(false);
    expect(['server.js', 'src/api.ts', 'data.json'].every(isServed)).toBe(true);
    expect(['public/app.js', 'views/a.html'].some(isServed)).toBe(false);
  });
  it('knows a page that takes in changes by itself by what it asks for', () => {
    for (const url of ['http://localhost:5173/@vite/client', 'ws://127.0.0.1:3000/_next/webpack-hmr?id=1', 'http://127.0.0.1:1/__webpack_hmr', 'http://127.0.0.1:3000/_bun/client/a.js']) expect(isHot(url), url).toBe(true);
    for (const url of ['ws://127.0.0.1:3000/chat', 'http://127.0.0.1:3000/app.js', 'ws://127.0.0.1:3000/ws']) expect(isHot(url), url).toBe(false);
  });
  it('finds what was saved since, in Git or not, and leaves out what Git ignores', async () => {
    const [dir, from] = await after(['a.html', 'b.css'], (d) => save(d, 'a.html', 'c.html', 'dist/a.js', 'README.md'));
    expect((await savedSince(dir, from)).map((f) => f.path).sort()).toEqual(['a.html', 'c.html']);
  });
  it('sees a file that got another name, and one that is gone, also when that is committed by now', async () => {
    const [dir, from] = await after(['a.html', 'b.css', 'views/c.html', 'd.html'], (d) => {
      renameSync(join(d, 'a.html'), join(d, 'new.html'));
      rmSync(join(d, 'b.css'));
      renameSync(join(d, 'views'), join(d, 'pages'));
      git(d, 'rm', '-q', 'd.html'); git(d, 'commit', '-qm', 'b');
    });
    const seen = async (since: number) => (await savedSince(dir, since)).map((f) => f.path).sort();
    expect(await seen(from)).toEqual(['a.html', 'b.css', 'd.html', 'new.html', 'views/c.html']);
    // the same again when the page was in use, and not anymore for a later step, whatever else is saved there
    expect(await seen(from)).toContain('b.css');
    const next = await later();
    save(dir, 'notes.db');
    expect(await seen(next)).toEqual([]);
    rmSync(join(dir, 'new.html'));
    expect(await seen(next)).toEqual(['new.html']);
  });
  it('leaves the app alone when it saves what the person made in it, and takes a list that belongs to the project', async () => {
    const [dir, from] = await after(['server.mjs', 'prices.json'], (d) => save(d, 'data/notes.json', 'data/all.csv'));
    const p = page(), s = server({ old: true });
    await bringIn(dir, from, p, s);
    rmSync(join(dir, 'data'), { recursive: true });
    await bringIn(dir, from, p, s);
    expect([p.reload, s.again].some((f) => f.mock.calls.length)).toBe(false);
    save(dir, 'prices.json');
    await bringIn(dir, from, p, s);
    expect([p.reload.mock.calls.length, s.again.mock.calls.length]).toEqual([1, 1]);
  });
  it('loads a page again that has the old one, once, and not when it already has the new one', async () => {
    const [dir, from] = await after(['a.html'], (d) => save(d, 'a.html'));
    const old = page(), own = page({ since: await later() });
    expect(await bringIn(dir, from, old, server())).toBe('done');
    expect(old.reload).toHaveBeenCalledTimes(1);
    await bringIn(dir, from, own, server());
    expect(own.reload).not.toHaveBeenCalled();
  });
  it('leaves a page with hot reload alone, and its server too', async () => {
    const hot = page({ hot: true }), s = server({ old: true });
    await bringIn(...await after([], (d) => save(d, 'server.mjs')), hot, s);
    expect(hot.reload).not.toHaveBeenCalled();
    expect(s.again).not.toHaveBeenCalled();
  });
  it('does nothing for a test or a page about the code', async () => {
    const p = page(), s = server({ old: true });
    await bringIn(...await after([], (d) => save(d, 'tests/a.test.ts', 'docs/a.md')), p, s);
    expect([p.reload, s.again].some((f) => f.mock.calls.length)).toBe(false);
  });
  it('starts the server again only for what it reads itself, or when it ended', async () => {
    const code = server({ old: true }), look = server({ old: true }), gone = server({ ended: true }), p = page();
    await bringIn(...await after([], (d) => save(d, 'server.mjs')), p, code);
    expect([code.again.mock.calls.length, p.reload.mock.calls.length]).toEqual([1, 1]);
    const drawn = await after([], (d) => save(d, 'public/a.js'));
    await bringIn(...drawn, page(), look);
    expect([look.again.mock.calls.length, look.quiet.mock.calls.length]).toEqual([0, 1]);
    await bringIn(...drawn, page({ hot: true }), gone);
    expect(gone.again).toHaveBeenCalledTimes(1);
  });
  it('waits for a page that is closed or in use', async () => {
    const dir = project(['a.html']), used = page({ held: true });
    expect(await bringIn(dir, 0, null, server())).toBe('closed');
    expect(await bringIn(dir, 0, used, server())).toBe('later');
    expect(used.reload).not.toHaveBeenCalled();
  });
});

describe('once the saving settles', () => {
  it('looks once for a row of edits, from the first of them', async () => {
    const look = vi.fn(async () => 'done' as const), s = new Settling(look, 60);
    s.saved('a', 20); s.saved('a', 10); s.saved('a', 30);
    await s.settled('a');
    expect(look.mock.calls).toEqual([['a', 10]]);
  });
  it('keeps what was saved while the app was closed, and nobody waits for that', async () => {
    let open = false;
    const look = vi.fn(async () => (open ? 'done' as const : 'closed' as const)), s = new Settling(look, 20);
    s.opened('a');
    s.saved('a', 10);
    await s.settled('a');
    expect(look).toHaveBeenCalledTimes(1);
    open = true;
    s.opened('a');
    await s.settled('a');
    expect(look.mock.calls).toEqual([['a', 10], ['a', 10]]);
  });
  it('tries again when the page was in use', async () => {
    const look = vi.fn(async () => (look.mock.calls.length > 1 ? 'done' as const : 'later' as const)), s = new Settling(look, 20);
    s.saved('a', 10);
    await s.settled('a');
    expect(look).toHaveBeenCalledTimes(2);
  });
  it('knows when a step began', () => {
    const running: Running = new Map();
    const then = Date.now();
    applyLine(empty(), { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'a' } }] }, parent_tool_use_id: null }, running);
    expect(running.get('t')).toMatchObject({ edits: true });
    expect(running.get('t')!.at).toBeGreaterThanOrEqual(then);
  });
});

describe('an app that reads its code only at the start', () => {
  const shop = new Workshop(() => process.env, 8000);
  afterEach(() => shop.stopAll());
  it('is told apart from one that watches its files', () => {
    for (const dev of ['node server.js', 'PORT=3000 node server.js', 'cross-env A=1 tsx src/a.ts', 'npm run build && node dist/a.js', 'python app.py']) expect(standsStill(project([], dev), { command: 'npm run dev' }), dev).toBe(true);
    for (const dev of ['vite', 'next dev', 'node --watch server.js', 'tsx watch a.ts', 'nodemon a.js', 'concurrently "vite" "node a.js"']) expect(standsStill(project([], dev), { command: 'npm run dev' }), dev).toBe(false);
    expect(standsStill('/nowhere', { command: 'node a.mjs' })).toBe(true);
  });
  it('starts again at the same address with the new code, also after it ended', async () => {
    const dir = project(), way = { command: 'node server.mjs' };
    const say = (what: string) => writeFileSync(join(dir, 'server.mjs'), `import { createServer } from 'node:http'; createServer((q, a) => a.end('${what}')).listen(Number(process.env.PORT), '127.0.0.1');`);
    say('one');
    const first = await shop.start('s', dir, way) as { url: string };
    const read = () => fetch(first.url, { headers: { connection: 'close' } }).then((r) => r.text());
    expect(shop.olderThan('s', Date.now() + 1)).toBe(true);
    say('two');
    await shop.again('s', dir, way);
    expect(shop.url('s')).toBe(first.url);
    expect(await read()).toBe('two');
    writeFileSync(join(dir, 'server.mjs'), 'broken(');
    await shop.again('s', dir, way);
    expect([shop.isOver('s'), shop.said('s').includes('SyntaxError')]).toEqual([true, true]);
    say('three');
    await shop.again('s', dir, way);
    expect(await read()).toBe('three');
    shop.stop('s');
    await shop.again('s', dir, way);
    expect(shop.url('s')).toBeNull();
  });
  it('waits until one with an address of its own, that is slow to stop, is really gone', async () => {
    const dir = project(), way = { command: 'node server.mjs' };
    // the first one takes its time, the second one doesn't stop at all when asked
    const say = (what: string, stop: string) => writeFileSync(join(dir, 'server.mjs'), `import { createServer } from 'node:http'; process.on('SIGTERM', () => { ${stop} });
      createServer((q, a) => a.end('${what}')).listen(${port}, '127.0.0.1', () => console.log('http://127.0.0.1:${port}/'));`);
    const port = 20_000 + (process.pid % 20_000);
    say('one', 'setTimeout(() => process.exit(), 1500)');
    const first = await shop.start('own', dir, way) as { url: string };
    expect(first.url).toBe(`http://127.0.0.1:${port}/`);
    const read = () => fetch(first.url, { headers: { connection: 'close' } }).then((r) => r.text());
    say('two', '');
    await shop.again('own', dir, way);
    expect([await read(), shop.said('own')]).toEqual(['two', expect.not.stringContaining('EADDRINUSE')]);
    say('three', 'process.exit()');
    await shop.again('own', dir, way);
    expect([await read(), shop.said('own')]).toEqual(['three', expect.not.stringContaining('EADDRINUSE')]);
  }, 30_000);
});
