import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';

// A build starts programs that start programs, and some lose their parent on the way. So while it runs, this writes down which ones came from it:
// the number of each and when it started, because Windows gives numbers out again. Only those are ever stopped. What isn't written down stays alive.

const windows = process.platform === 'win32';
/** One program: its number, that of what started it, and when, in milliseconds. */
export interface Proc { pid: number; parent: number; born: number }
export type Known = Pick<Proc, 'pid' | 'born'>;
/** All that ran at one moment. `held`: programs that were stopped just before, and whose numbers were kept from others until the list was made. */
export interface Look { all: Proc[]; held?: Known[] }

/** A program of Windows by its full path: the folder it would else be looked for in can be anyone's. */
export const system = (...at: string[]) => [process.env.SystemRoot || 'C:\\Windows', 'System32', ...at].join('\\');
export const powershell = system('WindowsPowerShell', 'v1.0', 'powershell.exe');
export const scripted = (script: string) => ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(`[Console]::OutputEncoding = [Text.Encoding]::UTF8\n${script}`, 'utf16le').toString('base64')];

/** The record of one build: what came from it and was there at the last look. */
export class Family {
  /** What Cairvio started and didn't see in a list yet. Its number belongs to it until Cairvio hears that it ended. */
  private readonly roots = new Set<Known & { till?: number }>();
  private readonly noted = new Map<string, Known>();
  private readonly key = (p: Known) => `${p.pid}:${p.born}`;

  /** A program Cairvio starts itself. `from`: just before that. What it gives has to hear when it ended. */
  root(pid: number, from: number): (till: number) => void { const r: Known & { till?: number } = { pid, born: from }; this.roots.add(r); return (till) => { r.till = till; }; }
  /** What a run before this one wrote down. */
  recall(list: Known[]) { for (const p of list) this.noted.set(this.key(p), { pid: p.pid, born: p.born }); }
  /** Cairvio started one that runs and stood in no list, so what came from it isn't known either. */
  get unseen(): boolean { return [...this.roots].some((r) => r.till === undefined); }
  get all(): Known[] { return [...this.noted.values()]; }

  /**
   * Takes in what runs now, and gives which of it came from this build. A child only counts when what started it is there at this very look,
   * with the same number and the same start: the number of one that ended can be a stranger's. Null, a look that failed, says nothing: the record stays.
   */
  see(look: Look | null): Known[] | null {
    if (!look) return null;
    const { all, held = [] } = look, here = new Set(all.map(this.key)), kept = new Set(held.map(this.key));
    for (const r of this.roots) {
      const itself = all.find((p) => p.pid === r.pid && p.parent === process.pid && p.born >= r.born && p.born <= (r.till ?? Infinity));
      if (itself) this.noted.set(this.key(itself), { pid: itself.pid, born: itself.born });
      if (itself || r.till !== undefined) this.roots.delete(r);
    }
    const from = [...this.noted.values()].filter((p) => here.has(this.key(p)) || kept.has(this.key(p)));
    for (const k of this.noted.keys()) if (!here.has(k)) this.noted.delete(k);
    for (let of = from.pop(); of; of = from.pop()) {
      for (const p of all) if (p.parent === of.pid && p.born >= of.born && p.pid !== process.pid && !this.noted.has(this.key(p))) { const one = { pid: p.pid, born: p.born }; this.noted.set(this.key(p), one); from.push(one); }
    }
    return this.all;
  }
}

