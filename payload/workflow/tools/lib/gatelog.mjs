// What each check of the gate stopped and what it cost in time, a line per run in git's common folder (cairvio-gate-runs.jsonl):
// no commit, and every session folder of the project writes to the same file. So "does this check still help?" is answered with
// numbers. Only names, times, the branch and git's mark of the files are kept, never what a check printed: that could hold a secret.
import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

export const FILE = 'cairvio-gate-runs.jsonl';
const KEEP = 2000; // runs: a few months of work
const isRun = (r) => r && typeof r === 'object' && typeof r.at === 'string' && r.took && typeof r.took === 'object' && Array.isArray(r.advised);

const linesOf = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : []);

/** The last KEEP runs in `file`, oldest first; a line that can't be read is left out. */
export const readRuns = (file) => linesOf(file).slice(-KEEP)
  .map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(isRun);

/** Adds one run: { at, branch, ship, took: { check: seconds }, stopped: check or null, advised: [check], tree: git's mark of the files }. `took`: the checks that really ran. */
export function recordRun(file, run) {
  appendFileSync(file, `${JSON.stringify(run)}\n`);
  // shortened once in thousands of runs, in one step: session folders add lines at the same time
  const lines = linesOf(file);
  if (lines.length < 2 * KEEP) return;
  const short = `${file}.${process.pid}`;
  try { writeFileSync(short, `${lines.slice(-KEEP).join('\n')}\n`); renameSync(short, file); }
  finally { rmSync(short, { force: true }); } // Windows refuses the rename while another gate reads: a later run shortens it
}

/**
 * Per check: { name, runs, stops, advice, seconds (all runs together) }, the most stops first, then the most time. The same check
 * stopping the same branch run after run is one stop, until it lets that branch through: an agent trying again caught nothing new.
 */
export function perCheck(runs) {
  const rows = new Map(), open = new Set();
  for (const r of runs) {
    for (const [name, seconds] of Object.entries(r.took)) {
      const row = rows.get(name) ?? { name, runs: 0, stops: 0, advice: 0, seconds: 0 };
      rows.set(name, row);
      row.runs++;
      row.seconds += Number(seconds) || 0;
      for (const [kind, hit] of [['stops', r.stopped === name], ['advice', r.advised.includes(name)]]) {
        const key = `${kind}\n${r.branch}\n${name}`;
        if (hit && !open.has(key)) row[kind]++;
        if (hit) open.add(key); else open.delete(key);
      }
    }
  }
  return [...rows.values()].sort((a, b) => b.stops - a.stops || b.seconds - a.seconds || a.name.localeCompare(b.name));
}

/** `gate --stops` as text. */
export function stopLines(runs) {
  if (!runs.length) return ['No gate run is recorded yet: each run from now on is.'];
  const time = (s) => (s < 60 ? `${s.toFixed(1)}s` : `${Math.round(s / 60)} min`);
  const rows = perCheck(runs), wide = Math.max(...rows.map((r) => r.name.length));
  const quiet = rows.filter((r) => !r.stops && !r.advice);
  return [`${runs.length} gate run${runs.length === 1 ? '' : 's'} since ${runs[0].at.slice(0, 10)}. A check that stopped the same work several times in a row counts once.`,
    ...rows.filter((r) => r.stops || r.advice).map((r) => `  ${r.name.padEnd(wide)}  stopped ${r.stops}, advised ${r.advice}, took ${time(r.seconds)} in ${r.runs} run${r.runs === 1 ? '' : 's'}`),
    ...(quiet.length ? [`Never found anything (${quiet.length}): ${quiet.map((r) => `${r.name} ${time(r.seconds)}`).join(', ')}`] : [])];
}
