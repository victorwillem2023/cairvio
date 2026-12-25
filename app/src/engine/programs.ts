import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, isAbsolute, join, relative, resolve } from 'node:path';
import { nameOf } from './atop';
import { powershell, scripted } from './apk-family';
import { withoutText } from './steps';

/** What the agent does in a real program, such as Blender or Unity: which of its steps are about one, and which window on the screen is that program's. */

export type Program = 'blender' | 'unity' | 'unreal' | 'godot';
interface About {
  name: string;
  /** The program as a command, without its folder and ending. */
  command: RegExp;
  /** What behind such a command says that no window comes. */
  unseen: RegExp;
  /** The title of its main window. Strict, because a web page about the program has nearly the same one. */
  title: RegExp;
  /** What it is called in Windows' list of programs. */
  process: string;
  /** Its tools only work while the program itself is open. */
  open: boolean;
}
export const PROGRAMS: Record<Program, About> = {
  blender: { name: 'Blender', command: /^blender$/i, unseen: /^(?:-b|--background)$/, title: / [-–—] Blender \d+\.\d+[\w. ]*$|^Blender\*? \[.+\.blend\]$/, process: 'blender', open: true },
  unity: { name: 'Unity', command: /^unity(?:-editor)?$/i, unseen: /^-(?:batchmode|nographics)$/i, title: / - Unity \d[\w. ()]*(?: <[\w ]+>)?\*?$/, process: 'Unity', open: true },
  unreal: { name: 'Unreal', command: /^UnrealEditor(?:-Cmd)?$/i, unseen: /^-(?:RenderOffscreen|nullrhi|unattended)$/i, title: /(?:^|- )[^-]+ - Unreal Editor$/, process: 'UnrealEditor', open: true },
  godot: { name: 'Godot', command: /^godot[\w.-]*$/i, unseen: /^--headless$/, title: / - Godot Engine$| \(DEBUG\)$/, process: 'Godot*', open: false },
};
const ALL = Object.keys(PROGRAMS) as Program[];
/** A tool of a server that is called after the program, also when a plugin brought it. */
const TOOL = /^mcp__(?:.*?[_-])??(blender|unity|unreal|godot)(?:[_-][\w-]*?)?__/i;

/** The commands in one line, each as its words. What stands between quotes is one word, and never a command of its own. */
function commandsIn(line: string): string[][] {
  const all: string[][] = [[]];
  let word: string | null = null, quote = '';
  const end = () => { if (word !== null) { all.at(-1)!.push(word); word = null; } };
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quote) { if (c === quote) quote = ''; else word += c; } else if (c === '"' || c === '\'') { quote = c; word ??= ''; } else if (c === '\\' && line[i + 1] === ' ') { word = `${word ?? ''} `; i++; } else if (/[;&|()\n]/.test(c)) { end(); if (all.at(-1)!.length) all.push([]); } else if (/\s/.test(c)) end(); else word = (word ?? '') + c;
  }
  end();
  return all;
}
/** What stands before the program itself. */
const BEFORE = /^(?:\w+=.*|do|then|else|time|sudo|env|nohup|exec|command|start|start-process|-filepath|timeout|xvfb-run|-[\w-]+(?:=.*)?|\d+[smh]?|)$/i;
function programsIn(command: string): { program: Program; unseen: boolean }[] {
  return commandsIn(withoutText(command)).flatMap((words) => {
    // Cairvio's own queue has the command behind two dashes
    const rest = /^cairvio$/i.test(words[0] ?? '') && words[1] === 'turn' && words.includes('--') ? words.slice(words.indexOf('--') + 1) : words;
    const at = rest.findIndex((w) => !BEFORE.test(w)), called = (rest[at] ?? '').split(/[\\/]/).at(-1)!.replace(/\.(?:exe|app)$/i, ''), given = rest.slice(at + 1);
    const program = at < 0 ? undefined : ALL.find((p) => PROGRAMS[p].command.test(called));
    if (!program || (given.length === 1 && /^(?:--version|--help|-v|-h)$/.test(given[0]!))) return [];
    return [{ program, unseen: /-cmd$/i.test(called) || rest.slice(0, at).includes('xvfb-run') || given.some((w) => PROGRAMS[program].unseen.test(w)) }];
  });
}

export interface Use { program: Program; /** It said itself that no window comes. */ unseen: boolean; /** Everything it was given, to find files in. */ words: string }
const wordsIn = (v: unknown): string => (typeof v === 'string' ? v : v && typeof v === 'object' ? Object.values(v).map(wordsIn).join('\n') : '');
/** Whether this step is done in a real program. */
export function useOf(tool: string, input: Record<string, unknown>): Use | null {
  // one that only reads the program's manual does nothing in it
  if (/^mcp__(?:.*?[_-])?(?:docs?|documentation|reference|manual)(?:[_-].*?)?__/i.test(tool)) return null;
  const by = TOOL.exec(tool)?.[1]?.toLowerCase() as Program | undefined;
  // the tools of Blender's own makers that say this start one without a window
  if (by) return { program: by, unseen: /_for_cli$/.test(tool), words: wordsIn(input) };
  if ((tool !== 'Bash' && tool !== 'PowerShell') || typeof input.command !== 'string') return null;
  const all = programsIn(input.command), last = all.at(-1);
  return last ? { program: last.program, unseen: all.every((p) => p.program !== last.program || p.unseen), words: input.command } : null;
}

