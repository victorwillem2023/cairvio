import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hueOf, HUES, letters } from '../shared/hues';
import { rolesNow, type Team } from '../shared/roles';
import type { Plugin, SessionInfo, WhoEntry } from '../shared/types';

/** A rectangle in screen or DIP coordinates. */
export interface Rect { x: number; y: number; width: number; height: number }

/** A foreground OS window reported by the platform probe. */
export interface ForegroundWindow {
  pid: number;
  processName: string;
  title: string;
  bounds: Rect;
  minimized: boolean;
}

/** One dependency declared in a plugin's metadata. */
export interface PluginNeedMeta {
  name?: string;
  programs?: readonly string[];
  places?: readonly string[];
}

/** Minimal plugin metadata used to derive matchable external programs. */
export interface PluginMeta {
  name: string;
  title?: string;
  state?: 'on' | 'off' | 'changed';
  page?: string;
  needs?: readonly (string | PluginNeedMeta)[];
  extensions?: Record<string, unknown>;
}

/** A matchable external desktop program derived dynamically from a plugin. */
export interface ExternalApp {
  id: string;
  title: string;
  processes: string[];
  titles: string[];
}

/** Options when matching a foreground OS window against external apps. */
export interface MatchOpts {
  ownPid?: number;
  ownPids?: readonly number[];
  godotAtopOpen?: boolean;
}

/** Width of the floating overlay when expanded and when folded to faces only. */
export const OVERLAY_WIDE = 214;
export const OVERLAY_FOLDED = 74;
const MARGIN_RIGHT = 14;
const MARGIN_TOP = 48;
const MARGIN_BOTTOM = 16;
/** Generic runtimes and wrappers where the window title identifies the actual external program. */
const GENERIC_PROCS = new Set(['java', 'javaw', 'python', 'pythonw', 'python3', 'electron', 'node', 'dotnet', 'mono', 'wine', 'wine64', 'cmd', 'powershell', 'pwsh', 'sh', 'bash', 'zsh', 'ruby', 'perl', 'lua']);
/** Common executable suffixes appended to a program's process name. */
const PROC_SUFFIX = /^(?:editor|studio|engine|authoring|desktop|app|client|gui|bin|64|32)$/;

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
const compact = (s: string) => norm(s).replace(/[^a-z0-9]/g, '');
const words = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
const stripExt = (s: string) => s.replace(/\.(?:exe|app|cmd|bat|bin|sh)$/i, '');
const prettyName = (id: string) => id.split(/[-_.\s]+/).filter(Boolean).map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ');

/** Extracts executable stems from installation paths such as "/Applications/Blender.app" or ".../godot.exe". */
function stemsFromPlaces(places: readonly string[] | undefined): string[] {
  const out: string[] = [];
  for (const raw of places ?? []) {
    const clean = raw.replaceAll('\\', '/').replace(/\/+$/, '');
    const tail = clean.split('/').at(-1) ?? '';
    if (!/\.(?:exe|app|cmd|bat)$/i.test(tail)) continue;
    const stem = norm(stripExt(tail));
    if (stem.length >= 2) out.push(stem);
  }
  return out;
}

/** Whether a plugin's declared need refers to the plugin's own external program rather than a helper runtime. */
function needMatchesPlugin(need: PluginNeedMeta, id: string, title: string): boolean {
  const idC = compact(id), titleC = compact(title);
  const idWords = new Set([...words(id), ...words(title), ...(idC.length >= 3 ? [idC] : []), ...(titleC.length >= 3 ? [titleC] : [])]);
  const pieces = [need.name ?? '', ...(need.programs ?? []), ...stemsFromPlaces(need.places)];
  for (const piece of pieces) {
    const clean = stripExt(piece), c = compact(clean);
    if (c.length < 2) continue;
    if (c === idC || c === titleC) return true;
    if (words(clean).some((w) => idWords.has(w))) return true;
  }
  return false;
}

