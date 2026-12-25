import type { NativeImage, WebContents } from 'electron';
import alegreya from '@fontsource/alegreya/files/alegreya-latin-400-normal.woff2?inline';
import nunito from '@fontsource/nunito/files/nunito-latin-400-normal.woff2?inline';
import oxanium from '@fontsource/oxanium/files/oxanium-latin-400-normal.woff2?inline';
import pixelify from '@fontsource/pixelify-sans/files/pixelify-sans-latin-600-normal.woff2?inline';
import shrikhand from '@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2?inline';
import { FAMILY } from '../engine/style-dress';
import { aboutMix, type StyleMaker, type StyleShelf } from '../engine/style-words';
import { bare, Wardrobe, type Page } from '../engine/wardrobe';
import { nameOf, toMix, toShown, type Tried } from '../shared/style';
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
const FILES = { pixel: pixelify, book: alegreya, soft: nunito, tech: oxanium, poster: shrikhand };
const face = (kind: keyof typeof FILES) => `@font-face{font-family:'${FAMILY[kind].name}';src:url(${FILES[kind]}) format('woff2')}`;
const GONE = 'Your app isn’t running.';

const pageOf = (page: WebContents, busy: () => boolean): Page => ({
  isDestroyed: () => page.isDestroyed(), busy,
  insertCSS: (css) => page.insertCSS(css),
  removeInsertedCSS: (key) => page.removeInsertedCSS(key),
  ask: <T,>(code: string) => page.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]) as Promise<T>,
  // not when it starts: an outside link and a download start too, and leave the page as it is
  onReplaced: (run) => { page.on('did-navigate', run); },
  onReady: (run) => { page.on('dom-ready', run); },
});

export function handleStyle(handle: Handle, w: With) {
  let now: { page: WebContents; its: Wardrobe } | null = null;
  const at = (session: string): { live: LiveApp; page: WebContents; its: Wardrobe } | null => {
    const live = w.live(session), page = live?.web;
    if (!live || !page) return null;
    if (now?.page !== page) { const its = new Wardrobe(pageOf(page, () => live.web === page && live.busy), () => w.shelf.all, face); now = { page, its }; live.undress = () => (live.web === page ? its.off() : Promise.resolve(() => Promise.resolve())); }
    return { live, page, its: now.its };
  };
  handle('style-own', () => w.shelf.own);
  handle('style-last', (session: string) => w.shelf.last(w.project(session)));
  handle('style-wear', async (session: string, said: unknown): Promise<Tried | null> => {
    const mix = said === null ? null : toMix(said, w.shelf.all), here = at(session);
    if (!here) return null;
    const tried = await here.its.wear(mix);
    // what was tried last is only handy, so a file that can't be read now doesn't stop the trying
    if (tried && mix) try { w.shelf.use(w.project(session), mix); } catch { /* it isn't remembered this time */ }
    return tried;
  });
  handle('style-make', async (session: string, words: unknown, from?: unknown, picture?: unknown) => {
    const said = typeof words === 'string' ? words.trim().slice(0, 300) : '', shown = toShown(picture) ?? undefined;
    if (picture && !shown) throw Error('This picture can’t be read here. Try a screenshot of it.');
    if (!said && !shown) throw Error('Say in a few words how it should look, or show a picture.');
    // before anything is spent on it
    w.shelf.check();
    const old = w.shelf.own.find((s) => s.id === from), made = await w.maker(w.project(session), said, old, shown);
    // a style that is changed keeps its place, so a mix with it changes along
    const style = old ? { ...made, id: old.id, words: [old.words || old.name, said].filter(Boolean).join('. ').slice(0, 300) } : made;
    w.shelf.keep(style);
    return style;
  });
  handle('style-forget', (id: unknown) => { w.shelf.forget(String(id)); return w.shelf.own; });
  handle('style-hand', async (session: string, said: unknown): Promise<Pointed> => {
    const mix = toMix(said, w.shelf.all), here = at(session);
    if (!mix || !here) throw Error(GONE);
    const { live, page, its } = here;
    await its.wear(mix);
    const { worn } = its;
    if (!worn) throw Error(GONE);
    const shot = await page.capturePage(), again = await bare(() => its.off());
    let plain: NativeImage;
    try { plain = await page.capturePage(); } finally { await again(); }
    const { width } = plain.getSize(), small = width > 1400 ? plain.resize({ width: 1400 }) : plain;
    const look = await live.told(nameOf(mix, w.shelf.all), { page: page.getURL(), ...aboutMix(mix, w.shelf.all, worn.dress.changed, worn.hard), pictures: 'The .png is the preview, and the .jpg that ends in "now" is the app as it is.' }, shot, [{ name: 'now', jpeg: small.toJPEG(85) }]);
    try { w.shelf.use(w.project(session), null); } catch { /* the look is handed over all the same */ }
    return w.forWindow(look);
  });
}
