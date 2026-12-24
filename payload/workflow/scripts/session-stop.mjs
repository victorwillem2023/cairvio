// Taking a session's folder away cleanly: stop the session's own dev server first (the process listening on the port in its
// .env, and the node/npm/tsx processes above it, never a shell or editor, never the main folder's port, never a server that runs
// from another folder of the project: a leftover folder's .env can name a live session's port), then unlink node_modules on its
// own and let git remove the folder; a folder another program still holds open is reported as `held` instead of an error.
// Also removes leftover session folders that hold no files at all. Used by workflow/scripts/session.mjs.
// Every command goes through execFileSync with an argument list (no shell); PIDs are digits checked before use.
// WORKFLOW_HOLD_TEST (tests only): the removal acts as Windows does when a terminal is open in the folder (the files go,
// git forgets the worktree, the empty folder stays and git says "Permission denied").
import '../tools/lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmdirSync, rmSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { inMode } from '../tools/lib/standalone.mjs';

// how many ports a project's sessions may use, counted from its first session port (`session.firstPort` in the config)
const PORT_SPAN = 212;
const WAIT_MS = 3000;
// Node 26 names its main thread, so on Linux and macOS `ps` shows a node process as "node-MainThread" (Node 24: "MainThread")
const SERVER_NAMES = /^(?:MainThread$|(node|npm|npx|pnpm|yarn|bun|deno|tsx|vite|esbuild|python3?|uvicorn|gunicorn|uv|go|cargo|ruby|php|java)(-MainThread)?(\.exe|\.cmd)?$)/i;
// Non-interactive shell wrappers spawned by npm/yarn/pnpm/concurrently/startHidden (e.g. `cmd.exe /d /s /c ...`, `sh -c ...`)
const WRAPPER_NAMES = /^(cmd|sh|bash|dash)(\.exe)?$/i;
const WRAPPER_CMD = /(?:^|\s)(?:\/[a-z]\s+)*\/c\s|\s-c\s/i;
// Never stop an AI coding agent even when it runs under node (match the agent entry script, never an arbitrary parent folder)
const AGENT_CMD = /(?:@anthropic-ai[\\/]claude-code|@openai[\\/]codex|pi-coding-agent[\\/]|(?:^|[\\/"'\s])(?:claude|codex|opencode|antigravity)(?:[\\/](?:bin[\\/])?(?:cli|index))?(?:\.exe|\.cmd|\.mjs|\.js)?(?=["'\s]|$))/i;
const isAgentProc = (p) => Boolean(p) && AGENT_CMD.test(p.cmd ?? '');
const isServerProc = (p) => Boolean(p) && SERVER_NAMES.test(p.name) && !isAgentProc(p);
const isWrapper = (p) => Boolean(p) && WRAPPER_NAMES.test(p.name) && Boolean(p.cmd) && WRAPPER_CMD.test(p.cmd);
const isWindows = process.platform === 'win32';
const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, maxBuffer: 32 << 20 });
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const pidOf = (s) => (/^\d+$/.test(String(s).trim()) ? Number(String(s).trim()) : undefined);

// What --serve keeps about a session folder, outside it (a file inside would be uncommitted work): named after the folder, with a
// mark of its whole path, so two projects with the same folder names never read each other's.
const kept = (dir, what) => join(tmpdir(), `${basename(dir)}-${createHash('sha1').update(resolve(dir).toLowerCase()).digest('hex').slice(0, 8)}-${what}`);
/** Where --serve records the process it started for the session in `dir`. */
export const pidFileOf = (dir) => kept(dir, 'dev.pid');
/** Where --serve records the ui-loop proxy it started for the session in `dir`. */
export const uiLoopPidFileOf = (dir) => kept(dir, 'ui-loop.pid');
/** There while the server runs in a way that --serve alone would not bring back (--lan, --copy-data). */
export const apartFileOf = (dir) => kept(dir, 'dev.apart');
/** Where --serve --copy-data puts the session's copy of the data. */
export const dataCopyOf = (dir) => kept(dir, 'data');

/** The PORT line of a session folder's .env, or undefined. */
export function sessionPort(dir) {
  const env = join(dir, '.env');
  if (!existsSync(env)) return undefined;
  const m = /^PORT=(\d+)\s*$/m.exec(readFileSync(env, 'utf8'));
  return m ? Number(m[1]) : undefined;
}
/** Only a session's own range: main's port, or anything else, is never stopped. */
export const stoppablePort = (port, { mainPort = 8787, firstPort = 8788 } = {}) => Number.isInteger(port) && port !== mainPort && port >= firstPort && port < firstPort + PORT_SPAN;

/**
 * PIDs listening on `port`. Mac/Linux: lsof. Windows: netstat's listing cannot be trusted alone (on some Windows builds it
 * shows a live listener as CLOSED or FIN_WAIT_1, or leaves it out), so a small node helper connects to the port first: a
 * refused connection means nothing listens; while connected it reads netstat and takes the PID of the row that is the other
 * end of its own connection (and of any listener row). The state word is never read (it is translated, too).
 */
function listenersOn(port) {
  if (!isWindows) {
    try { return sh('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']).split('\n').map(pidOf).filter(Boolean); }
    catch { return []; } // no lsof, or nothing listening (lsof exits 1 then)
  }
  try {
    const out = execFileSync(process.execPath, ['-e', WINDOWS_PROBE, String(port)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, timeout: 15000 });
    return out.trim().split(/\s+/).map(pidOf).filter((p) => p && p !== process.pid);
  } catch { return []; }
}
const WINDOWS_PROBE = String.raw`const net=require('net'),{execFileSync}=require('child_process');const port=Number(process.argv[1]);
const open=(host)=>new Promise((ok)=>{const s=net.connect({port,host});const t=setTimeout(()=>{s.destroy();ok(null)},1500);
s.once('connect',()=>{clearTimeout(t);ok(s)});s.once('error',()=>{clearTimeout(t);ok(null)})});
(async()=>{const s=(await open('127.0.0.1'))||(await open('::1'));if(!s)return;const me=':'+s.localPort;const pids=new Set();
for(let i=0;i<5&&!pids.size;i++){const out=execFileSync('netstat',['-ano'],{encoding:'utf8',windowsHide:true,maxBuffer:32<<20});
for(const line of out.split(/\r?\n/)){const [proto,local,remote,...rest]=line.trim().split(/\s+/);
if(!/^TCP/i.test(proto||'')||!(local||'').endsWith(':'+port))continue;
if(/:0$/.test(remote||'')||(remote||'').endsWith(me)){const pid=rest[rest.length-1];if(/^[1-9][0-9]*$/.test(pid||''))pids.add(pid)}}}
s.destroy();console.log([...pids].join(' '))})();`;

