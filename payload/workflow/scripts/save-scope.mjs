// Scope binding for Cairvio's own Save button: ties a save yes to one exact project and the exact git tree shown to the person.
// Used by owner-words.mjs (parsing), stop-points.mjs (verifying before commit) and app/src/engine/save-button.ts (creating).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { blocksOf, braced, shellSegments, shellTokens, standing, windowsDrive } from './shell-words.mjs';
import { LOOKS, TAKES_AWAY, WRITES } from './stop-files.mjs';
import { asRun } from './stop-shell.mjs';

/** Prefix of Cairvio's save-button scope line; stripped from the person's timeline and parsed strictly by owner-words.mjs. */
export const SAVE_MARK = '\n\n[cairvio-save: ';

const PROJ_RE = /^[0-9a-f]{16}$/;
const TREE_RE = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
const TOPIC_RE = /^[A-Za-z0-9._/@-]+$/;
const QUOTED_RE = /["“”][^"“”]*["“”]|(^|\s)'[^'\n]*'(?=[\s.,!?;]|$)/g;
const CAIRVIO_FOOTER = /(?:\r?\n){2}(?:From Cairvio: (?:where this work stands is in this file \(read it first\)|what I decided in another talk[^:\n]*)|What I get, and when it must still work, is in this file \(read it first\)[^:\n]*|What I see in the app now[^:\n]*):\r?\n(?:- [^\n]+(?:\r?\n|$))+$/;
const SCOPE_TAIL = /\n*\[cairvio-save:\s+project=([0-9a-f]{16})\s+work=([A-Za-z0-9._/@=,-]+)\]\s*$/;
/** Plain doc/note files agents legitimately touch during /ship (never code, tests, scripts, config, or sign-off records). */
const DOC_NOTE = /^(?!docs\/company\/(?:signoffs|signers)\.md$)(?:[^/]+\.md|docs\/.+\.(?:md|txt|rst|adoc))$/i;
const GIT_ENV = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };

const gitSync = (cwd, args, env = GIT_ENV) => execFileSync('git', ['-c', 'core.quotepath=off', '-c', 'core.longpaths=true', ...args], {
  cwd, env, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
}).trim();

const realOf = (p) => { try { return (realpathSync.native ?? realpathSync)(p); } catch { return resolve(p); } };

/** Stable 16-hex mark of one Git project (shared by its main folder and all its worktrees; distinct for any other project). */
export function projectMark(dir) {
  if (!dir || !existsSync(dir)) return null;
  try {
    const common = realOf(resolve(dir, gitSync(dir, ['rev-parse', '--git-common-dir']))).replace(/\\/g, '/').replace(/\/+$/, '');
    const key = process.platform === 'win32' ? common.toLowerCase() : common;
    return createHash('sha256').update(key).digest('hex').slice(0, 16);
  } catch { return null; }
}

/** The branch name a Git folder stands on (works on unborn branches too); '@' when detached. */
export function branchOfSync(dir) {
  try { return gitSync(dir, ['symbolic-ref', '--short', 'HEAD']) || '@'; } catch { /* detached or unborn */ }
  try { return gitSync(dir, ['branch', '--show-current']) || '@'; } catch { return '@'; }
}

function ownRulesSync(folder) {
  let file = '';
  try { file = gitSync(folder, ['config', '--type=path', '--get', 'core.excludesFile']); } catch { /* default below */ }
  const at = file ? resolve(folder, file) : join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'git', 'ignore');
  try { return readFileSync(at, 'utf8'); } catch { return ''; }
}

