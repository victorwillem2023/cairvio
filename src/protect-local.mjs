// Local branch protection installed automatically by `cairvio new`, `cairvio init`, and `cairvio sync`.
// Never overwrites a custom pre-push hook written by someone else, respects `session.protect: false`,
// and intentionally avoids importing payload/workflow/tools/lib/branch.mjs so module-level `MAIN` is never evaluated early.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { hookGuardsBranch, hookText, isCairvioHook, isSafeBranchName } from '../payload/workflow/tools/lib/protect.mjs';

function gitOut(cwd, ...args) {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch { return ''; }
}

function hookPathOf(root) {
  const common = gitOut(root, 'rev-parse', '--git-common-dir');
  return common ? join(resolve(root, common), 'hooks', 'pre-push') : null;
}

function detectGitDefaultBranch(root) {
  const refs = new Set(gitOut(root, 'for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin').split('\n').filter(Boolean));
  const here = (name) => refs.has(`refs/heads/${name}`), has = (name) => here(name) || refs.has(`refs/remotes/origin/${name}`);
  const online = gitOut(root, 'symbolic-ref', '--short', '--quiet', 'refs/remotes/origin/HEAD').replace(/^origin\//, '');
  if (isSafeBranchName(online) && has(online) && !(online === 'master' && !here('master') && here('main'))) return online;
  if (!has('master')) {
    if (!refs.size) { const head = gitOut(root, 'symbolic-ref', '--short', 'HEAD'); if (isSafeBranchName(head)) return head; }
    return 'main';
  }
  if (here('main') !== here('master')) return here('main') ? 'main' : 'master';
  const at = /^branch refs\/heads\/(.+)$/m.exec(gitOut(root, 'worktree', 'list', '--porcelain').split(/\r?\n\r?\n/)[0])?.[1];
  return has('main') && at !== 'master' ? 'main' : 'master';
}

function branchOf(root, projectDoc) {
  const configured = projectDoc?.git?.main;
  if (isSafeBranchName(configured)) return configured;
  return detectGitDefaultBranch(root);
}

/** Reads the local pre-push guard state without changing any file. */
export function localBranchGuardState(root, projectDoc) {
  const branch = branchOf(root, projectDoc);
  if (projectDoc?.session?.protect === false) return { state: 'disabled', branch };
  const hookPath = hookPathOf(root);
  if (!hookPath) return { state: 'no-git', branch };
  if (!existsSync(hookPath)) return { state: 'off', branch, hookPath };
  const existing = readFileSync(hookPath, 'utf8');
  if (!isCairvioHook(existing)) return { state: 'other', branch, hookPath };
  return { state: hookGuardsBranch(existing, branch) ? 'on' : 'off', branch, hookPath };
}

/** Installs or updates Cairvio's local pre-push guard for the repo's default branch, preserving custom hooks. */
export function ensureLocalBranchGuard(root, projectDoc) {
  const branch = branchOf(root, projectDoc);
  if (projectDoc?.session?.protect === false) return { state: 'disabled', branch };
  const hookPath = hookPathOf(root);
  if (!hookPath) return { state: 'no-git', branch };
  const flow = projectDoc?.session?.flow === 'pr' ? 'pr' : 'direct';
  const desired = hookText(flow, branch);
  if (existsSync(hookPath)) {
    const existing = readFileSync(hookPath, 'utf8');
    if (!isCairvioHook(existing)) return { state: 'other', branch, hookPath };
    if (existing.replace(/\r\n/g, '\n') === desired) {
      try { chmodSync(hookPath, 0o755); } catch { /* best effort on Windows */ }
      return { state: 'unchanged', branch, hookPath };
    }
  }
  mkdirSync(dirname(hookPath), { recursive: true });
  writeFileSync(hookPath, desired);
  try { chmodSync(hookPath, 0o755); } catch { /* best effort on Windows */ }
  return { state: 'installed', branch, hookPath };
}

/** Plain-English summary line for CLI setup/init/sync output. */
export function guardNote(result) {
  if (result.state === 'installed' || result.state === 'unchanged') {
    return `  Branch protection: ${result.branch} is guarded on this computer (pre-push hook). Run "cairvio protect" to add GitHub rules too.`;
  }
  if (result.state === 'other') {
    return '  Branch protection: kept your existing pre-push hook. Run "cairvio protect --print-hook" to add Cairvio\'s guard to it.';
  }
  return null;
}

/** Ensures the local pre-push guard after sync and returns a note when newly installed or left alone. */
export function syncBranchGuardNote(root, projectDoc) {
  const guard = ensureLocalBranchGuard(root, projectDoc);
  return guard.state === 'installed' || guard.state === 'other' ? guardNote(guard) : null;
}