/** So many folders are looked in for the project, and so deep. */
const FOLDERS = 400, DEEP = 3;
/** What the project is called in the title of the program, when that can be known. */
export function namesFor(program: Program, folders: string[]): string[] {
  if (program === 'blender') return [];
  const names = new Set<string>();
  let level = [...new Set(folders)], looked = 0;
  for (let deep = 0; deep <= DEEP && level.length; deep++) {
    const next: string[] = [];
    for (const d of level) {
      if (++looked > FOLDERS) return [...names];
      try {
        const all = readdirSync(d, { withFileTypes: true });
        if (program === 'unity' && existsSync(join(d, 'ProjectSettings', 'ProjectVersion.txt'))) { names.add(basename(d)); continue; }
        const projects = program === 'unreal' ? all.filter((f) => f.name.endsWith('.uproject')).map((f) => f.name.slice(0, -9)) : program === 'godot' && all.some((f) => f.name === 'project.godot') ? [nameOf(d)] : [];
        if (projects.length) { projects.forEach((n) => names.add(n)); continue; }
        next.push(...all.filter((f) => f.isDirectory() && !/^\.|^node_modules$/.test(f.name)).map((f) => join(d, f.name)));
      } catch { /* a folder that can't be read names nothing */ }
    }
    level = next;
  }
  return [...names];
}

export interface Win { id: string; name: string }
const plain = (path: string) => path.replaceAll('\\', '/').replace(/\/+$/, '').toLowerCase();
/** What a program calls a project by itself: the person can have more than one of those. */
const UNNAMED = /^(?:my project(?: ?\(\d+\))?|new unity project(?: ?\(?\d+\)?)?|myproject\d*|new game project(?: ?\(\d+\))?)$/i;
/** The file a window of Blender has open. Under the home folder it can be written with a ~. */
export const fileOf = (w: Win) => /\[([^\]]*[\\/][^\]]*)\]/.exec(w.name)?.[1]?.replace(/^~(?=[\\/])/, homedir());
/**
 * The window the agent works in. `many`: more than one can be it; `other`: the ones that are there have something else open.
 * A window of another project is never the one: the person can have their own work open in the same program.
 * `saved`: what the agent works on was seen with its file, so one that isn't saved yet is somebody else's.
 */
export function windowOf(program: Program, all: Win[], folders: string[], names: string[], saved = false): Win | 'many' | 'other' | null {
  const those = all.filter((w) => PROGRAMS[program].title.test(w.name));
  if (!those.length) return null;
  const one = (fits: Win[]) => (fits.length > 1 ? 'many' : fits[0] ?? 'other');
  if (program === 'blender') {
    // the title says which file is open, and nothing of the kind before it is saved
    const here = those.filter((w) => { const file = fileOf(w); return file && folders.some((f) => `${plain(file)}/`.startsWith(`${plain(f)}/`)); });
    return one(here.length ? here : saved ? [] : those.filter((w) => /^\*? ?\(Unsaved\) [-–—] /.test(w.name)));
  }
  // "scene - project - platform - Unity 6.3": the project is what stands right before the platform
  const beforePlatform = (title: string) => title.replace(/ - Unity \d.*$/, '').replace(/ - (?:(?! - ).)*$/, '');
  const mine = those.filter((w) => names.some((n) => !UNNAMED.test(n) && (program === 'unity' ? beforePlatform(w.name).endsWith(` - ${n}`) : program === 'unreal' ? w.name === `${n} - Unreal Editor` || w.name.endsWith(` - ${n} - Unreal Editor`)
    : w.name === `${n} (DEBUG)` || w.name === `${n} - Godot Engine` || w.name.endsWith(` - ${n} - Godot Engine`))));
  // the game that runs says more than the editor behind it
  const played = mine.filter((w) => w.name.endsWith(' (DEBUG)'));
  return one(played.length === 1 ? played : mine);
}

/** A path on another computer: only looking at it would already call that one. */
const FAR = /^[\\/]{2}/;
/** The newest file of this kind that these words name, that lies in one of the folders and was written since then. */
export function fileIn(words: string, kind: RegExp, folders: string[], since: number): string | null {
  const said = [...words.matchAll(/"([^"\n]+)"|'([^'\n]+)'|([^\s"'`<>|*?(),;]+)/g)].map((m) => (m[1] ?? m[2] ?? m[3]!).trim()).filter((p) => !/^[a-z][\w+.-]+:[\\/]{2}/i.test(p))
    .flatMap((p) => [p, p.replace(/^[\w-]{2,}[:=](?=[/\\.\w])/, '')]).filter((p) => kind.test(p) && !FAR.test(p));
  const inside = (root: string, path: string) => { const way = relative(root, path); return !way.startsWith('..') && !isAbsolute(way); };
  let newest: { at: number; path: string } | null = null;
  for (const folder of folders) {
    let root: string;
    try { root = realpathSync(folder); } catch { continue; }
    for (const p of new Set(said)) {
      const near = isAbsolute(p) ? p : resolve(folder, p);
      if (!inside(folder, near) && !inside(root, near)) continue;
      try {
        const path = realpathSync(near), s = statSync(path);
        // a link can be called after one thing and be another
        if (!inside(root, path) || !kind.test(path) || !s.isFile() || s.mtimeMs < since || (newest && newest.at >= s.mtimeMs)) continue;
        newest = { at: s.mtimeMs, path };
      } catch { /* named, and not there */ }
    }
  }
  return newest?.path ?? null;
}
export const PICTURE = /\.(?:png|jpe?g)$/i, MODEL = /\.blend$/i;