/** Exact Git tree SHA of all non-ignored files in a worktree (same algorithm as app/src/engine/changes.ts treeOf). */
export function treeOfSync(dir) {
  if (!dir || !existsSync(dir)) return null;
  let root;
  try { root = gitSync(dir, ['rev-parse', '--show-toplevel']); } catch { return null; }
  const tmp = mkdtempSync(join(tmpdir(), 'cairvio-tree-'));
  try {
    const idx = join(tmp, 'index'), env = { ...GIT_ENV, GIT_INDEX_FILE: idx };
    const realIdx = resolve(root, gitSync(root, ['rev-parse', '--git-path', 'index']));
    if (existsSync(realIdx)) {
      copyFileSync(realIdx, idx);
      const at = Math.floor(statSync(realIdx).mtimeMs / 1000);
      utimesSync(idx, at, at);
    }
    const rules = join(tmp, 'ignore');
    writeFileSync(rules, `${ownRulesSync(root)}\nnode_modules\n`);
    gitSync(root, ['-c', `core.excludesFile=${rules}`, 'add', '-A', '--', '.'], env);
    const tree = gitSync(root, ['write-tree'], env);
    return TREE_RE.test(tree) ? tree : null;
  } catch { return null; } finally {
    try { rmSync(tmp, { recursive: true, force: true, maxRetries: 3, retryDelay: 30 }); } catch { /* temp dir */ }
  }
}

/** Validates and formats a save scope suffix to append to Cairvio's own Save button words. Empty string when invalid. */
export function formatSaveScope(scope) {
  if (!scope || !PROJ_RE.test(String(scope.project ?? '')) || !Array.isArray(scope.work) || !scope.work.length) return '';
  const seen = new Set(), items = [];
  for (const w of scope.work) {
    if (!w || !TOPIC_RE.test(String(w.topic ?? '')) || !TREE_RE.test(String(w.tree ?? '')) || seen.has(w.topic)) return '';
    seen.add(w.topic);
    items.push({ topic: w.topic, tree: w.tree });
  }
  items.sort((a, b) => a.topic.localeCompare(b.topic));
  return `${SAVE_MARK}project=${scope.project} work=${items.map((w) => `${w.topic}=${w.tree}`).join(',')}]`;
}

const stripFooters = (s) => {
  let out = String(s ?? '');
  while (CAIRVIO_FOOTER.test(out)) out = out.replace(CAIRVIO_FOOTER, '');
  return out;
};

/** Strips a valid trailing Cairvio save scope marker so the person only sees plain words in the timeline. */
export function stripSaveScope(text) {
  return stripFooters(text).replace(SCOPE_TAIL, '');
}

/**
 * Splits a trailing unquoted `[cairvio-save: ...]` scope marker from a prompt.
 * Never grants a yes by itself; a malformed unquoted marker sets `malformed: true` so the caller fails closed.
 */
