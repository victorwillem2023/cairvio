// One queue for this computer, over all projects: heavy work and work on the screen take turns, whoever starts it. Who waits writes
// a ticket (~/.cairvio/turns/<id>.json), and the first in line takes the lane (held-<lane>.json, made in one step, so never by two).
// A holder that crashed or was killed is passed over: its process is gone, or it gave no sign of life while someone watched. That is
// counted in looks and not by the clock, because a computer that slept makes everyone look late.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { Worker } from 'node:worker_threads';

/** `work`: what uses the whole processor, such as tests. `screen`: what opens windows or uses the graphics card. */
export const LANES = ['screen', 'work'];
/** So many looks without a sign of life, about a second apart, and it counts as gone. */
const SILENT = 60;
/** Who gave no sign for this long isn't shown as busy anymore. Whether its turn is over is counted in looks. */
const STALE = 180_000;

export const turnsDir = (env = process.env) => join(resolve(env.CAIRVIO_HOME || join(homedir(), '.cairvio')), 'turns');

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
};
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const gone = (file) => { try { rmSync(file, { force: true, maxRetries: 3, retryDelay: 20 }); } catch { /* its process is gone soon, and then it counts no more */ } };
/** What a file says: null when it isn't there or is damaged, SHUT when Windows keeps it to itself for a moment. That one is there, so nobody may call it gone. */
const SHUT = Symbol('shut');
function read(file) {
  for (let i = 0; ; i++) {
    let text;
    try { text = readFileSync(file, 'utf8'); } catch (e) { if (e?.code === 'ENOENT') return null; if (i > 3) return SHUT; nap(20); continue; }
    try { return JSON.parse(text); } catch { return null; }
  }
}
/** In one step, so nobody reads half of it. Windows refuses for a moment while another one reads. */
function put(file, what) {
  const next = `${file}.${process.pid}.new`;
  writeFileSync(next, JSON.stringify(what));
  for (let i = 0; ; i++) try { renameSync(next, file); return; } catch (e) { if (i > 20) { gone(next); throw e; } nap(20); }
}

/** Cut off, its command can go on for a while by itself, and until it is silent too long the turn is still taken. */
const lives = (t) => alive(t.pid) || Boolean(t.child && alive(t.child));