/** Every process as { pid, ppid, name, cmd } (cmd: its command line, '' when the system does not say). */
function processTable() {
  if (isWindows) {
    const json = sh('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress']);
    const rows = [].concat(JSON.parse(json.trim() || '[]'));
    return rows.map((r) => ({ pid: pidOf(r.ProcessId), ppid: pidOf(r.ParentProcessId), name: r.Name ?? '', cmd: r.CommandLine ?? '' })).filter((p) => p.pid);
  }
  const args = new Map(sh('ps', ['-A', '-o', 'pid=,args=']).split('\n').map((l) => /^\s*(\d+)\s+(.*)$/.exec(l)).filter(Boolean).map((m) => [Number(m[1]), m[2]]));
  return sh('ps', ['-A', '-o', 'pid=,ppid=,comm=']).split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(Boolean)
    // npm calls itself by its whole command there
    .map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), name: basename(m[3].trim()).replace(/^(npm|npx|pnpm|yarn) .*/, '$1'), cmd: args.get(Number(m[1])) ?? '' }));
}

/** A process's working folder where the system tells it (Linux: /proc; macOS: lsof), else ''. Windows does not: '' there. */
function cwdOf(pid) {
  if (isWindows) return '';
  try { return readlinkSync(`/proc/${pid}/cwd`); } catch { /* not Linux */ }
  try { return (sh('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn']).split('\n').find((l) => l.startsWith('n')) ?? '').slice(1); } catch { return ''; }
}

