// How finished work gets on main: straight, or through a pull request on GitHub or a merge request on GitLab (cairvio code --work).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { needsApproval } from './runtime.mjs';
import { isCairvioHook } from '../payload/workflow/tools/lib/protect.mjs';

/** What it is now. A project that said it is for a team has someone else approve it. */
export const workOf = doc => ({ by: doc.session?.flow === 'pr' ? 'pr' : 'main', approval: doc.session?.flow === 'pr' && needsApproval(doc) });

export function readWork(what, usage) {
  const rest = [...what], said = {};
  while (rest.length) {
    const flag = rest.shift();
    if (flag in said || !['--work', '--approval', '--commit'].includes(flag)) throw Error(usage);
    said[flag] = flag === '--commit' ? true : rest.shift();
  }
  const by = { main: 'main', 'pull-request': 'pr' }[said['--work']];
  if (!by || !['yes', 'no', undefined].includes(said['--approval'])) throw Error(usage);
  return { by, approval: said['--approval'] === 'yes', commit: said['--commit'] };
}

/** Takes the pull requests out of the settings, and leaves what else a project says about its sessions. */
export function straight(doc) {
  const { flow: _flow, approval: _approval, ...session } = doc.session ?? {};
  if (Object.keys(session).length) doc.session = session; else delete doc.session;
}

/** Cairvio's own guard before a push knows which of the two it is, so it is written again. True when there is one. */
export function guardAgain(root, runtimeRoot) {
  const common = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
  const hook = join(resolve(root, common), 'hooks', 'pre-push');
  if (!existsSync(hook) || !isCairvioHook(readFileSync(hook, 'utf8'))) return false;
  const r = spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), '--project', root, 'protect', '--local'], { cwd: root, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) console.error('The guard before a push could not be renewed. Run: cairvio protect --local');
  return true;
}

/** Commits cairvio.json on its own, for a choice made in the settings. */
export function settingsCommit(root) {
  const file = join(root, 'cairvio.json');
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  return {
    mayCommit() {
      if (git('status', '--porcelain', '--', 'cairvio.json')) throw Error('cairvio.json has changes that aren’t committed. Commit them first, so nothing of yours gets mixed in.');
      // asked first, so no board is made on GitHub for a commit that can't be
      if (spawnSync('git', ['var', 'GIT_COMMITTER_IDENT'], { cwd: root, windowsHide: true }).status !== 0) throw Error('Git doesn’t know your name yet. Set it once with “git config --global user.name” and “user.email”, then try again.');
    },
    /** `before`: what to put back when git doesn't take it. */
    commitFile(message, before) {
      git('add', '--', 'cairvio.json');
      const took = git('status', '--porcelain', '--', 'cairvio.json') ? spawnSync('git', ['commit', '-q', '-m', message, '--', 'cairvio.json'], { cwd: root, encoding: 'utf8', windowsHide: true }) : null;
      if (took && took.status !== 0) { git('reset', '-q', '--', 'cairvio.json'); if (before) writeFileSync(file, before); throw Error(`Git didn’t take it: ${`${took.stderr || took.stdout || 'a hook said no'}`.trim().split('\n').at(-1)}`); }
    },
  };
}

/** Writes the choice. `commit(message, before)` commits it too. */
export function setWork({ file, text, doc, root, runtimeRoot, commit }, { by, approval }) {
  const next = structuredClone(doc);
  straight(next);
  if (by === 'pr') next.session = { ...next.session, flow: 'pr', ...(approval ? { approval: true } : doc.project?.audience === 'team' ? { approval: false } : {}) };
  if (JSON.stringify(next) !== JSON.stringify(doc)) {
    writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
    if (commit) commit(by === 'pr' ? 'Work through pull requests' : 'Work straight on main', text);
  }
  if (guardAgain(root, runtimeRoot) && by === 'main') console.log('If GitHub or GitLab has a rule that asks for pull requests on main, take it off there too (the project’s Settings).');
  console.log(by === 'pr' ? `Finished work goes through a pull request from now on${approval ? ', and waits until someone else approves it' : ''}.` : 'Finished work goes straight to main from now on. A pull request that is open can still be merged.');
}
