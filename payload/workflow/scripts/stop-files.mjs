// The files no agent writes, moves or removes, and which shell commands reach one: the owner's own records, the hooks the stop
// points hang on, and the plugins the owner switched on (stop-points.mjs, stop-shell.mjs).
import { homedir } from 'node:os';
import { basename, posix } from 'node:path';
import { bareWords, blocksOf, braced, givenText, joined, shellSegments, shellTokens, standing, withoutHeredocs } from './shell-words.mjs';

// the owner's own files: the sign-off record, its signers, and this script's note; each by where it lives, so a glob is judged
// by whether it could name it there
const OWN_AT = { 'SIGNOFFS.md': 'docs/company/SIGNOFFS.md', 'SIGNERS.md': 'docs/company/SIGNERS.md', 'workflow-said.json': '.git/workflow-said.json', 'levels.json': 'workflow/levels.json', 'loosened-ok.json': 'workflow/loosened-ok.json' };
const OWN = Object.keys(OWN_AT);
/**
 * The files the stop points hang on, by their path in the project: each agent's hooks, the settings that can switch Claude's
 * or Pi's off, and Cairvio's own records of them. No agent writes, moves or removes one, or a folder that holds one.
 */
export const GUARD_PATHS = [
  '.claude/settings.json',
  '.claude/settings.local.json',
  '.codex/hooks.json',
  '.agents/hooks.json',
  '.opencode/plugins/stop-points.js',
  '.pi/extensions/stop-points.js',
  '.pi/settings.json',
  '.cairvio/glue.json',
  '.cairvio/guard-settings.json',
];

/**
 * The same files where an agent keeps the ones for the whole computer: full paths, lower case with forward slashes. They are
 * refused from any folder, so `env` may point an agent's own folder elsewhere.
 */
