import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AcpAgent } from './acp';
import type { Program } from './codex';

/** Antigravity's command line as it is on this computer, or null. The desktop app alone doesn't bring it. */
export function findAntigravity(env: NodeJS.ProcessEnv = process.env, windows = process.platform === 'win32'): Program | null {
  const get = (name: string) => Object.entries(env).find(([k]) => k.toUpperCase() === name)?.[1] ?? '';
  // its installer can leave PATH alone, so the folder it installs in is looked at too
  const own = windows ? [get('LOCALAPPDATA') && join(get('LOCALAPPDATA'), 'agy', 'bin')] : [get('HOME') && join(get('HOME'), '.local', 'bin')];
  for (const dir of [...get('PATH').split(windows ? ';' : ':'), ...own].filter(Boolean)) {
    const file = join(dir, windows ? 'agy.exe' : 'agy');
    if (existsSync(file)) return { command: file, args: [] };
  }
  return null;
}

/** Whether someone is signed in; null when it doesn't say, such as a version from before `agy login`. */
export const signedIn = (program: Program, env: NodeJS.ProcessEnv = process.env): Promise<boolean | null> => new Promise((done) => {
  const child = execFile(program.command, [...program.args, 'login', '--status'], { env, windowsHide: true, timeout: 10_000 }, (e) => done(!e ? true : e.code === 1 ? false : null));
  child.stdin?.on('error', () => undefined).end();
});

interface Handler { command?: unknown; type?: unknown }
interface Hooks { enabled?: boolean; PreInvocation?: Handler[]; PreToolUse?: { matcher?: unknown; hooks?: Handler[] }[] }
const HELD: [mode: string, tools: string[]][] = [['--agy-tool', ['run_command']], ['--agy-edit', ['edit_file', 'write_file']]];

/** Whether Cairvio's stop points stand whole in this file: one hears the person's yes, the others hold a command and an edit. */
export function wholeIn(file: string): boolean {
  try {
    const own = (JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as Record<string, Hooks>)['stop-points'];
    if (!own || own.enabled === false) return false;
    // Antigravity lets a step through when its hook fails, so one that can't say no by itself doesn't count
    const runs = (h: Handler, mode: string, says = '') => typeof h.command === 'string' && (h.type ?? 'command') === 'command'
      && [`cairvio stop-points ${mode}${says}`, `cairvio stop-points --everywhere ${mode}${says}`].some((c) => (says ? (h.command as string).startsWith(c) : h.command === c));
    // Antigravity doesn't say if a pattern has to cover the whole name, so only one that does counts
    const covers = (matcher: unknown, tool: string) => matcher === undefined || matcher === '' || matcher === '*' || (typeof matcher === 'string' && new RegExp(`^(?:${matcher})$`).test(tool));
    return Boolean(own.PreInvocation?.some((h) => runs(h, '--agy-prompt')))
      && HELD.every(([mode, tools]) => tools.every((tool) => own.PreToolUse?.some((g) => covers(g.matcher, tool) && g.hooks?.some((h) => runs(h, mode, ' || node -e ')))));
  } catch { return false; }
}
/** In the project's own files, or for the whole computer. */
export const stopsHere = (folder: string, home = homedir()) => wholeIn(join(folder, '.agents', 'hooks.json')) || wholeIn(join(home, '.gemini', 'config', 'hooks.json'));

/** `guarded`: whether this project counts on Cairvio's stop points. */
export function antigravity(find: () => Program, guarded: (project: string) => boolean = () => false, env: NodeJS.ProcessEnv = process.env, home = homedir()): AcpAgent {
  return {
    find,
    args: ['acp'],
    name: 'Antigravity',
    modes: { ask: 'default', auto: 'auto', read: 'plan' },
    blocked: async (cwd) => {
      if (guarded(cwd) && !stopsHere(cwd, home)) return 'hooks';
      // with a key or Google Cloud's own sign-in nobody has to be signed in here; it says itself when that fails
      if (env.GEMINI_API_KEY || env.AGY_ADC_AUTH) return null;
      return await signedIn(find(), env) === false ? 'authentication_failed' : null;
    },
  };
}
