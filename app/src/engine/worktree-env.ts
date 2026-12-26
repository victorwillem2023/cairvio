import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

interface SessionConfig {
  prefix?: string;
  worktreesDir?: string;
  env?: Record<string, string>;
  serve?: { data?: { env?: string; from?: string } };
}

/** Reads the `session` block from a project's config files (`workflow/config.json`, `workflow/config/sessions.json`, `cairvio.json`). */
export function readSessionConfig(project: string): SessionConfig {
  const merged: SessionConfig = {};
  for (const rel of ['workflow/config.json', 'workflow/config/sessions.json', 'cairvio.json']) {
    const file = join(project, rel);
    if (!existsSync(file)) continue;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as { session?: SessionConfig };
      if (parsed?.session && typeof parsed.session === 'object') Object.assign(merged, parsed.session);
    } catch { /* ignore unreadable config */ }
  }
  return merged;
}

/** Reads one key from a folder's `.env` file, or undefined when absent. */
function envValue(dir: string, name: string): string | undefined {
  const file = join(dir, '.env');
  if (!existsSync(file)) return undefined;
  const m = new RegExp(`^\\s*${name}\\s*=\\s*(.*?)\\s*$`, 'm').exec(readFileSync(file, 'utf8'));
  return m ? m[1]!.replace(/^(["'])(.*)\1$/, '$2') || undefined : undefined;
}

/** Resolves where new session worktrees for `project` are created (`session.worktreesDir`, or the project's parent folder by default). */
export function worktreeBase(project: string): string {
  const cfg = readSessionConfig(project);
  const raw = String(cfg.worktreesDir ?? '').trim();
  if (!raw) return dirname(project);
  const prefix = String(cfg.prefix ?? basename(project));
  if (raw.toLowerCase() === 'managed') {
    const home = process.env.CAIRVIO_HOME || join(homedir(), '.cairvio');
    const slug = `${basename(project)}-${createHash('sha1').update(resolve(project).toLowerCase()).digest('hex').slice(0, 8)}`;
    return join(home, 'worktrees', slug);
  }
  const expanded = raw
    .replace(/^~(?=$|[\\/])/, homedir())
    .split('{project}').join(basename(project))
    .split('{prefix}').join(prefix);
  return resolve(project, expanded);
}

/** Resolves the data env name and main project's data folder path for a project. */
export function dataConfigOf(project: string): { envName: string; from: string } {
  const cfg = readSessionConfig(project);
  const envName = cfg.serve?.data?.env ?? 'DATA_DIR';
  const rawFrom = envValue(project, envName) ?? String(cfg.serve?.data?.from ?? 'data').split('{main}').join(project);
  const from = isAbsolute(rawFrom) ? rawFrom : resolve(project, rawFrom);
  return { envName, from };
}

/** True when a session preview should isolate data via a temp copy: main has a data folder and DATA_DIR is not explicitly set. */
export function shouldIsolateData(project: string, folder?: string): boolean {
  const cfg = readSessionConfig(project);
  const { envName, from } = dataConfigOf(project);
  if (cfg.env && envName in cfg.env) return false;
  if (folder && envValue(folder, envName)) return false;
  try { return existsSync(from) && statSync(from).isDirectory(); } catch { return false; }
}

/** True when two filesystem paths refer to the same folder (normalized slashes, case-insensitive on Windows). */
export function samePath(a: string, b: string): boolean {
  const norm = (p: string) => { const r = resolve(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
  return norm(a) === norm(b);
}

/** Finds the main repository folder when `folder` is a git worktree (`.git` is a file under `.git/worktrees/`), or null for a main repo, submodule, or non-git folder. */
export function mainRepoOfWorktree(folder: string): string | null {
  try {
    const dotGit = join(folder, '.git');
    if (!lstatSync(dotGit).isFile()) return null;
    const match = /^gitdir:\s*(.+)$/m.exec(readFileSync(dotGit, 'utf8'));
    if (!match) return null;
    const gitDir = resolve(folder, match[1]!.trim());
    // A real git worktree always points inside `<commonGitDir>/worktrees/<name>` (never `<commonGitDir>/modules/<name>` for a submodule).
    if (basename(dirname(gitDir)).toLowerCase() !== 'worktrees') return null;
    const commonFile = join(gitDir, 'commondir');
    const commonDir = existsSync(commonFile) ? resolve(gitDir, readFileSync(commonFile, 'utf8').trim()) : dirname(dirname(gitDir));
    const mainDir = dirname(commonDir);
    return samePath(mainDir, folder) ? null : mainDir;
  } catch { return null; }
}

/** Copies main's `data/` into a temp directory for an isolated worktree preview; returns env overrides and a cleanup callback. */
export function preparePreviewData(folder: string): { env: Record<string, string>; cleanup: () => void } {
  const noop = { env: {}, cleanup: () => undefined };
  const mainDir = mainRepoOfWorktree(folder);
  if (!mainDir || !shouldIsolateData(mainDir, folder)) return noop;
  const { envName, from } = dataConfigOf(mainDir);
  try {
    const copyDir = mkdtempSync(join(tmpdir(), 'cairvio-preview-data-'));
    cpSync(from, copyDir, { recursive: true });
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      try { rmSync(copyDir, { recursive: true, force: true }); cleaned = !existsSync(copyDir); } catch { /* retry on exit */ }
    };
    return { env: { [envName]: copyDir }, cleanup };
  } catch { return noop; }
}
