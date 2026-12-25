import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';

// What an app on a Mac has to do itself, because there is no installer and an app opened from the Finder knows nothing of the person's terminal.

/** The path as the person's own terminal has it. Null when their shell doesn't say so in time: a setup of a shell can wait for an answer. */
export function terminalPath(env = process.env, shell = env.SHELL || '/bin/zsh'): string | null {
  const folder = mkdtempSync(join(tmpdir(), 'cairvio-path-')), said = join(folder, 'env');
  try {
    // into a file: what a shell greets with stays out of it, and a program it leaves running can't keep us waiting for the end
    spawnSync(shell, ['-ilc', '/usr/bin/env > "$CAIRVIO_SAYS"'], { timeout: 5000, killSignal: 'SIGKILL', stdio: 'ignore', env: { ...env, DISABLE_AUTO_UPDATE: 'true', CAIRVIO_SAYS: said } });
    return /^PATH=(.+)$/m.exec(readFileSync(said, 'utf8'))?.[1] ?? null;
  } catch { return null; } finally { rmSync(folder, { recursive: true, force: true }); }
}

/** The path of the terminal, then what this program had, then where programs for a terminal mostly land. */
export function widerPath(terminal: string | null, own: string, home = homedir()): string {
  const usual = ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.local/bin')];
  return [...new Set([...(terminal ?? '').split(delimiter), ...own.split(delimiter), ...usual].filter(Boolean))].join(delimiter);
}

const FROM = '# Cairvio: where its command is, which your agents ask before each step', TO = '# until here is Cairvio';
/** Only its own three lines: with one of them gone, what stands around them can be the person's. */
const BLOCK = new RegExp(`${FROM}\\n(?:export PATH=|set -gx PATH ).*\\n${TO}\\n`, 'g');
/** The files a terminal reads at its start: zsh always reads the first, bash the first of the others that is there, and fish its own. */
function startFiles(home: string, shell: string): { file: string; fish?: true }[] {
  const bash = ['.bash_profile', '.bash_login', '.profile'].map((f) => join(home, f)), its = bash.find((f) => existsSync(f)) ?? (basename(shell) === 'bash' ? bash[0]! : null);
  const fish = join(home, '.config/fish');
  return [{ file: join(home, '.zshenv') }, ...(its ? [{ file: its }] : []), ...(basename(shell) === 'fish' || existsSync(fish) ? [{ file: join(fish, 'conf.d/cairvio.fish'), fish: true as const }] : [])];
}
/** Puts this folder in the path of the person's terminals, or takes it out. What else is in those files stays as it is. False when one of them can't be changed. */
export function keepInTerminals(folder: string, put: boolean, home = homedir(), shell = process.env.SHELL || '/bin/zsh'): boolean {
  let all = true;
  for (const { file, fish } of startFiles(home, shell)) try {
    const line = fish ? `set -gx PATH '${folder.replace(/[\\']/g, '\\$&')}' $PATH` : `export PATH='${folder.replaceAll("'", "'\\''")}':"$PATH"`;
    // byte for byte, because a file of the person's can be in any alphabet
    const block = Buffer.from(`${FROM}\n${line}\n${TO}\n`).toString('latin1'), was = existsSync(file) ? readFileSync(file, 'latin1') : '';
    if (put ? was.includes(block) : !was) continue;
    const rest = was.replace(BLOCK, ''), next = put ? `${rest}${rest && !rest.endsWith('\n') ? '\n' : ''}${block}` : rest;
    if (next === was) continue;
    if (fish) mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, next, 'latin1');
  } catch { all = false; }
  return all;
}

/**
 * The first line of the `cairvio` command. Nothing runs when a person drags the app to the Trash, and a stop point that can't find its
 * program would hold every agent in every folder. So those then let everything pass, and say why. Any other command fails, or a check would seem to have passed.
 */
export const goneLine = (program: string) => `if [ ! -f ${program} ]; then echo 'Cairvio is gone from this Mac, so its stop points let everything pass.' >&2; [ "$1" = stop-points ] || exit 127; case "$*" in *--agy-tool*|*--agy-edit*) echo '{"decision":"allow"}';; *--agy-prompt*) echo '{}';; esac; exit 0; fi`;

/** A Mac has a `git` that only asks to install the real one. */
export function hasGit(git: string | null, select = '/usr/bin/xcode-select'): boolean {
  if (git !== '/usr/bin/git') return git !== null;
  try { execFileSync(select, ['-p'], { stdio: 'ignore', timeout: 5000 }); return true; } catch { return false; }
}
/** The Mac's own window that gets Git. */
export const askForGit = () => { spawn('/usr/bin/xcode-select', ['--install'], { stdio: 'ignore', detached: true }).on('error', () => undefined).unref(); };

const NODE_AT = 'https://nodejs.org/dist/latest-v26.x';
/** Gets the installer that the makers of Node.js give for a Mac, and says where it is. Null when it didn't come whole. */
export async function nodeInstaller(folder = tmpdir(), get: (url: string) => Promise<Response> = (url) => fetch(url, { signal: AbortSignal.timeout(10 * 60_000) })): Promise<string | null> {
  try {
    const [, sum, name] = /^([0-9a-f]{64}) {2}(node-v[\d.]+\.pkg)$/m.exec(await (await get(`${NODE_AT}/SHASUMS256.txt`)).text()) ?? [];
    if (!sum || !name) return null;
    const bytes = Buffer.from(await (await get(`${NODE_AT}/${name}`)).arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== sum) return null;
    const file = join(mkdtempSync(join(folder, 'cairvio-node-')), name);
    writeFileSync(file, bytes);
    return file;
  } catch { return null; }
}