const EACH = `foreach ($p in Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate -ErrorAction Stop) { if ($p.CreationDate) { "$($p.ProcessId) $($p.ParentProcessId) $(([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds())" } }`;
/** Stops what stands in CAIRVIO_STOP, and lists what runs then. Windows gives no number out again while a program is held on to, so it holds each one before it looks when that started, and until the list is there. */
const STOP = scripted(`
$held = @()
foreach ($one in ($env:CAIRVIO_STOP -split ',')) {
  if (-not $one) { continue }
  $id, $born = $one -split ':'
  try { $p = [Diagnostics.Process]::GetProcessById([int]$id); $null = $p.Handle; if ([Math]::Abs(([DateTimeOffset]$p.StartTime).ToUnixTimeMilliseconds() - [long]$born) -le 1) { $held += $p; "held $one"; $p.Kill(); $null = $p.WaitForExit(2000) } } catch { }
}
try { ${EACH} } catch { exit 1 }
foreach ($p in $held) { $p.Dispose() }`);
const WATCH = scripted(`
$owner = [Diagnostics.Process]::GetProcessById([int]$env:CAIRVIO_OWNER); $null = $owner.Handle
while (-not $owner.HasExited) { try { ${EACH} } catch { '!' }; '.'; Start-Sleep -Milliseconds 1500 }`);
const PS = ['-axo', 'pid=,ppid=,stat=,lstart='];
/** A computer notes the start of a program with a coarser clock than the one Cairvio reads, so a program can seem older than the moment Cairvio started it. So a list from just before that can still show a stranger under its number: it has to be Cairvio's own child too. */
export const EARLY = 2000;
const ASK = { windowsHide: true, timeout: 15_000, maxBuffer: 16 << 20, encoding: 'utf8' } as const;

/** A list without Cairvio itself in it isn't a list: then it isn't known what runs. */
export function read(out: string): Look | null {
  const all: Proc[] = [], held: Known[] = [];
  for (const l of out.split(/\r?\n/)) {
    if (l === '!') return null;
    const h = /^held (\d+):(\d+)$/.exec(l), m = windows ? /^(\d+) (\d+) (\d+)$/.exec(l) : /^\s*(\d+)\s+(\d+)\s+(?!Z)\S+\s+(\w.*\d)\s*$/.exec(l);
    if (h) held.push({ pid: Number(h[1]), born: Number(h[2]) });
    // elsewhere it knows whole seconds only, and Z is one that was stopped already and only still has its number
    else if (m) all.push({ pid: Number(m[1]), parent: Number(m[2]), born: windows ? Number(m[3]) : Date.parse(m[3]!) + 999 });
  }
  return all.some((p) => p.pid === process.pid) ? { all, held } : null;
}
const listOf = (stop: Known[]) => ({ ...process.env, CAIRVIO_STOP: stop.map((p) => `${p.pid}:${p.born}`).join(',') });
const kill = (stop: Known[]) => { if (!windows) for (const p of stop) try { process.kill(p.pid, 'SIGKILL'); } catch { /* gone already */ } };

/** Stops these, each only when it is still the same one, and gives all that runs after that. Null: it couldn't look. */
export const stopped = (stop: Known[]) => new Promise<Look | null>((ok) => { kill(stop); execFile(windows ? powershell : 'ps', windows ? STOP : PS, { ...ASK, env: listOf(stop) }, (e, out) => ok(e ? null : read(out))); });
export const stoppedNow = (stop: Known[]) => { kill(stop); const r = spawnSync(windows ? powershell : 'ps', windows ? STOP : PS, { ...ASK, timeout: 8000, env: listOf(stop) }); return r.status === 0 ? read(r.stdout) : null; };

/** Tells again and again what runs, until it is ended. It ends by itself when Cairvio is gone. */
export function watch(tell: (look: Look | null) => void): () => void {
  if (!windows) { const t = setInterval(() => { void stopped([]).then(tell); }, 1500); return () => clearInterval(t); }
  let said = '';
  const child: ChildProcess = spawn(powershell, WATCH, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, CAIRVIO_OWNER: String(process.pid) } });
  child.on('error', () => undefined);
  child.stdout!.setEncoding('utf8').on('data', (d: string) => {
    said += d;
    const parts = said.split(/^\.\r?\n/m);
    said = parts.pop()!;
    if (parts.length) tell(read(parts.at(-1)!));
  });
  return () => { child.kill(); };
}
