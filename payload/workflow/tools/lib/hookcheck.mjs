// Whether the stop points start. The hooks run workflow/scripts/stop-points.mjs on every commit, push and edit; a script that
// cannot load (a file it imports is missing, as after a half-applied update) exits 1, which Claude Code takes as a warning, so
// every stop turns into a pass without a word. This starts it once with --status, the harmless mode, and says so loudly when it
// does not start. Read by the installer's report and by npm run health.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { inMode, standalone } from './standalone.mjs';

/** First informative failure line from a spawnSync result, falling back to stdout/error text before 'no output'. */
export function firstWhy(r) {
  const text = String(r.stderr?.trim() || r.stdout?.trim() || r.error?.message || 'no output');
  return text.split('\n').map((l) => l.trim()).find((l) => /Error|Cannot|not found|Missing|Cairvio:/i.test(l))
    ?? (text.trim().split('\n')[0] || 'no output');
}

/** null when the stop points start (or the project has none), else the loud line to print. */
export function hookProblem(dir) {
  if (standalone?.cliBin) {
    if (standalone.projectRoot !== standalone.worktreeRoot) return null;
    const r = spawnSync(process.execPath, [standalone.cliBin, 'stop-points', '--status'], { cwd: dir, encoding: 'utf8', timeout: 20000, windowsHide: true });
    if (r.status !== 0) {
      return inMode`!!! THE STOP POINTS DO NOT START: node workflow/scripts/stop-points.mjs --status fails (${firstWhy(r).slice(0, 200)}). Until it starts, an agent's commit, push and code edit in the main folder are NOT held. Fix it before any session: run cairvio doctor, or bring back the file the error names.`;
    }
    if (standalone.agents?.length) {
      const h = spawnSync(process.execPath, [standalone.cliBin, 'harness', '--check'], { cwd: dir, encoding: 'utf8', timeout: 20000, windowsHide: true });
      if (h.status !== 0) {
        return inMode`!!! THE STOP POINTS ARE NOT WIRED: cairvio harness --check fails (${firstWhy(h).slice(0, 200)}). Until they are synced, an agent's commit, push and code edit in the main folder are NOT held. Run: cairvio sync (or cairvio harness --sync).`;
      }
    }
    return null;
  }
  if (!existsSync(join(dir, 'workflow', 'scripts', 'stop-points.mjs'))) return null;
  const r = spawnSync(process.execPath, ['workflow/scripts/stop-points.mjs', '--status'], { cwd: dir, encoding: 'utf8', timeout: 20000, windowsHide: true });
  if (r.status === 0) return null;
  return inMode`!!! THE STOP POINTS DO NOT START: node workflow/scripts/stop-points.mjs --status fails (${firstWhy(r).slice(0, 200)}). Until it starts, an agent's commit, push and code edit in the main folder are NOT held. Fix it before any session: run Cairvio update again, or bring back the file the error names.`;
}
