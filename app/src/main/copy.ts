import { randomUUID } from 'node:crypto';
import { BrowserWindow, session, type NativeImage, type WebContents } from 'electron';
import { CLOCK, clockSource } from '../engine/clock';
import { insideNote, lookInside, readInside } from '../engine/inside';
import { Gate, heldName, mayOpen, mayStream, viteWord, type Outline } from '../engine/using';
import { keyOf } from '../shared/keys';
import { useSays, type Near, type UsedStep, type UseStep } from '../shared/using';
import { BARS } from './bars';
import { OVERLAY } from './live';
import { LOADING, differs, hidden, soon } from './shoot';
import { pointer, ready, spot, type Spot } from './spot';
import type { Did, Trail } from './trail';

const WORLD = 1207;
/** How long one question to a page may take, how long a page gets to open, and how long a thing gets to come up. */
const ASK = 3000, OPENS = 20_000, COMES = 3000;
/** Up to this much difference it is the same screen: a cursor that blinks, a clock. */
const ALIKE = 500;
/** What the app keeps in the browser is taken along up to here. */
const MOST_ROWS = 20_000, MOST_KEPT = 40 << 20;
/** A game may take this long to load. */
const LOADS = 25_000;

/** Memories of copies that are gone, empty and ready for the next. */
const empty: string[] = [];

const rest = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** A page that hangs never answers. */
const within = <T>(what: Promise<T>, ms: number): Promise<T | null> => new Promise((done) => { const late = setTimeout(() => done(null), ms); what.then((v) => { clearTimeout(late); done(v); }, () => { clearTimeout(late); done(null); }); });
const ask = <T>(page: WebContents, code: string, ms = ASK) => within(page.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]) as Promise<T>, ms);
const call = <T>(page: WebContents, f: (...a: never[]) => unknown, ...args: unknown[]) => ask<T>(page, `(${f.toString()})(${args.map((a) => JSON.stringify(a)).join(', ')})`);

/** Runs in the page: what is on the screen, by the names a person reads. What stands in a field for a secret stays there. */
export function outlinePage(most: { text: number; parts: number }): Outline {
  const plain = (s: string | null | undefined, n: number) => { const t = (s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const inView = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const all = [...document.querySelectorAll('button, a[href], summary, input:not([type=hidden]), textarea, select, [role=button], [role=tab], [role=menuitem], [role=checkbox], [role=radio], [role=switch], [role=slider], [contenteditable=true]')].filter(inView);
  const parts = all.map((el) => {
    const field = el as HTMLInputElement, type = el instanceof HTMLInputElement ? el.type : '';
    const kind = el.getAttribute('role') ?? (el.tagName === 'A' ? 'link' : /^(?:checkbox|radio|range)$/.test(type) ? type : /^(?:button|submit|reset)$/.test(type) || /^(?:BUTTON|SUMMARY)$/.test(el.tagName) ? 'button' : el.tagName === 'SELECT' ? 'list' : 'field');
    const name = plain(el.getAttribute('aria-label') || [...(field.labels ?? [])].map((l) => l.textContent).join(' ') || (kind === 'field' || kind === 'list' ? '' : (el as HTMLElement).innerText) || el.getAttribute('title') || el.getAttribute('placeholder') || el.querySelector('img[alt]')?.getAttribute('alt') || (kind === 'button' ? field.value : '') || el.getAttribute('name'), 60) || 'without a name';
    const secret = type === 'password' || /cc-|one-time|password/.test(el.getAttribute('autocomplete') ?? '');
    const value = kind === 'field' || kind === 'range' || kind === 'slider' ? (secret ? (field.value ? 'hidden' : '') : plain(field.value ?? el.getAttribute('aria-valuenow'), 60)) : el instanceof HTMLSelectElement ? plain(el.selectedOptions[0]?.text, 60) : undefined;
    const state = [field.disabled && 'off', (/^(?:checkbox|radio)$/.test(type) ? field.checked : el.getAttribute('aria-checked') === 'true') && 'ticked', el.getAttribute('aria-pressed') === 'true' && 'pressed', el.getAttribute('aria-selected') === 'true' && 'chosen', el.getAttribute('aria-expanded') === 'true' && 'open', el === document.activeElement && 'typing here'].filter((x) => x !== false);
    return { kind, name, ...(value === undefined ? {} : { value }), ...(state.length ? { state } : {}) };
  });
  let text = '';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n && text.length < most.text; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent?.trim() || el.closest('script, style, noscript, template, button, a, select, textarea') || !inView(el)) continue;
    text += `${plain(n.textContent, 300)} | `;
  }
  const drawn = [...document.querySelectorAll('canvas')].filter((c) => { const r = c.getBoundingClientRect(); return inView(c) && r.width * r.height > (innerWidth * innerHeight) / 8; }).length;
  return { text: plain(text.replace(/ \| $/, ''), most.text), parts: parts.slice(0, most.parts), more: Math.max(0, parts.length - most.parts), below: Math.max(0, Math.round(document.documentElement.scrollHeight - innerHeight - scrollY)), drawn };
}
export const outline = (page: WebContents) => call<Outline>(page, outlinePage, { text: 1500, parts: 40 });
export const insideOf = async (page: WebContents) => insideNote(readInside(await within(page.executeJavaScript(lookInside()), 1500)));

