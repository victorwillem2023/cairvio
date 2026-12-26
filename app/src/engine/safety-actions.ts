import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { kitSaid } from '../shared/plain';
import { isSafetyAction, type SafetyAction, type SafetyResult, type SafetyStatus } from '../shared/safety';
import { runNode } from './computer';

const ACCESS_SEGMENTS = ['docs', 'company', 'ACCESS.md'] as const;
const SIGNERS_SEGMENTS = ['docs', 'company', 'SIGNERS.md'] as const;
const REVIEW_DAYS = 90;
/** Any C0 or DEL control character, rejected in project paths to prevent shell/AppleScript injection. */
const CONTROL = /[\u0000-\u001f\u007f]/;
/** Fixed CLI arguments for each allowlisted non-template safety action. */
const COMMAND_ARGS: Record<Exclude<SafetyAction, 'access-create'>, readonly string[]> = {
  protect: ['protect'],
  'signoff-init': ['signoff', '--init'],
  signoff: ['signoff'],
  'access-done': ['access', '--done'],
  sync: ['sync'],
};

/** Dependencies injected so safety actions can be tested without Electron or live git. */
export interface SafetyDeps {
  runCairvio: (project: string, args: string[]) => Promise<{ ok: boolean; out: string }>;
  openTerminal?: (project: string, command: string[]) => void;
  cairvioCommand?: (args: readonly string[]) => string[];
  accessTemplate: string;
}

/** Filesystem hooks used by path-containment checks so symlink escapes can be unit-tested cleanly. */
export interface PathFs {
  lstatSync: Pick<typeof lstatSync, never> & ((p: string) => { isSymbolicLink(): boolean; isDirectory(): boolean; isFile(): boolean });
  realpathSync: (p: string) => string;
}
const NODE_FS: PathFs = { lstatSync: (p) => lstatSync(p), realpathSync: (p) => realpathSync(p) };

