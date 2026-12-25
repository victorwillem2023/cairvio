// Protecting main: the GitHub rule (main is never deleted or rewritten) and the same guard on this computer, as a git hook.
// Pure: text and objects in and out. workflow/tools/protect.mjs talks to GitHub and writes the hook.
import { inMode } from './standalone.mjs';

export const RULE_NAME = 'main is never deleted or rewritten';

/** Whether another person has to approve a pull request before it lands. A team can say no to that. */
export const needsApproval = (config) => config?.session?.approval === true || (config?.project?.audience === 'team' && config?.session?.approval !== false);

/** Whether a workflow runs for a pull request: by its own trigger, or by a push to any branch. One that can't be read counts. */
export function watchesPulls(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').map((l) => l.replace(/(^|\s)#.*$/, '')).filter((l) => l.trim());
  const at = lines.findIndex((l) => /^["']?on["']?\s*:/.test(l));
  if (at < 0) return true;
  const end = lines.findIndex((l, i) => i > at && /^[^\s-]/.test(l)), on = lines.slice(at, end < 0 ? undefined : end).join('\n');
  if (/\bpull_request(?:_target)?\b/.test(on)) return true;
  const push = /(?:^|\n)(\s+)["']?push["']?\s*:([^\n]*(?:\n\1\s+[^\n]*)*)/.exec(on);
  // "on: push" and "on: [push]" are every branch; with a list of branches or tags only a pattern can hold the session's
  if (!push) return /\bpush\b/.test(on);
  return !/\b(?:branches|tags)\s*:/.test(push[2]) || /\*|\bbranches-ignore\s*:/.test(push[2]);
}

/** What looks at a pull request on GitHub, from the files in its commit: anything at all, and Cairvio's own gate. A rule may only ask for a check that runs. */
export function checksOf(git, commit) {
  const files = (git('ls-tree', '--name-only', commit, '.github/workflows/') || '').split('\n').filter((f) => /\.ya?ml$/.test(f) && watchesPulls(git('show', `${commit}:${f}`)));
  return { any: files.length > 0, gate: files.some((f) => /\/(?:cairvio-)?gate\.ya?ml$/.test(f)) };
}

const OURS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
/**
 * Who of the project asks for a change, and who approved this very commit: the last word of each person counts. GitHub's own decision is only there
 * when a rule asks for reviews, and in a public project anyone can write one.
 */
export function reviewsOf({ reviewDecision, reviews, headRefOid }) {
  const last = new Map();
  for (const r of reviews ?? []) if (OURS.has(r.authorAssociation) && ['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(r.state)) last.set(r.author?.login ?? 'Someone', r);
  const who = (state) => [...last].filter(([, r]) => r.state === state && (state !== 'APPROVED' || !r.commit?.oid || r.commit.oid === headRefOid)).map(([name]) => name);
  const asks = who('CHANGES_REQUESTED'), approved = who('APPROVED');
  return { asks, approved, asked: asks.length > 0 || reviewDecision === 'CHANGES_REQUESTED', ok: reviewDecision === 'APPROVED' || (!reviewDecision && approved.length > 0 && !asks.length) };
}

/** The body of the GitHub ruleset: the default branch may not be deleted and takes only pushes that add to it (no force push). */
export function ruleset(flow = 'direct', team = false, gate = true) {
  const rules = [{ type: 'deletion' }, { type: 'non_fast_forward' }];
  // the pull-request flow: nothing reaches main before the gate passed on GitHub
  if (flow === 'pr' && gate) rules.push({ type: 'required_status_checks', parameters: { required_status_checks: [{ context: 'gate' }], strict_required_status_checks_policy: false } });
  if (flow === 'pr') rules.push({ type: 'pull_request', parameters: {
    required_approving_review_count: team ? 1 : 0, dismiss_stale_reviews_on_push: team, require_code_owner_review: false,
    require_last_push_approval: false, required_review_thread_resolution: false,
  } });
  return {
    name: flow === 'pr' ? `${RULE_NAME}, and takes only ${gate ? 'checked work' : 'pull requests'}` + (team ? ' with review' : '') : RULE_NAME, target: 'branch', enforcement: 'active',
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    rules,
  };
}

/** The repository as GitHub's API names it, "owner/name". `board.repo` is that already (the installer writes it so); a bare
 *  name is put after `board.owner`. */
export function repoName(board) {
  if (board.github) return board.github; // the own board can go by another name (lib/boarduse.mjs)
  return String(board.repo).includes('/') ? board.repo : `${board.owner}/${board.repo}`;
}

/** What GitHub's answer means, in one plain line: { ok, line }. `out` is what gh printed, `status` its exit code. */
export function verdict(status, out) {
  if (status === 0) return { ok: true, line: 'GitHub: main can no longer be deleted or rewritten' };
  if (/Upgrade to GitHub|make this repository public/i.test(out)) return { ok: false, line: 'GitHub: not set. Rules for a private repository need a paid plan (GitHub Pro) or a public repository; the guard on this computer still works' };
  if (/not found|404/i.test(out)) return { ok: false, line: inMode`GitHub: not set. The repository was not found: it is not on GitHub yet (run this again after the first push), or board.owner and board.repo in workflow/config/board.json are wrong, or you are not its admin (gh auth status)` };
  if (/gh auth login|not logged in|authentication/i.test(out)) return { ok: false, line: 'GitHub: not set. gh is not signed in: gh auth login' };
  return { ok: false, line: `GitHub: not set (${String(out).trim().split('\n').pop().slice(0, 200) || 'gh failed'})` };
}

/** The pre-push hook: refuses a push that deletes main on the remote or rewrites it. Plain sh, so it runs wherever git does. */
export function hookText(flow = 'direct', main = 'main') {
  const direct = flow === 'pr' ? '\n  echo "refused: this project works with pull requests, nothing is pushed to main directly. Use: node workflow/scripts/session.mjs --finish <topic>, then --merge <topic>"; exit 1' : '';
  return `#!/bin/sh
# written by workflow/tools/protect.mjs: main on the remote is never deleted or rewritten from this computer
while read local_ref local_sha remote_ref remote_sha; do
  [ "$remote_ref" = 'refs/heads/${main.replaceAll("'", "'\\''")}' ] || continue${direct}
  case "$local_sha" in 0000000*) echo "refused: this push would delete main on the remote"; exit 1;; esac
  case "$remote_sha" in 0000000*) continue;; esac
  if ! git merge-base --is-ancestor "$remote_sha" "$local_sha" 2>/dev/null; then
    echo "refused: this push would rewrite main on the remote (a force push, or main moved there). Use: node workflow/scripts/session.mjs --push"
    exit 1
  fi
done
exit 0
`;
}
