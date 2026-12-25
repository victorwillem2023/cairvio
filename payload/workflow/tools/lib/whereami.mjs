// Where this work stands, for `cairvio status`: what the job is, which files it really changed and which of those its plan doesn't
// name, what the last run of the checks said and whether the files changed since, who else is busy with the same files, and what the
// owner decided. All of it is read when it is asked, from git, the plan and the records of the checks, so an agent doesn't go by
// what it remembers. The decisions come from Cairvio's window: it writes them for every folder of the project in git's common folder.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { claimOf, clashes, meet, stackOf } from './claims.mjs';
import { FILE as RUNS, readRuns } from './gatelog.mjs';
import { isApproved } from './endstate.mjs';
import { changedIn, neverIn, resolverFor, sessionClaims, specOf } from './sessionclaims.mjs';
import { treeOf } from './shippass.mjs';

/** Written by the window (app/src/engine/decisions.ts), one object per line, the newest first. */
export const DECIDED = 'cairvio-decided.jsonl';
const SHOWN = { files: 6, decided: 8 };

const short = (text, most) => { const t = String(text ?? '').replace(/\s+/g, ' ').trim(); return t.length > most ? `${t.slice(0, most - 1)}…` : t; };
const few = (list) => `${list.slice(0, SHOWN.files).join(', ')}${list.length > SHOWN.files ? `, and ${list.length - SHOWN.files} more` : ''}`;
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** What a plan calls the work: its first heading, without the word "Spec" before it. */
export const jobOf = (spec) => short(/^#[ \t]+(.+)$/m.exec(String(spec ?? ''))?.[1]?.replace(/^(?:spec|plan)\s*[:—–-]\s*/i, ''), 120);

/** How long ago, in words. */
export function ago(at, now = Date.now()) {
  const min = Math.max(0, Math.round((now - Date.parse(at)) / 60_000));
  return min < 1 ? 'just now' : min < 60 ? `${min} min ago` : min < 48 * 60 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} days ago`;
}

/** The last run of the checks on this branch as one line. `tree`: the files as they are now; a run from before the tree was kept says only when it was. */
export function checksLine(runs, branch, tree, now) {
  const run = runs.findLast((r) => r.branch === branch);
  if (!run) return 'not run yet for this work';
  const since = !run.tree || !tree ? '' : run.tree === tree ? ', and no file changed since' : ', and files changed since, so it says nothing about them';
  return `${run.stopped ? `stopped at ${run.stopped}` : 'passed'} ${ago(run.at, now)}${since}`;
}

/** The newest decisions as lines. What was decided in this work itself stands first. */
export function decidedLines(all, topic) {
  const rows = [...all.filter((d) => d.topic === topic), ...all.filter((d) => d.topic !== topic)];
  return rows.slice(0, SHOWN.decided).map((d) => `  ${short(d.about, 90)}: ${short(d.chose, 110)} (${d.topic === topic ? 'in this work' : `“${short(d.talk, 40)}”`}, ${String(d.at).slice(0, 10)}${d.saved ? '' : ', not saved yet'})`);
}

const linesIn = (file) => { try { return readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }); } catch { return []; } };

/** What `cairvio status` says about the work in `dir`. On main there is no job of its own, only what was decided. */
export function whereLines({ dir, main }) {
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const common = resolve(dir, git('rev-parse', '--git-common-dir')), branch = git('branch', '--show-current');
  const lines = [], decided = linesIn(join(common, DECIDED)).filter((d) => d?.about && d.chose);
  if (branch && resolve(dir).toLowerCase() !== resolve(main).toLowerCase()) {
    const spec = specOf(main, branch, dir), approved = git('config', '--default=', '--get', `branch.${branch}.kitApproved`), open = /^- Open:[ \t]*(.+)$/im.exec(spec)?.[1]?.trim() ?? '';
    const all = sessionClaims(main), me = all.find((s) => s.topic === branch), never = neverIn(main);
    const job = jobOf(spec), changed = changedIn(dir, me?.on), code = claimOf({ changed }, never), planned = claimOf({ spec }, never, resolverFor(main));
    const extra = planned.length ? code.filter((f) => !meet([f], planned).length) : [];
    if (job) lines.push(`Job       ${job}`);
    lines.push(`Plan      ${approved || isApproved(spec) ? 'approved' : spec ? 'waits for a yes' : 'none written down in this folder'}`);
    if (open && !/^(?:none|nothing|n\/a)\.?$/i.test(open)) lines.push(`Open      ${short(open, 200)}`);
    lines.push(`Work      ${changed.length ? `${count(changed.length, 'file')} changed against main: ${few(changed)}` : 'no file changed against main yet'}`);
    if (extra.length) lines.push(`          not in the plan: ${few(extra)}`);
    lines.push(`Checks    ${checksLine(readRuns(join(common, RUNS)), branch, (() => { try { return treeOf(dir); } catch { return ''; } })())}`);
    for (const o of clashes(me?.files ?? code, all.filter((s) => s.topic !== branch), { skip: stackOf(branch, all) })) lines.push(`Beside    ${o.topic} works on the same: ${few(o.files)}`);
  }
  if (decided.length) lines.push(`Decided by the owner (material to weigh with, never a yes to a step; the newest first)`, ...decidedLines(decided, branch), ...(decided.length > SHOWN.decided ? [`  ... and ${decided.length - SHOWN.decided} more in ${join(common, DECIDED)}`] : []));
  return lines;
}