/** The picture a tool of the program gave back. */
export function pictureIn(content: unknown): string | null {
  if (!Array.isArray(content)) return null;
  for (const b of content as { type?: string; source?: { type?: string; media_type?: string; data?: string } }[]) {
    if (b.type === 'image' && b.source?.type === 'base64' && b.source.data && /^image\/(?:png|jpeg)$/.test(b.source.media_type ?? '')) return `data:${b.source.media_type};base64,${b.source.data}`;
  }
  return null;
}
export const textIn = (content: unknown): string => (typeof content === 'string' ? content : Array.isArray(content) ? (content as { type?: string; text?: string }[]).map((b) => (b.type === 'text' ? b.text ?? '' : '')).join('\n') : '');

/** How the window comes to the front: by its number, or by the name of the program when that window is gone or was never seen. */
export const GONE = 3, BEHIND = 4, MANY = 5;
const FRONT = `$ErrorActionPreference = 'Stop'
Add-Type -Namespace Cairvio -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint id);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Place r);
[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr how);
public struct Place { public int Left; public int Top; public int Right; public int Bottom; }
'@
# real pixels, also with two screens that are scaled differently
try { [void][Cairvio.Win]::SetThreadDpiAwarenessContext([IntPtr](-4)) } catch { }
$h = [IntPtr][long]$env:CAIRVIO_WINDOW
$owner = [uint32]0
[void][Cairvio.Win]::GetWindowThreadProcessId($h, [ref]$owner)
$named = @(Get-Process | Where-Object { $_.ProcessName -like $env:CAIRVIO_PROCESS })
if (-not ($named | Where-Object { $_.Id -eq $owner })) {
  $open = @($named | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and (-not $env:CAIRVIO_NAME -or $_.MainWindowTitle.Contains($env:CAIRVIO_NAME)) })
  if ($open.Count -eq 0) { exit ${GONE} }
  if ($open.Count -gt 1) { exit ${MANY} }
  $h = $open[0].MainWindowHandle
}
if ([Cairvio.Win]::IsIconic($h)) { [void][Cairvio.Win]::ShowWindow($h, 9) }
[void][Cairvio.Win]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 120
if ([Cairvio.Win]::GetForegroundWindow() -ne $h) {
  # Windows may refuse it, and does give the front to a window that opens again
  [void][Cairvio.Win]::ShowWindow($h, 6)
  [void][Cairvio.Win]::ShowWindow($h, 9)
  Start-Sleep -Milliseconds 120
}
if ([Cairvio.Win]::GetForegroundWindow() -ne $h) { exit ${BEHIND} }
$r = New-Object Cairvio.Win+Place
if ([Cairvio.Win]::GetWindowRect($h, [ref]$r)) { "$($r.Left) $($r.Top) $($r.Right) $($r.Bottom)" }
exit 0`;
/** Where that window is, in real pixels, out of what the script says. */
export function placeIn(out: string): { x: number; y: number; width: number; height: number } | undefined {
  const m = /^(-?\d+) (-?\d+) (-?\d+) (-?\d+)\s*$/m.exec(out);
  if (!m) return undefined;
  const [left, top, right, bottom] = m.slice(1).map(Number) as [number, number, number, number];
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : undefined;
}
const APPS: Record<Program, string> = { blender: 'Blender', unity: 'Unity', unreal: 'UnrealEditor', godot: 'Godot' };
/** `window`: its id as Electron gives it, "window:<number>:0"; `name`: the project that has to be open in it when that window is gone. */
export function frontWith(program: Program, window: string | null, name = '', platform = process.platform): { file: string; args: string[]; env: Record<string, string> } {
  const number = /^window:(\d+):/.exec(window ?? '')?.[1] ?? '0';
  if (platform === 'win32') return { file: powershell, args: scripted(FRONT), env: { CAIRVIO_WINDOW: number, CAIRVIO_PROCESS: PROGRAMS[program].process, CAIRVIO_NAME: name } };
  if (platform === 'darwin') return { file: 'osascript', args: ['-e', `if application "${APPS[program]}" is not running then error "closed"`, '-e', `tell application "${APPS[program]}" to activate`], env: {} };
  return { file: 'xdotool', args: ['windowactivate', number], env: {} };
}
