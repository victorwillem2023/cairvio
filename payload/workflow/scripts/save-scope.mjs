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
const SCOPE_TAIL = /\n*\[cairvio-save:\s+project=([0-9a-f]{16})\s+work=([A-Za-z0-9._/@=,-]+)\]\s*$/;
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

/** Strips a valid trailing Cairvio save scope marker so the person only sees plain words in the timeline. */
export function stripSaveScope(text) {
  return String(text ?? '').replace(SCOPE_TAIL, '');
}

/**
 * Splits a trailing unquoted `[cairvio-save: ...]` scope marker from a prompt.
 * Never grants a yes by itself; a malformed unquoted marker sets `malformed: true` so the caller fails closed.
 */
export function splitSaveScope(prompt) {
  const raw = String(prompt ?? '');
  const unq = raw.replace(QUOTED_RE, '$1 ');
  const hits = unq.match(/\[cairvio-save:/gi);
  if (!hits) return { text: raw, scope: null, malformed: false };
  if (hits.length > 1) return { text: '', scope: null, malformed: true };
  const m = SCOPE_TAIL.exec(raw);
  if (!m) return { text: '', scope: null, malformed: true };
  const before = raw.slice(0, m.index);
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
const isCairvioBin = (t) => /(?:^|[\\/])cairvio(?:\.cmd|\.exe|\.ps1|\.mjs|@[\w.^~-]+)?$/i.test(t);

/** Strips benign stderr redirections (2>&1, 2>/dev/null, 2>$null) before checking for file-writing redirections. */
const withoutSafeRedir = (s) => s.replace(/\b2>(?:&1|\s*(?:\/dev\/null|\$null))\b/gi, '');

/** Whether a shell segment is safe to run alongside a scoped save commit (navigation, read-only, git save, or cairvio session). */
function safeSegment(seg) {
  const noSingle = withoutSafeRedir(seg).replace(/'[^']*'/g, "''");
  if (/(?:^|[^\\])(?:\$\(|`)/.test(noSingle)) return false;
  const clean = noSingle.replace(/"(?:\\.|[^"\\])*"/g, '""');
  if (/[<>]/.test(clean) || WRITES.test(clean)) return false;
  const words = shellTokens(seg).flatMap(braced);
  const first = (words[0] ?? '').replace(/\\/g, '/').split('/').at(-1).replace(/\.exe$/i, '');
  if (!first || SAFE_NAV.test(first) || LOOKS.test(first)) return !TAKES_AWAY.test(first);
  if (isGitBin(words[0] ?? '')) {
    const sub = gitSub(words.slice(1));
    return Boolean(sub && SAFE_GIT.has(sub.verb));
  }
  if (isCairvioBin(words[0] ?? '')) return sessionVerb(words.slice(1)) !== null;
  if (/^(?:node|npm)$/i.test(first)) return /\bsession(?:\.mjs)?\b/.test(seg) && /--(?:finish|push|commit-notes)\b/.test(seg);
  return false;
}

function gitSub(rest) {
  let i = 0, dir = '';
  while (rest[i]?.startsWith('-')) {
    const [, name, value] = /^([^=]*)(?:=(.*))?$/.exec(rest[i]);
    if (/^(?:-C|--git-dir|--work-tree)$/.test(name)) {
      dir = (value ?? rest[i + 1] ?? '').replace(/(.)[\\/]\.git[\\/]?$/, '$1');
      i += value === undefined ? 2 : 1;
    } else i += /^(?:-c|--namespace)$/.test(rest[i]) ? 2 : 1;
  }
  return rest[i] ? { dir, verb: rest[i].toLowerCase(), args: rest.slice(i + 1) } : null;
}

function sessionVerb(rest) {
  let i = 0, proj = '';
  if (rest[i] === '--project') { proj = rest[i + 1] ?? ''; i += 2; }
  if (rest[i] !== 'session') return null;
  const args = rest.slice(i + 1);
  const f = args.indexOf('--finish');
  if (f >= 0) return { kind: 'finish', proj, topic: args[f + 1] ?? '' };
  if (args.includes('--commit-notes')) return { kind: 'dir', proj };
  if (args.includes('--push')) return { kind: 'push', proj };
  return null;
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

function collectTargets(read, cwd, real) {
  if (/\bGIT_(?:DIR|WORK_TREE)\b/.test(read)) return null;
  const to = (at, folder) => { const p = windowsDrive(folder); return /[$`%*]/.test(p) ? '\0' : real(resolve(at, p)); };
  const shell = standing(cwd, to), targets = [];
  let bad = false;
  const inspect = (seg) => {
    if (bad || !seg.trim()) return;
    if (!safeSegment(seg) || shell.at === '\0') { bad = true; return; }
    const words = shellTokens(seg).flatMap(braced);
    if (isGitBin(words[0] ?? '')) {
      const sub = gitSub(words.slice(1));
      if (!sub || !COMMIT_GIT.has(sub.verb)) return;
      const dir = sub.dir ? to(shell.at, sub.dir) : shell.at;
      if (dir === '\0') { bad = true; return; }
      targets.push({ kind: 'dir', dir });
      return;
    }
    const sv = isCairvioBin(words[0] ?? '') ? sessionVerb(words.slice(1)) : /\bsession(?:\.mjs)?\b/.test(seg) ? sessionVerb(['session', ...words.slice(words.findIndex((w) => /session(?:\.mjs)?$/i.test(w)) + 1)]) : null;
    if (!sv || sv.kind === 'push') return;
    const dir = sv.proj ? to(shell.at, sv.proj) : shell.at;
    if (dir === '\0' || (sv.kind === 'finish' && !TOPIC_RE.test(sv.topic))) { bad = true; return; }
    targets.push(sv.kind === 'finish' ? { kind: 'finish', dir, topic: sv.topic } : { kind: 'dir', dir });
  };
  for (const raw of shellSegments(read).flatMap((s) => [s, ...blocksOf(s)])) shell.step(raw, inspect);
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
  const targets = collectTargets(asRun(command), cwd, real);
  if (!targets) {
    return 'Stop point: this commit waits for the owner. That Save button only counts for the work as shown, without other file changes in the same command.';
  }
  for (const t of targets) {
    const mark = projectMark(t.dir);
    if (!mark || mark !== scope.project) {
      return 'Stop point: this commit waits for the owner. That Save button was for another project, so it does not count here.';
    }
    const topic = t.kind === 'finish' ? t.topic : branchOfSync(t.dir);
    const entry = scope.work.find((w) => w.topic === topic);
    if (!entry) {
      return `Stop point: this commit waits for the owner. That Save button was for other work, not "${topic}".`;
    }
    const folder = t.kind === 'finish' ? worktreeForTopic(t.dir, t.topic) : t.dir;
    const tree = folder ? treeOfSync(folder) : null;
    if (!tree || tree !== entry.tree) {
      return 'Stop point: this commit waits for the owner. The work changed after the Save button was shown, so that yes no longer counts. Show the newest work and ask again.';
    }
  }
  return null;
}
