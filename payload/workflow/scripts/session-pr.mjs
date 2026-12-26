// Keep PRs in their original session until GitHub or GitLab confirms the reviewed commit landed. What differs between the two is in tools/lib/pulls.mjs.
import { landed } from '../tools/pilot.mjs';
import { requireReview } from '../tools/lib/reviewstate.mjs';
import { archivePreCleanup, recordSessionDelivery } from '../tools/lib/history-finish.mjs';
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { treeOf } from '../tools/lib/shippass.mjs';
import { findTrackedSessionForBranch, readSessionView, sessionIdOf } from '../tools/lib/history-session.mjs';
import { git, gitQuiet, ghRun, folderOf, main, FLOW, mainState, catchUp, cardOf, sayPartial, moveAndSay,
  looseWork, stopServer, ensureShortcuts, dropSpecs, isAncestor } from './session-core.mjs';
import { readConfig } from '../tools/lib/config.mjs';
import { MAIN, ORIGIN_MAIN } from '../tools/lib/branch.mjs';
import { orcaNote } from './session-adopt.mjs';
import { heldMessage, removeFolder } from './session-stop.mjs';
import { refuseOpenGame } from './session-game.mjs';
import { keepData } from './session-data.mjs';
import { inMode } from '../tools/lib/standalone.mjs';
import { needsApproval, reviewsOf } from '../tools/lib/protect.mjs';
import { pullsOf } from '../tools/lib/pulls.mjs';
import { shareProof } from '../tools/lib/proof.mjs';

const pulls = pullsOf(main), { name: PLACE, asks: ASKS } = pulls, Asks = ASKS[0].toUpperCase() + ASKS.slice(1);

/** This computer had this commit on the session's branch once, so it sent it. */
const wasMine = (topic, commit) => gitQuiet(main, 'log', '-g', '--format=%H', `refs/heads/${topic}`, '--').split('\n').includes(commit);

/** Before a finish touches the branch: what someone else added to it on GitHub comes into the session first, to be checked with the rest. */
export function takeTheirs(topic, dir) {
  const known = (key) => gitQuiet(main, 'config', '--get', `branch.${topic}.${key}`);
  // a pull request from before kitSent was kept: what it sent is in the branch's own history
  const sent = known('kitSent'), there = (sent || known('kitPR')) && gitQuiet(dir, 'ls-remote', 'origin', `refs/heads/${topic}`).split(/\s/)[0];
  if (!there || there === sent || (!sent && wasMine(topic, there))) return;
  git(dir, 'fetch', 'origin', `refs/heads/${topic}`);
  const from = sent || git(dir, 'merge-base', there, 'HEAD');
  if (!isAncestor(dir, there, 'HEAD')) {
    try { git(dir, 'merge', '--no-edit', there); } catch {
      gitQuiet(dir, 'merge', '--abort');
      throw new Error(`Someone added work to this ${ASKS} on ${PLACE}, and it changes the same lines as this session. Nothing was sent. In ${dir}, run: git merge ${there}, settle it, and finish again.`);
    }
  }
  git(main, 'config', `branch.${topic}.kitSent`, there);
  throw new Error(`Someone added work to this ${ASKS} on ${PLACE}. It is in the session now: ${git(dir, 'log', '--format=%s', `${from}..${there}`).split('\n').join('; ')}. Show the owner what came in, run the gate and the review on it, and finish again.`);
}

/** What was saved on the local main meanwhile and goes along. */
const alongIn = (dir) => git(dir, 'log', '--format=- %s', `${ORIGIN_MAIN}..${git(dir, 'merge-base', MAIN, 'HEAD')}`);
/** What the pull request says: the commit's own text, and that. */
function bodyOf(dir) {
  const along = alongIn(dir);
  return [git(dir, 'log', '-1', '--format=%b'), along && `Also in it, saved on ${MAIN} before:\n${along}`].filter(Boolean).join('\n\n');
}

/** A finish with another subject gives an open pull request that name too, unless someone gave it one of their own on GitHub. */
function retitle(topic, url, subject) {
  const key = `branch.${topic}.kitTitle`, was = gitQuiet(main, 'config', '--get', key);
  if (!was || was === subject) return;
  if (pulls.titleOf(url) !== was) return;
  if (pulls.rename(url, subject)) git(main, 'config', key, subject);
  else console.log(`The ${ASKS} is still called "${was}" on ${PLACE}: it did not take the new name.`);
}

