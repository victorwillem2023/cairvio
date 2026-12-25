// An agent's time limit ends a film with a signal, and then nothing else runs. What was started or half written goes along here.
import { rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

export const win = process.platform === 'win32';
const programs = new Set(), files = new Set();

/** A program that ends with this one. On a computer without Windows it has to be started with `detached`, so those it starts end too. */
export const endsWithUs = child => { programs.add(child); child.once('close', () => programs.delete(child)); return child; };
/** A file or folder that is only there while we work. Gives what forgets it. */
export const goesWithUs = path => { files.add(path); return () => files.delete(path); };

const end = child => { if (!child.pid) return; if (win) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); else try { process.kill(-child.pid, 'SIGKILL'); } catch { /* it ended by itself */ } };
process.on('exit', () => { programs.forEach(end); for (const f of files) try { rmSync(f, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* still held */ } });
for (const how of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(how, () => process.exit(1));
