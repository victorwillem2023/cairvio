import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join, sep } from 'node:path';
import { powershell, scripted, system } from './apk-family';

/** What a system command said, with the letters of every language in folder names; nothing when it failed or isn't there. */
const said = (command: string, args: string[]) => new Promise<string>((done) => { execFile(command, args, { encoding: 'utf8', env: { ...process.env, LC_ALL: process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8' }, windowsHide: true, timeout: 15_000, maxBuffer: 32 << 20 }, (_e, out) => done(out ?? '')); });
/** A path in the address of a file; one with a loose % in it is that very name. */
const decoded = (path: string) => { try { return decodeURI(path); } catch { return path; } };
const real = (path: string) => { try { return realpathSync.native(path); } catch { return null; } };

/** The project folder a path is in: `folder` itself, or the nearest one with a history of its own. */
function rootOf(path: string, folder: string): string | null {
  for (let at = path; ; at = dirname(at)) {
    if (at === folder || existsSync(join(at, '.git'))) return at;
    if (dirname(at) === at) return null;
  }
}

export interface Process { pid: number; above: number; name: string; command: string }
/** `other`: it runs from another project. `unknown`: nothing says where it runs from. */
export type Whose = 'mine' | 'other' | 'unknown';

/** The runners that can stand above an app; anything else there, such as an editor or an agent, says nothing about it. */
export const RUNNER = /^(?:node|npm|npx|pnpm|yarn|bun|deno|tsx|vite|esbuild|python3?|py|uvicorn|php|ruby|cargo|go|dotnet|cmd|sh|bash|dash)(?:\.exe|\.cmd)?$/i;
const AGENT = /claude-code|[\\/]codex|pi-coding-agent/i;
/** The folder in the command of Cairvio's own launcher (payload/workflow/tools/lib/hidden.mjs): Windows writes the quotes in it as \". */
export const launchedIn = (command: string) => (/hidden\.mjs/.test(command) ? /\\?"cwd\\?":\\?"(.*?)\\?"[,}]/.exec(command)?.[1]?.replaceAll('\\\\', '\\') : undefined);

/**
 * Windows doesn't say where a program runs, only how it was started. So its own command has to name a folder, and it and the runners above
 * it no other project. One other may be named: the one this folder borrows its packages from. Cairvio's own launcher says the folder itself.
 */
export function startedIn(pid: number, all: Process[], folder: string): Whose {
  const byPid = new Map(all.map((p) => [p.pid, p])), roots = new Set<string>(), borrowed = new Set<string>();
  let silent = false;
  for (let at = byPid.get(pid), n = 0; at && n < 20; at = byPid.get(at.above), n++) {
    // Cairvio itself, also when it runs from its own code, says nothing about the app it started
    if ((n > 0 && (at.pid === process.pid || !RUNNER.test(at.name))) || AGENT.test(at.command)) break;
    const launched = launchedIn(at.command);
    if (launched !== undefined) { const from = real(launched); return from === null ? 'unknown' : ranIn(from, folder); }
    if (silent) continue;
    for (const [, quoted, bare] of at.command.matchAll(/"([^"]*)"|([^\s"]+)/g)) {
      const word = quoted ?? bare ?? '', path = /(?<![a-z])[a-z]:[\\/](?![\\/]).*/i.exec(word)?.[0] ?? /(?:^|=|file:\/\/)(\/[^/].*)/.exec(word)?.[1];
      const there = path && real(/file:/i.test(word) ? decoded(path) : path), root = there && rootOf(there, folder);
      // through a borrowed folder of packages it still names the folder it was started from
      const named = path && rootOf(path.replace(/[\\/]node_modules[\\/].*/i, ''), folder);
      for (const r of [root, named && real(named)]) if (r) (/[\\/]node_modules[\\/]/i.test(path!) && r !== folder ? borrowed : roots).add(r);
    }
    // `node server.js` can be anyone's: what stands above it can name a project for another reason
    silent = !roots.size && !borrowed.size;
  }
  const packs = real(join(folder, 'node_modules')), lends = packs && rootOf(packs, folder);
  // a folder this one is a part of can be named for its packages, and says nothing about which part runs
  if ([...roots, ...[...borrowed].filter((r) => r !== lends)].some((r) => r !== folder && !within(folder, r))) return 'other';
  return roots.has(folder) ? 'mine' : 'unknown';
}
const within = (path: string, folder: string) => path === folder || path.startsWith(folder.endsWith(sep) ? folder : folder + sep);
/** Whose it is by the folder it runs in. One above this folder, such as the whole disk, says nothing. */
const ranIn = (at: string, folder: string): Whose => (rootOf(at, folder) === folder ? 'mine' : within(folder, at) ? 'unknown' : 'other');

/** Whether one program was started by another, or by one that came from it. */
function comesFrom(pid: number, top: number, all: { pid: number; above: number }[]): boolean {
  for (let at: number | undefined = pid, n = 0; at && n < 40; at = all.find((p) => p.pid === at)?.above, n++) if (at === top) return true;
  return false;
}