/** Normalizes a plugin's raw manifest extension data into its title and declared needs. */
function metaFromPlugin(p: PluginMeta): { title: string; needs: PluginNeedMeta[] } {
  const ext = p.extensions?.['com.cairvio'] as { title?: unknown; needs?: unknown } | undefined;
  const title = (typeof p.title === 'string' && p.title.trim()) || (typeof ext?.title === 'string' && ext.title.trim()) || prettyName(p.name);
  const rawNeeds = p.needs ?? (Array.isArray(ext?.needs) ? ext.needs as (string | PluginNeedMeta)[] : []);
  const needs: PluginNeedMeta[] = rawNeeds.map((n) => (typeof n === 'string' ? { name: n, programs: [n] } : n));
  return { title, needs };
}

/** Extracts matchable external programs dynamically from enabled project plugins and their metadata. */
export function externalAppsOf(plugins: readonly PluginMeta[]): ExternalApp[] {
  const seen = new Set<string>(), out: ExternalApp[] = [];
  for (const p of plugins) {
    if (!p.name || (p.state !== undefined && p.state !== 'on')) continue;
    const id = norm(p.name);
    if (!id || seen.has(id)) continue;
    const { title, needs } = metaFromPlugin(p);
    const matched = needs.filter((n) => needMatchesPlugin(n, p.name, title));
    if (!matched.length) continue;
    const procs = new Set<string>(), titles = new Set<string>();
    const addProc = (v: string) => { const n = norm(stripExt(v)); if (n.length >= 2) procs.add(n); };
    const addTitle = (v: string) => { const n = norm(v); if (n.length >= 2) titles.add(n); };
    addProc(p.name);
    addTitle(title);
    if (norm(title) !== id) addProc(title);
    for (const n of matched) {
      if (n.name) { addTitle(n.name); addProc(n.name); }
      for (const prog of n.programs ?? []) addProc(prog);
      for (const stem of stemsFromPlaces(n.places)) addProc(stem);
    }
    seen.add(id);
    out.push({ id, title, processes: [...procs], titles: [...titles] });
  }
  return out;
}

/** Loads full plugin.json metadata for enabled plugins from their installed folder or templates fallback. */
export function loadPluginMetas(plugins: readonly Plugin[], templatesDir?: string): PluginMeta[] {
  const out: PluginMeta[] = [];
  for (const p of plugins) {
    if (p.state !== 'on') continue;
    const candidates = [...(p.dir ? [join(p.dir, 'plugin.json')] : []), ...(templatesDir ? [join(templatesDir, p.name, 'plugin.json')] : [])];
    let manifest: Record<string, unknown> | null = null;
    for (const file of candidates) {
      try { manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>; break; } catch { /* try next */ }
    }
    out.push({
      name: p.name, state: p.state, ...(p.page ? { page: p.page } : {}),
      ...(manifest?.extensions && typeof manifest.extensions === 'object' ? { extensions: manifest.extensions as Record<string, unknown> } : {}),
    });
  }
  return out;
}

/** Whether a process name belongs to an extracted external program token. */
function procMatches(procRaw: string, app: ExternalApp): boolean {
  const proc = norm(stripExt(procRaw)), procC = compact(proc);
  if (!proc) return false;
  for (const p of app.processes) {
    const pC = compact(p);
    if (proc === p || (pC.length >= 2 && procC === pC)) return true;
    if (p.length >= 3 && proc.startsWith(p)) {
      const next = proc[p.length];
      if (!next || /[\s._\-\d]/.test(next)) return true;
    }
    if (pC.length >= 4 && procC.startsWith(pC) && PROC_SUFFIX.test(procC.slice(pC.length))) return true;
  }
  return false;
}

