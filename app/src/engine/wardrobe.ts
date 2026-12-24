import { dress, type Dress } from './style-dress';
import { readStyle, readText, signOf, type PageStyle } from './style-page';
import type { Hard, Mix, Style, Tried } from '../shared/style';

/** What a style needs of the page it is laid over. */
export interface Page {
  isDestroyed(): boolean;
  /** Something plays in it that began before there was a style, such as a test. */
  busy(): boolean;
  insertCSS(css: string): Promise<string>;
  removeInsertedCSS(key: string): Promise<void>;
  /** Asks something in a world of its own: the app's scripts can't see it. */
  ask<T>(code: string): Promise<T>;
  /** The page is another one now, or the same one from the start. Not when a link only opened elsewhere, or a download began. */
  onReplaced(run: () => void): void;
  /** Its text is there, and it is about to be shown. */
  onReady(run: () => void): void;
}
/** A button that fades from one colour to the next is measured after that. */
const SETTLED = 420;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A style on one page. It lives in the page's own memory only: the app's files, and what the app keeps, are never touched. */
export class Wardrobe {
  private key: string | null = null;
  private read: { sign: string; page: PageStyle } | null = null;
  private on: Dress | null = null;
  private hard: Hard[] = [];
  /** One thing at a time is laid on or taken off; the newest one counts. */
  private queue: Promise<unknown> = Promise.resolve();
  private nth = 0;
  /** How many want to see the app as it is now, such as a test. Meanwhile nothing is laid on, also not on a page that loads. */
  private held = 0;
  private freed: (() => void)[] = [];
  constructor(readonly page: Page, private readonly styles: () => Style[], private readonly face: Parameters<typeof dress>[3]) {
    page.onReplaced(() => { this.key = null; this.read = null; });
    // a change that loads the page again shows it without the style for as short as can be
    page.onReady(() => { void this.inTurn(() => this.lay()).catch(() => undefined); });
  }
  /** What is worn now, for the agent. */
  get worn(): { dress: Dress; hard: Hard[] } | null { return this.on && { dress: this.on, hard: this.hard }; }
  private inTurn<T>(work: () => Promise<T>): Promise<T> { const next = this.queue.then(work, work); this.queue = next.catch(() => undefined); return next; }
  private async lay() { if (this.on && !this.key && !this.held && !this.page.isDestroyed()) this.key = await this.page.insertCSS(this.on.css); }
  private async take() { const { key } = this; this.key = null; if (key) await this.page.removeInsertedCSS(key).catch(() => undefined); }
  private async free() { for (;;) { if (this.held) await new Promise<void>((r) => this.freed.push(r)); else if (this.page.busy()) await wait(300); else return; } }

  async wear(mix: Mix | null): Promise<Tried | null> {
    const nth = ++this.nth;
    // taking it off never waits
    if (mix) await this.free();
    const worn = await this.inTurn(async () => {
      if (nth !== this.nth || this.page.isDestroyed()) return false;
      if (!mix) { this.on = null; this.hard = []; await this.take(); return false; }
      const sign = await this.page.ask<string>(`(${signOf.toString()})()`);
      if (this.read?.sign !== sign) {
        // the app as it is by itself, or a style would be laid over a style
        const was = Boolean(this.key);
        await this.take();
        if (was) await wait(SETTLED);
        this.read = { sign, page: await this.page.ask<PageStyle>(`(${readStyle.toString()})()`) };
        await this.page.ask(`(${readText.toString()})(true)`);
      }
      const old = this.key;
      this.on = dress(this.read.page, mix, this.styles(), this.face);
      // someone began to look at the app as it is meanwhile: it goes on after that
      if (this.held) return true;
      // the new one goes on before the old one goes off, so nothing flashes
      this.key = await this.page.insertCSS(this.on.css);
      if (old) await this.page.removeInsertedCSS(old).catch(() => undefined);
      return true;
    });
    if (!worn) return null;
    await wait(SETTLED);
    if (nth !== this.nth || this.page.isDestroyed()) return null;
    const { hard, onPicture } = await this.page.ask<{ hard: Hard[]; onPicture: number }>(`(${readText.toString()})(false)`);
    if (nth !== this.nth) return null;
    this.hard = hard;
    return { reached: this.on?.reached ?? 0, hard, onPicture };
  }
  /** Off for a while, with what ends that. What is worn by then goes on again. */
  async off(): Promise<() => Promise<void>> {
    this.held++;
    if (this.key) { await this.inTurn(() => this.take()); await wait(120); } else await this.inTurn(() => this.take());
    let done = false;
    return async () => {
      if (done) return;
      done = true;
      if (--this.held) return;
      for (const go of this.freed.splice(0)) go();
      await this.inTurn(() => this.lay()).catch(() => undefined);
    };
  }
}

/** Takes something off for a while, but waits no longer than `most`: an app that hangs holds nobody up. What comes off later goes on again by itself. */
export async function bare(off: (() => Promise<() => Promise<void>>) | null, most = 1500): Promise<() => Promise<void>> {
  if (!off) return () => Promise.resolve();
  const soon = <T,>(what: Promise<T>) => { let t: NodeJS.Timeout; return Promise.race([what.catch(() => null), new Promise<null>((r) => { t = setTimeout(() => r(null), most); })]).finally(() => clearTimeout(t)); };
  const taking = off();
  const again = await soon(taking);
  return async () => { if (again) await soon(again()); else void taking.then((late) => late(), () => undefined).catch(() => undefined); };
}
