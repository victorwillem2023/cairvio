import { execFile, execFileSync, type ExecFileException } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { goneLine, keepInTerminals } from './mac';
import { saveFile } from './save';

// What the program puts on the computer, so that installing the exe is all there is to do: the `cairvio` command the agents call, and
// the stop points and skills in each agent's own folder. Git and Node.js are other people's programs: missing ones are fetched after a yes.

// asked when it is needed: the window reads some of the engine too, and has no process
const windows = () => process.platform === 'win32';
/** The oldest Node.js that Cairvio runs on. */
const NODE = 24;

/** The folders of the path, however Windows spells its name. */
const foldersOf = (env: NodeJS.ProcessEnv) => (Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '').split(delimiter).filter(Boolean);
export const onPath = (name: string, env = process.env) => foldersOf(env).map((dir) => join(dir, windows() && !name.includes('.') ? `${name}.exe` : name)).find((f) => existsSync(f)) ?? null;

let asked: { at: string; good: string | null } | null = null;
/** The person's own Node.js, when there is one that is new enough. */
export function ownNode(): string | null {
  const at = onPath('node') ?? '';
  if (asked?.at === at) return asked.good;
  let good: string | null = null;
  try { if (at && Number(/^v(\d+)/.exec(execFileSync(at, ['--version'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 }))?.[1]) >= NODE) good = at; } catch { /* one that doesn't start is no help */ }
  asked = { at, good };
  return good;
}

/**
 * Runs a script the way `node` does. Without Node.js on the computer this program does it itself. It is the second choice, because everything
 * that script starts would inherit the switch for it, and a project that is an Electron app would then not open.
 */
export function runNode(args: string[], options: { cwd: string; timeout: number; maxBuffer: number; env?: NodeJS.ProcessEnv }, done: (error: ExecFileException | null, out: string, err: string) => void) {
  const node = ownNode();
  execFile(node ?? process.execPath, args, { ...options, windowsHide: true, encoding: 'utf8', ...(node ? {} : { env: { ...(options.env ?? process.env), ELECTRON_RUN_AS_NODE: '1' } }) }, done);
}

export const binFolder = (env = process.env) => join(resolve(env.CAIRVIO_HOME || join(homedir(), '.cairvio')), 'bin');

/** A path in a .cmd file: Windows reads that file in an old alphabet, so the person's own folder is named by its variable. */
function forCmd(path: string, env: NodeJS.ProcessEnv) {
  for (const name of ['LOCALAPPDATA', 'USERPROFILE']) {
    const at = env[name];
    if (at && path.toLowerCase().startsWith(`${at.toLowerCase()}\\`)) return `%${name}%${path.slice(at.length).replaceAll('%', '%%')}`;
  }
  return path.replaceAll('%', '%%');
}
const forSh = (path: string) => `'${path.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`;

/** The `cairvio` command: one file for cmd and PowerShell, one for Git Bash, where Claude Code runs its stop points. */
export function commandFiles(program: string, node: string | null, self: string, env = process.env): Record<string, string> {
  const cmd = (p: string) => `"${forCmd(p, env)}"`;
  return {
    'cairvio.cmd': [
      '@echo off', 'setlocal',
      // no block with ( ) around it: a ) in what an agent asks would end that
      ...(node ? [`if not exist ${cmd(node)} goto self`, `${cmd(node)} ${cmd(program)} %*`, 'exit /b %ERRORLEVEL%', ':self'] : []),
      'set ELECTRON_RUN_AS_NODE=1', `${cmd(self)} ${cmd(program)} %*`, 'exit /b %ERRORLEVEL%', '',
    ].join('\r\n'),
    cairvio: [
      '#!/bin/sh',
      ...(process.platform === 'darwin' ? [goneLine(forSh(program))] : []),
      ...(node ? [`if [ -x ${forSh(node)} ]; then exec ${forSh(node)} ${forSh(program)} "$@"; fi`] : []),
      `ELECTRON_RUN_AS_NODE=1 exec ${forSh(self)} ${forSh(program)} "$@"`, '',
    ].join('\n'),
  };
}

