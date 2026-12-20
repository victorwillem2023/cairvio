// Project identity and safe local storage path resolution for Cairvio plan history.
// Linked worktrees share one checkout ID in git-common-dir; subprojects are distinguished by their relative path.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep, dirname } from 'node:path';
import { standalone } from './standalone.mjs';

const CHECKOUT_ID_FILE = 'cairvio-checkout-id';
const CHECKOUT_ID_RE = /^[0-9a-f]{32}$/;

export class HistoryIdentityError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HistoryIdentityError';
  }
}

const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();

const real = (p) => realpathSync.native(p);

function isInside(child, parent) {
  const rel = relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
}

function assertNotSymlink(targetPath, label) {
  let st;
  try { st = lstatSync(targetPath); } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw new HistoryIdentityError(`Cannot inspect ${label}: ${err.message}`);
  }
  if (st.isSymbolicLink()) {
    throw new HistoryIdentityError(`Refused symlink for ${label}: ${targetPath}`);
  }
  return st;
}

function resolveExistingAncestor(targetPath) {
  let cur = targetPath;
  const tail = [];
  while (!existsSync(cur)) {
    const parent = dirname(cur);
    if (parent === cur) return targetPath;
    tail.unshift(relative(parent, cur));
    cur = parent;
  }
  const st = assertNotSymlink(cur, 'CAIRVIO_HOME ancestor');
  const resolvedBase = st ? real(cur) : cur;
  return tail.length ? join(resolvedBase, ...tail) : resolvedBase;
}

function listWorktreeRoots(cwd) {
  const raw = git(cwd, 'worktree', 'list', '--porcelain');
  const roots = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line.startsWith('worktree ')) continue;
    const p = line.slice('worktree '.length).trim();
    if (!p) continue;
    try { roots.push(real(p)); } catch { roots.push(resolve(p)); }
  }
  return roots;
}

function resolveSafeHome(explicitHome, worktreeRoots, commonDir) {
  const raw = explicitHome ?? standalone?.home ?? process.env.CAIRVIO_HOME ?? join(homedir(), '.cairvio');
  if (typeof raw !== 'string' || !raw.trim() || raw.includes('\0')) {
    throw new HistoryIdentityError('Invalid CAIRVIO_HOME path.');
  }
  const home = resolve(raw);
  const st = assertNotSymlink(home, 'CAIRVIO_HOME');
  if (st && !st.isDirectory()) {
    throw new HistoryIdentityError('CAIRVIO_HOME must be a directory.');
  }
  const effectiveHome = resolveExistingAncestor(home);
  for (const wt of [...worktreeRoots, commonDir]) {
    if (wt && isInside(effectiveHome, wt)) {
      throw new HistoryIdentityError('CAIRVIO_HOME cannot point inside a Git worktree or Git metadata directory.');
    }
  }
  return home;
}

function readOrCreateCheckoutId(commonDir, create) {
  const idPath = join(commonDir, CHECKOUT_ID_FILE);
  const st = assertNotSymlink(idPath, CHECKOUT_ID_FILE);
  if (st) {
    if (!st.isFile()) throw new HistoryIdentityError(`${CHECKOUT_ID_FILE} must be a regular file.`);
    const value = readFileSync(idPath, 'utf8').trim();
    if (!CHECKOUT_ID_RE.test(value)) {
      throw new HistoryIdentityError(`Invalid checkout ID in ${CHECKOUT_ID_FILE}. Refusing to overwrite.`);
    }
    return value;
  }
  if (!create) return null;
  const fresh = randomBytes(16).toString('hex');
  try {
    writeFileSync(idPath, fresh + '\n', { flag: 'wx', mode: 0o600 });
    return fresh;
  } catch (err) {
    if (err?.code !== 'EEXIST') throw new HistoryIdentityError(`Failed to create ${CHECKOUT_ID_FILE}: ${err.message}`);
    const existing = readFileSync(idPath, 'utf8').trim();
    if (!CHECKOUT_ID_RE.test(existing)) {
      throw new HistoryIdentityError(`Invalid checkout ID in ${CHECKOUT_ID_FILE}. Refusing to overwrite.`);
    }
    return existing;
  }
}

/**
 * Resolves the deterministic local history database target for `projectRoot`.
 * When `create` is false, never allocates a checkout ID, directory, or database file.
 */
export function resolveHistoryTarget(projectRoot, { home: explicitHome, create = false } = {}) {
  if (typeof projectRoot !== 'string' || !projectRoot.trim() || projectRoot.includes('\0')) {
    throw new HistoryIdentityError('Invalid project root.');
  }
  let realProject;
  try { realProject = real(projectRoot); }
  catch { throw new HistoryIdentityError(`Project directory does not exist: ${projectRoot}`); }

  let worktreeRoot;
  let commonDir;
  try {
    worktreeRoot = real(git(realProject, 'rev-parse', '--show-toplevel'));
    commonDir = real(git(realProject, 'rev-parse', '--path-format=absolute', '--git-common-dir'));
  } catch {
    throw new HistoryIdentityError('Project directory is not inside a Git worktree.');
  }

  if (!isInside(realProject, worktreeRoot)) {
    throw new HistoryIdentityError('Project directory escapes its Git worktree.');
  }

  const worktreeRoots = listWorktreeRoots(realProject);
  const home = resolveSafeHome(explicitHome, worktreeRoots, commonDir);
  const relRaw = relative(worktreeRoot, realProject);
  const relProjectPath = relRaw ? relRaw.split(sep).join('/') : '.';

  const checkoutId = readOrCreateCheckoutId(commonDir, create);
  if (!checkoutId) {
    return { projectId: null, dbPath: null, projectDir: null, home, relProjectPath, commonDir, exists: false };
  }

  const projectId = createHash('sha256')
    .update(`v1\0${checkoutId}\0${relProjectPath}`)
    .digest('hex')
    .slice(0, 32);

  const projectsRoot = join(home, 'projects');
  const projectDir = join(projectsRoot, projectId);
  const dbPath = join(projectDir, 'history.sqlite');

  assertNotSymlink(projectsRoot, 'projects directory');
  assertNotSymlink(projectDir, 'project history directory');
  const dbStat = assertNotSymlink(dbPath, 'history database');
  if (dbStat && !dbStat.isFile()) {
    throw new HistoryIdentityError('history.sqlite must be a regular file.');
  }
  if (!isInside(dbPath, projectsRoot)) {
    throw new HistoryIdentityError('Resolved history database path escapes CAIRVIO_HOME/projects.');
  }
  const effectiveDbPath = resolveExistingAncestor(dbPath);
  for (const wt of [...worktreeRoots, commonDir]) {
    if (wt && isInside(effectiveDbPath, wt)) {
      throw new HistoryIdentityError('Resolved history database path cannot lie inside a Git worktree or Git metadata directory.');
    }
  }

  return {
    projectId,
    dbPath,
    projectDir,
    home,
    relProjectPath,
    commonDir,
    exists: Boolean(dbStat) && existsSync(dbPath),
  };
}
