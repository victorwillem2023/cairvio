// Local branch protection installed automatically by `cairvio new`, `cairvio init`, and `cairvio sync`.
// Never overwrites a custom pre-push hook written by someone else, and respects `session.protect: false`.
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { mainBranch } from '../payload/workflow/tools/lib/branch.mjs';
import { hookGuardsBranch, hookText } from '../payload/workflow/tools/lib/protect.mjs';

function hookPathOf(root) {
  try {
    const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return common ? join(resolve(root, common), 'hooks', 'pre-push') : null;
  } catch {
    return null;
  }
}

function branchOf(root, projectDoc) {
  return projectDoc?.git?.main || mainBranch(root);
}

/** Reads the local pre-push guard state without changing any file. */
export function localBranchGuardState(root, projectDoc) {
  const branch = branchOf(root, projectDoc);
  if (projectDoc?.session?.protect === false) return { state: 'disabled', branch };
  const hookPath = hookPathOf(root);
  if (!hookPath) return { state: 'no-git', branch };
  if (!existsSync(hookPath)) return { state: 'off', branch, hookPath };
  const existing = readFileSync(hookPath, 'utf8');
  if (!existing.includes('workflow/tools/protect.mjs')) return { state: 'other', branch, hookPath };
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
    if (!existing.includes('workflow/tools/protect.mjs')) return { state: 'other', branch, hookPath };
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
