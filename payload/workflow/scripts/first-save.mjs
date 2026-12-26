// Guards cross-project saves and unborn main branches so a new project never gets stuck at its first commit
// and a yes given in one folder or project never counts for another project.
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { bareWords, blocksOf, braced, givenText, insides, shellSegments, shellTokens, standing, windowsDrive } from './shell-words.mjs';
import { asRun, needsWords } from './stop-shell.mjs';

const realOf = (p) => { try { return (realpathSync.native ?? realpathSync)(p); } catch { return resolve(p); } };
const norm = (p) => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
const sameOrInside = (dir, root) => { const d = norm(dir), r = norm(root); return d === r || d.startsWith(`${r}/`); };
const isGit = (t) => /^(?:.*[\\/])?git(?:\.exe)?$/i.test(t);
const isCairvio = (t) => /(?:^|[\\/])cairvio(?:\.cmd|\.exe|\.ps1|\.mjs|@[\w.^~-]+)?$/i.test(t);

/** Whether a Git repository already has a first commit on HEAD (or on `branch` when named). */
export function hasFirstCommit(dir, branch = '') {
  if (!dir || !existsSync(dir)) return false;
  const ref = branch ? `refs/heads/${branch}` : 'HEAD';
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', ref], { cwd: dir, windowsHide: true, stdio: 'ignore' });
    return true;
  } catch { return false; }
}

/** Plain-English next steps when `cairvio session` or `cairvio work` runs before the first commit exists on main. */
export function unbornMainMessage(mainDir, branch = 'main') {
  return [
    `This project has no first commit on ${branch} yet, so Cairvio cannot start a session from ${branch}.`,
    'Next step (pick one):',
    `1. If this chat is already open in "${mainDir}", ask the person to say "save it", then run: git add -A && git commit -m "First commit"`,
    `2. If this chat was opened in another folder, open a new chat in "${mainDir}" and ask the person to say "save it" there, or let the person run in their own terminal:`,
    `   cd "${mainDir}" && git add -A && git commit -m "First commit"`,
    `Once that first commit is on ${branch}, run this command again.`,
  ].join('\n');
}

/** Plain-English stop-point refusal when a commit or push targets a different folder or project than this chat. */
export function crossProjectMessage(targetDir, chatDir, { unborn = false } = {}) {
  const head = `Stop point: a commit or push in ${targetDir} must be approved from a session in that folder, where the person's own words for this project are heard. This chat stands in ${chatDir}, and a yes given in one folder or project never counts for another project.`;
  if (unborn) {
    return [
      head,
      'This new project has no first commit yet. Next step (pick one):',
      `1. Open a new chat in "${targetDir}" and ask the person to say "save it" there.`,
      '2. Or ask the person to make the first save in their own terminal:',
      `   cd "${targetDir}" && git add -A && git commit -m "First commit"`,
    ].join('\n');
  }
  return `${head}\nNext step: open a chat in "${targetDir}" and ask the person to say "save it" (or "push") there, or let the person run it in their own terminal in "${targetDir}".`;
}

const stripEnv = (w) => { let i = 0; while (i < w.length && /^[A-Za-z_]\w*=/.test(w[i])) i++; return w.slice(i); };

/** Returns the folder created by `cairvio new <dir>` in a shell command, or null when the command does not run it. */
export function createdProjectIn(command, cwd, depth = 0) {
  for (const raw of shellSegments(asRun(command)).flatMap((s) => [s, ...blocksOf(s)])) {
    const rawToks = shellTokens(raw);
    if (depth < 4) {
      const inner = givenText(rawToks);
      if (inner) { const found = createdProjectIn(inner, cwd, depth + 1); if (found) return found; }
      for (const sub of insides(raw)) { const found = createdProjectIn(sub, cwd, depth + 1); if (found) return found; }
    }
    const words = stripEnv(bareWords(rawToks));
    const idx = words.findIndex(isCairvio);
    if (idx < 0) continue;
    let i = idx + 1;
    if (words[i] === '--project') i += 2;
    if (words[i] === 'new' && words[i + 1] && !words[i + 1].startsWith('-')) {
      return resolve(cwd, windowsDrive(words[i + 1]));
    }
  }
  return null;
}

function gitCommonDir(dir) {
  try {
    const out = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return out ? realOf(resolve(dir, out)) : null;
  } catch { return null; }
}

function nearestRepo(dir) {
  let at = resolve(dir);
  while (!existsSync(at) && dirname(at) !== at) at = dirname(at);
  at = realOf(at);
  while (!existsSync(join(at, '.git'))) {
    if (dirname(at) === at) return null;
    at = dirname(at);
  }
  return at;
}