/** The pull-request flow's finish: the checked branch goes to origin (its own branch, so rewriting it is fine) and becomes a pull request. */
export async function openPullRequest(topic, dir, card, subject, o) {
  // the lease names what this computer sent last: work someone added there since is never written over
  const there = gitQuiet(dir, 'ls-remote', 'origin', `refs/heads/${topic}`).split(/\s/)[0], known = (key) => gitQuiet(main, 'config', '--get', `branch.${topic}.${key}`);
  // one that this computer never had is someone's
  if (there && !known('kitSent') && !wasMine(topic, there)) {
    gitQuiet(dir, 'fetch', 'origin', `refs/heads/${topic}`);
    if (!isAncestor(dir, there, 'HEAD')) throw new Error(`${PLACE} has a branch "${topic}" already, with work this session doesn't have. Nothing was sent. Ask the owner whose it is: that branch goes or gets another name on ${PLACE} first.`);
  }
  const sent = there && (known('kitSent') || there); // deleted there: it is made again
  try { git(dir, 'push', `--force-with-lease=refs/heads/${topic}:${sent}`, '-u', 'origin', `${topic}:${topic}`); }
  catch (e) { throw new Error(`origin did not take branch "${topic}" (${(e.stderr?.toString() ?? '').trim().split('\n').pop() || 'refused'}).`); }
  git(main, 'config', `branch.${topic}.kitSent`, git(dir, 'rev-parse', 'HEAD'));
  const was = pulls.openOf(topic), along = was && alongIn(dir);
  // its text there can have been changed by someone, so it stays theirs
  if (along) console.log(`Also in the ${ASKS}, saved on ${MAIN} before. Its text on ${PLACE} may not say so yet, so tell the owner:\n${along}`);
  // kept commits have names of their own: only the one the finish was given is the name of all of it
  const name = (o.keepCommits && o.subject?.trim()) || subject;
  const url = was || pulls.create({ branch: topic, title: name, body: bodyOf(dir) });
  if (!was) git(main, 'config', `branch.${topic}.kitTitle`, name); else if (!o.keepCommits || o.subject) retitle(topic, url, name);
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
  if (card && o.partial !== undefined) await sayPartial(card, `${Asks}: ${url} (${subject}). Still open: ${o.partial.trim()}`);
  else if (card) await moveAndSay(card, 'Waiting for your check', `${Asks}: ${url} (${subject})`);
  orcaNote(dir, 'in-review', `${ASKS}: ${url}`);
  console.log(shareProof({ topic, url, base: git(dir, 'merge-base', MAIN, 'HEAD'), head: git(dir, 'rev-parse', 'HEAD'), git: (...args) => git(dir, ...args), gh: ghRun }));
  // last, so a command that shows only its last lines still gives the address
  console.log(inMode`${Asks}: ${url}\n${PLACE} runs the checks on it; the session folder stays for fixes (finish again to update it).\nAfter checks and required reviews pass, on the owner’s word: node workflow/scripts/session.mjs --merge ${topic}`);
}

/** The place has everything of this session and more: someone pressed "Update branch" or added a commit. Merged is merged; an open one is looked at again here first. */
function newerThere(pr, topic, head) {
  gitQuiet(main, 'fetch', 'origin', pulls.headRef(pr.number));
  if (!isAncestor(main, head, pr.headRefOid)) return false;
  if (pr.state === 'MERGED') return true;
  const dir = folderOf(topic), newer = `The ${ASKS} got newer work on ${PLACE} (someone updated the branch or added a commit).`;
  if (!existsSync(dir) || looseWork(dir) || gitQuiet(dir, 'branch', '--show-current') !== topic) {
    throw new Error(`${newer} It could not be brought into the session: ${dir} has uncommitted work, is gone, or is on another branch. Settle that first, then run --merge ${topic} again.`);
  }
  git(dir, 'merge', '--ff-only', pr.headRefOid);
  git(main, 'config', `branch.${topic}.kitSent`, pr.headRefOid);
  throw new Error(`${newer} It is in the session folder now. Run the gate and the review on it, show the owner what came in, and then run --merge ${topic} again.`);
}