const norm = (s) => { const t = String(s ?? '').replace(/\\/g, '/').replace(/\/+/g, '/'); return isWindows ? t.toLowerCase() : t; };
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** True when `text` matches path `d` at token boundaries (`subpath`: only a file inside `d/`). */
function matchPath(text, d, subpath = false) {
  const n = norm(text), p = escapeRe(norm(d));
  if (!n || !p) return false;
  return new RegExp(subpath ? `(["'])${p}/|(?:^|[=\\s])${p}/` : `(["'])${p}(?=[/]|\\1)|(?:^|[=\\s])${p}(?=[/\\s]|$)`).test(n);
}
const matchesDir = (text, d) => matchPath(text, d, false);
const matchesDirSubpath = (text, d) => matchPath(text, d, true);

/** The project's other folders beside `dir`: the main folder and the session folders (each holds a .git entry). */
export function projectFolders(dir) {
  const parent = dirname(dir);
  try { return readdirSync(parent).map((n) => join(parent, n)).filter((d) => d !== dir && existsSync(join(d, '.git'))); } catch { return []; }
}

/**
 * Whose server it is, from the listener and the node/npm/tsx processes above it (up to `top`): 'this' when a command line or a
 * working folder names the session's folder; 'other' when none does but one names another folder of the project (`folders`: the
 * main folder, another session's; a live session's vite or tsx names its own folder through node_modules/.bin); 'unknown' when
 * nothing names either (`node src/server.js` started in the folder, on Windows: stopped, as before).
 */
export function ownerOf(pid, top, table, dir, { cwd = cwdOf, folders = [] } = {}) {
  const byPid = new Map(table.map((p) => [p.pid, p]));
  const texts = [];
  for (let at = pid, i = 0; at && i < 20; at = byPid.get(at)?.ppid, i++) {
    texts.push(norm(byPid.get(at)?.cmd), norm(cwd(at)));
    if (at === top) break;
  }
  const names = (d) => texts.some((x) => matchesDir(x, d));
  if (names(dir)) return 'this';
  return folders.some(names) ? 'other' : 'unknown';
}

/** This script and the processes above it: never stopped, and the walk up stops before them. */
function ownLine(table) {
  const byPid = new Map(table.map((p) => [p.pid, p]));
  const mine = new Set();
  for (let pid = process.pid; pid && !mine.has(pid); pid = byPid.get(pid)?.ppid) mine.add(pid);
  return mine;
}

/** From the listener up through its server/runner parents (and any `cmd /c` / `sh -c` wrappers between them), stopping at an interactive shell, editor, agent, shared multi-session supervisor, or this script's own line. */
function topOfServer(pid, table, mine, folders = []) {
  const byPid = new Map(table.map((p) => [p.pid, p]));
  const safeParent = (cand, curTop) => {
    if (!cand || mine.has(cand.pid) || !isServerProc(cand)) return false;
    const sub = treeOf(cand.pid, table);
    if (sub.some((id) => mine.has(id) || isAgentProc(byPid.get(id)))) return false;
    if (folders.length) {
      const curTree = new Set(treeOf(curTop, table));
      const otherBranch = sub.some((id) => id !== cand.pid && !curTree.has(id) && folders.some((f) => matchesDir(byPid.get(id)?.cmd, f)));
      if (otherBranch) return false;
    }
    return true;
  };
  let top = pid;
  for (let i = 0; i < 20; i++) {
    let parent = byPid.get(byPid.get(top)?.ppid);
    if (!parent || mine.has(parent.pid)) break;
    if (safeParent(parent, top)) { top = parent.pid; continue; }
    // On Windows npm/concurrently/startHidden insert `cmd.exe /d /s /c ...` between node processes; walk through only when a safe server/runner sits above it.
    let hops = 0;
    while (parent && !mine.has(parent.pid) && isWrapper(parent) && hops < 3) {
      parent = byPid.get(parent.ppid);
      hops++;
    }
    if (safeParent(parent, top)) { top = parent.pid; continue; }
    break;
  }
  return top;
}

/** `top` and everything below it, top first. */
function treeOf(top, table) {
  const tree = [top];
  for (let i = 0; i < tree.length; i++) for (const p of table) if (p.ppid === tree[i] && !tree.includes(p.pid)) tree.push(p.pid);
  return tree;
}

