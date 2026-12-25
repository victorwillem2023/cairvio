// Keep PRs in their original session until GitHub confirms the reviewed commit landed.
import { landed } from '../tools/pilot.mjs';
import { requireReview } from '../tools/lib/reviewstate.mjs';
import { archivePreCleanup, recordSessionDelivery } from '../tools/lib/history-finish.mjs';
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { treeOf } from '../tools/lib/shippass.mjs';
import { findTrackedSessionForBranch, readSessionView, sessionIdOf } from '../tools/lib/history-session.mjs';
import { git, gitQuiet, gh, ghRun, folderOf, main, FLOW, mainState, catchUp, cardOf, sayPartial, moveAndSay,
  looseWork, stopServer, ensureShortcuts, dropSpecs, isAncestor } from './session-core.mjs';
import { readConfig } from '../tools/lib/config.mjs';
import { MAIN } from '../tools/lib/branch.mjs';
import { orcaNote } from './session-adopt.mjs';
import { heldMessage, removeFolder } from './session-stop.mjs';
import { refuseOpenGame } from './session-game.mjs';
import { inMode } from '../tools/lib/standalone.mjs';
import { shareProof } from '../tools/lib/proof.mjs';

/** The pull-request flow's finish: the checked branch goes to origin (its own branch, so rewriting it is fine) and becomes a pull request. */
export async function openPullRequest(topic, dir, card, subject, o) {
  try { git(dir, 'push', '--force-with-lease', '-u', 'origin', `${topic}:${topic}`); }
  catch (e) { throw new Error(`origin did not take branch "${topic}" (${(e.stderr?.toString() ?? '').trim().split('\n').pop() || 'refused'}).`); }
  const seen = ghRun(['pr', 'view', topic, '--json', 'url,state', '--jq', 'select(.state=="OPEN") | .url']);
  const url = seen.status === 0 && seen.stdout.trim() ? seen.stdout.trim() : gh('pr', 'create', '--base', MAIN, '--head', topic, '--fill');
  git(main, 'config', 'branch.' + topic + '.kitPR', url);
  git(main, 'config', 'branch.' + topic + '.kitPartial', o.partial?.trim() ?? '');
  recordSessionDelivery(main, {
    mainDir: main,
    topic,
    status: 'pr_opened',
    candidateCommit: git(dir, 'rev-parse', 'HEAD'),
    prUrl: url,
    note: o.partial?.trim() ?? null,
    origin: 'session:pr',
  });
  if (card && o.partial !== undefined) await sayPartial(card, `Pull request: ${url} (${subject}). Still open: ${o.partial.trim()}`);
  else if (card) await moveAndSay(card, 'Waiting for your check', `Pull request: ${url} (${subject})`);
  orcaNote(dir, 'in-review', `pull request: ${url}`);
  console.log(inMode`Pull request: ${url}\nGitHub runs the checks on it; the session folder stays for fixes (finish again to update it).\nAfter checks and required reviews pass, on the owner’s word: node workflow/scripts/session.mjs --merge ${topic}`);
  console.log(shareProof({ topic, url, base: git(dir, 'merge-base', MAIN, 'HEAD'), head: git(dir, 'rev-parse', 'HEAD'), git: (...args) => git(dir, ...args), gh: ghRun }));
}

function pullRequest(ref, topic, head) {
  const pr = JSON.parse(gh('pr', 'view', ref, '--json', 'url,number,state,headRefOid,headRefName,baseRefName,isCrossRepository,isDraft,reviewDecision,mergeCommit'));
  if (!Number.isInteger(pr.number) || pr.isCrossRepository !== false || pr.baseRefName !== MAIN || pr.headRefName !== topic || pr.headRefOid !== head) {
    throw new Error('The pull request does not match the local branch, commit and target. Review the changes before merging.');
  }
  return pr;
}

function requestMerge(pr, head, team) {
  if (pr.state !== 'OPEN' || pr.isDraft) throw new Error('Only an open, ready pull request can merge.');
  if (pr.reviewDecision === 'CHANGES_REQUESTED' || pr.reviewDecision === 'REVIEW_REQUIRED' || (team && pr.reviewDecision !== 'APPROVED')) {
    throw new Error(inMode`Waiting for review approval. Check the pull request and the repository review rule (npm run protect -- --check).`);
  }
  const id = pr.url;
  const checks = ghRun(['pr', 'checks', id, '--json', 'name,bucket']);
  const said = ((checks.stdout ?? '') + (checks.stderr ?? '')).trim();
  if (checks.error || checks.status !== 0 || /no checks reported/i.test(said)) {
    throw new Error(checks.status === 8 ? 'Checks are still running. Try again when they finish.' : 'The checks are not green, so it is not merged:\n' + (said || checks.error?.message));
  }
  const results = JSON.parse(checks.stdout || '[]');
  if (!results.some(c => c.bucket === 'pass') || results.some(c => !['pass', 'skipping'].includes(c.bucket))) {
    throw new Error('Waiting for successful pull request checks.');
  }
  if (team && !results.some(c => c.name === 'gate' && c.bucket === 'pass')) {
    throw new Error('Waiting for the team gate to pass.');
  }
  gh('pr', 'merge', id, '--squash', '--match-head-commit', head);
}

