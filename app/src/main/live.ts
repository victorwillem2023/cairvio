import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { session, shell, WebContentsView, type BrowserWindow } from 'electron';
import { localAddress } from '../engine/live';
import type { AppState, Place, Pointed } from '../shared/types';
import { partsAt, pick, type Picked } from './pick';

const WORLD = 1207;
const MAX_ERRORS = 20;

/** The part of the picture around what was clicked, wide enough to recognise the place. */
function around(box: Record<string, number>, zoom: number, size: { width: number; height: number }): Electron.Rectangle {
  const at = (k: string) => (box[k] ?? 0) * zoom;
  const width = Math.round(Math.min(size.width, Math.max(at('width') + 60, 300)));
  const height = Math.round(Math.min(size.height, width * 0.6));
  const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(v, max)));
  return { x: clamp(at('left') + at('width') / 2 - width / 2, size.width - width), y: clamp(at('top') + at('height') / 2 - height / 2, size.height - height), width, height };
}

export interface PointedAt extends Pointed { files: string[] }

/**
 * The app that was just built, running inside the window. It is a page of its own: it can't reach this program, it keeps its own
 * sign-in per project, and a link that leads off this computer opens in the person's browser.
 */
export class LiveApp {
  private view: WebContentsView | null = null;
  private url = '';
  private errors: string[] = [];
  private pointing = false;
  private place: Place | null = null;
  private covered = false;
  private notes = '';

  constructor(private readonly win: BrowserWindow, private readonly tell: (s: AppState) => void) {}

