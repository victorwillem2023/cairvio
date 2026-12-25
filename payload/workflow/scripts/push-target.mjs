// Whether a push puts work on the main branch itself. In a project that works with pull requests that is the merge, and it waits for the
// owner's "merge it". What can't be read (a branch in a variable, a * for all of them) counts as main: asking once too often loses nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { blocksOf, givenText, shellSegments, shellTokens, standing } from './shell-words.mjs';
import { asRun, needsWords } from './stop-shell.mjs';

const ASKS_OWN = /\$\(\s*git\s+(?:branch\s+--show-current|rev-parse\s+--abbrev-ref\s+HEAD|symbolic-ref\s+(?:-q\s+)?--short\s+(?:-q\s+)?HEAD)\s*\)/g;
const UNREAD = /[$*%`\x00]/;
const VALUED = /^(?:-o|--push-option|--receive-pack|--exec|--repo)$/;
const isGit = (t) => /^(?:.*[\\/])?git(?:\.exe)?$/i.test(t);

/** The folder and the words after git, without its own options. */
function gitCall(words, at, to) {
  let i = 0, dir = at;
  while (words[i]?.startsWith('-')) {
    if (words[i] === '-C') { dir = to(dir, words[i + 1] ?? ''); i += 2; } else i += /^(?:-c|--git-dir|--work-tree|--namespace)$/.test(words[i]) ? 2 : 1;
  }
  return { dir, verb: words[i]?.toLowerCase(), rest: words.slice(i + 1) };
}

/** The branch a checkout or switch goes to; null when it stays, as with files that are put back. */
function goesTo(rest, isBranch) {
  const made = rest.findIndex((t) => /^(?:-[bBcC]|--create|--force-create|--orphan)$/.test(t));
  if (made >= 0) return rest[made + 1] ?? null;
  const files = rest.indexOf('--'), said = (files < 0 ? rest : rest.slice(0, files)).filter((t) => t === '-' || !t.startsWith('-'));
  if (said.length !== 1 || (files >= 0 && files < rest.length - 1)) return null;
  return said[0] === '-' || UNREAD.test(said[0]) ? '\0' : isBranch(said[0]) ? said[0] : null;
}

/**
 * `names`: what the main branch is called. `where`: how the folders stand. `at`: where the command starts, `to(at, folder)`: where a cd
 * ends, `onMain(folder)`: whether that folder is on main, `isBranch(folder, name)`: whether git knows that branch there.
 */
export function pushesMain(command, { names = ['main', 'master'], at = '', to = (_at, folder) => folder, onMain = () => false, isBranch = () => true } = {}) {
  const is = (ref) => names.includes(ref.replace(/^\+/, '').replace(/^(?:refs\/)?heads\//, ''));
  const straight = new RegExp(`\\bgit/refs/heads/(?:${names.map((n) => n.replace(/[^\w-]/g, '\\$&')).join('|')})(?![\\w./-])`, 'i');
  const gone = new Map();
  const walk = (text, from, depth) => {
    const read = asRun(text);
    if (straight.test(read) && needsWords(text).includes('push')) return true;
    const shell = standing(from, to);
    let found = false;
    const look = (seg) => {
      const tokens = shellTokens(seg), given = depth < 4 ? givenText(tokens) : '';
      if (given) { found ||= walk(given, shell.at, depth + 1); return; }
      const words = tokens.map((t) => t.replace(/["'(){}]/g, ''));
      // Start-Process git -ArgumentList push,origin,main: the list as plain words
      const list = /^(?:start-process|saps)$/i.test(words[0] ?? '') ? words.flatMap((t) => t.split(',')).filter((t) => t && !/^(?:-(?:FilePath|ArgumentList|NoNewWindow|Wait)|@)$/i.test(t)) : words;
      const git = list.findIndex(isGit);
      if (git < 0) return;
      const { dir, verb, rest } = gitCall(list.slice(git + 1).map((t) => t.replace(/^@(?=-)/, '')), shell.at, to);
      const own = () => gone.get(dir) ?? onMain(dir);
      if (verb === 'checkout' || verb === 'switch') { const branch = goesTo(rest, (name) => is(name) || isBranch(dir, name)); if (branch) gone.set(dir, branch === '\0' || is(branch)); }
      if (verb !== 'push') return;
      if (rest.some((t) => /^--(?:all|branches|mirror)$/.test(t))) { found = true; return; }
      const refs = rest.filter((t, i) => t && !t.startsWith('-') && !VALUED.test(rest[i - 1] ?? '') && !/^\d?[<>]/.test(t) && !/^\d?>+$/.test(rest[i - 1] ?? ''));
      const specs = refs.slice(1).map((r) => (r.includes(':') ? r.slice(r.indexOf(':') + 1) || (r.replace(/^\+/, '') === ':' ? '*' : 'HEAD') : r.replace(/^\+/, '')));
      found ||= specs.length ? specs.some((r) => UNREAD.test(r) || (/^(?:HEAD|@)$/.test(r) ? own() : is(r))) : own();
    };
    for (const seg of shellSegments(read.replace(ASKS_OWN, 'HEAD'))) {
      shell.step(seg, look);
      for (const block of blocksOf(seg)) look(block);
    }
    return found;
  };
  return walk(command, at, 0);
}

/** What the main branch can be called here. */
function mainsOf(root) {
  try { const named = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8')).git?.main; if (named) return [named, 'main', 'master']; } catch { /* the usual names */ }
  return ['main', 'master'];
}

const ask = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** How the folders stand for a command run in `cwd`, for pushesMain. `follow(from, to)`: the real folder. */
export function whereOf(cwd, root, follow) {
  const names = mainsOf(root);
  return {
    names, at: cwd, to: (at, folder) => follow(at, folder.replace(/^~(?=$|[\\/])/, () => homedir())),
    // a folder that can't be read, such as one in a variable, can be the main one
    onMain: (dir) => { try { return !existsSync(dir) || names.includes(ask(dir, 'branch', '--show-current')); } catch { return false; } },
    isBranch: (dir, name) => { try { return ask(dir, 'for-each-ref', '--format=%(refname)', `refs/heads/${name}`, `refs/remotes/*/${name}`) !== ''; } catch { return true; } },
  };
}