/** Writes the command, and puts it first in the path of this program and so of the agents it starts. */
export function putCommand(program: string, self = process.execPath, env = process.env): string {
  const folder = binFolder(env);
  mkdirSync(folder, { recursive: true });
  for (const [name, text] of Object.entries(commandFiles(program, ownNode(), self, env))) {
    const file = join(folder, name);
    if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
    if (!windows()) chmodSync(file, 0o755);
  }
  addToPath(env, [folder], true);
  return folder;
}

const CLAUDES = { primary: 'claude-opus-5-6', secondary: 'claude-sonnet-5-6', fable: 'claude-fable-5-2', haiku: 'claude-haiku-5-5' };
/**
 * A review is done by another model than the one that built it, so Cairvio has to know two. Someone who only installed the program never chose
 * any, and their first work could not be handed over. What the person set themselves stays as it is, also when it can't be read.
 */
export function putModels(env = process.env): boolean {
  const file = join(dirname(binFolder(env)), 'config.json');
  let own: Record<string, unknown> = { schemaVersion: 1 };
  if (existsSync(file)) {
    try { own = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>; } catch { return false; }
    if (typeof own !== 'object' || own === null || Array.isArray(own) || ['models', 'assignments', 'overrides', 'profiles', 'defaultProfile'].some((k) => k in own)) return false;
  }
  const models = Object.fromEntries(Object.entries(CLAUDES).map(([role, model]) => [role, { model, agent: 'claude', effort: 'medium' }]));
  saveFile(file, `${JSON.stringify({ ...own, models, assignments: { build: 'primary', review: 'opposite' } }, null, 2)}\n`);
  return true;
}

export function addToPath(env: NodeJS.ProcessEnv, folders: string[], first = false) {
  const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const others = foldersOf(env).filter((f) => !folders.includes(f));
  env[key] = (first ? [...folders, ...others] : [...others, ...folders]).join(delimiter);
}

/** The person's own path, for the terminals they open. It is read without filling in its variables, so those stay as they are. */
const PATH_SCRIPT = `
$ErrorActionPreference = 'Stop'
$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment', $true)
$old = [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
$rest = @($old -split ';' | Where-Object { $_ -and $_.TrimEnd('\\') -ne $env:CAIRVIO_BIN })
$new = $(if ($env:CAIRVIO_BIN_PUT) { @($env:CAIRVIO_BIN) + $rest } else { $rest }) -join ';'
if ($new -ne $old) {
  $key.SetValue('Path', $new, [Microsoft.Win32.RegistryValueKind]::ExpandString)
  [Environment]::SetEnvironmentVariable('CAIRVIO_BIN_PUT', $null, 'User') # tells the open programs that something changed
}`;
/** Set when a terminal on a Mac can't find the command, or this Cairvio is only tried out: stop points in the agents' own folders would hold them there. */
let outOfReach = false;
/** From here on projects keep their stop points in their own files, and the agents' folders of the person stay as they are. */
export const staysOff = () => { outOfReach = true; };
export const keepOnPath = (folder: string, put: boolean) => new Promise<boolean>((done) => {
  if (process.platform === 'darwin') { const kept = keepInTerminals(folder, put); outOfReach = put && !kept; return done(kept); }
  if (!windows()) return done(true);
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PATH_SCRIPT, 'utf16le').toString('base64')], {
    windowsHide: true, timeout: 60_000, env: { ...process.env, CAIRVIO_BIN: folder, CAIRVIO_BIN_PUT: put ? '1' : '' },
  }, (e) => done(!e));
});

/** Takes off this computer what the program put there, before the program itself goes. Your projects and your history stay. */
export async function leave(program: string, env = process.env): Promise<void> {
  // one by one: a file of one agent that can't be read keeps only that one's stop points
  const stayed: string[] = [];
  for (const agent of ['claude', 'codex', 'opencode', 'antigravity', 'pi']) {
    if (!await new Promise<boolean>((done) => runNode([program, 'computer', '--remove', '--leaving', '--agents', agent], { cwd: homedir(), timeout: 60_000, maxBuffer: 4 << 20 }, 
      // a Cairvio that doesn't know this agent put nothing there
      (e, _out, err) => done(!e || err.includes("can't have its stop points"))))) stayed.push(agent);
  }
  if (stayed.length) {
    // a stop point without its command would hold that agent in every folder, so a command that lets everything pass stays behind
    const gone = `Cairvio is gone from this computer. Take its lines out of the settings of ${stayed.join(' and ')}.`;
    writeFileSync(join(binFolder(env), 'cairvio.cmd'), `@echo ${gone} 1>&2\r\n@exit /b 0\r\n`);
    writeFileSync(join(binFolder(env), 'cairvio'), `#!/bin/sh\necho '${gone}' >&2\nexit 0\n`);
    return;
  }
  await keepOnPath(binFolder(env), false);
  rmSync(binFolder(env), { recursive: true, force: true });
}

