import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { git } from './changes';

const END = 'It stopped before it was done.', LONGEST = 20 * 60_000;
/** Runs one command to its end. Null when it worked, or else the last lines it said. */
export const runOnce = (folder: string, command: string, env: NodeJS.ProcessEnv) => new Promise<string | null>((done) => {
  let said = '';
  const child = spawn(command, { cwd: folder, shell: true, windowsHide: true, env, timeout: LONGEST, stdio: ['ignore', 'pipe', 'pipe'] });
  const hear = (d: Buffer) => { said = (said + d.toString('utf8')).slice(-8000); };
  child.stdout.on('data', hear); child.stderr.on('data', hear);
  child.on('error', (e) => done(e.message));
  child.on('close', (code) => done(code === 0 ? null : said.trim().split('\n').slice(-12).join('\n') || END));
});

/** The packages of a project that was just brought here, wherever in it there is a list of them. What stands there already stays. */
export async function freshPackages(folder: string, env: NodeJS.ProcessEnv, install = 'npm ci --no-audit --no-fund'): Promise<string | null> {
  for (const lock of (await git(folder, ['ls-files', '-z', '--', 'package-lock.json', '**/package-lock.json'])).split('\0').filter(Boolean)) {
    const at = join(folder, dirname(lock));
    if (existsSync(join(at, 'node_modules'))) continue;
    const why = await runOnce(at, install, env);
    if (why !== null) return why;
  }
  return null;
}