function verifyOpenPullRequestWorktree(dir, topic, head, pr) {
  if (!existsSync(dir)) {
    throw new Error(`Session folder "${dir}" is missing for open pull request "${topic}". Restore the worktree (git worktree add "${dir}" "${topic}"), run gate and review, then rerun --merge ${topic}.`);
  }
  const norm = (p) => {
    const r = (realpathSync.native ?? realpathSync)(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  const mainCommon = gitQuiet(main, 'rev-parse', '--git-common-dir');
  const dirCommon = gitQuiet(dir, 'rev-parse', '--git-common-dir');
  if (!mainCommon || !dirCommon || norm(resolve(main, mainCommon)) !== norm(resolve(dir, dirCommon))) {
    throw new Error(`Session folder "${dir}" does not belong to this Git repository. Restore the real worktree for "${topic}" before merging.`);
  }
  if (gitQuiet(dir, 'branch', '--show-current') !== topic) {
    throw new Error(`Session folder "${dir}" is not on branch "${topic}". Check out "${topic}" and rerun --merge ${topic}.`);
  }
  const branchSession = sessionIdOf(main, topic);
  const tracked = findTrackedSessionForBranch(main, { topic, prUrl: pr?.url ?? null });
  if (tracked.status === 'ambiguous') {
    throw new Error(`Ambiguous tracked sessions (${tracked.sessions.length}) for "${topic}" (${pr?.url ?? 'PR'}). Reconcile local history before merging.`);
  }
  if (tracked.status === 'matched') {
    if (!branchSession) {
      throw new Error(`Tracked session identity is missing on branch "${topic}" (expected ${tracked.session.sessionId}). Restore with: git config branch.${topic}.kitSessionId ${tracked.session.sessionId}`);
    }
    if (branchSession !== tracked.session.sessionId) {
      throw new Error(`Session ID mismatch on branch "${topic}": branch has ${branchSession}, but PR is bound to ${tracked.session.sessionId}.`);
    }
  } else if (branchSession) {
    const view = readSessionView(main, { sessionId: branchSession });
    if (view && view.topic !== topic) {
      throw new Error(`Session ID mismatch on branch "${topic}": ${branchSession} belongs to topic "${view.topic}".`);
    }
  }
  if (looseWork(dir)) {
    throw new Error(`Session folder "${dir}" has uncommitted changes. Commit or clean them, rerun gate and review, then rerun --merge ${topic}.`);
  }
  const wtHead = gitQuiet(dir, 'rev-parse', 'HEAD');
  if (wtHead !== head) {
    throw new Error(`Session folder "${dir}" is at ${wtHead || 'unknown'} instead of pull request head ${head}. Sync the worktree and rerun --merge ${topic}.`);
  }
  const headTree = git(dir, 'rev-parse', `${head}^{tree}`);
  if (treeOf(dir) !== headTree) {
    throw new Error(`Session folder "${dir}" tree does not match pull request head ${head}.`);
  }
  requireReview(dir, { tree: headTree });
}

export async function merge(topic) {
  if (FLOW !== 'pr') throw new Error(inMode`This project sends features straight to main (node workflow/scripts/session.mjs --push).`);
  if (topic === MAIN || topic.startsWith('-')) throw new Error('Name the session branch to merge.');
  const dir = folderOf(topic);
  const head = git(main, 'rev-parse', '--verify', 'refs/heads/' + topic);
  const ref = gitQuiet(main, 'config', '--get', 'branch.' + topic + '.kitPR') || topic;
  let pr = pullRequest(ref, topic, head);
  if (pr.state !== 'MERGED') {
    verifyOpenPullRequestWorktree(dir, topic, head, pr);
    requestMerge(pr, head, readConfig(main).project?.audience === 'team');
    pr = pullRequest(pr.url, topic, head);
  }
  if (pr.state !== 'MERGED' || !pr.mergeCommit?.oid) {
    console.log('Merge not confirmed. Session kept. Check the pull request and rerun --merge once it lands.');
    return;
  }
  catchUp(mainState(true));
  if (!isAncestor(main, pr.mergeCommit.oid, MAIN)) throw new Error('The merge is not on local main yet. Session kept.');
  const card = cardOf(topic);
  const partial = gitQuiet(main, 'config', '--get', 'branch.' + topic + '.kitPartial');
  archivePreCleanup(main, { mainDir: main, worktreeDir: existsSync(dir) ? dir : null, topic, candidateCommit: head, origin: 'session:merge' });
  recordSessionDelivery(main, {
    mainDir: main,
    topic,
    status: partial ? 'partial' : 'landed',
    candidateCommit: head,
    landedCommit: pr.mergeCommit.oid,
    prUrl: pr.url,
    note: partial || null,
    verifyMainAdvanced: true,
    origin: 'session:merge',
  });
  landed(main, topic, partial);
  const current = gitQuiet(main, 'rev-parse', '--verify', 'refs/heads/' + topic);
  if (current !== head || (existsSync(dir) && (gitQuiet(dir, 'branch', '--show-current') !== topic || looseWork(dir)))) {
    console.log('New local work detected. The session, specs and branch are kept.');
  } else {
    gitQuiet(main, 'push', '--force-with-lease=refs/heads/' + topic + ':' + head, 'origin', '--delete', topic);
    if (existsSync(dir)) { stopServer(dir); if (removeFolder(main, dir, { onRetry: () => stopServer(dir) }) === 'held') console.log(heldMessage(dir)); ensureShortcuts(); }
    gitQuiet(main, 'branch', '-D', topic);
    dropSpecs(topic, [main]);
  }
  if (partial) await sayPartial(card, 'Merged into main. Still open: ' + partial);
  else await moveAndSay(card, 'Done', 'Merged into main.');
  console.log('Merged "' + topic + '" into ' + MAIN + '.');
}
