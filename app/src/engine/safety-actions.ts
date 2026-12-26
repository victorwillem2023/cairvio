import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { kitSaid } from '../shared/plain';
import { isSafetyAction, type SafetyAction, type SafetyResult, type SafetyStatus } from '../shared/safety';
import { runNode } from './computer';

const ACCESS_REL = join('docs', 'company', 'ACCESS.md');
const SIGNERS_REL = join('docs', 'company', 'SIGNERS.md');
const REVIEW_DAYS = 90;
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

/** Rejects empty paths, null bytes, path traversal segments, or folders that do not exist. */
export function assertProjectDir(project: unknown): string {
  if (typeof project !== 'string' || !project.trim() || project.includes('\0')) throw Error('Pick a valid project folder first.');
  if (project.split(/[\\/]/).includes('..')) throw Error('This project path is not allowed.');
  const full = resolve(project);
  if (!isAbsolute(full) || !existsSync(full) || !statSync(full).isDirectory()) throw Error('This project folder could not be found.');
  return full;
}

/** Default path of the owner's encrypted signing key on this computer. */
function defaultKeyFile(env = process.env): string {
  if (env.WORKFLOW_SIGNOFF_KEY) return env.WORKFLOW_SIGNOFF_KEY;
  const dir = join(homedir(), '.config');
  const current = join(dir, 'cairvio', 'signoff-key.pem');
  const legacy = join(dir, ['ai', 'workflow', 'kit'].join('-'), 'signoff-key.pem');
  return existsSync(current) || !existsSync(legacy) ? current : legacy;
}

/** True when docs/company/SIGNERS.md lists at least one signer key row. */
function hasSignerRow(project: string): boolean {
  const file = join(project, SIGNERS_REL);
  if (!existsSync(file)) return false;
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  return lines.some((l) => {
    const cells = l.split('|').map((c) => c.trim());
    const key = (cells[2] ?? '').replace(/`/g, '');
    return cells.length >= 4 && /^[A-Za-z0-9+/]{40,}={0,2}$/.test(key);
  });
}

/** Reads whether signing is initialized and whether the access list exists and is due for review. */
export function safetyStatus(project: string, keyFile = defaultKeyFile()): SafetyStatus {
  const root = assertProjectDir(project);
  const accessFile = join(root, ACCESS_REL);
  const accessExists = existsSync(accessFile);
  let accessLastReview: string | undefined;
  let accessReviewDue: boolean | undefined;
  if (accessExists) {
    const text = readFileSync(accessFile, 'utf8');
    const m = /Last review:\s*(\d{4}-\d{2}-\d{2})/.exec(text);
    accessLastReview = m?.[1];
    const reviewedAt = accessLastReview ? Date.parse(`${accessLastReview}T00:00:00Z`) : Number.NaN;
    accessReviewDue = !Number.isFinite(reviewedAt) || (Date.now() - reviewedAt) / 86_400_000 > REVIEW_DAYS;
  }
  const signersReady = existsSync(keyFile) && existsSync(`${keyFile}.pub`) && hasSignerRow(root);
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
    const found = (cfg.board?.owner || fromGithub || '').trim();
    return found || 'owner';
  } catch { return 'owner'; }
}

/** Writes a starter docs/company/ACCESS.md from Cairvio's built-in template, never overwriting an existing file. */
export function createAccessList(project: string, templatePath: string): SafetyResult {
  const root = assertProjectDir(project);
  const target = join(root, ACCESS_REL);
  if (existsSync(target)) {
    return { ok: false, message: 'An access list already exists in this project, so nothing was overwritten.' };
  }
  if (!existsSync(templatePath)) {
    return { ok: false, message: 'Cairvio could not find its starter access list template.' };
  }
  const body = readFileSync(templatePath, 'utf8')
    .replaceAll('{{PROJECT}}', basename(root))
    .replaceAll('{{OWNER}}', ownerOf(root));
  mkdirSync(dirname(target), { recursive: true });
  try {
    writeFileSync(target, body, { encoding: 'utf8', flag: 'wx' });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') {
      return { ok: false, message: 'An access list already exists in this project, so nothing was overwritten.' };
    }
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
  const fallback = ok ? 'Done.' : 'Cairvio could not finish this step.';
  return { ok, message: cleanMessage(out, fallback) };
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
      if (action === 'protect') {
        raw.main = 'this computer: the guard is in place\nGitHub: main is protected already';
        return { ok: true, message: 'Main branch protection is now on for the practice project.' };
      }
      if (action === 'signoff-init') {
        state.signersReady = true;
        return { ok: true, message: 'Signing is now set up in the practice project.' };
      }
      if (action === 'signoff') {
        raw.signoff = 'sensitive.paths (1): src/routes/ (2 files)\nThis change touches 1: src/routes/options.ts\nThis version is signed (practice12345678).';
        return { ok: true, message: 'This sensitive change is signed in the practice project.' };
      }
      if (action === 'access-create') {
        if (state.accessExists) return { ok: false, message: 'An access list already exists in the practice project, so nothing was overwritten.' };
        state.accessExists = true;
        state.accessReviewDue = true;
        raw.access = `# Access review, ${today}\n\n## On GitHub but not in docs/company/ACCESS.md\nNone.\n\n## Check by hand (no script sees these)\n- [ ] @practice: Cloud host, admin. Still needed? Two-step sign-in on?`;
        return { ok: true, message: 'Created the starter access list in the practice project.' };
      }
      if (action === 'access-done') {
        state.accessExists = true;
        state.accessLastReview = today;
        state.accessReviewDue = false;
        return { ok: true, message: `Marked the access review done for ${today} in the practice project.` };
      }
      raw.doctor = 'Cairvio doctor (practice)\nDoctor checks passed.';
      return { ok: true, message: 'Cairvio files are refreshed in the practice project.' };
    },
  };
}
