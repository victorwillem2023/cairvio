import type { NativeImage, WebContents } from 'electron';
import alegreya from '@fontsource/alegreya/files/alegreya-latin-400-normal.woff2?inline';
import nunito from '@fontsource/nunito/files/nunito-latin-400-normal.woff2?inline';
import oxanium from '@fontsource/oxanium/files/oxanium-latin-400-normal.woff2?inline';
import pixelify from '@fontsource/pixelify-sans/files/pixelify-sans-latin-600-normal.woff2?inline';
import shrikhand from '@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2?inline';
import { dress, FAMILY, type Dress } from '../engine/style-dress';
import { readStyle, readText, signOf, type PageStyle } from '../engine/style-page';
import { aboutMix, type StyleMaker, type StyleShelf } from '../engine/style-words';
import { nameOf, toMix, type Hard, type Mix, type Tried } from '../shared/style';
import type { Pointed } from '../shared/types';
import type { LiveApp, PointedAt } from './live';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  /** The app of this session, when that is what the window shows. */
  live: (session: string) => LiveApp | null;
  project: (session: string) => string;
  forWindow: (p: PointedAt) => Pointed;
  shelf: StyleShelf; maker: StyleMaker;
}
/** A world of its own in the page: the app's scripts can't see what is asked there. */
const WORLD = 1208;
/** A button that fades from one colour to the next is measured after that. */
const SETTLED = 420;
const FILES = { pixel: pixelify, book: alegreya, soft: nunito, tech: oxanium, poster: shrikhand };
const face = (kind: keyof typeof FILES) => `@font-face{font-family:'${FAMILY[kind].name}';src:url(${FILES[kind]}) format('woff2')}`;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const GONE = 'Your app isn’t running.';

/** A style on one page. It lives in the page's own memory only: the app's files, and what the app keeps, are never touched. */
class Wardrobe {
  private key: string | null = null;
  private read: { sign: string; page: PageStyle } | null = null;
  private mix: Mix | null = null;
  on: Dress | null = null;
  hard: Hard[] = [];
  /** One thing at a time is laid on or taken off; the newest one counts. */
  private queue: Promise<unknown> = Promise.resolve();
  private nth = 0;
  constructor(readonly page: WebContents, private readonly shelf: StyleShelf) {
    page.on('did-start-navigation', (e) => { if (e.isMainFrame && !e.isSameDocument) { this.key = null; this.read = null; } });
    // a change that loads the page again shows it without the style for as short as can be
    page.on('dom-ready', () => { if (this.on) void this.inTurn(() => this.lay()); });
  }
  private inTurn<T>(work: () => Promise<T>): Promise<T> { const next = this.queue.then(work, work); this.queue = next.catch(() => undefined); return next; }
  private ask<T>(code: string): Promise<T> { return this.page.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]) as Promise<T>; }
  private async lay() { if (this.on && !this.key) this.key = await this.page.insertCSS(this.on.css); }
  private async take() { const { key } = this; this.key = null; if (key) await this.page.removeInsertedCSS(key).catch(() => undefined); }

  async wear(mix: Mix | null): Promise<Tried | null> {
    const nth = ++this.nth;
    const worn = await this.inTurn(async () => {
      if (nth !== this.nth || this.page.isDestroyed()) return false;
      this.mix = mix;
      if (!mix) { this.on = null; this.hard = []; await this.take(); return false; }
      const sign = await this.ask<string>(`(${signOf.toString()})()`);
      if (this.read?.sign !== sign) {
        // the app as it is by itself, or a style would be laid over a style
        const was = Boolean(this.key);
        await this.take();
        if (was) await wait(SETTLED);
        this.read = { sign, page: await this.ask<PageStyle>(`(${readStyle.toString()})()`) };
        await this.ask(`(${readText.toString()})(true)`);
      }
      const old = this.key;
      this.on = dress(this.read.page, mix, this.shelf.all, face);
      // the new one goes on before the old one goes off, so nothing flashes
      this.key = await this.page.insertCSS(this.on.css);
      if (old) await this.page.removeInsertedCSS(old).catch(() => undefined);
      return true;
    });
    if (!worn) return null;
    await wait(SETTLED);
    if (nth !== this.nth || this.page.isDestroyed()) return null;
    const { hard, onPicture } = await this.ask<{ hard: Hard[]; onPicture: number }>(`(${readText.toString()})(false)`);
    if (nth !== this.nth) return null;
    this.hard = hard;
    return { reached: this.on?.reached ?? 0, hard, onPicture };
  }
  /** Off for a moment, with what puts it on again. */
  async off(): Promise<() => Promise<void>> {
    const mix = this.mix;
    if (!this.on || !mix) return () => Promise.resolve();
    await this.inTurn(() => this.take());
    await wait(120);
    return async () => { if (this.mix === mix && !this.page.isDestroyed()) await this.inTurn(() => this.lay()).catch(() => undefined); };
  }
}

export function handleStyle(handle: Handle, w: With) {
  let now: Wardrobe | null = null;
  const at = (session: string): { live: LiveApp; its: Wardrobe } | null => {
    const live = w.live(session), page = live?.web;
    if (!live || !page) return null;
    if (now?.page !== page) { const its = now = new Wardrobe(page, w.shelf); live.undress = () => (live.web === its.page ? its.off() : Promise.resolve(() => Promise.resolve())); }
    return { live, its: now };
  };
  handle('style-own', () => w.shelf.own);
  handle('style-last', (session: string) => w.shelf.last(w.project(session)));
  handle('style-wear', async (session: string, said: unknown): Promise<Tried | null> => {
    const mix = said === null ? null : toMix(said, w.shelf.all), its = at(session)?.its;
    if (!its) return null;
    const tried = await its.wear(mix);
    if (tried && mix) w.shelf.use(w.project(session), mix);
    return tried;
  });
  handle('style-make', async (session: string, words: unknown, from?: unknown) => {
    const said = typeof words === 'string' ? words.trim().slice(0, 300) : '';
    if (!said) throw Error('Say in a few words how it should look.');
    const old = w.shelf.own.find((s) => s.id === from), made = await w.maker(w.project(session), said, old);
    // a style that is changed keeps its place, so a mix with it changes along
    const style = old ? { ...made, id: old.id, words: `${old.words ?? old.name}. ${said}`.slice(0, 300) } : made;
    w.shelf.keep(style);
    return style;
  });
  handle('style-forget', (id: unknown) => { w.shelf.forget(String(id)); return w.shelf.own; });
  handle('style-hand', async (session: string, said: unknown): Promise<Pointed> => {
    const mix = toMix(said, w.shelf.all), here = at(session);
    if (!mix || !here) throw Error(GONE);
    const { live, its } = here;
    await its.wear(mix);
    if (!its.on) throw Error(GONE);
    const shot = await its.page.capturePage(), again = await its.off();
    let bare: NativeImage;
    try { bare = await its.page.capturePage(); } finally { await again(); }
    const { width } = bare.getSize(), small = width > 1400 ? bare.resize({ width: 1400 }) : bare;
    const look = await live.told(nameOf(mix, w.shelf.all), { page: its.page.getURL(), ...aboutMix(mix, w.shelf.all, its.on.changed, its.hard), pictures: 'The .png is the preview, and the .jpg that ends in "now" is the app as it is.' }, shot, [{ name: 'now', jpeg: small.toJPEG(85) }]);
    w.shelf.use(w.project(session), null);
    return w.forWindow(look);
  });
}