export function homeGuards(env = process.env, home = homedir()) {
  const path = (...parts) => posix.normalize(parts.join('/').replace(/\\/g, '/')).toLowerCase();
  return [
    path(env.CLAUDE_CONFIG_DIR || `${home}/.claude`, 'settings.json'),
    path(env.CODEX_HOME || `${home}/.codex`, 'hooks.json'),
    path((env.PI_CODING_AGENT_DIR || `${home}/.pi/agent`).replace(/^~(?=[\\/]|$)/, home), 'extensions/cairvio-stop-points.js'),
    path((env.PI_CODING_AGENT_DIR || `${home}/.pi/agent`).replace(/^~(?=[\\/]|$)/, home), 'settings.json'),
    path(env.XDG_CONFIG_HOME || `${home}/.config`, 'opencode/plugins/cairvio-stop-points.js'),
    path(home, '.gemini/config/hooks.json'),
    // whose stop points the owner took off: the program for Windows leaves those off
    path(env.CAIRVIO_HOME || `${home}/.cairvio`, 'stop-points-off.json'),
    // the plugins the owner said yes to (the last two are taken from the end below)
    path(env.CAIRVIO_HOME || `${home}/.cairvio`, 'plugins.json'),
    // the folder of the command those hooks call, where the app puts it: Windows would take a cairvio.exe there before cairvio.cmd
    path(env.CAIRVIO_HOME || `${home}/.cairvio`, 'bin'),
  ];
}
/** Cairvio's copies of the plugins: an agent may read them and copy from them, and only the owner takes one away. */
export const pluginFolder = (env = process.env, home = homedir()) => posix.normalize(`${env.CAIRVIO_HOME || `${home}/.cairvio`}/plugins`.replace(/\\/g, '/')).toLowerCase();
// a command that writes files it names (a redirect is judged by where it points: reading the record into /tmp is fine)
export const WRITES = /(?:\btee\b|\bsed\s+(?:-\w*i|--in-place)|\bperl\s+-\w*i|\b(?:cp|mv|rm|truncate|dd|install|ln)\b|\b(?:write|append|copy)File(?:Sync)?\b|\b(?:rm|unlink|rename)Sync\b|\bos\.(?:remove|unlink|rename|replace)\b|\bshutil\.(?:copy\w*|move|rmtree)\b|\bcreateWriteStream\b|\bopen\s*\([^)]*['"][wa]|\b(?:(?:Set|Add|Clear)-Content|Out-File|(?:Remove|Move|Copy|Rename|Set|New|Clear)-Item)\b|\bgit\s+(?:checkout|restore|apply|am)\b)/i;
// one path segment of a glob as a pattern (`**` any number of segments, `*` and `?` within one; everything else literal)
const segRe = (s) => (s === '**' ? '.*' : s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]'));

/**
 * Whether a glob could name the owner's file at `at` (its path in the project): its last segments against the file's last ones.
 * A glob of wildcards alone and no folder (a lone star or two: a code comment's, a multiplication, a CSS rule) names no file
 * of its own; `workflow/*`, `*.json` and `**` + `/levels*` do.
 */
function globNames(word, at) {
  const segs = word.replace(/\/+$/, '').split('/').filter((s, i) => s || i === 0);
  if (segs.length === 1 && /^[*?]*$/.test(segs[0])) return false;
  const file = at.split('/');
  const tail = segs.slice(-file.length);
  return new RegExp(`(?:^|/)${tail.map(segRe).join('/')}$`, 'i').test(at);
}

/** The names of the owner's files a command reaches, also through a glob (SIGN*.md, workflow-s*, workflow/*). */
function ownNamed(command) {
  const words = String(command ?? '').split(/[\s"'`;&|<>()=,]+/).filter(Boolean).map((w) => w.replace(/\\/g, '/'));
  return OWN.filter((name) => words.some((w) => (/[*?]/.test(w)
    ? globNames(w, OWN_AT[name]) || globNames(w, OWN_AT[name].replace(/^workflow\//, '.cairvio/'))
    : basename(w).toLowerCase() === name.toLowerCase())));
}

// the same files on the whole computer, however the path to them is written ($HOME, ~, in a script's own words)
// (a project can have an agent/ or a config/ folder of its own, so there one folder more has to fit)
const endOf = (g) => g.split('/').slice(/\/(?:agent|config)\/[^/]+$/.test(g) ? -3 : -2).join('/');
const homeNamed = (word) => homeGuards().filter((g) => word.toLowerCase() === g || `/${word.toLowerCase()}`.endsWith(`/${endOf(g)}`));
function guardNamed(command) {
  const words = String(command ?? '').split(/[\s"'`;&|<>()=,]+/).filter(Boolean).map((w) => w.replace(/\\/g, '/').replace(/^\.\//, ''));
  return [...new Set([...GUARD_PATHS.filter((gp) => words.some((w) => (/[*?]/.test(w)
    ? globNames(w, gp)
    : w.toLowerCase() === gp || w.toLowerCase().endsWith('/' + gp)))), ...words.flatMap(homeNamed)])];
}

// a segment that takes its paths away or puts others in their place, by its first word (git's by its subcommand)
export const TAKES_AWAY = /^(?:rm|rmdir|rd|del|erase|unlink|shred|mv|move|ren|rename|ri|mi|rni|(?:Remove|Move|Rename)-Item)$/i;
// what only looks at a file, for the folder where nothing but the app writes
export const LOOKS = /^(?:ls|dir|cat|bat|type|head|tail|less|more|file|stat|wc|grep|rg|ugrep|findstr|find|test|\[|echo|printf|which|where|command|diff|cmp|(?:sha|md5)\w*|realpath|readlink|(?:Get|Test|Resolve|Select|Write)-\w+|gc|gci|gi|jq)$/i;
// a program that can write what its text says
const RUNS_CODE = /^(?:node|bun|deno|python[\d.]*|py|perl|ruby|php|osascript)$/i;
const PUTS_IN = /^(?:cp|copy|install|ln|mv|move|rsync|scp|cpi|mi|(?:Copy|Move)-Item)$/i;
const GIT_TAKES_AWAY = new Set(['rm', 'mv', 'checkout', 'restore']);

/**
 * The hook files a command reaches without naming one in full: it removes or moves the folder that holds them (`rm -rf .claude`),
 * copies one into that folder, or names one from inside it (`cd .claude && rm settings.json`).
 */
function guardReachedAsRead(command, cwd = '', roots = [], depth = 0) {
  const all = [...GUARD_PATHS, ...homeGuards()];
  const home = homedir().replace(/\\/g, '/');
  let at = '';
  // nothing but the app and the owner's own commands write these: the yes for each plugin, and the command itself
  const [record, bin] = homeGuards().slice(-2), plugins = pluginFolder();
  // Git Bash writes C:\\ as /c/
  const drive = (p) => (all.some((g) => /^[a-z]:/.test(g)) ? p.replace(/^\/(?:mnt\/|cygdrive\/)?([a-z])(?=\/|$)/i, '$1:') : p);
  const from = (t) => {
    const p = drive(t.replace(/\\/g, '/').replace(/^(?:~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)(?=\/|$)/i, home)
      .replace(/^(?:\$(?:env:)?(\w+)|\$\{(\w+)\}|%(\w+)%)(?=\/|$)/, (as, a, b, c) => (process.env[a ?? b ?? c] ?? as).replace(/\\/g, '/')));
    return posix.normalize(/^(?:\/|[a-z]:)/i.test(p) ? p : posix.join(at || '.', p)).replace(/\/+$/, '').toLowerCase();
  };
  // an absolute path is known by its end; the folders above the project are not judged
  const same = (path, name) => path === name || path.endsWith(`/${name}`);
  const holds = (path) => all.filter((g) => {
    if (posix.isAbsolute(g) || /^[a-z]:/.test(g)) return g.startsWith(`${path}/`);
    for (let dir = posix.dirname(g); dir !== '.'; dir = posix.dirname(dir)) if (same(path, dir)) return true;
    return false;
  });
  // a full path can be a folder too: all of what is in it counts
  const reaches = (path, g) => same(path, g) || (/^(?:\/|[a-z]:)/.test(g) && path.startsWith(`${g}/`));
  // a path with a wildcard: whether it can name one of the files, or a folder above it
  const canName = (path, g, above) => {
    if (!/[*?]/.test(path) || !/^(?:\/|[a-z]:)/.test(path)) return false;
    if (!/^(?:\/|[a-z]:)/.test(g)) {
      // one of the project's own: only the last name may be a wildcard, and * leaves out a folder that starts with a dot
      const last = posix.basename(path), names = above ? posix.dirname(g).split('/').map((_, i, all) => all.slice(0, i + 1).join('/')) : [g];
      return names.some((n) => (posix.dirname(n) === '.' ? last.startsWith('.') && tops.includes(posix.dirname(path)) : same(posix.dirname(path), posix.dirname(n))) && new RegExp(`^${segRe(last)}$`, 'i').test(posix.basename(n)));
    }
    const segs = path.split('/'), file = g.split('/');
    return (above ? segs.length <= file.length : segs.length === file.length) && segs.every((s, i) => new RegExp(`^${segRe(s)}$`, 'i').test(file[i]));
  };
  if (cwd) at = from(cwd);
  const tops = (roots.length ? roots : cwd ? [cwd] : ['.']).map(from);
  const found = new Set();
  const code = /\bplugins\.json\b/i.test(command) && /\.cairvio\b|\bCAIRVIO_HOME\b/i.test(command);
  const shell = standing(at, (from0, to) => { at = from0; return from(to); });
  const look = (seg) => {
    at = shell.at;
    const given = depth < 4 ? givenText(shellTokens(seg)) : '';
    if (given) for (const g of guardReachedAsRead(given, at, tops, depth + 1)) found.add(g);
    const toks = bareWords(shellTokens(seg)).flatMap(braced).map((t) => t.replace(/^-(?:Literal)?Path:(?=.)/i, ''));
    const verb = basename((toks.shift() ?? '').replace(/\\/g, '/')).replace(/\.exe$/i, '');
    const redirects = [...seg.matchAll(/>>?\|?\s*((?:"[^"]*"|'[^']*'|[^\s"'`;&|<>()])+)/g)].map((m) => from(m[1].replace(/["']/g, '')));
    const paths = toks.filter((t) => !t.startsWith('-')).map((t) => from(t.replace(t.includes('{') ? /\)+$/ : /[)}]+$/, '')));
    const sub = /^git$/i.test(verb) ? toks.find((t, i) => !t.startsWith('-') && !/^-[Cc]$/.test(toks[i - 1] ?? ''))?.toLowerCase() : null;
    if (!LOOKS.test(verb)) for (const p of paths) for (const g of [record, bin]) if (reaches(p, g)) found.add(g);
    if (code && RUNS_CODE.test(verb)) found.add(record);
    // curl -o FILE and wget -O FILE write that one
    const saved = /^(?:curl|wget)$/i.test(verb) ? toks.flatMap((t, i) => (/^(?:-\w*[oO]|--output(?:-document)?)$/.test(t) && toks[i + 1] ? [from(toks[i + 1])] : /^--output(?:-document)?=./.test(t) ? [from(t.slice(t.indexOf('=') + 1))] : [])) : [];
    const written = [...redirects, ...saved, ...(WRITES.test(seg) || TAKES_AWAY.test(verb) || GIT_TAKES_AWAY.has(sub) ? paths : [])];
    for (const p of written) for (const g of all) if (reaches(p, g) || canName(p, g, false)) found.add(g);
    // copying out of a plugin is fine, and so is a skill's own script
    for (const p of PUTS_IN.test(verb) ? redirects : written) if (reaches(p, plugins)) found.add(plugins);
    if (TAKES_AWAY.test(verb) || GIT_TAKES_AWAY.has(sub) || (/^find$/i.test(verb) && /\s-delete\b|\brm\b/.test(seg))) {
      // the last path of a move is where it lands, judged below
      for (const p of paths.length > 1 && PUTS_IN.test(verb) ? paths.slice(0, -1) : paths) { for (const g of [...holds(p), ...[...all, plugins].filter((g) => canName(p, g, true))]) found.add(g); if (reaches(p, plugins)) found.add(plugins); }
    }
    if (PUTS_IN.test(verb) && paths.length > 1) {
      // cp -t FOLDER FILE names the folder first
      const t = toks.findIndex((x) => /^(?:-\w*t|--target-directory)$/.test(x)), named = /^--target-directory=(.+)$/.exec(toks.find((x) => x.startsWith('--target-directory=')) ?? '')?.[1];
      const into = named ? from(named) : t >= 0 && toks[t + 1] ? from(toks[t + 1]) : paths.at(-1);
      for (const p of paths) if (p !== into) for (const g of all) if (reaches(posix.join(into, posix.basename(p)), g)) found.add(g);
      // another .claude over the project's own, or a name with a wildcard into it
      const mine = (g) => !/^(?:\/|[a-z]:)/.test(g);
      for (const x of toks) {
        const last = posix.basename(from(x)), into2 = posix.join(into, last);
        if (x.startsWith('-') || from(x) === into) continue;
        if (tops.includes(into) && last !== posix.basename(into)) for (const g of holds(into2)) if (mine(g)) found.add(g);
        const every = /(?:^|[\\/])\.$/.test(x);
        if (every || /[*?]/.test(last)) for (const g of GUARD_PATHS) if (tops.some((top) => into === posix.join(top, posix.dirname(g))) && (every || new RegExp(`^${segRe(last)}$`, 'i').test(posix.basename(g)))) found.add(g);
      }
      // everything in a folder (x/. or x/*) can bring any name along
      if (toks.some((x) => /(?:^|[\\/])(?:\.|[^\\/]*[*?][^\\/]*)$/.test(x) || (/^rsync$/i.test(verb) && /\/$/.test(x) && from(x) !== into))) for (const g of homeGuards()) if (g.startsWith(`${into}/`)) found.add(g);
      if (reaches(into, plugins)) found.add(plugins);
    }
  };
  for (const raw of shellSegments(command).flatMap((s) => [s, ...blocksOf(s)])) shell.step(raw, look);
  return [...found];
}
/** Read both ways: a backslash at a line end goes on in Bash, and is the end of a folder's name in PowerShell. */
const guardReached = (command, cwd, roots) => [...new Set([joined(command), command].flatMap((c) => guardReachedAsRead(c, cwd, roots)))];

/**
 * The owner's own files, which no agent writes whatever the owner said: a shell command that writes the sign-off record, its
 * signers or this script's note (the settings deny only the Edit and Write tools there). `cwd`: where the shell stands;
 * `roots`: the project's folder and those of its sessions.
 * Its reason, or null.
 */
export function ownersOnly(command, { standalone = false, cwd = '', roots = [] } = {}) {
  const c = String(command ?? '');
  // where each redirect writes: refused when that is one of the owner's files (`grep done SIGNOFFS.md > /tmp/o` only reads it)
  const redirected = [...c.matchAll(/>>?\s*("[^"]*"|'[^']*'|[^\s"'`;&|<>()]+)/g)].map((m) => m[1]);
  const intoGuard = guardNamed(redirected.join(' '));
  const byName = intoGuard.length ? intoGuard : WRITES.test(c) ? guardNamed(c) : [];
  const guards = byName.length ? byName : guardReached(withoutHeredocs(c), cwd, roots);
  const ofPlugins = [homeGuards().at(-2), pluginFolder()];
  if (guards.length && guards.every((g) => ofPlugins.includes(g))) return `${guards.join(' and ')} ${guards.length === 1 ? 'is' : 'are'} the owner's: only they switch a plugin on or take one away, in the app under Settings, Plugins, or in their own terminal`;
  if (guards.length) {
    return `${guards.join(' and ')} ${guards.length === 1 ? 'keeps' : 'keep'} Cairvio's stop-point hooks working and cannot be modified, moved or removed by an agent (ask the owner or run cairvio sync)`;
  }
  const intoOwn = ownNamed(redirected.join(' '));
  const named = intoOwn.length ? intoOwn : WRITES.test(c) ? ownNamed(c) : [];
  if (!named.length) return null;
  // say what was seen: a command that only reads the file but writes another one (sed -i on a source file) is refused as well
  const seen = intoOwn.length ? 'a redirect (>) into it' : `"${c.match(WRITES)?.[0]}" and the file's name in one command`;
  // named where the command reaches it: a Cairvio project keeps these under .cairvio/
  const isStandalone = standalone || /\.cairvio[\\/]/.test(c);
  const at = (name) => (isStandalone ? '.cairvio/' : 'workflow/') + name;
  const okCmd = isStandalone ? 'cairvio gate --ok-loosened' : 'npm run gate -- --ok-loosened';
  const signCmd = isStandalone ? 'cairvio signoff' : 'npm run signoff';
  if (named.includes('levels.json')) return `this command looks like it writes ${at('levels.json')} (it has ${seen}). That file is the owner's: how strict the gate is. If the command only reads it, run that part on its own and the write as another command; if it means to change it, propose the change and let the owner make it`;
  if (named.includes('loosened-ok.json')) return `this command looks like it writes ${at('loosened-ok.json')} (it has ${seen}). That file is the owner's: the rule loosenings they accepted, written by ${okCmd} in their own terminal`;
  return named.includes('workflow-said.json') ? 'the stop points\' note is written only by the hook, from what the owner types'
    : `${named.join(' and ')} ${named.length === 1 ? 'is' : 'are'} written only by \`${signCmd}\`, in the owner's own terminal`;
}
