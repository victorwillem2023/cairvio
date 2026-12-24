// What still runs of a turn on this computer (turns.mjs), also when who held it was cut off.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
};

/** So long what a command left running keeps the turn. Tests end in that time, but a daemon or a server that they started never does, and it would hold up every project. */
const LEFT = 5 * 60_000;
/** `cutOff`: when it was found. A clock that was set back doesn't make it longer. */
export const leftTooLong = (t, now = Date.now()) => Boolean(t.cutOff) && Math.abs(now - t.cutOff) >= LEFT;

/** Cut off, its command can go on for a while by itself, and until it is silent too long the turn is still taken. `under`: what the command started, found when it was gone itself. */
export const goesUnder = (t) => Boolean(t.child && alive(t.child)) || (!leftTooLong(t) && (t.under ?? []).some((u) => alive(u.pid)));
export const lives = (t) => alive(t.pid) || goesUnder(t);

const ask = (file, args, timeout = 10_000) => { try { return execFileSync(file, args, { encoding: 'utf8', windowsHide: true, timeout, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, LC_ALL: 'C' } }); } catch { return ''; } };
/** The command of a turn that was cut off still runs. Its number can also belong to another program by now, and that one started after the last sign of life. */
export function goesOn(child, lastSign) {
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

/** What a turn that was cut off left running on Windows, where the first program ends with its holder and what that one started doesn't: there a program keeps the number of its parent, also when that one is gone. `rows`: { pid, of, at } of everything that runs. */
export function leftUnder(rows, t) {
  const known = new Map((t.under ?? []).map((u) => [u.pid, u.at])), from = new Set([t.pid, t.child, ...known.keys()].filter(Boolean)), found = new Map();
  // a number can belong to another program by now: that one didn't start in this turn, or at another moment than the one that was found
  const fits = (r) => r.at >= t.started - 2000 && (known.get(r.pid) ?? r.at) === r.at;
  for (const r of rows) if (known.has(r.pid) && fits(r)) found.set(r.pid, r);
  for (let before = -1; before !== found.size;) {
    before = found.size;
    for (const r of rows) if (!found.has(r.pid) && r.pid !== t.pid && r.pid !== t.child && fits(r) && (found.has(r.of) ? r.at >= found.get(r.of).at : from.has(r.of))) found.set(r.pid, r);
  }
  return [...found.values()].map(({ pid, at }) => ({ pid, at }));
}
const RUNS = "Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | Where-Object { $_.CreationDate } | ForEach-Object { '{0} {1} {2}' -f $_.ProcessId, $_.ParentProcessId, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() }";
/** The same, asked now. Null when the computer doesn't say. */
export function stillUnder(t) {
  if (process.platform !== 'win32') return treeOf([], t.id).map((pid) => ({ pid }));
  // a computer that is busy with tests is slow to answer
  const rows = ask('powershell', ['-NoProfile', '-NonInteractive', '-Command', RUNS], 30_000).split('\n').map((l) => l.trim().split(' ').map(Number)).filter((r) => r.length === 3 && r.every(Number.isFinite)).map(([pid, of, at]) => ({ pid, of, at }));
  return rows.length ? leftUnder(rows, t) : null;
}

/** Says whether nothing of a turn runs anymore. What its command left running is written in its ticket with `write`, so everyone sees it. Asking takes a second, so what is gone is asked once. */
export function endOf(write) {
  const ended = new Set(), unsaid = new Map();
  return (id, t) => {
    if (ended.has(id)) return true;
    if (lives(t)) return false;
    if (t.started && !leftTooLong(t)) {
      const under = stillUnder({ ...t, id });
      if (under?.length) { try { write(id, { ...t, under, cutOff: t.cutOff ?? Date.now() }); } catch { /* the next look */ } return false; }
      // no answer is no proof, but nobody waits forever for one
      if (!under) { const times = (unsaid.get(id) ?? 0) + 1; unsaid.set(id, times); if (times < 3) return false; }
    }
    ended.add(id);
    return true;
  };
}
