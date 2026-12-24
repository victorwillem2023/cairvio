import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { folderOf, readChanges } from '../src/engine/changes';
import { answers } from '../src/engine/live';
import { withBeside, withoutPointed, withPointed } from '../src/engine/pointed';
import { Session, type AgentQuery, type Tools } from '../src/engine/session';
import { freshen, hasHistory, houseRules, isCairvio, linkPackages, makeFolder, ownPackages, runOnce, saidAddresses, stopRuns, upToDate, wayOf, Workshop } from '../src/engine/workshop';
import { pack, unpack } from '../src/shared/pack';

vi.setConfig({ testTimeout: 30_000 });
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd, stdio: 'ignore' });
const SERVER = `import { createServer } from 'node:http'; createServer((q, a) => a.end('hi')).listen(Number(process.env.PORT), '127.0.0.1', () => console.log('\\x1b[32mLocal:\\x1b[0m http://127.0.0.1:' + process.env.PORT + '/'));`;
function project(pack: object) {
  const dir = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'shop');
  mkdirSync(join(dir, 'node_modules', 'one'), { recursive: true });
  writeFileSync(join(dir, 'node_modules', 'one', 'index.js'), '1');
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pack));
  writeFileSync(join(dir, '.gitignore'), 'node_modules/\n.env\n');
  writeFileSync(join(dir, '.env'), 'KEY=1\n');
  writeFileSync(join(dir, 'server.mjs'), SERVER);
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'a');
  return dir;
}
const shop = new Workshop(() => process.env, 8000);
afterEach(() => shop.stopAll());

