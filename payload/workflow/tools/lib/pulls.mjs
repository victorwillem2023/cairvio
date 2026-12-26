// How finished work asks to come onto main at the place where the code lives: a pull request on GitHub, a merge request on GitLab.
// workflow/scripts/session-pr.mjs knows only the names below, so every rule about reviews and checks stands there once.
//   name, asks       "GitHub", "pull request": what a person calls them
//   headRef(n)       where git finds the newest commit of one
//   openOf(branch)   the address of the open one of this branch, or ''
//   titleOf(url)     what it is called now, or null
//   rename(url, title)   true when it took the new name
//   create({ branch, title, body })   its address
//   view(ref)        by address or branch: { url, number, state, headRefOid, headRefName, baseRefName, isCrossRepository, isDraft, reviewDecision, reviews, mergeCommit }
//   watched(git, commit)  what looks at the work there, by the files in it: { any, gate }
//   checks(pr, any)  { none } | { why } | { results: [{ name, bucket }] }
//   merge(pr, head)  joins it as one commit, only when `head` is still its newest one
import { execFileSync } from 'node:child_process';
import { MAIN } from './branch.mjs';
import { ghRun } from './gh.mjs';
import { checksOf } from './protect.mjs';
import { gitlab } from './pulls-gitlab.mjs';

const VIEW = 'url,number,state,headRefOid,headRefName,baseRefName,isCrossRepository,isDraft,reviewDecision,reviews,mergeCommit';

/** gh that must work: its output, or an error with the first line it printed. */
function gh(...args) {
  const r = ghRun(args);
  if (r.error || r.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')} failed: ${(r.stderr || r.stdout || r.error?.message || '').trim().split('\n')[0]}`);
  return `${r.stdout ?? ''}`.trim();
}

export const github = {
  name: 'GitHub',
  asks: 'pull request',
  headRef: (n) => `refs/pull/${n}/head`,
  openOf(branch) {
    const seen = ghRun(['pr', 'view', branch, '--json', 'url,state', '--jq', 'select(.state=="OPEN") | .url']);
    return seen.status === 0 ? seen.stdout.trim() : '';
  },
  titleOf(url) {
    const there = ghRun(['pr', 'view', url, '--json', 'title', '--jq', '.title']);
    return there.status === 0 ? there.stdout.trim() : null;
  },
  rename(url, title) {
    const [, host, repo, number] = /^https?:\/\/([^/]+)\/([^/]+\/[^/]+)\/pull\/(\d+)$/.exec(url) ?? [];
    return Boolean(repo) && ghRun(['api', '--hostname', host, '-X', 'PATCH', `repos/${repo}/pulls/${number}`, '-f', `title=${title}`]).status === 0;
  },
  create: ({ branch, title, body }) => gh('pr', 'create', '--base', MAIN, '--head', branch, '--title', title, '--body', body),
  view: (ref) => JSON.parse(gh('pr', 'view', ref, '--json', VIEW)),
  watched: checksOf,
  checks({ url }, any) {
    const checks = ghRun(['pr', 'checks', url, '--json', 'name,bucket']);
    const said = ((checks.stdout ?? '') + (checks.stderr ?? '')).trim(), none = /no checks reported/i.test(said);
    if (none && !any) return { none: true };
    if (checks.error || checks.status !== 0 || none) return { why: checks.status === 8 ? 'Checks are still running. Try again when they finish.' : 'The checks are not green, so it is not merged:\n' + (said || checks.error?.message) };
    return { results: JSON.parse(checks.stdout || '[]') };
  },
  merge: ({ url }, head) => { gh('pr', 'merge', url, '--squash', '--match-head-commit', head); },
};

/** The place this project's code goes to, by the address git sends it to. Without an address that says GitLab it is GitHub. */
export function pullsOf(dir) {
  const git = (...args) => { try { return execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  const own = git('config', '--get', 'cairvio.gitlab');
  // as it was typed, and as git reads it: a person can have a short name for a place
  return gitlab(git('config', '--get', 'remote.origin.url'), own) ?? gitlab(git('remote', 'get-url', 'origin'), own) ?? github;
}