/** The agents whose stop points the person took off this computer with `cairvio computer --remove`. They come back only when the person asks for them. */
export function takenOff(env = process.env): string[] {
  try {
    const list: unknown = JSON.parse(readFileSync(join(dirname(binFolder(env)), 'stop-points-off.json'), 'utf8'));
    return Array.isArray(list) ? list.filter((a) => typeof a === 'string') : [];
  } catch { return []; }
}

/** The folder of a Cairvio that npm put on this computer. One that npm only links to is somebody's own repo. */
export const npmKit = (env = process.env): string | null => foldersOf(env).map((dir) => join(dir, windows() ? 'node_modules/cairvio' : '../lib/node_modules/cairvio')).find((d) => existsSync(join(d, 'bin/cairvio.mjs')) && !existsSync(join(d, '.git'))) ?? null;

/**
 * Keeps a copy of this Cairvio where every version can find it. A project names the exact version it works with, and the next exe
 * brings another one: without the copy the stop points of that project would then hold every agent. `mark` tells two builds of one version
 * apart; without one a copy that is there already stays.
 */
export async function keepVersion(kit: string, mark?: string, env = process.env): Promise<void> {
  const version = (await readFile(join(kit, 'VERSION'), 'utf8')).trim(), all = join(dirname(binFolder(env)), 'versions'), at = join(all, version), done = join(at, '.complete');
  const text = `${JSON.stringify({ version, mark })}\n`;
  if (!/^\d+\.\d+\.\d+$/.test(version) || (mark ? await readFile(done, 'utf8').catch(() => '') === text : existsSync(done))) return;
  const next = join(all, `.tmp-${version}-${process.pid}`);
  try {
    await cp(kit, next, { recursive: true });
    await writeFile(join(next, '.complete'), text);
    await rm(at, { recursive: true, force: true, maxRetries: 3 });
    await rename(next, at);
  } finally { await rm(next, { recursive: true, force: true }); }
}

/** Git and Node.js, as Windows' own installer knows them, and where they land: a running program doesn't see a new path. */
export const NEEDED = [
  { name: 'Git', program: 'git', id: 'Git.Git', lands: 'Git\\cmd', why: 'keeps the history of your projects', page: 'https://git-scm.com/downloads' },
  { name: 'Node.js', program: 'node', id: 'OpenJS.NodeJS.LTS', lands: 'nodejs', why: 'runs the web apps you make', page: 'https://nodejs.org/en/download' },
] as const;
export type Needed = (typeof NEEDED)[number];

export const missing = (env = process.env): Needed[] => NEEDED.filter((n) => (n.program === 'node' ? !ownNode() : !onPath(n.program, env)));

/** Fetches one with winget. Windows asks the person itself before it lets a program in. */
export const fetchNeeded = (n: Needed) => winget(n.id).then(() => {
  asked = null; // a newer Node.js can land where the old one was
  addToPath(process.env, [join(process.env.ProgramFiles ?? 'C:\\Program Files', n.lands)], n.program === 'node');
  return !missing().includes(n);
});
/** What came of it says nothing: a program that is there already ends with a fault too. So look for the program itself afterwards. */
export const winget = (id: string) => new Promise<void>((done) => {
  execFile('winget', ['install', '--id', id, '--exact', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements'], { windowsHide: true, timeout: 15 * 60_000 }, () => done());
});

export const ON_COMPUTER = ['--agent-files', 'computer'];
/**
 * Puts the stop points and skills of these agents in their own folders on this computer, and says how a project is made that counts on
 * them. Safe to do again: only what is missing changes. Where it can't be done the project keeps them in its own files.
 */
export const putStopPoints = (cairvio: (cwd: string, args: string[]) => Promise<string>, agents: string[]): Promise<string[]> =>
  outOfReach ? Promise.resolve([]) : cairvio(homedir(), ['computer', '--agents', agents.join(',')]).then(() => ON_COMPUTER, () => []);
