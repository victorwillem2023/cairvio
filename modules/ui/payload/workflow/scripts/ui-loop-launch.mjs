// Startup helpers for the live UI loop CLI (ui module):
// - reads PORT from .env when --target is not explicitly passed,
// - auto-creates or reuses a UI session worktree when launched on main,
// - auto-starts the project's dev server if the target port is not yet answering.
import '../tools/lib/nowindow.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { standalone } from '../tools/lib/standalone.mjs';
import { currentBranch, readUiLoopConfig } from './ui-loop-queue.mjs';

const WIN = process.platform === 'win32';
const DEFAULT_PORT = 8788;

/** Reads PORT=<n> from `<cwd>/.env` (quoted or unquoted, with optional inline comment), or undefined when absent/invalid. */
export function readEnvPort(cwd = process.cwd()) {
  const file = join(cwd, '.env');
  if (!existsSync(file)) return undefined;
  const m = /^\s*PORT\s*=\s*["']?(\d+)["']?(?:\s+#.*)?\s*$/m.exec(readFileSync(file, 'utf8'));
  if (!m) return undefined;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : undefined;
}

/** Resolves the upstream target URL: explicit --target wins, else .env PORT, else 8788. */
export function resolveTargetUrl(cwd, opts = {}) {
  if (opts.targetExplicit && opts.target) return opts.target;
  const port = readEnvPort(cwd) ?? DEFAULT_PORT;
  return `http://127.0.0.1:${port}`;
}

/** Reads key=value pairs from `<cwd>/.env` (handling quotes and inline comments) and overlays them onto process.env. */
function envWithDotEnv(cwd, extra = {}) {
  const env = { ...process.env };
  const file = join(cwd, '.env');
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m) continue;
      const raw = m[2];
      const quoted = /^(['"])(.*?)\1(?:\s+#.*)?$/.exec(raw);
      env[m[1]] = quoted ? quoted[2] : raw.replace(/\s+#.*$/, '').trim();
    }
  }
  return { ...env, ...extra };
}

function isMarkedUiLoopBranch(cwd, branch) {
  try {
    const val = execFileSync('git', ['config', '--get', `branch.${branch}.kitUiLoop`], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    }).trim();
    return val === '1';
  } catch {
    return false;
  }
}