const ask = (file, args) => { try { return execFileSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 10_000, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C' } }); } catch { return ''; } };
/** The command of a turn that was cut off still runs. Its number can also belong to another program by now, and that one started after the last sign of life. */
function goesOn(child, lastSign) {
  if (!alive(child)) return false;
  const began = Date.parse(process.platform === 'win32' ? ask('powershell', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${Number(child)}).StartTime.ToUniversalTime().ToString('o')`]).trim() : ask('ps', ['-o', 'lstart=', '-p', String(child)]).trim());
  return began <= lastSign + 2000;
}

/** These programs with everything they started, the last ones first. With the id of a turn, on Linux also what lost its parent: it still carries that id. */
export function treeOf(tops, turn) {
  // what ended but was never cleared away counts as gone
  const rows = ask('ps', ['-A', '-o', 'pid=,ppid=,stat=']).split('\n').map((l) => l.trim().split(/\s+/)).filter((r) => r.length > 2 && !r[2].startsWith('Z')).map((r) => r.map(Number));
  if (!rows.length) return tops.filter(alive);
  const carries = (pid) => { try { return readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0').includes(`CAIRVIO_TURN=${turn}`); } catch { return false; } };
  const tree = rows.map(([pid]) => pid).filter((pid) => tops.includes(pid) || (turn && process.platform === 'linux' && carries(pid)));
  for (let i = 0; i < tree.length; i++) for (const [pid, of] of rows) if (of === tree[i] && !tree.includes(pid)) tree.push(pid);
  return tree.reverse();
}

/** Everyone in line whose process still runs, the first one first. `shut`: it can't be read now, so it may hold any lane. Reads only. */
function everyone(dir) {
  let names;
  try { names = readdirSync(dir); } catch { return []; }
  return names.filter((n) => /^\d{14}-\d+\.json$/.test(n)).sort().flatMap((n) => {
    const id = n.slice(0, -5), pid = Number(id.split('-')[1]), t = read(join(dir, n));
    if (t === SHUT) return alive(pid) ? [{ id, pid, lanes: LANES, what: '', folder: '', since: 0, shut: true }] : [];
    return t && Array.isArray(t.lanes) && lives(t) ? [{ ...t, id }] : [];
  });
}
/** The line to show. */
export const inLine = (dir = turnsDir()) => everyone(dir).filter((t) => {
  try { return !t.shut && (t.child && alive(t.child) || Date.now() - statSync(join(dir, `${t.id}.json`)).mtimeMs < STALE); } catch { return false; }
});

/** Whether the person is busy at the computer. Only an open Cairvio window knows that, and each says it in a file of its own; without one nothing waits for them. */
export function personHere(dir = turnsDir()) {
  let names;
  try { names = readdirSync(dir); } catch { return false; }
  return names.some((n) => { const pid = Number(/^person-(\d+)\.json$/.exec(n)?.[1]); if (!pid || !alive(pid)) return false; const p = read(join(dir, n)); return Boolean(p && !p.away); });
}

/** The turn this program already runs in, or null. `none`: turns are switched off here. */
const outside = (dir) => { const id = process.env.CAIRVIO_TURN; return id && id !== 'none' ? everyone(dir).find((t) => t.id === id && (t.started || t.shut)) ?? null : null; };
/** What this program had and is done with. Windows can refuse to delete a file, and then nobody may wait for it. */
const done = new Set();
/** Gives signs of life beside the work, also while the program itself waits for a command. */
function signs(file) {
  const beside = new Worker('const { workerData: file } = require("node:worker_threads"), { utimesSync } = require("node:fs"); setInterval(() => { try { utimesSync(file, new Date(), new Date()); } catch {} }, 10000);', { eval: true, workerData: file, execArgv: [] });
  beside.on('error', () => {});
  beside.unref();
  return () => void beside.terminate();
}

/**
 * Waits for a turn and takes it: { id, free(), runs(pid) }, or null when it didn't come within `waitMs`. `quiet`: it also waits until the
 * person is away or lets it go. `onWait` hears now and then who goes first. Inside another turn it only takes what that one doesn't have.
 */
export function takeTurn({ lanes, what, folder = process.cwd(), quiet = false, waitMs, dir = turnsDir(), pollMs = 1000, onWait }) {
  const around = outside(dir), has = around?.has ?? around?.lanes ?? [], wanted = LANES.filter((l) => lanes.includes(l) && !has.includes(l));
  if (process.env.CAIRVIO_TURN === 'none' || (around && !wanted.length && (!quiet || around.quiet))) return { id: null, free() {}, runs() {} };
  // everyone takes the screen before the processor, or two could each wait for what the other one has
  if (has.includes('work') && wanted.includes('screen')) throw Object.assign(Error('This runs inside a turn without the screen. Take both at once on the outside, with --all.'), { code: 'TURN_ORDER' });
  // it would keep the turn around it for as long as the person is there
  if (around && quiet && !around.quiet) throw Object.assign(Error('This runs inside a turn that doesn’t wait for the person. Put --quiet on the outside.'), { code: 'TURN_ORDER' });
  mkdirSync(dir, { recursive: true });
  const since = Date.now(), began = performance.now(), taken = [];
  let id = `${String(since).padStart(14, '0')}-${process.pid}`;
  while (existsSync(join(dir, `${id}.json`))) id = `${String(Number(id.split('-')[0]) + 1).padStart(14, '0')}-${process.pid}`;
  const file = join(dir, `${id}.json`), go = join(dir, `${id}.go`);
  const ticket = { pid: process.pid, lanes: wanted, what, folder, since, ...(around ? { has: [...has, ...wanted] } : {}), ...(quiet || around?.quiet ? { quiet: true } : {}) };
  const held = (lane) => join(dir, `held-${lane}.json`);
  const beat = () => { try { utimesSync(file, new Date(), new Date()); } catch { /* the next one */ } };
  let still = () => {};
  const free = () => { still(); done.add(id); for (const l of taken.splice(0)) if (read(held(l))?.id === id) gone(held(l)); gone(go); gone(file); };
  for (const old of done) { const f = join(dir, `${old}.json`); if (existsSync(f)) gone(f); }
  // what a program left that was cut off
  for (const n of readdirSync(dir)) {
    const pid = Number(/^(?:\d{14}|person)-(\d+)\.(?:json|go)/.exec(n)?.[1]);
    if (!pid || alive(pid)) continue;
    const t = n.startsWith('person') ? null : read(join(dir, n.replace(/\.go$/, '.json')));
    if (t !== SHUT && !lives(t ?? {})) gone(join(dir, n));
  }
  put(file, ticket);

  const seen = new Map(); // a ticket -> its last sign of life, and for how many looks that stayed the same
  const silent = (t) => (seen.get(t.id)?.same ?? 0) >= SILENT;
  const watch = (t) => {
    let at = 0;
    try { at = statSync(join(dir, `${t.id}.json`)).mtimeMs; } catch { /* it just left, or it is shut: no sign either way */ }
    const was = seen.get(t.id), same = was?.at === at ? was.same + 1 : 0;
    seen.set(t.id, { at, same: same >= SILENT && was.same < SILENT && t.child && goesOn(t.child, at) ? 0 : same });
  };
  /** Whether nobody has this lane anymore: read again now, because the line can be older than the lane. */
  const left = (holder) => {
    if (done.has(holder)) return true;
    const t = read(join(dir, `${holder}.json`));
    return t !== SHUT && (!t || !lives(t) || silent({ id: holder }));
  };
  /** Takes a lane, and clears it first when its holder is gone. One at a time clears, so nobody clears what another one just took. */
  const grab = (lane) => {
    const file = held(lane), broom = `${file}.clear`;
    const empty = () => { const now = read(file); if (now === SHUT) return false; if (now) return left(now.id); try { return Date.now() - statSync(file).mtimeMs > 10_000; } catch { return false; } };
    if (empty()) {
      try { writeFileSync(broom, '', { flag: 'wx' }); } catch {
        // it takes a moment, so one that stays was left by a program that was cut off
        try { if (Date.now() - statSync(broom).mtimeMs > 10_000) gone(broom); } catch { /* done */ }
        return false;
      }
      try { if (empty()) gone(file); } finally { gone(broom); }
    }
    try { writeFileSync(file, JSON.stringify({ id }), { flag: 'wx' }); taken.push(lane); return true; } catch { return false; }
  };

  try {
    for (let told = -Infinity; ;) {
      const all = everyone(dir).filter((t) => t.id !== id && !done.has(t.id) && t.id !== around?.id);
      all.forEach(watch);
      const line = all.filter((t) => !silent(t) && t.lanes.some((l) => wanted.includes(l)));
      const mayGo = !quiet || existsSync(go) || !personHere(dir);
      // who waits for the person to leave holds nobody up. Inside another turn only who is busy goes first: who waits can be waiting for that turn
      const first = line.filter((t) => t.started || t.shut || (t.id < id && !t.waitsForYou && !around));
      if (mayGo && !first.length && wanted.every((l) => grab(l))) {
        put(file, { ...ticket, started: Date.now() });
        still = signs(file);
        return { id, free, runs(child) { put(file, { ...ticket, started: Date.now(), child }); } };
      }
      for (const l of taken.splice(0)) gone(held(l));
      if (Boolean(ticket.waitsForYou) !== !mayGo) { if (mayGo) delete ticket.waitsForYou; else ticket.waitsForYou = true; put(file, ticket); } else beat();
      // not by the clock on the wall, which can be set back
      const now = performance.now();
      if (now - began >= waitMs) { free(); return null; }
      if (onWait && now - told >= 60_000) { told = now; onWait({ first: first.filter((t) => !t.shut).sort((a, b) => Number(Boolean(b.started)) - Number(Boolean(a.started))), person: !mayGo, since }); }
      nap(Math.min(pollMs, Math.max(1, waitMs - (now - began))));
    }
  } catch (e) { free(); throw e; }
}

/** Lets what waits for the person go now. */
export function letGo(id, dir = turnsDir()) { if (/^\d{14}-\d+$/.test(id) && existsSync(join(dir, `${id}.json`))) writeFileSync(join(dir, `${id}.go`), 'true'); }

const long = (ms) => (ms < 60_000 ? 'less than a minute' : ms < 120_000 ? '1 minute' : `${Math.floor(ms / 60_000)} minutes`);
export const lineOf = (t, now = Date.now()) => `${t.what} (${basename(t.folder)}): ${t.started ? `busy for ${long(now - t.started)}` : `waits for ${long(now - t.since)}${t.waitsForYou ? ', until you are away from the computer' : ''}`}`;

/** What someone who waits says about it. */
export const waitWords = ({ first, person }) => (first.length ? `Waiting for a turn on this computer. First: ${first.map((t) => lineOf(t)).join('; ')}` : person ? 'Waiting until the person is away from the computer, or presses Start now in Cairvio.' : 'Waiting for a turn on this computer.');

/**
 * Runs `fn` in its turn and waits for it without letting go. Work that has to go on, such as a check, goes on without a turn after
 * `waitMs`, and also when the queue itself can't be written.
 */
export function inTurn(options, fn) {
  let turn = null;
  try { turn = takeTurn({ onWait: (w) => console.error(waitWords(w)), ...options }); } catch { /* no queue is no reason to stop */ }
  // without a turn, what it starts doesn't wait all over again
  const was = process.env.CAIRVIO_TURN, now = turn ? turn.id : 'none';
  if (now) process.env.CAIRVIO_TURN = now;
  try { return fn(); } finally { if (was === undefined) delete process.env.CAIRVIO_TURN; else process.env.CAIRVIO_TURN = was; turn?.free(); }
}
