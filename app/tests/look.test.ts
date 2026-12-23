import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from 'node:fs';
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
const { Workshop } = await import('../src/engine/workshop');

vi.setConfig({ testTimeout: 60_000 });
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir });
const put = (dir: string, path: string, text: string) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
const none = new AbortController().signal, nothing = { known: [], shot: 0 };
const ends: (() => void)[] = [];
afterEach(() => { for (const end of ends.splice(0)) end(); calls.length = 0; slow = 0; differ = 999; handed = undefined; fast = false; vi.restoreAllMocks(); });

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
  const { see } = handleSeen({ shop, keep: join(root, 'keep'), notes: join(root, 'notes'), program: '', live: () => null, handed: () => handed, settled: async () => undefined, cairvio: () => false, isGame: async () => true, mayChange: (p) => p });
  const info: SessionInfo = { id: 's1', project: dir, title: 'T', state: 'quiet', stages: [], updated: 0 };
  const speak = async (topic?: string) => { see.before(info, { topic }); await rest(700); };
  return { dir, shop, see, info, speak };
}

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
    const ran = spawn(process.execPath, ['server.mjs'], { cwd: dir, env: { ...process.env, PORT: String(port) } });
    ends.push(() => ran.kill());
    await rest(600); await speak(); put(dir, 'src/page.js', 'NEW');
    expect(await see.after(info, nothing, none)).toBeNull();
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
    await speak(); put(dir, 'src/page.js', 'TWO');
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
