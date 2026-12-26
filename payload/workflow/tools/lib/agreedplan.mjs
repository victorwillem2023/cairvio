// The plan the person said yes to in Cairvio's window, for work without a card. The window leaves it in the folder of the talk
// (CAIRVIO_SHOW, app/src/engine/vows.ts). It is kept with the session folder too, so every later look, also one started
// somewhere else, judges the same work by the same plan.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const AGREED = 'agreed-plan.md';
const read = (file) => { try { return existsSync(file) ? readFileSync(file, 'utf8').trim() : ''; } catch { return ''; } };
const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** The plan agreed for the work on this branch, or nothing. */
export function agreedPlan(dir, topic, shown = process.env.CAIRVIO_SHOW) {
  const now = shown ? read(join(shown, AGREED)) : '';
  // the project's own folder holds one work after the other, so an older plan there says nothing about this one
  if (resolve(dir, git(dir, 'rev-parse', '--git-dir')) === resolve(dir, git(dir, 'rev-parse', '--git-common-dir'))) return now;
  const kept = resolve(dir, git(dir, 'rev-parse', '--git-path', 'workflow-agreed-plan.json'));
  let was = null;
  try { was = JSON.parse(read(kept)); } catch { /* none yet */ }
  const before = was?.topic === topic && typeof was.plan === 'string' ? was.plan : '';
  if (now && now !== before) try { writeFileSync(kept, JSON.stringify({ topic, plan: now })); } catch { /* it still counts for this look */ }
  return now || before;
}