function stopTree(top, tree) {
  if (isWindows) { try { sh('taskkill', ['/PID', String(top), '/T', '/F']); } catch { /* gone already */ } return; }
  const signal = (sig) => { for (const pid of tree) { try { process.kill(pid, sig); } catch { /* gone already */ } } };
  signal('SIGTERM');
  for (let t = 0; t < 15 && tree.some(alive); t++) sleep(100);
  signal('SIGKILL');
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Waits (up to WAIT_MS) for every stopped process to be gone: on Windows a process that is still exiting holds the folder. */
function waitUntilGone(pids) {
  for (let t = 0; t < WAIT_MS / 100 && pids.some(alive); t++) sleep(100);
  return !pids.some(alive);
}

/** Waits (up to WAIT_MS) for the port to free and the stopped processes to be gone: a process that is still exiting holds the folder. */
function waitUntilStopped(port, look, pids) {
  const done = () => !look(port).length && !pids.some(alive);
  for (let t = 0; t < WAIT_MS / 100 && !done(); t++) sleep(100);
  return !look(port).length;
}

/**
 * Stops the dev server of the session in `dir`: { port, stopped } with the number of processes stopped (0 when nothing was
 * listening), or { port, refused } for a port outside the session range. `deps` replaces the process calls (tests) and carries
 * the project's ports (`mainPort`, `firstPort`).
 */
export function stopSessionServer(dir, deps = {}) {
  const seen = new Set();
  const recPids = [pidFileOf(dir), uiLoopPidFileOf(dir)].flatMap((file) => stopRecorded(dir, deps, file, seen));
  if (recPids.length && !deps.stop) waitUntilGone(recPids);
  const r = stopByPort(dir, deps, seen);
  const folderPids = stopByFolder(dir, deps, seen);
  if (folderPids.length && !deps.stop) waitUntilGone(folderPids);
  const extra = recPids.length + folderPids.length;
  return extra ? { ...r, byPort: r.stopped, stopped: r.stopped + extra, recorded: recPids.length, byFolder: folderPids.length } : { ...r, byPort: r.stopped };
}

/** Stops only what --serve started here and still runs, never what someone else runs in the folder or on its port. The number of processes. */
export function restSessionServer(dir) {
  const gone = stopRecorded(dir, {}, pidFileOf(dir));
  if (gone.length) { gone.push(...stopRecorded(dir, {}, uiLoopPidFileOf(dir), new Set(gone))); waitUntilGone(gone); }
  return gone.length;
}

/**
 * Stops the process --serve recorded for this folder, whatever port it listens on (a server that came up on another port than the
 * .env names was never found by its port, and kept the folder busy). The number may be another program's by now, so it is only
 * stopped when it is still a server/runner process that names this folder (on Windows: the kit's own launcher, lib/hidden.mjs).
 */
function stopRecorded(dir, deps, file = pidFileOf(dir), seen = new Set()) {
  if (!existsSync(file)) return [];
  const pid = pidOf(readFileSync(file, 'utf8'));
  const { table = processTable, stop = stopTree, cwd = cwdOf } = deps;
  const all = table();
  // a look that failed says nothing: the number stays for the next time
  if (!all.length) return [];
  try { unlinkSync(file); } catch { /* read once is enough */ }
  if (!pid || seen.has(pid)) return [];
  const p = all.find((x) => x.pid === pid);
  if (!isServerProc(p) || ownLine(all).has(pid)) return [];
  const names = matchesDir(p.cmd, dir);
  if (isWindows ? !(names && /hidden\.mjs/.test(p.cmd)) : !(names || norm(cwd(pid)) === norm(dir))) return [];
  const tree = treeOf(pid, all);
  for (const x of tree) seen.add(x);
  stop(pid, tree);
  return tree;
}

function stopTops(tops, all, mine, byPid, seen, stop) {
  const gone = [];
  for (const top of tops) {
    if (seen.has(top)) continue;
    const tree = treeOf(top, all);
    if (tree.some((x) => mine.has(x) || isAgentProc(byPid.get(x)))) continue;
    for (const x of tree) seen.add(x);
    stop(top, tree);
    gone.push(...tree);
  }
  return gone;
}

function stopByPort(dir, deps, seen = new Set()) {
  const port = sessionPort(dir);
  if (port === undefined) return { port, stopped: 0 };
  if (!stoppablePort(port, deps)) return { port, refused: true, stopped: 0 };
  const { listeners = listenersOn, table = processTable, stop = stopTree, cwd = cwdOf, folders = projectFolders(dir) } = deps;
  const pids = listeners(port);
  if (!pids.length) return { port, stopped: 0 };
  const all = table(), mine = ownLine(all), byPid = new Map(all.map((p) => [p.pid, p])), others = [];
  const tops = [...new Set(pids.filter((p) => !mine.has(p) && !seen.has(p)).flatMap((p) => {
    const top = topOfServer(p, all, mine, folders);
    if (seen.has(top)) return [];
    if (ownerOf(p, top, all, dir, { cwd, folders }) !== 'other') return [top];
    others.push(p);
    return [];
  }))];
  if (!tops.length) return { port, stopped: 0, others };
  const gone = stopTops(tops, all, mine, byPid, seen, stop);
  const free = waitUntilStopped(port, listeners, deps.stop ? [] : gone);
  return { port, stopped: gone.length, free, others };
}

/** Stops remaining server/watcher processes executing a file inside `dir/` (never shells, editors, agents, bare-argument tools, or other folders). */
function stopByFolder(dir, deps, seen = new Set()) {
  const { table = processTable, stop = stopTree, cwd = cwdOf, folders = projectFolders(dir) } = deps;
  let all;
  try { all = table(); } catch { return []; }
  const mine = ownLine(all), byPid = new Map(all.map((p) => [p.pid, p])), tops = new Set();
  for (const p of all) {
    if (mine.has(p.pid) || seen.has(p.pid) || !isServerProc(p)) continue;
    const isLauncher = /hidden\.mjs/.test(p.cmd ?? '') && matchesDir(p.cmd, dir);
    if (!isLauncher && !matchesDirSubpath(p.cmd, dir)) continue;
    const top = topOfServer(p.pid, all, mine, folders);
    if (seen.has(top) || ownerOf(p.pid, top, all, dir, { cwd, folders }) === 'other') continue;
    tops.add(top);
  }
  return tops.size ? stopTops(tops, all, mine, byPid, seen, stop) : [];
}

/** The line the session script prints for what stopSessionServer did ('' when there was nothing to say). */
export function stopMessage(r) {
  // only the recorded one was stopped (its port was not the session's, or nothing listened there)
  if (r.recorded && (r.refused || r.stopped === r.recorded)) return `Stopped the dev server --serve started (${r.recorded} process${r.recorded === 1 ? '' : 'es'}).`;
  if (r.refused && !r.stopped) return `Port ${r.port} in the session's .env is not a session port, so nothing was stopped.`;
  const left = r.others?.length ? `Port ${r.port} is used by a server that runs from another folder (process ${r.others.join(', ')}), so it was left running.` : '';
  if (!r.stopped) return left;
  if (!r.byPort && r.byFolder) return [`Stopped the dev server running in the session folder (${r.stopped} process${r.stopped === 1 ? '' : 'es'}).`, left].filter(Boolean).join(' ');
  const what = `Stopped the dev server on port ${r.port} (${r.stopped} process${r.stopped === 1 ? '' : 'es'}).`;
  return [r.free === false ? `${what} The port is still in use after ${WAIT_MS / 1000} s.` : what, left].filter(Boolean).join(' ');
}

/** The node_modules link (a junction on Windows) is unlinked by itself, never followed: the main folder's modules stay. */
export function unlinkModules(dir) {
  const link = join(dir, 'node_modules');
  let st;
  try { st = lstatSync(link); } catch { return; }
  if (st.isSymbolicLink()) unlinkSync(link);
  else if (isWindows && st.isDirectory()) { try { rmdirSync(link); } catch { /* a real folder with files: git handles it */ } }
}

const HELD = /EBUSY|EPERM|EACCES|ENOTEMPTY|Permission denied|Access is denied|Directory not empty|resource busy|unlink of file .* failed|failed to delete/i;
const NOT_WORKTREE = /is not a working tree/i;
const REMOVE_DELAYS_MS = [250, 500, 750, 1000, 1000];

/** Removes a directory only after verifying its `node_modules` junction/link is gone, so main's modules are never touched. */
function safeRmDir(dir) {
  unlinkModules(dir);
  if (lstatSync(join(dir, 'node_modules'), { throwIfNoEntry: false })?.isSymbolicLink()) return false;
  rmSync(dir, { recursive: true, force: true });
  return !existsSync(dir);
}

/** Takes the session folder away: 'removed', or 'held' when another program keeps it open (retrying transient lock errors). */
export function removeFolder(main, dir, { force = false, onRetry, delays = REMOVE_DELAYS_MS } = {}) {
  const git = (...args) => execFileSync('git', args, { cwd: main, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const prune = () => { try { git('worktree', 'prune'); } catch { /* git forgets it on the next prune */ } };
  const removeArgs = ['worktree', 'remove', ...(force ? ['--force'] : []), dir];
  const tryOnce = () => {
    unlinkModules(dir);
    git(...removeArgs);
    if (process.env.WORKFLOW_HOLD_TEST) { mkdirSync(dir, { recursive: true }); throw new Error(`error: failed to delete '${dir}': Permission denied`); }
  };
  try {
    tryOnce();
    if (!existsSync(dir)) return 'removed';
  } catch (e) {
    if (!HELD.test(`${e.stderr?.toString() ?? ''}${e.message ?? ''}`)) throw e;
    if (process.env.WORKFLOW_HOLD_TEST) { prune(); return 'held'; }
  }
  for (let i = 0; i < delays.length; i++) {
    if (i === 0 && onRetry) { try { onRetry(); } catch { /* best effort */ } }
    if (delays[i] > 0) sleep(delays[i]);
    if (!existsSync(dir)) { prune(); return 'removed'; }
    try {
      tryOnce();
      if (!existsSync(dir)) return 'removed';
    } catch (e) {
      const text = `${e.stderr?.toString() ?? ''}${e.message ?? ''}`;
      if (NOT_WORKTREE.test(text)) {
        try { if (safeRmDir(dir)) { prune(); return 'removed'; } } catch (rmErr) { if (!HELD.test(`${rmErr.code ?? ''} ${rmErr.message ?? ''}`)) throw rmErr; }
        continue;
      }
      if (!HELD.test(text)) throw e;
    }
  }
  prune();
  return existsSync(dir) ? 'held' : 'removed';
}
/** Cairvio's window leaves this among what git keeps about a folder whose game is open in Godot: taking the folder away would lose what isn't saved there. */
export function refuseOpenGame(dir) {
  let pid;
  try {
    const mark = join(resolve(dir, execFileSync('git', ['-C', dir, 'rev-parse', '--git-dir'], { encoding: 'utf8', windowsHide: true }).trim()), 'cairvio-godot.json'), open = JSON.parse(readFileSync(mark, 'utf8'));
    // Godot writes in "now" each second: after a break its number can be another program's. Before it speaks it is starting, for ten minutes at most
    const starts = !existsSync(open.now);
    if (Date.now() - statSync(starts ? mark : open.now).mtimeMs > (starts ? 600_000 : 120_000)) return;
    if (!starts) { pid = open.pid; if (pid) process.kill(pid, 0); }
  } catch (e) { if (e.code !== 'EPERM' || !pid) return; }
  throw new Error(`The game in ${dir} is open in Godot, maybe with something that isn't saved. Ask the owner to save it and close Godot, then run this again.`);
}
export const heldMessage = (dir) => inMode`../${basename(dir)} is still open in another program (a terminal or an editor window in that folder). Close it, then run: node workflow/scripts/session.mjs --clean --yes`;

/** True when `dir` holds no file and no link at any depth (only empty folders). */
function holdsNothing(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.isSymbolicLink()) return false;
    if (lstatSync(join(dir, e.name)).isSymbolicLink() || !holdsNothing(join(dir, e.name))) return false;
  }
  return true;
}
/** Empty folders go from the deepest up; rmdir never removes a file, so nothing with content can be lost. */
function removeEmptyTree(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) removeEmptyTree(join(dir, e.name));
  rmdirSync(dir);
}

/** Of the leftover folders, removes the ones that hold nothing; returns { removed, kept }. */
export function removeEmptyStrangers(dirs) {
  const removed = []; const kept = [];
  for (const d of dirs) {
    let gone = false;
    try { if (holdsNothing(d)) { removeEmptyTree(d); gone = true; } } catch { /* still open somewhere: kept */ }
    (gone ? removed : kept).push(d);
  }
  return { removed, kept };
}
