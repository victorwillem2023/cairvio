import { matchExternalWindow, overlayBounds, type ExternalApp, type ForegroundWindow, type Rect } from './ext-apps';
import { watchForegroundWindow } from './ext-windows';
import type { ExternalWho, WhoEntry } from '../shared/types';

/** Minimal window interface for the floating overlay so lifecycle tests need no real GUI window. */
export interface OverlayWin {
  setBounds(rect: Rect): void;
  showInactive(): void;
  hide(): void;
  isVisible(): boolean;
  isFocused(): boolean;
  isDestroyed(): boolean;
  send(channel: string, data: unknown): void;
  destroy(): void;
}

/** Injectable dependencies for ExternalOverlayController. */
export interface OverlayDeps {
  demo: boolean;
  enabled: () => boolean;
  project: () => string | null;
  apps: (project: string) => Promise<ExternalApp[]>;
  godotAtopOpen: (project: string) => boolean;
  roster: (project: string, appTitle: string) => Promise<WhoEntry[]> | WhoEntry[];
  createWindow: () => Promise<OverlayWin>;
  watch?: (onWindow: (win: ForegroundWindow | null) => void, intervalMs: number) => () => void;
  probe?: () => Promise<ForegroundWindow | null>;
  toDips?: (r: Rect) => Rect;
  ownPid?: number;
  intervalMs?: number;
  onCall: (project: string, role: string) => void;
  onSession: (sessionId: string) => void;
}

const sameRect = (a: Rect | null, b: Rect) => Boolean(a && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);
const CACHE_MS = 60_000;

/** Coordinates foreground window watching, matching, positioning, and click routing for the floating Working together card. */
export class ExternalOverlayController {
  private win: OverlayWin | null = null;
  private creating: Promise<OverlayWin> | null = null;
  private stopWatch: (() => void) | null = null;
  private folded = false;
  private tall = 260;
  private shut = false;
  private busy = false;
  private gen = 0;
  private active: { project: string; app: ExternalApp; winBounds: Rect } | null = null;
  private lastBounds: Rect | null = null;
  private lastSent = '';
  private appCache: { project: string; at: number; list: ExternalApp[] } | null = null;

  constructor(private readonly deps: OverlayDeps) {}

  /** Starts watching foreground windows when enabled and not in practice mode. */
  start(): void {
    if (this.shut || this.deps.demo || !this.deps.enabled() || this.stopWatch) return;
    const ms = this.deps.intervalMs ?? 750;
    if (this.deps.watch) {
      this.stopWatch = this.deps.watch((w) => { void this.handleWindow(w); }, ms);
      return;
    }
    if (this.deps.probe) {
      const tick = () => { void this.pollOnce(); };
      const timer = setInterval(tick, ms);
      timer.unref?.();
      this.stopWatch = () => clearInterval(timer);
      return;
    }
    this.stopWatch = watchForegroundWindow((w) => { void this.handleWindow(w); }, { intervalMs: ms });
  }

  /** Stops watching and hides the floating window. */
  stop(): void {
    this.gen++;
    this.stopWatch?.();
    this.stopWatch = null;
    this.active = null;
    this.hide();
  }

  /** Runs a single probe tick (useful for deterministic tests). */
  async pollOnce(): Promise<void> {
    if (this.shut || this.deps.demo || !this.deps.enabled() || !this.deps.probe) return;
    await this.handleWindow(await this.deps.probe().catch(() => null));
  }

  /** Applies a toggle change from Settings immediately. */
  setEnabled(on: boolean): void {
    if (on) this.start(); else this.stop();
  }

  /** Updates the open project and clears cached apps. */
  setProject(project: string | null): void {
    const changed = this.appCache?.project !== project;
    if (changed) this.appCache = null;
    if (!project || changed || (this.active && this.active.project !== project)) {
      this.gen++;
      this.active = null;
      this.hide();
    }
  }

  /** Drops cached external apps so plugin changes take effect on the next tick. */
  refreshApps(): void { this.appCache = null; }

  /** Switches between expanded and faces-only overlay width. */
  fold(next: boolean): void {
    this.folded = Boolean(next);
    if (!this.active) return;
    void this.syncWindow(this.active.project, this.active.app, this.active.winBounds, this.gen);
  }