interface Shelf { name: string; version: number; stores: { name: string; keyPath: string | string[] | null; auto: boolean; marks: { name: string; keyPath: string | string[]; unique: boolean; multi: boolean }[]; rows: [IDBValidKey, unknown][] }[] }
interface Kept { local: [string, string][]; own: [string, string][]; shelves: Shelf[]; lacks: boolean; scroll: [number, number] }

/** Runs in the page of the person: reads what the app keeps in the browser, and changes nothing. */
async function keptIn(most: { rows: number; bytes: number }): Promise<Kept> {
  const all = (get: () => Storage): [string, string][] => { try { return Object.entries(get()); } catch { return []; } };
  const got = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const shelves: Shelf[] = [];
  let lacks = false, rows = 0, bytes = 0;
  /** About how much it is. A file can't go along: what carries it to the copy has no way for one. */
  const size = (v: unknown, deep = 0): number => {
    if (typeof v === 'string') return v.length * 2;
    if (typeof v !== 'object' || v === null) return 8;
    if (v instanceof Blob || v instanceof CryptoKey) throw Error('a file');
    if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return v.byteLength;
    if (deep > 40) return 8;
    return (v instanceof Map ? [...v].flat() : v instanceof Set ? [...v] : Object.values(v)).reduce((n: number, x) => n + 8 + size(x, deep + 1), 0);
  };
  for (const { name, version } of await indexedDB.databases().catch(() => { lacks = true; return []; })) {
    if (!name || !version) continue;
    let db: IDBDatabase | null = null;
    try {
      db = await got(indexedDB.open(name));
      const shelf: Shelf = { name, version: db.version, stores: [] };
      for (const of of [...db.objectStoreNames]) {
        const store = db.transaction(of).objectStore(of), many = await got(store.count());
        const one: Shelf['stores'][number] = { name: of, keyPath: store.keyPath, auto: store.autoIncrement, marks: [...store.indexNames].map((n) => { const i = store.index(n); return { name: n, keyPath: i.keyPath, unique: i.unique, multi: i.multiEntry }; }), rows: [] };
        shelf.stores.push(one);
        if ((rows += many) > most.rows) { lacks = true; continue; }
        const from = db.transaction(of).objectStore(of), [keys, values] = await Promise.all([got(from.getAllKeys()), got(from.getAll())]);
        for (const [i, v] of values.entries()) { try { bytes += size(v); if (bytes > most.bytes) { lacks = true; break; } one.rows.push([keys[i]!, v]); } catch { lacks = true; } }
      }
      shelves.push(shelf);
    } catch { lacks = true; } finally { db?.close(); }
  }
  return { local: all(() => localStorage), own: all(() => sessionStorage), shelves, lacks, scroll: [scrollX, scrollY] };
}

/** Runs in an empty page at the address of the app, in the copy: puts it all there before the app looks. */
async function putIn(k: Pick<Kept, 'local' | 'own'>): Promise<void> {
  try { localStorage.clear(); sessionStorage.clear(); } catch { return; }
  for (const [n, v] of k.local) localStorage.setItem(n, v);
  for (const [n, v] of k.own) sessionStorage.setItem(n, v);
}
/** The same for its databases. They come in a call of their own, because they can hold more than text can say. */
const SHELVES = `(async (shelves) => { for (const s of shelves) await new Promise((ok) => {
    const r = indexedDB.open(s.name, s.version);
    r.onupgradeneeded = () => { for (const t of s.stores) { const o = r.result.createObjectStore(t.name, { keyPath: t.keyPath, autoIncrement: t.auto }); for (const m of t.marks) o.createIndex(m.name, m.keyPath, { unique: m.unique, multiEntry: m.multi }); } };
    r.onerror = r.onblocked = () => ok();
    r.onsuccess = () => { const db = r.result, end = () => { db.close(); ok(); }; if (!s.stores.length) return end(); const w = db.transaction(s.stores.map((t) => t.name), 'readwrite'); w.oncomplete = w.onerror = w.onabort = end; for (const t of s.stores) for (const [k, v] of t.rows) try { t.keyPath === null ? w.objectStore(t.name).put(v, k) : w.objectStore(t.name).put(v); } catch {} };
  }); })`;

