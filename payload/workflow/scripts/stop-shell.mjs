// Which shell commands wait for the owner's word or touch the owner's files (stop-points.mjs). Apart from owner-words.mjs, so an
// update that keeps a project's own edited owner-words.mjs still gives stop-points.mjs every name it imports.
import { homedir } from 'node:os';
import { basename, posix, resolve } from 'node:path';

/** What a shell command would do that waits for the owner: 'commit', 'push' or null. */
export function needsWord(command) {
  const c = String(command ?? '');
  // git's own subcommand, also by its full path (/usr/bin/git, git.exe) and after any options before it (git -C <dir> -c x=y
  // commit); not the word in a path or a message
  const sub = (name) => new RegExp(`(?:^|[\\s;&|(/\\\\"'])git(?:\\.exe)?["']?(?:\\s+(?:-[Cc]\\s+(?:"[^"]*"|'[^']*'|[^\\s"']+)|--?[\\w-]+(?:=(?:"[^"]*"|'[^']*'|[^\\s"']+))?))*\\s+${name}(?![\\w-])`).test(c);
  // the session script by its file or through npm (npm run session -- x --finish)
  const session = (flags) => new RegExp(`\\bsession(?:\\.mjs)?\\b[^|;&\\n]*--(?:${flags})\\b`).test(c);
  if (sub('push') || session('push') || /\bgh(?:\.exe)?\s+pr\s+merge\b/.test(c)) return 'push';
  // every git command that makes a commit: commit and merge, and cherry-pick, revert, am and rebase (stopping one is free)
  if (['commit', 'merge', 'cherry-pick', 'revert', 'am', 'rebase'].some((n) => sub(`${n}(?!\\s+--(?:abort|quit))`)) || session('finish|merge|commit-notes')) return 'commit';
  return null;
}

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
    // the plugins the owner said yes to
    path(env.CAIRVIO_HOME || `${home}/.cairvio`, 'plugins.json'),
    // the folder of the command those hooks call, where the app puts it: Windows would take a cairvio.exe there before cairvio.cmd
    path(env.CAIRVIO_HOME || `${home}/.cairvio`, 'bin'),
  ];
}
/** Cairvio's copies of the plugins: an agent may read them and copy from them, and only the owner takes one away. */
export const pluginFolder = (env = process.env, home = homedir()) => posix.normalize(`${env.CAIRVIO_HOME || `${home}/.cairvio`}/plugins`.replace(/\\/g, '/')).toLowerCase();
// a command that writes files it names (a redirect is judged by where it points: reading the record into /tmp is fine)
const WRITES = /(?:\btee\b|\bsed\s+(?:-\w*i|--in-place)|\bperl\s+-\w*i|\b(?:cp|mv|rm|truncate|dd|install|ln)\b|\b(?:write|append)File(?:Sync)?\b|\bcreateWriteStream\b|\bopen\s*\([^)]*['"][wa]|\b(?:(?:Set|Add|Clear)-Content|Out-File|(?:Remove|Move|Copy|Rename|Set|New|Clear)-Item)\b|\bgit\s+(?:checkout|restore|apply|am)\b)/i;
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
const homeNamed = (word) => homeGuards().filter((g) => word.toLowerCase() === g || word.toLowerCase().endsWith(`/${g.split('/').slice(-2).join('/')}`));
function guardNamed(command) {
  const words = String(command ?? '').split(/[\s"'`;&|<>()=,]+/).filter(Boolean).map((w) => w.replace(/\\/g, '/').replace(/^\.\//, ''));
  return [...new Set([...GUARD_PATHS.filter((gp) => words.some((w) => (/[*?]/.test(w)
    ? globNames(w, gp)
    : w.toLowerCase() === gp || w.toLowerCase().endsWith('/' + gp)))), ...words.flatMap(homeNamed)])];
}

// a segment that takes its paths away or puts others in their place, by its first word (git's by its subcommand)
const TAKES_AWAY = /^(?:rm|rmdir|rd|del|erase|unlink|shred|mv|move|ren|rename|ri|mi|rni|(?:Remove|Move|Rename)-Item)$/i;
// what only looks at a file, for the folder where nothing but the app writes
const LOOKS = /^(?:ls|dir|cat|bat|type|head|tail|less|more|file|stat|wc|grep|rg|ugrep|findstr|find|test|\[|echo|printf|which|where|command|diff|cmp|(?:sha|md5)\w*|realpath|readlink|(?:Get|Test|Resolve|Select|Write)-\w+|gc|gci|gi|jq)$/i;
// a program that can write what its text says
const RUNS_CODE = /^(?:node|bun|deno|python[\d.]*|py|perl|ruby|php|osascript)$/i;
const PUTS_IN = /^(?:cp|copy|install|ln|mv|move|rsync|scp|cpi|mi|(?:Copy|Move)-Item)$/i;
const GIT_TAKES_AWAY = new Set(['rm', 'mv', 'checkout', 'restore']);
const RUNS_ANOTHER = /^(?:sudo|command|env|nohup|time|xargs)$/i;

/**
 * The hook files a command reaches without naming one in full: it removes or moves the folder that holds them (`rm -rf .claude`),
 * copies one into that folder, or names one from inside it (`cd .claude && rm settings.json`).
 */
function guardReached(command) {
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
  const found = new Set();
  const code = /\bplugins\.json\b/i.test(command) && /\.cairvio\b|\bCAIRVIO_HOME\b/i.test(command);
  for (const raw of shellSegments(joined(command))) {
    const seg = raw.replace(/^[({\s]+/, '').replace(ENV_PRE, '');
    const toks = shellTokens(seg);
    while (toks.length > 1 && RUNS_ANOTHER.test(toks[0])) toks.shift();
    const verb = basename((toks.shift() ?? '').replace(/\\/g, '/')).replace(/\.exe$/i, '');
    if (/^(?:cd|chdir|pushd|Set-Location|sl)$/i.test(verb)) {
      const to = toks.find((t) => !t.startsWith('-') && !/^\/d$/i.test(t));
      at = to ? from(to) : toks.length ? at : from('~');
      continue;
    }
    const redirects = [...seg.matchAll(/>>?\s*((?:"[^"]*"|'[^']*'|[^\s"'`;&|<>()])+)/g)].map((m) => from(m[1].replace(/["']/g, '')));
    const paths = toks.filter((t) => !t.startsWith('-')).map((t) => from(t.replace(/\)+$/, '')));
    const sub = /^git$/i.test(verb) ? toks.find((t, i) => !t.startsWith('-') && !/^-[Cc]$/.test(toks[i - 1] ?? ''))?.toLowerCase() : null;
    if (!LOOKS.test(verb)) for (const p of paths) for (const g of [record, bin]) if (reaches(p, g)) found.add(g);
    if (code && RUNS_CODE.test(verb)) found.add(record);
    const written = [...redirects, ...(WRITES.test(seg) || TAKES_AWAY.test(verb) || GIT_TAKES_AWAY.has(sub) ? paths : [])];
    for (const p of written) for (const g of all) if (reaches(p, g)) found.add(g);
    // copying out of a plugin is fine, and so is a skill's own script
    for (const p of PUTS_IN.test(verb) ? redirects : written) if (reaches(p, plugins)) found.add(plugins);
    if (TAKES_AWAY.test(verb) || GIT_TAKES_AWAY.has(sub) || (/^find$/i.test(verb) && /\s-delete\b|\brm\b/.test(seg))) {
      // the last path of a move is where it lands, judged below
      for (const p of paths.length > 1 && PUTS_IN.test(verb) ? paths.slice(0, -1) : paths) { for (const g of holds(p)) found.add(g); if (reaches(p, plugins)) found.add(plugins); }
    }
    if (PUTS_IN.test(verb) && paths.length > 1) {
      // cp -t FOLDER FILE names the folder first
      const t = toks.findIndex((x) => /^(?:-\w*t|--target-directory)$/.test(x)), named = /^--target-directory=(.+)$/.exec(toks.find((x) => x.startsWith('--target-directory=')) ?? '')?.[1];
      const into = named ? from(named) : t >= 0 && toks[t + 1] ? from(toks[t + 1]) : paths.at(-1);
      for (const p of paths) if (p !== into) for (const g of all) if (reaches(posix.join(into, posix.basename(p)), g)) found.add(g);
      // everything in a folder (x/. or x/*) can bring any name along
      if (toks.some((x) => /(?:^|[\\/])(?:\.|[^\\/]*[*?][^\\/]*)$/.test(x) || (/^rsync$/i.test(verb) && /\/$/.test(x) && from(x) !== into))) for (const g of homeGuards()) if (g.startsWith(`${into}/`)) found.add(g);
      if (reaches(into, plugins)) found.add(plugins);
    }
  }
  return [...found];
}

/**
 * The owner's own files, which no agent writes whatever the owner said: a shell command that writes the sign-off record, its
 * signers or this script's note (the settings deny only the Edit and Write tools there). Its reason, or null.
 */
export function ownersOnly(command, { standalone = false } = {}) {
  const c = String(command ?? '');
  // where each redirect writes: refused when that is one of the owner's files (`grep done SIGNOFFS.md > /tmp/o` only reads it)
  const redirected = [...c.matchAll(/>>?\s*("[^"]*"|'[^']*'|[^\s"'`;&|<>()]+)/g)].map((m) => m[1]);
  const intoGuard = guardNamed(redirected.join(' '));
  const byName = intoGuard.length ? intoGuard : WRITES.test(c) ? guardNamed(c) : [];
  const guards = byName.length ? byName : guardReached(c);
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

/** A line that goes on under itself, as one line. */
const joined = (command) => String(command ?? '').replace(/(?:\\|\s`)\r?\n/g, ' ');

/** What runs inside another command: (...), and $(...) or `...` also between double quotes. A bracket in a message runs nothing. */
function insides(command) {
  const out = [], s = String(command ?? '');
  let quote = '', tick = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote === "'") { if (ch === "'") quote = ''; continue; }
    if (ch === '\\') { i++; continue; }
    if (ch === '"') quote = quote ? '' : '"';
    else if (ch === "'" && !quote) quote = "'";
    else if (ch === '`') { tick = !tick; if (tick) out.push(s.slice(i + 1)); }
    else if (ch === '(' && (!quote || s[i - 1] === '$')) out.push(s.slice(i + 1));
  }
  return out;
}

/** Splits a shell command into segments on ;, &, | and newlines outside single/double quotes. */
function shellSegments(command) {
  const out = [];
  let cur = '', quote = '';
  const s = String(command ?? '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quote) {
      cur += ch;
      if (ch === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i];
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; cur += ch; continue; }
    if (/[;&|\n]/.test(ch)) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const binRe = (names) => new RegExp(`^(?:"[^"]*(?:${names})(?:\\.(?:exe|cmd))?"|'[^']*(?:${names})(?:\\.(?:exe|cmd))?'|(?:[^\\s]*[/\\\\])?(?:${names})(?:\\.(?:exe|cmd))?)(?=\\s|$)`, 'i');
const GIT_CMD = binRe('git');
const GH_CMD = binRe('gh');
const NPM_CMD = binRe('npm');
const NODE_CMD = binRe('node');
const INFRA_CMD = binRe('tofu|terraform');
const PULUMI_CMD = binRe('pulumi');
const ENV_PRE = /^(?:[\w.]+=[^\s]+\s+)*/;
const WAIVER_LABEL = /(?:^|[-_])(ok|skip|bypass|waive|override|nocheck|force)(?:$|[-_])|^no-/i;

const RUNS_TEXT = /^(?:cmd|powershell|pwsh|(?:ba|z)?sh|start|start-process|saps|call|sudo|exec|env|command|nohup|eval|iex|invoke-expression|wscript|explorer)$/i;
/** Whether a command runs the app's uninstaller, or the app the way its uninstaller does. Naming one in a text or a search is fine. */
function takesCairvioOff(seg) {
  const [first = '', ...rest] = shellTokens(seg.replace(/\\ /g, '\u0001').replace(/^[&(.\s]+(?=["'])/, '')).map((t) => t.replaceAll('\u0001', ' '));
  const name = first.replace(/\\/g, '/').split('/').at(-1).replace(/\.exe$/i, '');
  if (/^winget$/i.test(name)) return /^(?:uninstall|remove|rm)$/i.test(rest[0] ?? '') && rest.some((t) => /cairvio/i.test(t));
  if (/^uninstall(?: cairvio|.*[*?])/i.test(name)) return true;
  if (/^cairvio$/i.test(name)) return rest.includes('--leave');
  return RUNS_TEXT.test(name) && (/uninstall(?:\\? cairvio|[^\s"']*[*?])/i.test(seg) || (/cairvio(?:\.exe)?\b/i.test(seg) && /--leave\b/.test(seg)));
}

/** Splits a shell segment into unquoted tokens (preserving quoted strings as single tokens). */
function shellTokens(seg) {
  const out = [];
  let cur = '', quote = '', inTok = false;
  for (let i = 0; i < seg.length; i++) {
    const ch = seg[i];
    if (quote) {
      if (ch === '\\' && quote === '"' && ['"', '\\', '$', '`'].includes(seg[i + 1])) { cur += seg[++i]; continue; }
      if (ch === quote) { quote = ''; continue; }
      cur += ch;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; inTok = true; continue; }
    if (/\s/.test(ch)) { if (inTok) { out.push(cur); cur = ''; inTok = false; } continue; }
    cur += ch;
    inTok = true;
  }
  if (inTok) out.push(cur);
  return out;
}

/**
 * Shell commands no agent may run whatever the owner said (mirrors .claude/settings.json's deny list for agents without
 * settings.json permission enforcement, such as Antigravity): skipping the push guard, force-pushing, sign-offs, --ok-loosened,
 * waiver PR labels, and applying or destroying infrastructure. Returns the reason, or null.
 */
export function deniedShell(command, { standalone = false } = {}, depth = 0) {
  command = joined(command);
  const inside = insides(command).map((s) => s.trim()).filter((s) => /^\S*cairvio/i.test(s)).map((s) => s.replace(/[)`][\s\S]*$/, ''));
  for (const raw of [...shellSegments(command), ...inside]) {
    // a command given to another shell as text: bash -c "...", eval "..."
    const words = shellTokens(raw.replace(ENV_PRE, ''));
    if (/^(?:eval|iex|invoke-expression)$/i.test(words[0] ?? '') && depth < 4) { const why = deniedShell(words.slice(1).join(' '), { standalone }, depth + 1); if (why) return why; }
    const shell = words.findIndex((t) => /(?:^|[\\/])(?:ba|z|da|k)?sh(?:\.exe)?$|(?:^|[\\/])(?:cmd|pwsh|powershell)(?:\.exe)?$/i.test(t));
    const given = shell < 0 ? -1 : words.findIndex((t, i) => i > shell && /^(?:-\w*c|-Command|\/[ck])$/i.test(t));
    if (given > 0 && depth < 4) { const why = deniedShell(words.slice(given + 1).join(' '), { standalone }, depth + 1); if (why) return why; }
    const seg = raw.replace(ENV_PRE, '');
    if (!seg) continue;
    if (GIT_CMD.test(seg)) {
      const rest = seg.replace(GIT_CMD, '');
      // parse pre-subcommand git options so a flag or "config core.hooksPath" inside a commit message or grep never triggers
      const m = /^((?:\s+(?:-[Cc]\s+(?:"[^"]*"|'[^']*'|\S+)|--?[\w-]+(?:=(?:"[^"]*"|'[^']*'|\S+))?))*)\s+([\w-]+)(.*)$/.exec(rest);
      if (m) {
        const [, opts, sub, args] = m;
        if (/(?:^|\s)-c\s+["']?core\.hooksPath\b/i.test(opts)) return 'changing git core.hooksPath is refused (it bypasses the push guard)';
        if (sub === 'config' && /\bcore\.hooksPath\b/i.test(args)) return 'changing git core.hooksPath is refused (it bypasses the push guard)';
        if (sub === 'push' && /(?:^|\s)(?:--no-verify|--force|-f)(?=\s|$)/.test(args)) return 'force-pushing or skipping the push guard (--no-verify, --force, -f) is refused';
      }
      continue;
    }
    if (GH_CMD.test(seg)) {
      const toks = shellTokens(seg.replace(GH_CMD, '').trim());
      let i = 0;
      while (i < toks.length && toks[i].startsWith('-')) {
        const f = toks[i++];
        if ((f === '-R' || f === '--repo' || f === '--hostname') && i < toks.length) i++;
      }
      if (toks[i]?.toLowerCase() === 'pr' && toks[i + 1]?.toLowerCase() === 'edit') {
        const labels = [];
        for (let j = i + 2; j < toks.length; j++) {
          const t = toks[j];
          if (t === '--add-label' || t === '-l') { if (j + 1 < toks.length) labels.push(...toks[++j].split(',')); }
          else if (/^(?:--add-label|-l)=/.test(t)) labels.push(...t.slice(t.indexOf('=') + 1).split(','));
        }
        const bad = labels.find((l) => WAIVER_LABEL.test(l.trim()));
        if (bad) return `adding a bypass or waiver PR label (${bad.trim()}) runs only in the owner's own terminal`;
      }
      continue;
    }
    const npmRest = NPM_CMD.test(seg) ? seg.replace(NPM_CMD, '').trim() : null;
    const nodeRest = NODE_CMD.test(seg) ? seg.replace(NODE_CMD, '').trim() : null;
    if ((npmRest && /^run\s+signoff\b/i.test(npmRest)) || (nodeRest && /\bsignoff\.mjs\b/i.test(nodeRest))) {
      return `\`${standalone ? 'cairvio signoff' : 'npm run signoff'}\` runs only in the owner's own terminal`;
    }
    if ((npmRest && /^run\s+gate\b[^\n]*--ok-loosened\b/i.test(npmRest)) || (nodeRest && /\bgate\.mjs\b[^\n]*--ok-loosened\b/i.test(nodeRest))) {
      return '`--ok-loosened` runs only in the owner\'s own terminal';
    }
    if ((npmRest && (/^run\s+infra-apply\b/i.test(npmRest) || /^run\s+infra-plan\b[^\n]*--allow-destroy\b/i.test(npmRest)))
      || (nodeRest && /\binfraplan\.mjs\b[^\n]*(?:--apply\b|--allow-destroy\b)/i.test(nodeRest))
      || (INFRA_CMD.test(seg) && /^\s+apply\b/i.test(seg.replace(INFRA_CMD, '')))
      || (PULUMI_CMD.test(seg) && /^\s+up\b/i.test(seg.replace(PULUMI_CMD, '')))) {
      return 'applying or destroying infrastructure runs only in the owner\'s own terminal';
    }
    const toks = shellTokens(seg).map((t) => t.toLowerCase());
    const cairvioIdx = toks.findIndex((t) => /(?:^|[\\/])cairvio(?:\.cmd|\.exe|\.ps1|\.mjs|@[\w.^~-]+)?$/i.test(t));
    if (takesCairvioOff(seg)) {
      return 'only the owner takes Cairvio off this computer: it takes the stop points away for every project';
    }
    if (cairvioIdx >= 0) {
      if (toks.includes('--ok-loosened')) {
        return '`--ok-loosened` runs only in the owner\'s own terminal';
      }
      let subIdx = cairvioIdx + 1;
      if (toks[subIdx] === '--project') subIdx += 2;
      const sub = toks[subIdx];
      if (sub === 'signoff') {
        return '`cairvio signoff` runs only in the owner\'s own terminal';
      }
      const what = sub === 'plugin' && /^(on|remove)(?=[<>]|$)/.exec(toks[subIdx + 1] ?? '')?.[1];
      if (what) {
        return `\`cairvio plugin ${what}\` is the owner's: in the app under Settings, Plugins, or in their own terminal`;
      }
      if (sub === 'computer' && toks.includes('--remove')) {
        return '`cairvio computer --remove` runs only in the owner\'s own terminal: it takes the stop points away for every project';
      }
      if (sub === 'eject' || sub === 'restore') {
        return `\`cairvio ${sub}\` runs only in the owner's own terminal; ask the owner to run it`;
      }
    }
    const cfgAt = toks.indexOf('config');
    if (cfgAt > 0 && ['set', 'edit'].includes(toks[cfgAt + 1])
      && toks.slice(0, cfgAt).some((t) => /(?:^|[\\/])cairvio(?:\.cmd|\.exe|\.ps1|\.mjs)?$/i.test(t))) {
      const rest = toks.slice(cfgAt + 2);
      const targetsOwner = rest.some((t, i) => t === '--scope=owner' || (t === '--scope' && rest[i + 1] === 'owner')
        || t.startsWith('owner.') || /^(?:phase|preset|replies|process|reach|cache)(?:\.|$)/.test(t));
      if (targetsOwner) return '.cairvio/levels.json is owner-only and cannot be changed through cairvio config';
    }
  }
  return null;
}

const GIT_MUT_SUBS = new Set(['merge', 'cherry-pick', 'apply', 'am', 'checkout', 'restore', 'pull', 'rebase', 'reset', 'clean', 'rm', 'mv', 'commit', 'stash']);

/**
 * Whether a shell command from inside a session worktree tries to mutate or pull from a sibling session worktree.
 * Only applies when `worktree` is a session folder (different from `main`). `real` gives a path's own name behind a link or a
 * short Windows name. Returns the reason, or null.
 */
export function siblingShell(command, { main = '', worktree = '', worktrees = [], real = (p) => p } = {}) {
  if (!worktree || !main || !worktrees.length) return null;
  const norm = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  const m = norm(main), cur = norm(worktree);
  if (cur === m) return null;
  const siblings = worktrees.filter((w) => { const n = norm(w); return n && n !== m && n !== cur; });
  if (!siblings.length) return null;
  const inDir = (target, dir) => {
    const t = norm(target), d = norm(dir);
    return t === d || t.startsWith(`${d}/`);
  };
  for (const raw of shellSegments(command)) {
    const seg = raw.replace(ENV_PRE, '');
    if (!seg) continue;
    let isMut = WRITES.test(seg) || /(?<![\d&])>>?\s*\S+/.test(seg);
    if (!isMut && GIT_CMD.test(seg)) {
      const toks = shellTokens(seg.replace(GIT_CMD, '').trim());
      let i = 0;
      while (i < toks.length && toks[i].startsWith('-')) {
        const f = toks[i++];
        if ((f === '-C' || f === '-c' || f === '--git-dir' || f === '--work-tree') && i < toks.length) i++;
      }
      if (GIT_MUT_SUBS.has(toks[i]?.toLowerCase() ?? '')) isMut = true;
    }
    if (!isMut) continue;
    const toks = shellTokens(seg).flatMap((t) => {
      const eq = t.indexOf('=');
      return eq > 0 && t.startsWith('-') ? [t, t.slice(eq + 1)] : [t];
    });
    for (const tok of toks) {
      const cleaned = tok.replace(/^>>?/, '');
      if (!cleaned || cleaned.startsWith('-')) continue;
      const resolved = real(resolve(worktree, cleaned));
      for (const s of siblings) {
        if (inDir(resolved, s)) {
          const name = basename(s.replace(/\\/g, '/').replace(/\/+$/, ''));
          return `this command targets another session folder (${name}). Stay in your own session folder; do not modify or merge from a sibling session's worktree`;
        }
      }
    }
  }
  return null;
}
