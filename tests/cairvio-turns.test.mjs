// The queue for this computer (payload/workflow/tools/lib/turns.mjs, `cairvio turn`): one at a time, and nobody waits for a holder that is gone.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inLine, inTurn, lineOf, takeTurn } from '../payload/workflow/tools/lib/turns.mjs';
import { leftUnder } from '../payload/workflow/tools/lib/turntree.mjs';
import { cmdWord, windowsCommand } from '../payload/workflow/tools/lib/wincmd.mjs';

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
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ pid, lanes: ['work'], what: 'Tests', folder: '/x/trailsmith', since: at, ...(held ? { started: at } : {}), ...more }));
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
  other(dir, { held: 'work' });
  const mine = takeTurn({ ...quick, waitMs: 5000, lanes: ['work'], dir });
  assert.ok(mine?.id);
  mine.free();
});

test('after the computer slept a holder isn’t late: only looks without a sign count', () => {
  const { dir } = place(), id = other(dir, { held: 'work', at: Date.now() - 9 * 3_600_000 });
  utimesSync(join(dir, `${id}.json`), new Date(0), new Date(0));
  assert.equal(takeTurn({ ...quick, lanes: ['work'], dir }), null);
  assert.equal(JSON.parse(readFileSync(join(dir, 'held-work.json'), 'utf8')).id, id);
});

test('who works while its program waits, like a gate, still gives signs of life', () => {
  const { dir } = place(), mine = takeTurn({ ...quick, lanes: ['work'], dir }), file = join(dir, `${mine.id}.json`);
  utimesSync(file, new Date(0), new Date(0));
  spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 11500)']);
  assert.ok(statSync(file).mtimeMs > 0);
  mine.free();
});

test('a ticket that can’t be read for a moment is still there', () => {
  // a folder in its place refuses to be read, as Windows does with a file that is shut
  const { dir } = place(), id = `${stamp(Date.now() - 1000)}-${process.ppid}`;
  mkdirSync(join(dir, `${id}.json`));
  writeFileSync(join(dir, 'held-work.json'), JSON.stringify({ id }));
  assert.equal(takeTurn({ ...quick, lanes: ['work'], dir }), null);
  assert.equal(JSON.parse(readFileSync(join(dir, 'held-work.json'), 'utf8')).id, id);
  assert.deepEqual(inLine(dir), []);
});

test('a lane is only cleared when its holder is gone, whatever the line said', () => {
  const { dir } = place(), id = other(dir, { held: 'work' });
  // the holder isn't in line for this lane, as when the line was read before it came
  writeFileSync(join(dir, `${id}.json`), JSON.stringify({ pid: process.ppid, lanes: [], what: 'Tests', folder: '/x', since: 1, started: 1 }));
  assert.equal(takeTurn({ ...quick, lanes: ['work'], dir }), null);
  rmSync(join(dir, `${id}.json`));
  const mine = takeTurn({ ...quick, lanes: ['work'], dir });
  assert.ok(mine?.id);
  mine.free();
  assert.deepEqual(readdirSync(dir), []);
});

test('inside a turn only what that turn has is free, and nobody waits for each other forever', () => {
  const { dir } = place(), was = process.env.CAIRVIO_TURN;
  try {
    const screen = takeTurn({ ...quick, lanes: ['screen'], dir });
    process.env.CAIRVIO_TURN = screen.id;
    assert.equal(takeTurn({ ...quick, lanes: ['screen'], dir }).id, null);
    other(dir, { lanes: ['screen', 'work'] }); // it waits for the screen, so the turn inside may not wait for it
    const work = takeTurn({ ...quick, lanes: ['work'], dir });
    assert.ok(work?.id);
    process.env.CAIRVIO_TURN = work.id;
    assert.equal(takeTurn({ ...quick, lanes: ['screen', 'work'], dir }).id, null, 'it knows what is around it');
    work.free(); screen.free();
    delete process.env.CAIRVIO_TURN;
    const b = place(), only = takeTurn({ ...quick, lanes: ['work'], dir: b.dir });
    process.env.CAIRVIO_TURN = only.id;
    assert.throws(() => takeTurn({ ...quick, lanes: ['screen'], dir: b.dir }), /--all/);
    writeFileSync(join(b.dir, `person-${process.ppid}.json`), JSON.stringify({ away: false }));
    assert.throws(() => takeTurn({ ...quick, lanes: ['work'], quiet: true, dir: b.dir }), /--quiet on the outside/);
    only.free();
  } finally { if (was === undefined) delete process.env.CAIRVIO_TURN; else process.env.CAIRVIO_TURN = was; }
});