export interface From {
  /** Where the app answers, and the page to open. */
  url: string; page: string;
  /** A page to go to from there, the way a link inside the app does: without asking the server for it. */
  to?: string | undefined;
  /** The person's own page, when it is open. Only read. */
  theirs?: { page: WebContents; shot: NativeImage | null } | undefined;
  /** Where the project's app keeps its sign-in. */
  place: string;
  size: { width: number; height: number };
  game: boolean;
}

/**
 * A copy of the app that nobody sees, for an agent to try things in. It begins as the person's screen is: with what the app keeps in the
 * browser, and when that isn't enough by doing again what the person did since the page opened. It has a memory of its own that goes with
 * it, and it asks the internet only what the page asks by itself while it opens: see `Gate`.
 */
export class Copy {
  readonly errors: string[] = [];
  readonly failed: string[] = [];
  readonly held: string[] = [];
  /** The same, from before the agent did anything. */
  readonly early: string[] = [];
  /** Everything done in it since it began. */
  readonly done: UseStep[] = [];
  /** It wanted to send something since it began, also when that came late. */
  sends = false;
  /** Hears it at the moment that happens. */
  onSend: () => void = () => undefined;
  near: Near = 'new';
  readonly lacks: string[] = [];
  private loads = 0;
  private sent = 0;
  private hand = { x: 24, y: 24 };

  private readonly gate = new Gate();
  /** The empty page that takes in what the app keeps. We answer it ourselves, so it goes nowhere. */
  private filling = '';

  private constructor(private readonly win: BrowserWindow, private readonly name: string, private readonly from: From, readonly size: { width: number; height: number }) {}
  get page(): WebContents { return this.win.webContents; }
  get gone(): boolean { return this.win.isDestroyed() || this.page.isCrashed(); }
  private closed = false;
  close() {
    if (this.closed) return;
    this.closed = true;
    if (!this.win.isDestroyed()) this.win.destroy();
    // its memory is emptied and used again: one that was made stays until the program ends
    const own = session.fromPartition(this.name);
    own.webRequest.onCompleted(null);
    own.removeAllListeners('will-download');
    void Promise.all([own.clearStorageData(), own.clearCache()]).then(() => { own.webRequest.onBeforeRequest(null); empty.push(this.name); }, () => undefined);
  }
  /** How often it loaded by itself since this was asked last. */
  loaded(): number { const n = this.loads; this.loads = 0; return n; }