function expandPath(raw, at, vars) {
  let s = String(raw ?? '').replace(/^["']|["']$/g, '');
  s = s.replace(/\$(?:env:|\{)?([A-Za-z_]\w*)\}?/gi, (m, k) => (/^(?:HOME|USERPROFILE)$/i.test(k) ? homedir() : vars.get(k) ?? vars.get(k.toLowerCase()) ?? m));
  s = s.replace(/^~(?=[\\/]|$)/, () => homedir());
  s = windowsDrive(s);
  return resolve(at, s);
}

function gitFlagDirs(args, at, vars) {
  const dirs = [];
  for (let i = 0; i < args.length && args[i].startsWith('-'); i++) {
    const [, flag, val] = /^([^=]*)(?:=(.*))?$/.exec(args[i]);
    if (/^(?:-C|--git-dir|--work-tree)$/.test(flag)) {
      const arg = val ?? args[++i];
      if (arg) dirs.push(expandPath(arg, at, vars));
    } else if (/^(?:-c|--namespace)$/.test(flag) && val === undefined) i++;
  }
  return dirs;
}

function gitInitDir(words, at, vars) {
  if (!isGit(words[0] ?? '')) return null;
  let i = 1, base = at;
  while (i < words.length && words[i].startsWith('-')) {
    const [, flag, val] = /^([^=]*)(?:=(.*))?$/.exec(words[i]);
    if (flag === '-C') { const arg = val ?? words[++i]; if (arg) base = expandPath(arg, at, vars); }
    else if (/^(?:-c|--git-dir|--work-tree|--namespace)$/.test(flag) && val === undefined) i++;
    i++;
  }
  if (words[i]?.toLowerCase() !== 'init') return null;
  for (let j = i + 1; j < words.length; j++) {
    if (words[j].startsWith('-')) { if (/^(?:-b|--initial-branch|--template|--separate-git-dir|--object-format|--ref-format|--shared)$/.test(words[j])) j++; continue; }
    return expandPath(words[j], base, vars);
  }
  return base;
}

function explicitTargets(seg, at, vars) {
  const dirs = [];
  const rawTokens = shellTokens(seg);
  for (const tok of rawTokens) {
    const m = /^GIT_(?:DIR|WORK_TREE)=(.+)$/.exec(tok);
    if (m) dirs.push(expandPath(m[1], at, vars));
  }
  const words = stripEnv(bareWords(rawTokens).flatMap(braced));
  const first = words[0] ?? '';
  if (isGit(first)) dirs.push(...gitFlagDirs(words.slice(1), at, vars));
  const cIdx = words.findIndex(isCairvio);
  if (cIdx >= 0) {
    const flag = words[cIdx + 1] ?? '';
    if (flag === '--project' && words[cIdx + 2]) dirs.push(expandPath(words[cIdx + 2], at, vars));
    else if (flag.startsWith('--project=')) dirs.push(expandPath(flag.slice('--project='.length), at, vars));
  }
  for (const tok of words) {
    if (/(?:^|[\\/])workflow[\\/]scripts[\\/]session\.mjs$/i.test(tok)) dirs.push(resolve(expandPath(tok, at, vars), '../../..'));
  }
  const head = (stripEnv(rawTokens)[0] ?? '').replace(/\\/g, '/').split('/').at(-1).replace(/\.exe$/i, '');
  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (/^(?:-C|--chdir)$/i.test(tok) && rawTokens[i + 1] && /^(?:env|start-process|saps|start)$/i.test(head)) dirs.push(expandPath(rawTokens[++i], at, vars));
    if (/^--chdir=(.+)$/i.test(tok)) dirs.push(expandPath(tok.slice(8), at, vars));
    const wd = /^-WorkingDirectory(?:[:=](.+))?$/i.exec(tok);
    if (wd) { const arg = wd[1] ?? rawTokens[++i]; if (arg) dirs.push(expandPath(arg, at, vars)); }
  }
  if (/^(?:start-process|saps|start)$/i.test(first) && words.some(isGit)) {
    const al = seg.match(/-ArgumentList(?:\s+|:)([\s\S]+)$/i)?.[1];
    if (al) {
      const toks = shellTokens(al.replace(/[@(),]+/g, ' '));
      dirs.push(...gitFlagDirs(toks.length === 1 && /\s/.test(toks[0]) ? shellTokens(toks[0]) : toks, at, vars));
    }
  }
  return dirs;
}

function recordAssigns(raw, at, vars, exported) {
  const trimmed = raw.trim();
  const setItem = /^(?:set-item|si)\s+(?:-Path\s+)?env:\\?([A-Za-z_]\w*)\s+(?:-Value\s+)?(.+)$/i.exec(trimmed);
  if (setItem) {
    const val = setItem[2].trim().replace(/^["']|["']$/g, '');
    vars.set(setItem[1], val); vars.set(setItem[1].toLowerCase(), val);
    if (/^GIT_(?:DIR|WORK_TREE)$/i.test(setItem[1])) exported.push(expandPath(val, at, vars));
    return true;
  }
  const kw = '(?:export|declare(?:\\s+-[a-zA-Z]+)*|typeset(?:\\s+-[a-zA-Z]+)*|local)';
  if (!new RegExp(`^(?:${kw}\\s+)?(?:\\$env:|\\$)?[A-Za-z_]\\w*\\s*=`).test(trimmed) || needsWords(raw).length) return false;
  for (const m of trimmed.matchAll(new RegExp(`(?:^|\\s)(?:${kw}\\s+)?(?:\\$env:|\\$)?([A-Za-z_]\\w*)\\s*=\\s*("[^"]*"|'[^']*'|[^\\s;&|]+)`, 'g'))) {
    const val = m[2].replace(/^["']|["']$/g, '');
    vars.set(m[1], val); vars.set(m[1].toLowerCase(), val);
    if (/^GIT_(?:DIR|WORK_TREE)$/i.test(m[1])) exported.push(expandPath(val, at, vars));
  }
  return true;
}

/**
 * Checks whether a commit, push, or merge command targets another Git project (or a new project created in the same command).
 * Returns a plain-English refusal string when it crosses project boundaries, or null when it stays in the current project.
 */
export function otherProjectCommit(command, ctx, depth = 0, inherited = null) {
  if (!ctx?.cwd || !ctx?.main) return null;
  const real = ctx.real ?? realOf;
  const known = new Set([ctx.main, ...(ctx.worktrees ?? [])].filter(Boolean).map((w) => norm(real(w))));
  let cachedMainCommon;
  const mainCommon = () => (cachedMainCommon === undefined ? (cachedMainCommon = gitCommonDir(ctx.main)) : cachedMainCommon);
  const checkDir = (dir) => {
    const clean = dir.replace(/[\\/]\.git[\\/]?$/, '');
    const repo = nearestRepo(clean);
    if (!repo || known.has(norm(repo))) return null;
    const common = gitCommonDir(repo), mine = mainCommon();
    if (common && mine && norm(common) === norm(mine)) return null;
    return crossProjectMessage(repo, ctx.cwd, { unborn: !hasFirstCommit(repo) });
  };
  const vars = new Map(inherited?.vars ?? []), exported = [...(inherited?.exported ?? [])], created = [...(inherited?.created ?? [])];
  let refused = null;
  const shell = standing(ctx.cwd, (at, folder) => expandPath(folder, at, vars));
  const inspect = (seg, raw) => {
    if (refused || !seg.trim() || recordAssigns(raw, shell.at, vars, exported)) return;
    if (depth < 4) {
      const inner = givenText(shellTokens(seg)), pass = { vars, exported, created };
      if (inner) { refused = otherProjectCommit(inner, { ...ctx, cwd: shell.at }, depth + 1, pass); if (refused) return; }
      for (const sub of insides(raw)) {
        if (needsWords(sub).length) { refused = otherProjectCommit(sub, { ...ctx, cwd: shell.at }, depth + 1, pass); if (refused) return; }
      }
    }
    const made = createdProjectIn(seg, shell.at) ?? gitInitDir(stripEnv(bareWords(shellTokens(raw)).flatMap(braced)), shell.at, vars);
    if (made && !known.has(norm(real(made)))) created.push(made);
    if (!needsWords(raw).length) return;
    const explicit = explicitTargets(raw, shell.at, vars);
    const dirs = explicit.length || exported.length ? [...explicit, ...exported] : [shell.at];
    for (const d of dirs) {
      const madeHit = created.find((c) => sameOrInside(d, c));
      if (madeHit) { refused = crossProjectMessage(madeHit, ctx.cwd, { unborn: true }); return; }
      refused = checkDir(d);
      if (refused) return;
    }
  };
  for (const raw of shellSegments(asRun(command)).flatMap((s) => [s, ...blocksOf(s)])) shell.step(raw, (seg) => inspect(seg, raw));
  return refused;
}
