// The queue for this computer (payload/workflow/tools/lib/turns.mjs, `cairvio turn`): one at a time, and nobody waits for a holder that is gone.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inLine, inTurn, lineOf, takeTurn } from '../payload/workflow/tools/lib/turns.mjs';

const bin = fileURLToPath(new URL('../bin/cairvio.mjs', import.meta.url));
const top = mkdtempSync(join(tmpdir(), 'cairvio-turns-'));
after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
delete process.env.CAIRVIO_TURN;
let n = 0;
const place = () => { const home = join(top, `home${++n}`), dir = join(home, 'turns'); mkdirSync(dir, { recursive: true }); return { home, dir }; };
const stamp = (ms) => String(ms).padStart(14, '0');
/** Someone else's ticket. With `held` it has the lane. */
const other = (dir, { pid = process.ppid, at = Date.now() - 60_000, held, ...more } = {}) => {
  const id = `${stamp(at)}-${pid}`;
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ pid, lanes: ['work'], what: 'Tests', folder: '/x/trailsmith', since: at, ...(held ? { started: at } : { beats: true }), ...more }));
  if (held) writeFileSync(join(dir, `held-${held}.json`), JSON.stringify({ id }));
  return id;
};
const quick = { what: 'Mine', pollMs: 5, waitMs: 60 };
const start = (home, args, env = {}) => { const run = spawn(process.execPath, [bin, 'turn', ...args], { cwd: top, env: { ...process.env, CAIRVIO_HOME: home, ...env } }); let out = ''; for (const s of [run.stdout, run.stderr]) s.on('data', (d) => { out += d; }); return { run, out: () => out, end: new Promise((done) => run.on('close', (code) => done({ code, out }))) }; };
const until = async (ok) => { for (let i = 0; i < 400; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 25)); } assert.fail('It never came.'); };

test('a lane has one holder, the other lane goes on beside it, and everything is cleaned up', () => {
  const { dir } = place();
  const a = takeTurn({ ...quick, lanes: ['work'], dir });
  assert.ok(a.id);
  assert.equal(takeTurn({ ...quick, lanes: ['work'], dir }), null, 'the lane is taken');
  assert.equal(takeTurn({ ...quick, lanes: ['work', 'screen'], dir }), null, 'who needs both waits as well');
  const b = takeTurn({ ...quick, lanes: ['screen'], dir });
  assert.ok(b.id);
  assert.deepEqual(inLine(dir).map((t) => Boolean(t.started)), [true, true]);
  a.free(); b.free();
  assert.deepEqual(readdirSync(dir), []);
  const c = takeTurn({ ...quick, lanes: ['work', 'screen'], dir });
  assert.ok(c.id);
  c.free();
});

test('who came first goes first', () => {
  const { dir } = place();
  other(dir);
  assert.equal(takeTurn({ ...quick, lanes: ['work'], dir }), null);
});

test('a holder that was killed is passed over at once, and what it left is cleared', () => {
  const { dir } = place(), dead = spawnSync(process.execPath, ['-e', '']).pid;
  const id = other(dir, { pid: dead, held: 'work' });
  const mine = takeTurn({ ...quick, lanes: ['work'], dir });
  assert.ok(mine?.id);
  assert.equal(existsSync(join(dir, `${id}.json`)), false);
  mine.free();
});

test('a holder whose number went to another program gives no sign of life, and is passed over', () => {
  const { dir } = place();
  other(dir, { held: 'work', beats: true });
  const mine = takeTurn({ ...quick, waitMs: 5000, lanes: ['work'], dir });
  assert.ok(mine?.id);
  mine.free();
});

test('after the computer slept a holder isn’t late: only looks without a sign count', () => {
  const { dir } = place(), id = other(dir, { held: 'work', beats: true, at: Date.now() - 9 * 3_600_000 });
  utimesSync(join(dir, `${id}.json`), new Date(0), new Date(0));
  assert.equal(takeTurn({ ...quick, lanes: ['work'], dir }), null);
  assert.equal(JSON.parse(readFileSync(join(dir, 'held-work.json'), 'utf8')).id, id);
});

test('one that promised no sign, like a gate, keeps its turn for two hours at most', () => {
  const { dir } = place();
  other(dir, { held: 'work', at: Date.now() - 3_600_000 });
  assert.equal(takeTurn({ ...quick, waitMs: 700, lanes: ['work'], dir }), null, 'more looks than a silent one gets');
  const late = place();
  other(late.dir, { held: 'work', at: Date.now() - 3 * 3_600_000 });
  assert.ok(takeTurn({ ...quick, lanes: ['work'], dir: late.dir })?.id);
});