  static async begin(from: From, signal: AbortSignal): Promise<Copy> {
    if (!mayOpen(from.page)) throw Error('This page can’t be opened a second time: its address looks like one that does something when it is opened. Use `look` to see it.');
    const name = empty.pop() ?? `use-${randomUUID()}`, own = session.fromPartition(name), theirs = session.fromPartition(from.place);
    const page = from.theirs?.page, bounds = page ? ((await ask<[number, number]>(page, '[innerWidth, innerHeight]')) ?? null) : null, zoom = page?.getZoomFactor() ?? 1;
    // what the page says about its size is rounded, and one pixel less is another picture: the picture of their screen knows better
    const shown = from.theirs?.shot?.getSize(), side = (css: number, seen = 0) => { const n = Math.round(css * zoom); return Math.max(200, Math.abs(seen - n) <= 2 ? seen : n); };
    const size = bounds ? { width: side(bounds[0], shown?.width), height: side(bounds[1], shown?.height) } : from.size;
    const win = new BrowserWindow({ ...size, useContentSize: true, show: false, webPreferences: { offscreen: true, partition: name, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true, backgroundThrottling: false } });
    const copy = new Copy(win, name, from, size);
    hidden(win);
    try {
      const c = win.webContents, home = new URL(from.url).origin;
      copy.shut(own, viteWord(await fetch(`${home}/@vite/client`, { signal: AbortSignal.timeout(2000) }).then((r) => (r.ok ? r.text() : ''), () => '')));
      for (const k of await theirs.cookies.get({ url: from.url }).catch(() => [])) await own.cookies.set({ url: from.url, name: k.name, value: k.value, ...(k.path ? { path: k.path } : {}), ...(k.httpOnly ? { httpOnly: true } : {}), ...(k.secure ? { secure: true } : {}), ...(k.sameSite ? { sameSite: k.sameSite } : {}), ...(k.expirationDate ? { expirationDate: k.expirationDate } : {}) }).catch(() => undefined);
      c.debugger.attach('1.3');
      await c.loadURL('about:blank');
      await c.debugger.sendCommand('Page.enable');
      await c.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
      await guard(c.debugger);
      if (from.game) await c.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: clockSource() });
      const kept = page ? await within(page.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `(${keptIn.toString()})(${JSON.stringify({ rows: MOST_ROWS, bytes: MOST_KEPT })})` }]) as Promise<Kept>, 8000) : null;
      const stopped = () => { if (signal.aborted) throw Error('Stopped.'); };
      stopped();
      if (page && (!kept || kept.lacks)) copy.lacks.push('a part of what the app keeps in the browser');
      const trail = page ? await ask<Trail | null>(page, 'window.cairvioTrail ?? null') : null;
      const start = async (at: string, local: Pick<Kept, 'local' | 'own'> | null) => {
        await copy.fill(own, home, kept && { ...kept, ...local });
        await copy.open(at, zoom, signal);
      };
      await start(from.page, null);
      if (from.to && !await copy.to(from.to)) copy.lacks.push('the page you asked for, because only the server can give it (ask the person to open it, and then use `look`)');
      if (from.theirs) {
        if (kept?.scroll.some(Boolean)) { await ask(c, `scrollTo(${kept.scroll.map(Number).join(', ')})`); await rest(200); }
        const off = async () => { const shot = from.theirs!.shot && await copy.shot(); return shot && from.theirs!.shot ? differs(from.theirs!.shot, shot) : Infinity; };
        const plain = from.theirs.shot ? await off() : Infinity;
        copy.near = plain < ALIKE ? 'same' : 'differs';
        // what it keeps wasn't enough: the angle of a 3D view, a panel that is open. So the person's own moves are done again
        if (copy.near === 'differs' && trail && !trail.over && trail.did.some((d) => d.is !== 'size') && !signal.aborted) {
          const first = await ask<string>(page!, 'performance.getEntriesByType("navigation")[0]?.name ?? location.href') ?? from.page;
          copy.fit(...trail.size, zoom);
          await start(URL.canParse(first) && new URL(first).origin === home ? first : from.page, trail);
          await copy.again(trail.did, zoom, signal);
          copy.win.setContentSize(size.width, size.height);
          await rest(300);
          const again = await off();
          if (again < ALIKE) copy.near = 'same';
          else if (again > plain) { await start(from.page, null); if (kept) await ask(c, `scrollTo(${kept.scroll.map(Number).join(', ')})`); }
        }
      }
      // what it asked on the way here is not what the agent did
      copy.early.push(...copy.held.splice(0));
      copy.loads = 0; copy.sent = 0; copy.sends = false;
      stopped();
      return copy;
    } catch (e) { copy.close(); throw e; }
  }

  /** Nothing goes out of it but what the gate lets through. */
  private shut(own: Electron.Session, word: string | null) {
    const c = this.page, home = new URL(this.from.url).origin;
    const hold = (method: string, url: string) => { this.sent++; if (!this.sends) { this.sends = true; this.onSend(); } const n = heldName(method, url); if (!this.held.includes(n) && this.held.length < 12) this.held.push(n); };
    own.webRequest.onBeforeRequest((r, go) => {
      const line = r.resourceType === 'webSocket', no = line ? !mayStream(r.url, word) : !this.gate.may(r) && !(this.filling && r.url === this.filling && r.resourceType === 'mainFrame');
      if (no) hold(line ? 'A live line to' : r.method, r.url);
      go({ cancel: no });
    });
    own.webRequest.onCompleted((r) => { if (r.statusCode >= 400 && this.failed.length < 12) this.failed.push(`${r.statusCode} ${heldName(r.method, r.url)}`); });
    own.setPermissionRequestHandler((_w, _p, allow) => allow(false));
    own.setPermissionCheckHandler(() => false);
    own.on('will-download', (e) => e.preventDefault());
    c.setAudioMuted(true);
    c.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
    c.setWindowOpenHandler(({ url }) => { if (URL.canParse(url) && new URL(url).origin === home) { if (this.gate.may({ method: 'GET', url, resourceType: 'mainFrame' })) void c.loadURL(url).catch(() => undefined); else hold('GET', url); } return { action: 'deny' }; });
    const stay = (e: { preventDefault: () => void; url: string }) => { if (!URL.canParse(e.url) || new URL(e.url).origin !== home) return e.preventDefault(); if (!this.gate.may({ method: 'GET', url: e.url, resourceType: 'mainFrame' })) { e.preventDefault(); hold('GET', e.url); } };
    c.on('will-navigate', stay);
    c.on('will-redirect', stay);
    c.on('will-prevent-unload', (e) => e.preventDefault());
    // the person's own app has these too, and with other bars everything stands a little elsewhere
    c.on('dom-ready', () => void c.insertCSS(BARS, { cssOrigin: 'user' }).catch(() => undefined));
    c.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) this.loads++; });
    c.on('console-message', (e) => { if (e.level === 'error' && this.errors.length < 20 && !this.errors.includes(e.message.slice(0, 500))) this.errors.push(e.message.slice(0, 500)); });
  }

  /** An empty page at the app's own address takes in what the app keeps, before the app itself opens there. */
  private async fill(own: Electron.Session, home: string, kept: Kept | null) {
    if (!kept) return;
    const scheme = new URL(home).protocol.slice(0, -1);
    own.protocol.handle(scheme, () => new Response('<!doctype html><title></title>', { headers: { 'content-type': 'text/html' } }));
    try {
      this.filling = `${home}/`;
      await within(this.page.loadURL(this.filling), 5000);
      this.filling = '';
      await call(this.page, putIn, { local: kept.local, own: kept.own });
      if (kept.shelves.length) await this.give(kept.shelves);
    } finally { this.filling = ''; own.protocol.unhandle(scheme); }
  }
  private async give(shelves: Shelf[]) {
    const text = JSON.stringify(shelves, packed);
    await ask(this.page, `${SHELVES}((${unpack.toString()})(${JSON.stringify(text)}))`, 15_000);
  }

  private async open(at: string, zoom: number, signal: AbortSignal) {
    const c = this.page;
    this.errors.length = 0; this.failed.length = 0;
    // from the empty page to an address with only another # nothing would load
    await within(c.loadURL('about:blank'), ASK);
    this.gate.opening = true;
    try {
      const loaded = await within(c.loadURL(at).then(() => true, (e: { code?: string }) => e.code === 'ERR_ABORTED'), OPENS);
      if (loaded !== true) throw Error('The app didn’t answer.');
      c.setZoomFactor(zoom);
      for (const from = Date.now(); Date.now() - from < LOADS && !signal.aborted && await ask<boolean>(c, LOADING);) await rest(250);
      await rest(700);
    } finally { this.gate.opening = false; }
  }

  /** Goes to another page of the app inside the page that is open. Says whether anything came of it. */
  private async to(at: string): Promise<boolean> {
    const before = await this.shot();
    await call(this.page, goTo, at);
    await rest(900);
    const after = await this.shot();
    return Boolean(before && after && differs(before, after) >= 24);
  }

  private fit(w: number, h: number, zoom: number) { this.win.setContentSize(Math.max(200, Math.round(w * zoom)), Math.max(200, Math.round(h * zoom))); }

  /** The person's own moves once more: the drags at their own pace, the waiting in between cut short. */
  private async again(did: Did[], zoom: number, signal: AbortSignal) {
    const c = this.page, until = Date.now() + 20_000;
    let last = did[0]?.t ?? 0, held: 'left' | 'right' | 'middle' | null = null;
    for (const d of did) {
      if (signal.aborted || Date.now() > until || this.gone) return;
      const gap = Math.min(d.t - last, held ? 60 : 150);
      last = d.t;
      if (gap > 2) await rest(gap);
      if (d.is === 'size') { await this.still(signal); this.fit(d.w, d.h, zoom); await rest(300); continue; }
      if ('key' in d) { this.key(d.is === 'keydown' ? 'down' : 'up', d.key, d.text); continue; }
      const x = Math.round(d.x * zoom), y = Math.round(d.y * zoom);
      if ('dx' in d) { c.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: -d.dx * zoom, deltaY: -d.dy * zoom, canScroll: true }); continue; }
      const button = d.b === 2 ? 'right' as const : d.b === 1 ? 'middle' as const : 'left' as const;
      if (d.is === 'move') c.sendInputEvent({ type: 'mouseMove', x, y, ...(held ? { button: held, modifiers: [`${held}buttondown` as const] } : {}) });
      else { held = d.is === 'down' ? button : null; c.sendInputEvent({ type: d.is === 'down' ? 'mouseDown' : 'mouseUp', x, y, button, clickCount: 1 }); }
    }
    await this.still(signal);
  }

  /** A view that was turned glides on for a while. */
  private async still(signal: AbortSignal) {
    let was = await this.shot();
    for (let i = 0; i < 10 && was && !signal.aborted; i++) { await rest(300); const now = await this.shot(); if (!now || differs(was, now) < 24) break; was = now; }
  }

  private key(way: 'down' | 'up', key: string, text?: string) { sendKey(this.page, way, key, text); }

  /** Its clock stands still while the agent thinks, or a game would be lost before it presses anything. */
  async clock(goes: boolean) { if (this.from.game && !this.gone) await within(this.page.executeJavaScript(`window.${CLOCK}?.${goes ? 'go' : 'hold'}()`), ASK); }

  async shot(): Promise<NativeImage | null> { return this.gone ? null : soon(this.page.capturePage()); }

  /** Does these steps one after the other, and stops at the first that can't be done. `kept`: what to do with the picture of each. */
  async use(steps: UseStep[], signal: AbortSignal, kept: (nth: number, shot: NativeImage) => Promise<void>): Promise<{ steps: UsedStep[]; why?: string }> {
    const out: UsedStep[] = [];
    let was = steps.length ? await this.shot() : null;
    for (const [i, step] of steps.entries()) {
      if (signal.aborted) return { steps: out, why: 'It was stopped.' };
      const before = this.sent, loads = this.loads;
      const why = await act(this.page, step, { hand: this.hand, seen: false });
      if (this.gone) return { steps: [...out, { say: useSays(step), failed: true }], why: 'The page of the copy stopped.' };
      // what a press loads by itself is what the press does
      for (const from = Date.now(); this.page.isLoading() && Date.now() - from < 8000 && !signal.aborted;) await rest(100);
      if (!why) await rest(150);
      this.loads = loads;
      const sends = this.sent > before;
      out.push({ say: useSays(step), ...(sends ? { sends: true as const } : {}), ...(why ? { failed: true as const } : {}) });
      if (why) return { steps: out, why };
      this.done.push(step);
      const shot = await this.shot();
      if (shot && was && differs(was, shot) === 0) out.at(-1)!.same = true;
      was = shot;
      if (shot) await kept(i, shot);
    }
    return { steps: out };
  }

  async overlay() { const over = await ask<string>(this.page, OVERLAY, 1000); if (over && !this.errors.includes(over)) this.errors.push(over.slice(0, 1000)); }
}