  /** Adjusts the overlay height to match its rendered card. */
  setTall(px: number): void {
    const next = Math.max(64, Math.min(520, Math.round(Number(px)) || 260));
    if (next === this.tall) return;
    this.tall = next;
    if (!this.active || !this.win || this.win.isDestroyed()) return;
    const bounds = overlayBounds(this.active.winBounds, this.folded, this.tall);
    if (!sameRect(this.lastBounds, bounds)) { this.lastBounds = bounds; this.win.setBounds(bounds); }
  }

  /** Handles clicking an agent row in the floating overlay. */
  clickCall(role: string): void {
    const project = this.active?.project ?? this.deps.project();
    this.gen++;
    this.active = null;
    this.hide();
    if (project && role) this.deps.onCall(project, role);
  }

  /** Handles clicking an active session row in the floating overlay. */
  clickSession(id: string): void {
    this.gen++;
    this.active = null;
    this.hide();
    if (id) this.deps.onSession(id);
  }

  /** Permanently shuts down watchers and destroys the floating window. */
  close(): void {
    if (this.shut) return;
    this.shut = true;
    this.stop();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }

  /** Evaluates one foreground window snapshot and shows, updates, or hides the overlay. */
  async handleWindow(win: ForegroundWindow | null): Promise<void> {
    if (this.busy || this.shut) return;
    this.busy = true;
    const gen = this.gen;
    try {
      if (this.deps.demo || !this.deps.enabled()) { this.active = null; this.hide(); return; }
      const ownPid = this.deps.ownPid ?? process.pid;
      if (win && win.pid === ownPid && this.win && !this.win.isDestroyed() && this.win.isFocused() && this.active) {
        await this.syncWindow(this.active.project, this.active.app, this.active.winBounds, gen);
        return;
      }
      if (!win || win.minimized || win.bounds.width <= 0 || win.bounds.height <= 0 || win.pid === ownPid) {
        this.active = null;
        this.hide();
        return;
      }
      const project = this.deps.project();
      if (!project) { this.active = null; this.hide(); return; }
      const apps = await this.appsFor(project);
      if (this.stale(gen)) return;
      if (!apps.length) { this.active = null; this.hide(); return; }
      const matched = matchExternalWindow(win, apps, { ownPid, godotAtopOpen: this.deps.godotAtopOpen(project) });
      if (!matched) { this.active = null; this.hide(); return; }
      const toDips = this.deps.toDips ?? ((r: Rect) => r);
      const dipBounds = toDips(win.bounds);
      this.active = { project, app: matched, winBounds: dipBounds };
      await this.syncWindow(project, matched, dipBounds, gen);
    } finally { this.busy = false; }
  }

  private stale(gen: number): boolean {
    return this.shut || gen !== this.gen || !this.deps.enabled();
  }

  private async appsFor(project: string): Promise<ExternalApp[]> {
    const now = Date.now();
    if (this.appCache && this.appCache.project === project && now - this.appCache.at < CACHE_MS) return this.appCache.list;
    const list = await this.deps.apps(project).catch(() => []);
    this.appCache = { project, at: now, list };
    return list;
  }

  private async ensureWin(): Promise<OverlayWin | null> {
    if (this.shut) return null;
    if (this.win && !this.win.isDestroyed()) return this.win;
    this.creating ??= this.deps.createWindow().finally(() => { this.creating = null; });
    const w = await this.creating;
    if (this.shut) { if (!w.isDestroyed()) w.destroy(); return null; }
    this.win = w;
    this.lastSent = '';
    this.lastBounds = null;
    return w;
  }

  private async syncWindow(project: string, app: ExternalApp, winBounds: Rect, gen: number): Promise<void> {
    const w = await this.ensureWin();
    if (this.stale(gen) || !w || w.isDestroyed()) return;
    const entries = await this.deps.roster(project, app.title);
    if (this.stale(gen) || w.isDestroyed()) return;
    const payload: ExternalWho = { app: app.title, folded: this.folded, entries };
    const serialized = JSON.stringify(payload);
    if (serialized !== this.lastSent) { this.lastSent = serialized; w.send('who', payload); }
    const bounds = overlayBounds(winBounds, this.folded, this.tall);
    if (!sameRect(this.lastBounds, bounds)) { this.lastBounds = bounds; w.setBounds(bounds); }
    if (!w.isVisible()) w.showInactive();
  }

  private hide(): void {
    this.lastBounds = null;
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) this.win.hide();
  }
}

/** Creates an injectable ExternalOverlayController instance. */
export const createExternalOverlay = (deps: OverlayDeps) => new ExternalOverlayController(deps);