export function splitSaveScope(prompt) {
  const raw = String(prompt ?? ''), base = stripFooters(raw);
  const unq = base.replace(QUOTED_RE, '$1 ');
  const hits = unq.match(/\[cairvio-save:/gi);
  if (!hits) return { text: raw, scope: null, malformed: false };
  if (hits.length > 1) return { text: '', scope: null, malformed: true };
  const m = SCOPE_TAIL.exec(base);
  if (!m) return { text: '', scope: null, malformed: true };
  const before = base.slice(0, m.index);
  if (/\[cairvio-save:/i.test(before.replace(QUOTED_RE, '$1 '))) return { text: '', scope: null, malformed: true };
  const work = [], seen = new Set();
  for (const part of m[2].split(',')) {
    const eq = part.indexOf('=');
    const topic = eq > 0 ? part.slice(0, eq) : '', tree = eq > 0 ? part.slice(eq + 1) : '';
    if (!TOPIC_RE.test(topic) || !TREE_RE.test(tree) || seen.has(topic)) return { text: '', scope: null, malformed: true };
    seen.add(topic);
    work.push({ topic, tree });
  }
  return work.length ? { text: before, scope: { project: m[1], work }, malformed: false } : { text: '', scope: null, malformed: true };
}

const SAFE_NAV = /^(?:cd|chdir|pushd|popd|set-location|sl)$/i;
const SAFE_GIT = new Set(['add', 'commit', 'merge', 'cherry-pick', 'revert', 'am', 'rebase', 'push', 'status', 'diff', 'log', 'show', 'rev-parse', 'branch']);
const COMMIT_GIT = new Set(['commit', 'merge', 'cherry-pick', 'revert', 'am', 'rebase']);
const isGitBin = (t) => /^(?:.*[\\/])?git(?:\.exe)?$/i.test(t);
const isCairvioBin = (t) => /^cairvio(?:\.cmd|\.exe|\.ps1|@[\w.^~-]+)?$/i.test(t);

/** Strips benign stderr redirections (2>&1, 2>/dev/null, 2>$null) before checking for file-writing redirections. */
const withoutSafeRedir = (s) => s.replace(/\b2>(?:&1|\s*(?:\/dev\/null|\$null))\b/gi, '');
/** Strips literal quoted heredoc commit messages (e.g. git commit -m "$(cat <<'EOF'\n...\nEOF\n)" or -F - <<'EOF'). */
function withoutCommitHeredocs(s) {
  let out = String(s ?? '').replace(/(\bgit(?:\.exe)?\b[^\n;&|]*\bcommit\b[^\n;&|]*?(?:-[a-z]*m|--message)[\s=]+)"\$\(\s*cat\s+<<-?\s*(['"])(\w+)\2[ \t]*\r?\n(?:(?![ \t]*\3[ \t]*(?:\r?\n|$))[^\n]*\r?\n)*[ \t]*\3[ \t]*(?:\r?\n)?[ \t]*\)"/gi, '$1""');
  return out.replace(/(\bgit(?:\.exe)?\b[^\n;&|]*\bcommit\b[^\n;&|]*?(?:-F|--file)[\s=]+-\s*)<<-?\s*(['"])(\w+)\2[ \t]*\r?\n(?:(?![ \t]*\3[ \t]*(?:\r?\n|$))[^\n]*\r?\n)*[ \t]*\3(?=[ \t]*(?:\r?\n|$))/gi, '$1');
}

function cleanSegment(seg) {
  let bad = false;
  const clean = withoutSafeRedir(seg).replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, (m) => {
    if (m[0] === "'") return "''";
    const inner = m.slice(1, -1);
    if (/(?<!\\)(?:\\\\)*\$\(/.test(inner)) { bad = true; return m; }
    if (inner.includes('`')) {
      const ticks = inner.match(/`/g) ?? [];
      if (!(ticks.length === 1 && /`\n?[nrt0abfv"'$]/.test(inner))) { bad = true; return m; }
    }
    return '""';
  });
  return bad || /(?<!\\)(?:\\\\)*(?:\$\(|`)/.test(clean) || /[<>]/.test(clean) || WRITES.test(clean) ? null : clean;
}

function sessionCall(words, at) {
  const first = (words[0] ?? '').replace(/\\/g, '/').split('/').at(-1).replace(/\.exe$/i, '').toLowerCase();
  if (isCairvioBin(words[0] ?? '')) return sessionVerb(words.slice(1));
  if (first === 'npx') {
    let i = 1;
    while (words[i] && /^(?:--no-install|-y|--yes|--)$/.test(words[i])) i++;
    return isCairvioBin(words[i] ?? '') ? sessionVerb(words.slice(i + 1)) : null;
  }
  if (first === 'node') {
    if (!/(?:^|[\\/])workflow[\\/]scripts[\\/]session\.mjs$/i.test(words[1] ?? '')) return null;
    const sv = sessionVerb(['session', ...words.slice(2)]);
    return sv ? { ...sv, scriptDir: resolve(at, windowsDrive(words[1]), '../../..') } : null;
  }
  if (first === 'npm' && words[1] === 'run' && words[2] === 'session') return sessionVerb(['session', ...(words[3] === '--' ? words.slice(4) : words.slice(3))]);
  return null;
}

/** Whether a shell segment is safe to run alongside a scoped save commit (navigation, read-only, git save, or cairvio session). */
function safeSegment(seg, raw, at) {
  if (cleanSegment(raw) === null || cleanSegment(seg) === null) return false;
  if (/^(?:export\s+|declare(?:\s+-[a-zA-Z]+)*\s+)?(?!GIT_(?:AUTHOR|COMMITTER)_\w*=|GIT_OPTIONAL_LOCKS=)[A-Za-z_]\w*=/i.test(raw.replace(/^[({\s]+/, ''))) return false;
  const words = shellTokens(seg).flatMap(braced);
  const first = (words[0] ?? '').replace(/\\/g, '/').split('/').at(-1).replace(/\.exe$/i, '');
  if (!first || SAFE_NAV.test(first)) return true;
  if (LOOKS.test(first)) return !TAKES_AWAY.test(first) && !/^(?:find|command)$/i.test(first) && !words.slice(1).some((a) => /^--(?:pre|hostname-bin)(?:=|$)/i.test(a));
  if (isGitBin(words[0] ?? '')) {
    const sub = gitSub(words.slice(1));
    if (!sub || sub.hasConfig || !SAFE_GIT.has(sub.verb)) return false;
    if (/^(?:diff|log|show)$/.test(sub.verb) && sub.args.some((a) => /^--(?:output|ext-diff)(?:=|$)/.test(a))) return false;
    if (sub.verb === 'branch' && sub.args.some((a) => /^-(?:[dDmMfFcC]|-[dfm]|-delete|--move|--copy|--force|--set-upstream)/.test(a))) return false;
    if (sub.verb === 'rebase' && sub.args.some((a) => /^(?:-[a-zA-Z]*x|--exec(?:=|$))/.test(a))) return false;
    return true;
  }
  return sessionCall(words, at) !== null;
}

function gitSub(rest) {
  let i = 0, dir = '', hasConfig = false;
  while (rest[i]?.startsWith('-')) {
    const [, name, value] = /^([^=]*)(?:=(.*))?$/.exec(rest[i]);
    if (/^(?:-c|--config-env)$/.test(name)) hasConfig = true;
    if (/^(?:-C|--git-dir|--work-tree)$/.test(name)) {
      dir = (value ?? rest[i + 1] ?? '').replace(/(.)[\\/]\.git[\\/]?$/, '$1');
      i += value === undefined ? 2 : 1;
    } else i += /^(?:-c|--config-env|--namespace)$/.test(name) && value === undefined ? 2 : 1;
  }
  return rest[i] ? { dir, verb: rest[i].toLowerCase(), args: rest.slice(i + 1), hasConfig } : null;
}

function sessionVerb(rest) {
  let i = 0, proj = '';
  if (rest[i] === '--project') { proj = rest[i + 1] ?? ''; i += 2; }
  if (rest[i] !== 'session') return null;
  const args = rest.slice(i + 1);
  const f = args.indexOf('--finish');
  if (f >= 0) return { kind: 'finish', proj, topic: args[f + 1] ?? '' };
  if (args.includes('--commit-notes')) return { kind: 'commit-notes', proj };
  if (args.includes('--push')) return { kind: 'push', proj };
  return null;
}

function onlyDocChanges(folder, shownTree, nowTree) {
  try {
    if (gitSync(folder, ['cat-file', '-t', shownTree]) !== 'tree') return false;
    const files = gitSync(folder, ['diff-tree', '-r', '--no-commit-id', '--name-only', shownTree, nowTree]).split(/\r?\n/).filter(Boolean);
    return files.length > 0 && files.every((f) => DOC_NOTE.test(f));
  } catch { return false; }
}

function onlyDocDirty(dir) {
  try {
    const raw = execFileSync('git', ['-c', 'core.quotepath=off', 'status', '--porcelain', '-uall'], { cwd: dir, env: GIT_ENV, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const files = raw.split(/\r?\n/).filter(Boolean).flatMap((l) => l.slice(3).split(' -> ')).map((f) => f.replace(/^"|"$/g, '')).filter((f) => !/^node_modules\/?$/.test(f));
    return files.every((f) => DOC_NOTE.test(f));
  } catch { return false; }
}

function worktreeForTopic(dir, topic) {
  try {
    const out = gitSync(dir, ['worktree', 'list', '--porcelain']);
    for (const block of out.split(/\r?\n\r?\n/)) {
      if (new RegExp(`^branch refs/heads/${topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').test(block)) {
        return /^worktree (.+)$/m.exec(block)?.[1]?.trim() ?? null;
      }
    }
  } catch { /* no worktree */ }
  return null;
}

const PS_IF_OK = /^if\s*\(\s*(?:\$\?|\$LASTEXITCODE\s*-eq\s*0)\s*\)\s*\{([\s\S]*)\}$/i;
function collectTargets(read, cwd, real) {
  if (/\bGIT_(?!AUTHOR_|COMMITTER_|OPTIONAL_LOCKS\b)\w+/.test(read)) return null;
  const to = (at, folder) => { const p = windowsDrive(folder); return /[$`%*]/.test(p) ? '\0' : real(resolve(at, p)); };
  const shell = standing(cwd, to), targets = [];
  let bad = false;
  const inspect = (seg, raw) => {
    if (bad || !seg.trim()) return;
    if (!safeSegment(seg, raw, shell.at) || shell.at === '\0') { bad = true; return; }
    const words = shellTokens(seg).flatMap(braced);
    if (isGitBin(words[0] ?? '')) {
      const sub = gitSub(words.slice(1));
      if (!sub || !COMMIT_GIT.has(sub.verb)) return;
      const dir = sub.dir ? to(shell.at, sub.dir) : shell.at;
      if (dir === '\0') { bad = true; return; }
      targets.push({ kind: 'dir', dir });
      return;
    }
    const sv = sessionCall(words, shell.at);
    if (!sv || sv.kind === 'push') return;
    const dir = sv.proj ? to(shell.at, sv.proj) : shell.at;
    if (dir === '\0' || (sv.kind === 'finish' && !TOPIC_RE.test(sv.topic))) { bad = true; return; }
    const scriptDir = sv.scriptDir ? real(sv.scriptDir) : null;
    targets.push(sv.kind === 'finish' ? { kind: 'finish', dir, topic: sv.topic, scriptDir } : { kind: sv.kind, dir, scriptDir });
  };
  for (const s of shellSegments(read)) {
    const ps = PS_IF_OK.exec(s.trim());
    for (const raw of ps ? shellSegments(ps[1]) : [s, ...blocksOf(s)]) shell.step(raw, (seg) => inspect(seg, raw));
  }
  return bad || !targets.length ? null : targets;
}

/**
 * Verifies a commit command against the exact project, branch/topic and Git tree bound to Cairvio's Save button.
 * Returns null when it matches, or a plain-English refusal reason otherwise (always fails closed).
 */
export function verifySaveScope(command, scope, ctx = {}) {
  if (!scope || !PROJ_RE.test(String(scope.project ?? '')) || !Array.isArray(scope.work) || !scope.work.length) {
    return 'Stop point: this commit waits for the owner. The save approval could not be verified.';
  }
  const cwd = ctx.cwd;
  if (!cwd || !existsSync(cwd)) {
    return 'Stop point: this commit waits for the owner. Cairvio could not verify which work this Save button was for.';
  }
  const real = ctx.real ?? realOf;
  const targets = collectTargets(asRun(withoutCommitHeredocs(command)), cwd, real);
  if (!targets) {
    return 'Stop point: this commit waits for the owner. That Save button only counts for the work as shown, without other file changes in the same command.';
  }
  for (const t of targets) {
    const mark = projectMark(t.dir);
    if (!mark || mark !== scope.project || (t.scriptDir && projectMark(t.scriptDir) !== scope.project)) {
      return 'Stop point: this commit waits for the owner. That Save button was for another project, so it does not count here.';
    }
    if (t.kind === 'commit-notes') {
      if (!onlyDocDirty(t.dir)) return 'Stop point: this commit waits for the owner. Only plain notes and docs in main can be saved alongside that Save button.';
      continue;
    }
    const topic = t.kind === 'finish' ? t.topic : branchOfSync(t.dir);
    const entry = scope.work.find((w) => w.topic === topic);
    if (!entry) {
      return `Stop point: this commit waits for the owner. That Save button was for other work, not "${topic}".`;
    }
    const folder = t.kind === 'finish' ? worktreeForTopic(t.dir, t.topic) : t.dir;
    const tree = folder ? treeOfSync(folder) : null;
    if (!tree || (tree !== entry.tree && !onlyDocChanges(folder, entry.tree, tree))) {
      return 'Stop point: this commit waits for the owner. The work changed after the Save button was shown, so that yes no longer counts. Show the newest work and ask again.';
    }
  }
  return null;
}
