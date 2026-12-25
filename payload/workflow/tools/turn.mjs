#!/usr/bin/env node
// Takes a turn on this computer, shared by every project and agent, and runs a command in it (lib/turns.mjs).
//   cairvio turn                                     who has the computer now, and who waits
//   cairvio turn --for "Tests in Unity" -- <command>   waits, runs it, and lets the next one go
//   --screen   it opens windows or uses the graphics card (without it: it uses the processor); --all: both
//   --quiet    not while the person is busy at the computer: it waits until they are away, or press Start now in Cairvio
//   --wait N   gives up after N minutes (30) with exit code 75, and then nothing ran
import './lib/nowindow.mjs';
import { execFileSync } from 'node:child_process';
import { constants } from 'node:os';
import { basename } from 'node:path';
import { deniedShell, needsWord, ownersOnly } from '../scripts/stop-shell.mjs';
import { inLine, lineOf, takeTurn, waitWords } from './lib/turns.mjs';
import { treeOf } from './lib/turntree.mjs';
import { startCommand } from './lib/wincmd.mjs';

const args = process.argv.slice(2), cut = args.indexOf('--'), own = cut < 0 ? args : args.slice(0, cut), command = cut < 0 ? [] : args.slice(cut + 1);
const fail = (why) => { console.error(why); process.exit(2); };
let what = '', minutes = 30;
const on = new Set();
for (let i = 0; i < own.length; i++) {
  if (own[i] === '--for') what = own[++i] ?? '';
  else if (own[i] === '--wait') { minutes = Number(own[++i]); if (!(minutes >= 0 && minutes <= 720)) fail('--wait is a number of minutes, up to 720.'); }
  else if (['--screen', '--all', '--quiet', '--json'].includes(own[i])) on.add(own[i]);
  else fail(`Unknown option ${own[i]}. The command to run stands behind --, like: cairvio turn --screen -- npm run film`);
}

if (!command.length) {
  if (cut >= 0) fail('Say behind -- which command to run.');
  const line = inLine();
  console.log(on.has('--json') ? JSON.stringify(line) : line.length ? line.map((t) => lineOf(t)).join('\n') : 'Nobody uses this computer for heavy work now.');
} else {
  // the stop points read what an agent types: nothing that waits for the person's word may hide behind a turn
  const words = command.join(' ');
  if (needsWord(words) || deniedShell(words, { standalone: true }) || ownersOnly(words, { standalone: true })) fail('This needs no turn on the computer, and it can wait for the person’s word. Run it by itself.');
  const lanes = on.has('--all') ? ['screen', 'work'] : [on.has('--screen') ? 'screen' : 'work'];
  let turn;
  try { turn = takeTurn({ lanes, what: what.trim().slice(0, 80) || basename(command[0]), quiet: on.has('--quiet'), waitMs: minutes * 60_000, onWait: (w) => console.error(waitWords(w)) }); } catch (e) {
    if (e?.code === 'TURN_ORDER') fail(e.message);
    // no queue is no reason to stop, except for what may not disturb the person
    if (on.has('--quiet')) fail(`The queue can’t be used (${e.message}), and this may not disturb the person, so nothing ran.`);
    console.error(`The queue can’t be used (${e.message}), so this runs without a turn.`);
    turn = { id: null, free() {}, runs() {} };
  }
  if (!turn) { console.error(`No turn came within ${minutes} minutes, so nothing ran. Go on with other work and try it again later.`); process.exit(75); }
  // before it starts: a stop that comes while the turn is still written down would leave the command running
  for (const how of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(how, () => stop(how));
  const run = startCommand(command, { stdio: 'inherit', env: { ...process.env, ...(turn.id ? { CAIRVIO_TURN: turn.id } : {}) } });
  if (run.pid) try { turn.runs(run.pid); } catch { /* it runs all the same */ }
  const over = (code) => { turn.free(); process.exit(code); };
  // everything the command started stops with it, and the turn is free only when all of it is gone
  let stopping = null;
  const tell = (pids, signal) => { for (const pid of pids) try { process.kill(pid, signal); } catch { /* gone */ } };
  const stop = (how) => {
    // Windows only ends the first program by itself, and leaves what is under it
    if (run.pid && process.platform === 'win32') try { execFileSync('taskkill', ['/PID', String(run.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10_000 }); } catch { /* gone, or the next line */ }
    if (!run.pid || process.platform === 'win32') { run.kill(how); return; }
    // read again in every look: a program can start another one after it heard the signal
    const now = () => treeOf([run.pid, ...(stopping?.tree ?? [])], turn.id);
    if (stopping) { stopping.tree = now(); tell(stopping.tree, how); return; }
    stopping = { tree: now() };
    tell(stopping.tree, how);
    const until = Date.now() + 5000, code = 128 + constants.signals[how];
    const look = setInterval(() => {
      const before = stopping.tree;
      stopping.tree = now();
      if (!stopping.tree.length) { clearInterval(look); over(code); } else if (Date.now() > until) tell(stopping.tree, 'SIGKILL'); else tell(stopping.tree.filter((pid) => !before.includes(pid)), how);
    }, 100);
  };
  process.on('exit', () => turn.free());
  run.on('error', (e) => { console.error(`${command[0]} couldn’t start: ${e.message}`); over(127); });
  run.on('exit', (code, signal) => { if (!stopping) over(code ?? 128 + (constants.signals[signal] ?? 0)); });
}