/** Finds an existing non-main worktree previously created by ui-loop (marked via branch.<name>.kitUiLoop=1). */
export function findExistingUiWorktree(cwd) {
  try {
    const out = execFileSync('git', ['worktree', 'list', '--porcelain'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const self = resolve(cwd).toLowerCase();
    let dir = null;
    for (const raw of out.split(/\r?\n/)) {
      const line = raw.trim();
      if (line.startsWith('worktree ')) { dir = resolve(line.slice(9).trim()); continue; }
      if (line.startsWith('branch refs/heads/') && dir) {
        const branch = line.slice('branch refs/heads/'.length).trim();
        if (dir.toLowerCase() !== self && /^ui-loop(?:-\d+)?$/.test(branch) && existsSync(dir) && isMarkedUiLoopBranch(cwd, branch)) {
          return { dir, branch };
        }
      }
      if (!line) dir = null;
    }
  } catch { /* not a git repo */ }
  return null;
}

function branchExists(cwd, name) {
  try {
    execFileSync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${name}`], {
      cwd,
      stdio: 'ignore',
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** Resolves how to invoke the session worktree creator (legacy session.mjs, runtime bin/cairvio.mjs, or cairvio on PATH). */
export function sessionCommand(cwd, {
  cliBin = standalone?.cliBin,
  runtimeRoot = process.env.CAIRVIO_RUNTIME_ROOT,
  fallbackBin = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../bin/cairvio.mjs'),
  win = WIN,
} = {}) {
  const sessionScript = join(cwd, 'workflow/scripts/session.mjs');
  if (existsSync(sessionScript)) return { bin: process.execPath, args: [sessionScript] };
  if (!existsSync(join(cwd, 'cairvio.json'))) return null;
  const rtBin = [cliBin, runtimeRoot ? join(runtimeRoot, 'bin/cairvio.mjs') : null, fallbackBin]
    .find((p) => p && existsSync(p));
  if (rtBin) return { bin: process.execPath, args: [rtBin, 'session'] };
  return win
    ? { bin: 'cmd.exe', args: ['/d', '/s', '/c', 'cairvio', 'session'] }
    : { bin: 'cairvio', args: ['session'] };
}

/**
 * When launched on `main` (and worker is enabled without `--allow-main` / `--no-worktree`),
 * reuses an existing `ui-loop*` session worktree or creates one via `workflow/scripts/session.mjs` or standalone `cairvio session`.
 */
export function ensureUiWorktree(cwd = process.cwd(), opts = {}) {
  const branch = currentBranch(cwd);
  if (opts.allowMain || opts.worker === false || opts.noWorktree) {
    return { cwd, branch, created: false, reused: false };
  }
  const cfg = readUiLoopConfig(cwd);
  if (branch !== cfg.mainBranch && branch !== 'master') {
    return { cwd, branch, created: false, reused: false };
  }
  const sessionCmd = sessionCommand(cwd);
  if (!sessionCmd) {
    return { cwd, branch, created: false, reused: false };
  }
  const existing = findExistingUiWorktree(cwd);
  if (existing) {
    return { cwd: existing.dir, branch: existing.branch, created: false, reused: true };
  }
  let topic = 'ui-loop';
  for (let i = 2; branchExists(cwd, topic) && i < 100; i++) topic = `ui-loop-${i}`;
  if (branchExists(cwd, topic)) topic = `ui-loop-${Date.now()}`;
  try {
    const out = execFileSync(sessionCmd.bin, [...sessionCmd.args, topic], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const m = /^\s*folder:\s*(.+?)\s*$/m.exec(out);
    const createdDir = m ? resolve(m[1].trim()) : null;
    if (createdDir && existsSync(createdDir)) {
      try { execFileSync('git', ['config', `branch.${topic}.kitUiLoop`, '1'], { cwd, stdio: 'ignore', windowsHide: true }); } catch { /* ignore */ }
      return { cwd: createdDir, branch: topic, created: true, reused: false };
    }
    return { cwd, branch, created: false, reused: false, error: 'session.mjs did not report a worktree folder' };
  } catch (e) {
    const msg = (e.stderr?.toString() || e.stdout?.toString() || e.message || '').trim().split(/\r?\n/)[0];
    return { cwd, branch, created: false, reused: false, error: msg || 'could not create session worktree' };
  }
}

async function probeUrl(url) {
  try {
    await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1500) });
    return true;
  } catch {
    return false;
  }
}

function killChildTree(child) {
  if (!child || child.exitCode !== null || child.killed) return;
  if (WIN && child.pid) {
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
      return;
    } catch { /* fall through */ }
  }
  if (!WIN && child.pid) {
    try { process.kill(-child.pid, 'SIGTERM'); return; } catch { /* fall through */ }
  }
  try { child.kill('SIGTERM'); } catch { /* already gone */ }
}

const isLoopbackHost = (host) => /^(?:127\.0\.0\.1|localhost|::1|\[::1\])$/i.test(String(host ?? ''));

/**
 * Ensures the target dev server is answering. If not, starts `npm run dev` in `cwd`
 * (only for loopback targets when package.json defines a `dev` script) and waits until `targetUrl` responds.
 */
export async function ensureDevServer(cwd, targetUrl, opts = {}) {
  const noop = async () => {};
  if (opts.noDev) return { started: false, alreadyRunning: false, stop: noop };
  const parsed = new URL(targetUrl);
  if (!isLoopbackHost(parsed.hostname)) return { started: false, alreadyRunning: false, stop: noop };
  if (await probeUrl(targetUrl)) return { started: false, alreadyRunning: true, stop: noop };
  const pkgFile = join(cwd, 'package.json');
  if (!existsSync(pkgFile)) return { started: false, alreadyRunning: false, stop: noop };
  let scripts = {};
  try { scripts = JSON.parse(readFileSync(pkgFile, 'utf8')).scripts ?? {}; } catch { scripts = {}; }
  if (!scripts.dev) return { started: false, alreadyRunning: false, noDevScript: true, stop: noop };

  const targetPort = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
  const env = envWithDotEnv(cwd, { PORT: targetPort });
  const child = WIN
    ? spawn('cmd.exe', ['/d', '/s', '/c', 'npm run dev'], {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    : spawn('npm', ['run', 'dev'], {
      cwd,
      env,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

  let exited = false;
  let tail = '';
  const collect = (chunk) => { tail = (tail + chunk.toString('utf8')).slice(-600); };
  child.stdout?.on('data', collect);
  child.stderr?.on('data', collect);
  child.on('exit', () => { exited = true; });
  child.on('error', () => { exited = true; });

  const stop = async () => { killChildTree(child); };
  opts.onStop?.(stop);
  const deadline = Date.now() + (opts.timeoutMs ?? 30000);
  while (Date.now() < deadline) {
    if (await probeUrl(targetUrl)) return { started: true, alreadyRunning: false, stop };
    if (exited) {
      const reason = tail.trim().split(/\r?\n/).filter(Boolean).pop() || 'dev server exited early';
      return { started: false, alreadyRunning: false, error: reason, stop };
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  await stop();
  return { started: false, alreadyRunning: false, error: `dev server did not answer at ${targetUrl}`, stop: noop };
}