function sendKey(page: WebContents, way: 'down' | 'up', key: string, text?: string) {
  const known = keyOf(key), keyCode = known ? known.name.replace(/^Arrow/, '') : key;
  try {
    page.sendInputEvent({ type: way === 'down' ? 'keyDown' : 'keyUp', keyCode });
    if (way === 'down' && (text ?? known?.text)) page.sendInputEvent({ type: 'char', keyCode: text ?? known!.text! });
  } catch { /* a key this keyboard doesn't have */ }
}

/** Runs in every page of the copy before its own code: takes away what goes around the gate, and the way to the clipboard. */
function without(): void {
  for (const name of ['SharedWorker', 'WebTransport']) Object.defineProperty(window, name, { value: undefined, configurable: false, writable: false });
  Reflect.deleteProperty(Navigator.prototype, 'serviceWorker');
  const plain = document.execCommand;
  Document.prototype.execCommand = function (this: Document, what: string, ...more: [boolean?, string?]) { return /^(?:copy|cut|paste)$/i.test(what) ? false : plain.call(this, what, ...more); };
}
/** Locked, because a worker gets what was only deleted back when its own code starts. */
const GONE = (name: string) => `Object.defineProperty(self, '${name}', { value: undefined, configurable: false, writable: false })`;
/** The same for its workers and for frames of another site, each before it runs a line. One that can't be guarded never starts. */
async function guard(d: Electron.Debugger) {
  const page = { source: `(${without.toString()})()` }, follow = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true };
  d.on('message', (_e, method, p: { sessionId: string; targetInfo: { type: string } }) => {
    if (method !== 'Target.attachedToTarget') return;
    const tell = (what: string, how: object = {}) => d.sendCommand(what, how, p.sessionId) as Promise<{ result?: { value?: unknown } }>;
    void (async () => {
      await tell('Target.setAutoAttach', follow);
      if (p.targetInfo.type === 'iframe') { await tell('Page.enable'); await tell('Page.addScriptToEvaluateOnNewDocument', page); }
      else if ((await tell('Runtime.evaluate', { expression: `${GONE('WebTransport')}; typeof WebTransport`, returnByValue: true })).result?.value !== 'undefined') return;
      await tell('Runtime.runIfWaitingForDebugger');
    })().catch(() => undefined);
  });
  await d.sendCommand('Page.addScriptToEvaluateOnNewDocument', page);
  await d.sendCommand('Target.setAutoAttach', follow);
}
/** Runs in the page: the routers of apps listen to this, as when somebody goes back. */
function goTo(at: string): void { history.pushState(null, '', at); dispatchEvent(new PopStateEvent('popstate', { state: null })); if (location.hash) dispatchEvent(new HashChangeEvent('hashchange')); }

