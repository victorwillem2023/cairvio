// One queue for this computer, over all projects: heavy work and work on the screen take turns, whoever starts it. Who waits writes
// a ticket (~/.cairvio/turns/<id>.json), and the first in line takes the lane (held-<lane>.json, made in one step, so never by two).
// A holder that crashed or was killed is passed over: its process is gone, or it gave no sign of life while someone watched. That is
// counted in looks and not by the clock, because a computer that slept makes everyone look late.
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

/** `work`: what uses the whole processor, such as tests. `screen`: what opens windows or uses the graphics card. */
export const LANES = ['screen', 'work'];
/** So many looks without a sign of life, about a second apart, and it counts as gone. */
const SILENT = 60;
/** Who can't give a sign while it works (a gate waits for its tests) is passed over after this long. */
const LONGEST = 2 * 3_600_000;

export const turnsDir = (env = process.env) => join(resolve(env.CAIRVIO_HOME || join(homedir(), '.cairvio')), 'turns');

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
};
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const gone = (file) => { try { rmSync(file, { force: true, maxRetries: 3, retryDelay: 20 }); } catch { /* its process is gone soon, and then it counts no more */ } };
/** Null when it isn't there. Windows can keep a file shut for a moment while it is replaced, and that is no reason to call it gone. */
function read(file) {
  for (let i = 0; ; i++) try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { if (e?.code === 'ENOENT' || i > 3) return null; nap(20); }
}
/** In one step, so nobody reads half of it. Windows refuses for a moment while another one reads. */
function put(file, what) {
  const next = `${file}.${process.pid}.new`;
  writeFileSync(next, JSON.stringify(what));
  for (let i = 0; ; i++) try { renameSync(next, file); return; } catch (e) { if (i > 20) { gone(next); throw e; } nap(20); }
}

/** Cut off, its command can go on for a while by itself, and until it is silent too long the turn is still taken. */
const lives = (t) => alive(t.pid) || Boolean(t.child && alive(t.child));

/** Everyone in line whose process still runs, the first one first. Reads only. */
export function inLine(dir = turnsDir()) {
  let names;
  try { names = readdirSync(dir); } catch { return []; }
  return names.filter((n) => /^\d{14}-\d+\.json$/.test(n)).sort().flatMap((n) => {
    const t = read(join(dir, n));
    if (!t || !Array.isArray(t.lanes) || !lives(t) || (t.started && !t.beats && Date.now() - t.started > LONGEST)) return [];
    return [{ ...t, id: n.slice(0, -5) }];
  });
}

/** Whether the person is busy at the computer. Only the open Cairvio window knows that; without it nothing waits for them. */
export function personHere(dir = turnsDir()) {
  const p = read(join(dir, 'person.json'));
  return Boolean(p && !p.away && alive(p.pid));
}

/** Already inside a turn: what a command starts goes along with it, or it would wait for itself. */
const inside = (dir) => { const id = process.env.CAIRVIO_TURN; return id === 'none' || Boolean(id && inLine(dir).some((t) => t.id === id && t.started)); };

/**
 * Waits for a turn and takes it: { id, free(), beat(), runs(pid) }, or null when it didn't come within `waitMs`. `quiet`: it also waits until the
 * person is away or lets it go. `beats`: it promises a sign of life while it works. `onWait` hears now and then who goes first.
 */
