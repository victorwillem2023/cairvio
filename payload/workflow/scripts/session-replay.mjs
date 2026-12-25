// What was saved on the local main, put on top of what others landed, for a project that works with pull requests. Used by catchUp in session-core.mjs.
import '../tools/lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MAIN, ORIGIN_MAIN } from '../tools/lib/branch.mjs';

/**
 * With pull requests nothing is pushed to main, so a setting or a doc that was saved on the local main waits there until the next pull
 * request takes it along. Until then it is put on top of what others landed. `taken`: the last commit of a pull request that
 * was merged just now, so what it had in it isn't put on top once more. `git`, `gitQuiet`: from session-core.mjs, which uses this file.
 */
export function replayOwn(ctx, taken, { git, gitQuiet }) {
  const m = ctx.main, tmp = join(dirname(m), `${ctx.PREFIX}-main-on-top`), not = taken ? [`^${taken}`] : [];
  if (existsSync(tmp)) throw new Error(`${tmp} is left from an attempt that was interrupted. Remove it (git worktree remove --force "${tmp}") and try again.`);
  const old = git(m, 'rev-parse', MAIN);
  // what someone settled in a merge of their own is in no other commit, and a replay would drop it
  const settled = git(m, 'rev-list', '--merges', `${ORIGIN_MAIN}..${MAIN}`, ...not).split('\n').find((c) => c && git(m, 'show', '--cc', '--format=', c));
  if (settled) throw new Error(`The local ${MAIN} has a merge with changes of its own (${git(m, 'log', '-1', '--format=%h %s', settled)}), and GitHub has newer work, so ${MAIN} was left as it is. In ${m}, run: git merge ${ORIGIN_MAIN}, settle what clashes, and try again.`);
  // main was put on top of others' work since: the same commits have other numbers in the pull request
  const had = new Set(taken ? git(m, 'cherry', taken, MAIN).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) : []);
  // only what nobody has yet: others' commits, the ones the merged pull request had, and the same change under another number stay out
  const mine = git(m, 'rev-list', '--reverse', '--no-merges', '--right-only', '--cherry-pick', `${ORIGIN_MAIN}...${MAIN}`, ...not).split('\n').filter((c) => c && !had.has(c));
  git(m, 'worktree', 'add', '--detach', tmp, ORIGIN_MAIN);
  try {
    for (const c of mine) try { git(tmp, 'cherry-pick', c); } catch {
      // all of it is there already, by way of other commits
      if (!git(tmp, 'status', '--porcelain')) { gitQuiet(tmp, 'cherry-pick', '--skip'); continue; }
      gitQuiet(tmp, 'cherry-pick', '--abort');
      throw new Error(`What was saved on the local ${MAIN} (${mine.map((x) => git(m, 'log', '-1', '--format=%s', x)).join('; ')}) and what landed on GitHub change the same lines, so ${MAIN} was left as it is. If one of your pull requests was merged on GitHub, finish that session first (--merge <topic>). Otherwise ask the owner which one counts.`);
    }
    const now = git(tmp, 'rev-parse', 'HEAD');
    if (git(m, 'branch', '--show-current') === MAIN) git(m, 'reset', '--keep', now);
    else git(m, 'update-ref', `refs/heads/${MAIN}`, now, old);
  } finally {
    gitQuiet(m, 'worktree', 'remove', '--force', tmp);
    rmSync(tmp, { recursive: true, force: true });
    gitQuiet(m, 'worktree', 'prune');
  }
  const left = Number(git(m, 'rev-list', '--count', `${ORIGIN_MAIN}..${MAIN}`));
  console.log(`main is up to date with GitHub.${left ? ` ${left} commit${left === 1 ? '' : 's'} saved here go${left === 1 ? 'es' : ''} along with the next pull request.` : ''}`);
}
