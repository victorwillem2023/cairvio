import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bringIn, canShow, isHot, isServed, savedSince, Settling, type OpenPage, type OpenServer } from '../src/engine/fresh';
import { empty, applyLine, type Running } from '../src/engine/timeline';
import { standsStill, Workshop } from '../src/engine/workshop';

const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd, stdio: 'ignore' });
/** A project with files saved at these moments. */
function project(files: Record<string, number>, dev = 'node server.mjs') {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-fresh-'));
  const all = { 'package.json': 1, '.gitignore': 1, ...files };
  for (const [path, at] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), path === 'package.json' ? JSON.stringify({ scripts: { dev } }) : path === '.gitignore' ? 'dist/\n' : 'x');
    utimesSync(join(dir, path), at, at);
  }
  git(dir, 'init', '-q', '-b', 'main');
  return dir;
}
const sec = (n: number) => n * 1000;

describe('showing what the agent saved', () => {
  const page = (o: { since?: number; held?: boolean; hot?: boolean } = {}) => ({ since: () => sec(o.since ?? 100), held: () => o.held ?? false, takesIn: async () => o.hot ?? false, reload: vi.fn() }) satisfies OpenPage;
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
    const dir = project({ 'a.html': 200, 'b.css': 50, 'dist/a.js': 200, 'README.md': 200 });
    git(dir, 'add', 'a.html');
    expect((await savedSince(dir, sec(100))).map((f) => f.path)).toEqual(['a.html']);
  });
  it('loads a page again that has the old one, once, and not when it already has the new one', async () => {
    const dir = project({ 'a.html': 200 });
    const old = page(), own = page({ since: 201 });
    expect(await bringIn(dir, sec(150), old, server())).toBe('done');
    expect(old.reload).toHaveBeenCalledTimes(1);
    await bringIn(dir, sec(150), own, server());
    expect(own.reload).not.toHaveBeenCalled();
  });
  it('leaves a page with hot reload alone, and its server too', async () => {
    const dir = project({ 'server.mjs': 200 });
    const hot = page({ hot: true }), s = server({ old: true });
    await bringIn(dir, sec(150), hot, s);
    expect(hot.reload).not.toHaveBeenCalled();
    expect(s.again).not.toHaveBeenCalled();
  });
  it('does nothing for a test or a page about the code', async () => {
    const dir = project({ 'tests/a.test.ts': 200, 'docs/a.md': 200 });
    const p = page(), s = server({ old: true });
    await bringIn(dir, sec(150), p, s);
    expect([p.reload, s.again].some((f) => f.mock.calls.length)).toBe(false);
  });
  it('starts the server again only for what it reads itself, or when it ended', async () => {
    const code = server({ old: true }), look = server({ old: true }), gone = server({ ended: true }), p = page();
    await bringIn(project({ 'server.mjs': 200 }), sec(150), p, code);
    expect([code.again.mock.calls.length, p.reload.mock.calls.length]).toEqual([1, 1]);
    await bringIn(project({ 'public/a.js': 200 }), sec(150), page(), look);
    expect([look.again.mock.calls.length, look.quiet.mock.calls.length]).toEqual([0, 1]);
    await bringIn(project({ 'public/a.js': 200 }), sec(150), page({ hot: true }), gone);
    expect(gone.again).toHaveBeenCalledTimes(1);
  });
  it('waits for a page that is closed or in use', async () => {
    const dir = project({ 'a.html': 200 }), used = page({ held: true });
    expect(await bringIn(dir, sec(150), null, server())).toBe('closed');
    expect(await bringIn(dir, sec(150), used, server())).toBe('later');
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
    for (const dev of ['node server.js', 'PORT=3000 node server.js', 'cross-env A=1 tsx src/a.ts', 'npm run build && node dist/a.js', 'python app.py']) expect(standsStill(project({}, dev), { command: 'npm run dev' }), dev).toBe(true);
    for (const dev of ['vite', 'next dev', 'node --watch server.js', 'tsx watch a.ts', 'nodemon a.js', 'concurrently "vite" "node a.js"']) expect(standsStill(project({}, dev), { command: 'npm run dev' }), dev).toBe(false);
    expect(standsStill('/nowhere', { command: 'node a.mjs' })).toBe(true);
  });
  it('starts again at the same address with the new code, also after it ended', async () => {
    const dir = project({}), way = { command: 'node server.mjs' };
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
    expect([shop.ended('s'), shop.said('s').includes('SyntaxError')]).toEqual([true, true]);
    say('three');
    await shop.again('s', dir, way);
    expect(await read()).toBe('three');
    shop.stop('s');
    await shop.again('s', dir, way);
    expect(shop.url('s')).toBeNull();
  });
});
