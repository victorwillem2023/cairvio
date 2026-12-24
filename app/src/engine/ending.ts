import { spawnSync } from 'node:child_process';
import { type Family, type Known, type Look, type Proc, powershell, scripted, stoppedNow, system } from './apk-family';
import { RUNNER } from './whose';

/** One program with how it was started. */
export interface Named extends Proc { name: string; command: string }
const NAMES = /^(?:claude|codex|opencode|agy|pi)(?:[-.\w]*)$/i;
/** An agent by its program, or by the script that a runner started. A project of the person can have one of these names too, so nothing else in the command counts. */
export function isAgent({ name, command }: Pick<Named, 'name' | 'command'>): boolean {
  if (NAMES.test(name)) return true;
  if (!RUNNER.test(name)) return false;
  const [, script = ''] = [...command.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2] ?? '').filter((w) => !w.startsWith('-'));
  return /[\\/]node_modules[\\/](?:@anthropic-ai|@openai|opencode|[^\\/]*pi-coding-agent|@[^\\/]+[\\/]pi-coding-agent)/i.test(script) || NAMES.test(script.split(/[\\/]/).at(-1)!);
}
/** Cairvio's own work, such as a finish or its checks. Cut off halfway it would leave a mess, so it goes on to its end. */
const OWN = /(?:^|[\\/\s"'])cairvio(?:\.cmd|\.ps1|\.mjs)?["']*\s+(?:session|gate|ship|turn|work|update|sync|init|doctor|plugin|review)\b|[\\/]?workflow[\\/](?:scripts|tools)[\\/][\w-]+\.mjs\b/i;
const SHELL = /^(?:powershell|pwsh|zsh|fish)(?:\.exe)?$/i;
/** What can stand between an agent or an app and its server. */
const isLink = (p: Named) => RUNNER.test(p.name) || SHELL.test(p.name) || isServer(p) || isAgent(p);
const isServer = ({ name }: Named) => RUNNER.test(name) || /^(?:python[\d.]+|next-server)/i.test(name);

/**
 * The servers that the agents of this window still have running themselves: what listens on a port, with the runners it came from.
 * Other work of an agent isn't touched here, and a program with a window of its own, such as an editor, isn't a runner.
 */
export function ofAgents(all: Named[], self: number, listening: ReadonlySet<number>): Known[] {
  const byPid = new Map(all.map((p) => [p.pid, p])), me = byPid.get(self), found = new Map<number, Known>();
  if (!me) return [];
  for (const p of all) {
    if (!listening.has(p.pid) || !isServer(p)) continue;
    const line: Named[] = [];
    // Windows gives numbers out again: what started another began before it
    for (let at: Named | undefined = p, n = 0; at && n < 40; n++) {
      if (OWN.test(at.command)) break;
      const above = byPid.get(at.parent);
      if (at.parent === self) {
        if (at.born >= me.born && isAgent(at)) for (const x of line) if (!isAgent(x)) found.set(x.pid, { pid: x.pid, born: x.born });
        break;
      }
      if (!isLink(at) || !above || above.born > at.born) break;
      line.push(at);
      at = above;
    }
  }
  return [...found.values()];
}

const windows = process.platform === 'win32';
/** As apk-family reads the start of a program, because that is compared again just before it is stopped. */
export function readNamed(out: string): Named[] {
  if (windows) {
    try { return ([JSON.parse(out)].flat() as { i: number; p: number; t: number; n: string | null; c: string | null }[]).map((r) => ({ pid: r.i, parent: r.p, born: r.t, name: r.n ?? '', command: r.c ?? '' })); } catch { return []; }
  }
  return out.split('\n').flatMap((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(?!Z)\S+\s+(\w+\s+\w+\s+\d+\s+[\d:]+\s+\d+)\s+(.*)$/.exec(l);
    return m ? [{ pid: Number(m[1]), parent: Number(m[2]), born: Date.parse(m[3]!) + 999, name: /^\S*?([^/\s]+)(?=\s|$)/.exec(m[4]!)?.[1] ?? '', command: m[4]! }] : [];
  });
}
/** Elsewhere the start of a program is worked out anew at each look, and can come out a second earlier or later. */
const LOOSE = windows ? 0 : 1000;
/** Takes in what runs now for the apps of this window. */
export function note(family: Family, look: Look | null): Known[] {
  const known = new Map(family.all.map((k) => [k.pid, k.born]));
  return family.see(look && LOOSE ? { ...look, all: look.all.map((p) => { const born = known.get(p.pid); return born !== undefined && Math.abs(born - p.born) <= LOOSE ? { ...p, born } : p; }) } : look) ?? [];
}
/** Whether it came from its app through runners only: a terminal in an editor that the app opened is the person's. */
function throughRunners(pid: number, all: Named[], known: ReadonlySet<number>): boolean {
  for (let at = all.find((p) => p.pid === pid), n = 0; at && known.has(at.pid) && n < 40; n++) { if (!isLink(at)) return false; const { parent } = at; at = all.find((p) => p.pid === parent); }
  return true;
}
/** The programs that wait for calls on a port. Without that list nothing of an agent is stopped. */
function listening(): Set<number> {
  const r = spawnSync(windows ? system('netstat.exe') : 'lsof', windows ? ['-ano'] : ['-nP', '-iTCP', '-sTCP:LISTEN', '-t'], { windowsHide: true, timeout: 5000, maxBuffer: 32 << 20, encoding: 'utf8' });
  // the word for the state is in the language of the computer, the empty other end isn't
  return new Set((r.stdout ?? '').split(/\r?\n/).flatMap((l) => (windows ? /^\s*TCP\s+\S+\s+\S+:0\s.*?(\d+)\s*$/i.exec(l) : /^(\d+)$/.exec(l))?.[1] ?? []).map(Number));
}
const LIST = scripted('Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object CreationDate | ForEach-Object { @{ i = $_.ProcessId; p = $_.ParentProcessId; n = $_.Name; c = $_.CommandLine; t = ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds() } } | ConvertTo-Json -Compress');
function named(): Named[] {
  const r = spawnSync(windows ? powershell : 'ps', windows ? LIST : ['-axo', 'pid=,ppid=,stat=,lstart=,args='], { windowsHide: true, timeout: 8000, maxBuffer: 32 << 20, encoding: 'utf8', env: { ...process.env, ...(windows ? {} : { LC_ALL: 'C' }) } });
  return r.status === 0 ? readNamed(r.stdout) : [];
}

const alive = ({ pid }: Known) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** So long a program gets to close by itself after it was told to. */
const GRACE = 1000;

/**
 * Ends what still runs for this window when it closes, also a server that lost the program it came from: ending a tree doesn't reach that one.
 * `family`: what came from the apps Cairvio started. An app can open an editor or a browser too, and those stay. `stop` ends all in the usual way, and what is left after that is stopped for sure.
 */
export function endAll(family: Family, stop: () => void, list = named, ports = listening) {
  const all = list(), look: Look | null = all.some((p) => p.pid === process.pid) ? { all } : null;
  // a child of this very program keeps its number until it is heard, and stop() ends it itself
  const came = note(family, look), known = new Set(came.map((k) => k.pid));
  const mine = look ? [...came.filter((k) => throughRunners(k.pid, all, known)), ...ofAgents(all, process.pid, ports())].filter((k) => !all.some((p) => p.pid === k.pid && p.parent === process.pid)) : [];
  stop();
  let left = mine.filter(alive);
  // elsewhere one that isn't in the group of its app wasn't told yet
  if (!windows) for (const { pid } of left) try { process.kill(pid, 'SIGTERM'); } catch { /* gone already */ }
  for (const until = Date.now() + GRACE; left.length && Date.now() < until; left = left.filter(alive)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  if (left.length) stoppedNow(left);
}
