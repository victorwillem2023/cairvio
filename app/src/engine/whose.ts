import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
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

/**
 * Windows doesn't say where a program runs, only how it was started. So its command, and those of the runners above it, have to name
 * this folder and no other project, and its own command has to name one of them at least. One other may be named: the one this folder borrows its packages from.
 */
export function startedIn(pid: number, all: Process[], folder: string): boolean {
  const byPid = new Map(all.map((p) => [p.pid, p])), roots = new Set<string>();
  for (let at = byPid.get(pid), n = 0; at && n < 20; at = byPid.get(at.above), n++) {
    if (!/^(?:node|npm|npx|pnpm|yarn|bun|deno|tsx|vite|esbuild|python3?|py|uvicorn|cmd|sh|bash|dash)(?:\.exe|\.cmd)?$/i.test(at.name) || /claude-code|[\\/]codex|pi-coding-agent/i.test(at.command)) break;
    for (const [, quoted, bare] of at.command.matchAll(/"([^"]*)"|([^\s"]+)/g)) {
      const word = quoted ?? bare ?? '', path = /(?<![a-z])[a-z]:[\\/](?![\\/]).*/i.exec(word)?.[0] ?? /(?:^|=|file:\/\/)(\/[^/].*)/.exec(word)?.[1];
      const there = path && real(/file:/i.test(word) ? decoded(path) : path), root = there && rootOf(there, folder);
      // through a borrowed folder of packages it still names the folder it was started from
      const named = path && rootOf(path.replace(/[\\/]node_modules[\\/].*/i, ''), folder);
      for (const r of [root, named && real(named)]) if (r) roots.add(r);
    }
    if (!roots.size) return false;
  }
  const packs = real(join(folder, 'node_modules')), lends = packs && rootOf(packs, folder);
  return roots.has(folder) && [...roots].every((r) => r === folder || r === lends);
}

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

/** Whether what answers at an address runs from this folder. Another project can have the same port, so an answer alone says nothing. When it can't be known, it isn't. `inside`: the app of practice answers from this very program. `under`: a program started here, and all it started counts too. */
export async function runsIn(url: string, folder: string, { inside = false, under }: { inside?: boolean | undefined; under?: number | undefined } = {}): Promise<boolean> {
  const at = real(folder);
  let pids = await listeners(new URL(url));
  if (!at || !pids.length) return false;
  if (inside && pids.every((p) => p === process.pid)) return true;
  if (process.platform === 'win32') {
    const out = await said(powershell, scripted('Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress'));
    let rows: { ProcessId: number; ParentProcessId: number; Name: string | null; CommandLine: string | null }[];
    try { rows = [JSON.parse(out)].flat() as typeof rows; } catch { return false; }
    const all = rows.map((r) => ({ pid: r.ProcessId, above: r.ParentProcessId, name: r.Name ?? '', command: r.CommandLine ?? '' }));
    return pids.every((p) => (under !== undefined && comesFrom(p, under, all)) || startedIn(p, all, at));
  }
  if (under !== undefined) {
    const all = (await said('ps', ['-A', '-o', 'pid=,ppid=,pgid='])).split('\n').map((l) => l.trim().split(/\s+/).map(Number)).map(([pid = 0, above = 0, group = 0]) => ({ pid, above, group }));
    // it leads a group of its own, so one that lost its parent on the way is still known
    pids = pids.filter((p) => all.find((x) => x.pid === p)?.group !== under && !comesFrom(p, under, all));
    if (!pids.length) return true;
  }
  const where = (await said('lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fn'])).split('\n').filter((l) => l.startsWith('n')).map((l) => l.slice(1));
  return where.length === pids.length && where.every((d) => rootOf(d, at) === at);
}
