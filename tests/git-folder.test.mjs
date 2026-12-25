// A stop point reads from git's own files what it used to ask git (src/gitfolder.mjs). Whatever it answers has to be what git
// answers; where a repository is unusual it answers nothing, and git is asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readGitFolder } from '../src/gitfolder.mjs';

const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'cairvio-gitfolder-')));
test.after(() => rmSync(root, { recursive: true, force: true }));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
const run = (cwd, args, more = {}) => execFileSync('git', args, { cwd, env: { ...env, ...more }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
const plain = path => { try { path = realpathSync.native(path); } catch { path = resolve(path); } return path.replaceAll('\\', '/'); };
/** What git answers, in the shape of ours, or null when it refuses. */
const byGit = (cwd, more) => {
  try {
    const [top, common] = run(cwd, ['rev-parse', '--show-toplevel', '--git-common-dir'], more).split(/\r?\n/);
    const worktrees = run(cwd, ['worktree', 'list', '--porcelain'], more).split(/\r?\n/).filter(l => l.startsWith('worktree ')).map(l => plain(l.slice(9)));
    return { top: plain(top), gitDir: plain(resolve(cwd, common)), worktrees };
  } catch { return null; }
};
const byUs = (cwd, more = {}) => {
  const r = readGitFolder(realpathSync.native(cwd), { ...env, ...more });
  return r && { top: plain(r.top), gitDir: plain(r.gitDir), worktrees: r.worktrees.map(plain) };
};
const repo = (name, ...args) => {
  const dir = join(root, name);
  mkdirSync(dir, { recursive: true });
  run(dir, ['init', '-q', '-b', 'main', ...args]);
  run(dir, ['config', 'user.name', 't']); run(dir, ['config', 'user.email', 't@t']);
  run(dir, ['commit', '-q', '--allow-empty', '-m', 'first']);
  mkdirSync(join(dir, 'src/deep'), { recursive: true });
  return dir;
};
const same = (cwd, more) => { const git = byGit(cwd, more); assert.ok(git, 'git knows this one'); assert.deepEqual(byUs(cwd, more), git); };
/** Unusual: no answer at all is right, and so is git's own answer. */
const neverOther = (cwd, more) => { const us = byUs(cwd, more); if (us) assert.deepEqual(us, byGit(cwd, more)); };

test('the usual repository, its subfolders and the folders of its sessions answer as git does', () => {
  const main = repo('usual');
  same(main); same(join(main, 'src/deep'));
  for (const topic of ['b-second', 'a first', 'B-third']) run(main, ['worktree', 'add', '-q', join(root, `usual-${topic}`), '-b', topic.replace(' ', '-')]);
  mkdirSync(join(root, 'usual-a first/in/it'), { recursive: true });
  for (const small of ['true', 'false']) { run(main, ['config', 'core.ignorecase', small]); same(main); }
  for (const at of [main, join(main, 'src'), join(root, 'usual-b-second'), join(root, 'usual-a first/in/it')]) same(at);
  rmSync(join(root, 'usual-B-third'), { recursive: true, force: true }); // thrown away by hand: git still lists it
  same(main);
  run(main, ['switch', '-q', '--detach']); same(main);
  run(main, ['config', 'branch.include-worktree.remote', 'origin']); run(main, ['remote', 'add', 'origin', 'https://example.com/a.git']); same(main);
});

test('a repository without a first commit, and one inside another', () => {
  const outer = repo('outer');
  const inner = join(outer, 'inner'); mkdirSync(inner); run(inner, ['init', '-q']);
  same(inner); same(outer);
});

test('settings from outside that say nothing about the repository change nothing, and the others leave it to git', () => {
  const main = repo('env'), other = repo('env-other');
  same(main, { GIT_EDITOR: 'true', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'credential.interactive', GIT_CONFIG_VALUE_0: 'false' });
  for (const more of [{ GIT_DIR: join(other, '.git') }, { GIT_WORK_TREE: other }, { GIT_COMMON_DIR: join(other, '.git') }, { GIT_CEILING_DIRECTORIES: root },
    { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.worktree', GIT_CONFIG_VALUE_0: other }]) assert.equal(byUs(main, more), null);
});

test('an unusual repository is never answered otherwise than git does', () => {
  const moved = repo('moved'); run(moved, ['config', 'core.worktree', root]); assert.equal(byUs(moved), null);
  const included = repo('included'); run(included, ['config', 'include.path', '/nowhere']); assert.equal(byUs(included), null);
  const own = repo('own-settings'); run(own, ['config', 'extensions.worktreeConfig', 'true']); assert.equal(byUs(own), null);
  const newer = repo('newer'); run(newer, ['config', 'core.repositoryformatversion', '9']); assert.equal(byUs(newer), null);
  const bare = repo('called-bare'); run(bare, ['config', 'core.bare', 'true']); assert.equal(byUs(bare), null);
  const bareToo = repo('called-bare-shortly'); writeFileSync(join(bareToo, '.git/config'), '[core]\n\trepositoryformatversion = 0\n\tbare\n'); assert.equal(byUs(bareToo), null);
  const oneLine = repo('one-line'); writeFileSync(join(oneLine, '.git/config'), '[core] repositoryformatversion = 0\n[core] bare = true\n'); assert.equal(byUs(oneLine), null);
  const really = join(root, 'really-bare'); mkdirSync(really); run(really, ['init', '-q', '--bare']); assert.equal(byUs(really), null);
  assert.equal(byUs(join(repo('inside'), '.git/refs')), null);
  const apart = join(root, 'apart'); mkdirSync(apart); run(apart, ['init', '-q', '--separate-git-dir', join(root, 'apart-history')]); neverOther(apart);
  const parent = repo('parent'), child = repo('child');
  run(parent, ['-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', child, 'part']); neverOther(join(parent, 'part')); same(parent);
});

test('a .git that is broken or points elsewhere is left to git', () => {
  const main = repo('pointed');
  for (const [name, text] of [['empty', ''], ['text', 'hello'], ['straight', `gitdir: ${join(main, '.git')}`], ['gone', `gitdir: ${join(main, '.git/worktrees/gone')}`], ['short', 'gitdir: ../pointed/.git']]) {
    const dir = join(root, `pointer-${name}`); mkdirSync(dir); writeFileSync(join(dir, '.git'), text);
    neverOther(dir); assert.equal(byUs(dir), null, name);
  }
  // an empty .git: git goes on to the folder above it
  const hollow = join(main, 'hollow'); mkdirSync(join(hollow, '.git'), { recursive: true }); assert.equal(byUs(hollow), null);
  const nohead = repo('no-head'); rmSync(join(nohead, '.git/HEAD')); assert.equal(byUs(nohead), null);
  const outside = join(root, 'outside'); mkdirSync(outside); assert.equal(byUs(outside), null);
});

test('a link to a repository or to its .git', { skip: process.platform === 'win32' }, () => {
  const main = repo('linked');
  symlinkSync(main, join(root, 'link')); same(join(root, 'link')); same(join(root, 'link/src'));
  const dir = join(root, 'link-git'); mkdirSync(dir); symlinkSync(join(main, '.git'), join(dir, '.git')); neverOther(dir);
});
