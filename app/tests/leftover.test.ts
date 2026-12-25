import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import * as family from '../src/engine/apk-family';
import type { Proc } from '../src/engine/apk-family';
import { Leftover, stillOurs } from '../src/engine/leftover';

vi.mock('../src/engine/apk-family', async (real) => { const own = await real<typeof family>(); return { ...own, stopped: vi.fn(own.stopped) }; });
const T = 1_000_000;
const at = (pid: number, parent: number, born: number): Proc => ({ pid, parent, born });
const mine = { pid: 50, owner: 9, from: T };

it('knows what a Cairvio that was cut off left running, with all that came from it', () => {
  const all = [at(50, 9, T + 40), at(51, 50, T + 90), at(52, 51, T + 9000), at(60, 9, T + 40), at(61, 60, T + 90)];
  expect(stillOurs([mine], { all }, true).map((p) => p.pid).sort()).toEqual([50, 51, 52]);
  expect(stillOurs([mine], null, true)).toEqual([]);
});

it('leaves a stranger alone that got the number of one of them', () => {
  // it began much later, before it, or something else started it
  for (const p of [at(50, 9, T + 60_000), at(50, 9, T - 60_000), at(50, 7, T + 40)]) expect(stillOurs([mine], { all: [p, at(51, 50, T + 70_000)] }, true)).toEqual([]);
  // a child that is older than what has its parent's number belonged to another
  expect(stillOurs([mine], { all: [at(50, 9, T + 40), at(51, 50, T - 5000)] }, true).map((p) => p.pid)).toEqual([50]);
  // elsewhere one that lost its Cairvio has another above it
  expect(stillOurs([mine], { all: [at(50, 1, T + 40)] }, false)).toHaveLength(1);
});

it('finds them on Windows when the shell above them ended with Cairvio', () => {
  // npm, a shell of npm, the server, and one that the server started much later
  const left = [at(51, 50, T + 300), at(52, 51, T + 900), at(53, 52, T + 950), at(54, 53, T + 90_000)];
  const pids = (all: Proc[], windows = true) => stillOurs([mine], { all }, windows).map((p) => p.pid).sort();
  expect(pids(left)).toEqual([51, 52, 53, 54]);
  // the number of the shell went to a stranger: neither that nor what it started is ours, also when it is gone again
  const strange = [at(60, 50, T + 80_000), at(61, 60, T + 80_100)];
  expect(pids([...left, at(50, 7, T + 70_000), ...strange])).toEqual([51, 52, 53, 54]);
  expect(pids(strange)).toEqual([]);
  // what is older than the app came from an earlier program with that number
  expect(pids([at(62, 50, T - 1)])).toEqual([]);
  expect(pids(left, false)).toEqual([]);
});

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
it.skipIf(process.platform === 'win32')('ends them at the next start, keeps others, and forgets those that ended by themselves', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'left-')), 'running.json');
  const run = () => { const from = Date.now(), p = spawn('sh', ['-c', 'sleep 60 & echo $!; wait'], { detached: true }); onTestFinished(() => { p.kill('SIGKILL'); }); return { from, p, pid: p.pid!, child: new Promise<number>((ok) => p.stdout.once('data', (d: Buffer) => ok(Number(d)))) }; };
  const one = run(), two = run(), kids = await Promise.all([one.child, two.child]);
  onTestFinished(() => { for (const k of kids) try { process.kill(k); } catch { /* gone */ } });
  const first = new Leftover(file);
  const off = first.add(two.pid, two.from);
  first.add(one.pid, one.from);
  off();
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject([{ pid: one.pid }]);
  const ended = new Promise((ok) => one.p.once('exit', ok));
  await new Leftover(file).clear();
  await ended;
  expect([alive(two.pid), alive(kids[1]!)]).toEqual([true, true]);
  // whoever takes in a program without a parent can be slow to let go of its number
  expect(alive(kids[0]!) && !/^State:\s+Z/m.test(readFileSync(`/proc/${kids[0]}/status`, 'utf8'))).toBe(false);
  expect(readFileSync(file, 'utf8')).toBe('[]');
  writeFileSync(file, '{ half');
  await expect(new Leftover(file).clear()).resolves.toBeUndefined();
});

it('remembers them when it couldn’t look, also after an app of this time ended', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'left-')), 'running.json');
  writeFileSync(file, JSON.stringify([mine]));
  vi.mocked(family.stopped).mockResolvedValueOnce(null);
  const next = new Leftover(file);
  await next.clear();
  next.add(70, T)();
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual([mine]);
});

/** It runs, and isn't only a number that nobody cleared away. */
const runs = (pid: number) => alive(pid) && (process.platform !== 'linux' || !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8')));
const until = async (what: () => boolean) => { for (const end = Date.now() + 15_000; !what(); await new Promise((r) => setTimeout(r, 100))) if (Date.now() > end) throw Error('It took too long.'); };
it('ends the server of a program that was cut off, on every computer, and nothing beside it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'left-')), file = join(dir, 'running.json'), said = join(dir, 'said.json'), kids = join(dir, 'kids.json');
  // like npm: a program that starts the server and waits for it
  writeFileSync(join(dir, 'npm.mjs'), `import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs';
    const p = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); writeFileSync('kids.json', JSON.stringify([process.pid, p.pid])); setInterval(() => {}, 1000);`);
  // starts it the way workshop.ts does
  writeFileSync(join(dir, 'cairvio.mjs'), `import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs';
    const from = Date.now(), p = spawn('node npm.mjs', { cwd: import.meta.dirname, shell: true, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    writeFileSync('said.json', JSON.stringify([{ pid: p.pid, owner: process.pid, from }])); setInterval(() => {}, 1000);`);
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const cairvio = spawn(process.execPath, ['cairvio.mjs'], { cwd: dir, stdio: 'ignore' });
  let server: number[] = [];
  onTestFinished(() => { for (const pid of [other.pid!, cairvio.pid!, ...server]) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } });
  const read = (path: string) => { try { return JSON.parse(readFileSync(path, 'utf8')) as unknown; } catch { return null; } };
  await until(() => read(said) !== null && read(kids) !== null);
  server = read(kids) as number[];
  writeFileSync(file, readFileSync(said));
  // this is taskkill /F on Windows
  cairvio.kill('SIGKILL');
  await until(() => !runs(cairvio.pid!));
  expect(server.map(runs)).toEqual([true, true]);
  await new Leftover(file).clear();
  await until(() => !server.some(runs));
  expect([runs(other.pid!), readFileSync(file, 'utf8')]).toEqual([true, '[]']);
}, 60_000);