/** The programs that answer on this port. Windows can leave a listener out of its list, so it is read while connected: the other end of that line counts too. */
async function listeners(url: URL): Promise<number[]> {
  const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80), numbers = (words: string[]) => [...new Set(words.filter((x) => /^[1-9]\d*$/.test(x)).map(Number))];
  if (process.platform !== 'win32') {
    // one that belongs to another user isn't in the list, so only what listens on this very address, or on all, says something
    const hosts = [...(url.hostname === 'localhost' ? ['127.0.0.1', '[::1]'] : [url.hostname]), '*'].map((h) => `n${h}:${port}`);
    let pid = '';
    return numbers((await said('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpn'])).split('\n').flatMap((l) => { if (l.startsWith('p')) pid = l.slice(1); return hosts.includes(l) ? [pid] : []; }));
  }
  const line = connect({ host: url.hostname.replace(/[[\]]/g, ''), port, timeout: 2500 });
  line.once('connect', () => { if (line.localPort) looked.set(line.localPort, Date.now()); });
  line.on('error', () => undefined);
  try {
    if (!(await new Promise<boolean>((done) => { line.once('connect', () => done(true)); for (const on of ['error', 'timeout', 'close']) line.once(on, () => done(false)); }))) return [];
    const mine = `:${line.localPort}`;
    return numbers((await said(system('netstat.exe'), ['-ano'])).split(/\r?\n/).flatMap((row) => {
      const [kind = '', here = '', there = '', ...rest] = row.trim().split(/\s+/);
      return /^TCP/i.test(kind) && here.endsWith(`:${port}`) && (there.endsWith(':0') || there.endsWith(mine)) ? rest.slice(-1) : [];
    }));
  } finally { line.destroy(); }
}

/**
 * Whether netstat shows a line to this port, now or up to minutes ago: Windows keeps a closed one in its list for a while, without a program.
 * Its word for the state is in the language of the computer, so only the addresses count. `ours`: the ends of lines that only looked.
 */
export const lineTo = (rows: string, port: number, ours: ReadonlySet<number> = new Set()) => rows.split(/\r?\n/).some((row) => {
  const [kind = '', ...ends] = row.trim().split(/\s+/), [here = 0, there = 0] = ends.slice(0, 2).map((e) => Number(/:(\d+)$/.exec(e)?.[1] ?? 0));
  return /^TCP/i.test(kind) && there > 0 && (here === port || there === port) && !ours.has(here) && !ours.has(there);
});
/** The ends of the lines that Cairvio made only to look, for as long as Windows can show them. */
const looked = new Map<number, number>();
/** Whether something answers on this port, without counting as someone who uses it. */
export function listens(port: number): Promise<boolean> {
  return new Promise((done) => {
    const line = connect({ host: '127.0.0.1', port, timeout: 2500 });
    line.on('connect', () => { if (line.localPort) looked.set(line.localPort, Date.now()); line.destroy(); done(true); });
    line.on('timeout', () => { line.destroy(); done(true); });
    line.on('error', () => done(false));
  });
}
/** Whether something is connected to this port, such as a browser with the app open in it. */
export async function connected(port: number): Promise<boolean> {
  if (process.platform !== 'win32') return (await said('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:ESTABLISHED', '-t'])).trim() !== '';
  for (const [end, at] of looked) if (Date.now() - at > 10 * 60_000) looked.delete(end);
  const rows = await said(system('netstat.exe'), ['-ano']);
  // a list that couldn't be read says nothing, so then it counts as used
  return !rows.trim() || lineTo(rows, port, new Set(looked.keys()));
}

/** From which folder what answers at an address runs. Another project can have the same port, so an answer alone says nothing. `inside`: the app of practice answers from this very program. `under`: a program started here, and all it started counts too. */
export async function whose(url: string, folder: string, { inside = false, under }: { inside?: boolean | undefined; under?: number | undefined } = {}): Promise<Whose> {
  const at = real(folder);
  let pids = await listeners(new URL(url));
  if (!at || !pids.length) return 'unknown';
  if (inside && pids.every((p) => p === process.pid)) return 'mine';
  if (process.platform === 'win32') {
    const out = await said(powershell, scripted('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress'));
    let rows: { ProcessId: number; ParentProcessId: number; Name: string | null; CommandLine: string | null }[];
    try { rows = [JSON.parse(out)].flat() as typeof rows; } catch { return 'unknown'; }
    const all = rows.map((r) => ({ pid: r.ProcessId, above: r.ParentProcessId, name: r.Name ?? '', command: r.CommandLine ?? '' }));
    return together(pids.map((p) => (under !== undefined && comesFrom(p, under, all) ? 'mine' : startedIn(p, all, at))));
  }
  if (under !== undefined) {
    const all = (await said('ps', ['-A', '-o', 'pid=,ppid=,pgid='])).split('\n').map((l) => l.trim().split(/\s+/).map(Number)).map(([pid = 0, above = 0, group = 0]) => ({ pid, above, group }));
    // it leads a group of its own, so one that lost its parent on the way is still known
    pids = pids.filter((p) => all.find((x) => x.pid === p)?.group !== under && !comesFrom(p, under, all));
    if (!pids.length) return 'mine';
  }
  const where = (await said('lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fn'])).split('\n').filter((l) => l.startsWith('n')).map((l) => l.slice(1));
  return together([...where.map((d) => ranIn(d, at)), ...(where.length < pids.length ? ['unknown' as const] : [])]);
}
/** More than one program can answer on a port, and which one does isn't known. */
const together = (all: Whose[]): Whose => (all.includes('other') ? 'other' : all.includes('unknown') ? 'unknown' : 'mine');
/** Whether it is this folder's for sure. */
export const runsIn = async (...of: Parameters<typeof whose>): Promise<boolean> => await whose(...of) === 'mine';
