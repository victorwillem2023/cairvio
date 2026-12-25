// The final check that runs ahead (ahead.mjs), while the person tries the work. What the check itself has to know of it stands
// here: whether one is busy on exactly these files, and how to ask it to hurry or to stop. And the copy it works in: the files as
// they are now, in a folder of their own, so the app the person has open is never built over and an edit never ends up half in it.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { MAIN } from './branch.mjs';
import { FILE as BESIDE } from './abreast.mjs';
import { alive } from './turntree.mjs';

const git = (dir, args, env = {}) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitOk = (dir, ...args) => { try { return git(dir, args); } catch { return ''; } };
const COPY = 'cairvio-ahead-';
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const stateFile = (dir) => resolve(dir, git(dir, ['rev-parse', '--git-path', 'workflow-ship-ahead']));
const wordFile = (dir) => `${stateFile(dir)}.word`;
const read = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };

/** So long it goes on at most. A number in an older note can belong to another program by now. */
export const MOST = 45 * 60_000;
/** The check that runs ahead in `dir`: { pid, at, key, runs }, or null. `key`: what its pass would be about (gate.mjs). */
export function aheadOf(dir) {
  try { const a = JSON.parse(read(stateFile(dir))); return alive(a.pid) && Math.abs(Date.now() - a.at) < MOST + 5 * 60_000 ? a : null; } catch { return null; }
}
/** Says that this program is the one that runs ahead. In one step, so nobody reads half of it. */
export function sayAhead(dir, key, runs, at) {
  const file = stateFile(dir), next = `${file}.${process.pid}`;
  writeFileSync(next, JSON.stringify({ pid: process.pid, at, key, runs }));
  renameSync(next, file);
}
export function endAhead(dir) {
  if (aheadOf(dir)?.pid !== process.pid) return;
  for (const f of [stateFile(dir), wordFile(dir)]) rmSync(f, { force: true });
}
/** What someone asked of it: 'hurry' (the person is done, and the check waits for it), 'stop', or ''. */
export const wordTo = (dir) => { const [pid, word] = read(wordFile(dir)).split(' '); return Number(pid) === process.pid ? word : ''; };
const tell = (dir, pid, word) => writeFileSync(wordFile(dir), `${pid} ${word}`);

/**
 * Before the check itself starts: one that is busy ahead on exactly the same (`key`) is waited for, because starting over takes
 * longer. One about something else, or that is still waiting to begin, stops; so does every one when `fresh`. Afterwards its pass
 * may be there. When it isn't, this check does the work, so nothing goes on beside it.
 */
export function settleAhead(dir, key, { fresh = false, say = console.log, most = 20 * 60_000 } = {}) {
  const a = aheadOf(dir);
  if (!a || a.pid === process.pid) return;
  const same = () => { const now = aheadOf(dir); return now?.pid === a.pid && now.key === key && now.runs; };
  if (!fresh && same()) {
    tell(dir, a.pid, 'hurry');
    say('This check already runs in the background on exactly these files: waiting for it.');
    for (const until = Date.now() + most; Date.now() < until && same();) nap(500);
  }
  if (aheadOf(dir)?.pid === a.pid) tell(dir, a.pid, 'stop');
}

/**
 * Why this project can't be checked while the person has it open, or '': its .env names a place that the copy would share with the
 * open app, such as a database, a folder or a second port, and tests would then write in what the person looks at. `known`: names the
 * project gives every session itself (session.env): those are shared on purpose.
 */