function pullRequest(ref, topic, head) {
  const pr = pulls.view(ref);
  if (!Number.isInteger(pr.number) || pr.isCrossRepository !== false || pr.baseRefName !== MAIN || pr.headRefName !== topic || (pr.headRefOid !== head && !newerThere(pr, topic, head))) {
    throw new Error(`The ${ASKS} does not match the local branch, commit and target. Review the changes before merging.`);
  }
  return pr;
}

function requestMerge(pr, head, team, own) {
  if (pr.state !== 'OPEN' || pr.isDraft) throw new Error(`Only an open, ready ${ASKS} can merge.`);
  const review = reviewsOf(pr);
  if (review.asked || pr.reviewDecision === 'REVIEW_REQUIRED' || (team && !review.ok)) {
    throw new Error(inMode`Waiting for review approval. Check the ${ASKS} and the repository review rule (npm run protect -- --check).`);
  }
  const { none, why, results } = pulls.checks(pr, own.any);
  // nothing there looks at this project, so the gate and the review that passed here are what there is
  if (none) { pulls.merge(pr, head); return; }
  if (why) throw new Error(why);
  const red = results.filter(c => c.bucket === 'fail').map(c => c.name);
  if (red.length) throw new Error(`A check on ${PLACE} failed, so it is not merged: ${red.join(', ')}. Waiting doesn't help: repair it in the session and finish again.`);
  const stopped = results.filter(c => c.bucket === 'cancel').map(c => c.name);
  if (stopped.length) throw new Error(`A check was stopped on ${PLACE} before it ended, so it is not merged: ${stopped.join(', ')}. Run it again there; nothing says yet that the work is wrong.`);
  if (!results.some(c => c.bucket === 'pass') || results.some(c => !['pass', 'skipping'].includes(c.bucket))) {
    throw new Error(`Waiting for successful ${ASKS} checks.`);
  }
  if (own.gate && !results.some(c => c.name === 'gate' && c.bucket === 'pass')) {
    throw new Error(`Waiting for the gate on ${PLACE} to pass.`);
  }
  pulls.merge(pr, head);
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
  // one that is open already still lands after the project went back to straight to main
  if (FLOW !== 'pr' && !gitQuiet(main, 'config', '--get', 'branch.' + topic + '.kitPR')) throw new Error(inMode`This project sends features straight to main (node workflow/scripts/session.mjs --push).`);
  if (topic === MAIN || topic.startsWith('-')) throw new Error('Name the session branch to merge.');
  const dir = folderOf(topic);
  // the folder goes after the merge, and what isn't saved in an open game would go with it
  if (existsSync(dir)) refuseOpenGame(dir);
  const head = git(main, 'rev-parse', '--verify', 'refs/heads/' + topic);
  const ref = gitQuiet(main, 'config', '--get', 'branch.' + topic + '.kitPR') || topic;
  let pr = pullRequest(ref, topic, head);
  if (pr.state !== 'MERGED') {
    verifyOpenPullRequestWorktree(dir, topic, head, pr);
    requestMerge(pr, head, needsApproval(readConfig(main)), pulls.watched((...a) => gitQuiet(main, ...a), head));
    pr = pullRequest(pr.url, topic, head);
  }
  if (pr.state !== 'MERGED' || !pr.mergeCommit?.oid) {
    console.log(`Merge not confirmed. Session kept. Check the ${ASKS} and rerun --merge once it lands.`);
    return;
  }
  // commits of the local main that went along in it are on the server now, in another shape
  catchUp(mainState(true), undefined, head);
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
    if (existsSync(dir)) { stopServer(dir); keepData(main, dir); if (removeFolder(main, dir, { onRetry: () => stopServer(dir) }) === 'held') console.log(heldMessage(dir)); ensureShortcuts(); }
    gitQuiet(main, 'branch', '-D', topic);
    dropSpecs(topic, [main]);
  }
  if (partial) await sayPartial(card, 'Merged into main. Still open: ' + partial);
  else await moveAndSay(card, 'Done', 'Merged into main.');
  console.log('Merged "' + topic + '" into ' + MAIN + '.');
}
