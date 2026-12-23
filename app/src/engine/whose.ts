import { execFile } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';

/** What a system command said; nothing when it failed or isn't there. */
const said = (command: string, args: string[]) => new Promise<string>((done) => { execFile(command, args, { encoding: 'utf8', windowsHide: true, timeout: 15_000, maxBuffer: 32 << 20 }, (_e, out) => done(out ?? '')); });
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
 * this folder and no other project. One other may be named: the one this folder borrows its packages from.
 */
export function startedIn(pid: number, all: Process[], folder: string): boolean {
  const byPid = new Map(all.map((p) => [p.pid, p])), roots = new Set<string>();
  for (let at = byPid.get(pid), n = 0; at && n < 20; at = byPid.get(at.above), n++) {
    if (!/^(?:node|npm|npx|pnpm|yarn|bun|deno|tsx|vite|esbuild|python3?|py|uvicorn|cmd|sh|bash|dash)(?:\.exe|\.cmd)?$/i.test(at.name) || /claude-code|[\\/]codex|pi-coding-agent/i.test(at.command)) break;
    for (const [, quoted, bare] of at.command.matchAll(/"([^"]*)"|([^\s"]+)/g)) {
      const word = quoted ?? bare ?? '', path = /(?<![a-z])[a-z]:[\\/](?![\\/]).*/i.exec(word)?.[0] ?? /(?:^|=|file:\/\/)(\/[^/].*)/.exec(word)?.[1];
      const there = path && real(/file:/i.test(word) ? decodeURI(path) : path), root = there && rootOf(there, folder);
      // through a borrowed folder of packages it still names the folder it was started from
      const named = path && rootOf(path.replace(/[\\/]node_modules[\\/].*/i, ''), folder);
      for (const r of [root, named && real(named)]) if (r) roots.add(r);
    }
  }
  const packs = real(join(folder, 'node_modules')), lends = packs && rootOf(packs, folder);
  return roots.has(folder) && [...roots].every((r) => r === folder || r === lends);
}

/** The programs that answer on this port. Windows can leave a listener out of its list, so it is read while connected: the other end of that line counts too. */
async function listeners(url: URL): Promise<number[]> {
  const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80), numbers = (words: string[]) => [...new Set(words.filter((x) => /^[1-9]\d*$/.test(x)).map(Number))];
  if (process.platform !== 'win32') return numbers((await said('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])).split('\n'));
  const line = connect({ host: url.hostname.replace(/[[\]]/g, ''), port, timeout: 2500 });
  line.on('error', () => undefined);
  try {
    if (!(await new Promise<boolean>((done) => { line.once('connect', () => done(true)); for (const on of ['error', 'timeout', 'close']) line.once(on, () => done(false)); }))) return [];
    const mine = `:${line.localPort}`;
    return numbers((await said('netstat', ['-ano'])).split(/\r?\n/).flatMap((row) => {
      const [kind = '', here = '', there = '', ...rest] = row.trim().split(/\s+/);
      return /^TCP/i.test(kind) && here.endsWith(`:${port}`) && (there.endsWith(':0') || there.endsWith(mine)) ? rest.slice(-1) : [];
    }));
  } finally { line.destroy(); }
}

/** Whether what answers at an address runs from this folder. Another project can have the same port, so an answer alone says nothing. When it can't be known, it isn't. `inside`: the app of practice answers from this very program. */
export async function runsIn(url: string, folder: string, inside = false): Promise<boolean> {
  const at = real(folder), pids = await listeners(new URL(url));
  if (!at || !pids.length) return false;
  if (inside && pids.every((p) => p === process.pid)) return true;
  if (process.platform === 'win32') {
    const out = await said('powershell', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress']);
    let rows: { ProcessId: number; ParentProcessId: number; Name: string | null; CommandLine: string | null }[];
    try { rows = [JSON.parse(out)].flat() as typeof rows; } catch { return false; }
    const all = rows.map((r) => ({ pid: r.ProcessId, above: r.ParentProcessId, name: r.Name ?? '', command: r.CommandLine ?? '' }));
    return pids.every((p) => startedIn(p, all, at));
  }
  const where = (await said('lsof', ['-a', '-p', pids.join(','), '-d', 'cwd', '-Fn'])).split('\n').filter((l) => l.startsWith('n')).map((l) => l.slice(1));
  return where.length === pids.length && where.every((d) => rootOf(d, at) === at);
}