export function shares(env, known = []) {
  for (const line of env.split(/\r?\n/)) {
    const [, name, raw] = /^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=\s*(.*?)\s*$/.exec(line) ?? [];
    if (!name || known.includes(name) || /CERT|KEY|SECRET|TOKEN/i.test(name)) continue;
    const value = raw.replace(/^(['"])(.*)\1$/, '$2');
    if (/_(?:PORT|HOST)$/.test(name) && value) return name;
    if (/^(?!https?:|wss?:)[a-z][a-z\d+.-]*:\/\//i.test(value) || isAbsolute(value) || /^[a-z]:[\\/]/i.test(value) || /^\.\.[\\/]/.test(value)) return name;
  }
  return '';
}

/** The files with a project's own settings and keys: .env, .env.local and so on. */
export const envFiles = (dir) => readdirSync(dir).filter((f) => /^\.env(\.|$)/.test(f) && lstatSync(join(dir, f)).isFile());

/** What git leaves out but the check or the app reads: the keys, TypeScript's notes and Cairvio's own local files. */
function bringLocal(dir, to, specDir) {
  for (const f of [...envFiles(dir), ...readdirSync(dir).filter((x) => x.endsWith('.tsbuildinfo'))]) if ( !existsSync(join(to, f)) && lstatSync(join(dir, f)).isFile()) copyFileSync(join(dir, f), join(to, f));
  if (specDir && existsSync(join(dir, specDir))) cpSync(join(dir, specDir), join(to, specDir), { recursive: true });
}

/** The folders with installed packages, the app's own and those of the parts of a monorepo two folders deep. */
function packagesIn(dir) {
  const under = (at, deep) => (deep < 0 ? [] : readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => {
    const p = at ? `${at}/${e.name}` : e.name;
    if (e.name === 'node_modules') return [p];
    return e.isDirectory() && !e.name.startsWith('.') ? under(p, deep - 1) : [];
  }));
  return under('', 2);
}

/** The project's own packages in a node_modules are links to its folders. The copy would then run the code of the folder and not its own. */
function ownIn(modules, roots) {
  const names = readdirSync(modules, { withFileTypes: true }).flatMap((e) => (e.name.startsWith('@') ? readdirSync(join(modules, e.name), { withFileTypes: true }).map((x) => [join(e.name, x.name), x]) : [[e.name, e]]));
  return names.some(([name, e]) => {
    if (!e.isSymbolicLink()) return false;
    let at;
    try { at = realpathSync.native(join(modules, name)); } catch { return false; }
    return roots.some((r) => { const p = relative(r, at); return p && !p.startsWith('..') && !isAbsolute(p) && !p.split(sep).includes('node_modules'); });
  });
}

/** Copies that were left behind when the computer stopped halfway: Windows never empties its temp folder by itself. */
export function clearOld(temp, now = Date.now()) {
  for (const name of readdirSync(temp)) {
    if (!name.startsWith(COPY)) continue;
    const dir = join(temp, name);
    try {
      const is = lstatSync(dir);
      if (!is.isDirectory() || now - is.mtimeMs < 4 * MOST) continue;
      for (const p of packagesIn(dir)) if (lstatSync(join(dir, p)).isSymbolicLink()) unlinkSync(join(dir, p));
      rmSync(dir, { recursive: true, force: true });
    } catch { /* a program still holds it: the next time */ }
  }
}

/**
 * The files of `dir` as they are in `tree`, in a folder and a repository of their own that borrows `dir`'s history: { dir, remove() }.
 * It starts where the work left main (`base`) and has the same branch and what is noted with it, so the check sees the same change and
 * says the same about it. It is on no list of sessions.
 */
export function copyOf(dir, tree, base, { specDir = '' } = {}) {
  // the long name, also where the temp folder has a short one: the queue names folders that way
  const to = realpathSync.native(mkdtempSync(join(tmpdir(), COPY)));
  const links = [];
  const remove = () => {
    // a link is taken away by itself first: the packages it points at are the project's
    for (const l of links) try { unlinkSync(l); } catch { /* gone */ }
    if (links.some((l) => lstatSync(l, { throwIfNoEntry: false }))) return;
    try { rmSync(to, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a program still holds it: the computer clears its own folder for this */ }
  };
  try {
    const common = git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
    const packages = packagesIn(dir), roots = [dir, dirname(common)].map((r) => realpathSync.native(r));
    if (packages.some((p) => ownIn(join(dir, p), roots))) throw Error('the packages of this project use each other through links');
    git(to, ['init', '-q']);
    const own = join(to, '.git');
    mkdirSync(join(own, 'objects/info'), { recursive: true });
    writeFileSync(join(own, 'objects/info/alternates'), `${join(common, 'objects').replaceAll('\\', '/')}\n`);
    for (const f of ['info/exclude', 'shallow', BESIDE]) if (existsSync(join(common, f))) { mkdirSync(dirname(join(own, f)), { recursive: true }); copyFileSync(join(common, f), join(own, f)); }
    for (const k of ['core.autocrlf', 'core.eol', 'core.symlinks', 'core.filemode', 'core.longpaths']) { const v = gitOk(dir, 'config', '--get', k); if (v) git(to, ['config', k, v]); }
    for (const ref of [`refs/heads/${MAIN}`, `refs/remotes/origin/${MAIN}`]) { const at = gitOk(dir, 'rev-parse', '--verify', '--quiet', ref); if (at) git(to, ['update-ref', ref, at]); }
    if (gitOk(to, 'rev-parse', '--verify', '--quiet', `refs/remotes/origin/${MAIN}`)) git(to, ['symbolic-ref', 'refs/remotes/origin/HEAD', `refs/remotes/origin/${MAIN}`]);
    const who = { GIT_AUTHOR_NAME: 'Cairvio', GIT_AUTHOR_EMAIL: 'cairvio@localhost', GIT_COMMITTER_NAME: 'Cairvio', GIT_COMMITTER_EMAIL: 'cairvio@localhost' };
    const commit = git(to, ['commit-tree', tree, '-p', base, '-m', 'The work as it is now'], who);
    const branch = git(dir, ['branch', '--show-current']);
    git(to, ['checkout', '-q', '-b', branch, commit]);
    for (const line of gitOk(dir, 'config', '--null', '--get-regexp', '^branch\\.').split('\0')) {
      const cut = line.indexOf('\n'), name = line.slice(0, cut);
      if (cut > 0 && name.startsWith(`branch.${branch}.`)) git(to, ['config', name, line.slice(cut + 1)]);
    }
    bringLocal(dir, to, specDir);
    for (const p of packages) {
      const link = join(to, p);
      if (existsSync(link) || !existsSync(dirname(link))) continue;
      links.push(link);
      symlinkSync(realpathSync(join(dir, p)), link, 'junction');
    }
    return { dir: to, remove };
  } catch (e) { remove(); throw e; }
}
