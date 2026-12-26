// Discarding an abandoned or cancelled session cleanly: stops its dev server and UI loop, salvages untracked data/,
// removes its worktree, deletes its unmerged branch, and cleans its specs and logs. Refuses to destroy uncommitted
// files or unmerged commits unless --yes is explicitly passed.
import { existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAIN } from '../tools/lib/branch.mjs';
import { archivePreCleanup, recordSessionDelivery } from '../tools/lib/history-finish.mjs';
import { inMode } from '../tools/lib/standalone.mjs';
import { dropSpecs, ensureShortcuts, folderOf, git, gitQuiet, looseFiles, main, PREFIX, sameDir, stopServer } from './session-core.mjs';
import { keepData } from './session-data.mjs';
import { branchExists } from './session-extras.mjs';
import { refuseOpenGame } from './session-game.mjs';
import { isSafeTopic } from './session-paths.mjs';
import { heldMessage, removeFolder } from './session-stop.mjs';

/** Lists uncommitted files and unmerged commits (from both the topic branch and the worktree HEAD) that discarding would delete. */
export function summarizeDiscard(topic, dir = folderOf(topic)) {
  const loose = existsSync(dir) ? looseFiles(dir) : [];
  const seen = new Map();
  const collect = (cwd, range) => {
    for (const line of gitQuiet(cwd, 'rev-list', '--oneline', range).split('\n').filter(Boolean)) {
      const sha = line.split(' ')[0];
      if (sha && !seen.has(sha)) seen.set(sha, line);
    }
  };
  if (branchExists(topic)) collect(main, `${MAIN}..${topic}`);
  if (existsSync(dir)) collect(dir, `${MAIN}..HEAD`);
  const unmerged = [...seen.values()];
  return { dir, loose, unmerged, hasWork: loose.length > 0 || unmerged.length > 0 };
}

/** Formats a plain-English summary of uncommitted and unmerged work that would be lost on discard. */
function lossSummary(topic, { loose, unmerged }) {
  const lines = [`Discarding "${topic}" would permanently delete:`];
  if (loose.length) {
    const sample = loose.slice(0, 5).join(', ') + (loose.length > 5 ? ', ...' : '');
    lines.push(`  - ${loose.length} uncommitted file${loose.length === 1 ? '' : 's'} (${sample})`);
  }
  if (unmerged.length) {
    const sample = unmerged.slice(0, 3).join('; ') + (unmerged.length > 3 ? '; ...' : '');
    lines.push(`  - ${unmerged.length} unmerged commit${unmerged.length === 1 ? '' : 's'} (${sample})`);
  }
  lines.push(inMode`Nothing was removed. To discard this session and delete these changes, run: node workflow/scripts/session.mjs --discard ${topic} --yes`);
  return lines.join('\n');
}

/** Removes the temp dev-server and UI-loop log files created for `topic`. */
function dropLogs(topic) {
  const safe = topic.replace(/[^\w.-]/g, '-');
  for (const suffix of ['dev.log', 'ui-loop.log']) {
    rmSync(join(tmpdir(), `${PREFIX}-${safe}-${suffix}`), { force: true });
  }
}

/**
 * Discards an abandoned session: stops its servers, salvages untracked data/, removes the worktree and branch,
 * and cleans up specs and logs. Refuses when uncommitted files or unmerged commits exist unless `yes` is true.
 */
export function discard(topic, yes = false) {
  if (!isSafeTopic(topic)) throw new Error(`Invalid session topic "${topic}": use a plain topic name without slashes, "..", or leading dashes.`);
  const mainCheckedOut = gitQuiet(main, 'branch', '--show-current');
  if (topic === MAIN || topic === 'main' || topic === 'master' || (mainCheckedOut && topic === mainCheckedOut)) {
    throw new Error(`Cannot discard the main branch "${topic}".`);
  }
  const dir = folderOf(topic);
  if (sameDir(dir, main)) throw new Error(`Refusing to discard the main project folder (${main}).`);
  const hasDir = existsSync(dir);
  const hasBranch = branchExists(topic);
  if (!hasDir && !hasBranch) throw new Error(`${dir} is not there.`);
  if (hasDir) refuseOpenGame(dir);
  const summary = summarizeDiscard(topic, dir);
  if (summary.hasWork && !yes) throw new Error(lossSummary(topic, summary));
  const head = hasDir ? gitQuiet(dir, 'rev-parse', 'HEAD') || null : gitQuiet(main, 'rev-parse', topic) || null;
  try {
    archivePreCleanup(main, { mainDir: main, worktreeDir: dir, topic, candidateCommit: head, origin: 'session:discard' });
    recordSessionDelivery(main, { mainDir: main, topic, status: 'abandoned', candidateCommit: head, note: 'session discarded', origin: 'session:discard' });
  } catch { /* history recording never blocks discarding a session */ }
  if (hasDir) { stopServer(dir); keepData(main, dir); }
  dropSpecs(topic, [main, ...(hasDir ? [dir] : [])]);
  dropLogs(topic);
  const held = hasDir && removeFolder(main, dir, { force: true, onRetry: () => stopServer(dir) }) === 'held';
  ensureShortcuts();
  if (hasBranch) {
    try { git(main, 'branch', '-D', topic); }
    catch (e) { if (!held) throw e; console.log(`Branch "${topic}" is kept: git still sees it in use.`); }
  }
  console.log(held ? heldMessage(dir) : `Session "${topic}" is discarded and cleaned up.`);
}