describe('a talk beside the open app', () => {
  it('knows how a project shows itself', () => {
    expect(wayOf(project({ scripts: { dev: 'vite' } }))).toEqual({ command: 'npm run dev' });
    expect(wayOf(project({ scripts: { dev: 'x' }, cairvio: { live: 'node a.mjs', build: 'make', made: 'dist/a.exe' } }))).toEqual({ command: 'node a.mjs', build: 'make', made: 'dist/a.exe' });
    expect(wayOf(project({ cairvio: { live: 'x', build: 'make', made: '../a.exe' } }))).toEqual({ command: 'x' });
    expect(wayOf(project({}))).toBeNull();
    // this repo says so itself
    const own = join(import.meta.dirname, '..', '..');
    expect(isCairvio(own)).toBe(true);
    const unzipped = mkdtempSync(join(tmpdir(), 'cairvio-'));
    expect([hasHistory(project({})), hasHistory(unzipped)]).toEqual([true, false]);
    expect(wayOf(own)).toMatchObject({ command: 'node app/beside/run.mjs', made: 'app/dist/Cairvio-Setup.exe' });
  });
  it('gets a folder of its own, with the packages and settings of this computer, and leaves the main one alone', async () => {
    const dir = project({ scripts: { dev: 'node server.mjs' } });
    const { folder, topic } = await makeFolder(dir, 'ABCD1234-5');
    expect(topic).toBe('live-abcd1234');
    expect(realpathSync(folder)).toBe(realpathSync((await folderOf(dir, topic))!));
    expect(lstatSync(join(folder, 'node_modules')).isSymbolicLink()).toBe(true);
    expect(readFileSync(join(folder, '.env'), 'utf8')).toBe('KEY=1\n');
    // neither the link nor the settings count as a change
    expect((await readChanges(dir, topic, []))?.areas).toEqual([]);
    writeFileSync(join(folder, 'server.mjs'), '// new');
    expect(readFileSync(join(dir, 'server.mjs'), 'utf8')).toBe(SERVER);
  });
  it('never takes the port of the main folder along, so the talk shows its own copy', async () => {
    const dir = project({ scripts: { dev: 'node server.mjs' } });
    writeFileSync(join(dir, '.env'), 'KEY=1\r\nPORT=4321\r\nLAST=2');
    const { folder } = await makeFolder(dir, 'cccc0000');
    expect(readFileSync(join(folder, '.env'), 'utf8')).toBe('KEY=1\r\nLAST=2');
  });
  it('brings an unused folder up to date, leaves one with work in it alone, and knows when main went on', async () => {
    const dir = project({ scripts: { dev: 'x' } });
    const { folder } = await makeFolder(dir, 'dddd0000');
    expect(await upToDate(dir, folder)).toBe(true);
    writeFileSync(join(dir, 'new.txt'), '1'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'c');
    expect(await upToDate(dir, folder)).toBe(false);
    writeFileSync(join(folder, 'mine.txt'), '1');
    await freshen(dir, folder);
    expect(await upToDate(dir, folder)).toBe(false);
    rmSync(join(folder, 'mine.txt'));
    await freshen(dir, folder);
    expect(await upToDate(dir, folder)).toBe(true);
  });
  it('fetches packages where the main folder had none, and links them once it has', async () => {
    const dir = project({ name: 'shop', version: '1.0.0' });
    writeFileSync(join(dir, 'package-lock.json'), '{}'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'b');
    rmSync(join(dir, 'node_modules'), { recursive: true });
    const { folder } = await makeFolder(dir, 'eeee0000');
    expect(existsSync(join(folder, 'node_modules'))).toBe(false);
    expect(await ownPackages(folder, process.env, 'node -e "require(\'fs\').mkdirSync(\'node_modules/two\',{recursive:true})"')).toBeNull();
    expect(existsSync(join(folder, 'node_modules', 'two'))).toBe(true);
    const later = await makeFolder(dir, 'ffff0000');
    mkdirSync(join(dir, 'node_modules', 'one'), { recursive: true });
    await linkPackages(dir, later.folder);
    expect(existsSync(join(later.folder, 'node_modules', 'one'))).toBe(true);
  });
  it('ends a build that still runs when the program closes', async () => {
    const run = runOnce(tmpdir(), 'node -e "setTimeout(()=>{},60000)"', process.env);
    await new Promise((r) => setTimeout(r, 300));
    stopRuns();
    expect(await run).not.toBeNull();
  });
  it('gets packages of its own before it becomes a program, and the main ones stay', async () => {
    const dir = project({ name: 'shop', version: '1.0.0' });
    writeFileSync(join(dir, 'package-lock.json'), '{}');
    git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'b');
    const { folder } = await makeFolder(dir, 'bbbb0000');
    expect(await ownPackages(folder, process.env, 'node -e "process.exit(1)"')).not.toBeNull();
    expect(lstatSync(join(folder, 'node_modules')).isSymbolicLink()).toBe(true);
    expect(await ownPackages(folder, process.env, 'node -e "require(\'fs\').mkdirSync(\'node_modules/two\',{recursive:true})"')).toBeNull();
    expect(lstatSync(join(folder, 'node_modules')).isSymbolicLink()).toBe(false);
    expect(existsSync(join(folder, 'node_modules', 'two'))).toBe(true);
    expect(existsSync(join(dir, 'node_modules', 'one', 'index.js'))).toBe(true);
    expect(existsSync(`${folder}-packages`)).toBe(false);
  });
  it('falls back on git when Cairvio can’t make the folder', async () => {
    const dir = project({ scripts: { dev: 'x' } });
    expect(existsSync((await makeFolder(dir, 'ffff0000', async () => { throw Error('no origin'); })).folder)).toBe(true);
  });
  it('starts the app once, and stops it with all it started', async () => {
    const dir = project({ scripts: { dev: 'node server.mjs' } });
    const [a, b] = await Promise.all([shop.start('s', dir, wayOf(dir)!), shop.start('s', dir, wayOf(dir)!)]);
    expect(a).toEqual(b);
    const url = shop.url('s')!;
    expect(a).toEqual({ url });
    shop.stop('s');
    expect(shop.url('s')).toBeNull();
    await vi.waitFor(async () => expect(await answers(url)).toBe(false), 5000);
  });
  it('goes on with the app that still runs in this folder', async () => {
    const dir = project({ scripts: { dev: 'node server.mjs' } });
    mkdirSync(join(dir, '.cairvio'));
    const first = new Workshop(() => process.env, 8000);
    onTestFinished(() => first.stopAll());
    // Windows only knows how it was started, so there it is only known when the folder is in the command
    const free = await first.start('s', dir, process.platform === 'win32' ? { command: `node "${join(dir, 'server.mjs')}"` } : wayOf(dir)!) as { url: string };
    writeFileSync(join(dir, '.env'), `PORT=${new URL(free.url).port}\n`);
    expect(await shop.start('t', dir, { command: 'node -e "process.exit(1)"' })).toEqual({ url: free.url });
    shop.stop('t');
    expect(await answers(free.url)).toBe(true);
  });
  it('tells which app ended, so nothing goes on leading to it', async () => {
    const gone: string[] = [], one = new Workshop(() => process.env, 8000, (url) => gone.push(url));
    const { url } = await one.start('s', project({}), { command: 'node server.mjs' }) as { url: string };
    expect(gone).toEqual([]);
    one.stop('s');
    await vi.waitFor(() => expect(gone).toEqual([url]), { timeout: 5000 });
  });
  it('says why it didn’t start, and may try again', async () => {
    const dir = project({ scripts: { dev: 'x' } });
    expect(await shop.start('s', dir, { command: 'node -e "console.error(\'no such port\'); process.exit(1)"' })).toMatchObject({ why: expect.stringContaining('no such port') });
    expect(shop.url('s')).toBeNull();
    expect(await shop.start('s', dir, { command: 'node server.mjs' })).toHaveProperty('url');
  });
  it('reads the address a program prints', () => {
    expect(saidAddresses('  \x1b[32m➜\x1b[39m  Local:   \x1b[36mhttp://localhost:\x1b[1m5173\x1b[22m/\x1b[39m')).toEqual(['http://localhost:5173/']);
    expect(saidAddresses('see https://vite.dev/ and http://10.0.0.2:5173/')).toEqual([]);
  });
  it('gives the last words of a build that failed, and none when it worked', async () => {
    expect(await runOnce(tmpdir(), 'node -e "console.log(1)"', process.env)).toBeNull();
    expect(await runOnce(tmpdir(), 'node -e "console.log(\'bad icon\'); process.exit(2)"', process.env)).toBe('bad icon');
  });
  it('works in its own folder, and what comes along is never taken for the person’s words', async () => {
    const own = mkdtempSync(join(tmpdir(), 'cairvio-live-'));
    writeFileSync(join(own, '.git'), 'gitdir: elsewhere');
    let seen: { cwd?: string | undefined; words: string; extra?: unknown } | null = null;
    const query: AgentQuery = ({ prompt, options }) => Object.assign((async function* () {
      for await (const m of prompt) { seen = { cwd: options?.cwd, words: String(m.message.content), extra: options?.allowedTools }; return; }
    })(), { interrupt: async () => undefined }) as unknown as ReturnType<AgentQuery>;
    const tools: Tools = { query, history: async () => [], signIn: async () => true, changed: () => undefined, extra: () => ({ allowedTools: ['mcp__cairvio__look'] }) };
    const s = new Session({ id: 'a', project: '/p', title: 't', state: 'quiet', stages: [], updated: 0, beside: { folder: own, topic: 'live-a' } }, tools);
    s.say('rounder', [], false, ['/n/done.json']);
    await vi.waitFor(() => expect(seen).not.toBeNull());
    expect(seen).toMatchObject({ cwd: own, extra: expect.arrayContaining(['mcp__cairvio__look']) });
    expect(seen!.words).toContain('/n/done.json');
    expect(s.topic).toBe('live-a');
    // once the work is on main its folder is gone, and the talk goes on in the project
    rmSync(own, { recursive: true });
    expect(s.cwd).toBe('/p');
    expect(s.view().items[0]).toMatchObject({ kind: 'you', text: 'rounder' });
    expect(withoutPointed(withBeside(withPointed('yes', ['/a']), ['/b']))).toBe('yes');
  });
  it('tells Codex nothing about a tool it doesn’t have', () => {
    const at = { folder: '/f', topic: 'live-a', cairvio: true };
    expect(houseRules({ ...at, sees: true })).toContain('`look`');
    expect(houseRules({ ...at, sees: false })).not.toContain('look`');
  });
  it('carries bytes to the page of a live copy and back', () => {
    const back = unpack(pack({ a: [1, null], film: new Uint8Array([0, 255, 7]) })) as { a: unknown; film: Uint8Array };
    expect(back.a).toEqual([1, null]);
    expect([...back.film]).toEqual([0, 255, 7]);
  });
});
