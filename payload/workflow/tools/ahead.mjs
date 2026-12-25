#!/usr/bin/env node
// Runs the final check (`cairvio gate --ship`) ahead, while the person still tries the work, so it is ready when they are. It uses
// no model. It works in a copy of the files (lib/ahead.mjs), and its pass counts only when the session's folder, its settings and
// where it left main are then still exactly the same. What it finds wrong is not reported as a fault: the check itself then runs
// as always, and says it.
//   cairvio ahead [--with <pid>]     --with: stops when that program is gone (the Cairvio window that started it)
// It gives way: it begins only when nobody uses this computer for heavy work, stops when someone comes to wait for a turn, and tries
// again later. Once the person is done and the check waits for it (lib/ahead.mjs settleAhead), it goes on.
import './lib/nowindow.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, realpathSync } from 'node:fs';
import { constants, setPriority, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { FILE as BESIDE } from './lib/abreast.mjs';
import { aheadOf, clearOld, copyOf, endAhead, envFiles, MOST, sayAhead, shares, wordTo } from './lib/ahead.mjs';
import { changeBase, MAIN } from './lib/branch.mjs';
import { FILE as RUNS, readRuns, recordRun } from './lib/gatelog.mjs';
import { gatePassAdvice, gatePassOf, recordGatePass, treeOf, untrackedInputs } from './lib/shippass.mjs';
import { standalone } from './lib/standalone.mjs';
import { captureCheckEvidence } from './lib/history-session.mjs';
import { mainOf } from './lib/sessionclaims.mjs';
import { inLine } from './lib/turns.mjs';
import { alive, treeOf as programsOf } from './lib/turntree.mjs';

const TRIES = 3, LOOK = 1000;
const args = process.argv.slice(2), with_ = args.includes('--with') ? Number(args[args.indexOf('--with') + 1]) : 0;
const root = realpathSync.native(execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8', windowsHide: true }).trim());
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
const gitOk = (...a) => { try { return execFileSync('git', a, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const end = (why) => { endAhead(root); console.log(`ahead: ${why}`); process.exit(0); };

/** The same key the check gives its pass (gate.mjs): the files, where they left main, the local settings, and the rules. */
function keyNow() {
  const from = changeBase(gitOk) ?? 'HEAD', base = gitOk('rev-parse', '--verify', `${from}^{commit}`);
  const rules = standalone.passKeyFor(standalone.projectRoot), local = untrackedInputs(root);
  return base && { base, tree: treeOf(root), key: (tree) => [tree, base, '--ship', local, rules].join(' ') };
}

/** Someone else waits for the processor, or has it. What belongs to this copy doesn't count, nor who waits until the person leaves. */
const others = (copy) => inLine().filter((t) => t.lanes.includes('work') && !t.waitsForYou && t.folder !== copy);

function stopAll(child) {
  if (process.platform === 'win32') { try { execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10_000 }); } catch { /* gone */ } return; }
  for (const pid of programsOf([child.pid])) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ }
}

if (!standalone) end('only in a project that uses Cairvio itself');
const branch = gitOk('branch', '--show-current');
if (!branch || branch === MAIN) end('only in the folder of a session');
const start = keyNow();
if (!start) end('there is no commit yet');
if (gatePassOf(root) === start.key(start.tree)) end('the check passed on these files already');
const shared = envFiles(standalone.projectRoot).map((f) => shares(readFileSync(join(standalone.projectRoot, f), 'utf8'), Object.keys(standalone.config.session?.env ?? {}))).find(Boolean);
if (shared) end(`${shared} in the .env is shared with the app that is open, so the check waits until the person is done`);
const mine = start.key(start.tree), at = Date.now();
if (aheadOf(root)?.key === mine) end('it is busy already');
// Windows can't remove a folder that a program stands in
process.chdir(tmpdir());
clearOld(tmpdir());
// an older one, about code that changed since, sees that by itself
sayAhead(root, mine, false, at);
process.on('exit', () => endAhead(root));
try { setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* then as everything else */ }

const until = at + MOST;
/** Why there is no reason to go on, or ''. The files are looked at now and then: that reads all of them. */
let looked = Date.now();
function over() {
  if (aheadOf(root)?.pid !== process.pid) return 'a newer one took over';
  if (wordTo(root) === 'stop') return 'the check itself runs now';
  if (gatePassOf(root) === mine) return 'the check passed on these files already';
  if (with_ && !alive(with_)) return 'the program that started it is gone';
  if (Date.now() > until) return 'the computer stayed busy';
  if (Date.now() - looked > 15_000) { looked = Date.now(); if (treeOf(root) !== start.tree) return 'the code changed'; }
  return '';
}

/** One run in a copy: 'passed', 'failed', 'gave way', or why it is over. */
async function once() {
  const copy = copyOf(root, start.tree, start.base, { specDir: standalone.specDir });
  let child;
  try {
    sayAhead(root, mine, true, at);
    child = spawn(process.execPath, [standalone.cliBin, '--project', join(copy.dir, relative(root, realpathSync.native(standalone.projectRoot))), 'gate', '--ship'], { cwd: copy.dir, stdio: 'ignore', windowsHide: true, env: { ...process.env, CAIRVIO_AHEAD: '1' } });
    const ended = new Promise((ok) => { child.on('error', () => ok(1)); child.on('close', (code) => ok(code ?? 1)); });
    for (;;) {
      const code = await Promise.race([ended, nap(LOOK).then(() => null)]);
      if (code !== null) carry(copy.dir);
      if (code !== null) return code === 0 && keep(copy.dir) ? 'passed' : 'failed';
      const why = over();
      if (why) return why;
      if (wordTo(root) !== 'hurry' && others(copy.dir).length) return 'gave way';
    }
  } finally {
    if (child && child.exitCode === null) stopAll(child);
    await nap(200);
    copy.remove();
  }
}

/** What the copy found out about the project itself goes along: that it only passes one by one, and how long each check took. */
function carry(copy) {
  const own = join(copy, '.git'), common = gitOk('rev-parse', '--path-format=absolute', '--git-common-dir');
  try { if (existsSync(join(own, BESIDE))) copyFileSync(join(own, BESIDE), join(common, BESIDE)); } catch { /* found out again */ }
  try { for (const r of readRuns(join(own, RUNS))) recordRun(join(common, RUNS), { ...r, ahead: true }); } catch { /* only the times */ }
}

/** The pass of the copy counts here when nothing here changed. */
function keep(copy) {
  // the check itself ran meanwhile, and what it found counts
  if (wordTo(root) === 'stop') return false;
  const now = keyNow(), key = now?.key(start.tree), there = gatePassOf(copy);
  // the last part, the rules, can differ there by where the cards are kept, which goes by the folder: they are this folder's own files
  const same = (k) => k?.split(' ').slice(0, -1).join(' ');
  if (!now || now.tree !== start.tree || key !== start.key(start.tree) || same(there) !== same(key)) return false;
  recordGatePass(root, key, gatePassAdvice(copy));
  try {
    captureCheckEvidence(root, { mainDir: mainOf(root), worktreeDir: root, topic: branch, kind: 'gate', candidateTree: start.tree, candidateCommit: gitOk('rev-parse', 'HEAD'), status: 'passed', summary: { base: start.base, ship: true }, origin: 'gate' });
  } catch { /* as in the check itself: never a reason to fail */ }
  return true;
}

for (let tries = 0; ;) {
  const why = over();
  if (why) end(why);
  if (others('').length) { await nap(LOOK); continue; }
  const how = await once().catch((e) => `it could not run (${e.message.split('\n')[0]})`);
  if (how === 'passed') end('the final check passed, and counts as long as nothing changes');
  if (how === 'failed') end('it did not pass here, so the check itself will run and say what it finds');
  if (how !== 'gave way') end(how);
  if (++tries >= TRIES) end('others needed this computer');
  sayAhead(root, mine, false, at);
  await nap(10_000);
}
