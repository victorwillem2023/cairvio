import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { powershell, scripted } from './apk-family';
import type { ForegroundWindow } from './ext-apps';

/** Win32 P/Invoke helper that reads the active window without opening any console or touching the window. */
const WIN_TYPE = `Add-Type -Namespace Cairvio -Name ActiveWin -MemberDefinition @'
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Place r);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr how);
public struct Place { public int Left; public int Top; public int Right; public int Bottom; }
'@
try { [void][Cairvio.ActiveWin]::SetThreadDpiAwarenessContext([IntPtr](-4)) } catch { }`;

const WIN_STEP = `$h = [Cairvio.ActiveWin]::GetForegroundWindow()
if ($h -ne [IntPtr]::Zero) {
  $owner = [uint32]0
  [void][Cairvio.ActiveWin]::GetWindowThreadProcessId($h, [ref]$owner)
  $min = if ([Cairvio.ActiveWin]::IsIconic($h)) { 1 } else { 0 }
  $r = New-Object Cairvio.ActiveWin+Place
  if ($owner -gt 0 -and [Cairvio.ActiveWin]::GetWindowRect($h, [ref]$r)) {
    $sb = New-Object System.Text.StringBuilder 512
    [void][Cairvio.ActiveWin]::GetWindowText($h, $sb, 512)
    $proc = ''
    try { $proc = [Diagnostics.Process]::GetProcessById([int]$owner).ProcessName } catch { }
    $title = ($sb.ToString() -replace '[\\t\\r\\n]+', ' ').Trim()
    $proc = ($proc -replace '[\\t\\r\\n]+', ' ').Trim()
    "$owner\`t$min\`t$($r.Left)\`t$($r.Top)\`t$($r.Right - $r.Left)\`t$($r.Bottom - $r.Top)\`t$proc\`t$title"
  } else { '' }
} else { '' }`;

const WIN_ONCE = scripted(`${WIN_TYPE}\n${WIN_STEP}`);
const WIN_WATCH = scripted(`${WIN_TYPE}
$me = [Diagnostics.Process]::GetProcessById([int]$env:CAIRVIO_OWNER); $null = $me.Handle
$every = [Math]::Max(200, [int]$env:CAIRVIO_EVERY)
while (-not $me.HasExited) {
  try { ${WIN_STEP} } catch { '' }
  Start-Sleep -Milliseconds $every
}`);

const MAC_SCRIPT = `tell application "System Events"
  set p to first application process whose frontmost is true
  set pid to unix id of p
  set pname to name of p
  if (count of windows of p) = 0 then return ""
  set w to front window of p
  set t to name of w
  set {x, y} to position of w
  set {wd, ht} to size of w
  set mn to false
  try
    set mn to value of attribute "AXMinimized" of w
  end try
  return (pid as text) & tab & (mn as text) & tab & x & tab & y & tab & wd & tab & ht & tab & pname & tab & t
end tell`;

