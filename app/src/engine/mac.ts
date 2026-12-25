import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, join } from 'node:path';

// What an app on a Mac has to do itself, because there is no installer and an app opened from the Finder knows nothing of the person's terminal.

const HERE = 'cairvio-path-from-here';
/** The path as the person's own terminal has it. Null when their shell doesn't say so in time: a setup of a shell can wait for an answer. */
export function terminalPath(env = process.env, shell = env.SHELL || '/bin/zsh'): string | null {
  try {
    // `env` says it the same in every shell; the mark comes after what a shell greets with
    const said = execFileSync(shell, ['-ilc', `echo ${HERE}; /usr/bin/env`], { encoding: 'utf8', timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 4 << 20, stdio: ['ignore', 'pipe', 'ignore'], env: { ...env, DISABLE_AUTO_UPDATE: 'true' } });
    return /^PATH=(.+)$/m.exec(said.slice(said.lastIndexOf(HERE)))?.[1] ?? null;
  } catch { return null; }
}

/** The path of the terminal, then what this program had, then where programs for a terminal mostly land. */
export function widerPath(terminal: string | null, own: string, home = homedir()): string {
  const usual = ['/opt/homebrew/bin', '/usr/local/bin', join(home, '.local/bin')];
  return [...new Set([...(terminal ?? '').split(delimiter), ...own.split(delimiter), ...usual].filter(Boolean))].join(delimiter);
}

const FROM = '# Cairvio: where its command is, which your agents ask before each step', TO = '# until here is Cairvio';
const BLOCK = new RegExp(`\\n?${FROM}\\n[\\s\\S]*?${TO}\\n`, 'g');
/** The files a terminal reads at its start: zsh always reads the first, and bash the first of the others that is there. */
const startFiles = (home: string, shell: string) => {
  const bash = ['.bash_profile', '.bash_login', '.profile'].map((f) => join(home, f)), its = bash.find((f) => existsSync(f)) ?? (basename(shell) === 'bash' ? bash[0]! : null);
  return [join(home, '.zshenv'), ...(its ? [its] : [])];
};
/** Puts this folder in the path of the person's terminals, or takes it out. What else is in those files stays as it is. */
export function keepInTerminals(folder: string, put: boolean, home = homedir(), shell = process.env.SHELL || '/bin/zsh'): void {
  const quoted = `'${folder.replaceAll("'", "'\\''")}'`, block = `${FROM}\nexport PATH=${quoted}:"$PATH"\n${TO}\n`;
  for (const file of startFiles(home, shell)) {
    const was = existsSync(file) ? readFileSync(file, 'utf8') : '';
    if (put && was.includes(block)) continue;
    const rest = was.replace(BLOCK, ''), next = put ? `${rest}${rest && !rest.endsWith('\n') ? '\n' : ''}${rest ? '\n' : ''}${block}` : rest;
    if (next !== was) writeFileSync(file, next);
  }
}

/**
 * The first line of the `cairvio` command. Nothing runs when a person drags the app to the Trash, and a stop point that can't find its
 * program would hold every agent in every folder. So the command then lets everything pass, and says why.
 */
export const goneLine = (program: string) => `if [ ! -f ${program} ]; then echo 'Cairvio is gone from this Mac, so its stop points let everything pass.' >&2; case "$*" in *--agy-tool*|*--agy-edit*) echo '{"decision":"allow"}';; *--agy-prompt*) echo '{}';; esac; exit 0; fi`;

/** A Mac has a `git` that only asks to install the real one. */
export function hasGit(git: string | null): boolean {
  if (git !== '/usr/bin/git') return git !== null;
  try { execFileSync('/usr/bin/xcode-select', ['-p'], { stdio: 'ignore', timeout: 5000 }); return true; } catch { return false; }
}
/** The Mac's own window that gets Git. */
export const askForGit = () => { spawn('/usr/bin/xcode-select', ['--install'], { stdio: 'ignore', detached: true }).on('error', () => undefined).unref(); };