test('Windows gets every word as it was written', () => {
  const env = { PATH: '/bin', PATHEXT: '.EXE;.CMD' }, has = (...files) => (f) => files.includes(f.replaceAll('\\', '/'));
  assert.deepEqual(windowsCommand(['node', 'a b.js'], { env, there: has('/bin/node.exe') }), [join('/bin', 'node.exe'), ['a b.js'], {}]);
  const [file, args, more] = windowsCommand(['npm', 'run', 'test', '50% & more'], { env, there: has('/bin/npm.cmd') });
  assert.deepEqual([file, args.slice(0, 3), more], ['cmd.exe', ['/d', '/s', '/c'], { windowsVerbatimArguments: true }]);
  assert.equal(args[3], `"${join('/bin', 'npm.cmd')} run test ^"50^%^ ^&^ more^""`);
  assert.match(windowsCommand(['node_modules/.bin/vitest', 'a b'], { env, cwd: '/x', there: has('/x/node_modules/.bin/vitest.cmd') })[1][3], /vitest\.cmd \^\^\^"a\^\^\^ b/);
  assert.deepEqual(['Release', 'C:\\my dir\\', 'say "hi"'].map((w) => cmdWord(w)), ['Release', '^"C:\\my^ dir\\\\^"', '^"say^ \\^"hi\\^"^"']);
});

test('quiet work waits for the person, holds nobody up meanwhile, and goes when they let it or the window is gone', () => {
  const { dir } = place(), person = (pid, away) => writeFileSync(join(dir, `person-${pid}.json`), JSON.stringify({ away }));
  person(process.ppid, false);
  assert.equal(takeTurn({ ...quick, quiet: true, lanes: ['screen'], dir }), null);
  other(dir, { lanes: ['screen'], waitsForYou: true });
  const loud = takeTurn({ ...quick, lanes: ['screen'], dir });
  assert.ok(loud?.id, 'work that isn’t quiet goes past it');
  loud.free();
  person(process.pid, true);
  assert.equal(takeTurn({ ...quick, quiet: true, lanes: ['screen'], dir }), null, 'a second window doesn’t speak for the first');
  person(process.ppid, true);
  const quiet = takeTurn({ ...quick, quiet: true, lanes: ['screen'], dir });
  assert.ok(quiet?.id);
  quiet.free();
  rmSync(join(dir, `person-${process.ppid}.json`));
  person(spawnSync(process.execPath, ['-e', '']).pid, false);
  const gone = takeTurn({ ...quick, quiet: true, lanes: ['screen'], dir });
  assert.ok(gone?.id, 'a window that is closed says nothing');
  gone.free();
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
  // killed the hard way, its own command goes on for a moment: the next one waits for that, and no longer. Windows ends that command with it
  long.run.kill('SIGKILL');
  await new Promise((done) => long.run.on('exit', done));
  if (process.platform !== 'win32') assert.equal((await start(home, ['--screen', '--wait', '0', '--', process.execPath, '-e', '']).end).code, 75);
  const next = await start(home, ['--screen', '--', process.execPath, '-e', 'process.exit(7)']).end;
  assert.equal(next.code, 7);
  assert.match((await start(home, []).end).out, /Nobody uses this computer/);
});

/** Not there, or ended and not cleared away yet. */
const ended = (pid) => /^(?:Z.*)?$/.test(spawnSync('ps', ['-o', 'stat=', '-p', pid], { encoding: 'utf8' }).stdout.trim());
test('stopped, everything the command started stops too before the next one goes', { skip: process.platform === 'win32' }, async () => {
  const { home, dir } = place(), code = 'const c = require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 30000)"], { stdio: "ignore" }); console.log("under " + c.pid); setTimeout(() => {}, 30000)';
  const mine = start(home, ['--', process.execPath, '-e', code]);
  await until(() => /under \d+/.test(mine.out()));
  mine.run.kill('SIGTERM');
  assert.equal((await mine.end).code, 143);
  assert.ok(ended(/under (\d+)/.exec(mine.out())[1]));
  assert.deepEqual(readdirSync(dir), []);
});

test('what starts after the stop ends too, also when its parent is gone or it does not listen', { skip: process.platform === 'win32' }, async () => {
  const { home, dir } = place(), late = 'require("child_process").spawn(process.execPath, ["-e", "process.on(\\"SIGTERM\\", () => {}); setTimeout(() => {}, 30000)"], { stdio: "ignore" })';
  const stays = 'setTimeout(() => process.exit(), 1500)';
  for (const then of process.platform === 'linux' ? ['process.exit()', stays] : [stays]) {
    const mine = start(home, ['--', process.execPath, '-e', `process.on("SIGTERM", () => { console.log("late " + ${late}.pid); ${then}; }); console.log("ready"); setTimeout(() => {}, 30000)`]);
    await until(() => /ready/.test(mine.out()));
    mine.run.kill('SIGTERM');
    assert.equal((await mine.end).code, 143);
    assert.ok(ended(/late (\d+)/.exec(mine.out())[1]), then);
    assert.deepEqual(readdirSync(dir), []);
  }
});

test('the command of a turn that was cut off keeps its turn as long as it runs, but not another program with its number', async () => {
  const dead = spawnSync(process.execPath, ['-e', '']).pid, child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)']);
  try {
    const { dir } = place(), id = other(dir, { pid: dead, held: 'work', child: child.pid });
    assert.equal(takeTurn({ ...quick, waitMs: 1500, lanes: ['work'], dir }), null, 'silent for more looks than a holder gets');
    utimesSync(join(dir, `${id}.json`), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000));
    const next = takeTurn({ ...quick, waitMs: 20_000, lanes: ['work'], dir });
    assert.ok(next?.id, 'it started after the last sign of life');
    next.free();
  } finally { child.kill('SIGKILL'); }
});

