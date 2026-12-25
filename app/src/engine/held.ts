import { spawn } from 'node:child_process';
import { ownNode } from './computer';
import { endTree } from './workshop';

/** Runs a script that starts other programs, and gives what it said. When nobody waits for it anymore it gets the time to end those and clear up. */
export const heldNode = (args: string[], { cwd, env, limit, stop }: { cwd: string; env: NodeJS.ProcessEnv; limit: number; stop: AbortSignal }) => new Promise<string>((done, fail) => {
  if (stop.aborted) { fail(Error('This was stopped.')); return; }
  const node = ownNode(), child = spawn(node ?? process.execPath, args, { cwd, env: { ...env, CAIRVIO_HELD: '1', ...(node ? {} : { ELECTRON_RUN_AS_NODE: '1' }) }, windowsHide: true, detached: process.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '', hangs: NodeJS.Timeout | undefined, late = false;
  child.stdin.on('error', () => undefined);
  // letting go of its line has it end its programs; one that hangs is ended after that
  const halt = () => { child.stdin.end(); hangs ??= setTimeout(() => endTree(child), 5000); };
  const over = setTimeout(() => { late = true; halt(); }, limit);
  stop.addEventListener('abort', halt, { once: true });
  child.stdout.setEncoding('utf8').on('data', (d: string) => { out = (out + d).slice(-8_000_000); });
  child.stderr.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-8000); });
  const end = () => { clearTimeout(over); clearTimeout(hangs); stop.removeEventListener('abort', halt); };
  child.on('error', (e) => { end(); fail(e); });
  child.on('close', (code) => { end(); if (code === 0 && !stop.aborted && !late) done(out); else fail(Error(stop.aborted ? 'This was stopped.' : late ? 'This took too long, so it was stopped.' : err.trim() || 'That didn’t work.')); });
});
