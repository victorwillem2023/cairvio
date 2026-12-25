// What git says about a folder, read from git's own files instead of by starting git. A stop point asks this before every step of
// an agent, and starting git twice took a third of its time on Windows. Only the usual shape of a repository is read here. For
// anything else (a setting that moves folders, a repository of another user, a broken file) this answers null and git is asked.
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, parse, resolve } from 'node:path';

/** Settings from outside that change nothing about where a repository is. */
const HARMLESS = /^GIT_(?:AUTHOR|COMMITTER)_|^GIT_(?:EDITOR|SEQUENCE_EDITOR|PAGER|ASKPASS|TERMINAL_PROMPT|SSH|SSH_COMMAND|OPTIONAL_LOCKS|MERGE_AUTOEDIT|CONFIG_COUNT|CONFIG_VALUE_\d+)$|^GIT_SSL_/i;
/** One setting given from outside: harmless unless it is about the repository itself. */
const harmless = (key, value) => HARMLESS.test(key) || (/^GIT_CONFIG_KEY_\d+$/i.test(key) && !/^\s*(?:core|extensions|safe|include|includeif)\./i.test(value));
const read = path => readFileSync(path, 'utf8');
const stat = path => { try { return statSync(path); } catch { return null; } };
/** One line that git wrote to a file: a full path, spelled as this system does. */
const pathIn = (path, start = '') => {
  const line = read(path).replace(/[\r\n]+$/, '');
  if (!line.startsWith(start) || /[\r\n]/.test(line)) return null;
  const to = line.slice(start.length).trimStart();
  return isAbsolute(to) && (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(to)) ? to : null;
};
/** What git itself looks for before it calls a folder a repository. */
const isRepository = dir => {
  if (!stat(join(dir, 'objects'))?.isDirectory() || !stat(join(dir, 'refs'))?.isDirectory()) return false;
  return isHead(join(dir, 'HEAD'));
};
const isHead = path => {
  try { return lstatSync(path).isFile() && /^(?:ref:\s*refs\/\S+|[0-9a-f]{40}|[0-9a-f]{64})\s*$/.test(read(path)); } catch { return false; }
};
/** True when no setting of the repository can move its folders. A new kind of repository (extensions) is left to git. */
const usualSettings = common => {
  const text = read(join(common, 'config'));
  if (/include|worktree|extensions|\\\r?\n/i.test(text.replace(/^\s*\[(?:branch|remote) .*$/gm, ''))) return false;
  const values = key => [...text.matchAll(new RegExp(`(?:^|\\])[ \\t]*${key}\\b(.*)$`, 'gim'))].map(m => m[1].trim());
  return values('bare').every(v => v === '= false') && values('repositoryformatversion').join() === '= 0';
};

/** The folders git would name for `start` (a real path): { top, gitDir, worktrees }, or null when git has to say it itself. */
export function readGitFolder(start, env = process.env) {
  try { return look(start, env); } catch { return null; }
}

function look(start, env) {
  if (Object.entries(env).some(([k, v]) => /^GIT_/i.test(k) && !harmless(k, v))) return null;
  const device = statSync(start).dev, me = process.getuid?.();
  const mine = path => { const s = statSync(path); return s.dev === device && (me === undefined || s.uid === me); };
  let top = start, mark;
  for (;;) {
    // a folder that is itself a repository without files, or the inside of one, is git's to judge
    if (stat(join(top, 'HEAD')) && stat(join(top, 'objects'))) return null;
    mark = lstatSync(join(top, '.git'), { throwIfNoEntry: false });
    if (mark) break;
    if (dirname(top) === top || top === parse(top).root || statSync(dirname(top)).dev !== device) return null;
    top = dirname(top);
  }
  let common = join(top, '.git');
  if (!mine(top) || !mine(common)) return null;
  if (mark.isFile()) {
    // a session's folder: its .git names its own place in the repository of the main folder
    const own = pathIn(common, 'gitdir:');
    if (!own || !isHead(join(own, 'HEAD')) || !mine(own) || read(join(own, 'commondir')).trim() !== '../..') return null;
    common = resolve(own, '../..');
    if (resolve(own) !== join(common, 'worktrees', parse(own).base)) return null;
  } else if (!mark.isDirectory()) return null;
  if (!isRepository(common) || !mine(common) || !usualSettings(common) || parse(common).base !== '.git') return null;
  const main = realpathSync.native(common);
  if (parse(main).base !== '.git') return null;
  return { top, gitDir: common, worktrees: [dirname(main), ...others(common)] };
}

/** The folders of the sessions, as git lists them. It throws when one is written in a way git has to explain. */
function others(common) {
  const at = join(common, 'worktrees');
  const found = [];
  for (const name of stat(at) ? readdirSync(at) : []) {
    const path = pathIn(join(at, name, 'gitdir'));
    if (!path || !/[\\/]\.git$/.test(path)) throw Error('Unusual worktree.');
    found.push(path.replace(/[\\/]\.git$/, ''));
  }
  // git puts them in the order of their letters, and where capitals make no difference (Windows, a Mac) it looks past those
  const plain = /^\s*ignorecase\s*=\s*true\s*$/im.test(read(join(common, 'config'))) ? s => s.replace(/[A-Z]/g, c => c.toLowerCase()) : s => s;
  return found.sort((a, b) => Buffer.compare(Buffer.from(plain(a)), Buffer.from(plain(b))));
}