const intOf = (v: string | undefined): number | null => {
  if (v === undefined || !/^-?\d+$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return Number.isSafeInteger(n) ? n : null;
};

/** Parses tab-delimited (Windows/macOS) or xdotool (Linux) probe output into a ForegroundWindow, or null when empty/malformed. */
export function parseWindowProbe(stdout: string, fallbackProc = ''): ForegroundWindow | null {
  const text = stdout.replace(/^\uFEFF/, '').trim();
  if (!text) return null;
  if (text.includes('\t')) {
    const parts = text.split(/\r?\n/).find((l) => l.includes('\t'))?.split('\t');
    if (!parts || parts.length < 7) return null;
    const pid = intOf(parts[0]), minRaw = parts[1]?.trim().toLowerCase();
    const x = intOf(parts[2]), y = intOf(parts[3]), width = intOf(parts[4]), height = intOf(parts[5]);
    if (pid === null || pid <= 0 || x === null || y === null || width === null || height === null) return null;
    if (minRaw !== '0' && minRaw !== '1' && minRaw !== 'true' && minRaw !== 'false') return null;
    const minimized = minRaw === '1' || minRaw === 'true';
    const processName = (parts[6] ?? '').trim(), title = parts.slice(7).join(' ').trim();
    if (!minimized && (width <= 0 || height <= 0)) return null;
    return { pid, processName, title, bounds: { x, y, width: Math.max(0, width), height: Math.max(0, height) }, minimized };
  }
  // Linux xdotool format: <winId>\n<pid>\n<title>\nWINDOW=...\nX=...\nY=...\nWIDTH=...\nHEIGHT=...
  const lines = text.split(/\r?\n/);
  const kv = Object.fromEntries(lines.flatMap((l) => { const m = /^([A-Z]+)=(-?\d+)$/.exec(l.trim()); return m ? [[m[1]!, Number(m[2]!)]] : []; }));
  if (kv.X === undefined || kv.Y === undefined || kv.WIDTH === undefined || kv.HEIGHT === undefined) return null;
  const head = lines.filter((l) => !/^[A-Z]+=/.test(l.trim()));
  const pid = intOf(head[1]);
  if (pid === null || pid <= 0 || kv.WIDTH <= 0 || kv.HEIGHT <= 0) return null;
  const title = (head[2] ?? '').trim();
  return { pid, processName: fallbackProc.trim(), title, bounds: { x: kv.X, y: kv.Y, width: kv.WIDTH, height: kv.HEIGHT }, minimized: false };
}

/** Reads the process name for a Linux PID from /proc when available. */
function linuxProcName(pid: number): string {
  try { return readFileSync(`/proc/${pid}/comm`, 'utf8').trim(); } catch { return ''; }
}

type RunFile = (file: string, args: string[], opts: { windowsHide: boolean; timeout: number; encoding: 'utf8' }) => Promise<string | null>;
const execProbe: RunFile = (file, args, opts) => new Promise((done) => {
  execFile(file, args, opts, (err, out) => done(err ? null : String(out)));
});

/** Reads the currently focused OS window once, returning null when unavailable or on Wayland/without permission. */
export async function readForegroundWindow(platform: NodeJS.Platform = process.platform, run: RunFile = execProbe): Promise<ForegroundWindow | null> {
  const opts = { windowsHide: true, timeout: 4000, encoding: 'utf8' as const };
  if (platform === 'win32') {
    const out = await run(powershell, WIN_ONCE, opts);
    return out ? parseWindowProbe(out) : null;
  }
  if (platform === 'darwin') {
    const out = await run('osascript', ['-e', MAC_SCRIPT], opts);
    return out ? parseWindowProbe(out) : null;
  }
  if (platform === 'linux') {
    if (process.env.XDG_SESSION_TYPE === 'wayland' || Boolean(process.env.WAYLAND_DISPLAY)) return null;
    const out = await run('xdotool', ['getactivewindow', 'getwindowpid', 'getwindowname', 'getwindowgeometry', '--shell'], opts);
    const parsed = out ? parseWindowProbe(out) : null;
    return parsed ? { ...parsed, processName: parsed.processName || linuxProcName(parsed.pid) } : null;
  }
  return null;
}

/** Watches the foreground OS window on an interval. Uses one persistent hidden PowerShell helper on Windows to avoid spawn churn. */
export function watchForegroundWindow(
  onWindow: (win: ForegroundWindow | null) => void,
  { intervalMs = 750, platform = process.platform }: { intervalMs?: number; platform?: NodeJS.Platform } = {},
): () => void {
  if (platform === 'win32') {
    let buf = '', stopped = false;
    const child: ChildProcess = spawn(powershell, WIN_WATCH, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, CAIRVIO_OWNER: String(process.pid), CAIRVIO_EVERY: String(intervalMs) },
    });
    child.on('error', () => undefined);
    child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
      if (stopped) return;
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      if (lines.length) onWindow(parseWindowProbe(lines.at(-1)!));
    });
    return () => { stopped = true; try { child.kill(); } catch { /* already gone */ } };
  }
  let busy = false, stopped = false;
  const tick = () => {
    if (busy || stopped) return;
    busy = true;
    void readForegroundWindow(platform)
      .then((w) => { if (!stopped) onWindow(w); }, () => { if (!stopped) onWindow(null); })
      .finally(() => { busy = false; });
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  return () => { stopped = true; clearInterval(timer); };
}