test('what npm started goes on after its holder and npm were cut off, and the turn is taken until it ends', { skip: !['win32', 'linux'].includes(process.platform) }, async () => {
  const { home, dir } = place(), app = join(home, 'app'), stop = join(app, 'stop'), pid = join(app, 'pid');
  mkdirSync(app);
  writeFileSync(join(app, 'long.mjs'), 'import { existsSync, writeFileSync } from "node:fs"; writeFileSync("pid", String(process.pid)); setInterval(() => { if (existsSync("stop")) process.exit(); }, 50); setTimeout(() => process.exit(), 120000);');
  writeFileSync(join(app, 'package.json'), JSON.stringify({ private: true, scripts: { long: 'node long.mjs' } }));
  const mine = start(home, ['--', 'npm', '--prefix', app, 'run', 'long']);
  try {
    await until(() => existsSync(pid) && readFileSync(pid, 'utf8') && inLine(dir)[0]?.child);
    const { pid: holder, child } = inLine(dir)[0];
    process.kill(holder, 'SIGKILL');
    // Windows ends the first program with its holder
    if (process.platform !== 'win32') process.kill(child, 'SIGKILL');
    await until(() => { try { process.kill(holder, 0); return false; } catch { return true; } });
    const next = () => start(home, ['--wait', '0', '--', process.execPath, '-e', 'process.exit(7)']).end;
    assert.equal((await next()).code, 75);
    assert.equal(inLine(dir).filter((t) => t.started).length, 1, 'and the list says so');
    assert.equal((await next()).code, 75, 'the one after that knows it too');
    const last = start(home, ['--', process.execPath, '-e', 'process.exit(7)']);
    await until(() => inLine(dir).length === 2);
    writeFileSync(stop, '');
    assert.equal((await last.end).code, 7);
    // a ticket that stays would count again as soon as another program gets one of its numbers, and Windows gives those out again soon
    assert.deepEqual(readdirSync(dir), []);
  } finally { writeFileSync(stop, ''); }
});

test('what a cut off turn left, such as a server, holds the others up for five minutes and no longer', { skip: !['win32', 'linux'].includes(process.platform) }, () => {
  const dead = spawnSync(process.execPath, ['-e', '']).pid, { dir } = place(), at = Date.now() - 600_000, server = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', env: { ...process.env, CAIRVIO_TURN: `${stamp(at)}-${dead}` } });
  const cut = (ago) => other(dir, { pid: dead, at, held: 'work', under: [{ pid: server.pid }], cutOff: Date.now() - ago });
  try {
    cut(240_000);
    assert.equal(inLine(dir).length, 1);
    assert.equal(takeTurn({ ...quick, waitMs: 1000, lanes: ['work'], dir }), null, 'silent for more looks than a holder gets');
    cut(300_000);
    assert.deepEqual(inLine(dir), [], 'and nobody is shown as busy');
    const next = takeTurn({ ...quick, lanes: ['work'], dir });
    assert.ok(next?.id);
    next.free();
    process.kill(server.pid, 0);
    assert.deepEqual(readdirSync(dir), []);
  } finally { server.kill('SIGKILL'); }
});

test('finds what a cut off turn left on Windows by the parent’s number, and no other program that has such a number', () => {
  const t = { pid: 10, child: 11, started: 100_000 }, row = (pid, of, at) => ({ pid, of, at }), ids = (rows, more) => leftUnder(rows, { ...t, ...more }).map((r) => r.pid).sort();
  assert.deepEqual(ids([row(12, 11, 100_100), row(13, 12, 100_200), row(50, 1, 100_300), row(51, 50, 100_400)]), [12, 13], 'npm and what it started');
  assert.deepEqual(ids([row(12, 11, 5000)]), [], 'older than the turn');
  assert.deepEqual(ids([row(11, 1, 200_000), row(12, 13, 200_000), row(13, 12, 200_100)]), [], 'nothing of this turn');
  const under = [{ pid: 12, at: 100_100 }];
  assert.deepEqual(ids([row(12, 11, 100_100)], { under }), [12]);
  assert.deepEqual(ids([row(12, 1, 300_000)], { under }), [], 'its number went to another program');
  assert.deepEqual(ids([row(14, 12, 100_500)], { under }), [14], 'npm is gone, the tests are not');
});

test('what waits for the person’s word can’t hide behind a turn', async () => {
  const { home } = place();
  for (const words of [['git', 'commit', '-m', 'x'], ['git', 'push'], ['cairvio', 'signoff'], ['bash', '-c', 'git push --force'], ['rm', '-rf', '.claude']]) { const r = await start(home, ['--', ...words]).end; assert.equal(r.code, 2, words.join(' ')); assert.match(r.out, /wait for the person’s word/); }
});

test('says how long someone waits in plain words', () => {
  assert.equal(lineOf({ what: 'Tests', folder: '/x/trailsmith', since: 0, waitsForYou: true }, 180_000), 'Tests (trailsmith): waits for 3 minutes, until you are away from the computer');
});