/** True only when `candidate` resolves inside (or equal to) `realRoot`. */
export function isInsideRoot(realRoot: string, candidate: string): boolean {
  const rel = relative(realRoot, candidate);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/** Rejects empty paths, C0/DEL control characters, path traversal segments, or folders that do not exist. */
export function assertProjectDir(project: unknown): string {
  if (typeof project !== 'string' || !project.trim() || CONTROL.test(project)) throw Error('Pick a valid project folder first.');
  if (project.split(/[\\/]/).includes('..')) throw Error('This project path is not allowed.');
  const full = resolve(project);
  if (!isAbsolute(full) || !existsSync(full) || !statSync(full).isDirectory()) throw Error('This project folder could not be found.');
  return full;
}

/** Verifies every existing ancestor segment is a real directory (never a symlink) and stays strictly inside `realpathSync(root)`. */
export function assertSafeProjectPath(root: string, segments: readonly string[], fsOps: PathFs = NODE_FS): string {
  const realRoot = fsOps.realpathSync(root);
  let cur = realRoot;
  for (let i = 0; i < segments.length; i++) {
    cur = join(cur, segments[i]!);
    let st: ReturnType<PathFs['lstatSync']> | null = null;
    try { st = fsOps.lstatSync(cur); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    if (!st) break;
    if (st.isSymbolicLink()) throw Error('This path uses a symbolic link, so Cairvio stopped to keep files inside your project.');
    if (i < segments.length - 1) {
      if (!st.isDirectory()) throw Error('A file stands where Cairvio expected a folder inside your project.');
      if (!isInsideRoot(realRoot, fsOps.realpathSync(cur))) throw Error('This path points outside your project folder.');
    }
  }
  const target = join(realRoot, ...segments);
  try {
    if (!isInsideRoot(realRoot, fsOps.realpathSync(dirname(target)))) throw Error('This path points outside your project folder.');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  return target;
}

/** Reads a regular file inside `root` after checking symlink containment; returns null if missing, a directory, or unsafe. */
function readSafeProjectFile(root: string, segments: readonly string[]): string | null {
  try {
    const file = assertSafeProjectPath(root, segments);
    return lstatSync(file).isFile() ? readFileSync(file, 'utf8') : null;
  } catch { return null; }
}

/** True when a path exists and points to a regular file (never a directory). */
const isRegularFile = (file: string) => { try { return statSync(file).isFile(); } catch { return false; } };

/** Default path of the owner's encrypted signing key on this computer. */
function defaultKeyFile(env = process.env): string {
  if (env.WORKFLOW_SIGNOFF_KEY) return env.WORKFLOW_SIGNOFF_KEY;
  const dir = join(homedir(), '.config');
  const current = join(dir, 'cairvio', 'signoff-key.pem');
  const legacy = join(dir, ['ai', 'workflow', 'kit'].join('-'), 'signoff-key.pem');
  return existsSync(current) || !existsSync(legacy) ? current : legacy;
}

/** True when docs/company/SIGNERS.md is a regular file listing at least one signer key row. */
function hasSignerRow(project: string): boolean {
  const text = readSafeProjectFile(project, SIGNERS_SEGMENTS);
  if (text === null) return false;
  return text.split(/\r?\n/).some((l) => {
    const cells = l.split('|').map((c) => c.trim());
    const key = (cells[2] ?? '').replace(/`/g, '');
    return cells.length >= 4 && /^[A-Za-z0-9+/]{40,}={0,2}$/.test(key);
  });
}

/** Reads whether signing is initialized and whether the access list exists and is due for review. */
export function safetyStatus(project: string, keyFile = defaultKeyFile()): SafetyStatus {
  const root = assertProjectDir(project);
  const accessText = readSafeProjectFile(root, ACCESS_SEGMENTS);
  const accessExists = accessText !== null;
  let accessLastReview: string | undefined;
  let accessReviewDue: boolean | undefined;
  if (accessText !== null) {
    const m = /Last review:\s*(\d{4}-\d{2}-\d{2})/.exec(accessText);
    accessLastReview = m?.[1];
    const reviewedAt = accessLastReview ? Date.parse(`${accessLastReview}T00:00:00Z`) : Number.NaN;
    accessReviewDue = !Number.isFinite(reviewedAt) || (Date.now() - reviewedAt) / 86_400_000 > REVIEW_DAYS;
  }
  const signersReady = isRegularFile(keyFile) && isRegularFile(`${keyFile}.pub`) && hasSignerRow(root);
  return {
    signersReady,
    accessExists,
    ...(accessLastReview ? { accessLastReview } : {}),
    ...(accessReviewDue !== undefined ? { accessReviewDue } : {}),
  };
}

/** Strips raw stack traces and CLI command syntax so only plain everyday English reaches the window. */
export function cleanMessage(raw: string, fallback: string): string {
  const lines = kitSaid(String(raw ?? ''))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^at\s+\S+\s*\(/.test(l) && !/^Node\.js v\d/.test(l))
    .map((l) => l.replace(/^Error:\s*/i, ''));
  return lines.slice(0, 3).join(' ') || fallback;
}

/** Reads the owner login from cairvio.json when present, for the starter access list. */
function ownerOf(project: string): string {
  try {
    const cfg = JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')) as { board?: { owner?: string; github?: string } };
    const fromGithub = typeof cfg.board?.github === 'string' ? cfg.board.github.split('/')[0] : '';
    return (cfg.board?.owner || fromGithub || '').trim() || 'owner';
  } catch { return 'owner'; }
}

/** Writes a starter docs/company/ACCESS.md from Cairvio's built-in template, never following symlinks or overwriting an existing file. */
export function createAccessList(project: string, templatePath: string, fsOps: PathFs = NODE_FS): SafetyResult {
  const root = assertProjectDir(project);
  const target = assertSafeProjectPath(root, ACCESS_SEGMENTS, fsOps);
  if (existsSync(target)) return { ok: false, message: 'An access list already exists in this project, so nothing was overwritten.' };
  if (!existsSync(templatePath)) return { ok: false, message: 'Cairvio could not find its starter access list template.' };
  const body = readFileSync(templatePath, 'utf8').replaceAll('{{PROJECT}}', basename(root)).replaceAll('{{OWNER}}', ownerOf(root));
  mkdirSync(dirname(target), { recursive: true });
  // Re-verify containment after directory creation so no symlinked parent can escape the project root.
  const verified = assertSafeProjectPath(root, ACCESS_SEGMENTS, fsOps);
  try {
    writeFileSync(verified, body, { encoding: 'utf8', flag: 'wx' });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') return { ok: false, message: 'An access list already exists in this project, so nothing was overwritten.' };
    throw e;
  }
  return { ok: true, message: 'Created the starter access list in docs/company/ACCESS.md. Fill in everyone who reaches this project.' };
}

/** Runs one strictly allowlisted Cairvio safety action on a validated project folder. */
export async function runSafetyAction(action: unknown, project: unknown, deps: SafetyDeps): Promise<SafetyResult> {
  if (!isSafetyAction(action)) throw Error('Cairvio doesn’t know this safety action.');
  const root = assertProjectDir(project);
  if (action === 'access-create') return createAccessList(root, deps.accessTemplate);
  const args = [...COMMAND_ARGS[action]];
  if ((action === 'signoff-init' || action === 'signoff') && deps.openTerminal) {
    const command = deps.cairvioCommand ? deps.cairvioCommand(args) : ['cairvio', ...args];
    deps.openTerminal(root, command);
    const message = action === 'signoff-init'
      ? 'Opened a terminal so you can set up your signing key with your passphrase. Press Look again when you finish.'
      : 'Opened a terminal so you can check the diff and sign off yourself with your passphrase. Press Look again when you finish.';
    return { ok: true, openedTerminal: true, message };
  }
  const { ok, out } = await deps.runCairvio(root, args);
  return { ok, message: cleanMessage(out, ok ? 'Done.' : 'Cairvio could not finish this step.') };
}

/** Runs Cairvio's CLI in a project folder without a shell. */
export function runCairvioCli(program: string): SafetyDeps['runCairvio'] {
  return (project, args) => new Promise((done) => {
    runNode([program, ...args], { cwd: project, maxBuffer: 16 << 20, timeout: 120_000 }, (e, out, err) => {
      done({ ok: !e, out: `${out ?? ''}${e ? `\n${err ?? ''}` : ''}`.trim() });
    });
  });
}

/** In-memory practice mode handler for Safety actions: never touches real files, git, or terminals. */
export function createPracticeSafety(raw: Record<string, string>) {
  const state: SafetyStatus = { signersReady: false, accessExists: false };
  return {
    status: (): SafetyStatus => ({ ...state }),
    run(action: unknown): SafetyResult {
      if (!isSafetyAction(action)) throw Error('Cairvio doesn’t know this safety action.');
      const today = new Date().toISOString().slice(0, 10);
      if (action === 'protect') { raw.main = 'this computer: the guard is in place\nGitHub: main is protected already'; return { ok: true, message: 'Main branch protection is now on for the practice project.' }; }
      if (action === 'signoff-init') { state.signersReady = true; return { ok: true, message: 'Signing is now set up in the practice project.' }; }
      if (action === 'signoff') { raw.signoff = 'sensitive.paths (1): src/routes/ (2 files)\nThis change touches 1: src/routes/options.ts\nThis version is signed (practice12345678).'; return { ok: true, message: 'This sensitive change is signed in the practice project.' }; }
      if (action === 'access-create') {
        if (state.accessExists) return { ok: false, message: 'An access list already exists in the practice project, so nothing was overwritten.' };
        state.accessExists = true; state.accessReviewDue = true;
        raw.access = `# Access review, ${today}\n\n## On GitHub but not in docs/company/ACCESS.md\nNone.\n\n## Check by hand (no script sees these)\n- [ ] @practice: Cloud host, admin. Still needed? Two-step sign-in on?`;
        return { ok: true, message: 'Created the starter access list in the practice project.' };
      }
      if (action === 'access-done') { state.accessExists = true; state.accessLastReview = today; state.accessReviewDue = false; return { ok: true, message: `Marked the access review done for ${today} in the practice project.` }; }
      raw.doctor = 'Cairvio doctor (practice)\nDoctor checks passed.';
      return { ok: true, message: 'Cairvio files are refreshed in the practice project.' };
    },
  };
}