export function takeTurn({ lanes, what, folder = process.cwd(), quiet = false, beats = false, waitMs, dir = turnsDir(), pollMs = 1000, onWait }) {
  if (inside(dir)) return { id: null, free() {}, beat() {}, runs() {} };
  mkdirSync(dir, { recursive: true });
  const since = Date.now(), wanted = LANES.filter((l) => lanes.includes(l)), taken = [];
  let id = `${String(since).padStart(14, '0')}-${process.pid}`;
  while (read(join(dir, `${id}.json`))) id = `${String(Number(id.split('-')[0]) + 1).padStart(14, '0')}-${process.pid}`;
  const file = join(dir, `${id}.json`), go = join(dir, `${id}.go`);
  const ticket = { pid: process.pid, lanes: wanted, what, folder, since, beats: true, ...(quiet ? { quiet: true } : {}) };
  const held = (lane) => join(dir, `held-${lane}.json`);
  const beat = () => { try { utimesSync(file, new Date(), new Date()); } catch { /* the next one */ } };
  const free = () => { for (const l of taken.splice(0)) if (read(held(l))?.id === id) gone(held(l)); gone(go); gone(file); };
  // what a program left that was cut off
  for (const n of readdirSync(dir)) { const pid = /^\d{14}-(\d+)\.(?:json|go)/.exec(n)?.[1]; if (pid && !alive(Number(pid)) && !lives(read(join(dir, n.replace(/\.go$/, '.json'))) ?? {})) gone(join(dir, n)); }
  put(file, ticket);

  const seen = new Map(); // a ticket -> its last sign of life, and for how many looks that stayed the same
  const silent = (t) => {
    if (!t.beats) return false;
    let at = 0;
    try { at = statSync(join(dir, `${t.id}.json`)).mtimeMs; } catch { return true; }
    const was = seen.get(t.id), same = was?.at === at ? was.same + 1 : 0;
    seen.set(t.id, { at, same });
    return same >= SILENT;
  };
  /** Takes a lane. One held by somebody who isn't in line anymore is cleared first. */
  const grab = (lane, line) => {
    const now = read(held(lane));
    if (now && !line.some((t) => t.id === now.id)) {
      const away = `${held(lane)}.${process.pid}.old`;
      try { renameSync(held(lane), away); } catch { return false; }
      // someone else cleared it and took it in between: it goes back
      if (read(away)?.id !== now.id) { try { renameSync(away, held(lane)); } catch { /* theirs again */ } return false; }
      gone(away);
    }
    try { writeFileSync(held(lane), JSON.stringify({ id }), { flag: 'wx' }); taken.push(lane); return true; } catch { /* taken */ }
    // cut off while it was written: nobody holds it
    try { if (!read(held(lane)) && Date.now() - statSync(held(lane)).mtimeMs > 10_000) gone(held(lane)); } catch { /* free already */ }
    return false;
  };

  try {
    for (let told = 0; ;) {
      const line = inLine(dir).filter((t) => t.id === id || !silent(t));
      const mayGo = !quiet || read(go) !== null || !personHere(dir);
      // who waits for the person to leave holds nobody up
      const first = line.filter((t) => t.id < id && t.lanes.some((l) => wanted.includes(l)) && (t.started || !t.waitsForYou));
      const holders = line.filter((t) => t.id > id && t.started && t.lanes.some((l) => wanted.includes(l)));
      if (mayGo && !first.length && !holders.length && wanted.every((l) => grab(l, line))) {
        put(file, { ...ticket, started: Date.now(), beats });
        return { id, free, beat, runs(child) { put(file, { ...ticket, started: Date.now(), beats, child }); } };
      }
      for (const l of taken.splice(0)) gone(held(l));
      if (Boolean(ticket.waitsForYou) !== !mayGo) { if (mayGo) delete ticket.waitsForYou; else ticket.waitsForYou = true; put(file, ticket); } else beat();
      const now = Date.now();
      if (now - since >= waitMs) { free(); return null; }
      if (onWait && now - told >= 60_000) { told = now; onWait({ first: [...first, ...holders].sort((a, b) => (b.started ? 1 : 0) - (a.started ? 1 : 0)), person: !mayGo, since }); }
      nap(Math.min(pollMs, Math.max(1, waitMs - (now - since))));
    }
  } catch (e) { free(); throw e; }
}

/** Lets what waits for the person go now. */
export function letGo(id, dir = turnsDir()) { if (/^\d{14}-\d+$/.test(id) && read(join(dir, `${id}.json`))) writeFileSync(join(dir, `${id}.go`), 'true'); }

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
  const was = process.env.CAIRVIO_TURN;
  if (turn?.id) process.env.CAIRVIO_TURN = turn.id;
  try { return fn(); } finally { if (turn?.id) { if (was === undefined) delete process.env.CAIRVIO_TURN; else process.env.CAIRVIO_TURN = was; } turn?.free(); }
}