/** What is the person's own to press in their app. */
export const OWN = 'That one is yours to press.';
/** Runs in the page: what the thing at this place is called, with what it stands in. */
function namesAt(x: number, y: number): string[] {
  const el = document.elementFromPoint(x, y)?.closest('button, a, summary, label, input, select, [role], [onclick], [tabindex]');
  return el ? [el.getAttribute('aria-label'), (el as HTMLElement).innerText, el.getAttribute('title'), (el as HTMLInputElement).value].filter((s): s is string => Boolean(s)) : [];
}
function secretAt(x: number, y: number): boolean {
  const el = document.elementFromPoint(x, y)?.closest('input');
  return Boolean(el && (el.type === 'password' || /cc-|one-time|password/.test(el.autocomplete)));
}
/** Does one thing in a page the way a person would. Says why when it can't. `seen`: somebody watches, so a pointer shows where. */
export async function act(page: WebContents, step: UseStep, how: { hand: { x: number; y: number }; seen: boolean; /** Whether something with these names may be pressed. */ may?: (names: string[]) => boolean }): Promise<string | null> {
  const zoom = page.getZoomFactor(), [w, h] = (await ask<[number, number]>(page, '[innerWidth, innerHeight]')) ?? [0, 0];
  if (!w) return 'The page doesn’t answer.';
  const send = (e: Parameters<WebContents['sendInputEvent']>[0]) => { if (!page.isDestroyed()) page.sendInputEvent(e); };
  const dip = (p: { x: number; y: number }) => ({ x: Math.round(p.x * zoom), y: Math.round(p.y * zoom) });
  const spotAt = (p: number[]) => ({ x: Math.min(w - 1, p[0]! * w), y: Math.min(h - 1, p[1]! * h) });
  const show = async (at: Spot | { x: number; y: number }) => {
    if (how.seen) { await call(page, pointer, { left: at.x - 12, top: at.y - 12, width: 24, height: 24, names: [], ...at, tone: 'do' }, how.hand); await rest(600); }
    how.hand.x = at.x; how.hand.y = at.y;
  };
  const press = async (p: { x: number; y: number }) => {
    const at = { ...dip(p), button: 'left' as const, clickCount: 1 };
    send({ type: 'mouseMove', ...at }); await rest(30); send({ type: 'mouseDown', ...at }); await rest(40); send({ type: 'mouseUp', ...at });
  };
  /** The thing by its words. It can come in a moment later. */
  const find = async (what: 'press' | 'fill' | 'see'): Promise<Spot | null> => {
    for (const from = Date.now(); ;) {
      const found = await call<Spot>(page, spot, { do: what, on: step.on });
      if (found || Date.now() - from > COMES || page.isDestroyed()) return found;
      await rest(150);
    }
  };
  switch (step.do) {
    case 'press': case 'fill': {
      const found = step.on ? await find(step.do) : null;
      // words can also stand in a help text: when a place was given as well, that is where the thing itself is
      const at = step.at && (!found || found.words) ? spotAt(step.at) : found;
      if (!at) return `“${step.on}” isn’t on the screen, more than one thing is called that, or something lies over it. Use a longer name, scroll to it, or give "at".`;
      if (how.may && !how.may('names' in at ? (at as Spot).names : (await call<string[]>(page, namesAt, at.x, at.y)) ?? ['delete'])) return OWN;
      if (step.do === 'fill' && await call<boolean>(page, secretAt, at.x, at.y)) step.secret = true;
      await show(at);
      await press(at);
      if (step.do === 'press') { await rest(400); return null; }
      await rest(120);
      if (!await call<boolean>(page, ready, at.x, at.y, step.text ?? '')) await within(page.insertText(step.text ?? ''), ASK);
      await rest(300);
      return null;
    }
    case 'key': {
      sendKey(page, 'down', step.on!);
      await rest(Math.min(4000, Math.max(50, step.ms ?? 80)));
      sendKey(page, 'up', step.on!);
      await rest(250);
      return null;
    }
    case 'scroll': {
      if (step.on) { const at = await find('see'); await rest(200); return at ? null : `“${step.on}” isn’t on this page.`; }
      const at = spotAt(step.at ?? [0.5, 0.5]);
      await show(at);
      send({ type: 'mouseMove', ...dip(at) });
      for (let left = Math.max(-10_000, Math.min(10_000, step.by!)); left;) { const one = Math.sign(left) * Math.min(120, Math.abs(left)); left -= one; send({ type: 'mouseWheel', ...dip(at), deltaX: 0, deltaY: -one * zoom, canScroll: true }); await rest(16); }
      await rest(350);
      return null;
    }
    case 'drag': {
      const a = spotAt(step.at!), b = spotAt(step.to!), button = step.right ? 'right' as const : 'left' as const, modifiers = [step.right ? 'rightbuttondown' as const : 'leftbuttondown' as const];
      await show(a);
      send({ type: 'mouseMove', ...dip(a) }); await rest(30);
      send({ type: 'mouseDown', ...dip(a), button, clickCount: 1 });
      for (let i = 1; i <= 16; i++) { await rest(how.seen ? 35 : 16); send({ type: 'mouseMove', ...dip({ x: a.x + ((b.x - a.x) * i) / 16, y: a.y + ((b.y - a.y) * i) / 16 }), button, modifiers }); }
      await rest(60);
      send({ type: 'mouseUp', ...dip(b), button, clickCount: 1 });
      if (how.seen) await show(b);
      await rest(500);
      return null;
    }
    case 'wait': await rest(Math.min(8000, Math.max(100, step.ms ?? 1000))); return null;
    case 'back': if (!page.navigationHistory.canGoBack()) return 'There is no page before this one.'; page.navigationHistory.goBack(); await rest(700); return null;
  }
}
/** Takes the pointer off the page again. */
export const unpoint = (page: WebContents) => (page.isDestroyed() ? Promise.resolve(null) : call(page, pointer, null, null));