test('quiet work waits for the person, holds nobody up meanwhile, and goes when they let it or the window is gone', () => {
  const { dir } = place(), person = (p) => writeFileSync(join(dir, 'person.json'), JSON.stringify(p));
  person({ pid: process.ppid, away: false });
  assert.equal(takeTurn({ ...quick, quiet: true, lanes: ['screen'], dir }), null);
  other(dir, { lanes: ['screen'], waitsForYou: true });
  const loud = takeTurn({ ...quick, lanes: ['screen'], dir });
  assert.ok(loud?.id, 'work that isn’t quiet goes past it');
  loud.free();
  for (const p of [{ pid: process.ppid, away: true }, { pid: 0, away: false }]) { person(p); const t = takeTurn({ ...quick, quiet: true, lanes: ['screen'], dir: dir }); assert.ok(t?.id); t.free(); }
});

test('a check goes on by itself after its wait, and what it starts takes no turn of its own', () => {
  const { home, dir } = place(), was = process.env.CAIRVIO_HOME;
  other(dir, { held: 'work' });
  assert.equal(inTurn({ ...quick, lanes: ['work'], dir, onWait() {} }, () => 'ran'), 'ran');
  const free = place();
  process.env.CAIRVIO_HOME = free.home;
  try {
    inTurn({ ...quick, lanes: ['work'] }, () => {
      const r = spawnSync(process.execPath, [bin, 'turn', '--wait', '0', '--', process.execPath, '-e', 'console.log("inside")'], { cwd: top, encoding: 'utf8' });
      assert.match(r.stdout, /inside/);
    });
  } finally { if (was === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = was; }
  assert.equal(process.env.CAIRVIO_TURN, undefined);
  assert.ok(home);
});

test('many at once never overlap', async () => {
  const { home } = place(), log = join(top, 'log.txt');
  const code = `const f = require('fs'); f.appendFileSync(${JSON.stringify(log)}, 'in\\n'); setTimeout(() => f.appendFileSync(${JSON.stringify(log)}, 'out\\n'), 60)`;
  const all = await Promise.all(Array.from({ length: 6 }, () => start(home, ['--for', 'one of six', '--', process.execPath, '-e', code]).end));
  assert.deepEqual(all.map((r) => r.code), Array(6).fill(0), all.map((r) => r.out).join('\n'));
  assert.equal(readFileSync(log, 'utf8'), 'in\nout\n'.repeat(6));
});

test('the command says who has the computer, passes the end code on, and runs nothing without a turn', async () => {
  const { home, dir } = place();
  const long = start(home, ['--screen', '--for', 'Looking at the game', '--', process.execPath, '-e', 'setTimeout(() => {}, 2500)']);
  await until(() => inLine(dir).some((t) => t.started));
  const say = await start(home, []).end;
  assert.match(say.out, /^Looking at the game \(cairvio-turns-\w+\): busy for less than a minute/);
  const late = await start(home, ['--screen', '--wait', '0', '--', process.execPath, '-e', 'console.log("ran")']).end;
  assert.equal(late.code, 75);
  assert.doesNotMatch(late.out, /^ran/m);
  // killed the hard way, its own command goes on for a moment: the next one waits for that, and no longer
  long.run.kill('SIGKILL');
  await new Promise((done) => long.run.on('exit', done));
  assert.equal((await start(home, ['--screen', '--wait', '0', '--', process.execPath, '-e', '']).end).code, 75);
  const next = await start(home, ['--screen', '--', process.execPath, '-e', 'process.exit(7)']).end;
  assert.equal(next.code, 7);
  assert.match((await start(home, []).end).out, /Nobody uses this computer/);
});

test('what waits for the person’s word can’t hide behind a turn', async () => {
  const { home } = place();
  for (const words of [['git', 'commit', '-m', 'x'], ['git', 'push'], ['cairvio', 'signoff'], ['bash', '-c', 'git push --force'], ['rm', '-rf', '.claude']]) assert.equal((await start(home, ['--', ...words]).end).code, 2, words.join(' '));
});

test('says how long someone waits in plain words', () => {
  assert.equal(lineOf({ what: 'Tests', folder: '/x/trailsmith', since: 0, waitsForYou: true }, 180_000), 'Tests (trailsmith): waits for 3 minutes, until you are away from the computer');
});
