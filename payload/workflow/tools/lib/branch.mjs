// The project's main branch: `git.main` in workflow/config/project.json ("trunk", "master", "develop"), else the one the
// project's address calls its default, else main or master, whichever it has. The gate, the sessions,
// the retro and the stage read it from here, so a project whose main branch has another name works the same way.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from './config.mjs';
import { isSafeBranchName } from './protect.mjs';

/** Detects the project's default branch (main, master, or git.main) in `cwd` (default: current directory). */
export function mainBranch(cwd) {
  const ask = (...args) => { try { return execFileSync('git', args, { ...(cwd ? { cwd } : {}), encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  const root = ask('rev-parse', '--show-toplevel');
  if (!root) return 'main';
  try { const named = readConfig(root).git?.main; if (isSafeBranchName(named)) return named; } catch { /* no settings that read: the branches say it */ }
  const refs = new Set(ask('for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin').split('\n').filter(Boolean));
  const here = (name) => refs.has(`refs/heads/${name}`), has = (name) => here(name) || refs.has(`refs/remotes/origin/${name}`);
  const online = ask('symbolic-ref', '--short', '--quiet', 'refs/remotes/origin/HEAD').replace(/^origin\//, '');
  // git never renews that by itself: after master was renamed online it still names it, and then only main is here
  if (isSafeBranchName(online) && has(online) && !(online === 'master' && !here('master') && here('main'))) return online;
  if (!has('master')) {
    // unborn repo with no commits yet: HEAD names the initial branch (e.g. master)
    if (!refs.size) { const head = ask('symbolic-ref', '--short', 'HEAD'); if (isSafeBranchName(head)) return head; }
    return 'main';
  }
  if (here('main') !== here('master')) return here('main') ? 'main' : 'master';
  // both are there: the one the project's own folder is on
  const at = /^branch refs\/heads\/(.+)$/m.exec(ask('worktree', 'list', '--porcelain').split(/\r?\n\r?\n/)[0])?.[1];
  return has('main') && at !== 'master' ? 'main' : 'master';
}

/** The main branch's name, and its copy on origin. */
export const MAIN = mainBranch();
export const ORIGIN_MAIN = `origin/${MAIN}`;

/**
 * Where this change starts (`git(...args)` gives git's answer, null when it fails). On a branch: where it left main, the local
 * one or GitHub's copy, whichever is newer, so neither finished work waiting on the local main for a push nor what others pushed
 * since is counted as this change. On main itself: where it left GitHub's copy, so the change is what is not pushed yet.
 * Each falls back to the other; null when neither is there.
 */
export function changeBase(git, { main = MAIN, origin = `origin/${main}` } = {}) {
  const fromOrigin = git('merge-base', 'HEAD', origin);
  if (git('rev-parse', '--abbrev-ref', 'HEAD') === main) return fromOrigin ?? git('merge-base', 'HEAD', main);
  const fromMain = git('merge-base', 'HEAD', main);
  if (!fromMain || !fromOrigin) return fromMain ?? fromOrigin;
  // the newer one: the one the other comes before (git says so with no output, '' and not null)
  return git('merge-base', '--is-ancestor', fromOrigin, fromMain) !== null ? fromMain : fromOrigin;
}
