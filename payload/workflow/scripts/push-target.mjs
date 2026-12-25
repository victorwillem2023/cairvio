// Whether a push puts work on the main branch itself. In a project that works with pull requests that is the merge, and it waits for the
// owner's "merge it". What can't be read (a branch in a variable, a * for all of them) counts as main: asking once too often loses nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { blocksOf, braced, givenText, shellSegments, shellTokens, standing, windowsDrive } from './shell-words.mjs';
import { asRun, needsWords } from './stop-shell.mjs';

const QUIET = '(?:\\s+2>\\s*(?:/dev/null|\\$null))?\\s*';
const ASKS_OWN = new RegExp(`\\$\\(\\s*git\\s+(?:branch\\s+--show-current|rev-parse\\s+--abbrev-ref\\s+HEAD|symbolic-ref\\s+(?:-q\\s+)?--short\\s+(?:-q\\s+)?HEAD)${QUIET}\\)`, 'g');
// the folder it stands in, asked in another way
const ASKS_HERE = new RegExp(`\\$\\(\\s*(?:git\\s+rev-parse\\s+--show-toplevel|pwd)${QUIET}\\)|\\$(?:PWD\\b|\\{PWD\\})`, 'g');
// Windows PowerShell keeps it without brackets: $b = git branch --show-current
const KEEPS_OWN = /(\$\w+\s*=\s*)git\s+branch\s+--show-current(?=\s*(?:[;\n]|$))/g;
const UNREAD = /[$*%`\x00]/;
const VALUED = /^(?:-o|--push-option|--receive-pack|--exec|--repo)$/;
const isGit = (t) => /^(?:.*[\\/])?git(?:\.exe)?$/i.test(t);

/** A segment up to where its command ends: a # that starts a comment, a block (blocksOf reads those), or the } of the one around it. Without what goes to a file. */
function commandOnly(seg) {
  let out = '', quote = '', open = 0;
  for (let i = 0; i < seg.length; i++) {
    const ch = seg[i];
    if (quote) { if (ch === quote && seg[i - 1] !== '\\') quote = ''; out += ch; continue; }
    if (ch === '"' || ch === "'") quote = ch;
    if (ch === '#' && /^$|\s/.test(seg[i - 1] ?? '')) break;
    if (ch === '{' && /^$|[\s)]/.test(seg[i - 1] ?? '') && !/^\{[^{}\s]*,[^{}\s]*\}/.test(seg.slice(i, i + 300))) break;
    if (ch === '{') open++;
    if (ch === '}' && open-- === 0) break;
    if (ch === '<' || ch === '>') {
      out = out.replace(/(^|\s)[\d*]$/, '$1');
      i += /^[<>|&]*\s*(?:"[^"]*"|'[^']*'|[^\s"'<>(){}]+)*/.exec(seg.slice(i))[0].length - 1;
      out += ' ';
      continue;
    }
    out += ch;
  }
  return out;
}

/** The segments with whether each is followed by &&, so the next one only runs when it worked. */
function chained(text) {
  let at = 0;
  return shellSegments(text).map((seg) => {
    at = text.indexOf(seg, at) + seg.length;
    // && as Windows PowerShell writes it: `; if ($?) {`
    return { seg, holds: /^\s*(?:&&|\|(?!\|)|[;\n]\s*if\s*\(\s*\$\?\s*\)|&\d)/.test(text.slice(at)) };
  });
}

/** What runs inside a text in double quotes: "$(git push)". A text that `cat` writes down there runs nothing. */
const quotedRuns = (seg) => [...seg.matchAll(/"(?:\\.|[^"\\])*"/g)].flatMap(([text]) => [...text.matchAll(/\$\((?!\s*cat\s*<<)((?:[^()]|\([^()]*\))*)\)/g)].map((m) => m[1]));

/** The words a segment hands to git, from the program itself on, with the folder they work in. */
function gitWords(seg, at, to) {
  let words = shellTokens(commandOnly(seg)).flatMap(braced).map((t) => t.replace(/["'(){}]/g, '').replace(/\$env:/gi, '$')), dir = at;
  if (/^(?:start-process|saps)$/i.test(words[0] ?? '')) {
    const wd = words.findIndex((t) => /^-Wo\w*$/i.test(t));
    if (wd > 0) dir = to(dir, words.splice(wd, 2)[1] ?? '');
    // Start-Process git -ArgumentList push,origin,main or "push origin main": the list as plain words
    words = words.flatMap((t) => t.split(/[,\s]+/)).filter((t) => t && !/^(?:-(?:FilePath|ArgumentList|Args|NoNewWindow|Wait|PassThru)|@)$/i.test(t));
  }
  const git = words.findIndex(isGit), before = words.slice(0, Math.max(git, 0));
  before.forEach((t, i) => { if (before.includes('env') && /^(?:-C|--chdir(?:=.*)?)$/.test(t)) dir = to(dir, t.split('=')[1] ?? before[i + 1] ?? ''); });
  if (git < 0) return null;
  const rest = words.slice(git + 1).map((t) => t.replace(/^@(?=-)/, ''));
  let i = 0;
  while (rest[i]?.startsWith('-')) {
    const [, name, value] = /^([^=]*)(?:=(.*))?$/.exec(rest[i]);
    if (/^(?:-C|--git-dir|--work-tree)$/.test(name)) { dir = to(dir, (value ?? rest[i + 1] ?? '').replace(/(.)[\\/]\.git[\\/]?$/, '$1')); i += value === undefined ? 2 : 1; } else i += /^(?:-c|--namespace)$/.test(rest[i]) ? 2 : 1;
  }
  return { dir, verb: rest[i]?.toLowerCase(), rest: rest.slice(i + 1), handed: before.some((t) => /^xargs$/i.test(t)) };
}

/** The branch a checkout or switch goes to; null when it stays, as with files that are put back. */
function goesTo(rest, isBranch) {
  if (rest.some((t) => /^(?:-p|--patch)$/.test(t))) return null;
  const made = rest.findIndex((t) => /^(?:-[bBcC]|--create|--force-create|--orphan)$/.test(t));
  if (made >= 0) return rest[made + 1] ?? null;
  const files = rest.indexOf('--'), said = (files < 0 ? rest : rest.slice(0, files)).filter((t) => t === '-' || !t.startsWith('-'));
  if (said.length !== 1 || (files >= 0 && files < rest.length - 1)) return null;
  // a branch that only stands on GitHub yet: --track origin/tiles
  if (rest.some((t) => /^(?:-t|--track)$/.test(t))) return said[0].replace(/^[^/]*\//, '');
  return said[0] === '-' || UNREAD.test(said[0]) ? '\0' : isBranch(said[0]) ? said[0] : null;
}

/** What a variable stands for, as far as it is about a branch: `b=tiles`, `$b = $(git branch --show-current)` (HEAD by then). */
function named(seg, held, texts, isMain) {
  const [, name, value] = /^(?:(?:export|local|declare|readonly)\s+)?\$?(?:env:)?(\w+)\s*=\s*["']?([^\s"']+)["']?$/.exec(seg.trim()) ?? [];
  // once it can be main, it stays so: the other value can stand in an if
  if (!name) return;
  held.set(name, held.get(name) || isMain(value));
  // a folder, for a cd to it later; given twice, nobody knows which one it is
  texts.set(name, texts.has(name) || UNREAD.test(value) ? `$${name}` : value);
}

/**
 * `names`: what the main branch is called. `at`: where the command starts, `to(at, folder)`: where a cd ends, `onMain(folder)`: whether
 * that folder is on main, `isBranch(folder, name)`: whether git knows that branch there, `sends(folder)`: whether git's own settings
 * send a push without a name to main.
 */
export function pushesMain(command, { names = ['main', 'master'], at = '', to: goTo = (_at, folder) => folder, onMain = () => false, isBranch = () => true, sends = () => false } = {}) {
  const is = (ref) => names.includes(ref.replace(/^\+/, '').replace(/^(?:refs\/)?heads\//, ''));
  const straight = new RegExp(`\\bgit/refs/heads/(?:${names.map((n) => n.replace(/[^\w-]/g, '\\$&')).join('|')})(?![\\w./-])`, 'i');
  const gone = new Map(), held = new Map(), texts = new Map(), made = new Set();
  const to = (from, folder) => goTo(from, folder.replace(/\$(?:\{(\w+)\}|(\w+))/g, (all, a, b) => texts.get(a ?? b) ?? all));
  // GIT_DIR sends every git after it to another folder
  const own = (dir) => /\bGIT_(?:DIR|WORK_TREE)\b/.test(command) || (gone.get(dir)?.main ?? onMain(dir));
  const leadsToMain = (ref, dir) => {
    const variable = /^\+?(?:(?:refs\/)?heads\/)?\$(?:env:)?(\w+)$/.exec(ref)?.[1];
    if (variable && held.has(variable)) return held.get(variable);
    return UNREAD.test(ref) || (/^(?:HEAD|@)$/.test(ref) ? own(dir) : is(ref));
  };
  const pushed = ({ dir, rest, handed }) => {
    // git takes a long option by its first letters too, and xargs adds words nobody can read here
    if (handed || rest.some((t) => /^--(?:all?|b\w*|m\w*)$/.test(t))) return true;
    const refs = rest.filter((t, i) => t && !t.startsWith('-') && !VALUED.test(rest[i - 1] ?? ''));
    const specs = refs.slice(1).map((r) => (r.includes(':') ? r.slice(r.indexOf(':') + 1) || (r.replace(/^\+/, '') === ':' ? '*' : 'HEAD') : r.replace(/^\+/, '')));
    if (!specs.length && rest.includes('--tags')) return false;
    return specs.length ? specs.some((r) => leadsToMain(r, dir)) : own(dir) || sends(dir);
  };
  const walk = (text, from, depth) => {
    const read = asRun(text).replace(ASKS_OWN, 'HEAD').replace(KEEPS_OWN, '$1HEAD').replace(ASKS_HERE, '.');
    if (straight.test(read) && needsWords(text).includes('push')) return true;
    const shell = standing(from, to);
    let found = false;
    const look = (seg) => {
      const given = depth < 4 ? givenText(shellTokens(commandOnly(seg))) : '';
      if (given) { found ||= walk(given, shell.at, depth + 1); return; }
      if (depth < 4) for (const inside of quotedRuns(seg)) found ||= walk(inside, shell.at, depth + 1);
      named(commandOnly(seg), held, texts, (value) => leadsToMain(value, shell.at));
      const git = gitWords(seg, shell.at, to);
      if (!git) return;
      const { dir, verb, rest } = git;
      if (verb === 'checkout' || verb === 'switch') {
        const branch = goesTo(rest, (name) => is(name) || made.has(name) || isBranch(dir, name)), main = branch === '\0' || (branch && is(branch));
        // it can fail, so leaving main counts for what only runs when it worked
        if (branch) gone.set(dir, { main, ...(main ? {} : { before: own(dir) }) });
      }
      if (verb === 'branch') for (const t of rest) if (!t.startsWith('-')) made.add(t);
      if (verb === 'push' || verb === 'send-pack') found ||= pushed(git);
    };
    for (const { seg, holds } of chained(read)) {
      for (const part of [seg, ...blocksOf(seg)]) shell.step(part, look);
      if (!holds) for (const [dir, was] of gone) if (was.before) gone.set(dir, { main: true });
    }
    return found;
  };
  return walk(command, at, 0);
}

/** What the main branch can be called here. */
function mainsOf(root) {
  try { const main = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8')).git?.main; if (main) return [main, 'main', 'master']; } catch { /* the usual names */ }
  return ['main', 'master'];
}

const ask = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const setting = (dir, ...args) => { try { return ask(dir, 'config', ...args); } catch { return ''; } };

/** How the folders stand for a command run in `cwd`, for pushesMain. `follow(from, to)`: the real folder. */
export function whereOf(cwd, root, follow) {
  const names = mainsOf(root), branchIn = (ref) => names.includes(ref.replace(/^\+/, '').replace(/^refs\/heads\//, ''));
  // a folder the command makes first stands on the branch of the folder around it
  const there = (dir) => { let d = dir; while (!existsSync(d) && dirname(d) !== d) d = dirname(d); return d; };
  const known = (folder) => folder.replace(/^~(?=$|[\\/])/, () => homedir()).replace(/^(?:\$CLAUDE_PROJECT_DIR|\$\{CLAUDE_PROJECT_DIR\}|\$env:CLAUDE_PROJECT_DIR)(?=$|[\\/])/, (name) => process.env.CLAUDE_PROJECT_DIR ?? name);
  return {
    names, at: cwd, to: (at, folder) => follow(at, windowsDrive(known(folder))),
    // a folder that can't be read, such as one in a variable, can be the main one
    onMain: (dir) => { try { return UNREAD.test(dir) || names.includes(ask(there(dir), 'branch', '--show-current')); } catch { return false; } },
    isBranch: (dir, name) => { try { return ask(dir, 'for-each-ref', '--format=%(refname)', `refs/heads/${name}`, `refs/remotes/*/${name}`) !== ''; } catch { return true; } },
    sends: (dir) => {
      const at = there(dir), way = setting(at, 'push.default'), specs = setting(at, '--get-regexp', '^remote\\..*\\.push$').split('\n').filter(Boolean).map((l) => l.replace(/^\S+\s+/, ''));
      if (way === 'matching' || specs.some((s) => { const end = s.split(':').at(-1); return end.includes('*') || branchIn(end); })) return true;
      if (!/^(?:upstream|tracking)$/.test(way)) return false;
      try { return branchIn(setting(at, `branch.${ask(at, 'branch', '--show-current')}.merge`)); } catch { return false; }
    },
  };
}