  /** `notes`: the session's own folder for what the person points at. */
  async open(url: string, project: string, notes: string) {
    this.close();
    this.notes = notes;
    const partition = `persist:app-${createHash('sha256').update(project).digest('hex').slice(0, 16)}`;
    const own = session.fromPartition(partition);
    own.setPermissionRequestHandler((_w, permission, allow) => allow(permission === 'geolocation' || permission === 'fullscreen' || permission === 'clipboard-sanitized-write'));
    const view = new WebContentsView({ webPreferences: { partition, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    this.view = view;
    this.url = url;
    const page = view.webContents;
    const stay = (e: { preventDefault: () => void }, to: string) => {
      if (localAddress(to)) return;
      e.preventDefault();
      if (/^https:\/\//.test(to)) void shell.openExternal(to);
    };
    page.on('will-navigate', (e) => stay(e, e.url));
    page.on('will-redirect', (e) => { if (e.isMainFrame) stay(e, e.url); });
    page.setWindowOpenHandler(({ url: to }) => {
      if (localAddress(to)) void page.loadURL(to);
      else if (/^https:\/\//.test(to)) void shell.openExternal(to);
      return { action: 'deny' };
    });
    page.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { this.errors = []; this.pointing = false; this.news(); } });
    page.on('console-message', (e) => { if (e.level === 'error') this.fault(e.message); });
    page.on('did-fail-load', (_e, code, why, _to, main) => { if (main && code !== -3) this.fault(`The page did not load: ${why}`); });
    page.on('render-process-gone', (_e, d) => this.fault(`The page stopped: ${d.reason}`));
    for (const n of ['did-navigate', 'did-navigate-in-page', 'did-stop-loading', 'did-start-loading'] as const) page.on(n as 'did-navigate', () => { this.lay(); this.news(); });
    this.win.contentView.addChildView(view);
    this.lay();
    await page.loadURL(url).catch(() => undefined);
  }

  close() {
    const { view } = this;
    this.view = null;
    this.errors = [];
    this.pointing = false;
    if (!view) return;
    if (!this.win.isDestroyed()) this.win.contentView.removeChildView(view);
    view.webContents.close();
  }

  /** Where the window left room for it. */
  put(place: Place | null) { this.place = place; this.lay(); }
  /** A picture or a menu of the window lies over the app: a page is always drawn on top, so it steps aside. */
  cover(on: boolean) { this.covered = on; this.lay(); }

  private lay() {
    const { view, place } = this;
    if (!view) return;
    view.setVisible(Boolean(place) && !this.covered);
    if (!place) return;
    view.setBounds({ x: Math.round(place.x), y: Math.round(place.y), width: Math.round(place.width), height: Math.round(place.height) });
    view.setBorderRadius(place.phone ? 18 : 0);
    // A narrow pane still shows the wide screen, only smaller, so it looks as it does in a browser.
    view.webContents.setZoomFactor(Math.max(0.25, Math.min(1, place.width / (place.phone ? 390 : 1280))));
  }

  back() { this.view?.webContents.navigationHistory.goBack(); }
  reload() { this.view?.webContents.reload(); }

  private fault(text: string) {
    const line = text.slice(0, 1000);
    if (this.errors.includes(line) || this.errors.length >= MAX_ERRORS) return;
    this.errors.push(line);
    this.news();
  }

  private news() {
    const page = this.view?.webContents;
    if (!page || page.isDestroyed()) return;
    this.tell({ url: page.getURL() || this.url, loading: page.isLoading(), canBack: page.navigationHistory.canGoBack(), errors: this.errors.length, pointing: this.pointing });
  }

  /** The person clicks something in the app. Null when they stop, or when the page goes away. */
  async point(): Promise<PointedAt | null> {
    const page = this.view?.webContents;
    if (!page) return null;
    if (this.pointing) { await this.run('window.cairvioPick?.stop()'); return null; }
    this.pointing = true;
    this.news();
    page.focus();
    let leave = () => undefined as void;
    const gone = new Promise<null>((r) => { leave = () => r(null); });
    // a frame inside the page, or a page that only changes its address, leaves the picking in place
    const away = (e: { isMainFrame: boolean; isSameDocument: boolean }) => { if (e.isMainFrame && !e.isSameDocument) leave(); };
    page.on('did-start-navigation', away);
    page.on('destroyed', leave);
    try {
      const picked = await Promise.race([this.run<Picked | null>(`(${pick.toString()})()`), gone]);
      if (!picked) return null;
      const parts = await page.executeJavaScript(`(${partsAt.toString()})(${picked.x}, ${picked.y})`).catch(() => []) as string[];
      const shot = await page.capturePage();
      await this.run('window.cairvioPick?.clear()');
      const { x: _x, y: _y, ...about } = picked;
      return await this.note(picked.label, { page: page.getURL(), ...(parts.length ? { reactParts: parts } : {}), ...about }, shot, around(picked.box, page.getZoomFactor(), shot.getSize()));
    } catch { return null; } finally {
      page.off('did-start-navigation', away);
      page.off('destroyed', leave);
      this.pointing = false;
      this.news();
    }
  }

  /** The page's own errors, to hand to the agent. */
  async faults(): Promise<PointedAt | null> {
    if (!this.view || !this.errors.length) return null;
    const n = this.errors.length;
    return this.note(n === 1 ? '1 error on the page' : `${n} errors on the page`, { page: this.view.webContents.getURL(), errors: this.errors }, null);
  }

  private async note(label: string, about: unknown, shot: Electron.NativeImage | null, part?: Electron.Rectangle): Promise<PointedAt> {
    const id = randomUUID();
    await mkdir(this.notes, { recursive: true });
    const file = join(this.notes, `${id.slice(0, 8)}.json`);
    await writeFile(file, JSON.stringify(about, null, 2));
    if (!shot || shot.isEmpty()) return { id, label, files: [file] };
    const png = file.replace(/json$/, 'png');
    const { width } = shot.getSize();
    await writeFile(png, (width > 1400 ? shot.resize({ width: 1400 }) : shot).toPNG());
    return { id, label, picture: (part ? shot.crop(part) : shot).resize({ width: 360 }).toDataURL(), files: [file, png] };
  }

  private run<T>(code: string): Promise<T> {
    return this.view!.webContents.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]) as Promise<T>;
  }
}
