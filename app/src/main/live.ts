import { createHash, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { nativeImage, session, shell, WebContentsView, type BrowserWindow, type WebContents } from 'electron';
import { HOT, isHot, type OpenPage } from '../engine/fresh';
import { localAddress } from '../engine/live';
import { stillOf, type Screen } from '../engine/screen';
import { screenOf } from './snapshot';
import type { AppState, Inside, Place, Pointed, TryRun, TryTest } from '../shared/types';
import { BARS } from './bars';
import { drive } from './drive';
import { bare } from '../engine/wardrobe';
import { insideNote, lookInside, pressInside, readInside } from '../engine/inside';
import { eyes, partsAt, pick, type Picked } from './pick';
import { sketch, sketched, type Drew, type Mark, type Step } from './sketch';
import { TRAIL } from './trail';

const WORLD = 1207;
const MAX_ERRORS = 20;
/** What a copy of a screen may bring along. */
const MOST_FILES = 80, MOST_BYTES = 5 << 20;

/** What Vite lays over a page that doesn't build, for when its error came before this one listened. */
export const OVERLAY = `(document.querySelector('vite-error-overlay')?.shadowRoot?.querySelector('.message')?.textContent ?? '').trim()`;

/** What an app may have without asking, and nothing else. */
export const asksFew = (own: Electron.Session) => own.setPermissionRequestHandler((_w, permission, allow) => allow(permission === 'geolocation' || permission === 'fullscreen' || permission === 'clipboard-sanitized-write'));

/** Where an app of this project (or one session's isolated preview) keeps its sign-in and cookies. */
export const placeOf = (project: string, sessionId?: string) => {
  const hash = createHash('sha256').update(project).digest('hex').slice(0, 16);
  const safe = sessionId ? sessionId.replace(/[^a-zA-Z0-9_-]/g, '') : '';
  return safe ? `persist:app-${hash}-${safe}` : `persist:app-${hash}`;
};

/** The part of the picture around what was clicked, wide enough to recognise the place. */
function around(box: Record<string, number>, zoom: number, size: { width: number; height: number }): Electron.Rectangle {
  const at = (k: string) => (box[k] ?? 0) * zoom;
  const width = Math.round(Math.min(size.width, Math.max(at('width') + 60, 300)));
  const height = Math.round(Math.min(size.height, width * 0.6));
  const clamp = (v: number, max: number) => Math.round(Math.max(0, Math.min(v, max)));
  return { x: clamp(at('left') + at('width') / 2 - width / 2, size.width - width), y: clamp(at('top') + at('height') / 2 - height / 2, size.height - height), width, height };
}

/** Many apps keep where you are in them behind the #, and that is still the page that was asked for. */
export const onPage = (now: string, asked: string) => now === asked || (!asked.includes('#') && now.split('#')[0] === asked);

interface Marked { label: string; about: object; shot: Electron.NativeImage; part?: Electron.Rectangle; /** It is about an earlier moment than now. */ earlier?: true; /** Pictures of earlier views. */ more?: { name: string; shot: Electron.NativeImage }[] }
/** A picture of the page. One can fail while the screen is being drawn, and what was drawn on it is worth another try. */
async function pictured(page: WebContents): Promise<Electron.NativeImage> {
  for (let left = 3; ; left--) {
    const shot = await page.capturePage().catch(() => null);
    if (shot && !shot.isEmpty()) return shot;
    if (left <= 1) throw Error('There is no picture of it.');
    await new Promise((r) => setTimeout(r, 120));
  }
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
  /** What the person is doing on top of the app now. */
  private marking: 'point' | 'draw' | null = null;
  /** How the drawing stands: whether the app can be moved now, how many views with lines are kept, and whether its size changed under them. */
  private sheet: Pick<AppState, 'turning' | 'views' | 'moved'> = {};
  /** Which time that is, so one that ends late doesn't end the next. */
  private marks = 0;
  private place: Place | null = null;
  private covered = false;
  private notes = '';
  /** The session whose isolated partition is open; undefined when showing the main project. */
  private sessionId: string | undefined;
  /** The page didn't come in, or it stopped. */
  private broken = false;
  /** It is open without anything of the person in it, for something that plays. */
  private fresh = false;
  private driving = false;
  private offers = false;
  /** The page was asked what goes on in it and hasn't answered yet, so it isn't asked again meanwhile. */
  private late: Promise<unknown> | null = null;
  /** When the page that is open now started loading, and whether it takes in changes by itself. */
  private since = 0;
  private hot = false;
  private looks: ReturnType<typeof setInterval> | undefined;
  /** Takes a style that is only tried off the app, and gives back what puts it on again. An agent and a test see the app as it is. */
  undress: (() => Promise<() => Promise<void>>) | null = null;

  /** `door`: the script that lets the app hand something over; `heard`: who takes what it hands over, asked the moment it comes in. */
  constructor(private readonly win: BrowserWindow, private readonly tell: (s: AppState) => void, private readonly door?: string, private readonly heard?: () => (text: string, note: PointedAt | null) => void) {}

  /** `notes`: the session's own folder for what the person points at. `fresh`: without anything the app saved or knows of the person, and nothing of it stays. */
  async open(url: string, project: string, notes: string, fresh = false, sessionId?: string) {
    this.close();
    this.notes = notes;
    this.sessionId = sessionId;
    this.broken = false;
    this.fresh = fresh;
    const partition = fresh ? `play-${randomUUID()}` : placeOf(project, sessionId);
    const own = session.fromPartition(partition);
    asksFew(own);
    const view = new WebContentsView({ webPreferences: { ...(this.door ? { preload: this.door } : {}), partition, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    this.view = view;
    this.url = url;
    const page = view.webContents;
    const { id } = page;
    // only listens: what holds a page up to date is the first thing the page asks for
    own.webRequest.onSendHeaders({ urls: ['<all_urls>'], types: ['script', 'xhr', 'webSocket'] }, (r) => { if (r.webContentsId === id && isHot(r.url)) this.hot = true; });
    // an agent that plays stays in this app: another program on this computer isn't the game
    const { protocol, port } = new URL(url);
    const ours = (to: string) => { const at = localAddress(to); return Boolean(at) && (!fresh || (new URL(at!).port === port && new URL(at!).protocol === protocol)); };
    const stay = (e: { preventDefault: () => void }, to: string) => {
      if (ours(to)) return;
      e.preventDefault();
      if (/^https:\/\//.test(to) && !this.driving) void shell.openExternal(to);
    };
    page.on('will-navigate', (e) => stay(e, e.url));
    page.on('will-redirect', (e) => { if (e.isMainFrame) stay(e, e.url); });
    page.setWindowOpenHandler(({ url: to }) => {
      if (ours(to)) void page.loadURL(to);
      else if (/^https:\/\//.test(to) && !this.driving) void shell.openExternal(to);
      return { action: 'deny' };
    });
    page.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { this.since = Date.now(); this.hot = this.broken = false; this.errors = []; this.marking = null; this.offers = false; this.late = null; this.news(); } });
    // a debug menu can come later than the page: once a level starts, after signing in, or because the agent just made it
    page.on('dom-ready', () => void page.insertCSS(BARS, { cssOrigin: 'user' }).catch(() => undefined));
    // so an agent can bring a copy of this page to where the person is
    page.on('dom-ready', () => void page.executeJavaScriptInIsolatedWorld(WORLD, [{ code: TRAIL }]).catch(() => undefined));
    page.on('did-stop-loading', () => { setTimeout(() => { if (this.view === view) void this.inside(); }, 100).unref(); });
    this.looks = setInterval(() => { if (!this.offers && this.shown) void this.inside(); }, 3000);
    this.looks.unref();
    page.ipc.on('beside-tell', (e, said) => { if (e.senderFrame === page.mainFrame) void this.hear(said).catch(() => undefined); });
    // an app that takes in a change without loading again has left its earlier mistake behind
    page.on('console-message', (e) => { if (/^\[vite\] (?:\(client\) )?hot updated/.test(e.message) && this.errors.length) { this.errors = []; this.news(); } });
    page.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && !this.driving) this.typedAt = Date.now(); });
    page.on('console-message', (e) => { if (e.level === 'error') this.fault(e.message); });
    page.on('did-fail-load', (_e, code, why, _to, main) => { if (main && code !== -3) { this.broken = true; this.fault(`The page did not load: ${why}`); } });
    page.on('render-process-gone', (_e, d) => { this.broken = true; this.fault(`The page stopped: ${d.reason}`); });
    for (const n of ['did-navigate', 'did-navigate-in-page', 'did-stop-loading', 'did-start-loading'] as const) page.on(n as 'did-navigate', () => { this.lay(); this.news(); });
    this.win.contentView.addChildView(view);
    this.lay();
    await page.loadURL(url).catch(() => undefined);
  }

  close() {
    const { view } = this;
    this.view = null;
    clearInterval(this.looks);
    this.errors = [];
    this.marking = null;
    this.offers = false;
    this.late = null;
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

  /** The page as the one who keeps it up to date knows it. Null when nothing is open. */
  get page(): OpenPage | null {
    const { view } = this;
    if (!view) return null;
    const page = view.webContents;
    return {
      since: () => this.since, held: () => this.view === view && (this.driving || this.marking !== null),
      takesIn: () => Promise.race([page.executeJavaScript(HOT).then(Boolean, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), 1000))]).then((named) => this.hot || named),
      reload: () => { if (this.view === view) page.reload(); },
    };
  }

  /** This very page is open already, for the same talk and partition, and nothing is wrong on it. Opening it again would only lose where the person is in it. */
  shows(url: string, notes: string, sessionId?: string): boolean { return this.view !== null && !this.fresh && !this.broken && !this.errors.length && !this.driving && this.notes === notes && this.sessionId === sessionId && this.url === url && onPage(this.view.webContents.getURL(), url); }

  private fault(text: string) {
    const line = text.slice(0, 1000);
    if (this.errors.includes(line) || this.errors.length >= MAX_ERRORS) return;
    this.errors.push(line);
    this.news();
  }

  private news() {
    const page = this.view?.webContents;
    if (!page || page.isDestroyed()) return;
    this.tell({ url: page.getURL() || this.url, loading: page.isLoading(), canBack: page.navigationHistory.canGoBack(), errors: this.errors.length, pointing: this.marking === 'point', ...(this.marking === 'draw' ? { drawing: true, ...this.sheet } : {}), ...(this.offers ? { inside: true } : {}) });
  }

  /** The person clicks something in the app. Null when they stop, or when the page goes away. */
  point(): Promise<PointedAt | null> {
    return this.markOn('point', async (page) => {
      const picked = await this.run<Picked | null>(`(${pick.toString()})((${eyes.toString()})())`);
      if (!picked) return null;
      const { x, y, ...about } = picked, near = picked.iPointedAt ? { left: x - 120, top: y - 72, width: 240, height: 144 } : picked.box;
      const parts = await this.partsAt(x, y), shot = await pictured(page).catch(() => nativeImage.createEmpty());
      return { label: picked.label, about: { ...(parts.length ? { reactParts: parts } : {}), ...about }, shot, part: around(near, page.getZoomFactor(), shot.getSize()) };
    });
  }

  /** The person draws on top of the app, which stays where it is until they turn it themselves. Null when they stop or drew nothing. */
  draw(): Promise<PointedAt | null> {
    type View = Drew & { shot: Electron.NativeImage };
    const views: View[] = [];
    const given = (now: boolean) => {
      const last = views.at(-1);
      if (!last) return null;
      const named = views.map(({ shot: _shot, ...v }, i): Drew => (views.length > 1 && !_shot.isEmpty() ? { ...v, picture: i < views.length - 1 ? `-view-${i + 1}.jpg` : '.png' } : v));
      return { label: views.length > 1 ? `What you drew, ${views.length} views` : 'What you drew', about: sketched(named), shot: last.shot, ...(now ? {} : { earlier: true as const }), more: views.slice(0, -1).map((v, i) => ({ name: `view-${i + 1}`, shot: v.shot })).filter((v) => !v.shot.isEmpty()) };
    };
    return this.markOn('draw', async (page) => {
      const sheet = this.sheet = {} as typeof this.sheet;
      const say = (now: typeof this.sheet) => { Object.assign(sheet, now); if (this.sheet === sheet) this.news(); };
      const view = async (marks: Mark[], shoot: Promise<Electron.NativeImage>): Promise<View> => {
        // all at once: the person waits for it before the app turns
        const [shot, ...parts] = await Promise.all([shoot, ...marks.map((m) => this.partsAt(m.x, m.y))]);
        return { page: page.getURL(), marks: marks.map((m, i) => ({ ...m, ...(parts[i]!.length ? { reactParts: parts[i] } : {}) })), shot, ...(sheet.moved ? { moved: true } : {}) };
      };
      await this.run(`(${sketch.toString()})((${eyes.toString()})())`);
      for (;;) {
        const step = await this.run<Step>('window.cairvioPick.next()');
        views.length = Math.min(views.length, step.kept);
        if (step.is === 'stop') { views.length = 0; return null; }
        if (step.is === 'turn') {
          const seen = step.marks.length ? await view(step.marks, pictured(page)).catch(() => null) : undefined;
          // without a picture of these lines the app stays as it is under them
          if (seen === null) { await this.run('window.cairvioPick?.turn?.(), window.cairvioPick?.free?.()'); continue; }
          if (seen) views.push(seen);
          await this.run('window.cairvioPick?.free?.()');
          say({ turning: true, views: step.kept });
        } else if (step.is === 'done') {
          // what they drew counts more than the picture of it
          if (step.marks.length) views.push(await view(step.marks, pictured(page).catch(() => nativeImage.createEmpty())));
          return given(step.marks.length > 0);
        } else say({ views: step.kept, ...(step.is === 'draw' ? { turning: false } : {}), ...(step.is === 'moved' ? { moved: true } : step.is === 'kept' ? { moved: false } : {}) });
      }
    }, () => given(false));
  }
  /** The buttons beside the drawing. The keys do the same in the app itself. */
  async drawn(how: 'done' | 'undo' | 'stop' | 'turn'): Promise<void> {
    const page = this.view?.webContents;
    if (this.marking !== 'draw' || !page) return;
    await this.run(`window.cairvioPick?.${how === 'done' || how === 'undo' || how === 'turn' ? how : 'stop'}?.()`);
    // the keys go to the app again, not to the button that was pressed
    if (how === 'turn' || how === 'undo') page.focus();
  }

  private partsAt(x: number, y: number): Promise<string[]> { return this.view!.webContents.executeJavaScript(`(${partsAt.toString()})(${x}, ${y})`).catch(() => []) as Promise<string[]>; }

  /** One thing at a time is marked in the app, and asking again stops it. */
  private async markOn(how: 'point' | 'draw', mark: (page: WebContents) => Promise<Marked | null>, /** What there is already when the page goes away. */ left: () => Marked | null = () => null): Promise<PointedAt | null> {
    const page = this.view?.webContents;
    // what is laid over a page that still loads could land on the next one
    if (!page || this.driving || (!this.marking && page.isLoadingMainFrame())) return null;
    if (this.marking) { await this.run('window.cairvioPick?.stop()'); return null; }
    this.marking = how;
    this.sheet = {};
    const nth = ++this.marks;
    this.news();
    page.focus();
    let leave = () => undefined as void;
    const gone = new Promise<null>((r) => { leave = () => r(null); });
    // a frame inside the page, or a page that only changes its address, leaves the picking in place
    const away = (e: { isMainFrame: boolean; isSameDocument: boolean }) => { if (e.isMainFrame && !e.isSameDocument) leave(); };
    page.on('did-start-navigation', away);
    page.on('destroyed', leave);
    try {
      const got = await Promise.race([mark(page), gone.then(() => 'gone' as const)]);
      // a download starts as a new page too, and then the old one stays
      if (got === 'gone' && !page.isDestroyed()) void page.executeJavaScriptInIsolatedWorld(WORLD, [{ code: 'window.cairvioPick?.stop()' }]).catch(() => undefined);
      const is = got === 'gone' ? left() : got;
      if (!is) return null;
      if (got !== 'gone') await this.run('window.cairvioPick?.clear()');
      const note = await this.note(is.label, { page: page.isDestroyed() ? undefined : page.getURL(), ...is.about, ...(is.earlier ? {} : insideNote(await this.inside())) }, is.shot, is.part);
      for (const { name, shot } of is.more ?? []) { const file = join(this.notes, `${note.id.slice(0, 8)}-${name}.jpg`), { width } = shot.getSize(); await writeFile(file, (width > 1400 ? shot.resize({ width: 1400 }) : shot).toJPEG(90)); note.files.push(file); }
      return note;
    } catch { return null; } finally {
      page.off('did-start-navigation', away);
      page.off('destroyed', leave);
      if (nth === this.marks) { this.marking = null; this.news(); }
    }
  }
  /** The person points or draws, and a new page would take that away. */
  get marked(): boolean { return this.marking !== null; }
  private typedAt = 0;
  /** The person types in the app, or did a moment ago. */
  get typing(): boolean { return Date.now() - this.typedAt < 10_000; }

  /**
   * The screen that is open now as one still page. `keep` puts a picture or a font away under a name. Everything comes from where the
   * app got it itself, with the app's own sign-in.
   */
  async still(keep: (bytes: Buffer, kind: string) => string): Promise<{ name: string; html: string }> {
    const page = this.view?.webContents;
    if (!page) throw Error('Open your app first.');
    const s = await this.run<Screen>(`(${screenOf.toString()})()`);
    const shot = s.holes.length ? await this.only('canvas, video, iframe') : null;
    const zoom = page.getZoomFactor();
    const get = async (url: string) => {
      if (!/^https?:/.test(url)) throw Error('Not from the web.');
      const answer = await page.session.fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!answer.ok) throw Error(String(answer.status));
      if (Number(answer.headers.get('content-length')) > MOST_BYTES) throw Error('Too big.');
      const bytes = Buffer.from(await answer.arrayBuffer());
      if (bytes.length > MOST_BYTES) throw Error('Too big.');
      return { bytes, kind: answer.headers.get('content-type')?.split(';')[0]!.trim() ?? '' };
    };
    let left = MOST_FILES;
    const html = await stillOf(s,
      async (url) => { if (left-- <= 0) return null; const { bytes, kind } = await get(url); return keep(bytes, kind || (/\.(\w+)(?:$|[?#])/.exec(url)?.[1] ?? '')); },
      async (url) => (await get(url)).bytes.toString('utf8'),
      (i) => {
        const h = s.holes[i]!, all = shot!.getSize();
        const x = Math.max(0, Math.round(h.left * zoom)), y = Math.max(0, Math.round(h.top * zoom));
        // to where it ends, so a part that starts above or beside the window isn't taken too big
        const width = Math.min(all.width, Math.round((h.left + h.width) * zoom)) - x, height = Math.min(all.height, Math.round((h.top + h.height) * zoom)) - y;
        return width > 0 && height > 0 ? keep(shot!.crop({ x, y, width, height }).toPNG(), 'image/png') : null;
      });
    return { name: s.title.trim().slice(0, 70) || s.page, html };
  }

  /** A picture of only these parts, without what lies over them. */
  private async only(parts: string) {
    const page = this.view!.webContents;
    const key = await page.insertCSS(`* { visibility: hidden !important } ${parts} { visibility: visible !important }`);
    try { await new Promise((r) => setTimeout(r, 120)); return await page.capturePage(); } finally { await page.removeInsertedCSS(key); }
  }

  /** The address the app was opened at, which answered then. */
  get opened(): string | null { return this.view ? this.url : null; }
  /** The page of the app that is open now. A page can lead to another program on this computer, and that is not the app. */
  get at(): string | null {
    const { opened } = this, page = this.view?.webContents;
    const now = page && !page.isDestroyed() ? localAddress(page.getURL()) : null;
    return opened && now && new URL(now).origin === new URL(opened).origin ? now : opened;
  }

  /** What the app shows now, when that is the page behind this link. */
  async pictureOf(link: string): Promise<{ title: string; shot: Electron.NativeImage } | null> {
    const page = this.view?.webContents;
    if (!page || !this.shown || page.isLoading() || page.getURL().replace(/\/$/, '') !== link.replace(/\/$/, '')) return null;
    return { title: page.getTitle(), shot: await page.capturePage() };
  }

  /** The app is on the screen, so there is something to watch. */
  get shown(): boolean { return Boolean(this.view && this.place && !this.covered); }

  /** Something else plays in the app now: a link that leads off this computer stays shut, and no switch is pressed beside it. */
  drives(on: boolean) { this.driving = on; }
  /** Cairvio does something in the app by itself now. */
  get busy() { return this.driving; }
  /** The page itself, for what plays in it and what keeps its last minutes. */
  get web(): WebContents | null { const page = this.view?.webContents; return page && !page.isDestroyed() ? page : null; }
  /** Puts something about this moment in files for the agent. `more`: other pictures that belong to it. */
  async told(label: string, about: unknown, shot: Electron.NativeImage | null, more: { name: string; jpeg: Buffer }[] = []): Promise<PointedAt> {
    const note = await this.note(label, about, shot);
    for (const { name, jpeg } of more) { const file = join(this.notes, `${note.id.slice(0, 8)}-${name}.jpg`); await writeFile(file, jpeg); note.files.push(file); }
    return note;
  }

  /** Does a test in the app while the person watches. A link that leads off this computer stays shut meanwhile. */
  async try(test: TryTest, how: Pick<Parameters<typeof drive>[1], 'start' | 'shot' | 'at' | 'signal'>): Promise<TryRun> {
    const page = this.view?.webContents;
    if (!page) return { state: 'stuck', steps: 0, why: 'Your app isn’t running.' };
    if (this.marking) await this.run('window.cairvioPick?.stop()');
    this.driving = true;
    const again = await bare(this.undress);
    try { return await drive(test, { ...how, page, run: (code) => this.run(code), faults: () => this.errors }); }
    catch { return { state: 'stuck', steps: 0, why: 'Your app was closed halfway.' }; } finally { this.driving = false; await again(); }
  }

  /** Opens the app without what it remembers of the person, in the light, for as long as `work` takes. Then their own app is back where it was. */
  async clean<T>(project: string, signal: AbortSignal, work: () => Promise<T>): Promise<T | null> {
    const { url, notes, at, sessionId } = this;
    if (!this.view) return null;
    // a page that never comes in holds nobody up, and neither does one after a stop
    const soon = (what: Promise<unknown>) => new Promise<void>((done) => { const t = setTimeout(done, 20_000), end = () => { clearTimeout(t); signal.removeEventListener('abort', end); done(); }; signal.addEventListener('abort', end); if (signal.aborted) end(); void what.then(end, end); });
    const opening = this.open(url, project, notes, true, sessionId), page = this.web;
    await soon(opening);
    try {
      if (!page || this.web !== page || signal.aborted) return null;
      page.debugger.attach('1.3');
      await page.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
      return await work();
    } catch { return null; } finally {
      // the person can have closed it, or gone to another app, meanwhile
      if (page && this.web === page) { await soon(this.open(at && localAddress(at) ? at : url, project, notes, false, sessionId)); this.url = url; }
    }
  }

  /** What the person has in front of them, for the agent that works on it. `settled`: once a change that just came in is drawn. */
  async now(settled = false): Promise<{ url: string; title: string; errors: string[]; shot: Electron.NativeImage | null } | null> {
    const page = this.view?.webContents;
    if (!page) return null;
    // a change that just came in is still being drawn, or loads the page again
    for (let i = 0; settled && i < 25 && (i < 3 || page.isLoading()); i++) await new Promise((r) => setTimeout(r, 120));
    if (page.isDestroyed()) return null;
    const over = await Promise.race([page.executeJavaScriptInIsolatedWorld(WORLD, [{ code: OVERLAY }]).catch(() => '') as Promise<string>, new Promise<string>((r) => setTimeout(() => r(''), 1000))]);
    if (over) this.fault(over);
    const again = await bare(this.undress);
    const shot = this.shown ? await Promise.race([page.capturePage().then((s) => (s.isEmpty() ? null : s), () => null), new Promise<null>((r) => setTimeout(() => r(null), 2500))]) : null;
    await again();
    return { url: page.getURL(), title: page.getTitle(), errors: [...this.errors], shot };
  }

  private heardAt = 0;
  /** Something from a menu in the app itself. Any script in the page can send it, so it is only ever a draft, and what isn't words goes into a file. */
  private async hear(said: unknown) {
    if (!this.heard || !said || typeof said !== 'object' || Date.now() - this.heardAt < 400) return;
    this.heardAt = Date.now();
    const heard = this.heard();
    const { text, picture, where, state } = said as Record<string, unknown>;
    const words = typeof text === 'string' ? text.trim().slice(0, 2000) : '';
    const about = JSON.stringify(state ?? null);
    const shot = typeof picture === 'string' && picture.length < 2 << 20 && /^data:image\/(?:png|jpeg);base64,/.test(picture) ? nativeImage.createFromDataURL(picture) : null;
    const more = shot || where !== undefined || state !== undefined;
    if (!words && !more) return;
    heard(words, more ? await this.note(typeof where === 'string' && where.trim() ? where.trim().slice(0, 60) : 'From the app', { page: this.view?.webContents.getURL(), where: typeof where === 'string' ? where.slice(0, 500) : undefined, state: about.length < 50_000 ? state : 'Too much to send along.' }, shot) : null);
  }

  /** The page's own errors, to hand to the agent. */
  async faults(): Promise<PointedAt | null> {
    if (!this.view || !this.errors.length) return null;
    const n = this.errors.length;
    return this.note(n === 1 ? '1 error on the page' : `${n} errors on the page`, { page: this.view.webContents.getURL(), errors: this.errors }, null);
  }

  /** What the app says about itself now, when it offers that. Only plain values come out of the page, and all of it is the app's word. */
  async inside(): Promise<Inside | null> {
    const page = this.view?.webContents;
    // a page that still loads answers only when it is done, and that says nothing about the app
    if (!page || page.isDestroyed() || page.isLoadingMainFrame() || this.late) return null;
    const late = Symbol('late');
    const answer = page.executeJavaScript(lookInside()).catch(() => null);
    const said = await Promise.race([answer, new Promise((r) => setTimeout(r, 1500, late))]);
    if (page !== this.view?.webContents) return null;
    if (said === late) { this.late = answer; void answer.then(() => { if (this.late === answer) this.late = null; }); return null; }
    const inside = readInside(said);
    if (this.offers !== Boolean(inside)) { this.offers = Boolean(inside); this.news(); }
    return inside;
  }

  /** Presses a switch or a jump of the app itself, because the person pressed it beside the app. */
  async press(nth: number, id: string): Promise<string | null> {
    const page = this.view?.webContents;
    if (!page) return 'Your app isn’t running.';
    if (this.driving) return 'Cairvio is trying something in your app. Wait until that is done.';
    const why: unknown = await page.executeJavaScript(pressInside(nth, id)).catch(() => 'It gave no answer.');
    return why === null ? null : why === 'gone' ? 'Your app doesn’t offer this anymore.' : String(why).slice(0, 200);
  }

  /** How the app is at this moment: a picture, and what it says about itself. */
  async moment(): Promise<PointedAt | null> {
    const page = this.view?.webContents;
    if (!page) return null;
    const [shot, inside] = await Promise.all([page.capturePage(), this.inside()]);
    return this.note('This moment in your app', { page: page.getURL(), ...insideNote(inside), ...(this.errors.length ? { errors: this.errors } : {}) }, shot);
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