/** Values that text can't hold, written down so the page can make them again. */
function packed(this: unknown, key: string, v: unknown): unknown {
  const raw = (this as Record<string, unknown>)[key];
  if (raw instanceof Date) return { $c: 'date', v: raw.getTime() };
  if (raw instanceof Map) return { $c: 'map', v: [...raw] };
  if (raw instanceof Set) return { $c: 'set', v: [...raw] };
  if (typeof raw === 'bigint') return { $c: 'big', v: String(raw) };
  if (raw instanceof ArrayBuffer) return { $c: 'bytes', k: 'ArrayBuffer', v: Buffer.from(raw).toString('base64') };
  if (ArrayBuffer.isView(raw)) return { $c: 'bytes', k: Buffer.isBuffer(raw) ? 'Uint8Array' : raw.constructor.name, v: Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength).toString('base64') };
  if (raw === undefined) return { $c: 'none' };
  return v;
}
/** Runs in the page: the other way round. */
function unpack(text: string): unknown {
  type Any = Record<string, any>;
  return (function back(v: any): any {
    if (Array.isArray(v)) return v.map(back);
    if (typeof v !== 'object' || v === null) return v;
    switch ((v as Any).$c) {
      case 'date': return new Date(v.v);
      case 'map': return new Map(back(v.v));
      case 'set': return new Set(back(v.v));
      case 'big': return BigInt(v.v);
      case 'none': return undefined;
      case 'bytes': { const b = Uint8Array.from(atob(v.v), (x) => x.charCodeAt(0)); return v.k === 'ArrayBuffer' ? b.buffer : new (globalThis as Any)[v.k](b.buffer); }
      default: return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)]));
    }
  })(JSON.parse(text));
}
