import { execFile, spawn, spawnSync } from 'node:child_process';
import type { Command } from './scripts';

export interface Running { /** How it ended; null when it was stopped or never started. */ done: Promise<{ code: number | null; why?: string }>; /** `now`: without asking it first, for when nothing here can wait. */ stop: (now?: boolean) => void }

const MISSING: Record<string, string> = { bash: 'This script needs bash, and that isn’t on this computer.', python: 'Python isn’t on this computer.', python3: 'Python isn’t on this computer.', ruby: 'Ruby isn’t on this computer.', pwsh: 'PowerShell isn’t on this computer.', node: 'Node isn’t on this computer.', npm: 'npm isn’t on this computer.' };

/** Starts one command and tells what it prints. Stopping it also stops everything it started itself. */
export function launch({ file, args, verbatim }: Command, cwd: string, env: NodeJS.ProcessEnv, said: (text: string) => void): Running {
  const win = process.platform === 'win32';
  // Windows looks in the folder itself first, and a project could bring a program with this name
  const child = spawn(file, args, { cwd, windowsHide: true, detached: !win, stdio: ['ignore', 'pipe', 'pipe'], env: { ...env, NO_COLOR: '1', FORCE_COLOR: '0', ...(win ? { NoDefaultCurrentDirectoryInExePath: '1' } : {}) }, ...(verbatim ? { windowsVerbatimArguments: true } : {}) });
  let over = false;
  for (const out of [child.stdout, child.stderr]) { out.setEncoding('utf8'); out.on('data', (t: string) => { if (!over) said(t.replace(/\u001b\[[\d;?]*[A-Za-z]|\u001b\][^\u0007]*\u0007/g, '')); }); }
  const end = (hard: boolean, wait = false) => {
    if (!child.pid) return;
    // when this program closes nobody is left to hear it, and Windows' own command stops halfway then: so it is waited for
    if (win && wait) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
    else if (win) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => undefined);
    else try { process.kill(-child.pid, hard ? 'SIGKILL' : 'SIGTERM'); } catch { /* it ended by itself */ }
  };
  const done = new Promise<{ code: number | null; why?: string }>((settle) => {
    const finish = (how: { code: number | null; why?: string }) => { if (!over) { over = true; settle(how); } };
    child.on('error', (e) => finish({ code: null, why: (e as NodeJS.ErrnoException).code === 'ENOENT' ? MISSING[file] ?? `${file} isn’t on this computer.` : e.message }));
    child.on('close', (code) => finish({ code }));
    // something it left running can hold the line open: what it said by then is all
    child.on('exit', (code) => { setTimeout(() => finish({ code }), 700); });
  });
  return { done, stop: (now = false) => { end(now, now); // what it started can outlive it, and stays in its group
    setTimeout(() => { if (!over || !win) end(true); }, 3000).unref(); } };
}
