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
