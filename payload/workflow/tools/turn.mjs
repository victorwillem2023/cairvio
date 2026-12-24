#!/usr/bin/env node
// Takes a turn on this computer, shared by every project and agent, and runs a command in it (lib/turns.mjs).
//   cairvio turn                                     who has the computer now, and who waits
//   cairvio turn --for "Tests in Unity" -- <command>   waits, runs it, and lets the next one go
//   --screen   it opens windows or uses the graphics card (without it: it uses the processor); --all: both
//   --quiet    not while the person is busy at the computer: it waits until they are away, or press Start now in Cairvio
//   --wait N   gives up after N minutes (30) with exit code 75, and then nothing ran
import './lib/nowindow.mjs';
import { constants } from 'node:os';
import { basename } from 'node:path';
import { deniedShell, needsWord, ownersOnly } from '../scripts/stop-shell.mjs';
import { inLine, lineOf, takeTurn, treeOf, waitWords } from './lib/turns.mjs';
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
  const run = startCommand(command, { stdio: 'inherit', env: { ...process.env, ...(turn.id ? { CAIRVIO_TURN: turn.id } : {}) } });
  if (run.pid) try { turn.runs(run.pid); } catch { /* it runs all the same */ }
  const over = (code) => { turn.free(); process.exit(code); };
  // everything the command started stops with it, and the turn is free only when all of it is gone
  let stopping = null;
  const stop = (how) => {
    if (!run.pid || process.platform === 'win32') { run.kill(how); return; }
    const tree = new Set([...(stopping?.tree ?? []), ...treeOf(run.pid)]), tell = (signal) => { for (const pid of tree) try { process.kill(pid, signal); } catch { tree.delete(pid); } };
    tell(how);
    if (stopping) { stopping.tree = tree; return; }
    stopping = { tree };
    const until = Date.now() + 5000, code = 128 + constants.signals[how];
    const look = setInterval(() => {
      for (const pid of stopping.tree) try { process.kill(pid, 0); } catch { stopping.tree.delete(pid); }
      if (!stopping.tree.size) { clearInterval(look); over(code); } else if (Date.now() > until) for (const pid of stopping.tree) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ }
    }, 100);
  };
  for (const how of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(how, () => stop(how));
  process.on('exit', () => turn.free());
  run.on('error', (e) => { console.error(`${command[0]} couldn’t start: ${e.message}`); over(127); });
  run.on('exit', (code, signal) => { if (!stopping) over(code ?? 128 + (constants.signals[signal] ?? 0)); });
}