/** Whether a window title's trailing app segment matches the external program (only for unknown or generic runtime wrappers). */
function titleMatches(titleRaw: string, procRaw: string, app: ExternalApp): boolean {
  const proc = norm(stripExt(procRaw));
  if (proc && !GENERIC_PROCS.has(proc)) return false;
  const parts = titleRaw.split(/\s+[-–—]\s+/).map(norm).filter(Boolean);
  const tail = parts.at(-1);
  if (!tail) return false;
  for (const t of app.titles) {
    if (tail === t) return true;
    if (t.length >= 3 && tail.startsWith(t)) {
      const rest = tail.slice(t.length);
      if (/^[\s(\[]/.test(rest) && /^[\s(\[]*(?:v?\d|editor|studio|engine|pro|free|beta|alpha|demo)/i.test(rest)) return true;
    }
  }
  return false;
}

const isGodot = (app: ExternalApp) => app.id === 'godot' || app.processes.includes('godot');

/** Matches a foreground OS window against the project's external apps, ignoring Cairvio itself, minimized windows, and Godot when atop is open. */
export function matchExternalWindow(win: ForegroundWindow | null, apps: readonly ExternalApp[], opts: MatchOpts = {}): ExternalApp | null {
  if (!win || win.minimized || win.bounds.width <= 0 || win.bounds.height <= 0) return null;
  if (opts.ownPid && win.pid === opts.ownPid) return null;
  if (opts.ownPids?.includes(win.pid)) return null;
  const candidates = apps.filter((a) => !(opts.godotAtopOpen && isGodot(a)));
  return candidates.find((a) => procMatches(win.processName, a)) ?? candidates.find((a) => titleMatches(win.title, win.processName, a)) ?? null;
}

/** Computes docked right-edge DIP bounds for the floating Working together overlay inside an external window. */
export function overlayBounds(winBounds: Rect, folded: boolean, height: number): Rect {
  const wantW = folded ? OVERLAY_FOLDED : OVERLAY_WIDE;
  const width = Math.round(Math.max(1, Math.min(wantW, winBounds.width > 64 ? winBounds.width - 16 : winBounds.width)));
  const rawX = winBounds.x + winBounds.width - width - MARGIN_RIGHT;
  const x = Math.round(Math.max(winBounds.x, Math.min(rawX, winBounds.x + winBounds.width - width)));
  const top = winBounds.height > 140 ? MARGIN_TOP : Math.max(0, Math.round(winBounds.height * 0.1));
  const bottom = winBounds.height > 140 ? MARGIN_BOTTOM : 4;
  const availH = Math.max(1, winBounds.height - top - bottom);
  const clampedH = Math.min(Math.max(64, height), availH);
  const h = Math.round(Math.max(Math.min(64, winBounds.height), clampedH));
  const y = Math.round(Math.max(winBounds.y, Math.min(winBounds.y + top, winBounds.y + winBounds.height - h)));
  return { x, y, width, height: h };
}

/** Builds the live Working together roster shown on top of an external program. */
export function externalRoster({ appTitle, team, game, sessions }: { appTitle: string; team: Team; game: boolean; sessions: readonly SessionInfo[] }): WhoEntry[] {
  const roles = rolesNow(game, team), names = roles.map((r) => r.name);
  const talks = sessions
    .filter((s) => !s.closed && (s.state === 'working' || s.state === 'needs-you'))
    .map((s): WhoEntry => ({
      kind: 'session', id: s.id, name: s.title, face: '…', hue: '#9a9aa6',
      is: s.state === 'working' ? 'busy' : 'asks',
      says: s.state === 'working' ? 'At work in its own talk' : 'Waits for you',
    }));
  const agents = roles.map((r): WhoEntry => ({
    kind: 'agent', id: r.id, name: r.name, face: letters(r.name, names), hue: hueOf(r.id, team),
    is: '', says: 'Ready when you call',
  }));
  return [{ kind: 'you', id: 'you', name: 'You', face: 'Y', hue: HUES.you, is: 'you', says: `In ${appTitle}` }, ...talks, ...agents];
}
