import { randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { PhoneMode, PhoneSays } from '../shared/phone-talk';
import { LOOK_RULES } from './phone-look';
import type { Desk } from './scanway';
import { MIC, talkPage } from './talkpage';

/** The one who turns sound into words. It hears one at a time. */
export interface Ears { begin: () => void; more: (sound: Float32Array) => void; end: () => Promise<string> }
export interface TalkDeskOptions {
  /** The name of this computer. */ computer: string; ears: Ears;
  talks: () => void; said: (text: string, mode: PhoneMode) => void; pressed: (id: string) => void;
  /** A phone opened the page, or the last one left. */ here: (yes: boolean) => void;
  now?: () => number; /** How long an answer waits for something new. */ hold?: number;
}
const QUIET = 10 * 60_000, LEFT = 30_000;
/** Three seconds of sound in one go is more than a phone ever sends. */
const MOST = 16_000 * 2 * 3;
/** One talk is at most this long, so a phone that hangs doesn't fill the memory. */
const LONGEST = 16_000 * 60 * 5;

/** Takes in what somebody says into a phone, and tells that phone what came of it. Who may knock is up to the way there. */
export class TalkDesk implements Desk {
  private last: number;
  private readonly pages = new Map<string, number>();
  private left: number | null = null;
  /** The page that talks now, and how much came. */
  private turn: { page: string; got: number } | null = null;
  private state: { v: number; words: string; busy: boolean; says: PhoneSays | null; trouble: string } = { v: 1, words: '', busy: false, says: null, trouble: '' };
  private waiting: (() => void)[] = [];
  private readonly now: () => number;
  constructor(private readonly o: TalkDeskOptions) { this.now = o.now ?? Date.now; this.last = this.now(); }

  get quiet() { return !this.turn && this.now() - this.last > QUIET; }
  get empty() { return this.left !== null && this.now() - this.left > LEFT; }

  private put(what: Partial<Omit<TalkDesk['state'], 'v'>>) { this.state = { ...this.state, ...what, v: this.state.v + 1 }; for (const f of this.waiting.splice(0)) f(); }
  words(text: string) { if (this.turn) this.put({ words: text }); }
  show(says: PhoneSays | null) { this.put({ says }); }
  /** The way is open again, for whoever comes now. */
  open() { this.last = this.now(); this.left = null; }
  /** Nobody can come anymore. */
  shut() { this.pages.clear(); if (this.turn) { this.turn = null; void this.o.ears.end().catch(() => undefined); } this.put({ words: '', busy: false, says: null, trouble: '' }); }

  private heard(page: string) {
    this.last = this.now(); this.left = null;
    const first = !this.pages.size;
    this.pages.set(page, this.last);
    if (first) this.o.here(true);
  }
  private gone(page: string) {
    if (!this.pages.delete(page)) return;
    if (this.turn?.page === page) void this.over('do', true);
    if (!this.pages.size) { this.left = this.now(); this.o.here(false); }
  }
  /** What was said is over. `drop`: it broke off, so nothing is done with it. */
  private async over(mode: PhoneMode, drop = false) {
    this.turn = null;
    this.put({ busy: !drop, trouble: '' });
    try {
      const text = (await this.o.ears.end()).trim();
      this.put({ words: '', busy: false, ...(drop || text ? {} : { trouble: 'I heard nothing. Hold the button while you talk.' }) });
      if (text && !drop) this.o.said(text, mode);
    } catch (e) { this.put({ words: '', busy: false, trouble: e instanceof Error ? e.message : String(e) }); }
  }

  async answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    const say = (status: number, text: string, more: Record<string, string> = {}) => { if (!res.headersSent && !res.destroyed) res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...more }).end(text); };
    const [at, query] = path.replace(/^\//, '').split('?', 2), asked = new URLSearchParams(query);
    if (req.method === 'GET' && at === '') {
      const nonce = randomBytes(16).toString('base64');
      return say(200, talkPage(nonce, this.o.computer), {
        'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'Permissions-Policy': 'microphone=(self)',
        'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}' 'self'; style-src 'nonce-${nonce}'; ${LOOK_RULES}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      });
    }
    if (req.method === 'GET' && at === 'mic.js') return say(200, MIC, { 'Content-Type': 'text/javascript; charset=utf-8' });
    // another page in the phone's browser can't talk along
    if (req.method !== 'POST' || req.headers.origin !== `https://${req.headers.host}`) { req.resume(); return say(req.method === 'POST' ? 403 : 404, 'There is nothing here.'); }
    const page = (asked.get('me') ?? '').slice(0, 20);
    if (!page) { req.resume(); return say(400, ''); }
    if (at === 'bye') { req.resume(); this.gone(page); return say(200, ''); }
    this.heard(page);
    if (at === 'sound') return this.sound(req, say, page);
    req.resume();
    if (at === 'now') return this.wait(res, say, Number(asked.get('v')) || 0);
    if (at === 'press') { this.o.pressed((asked.get('id') ?? '').slice(0, 200)); return say(200, ''); }
    if (at === 'on') {
      if (this.turn && this.turn.page !== page) return say(409, 'Somebody else is talking.');
      if (this.state.busy) return say(409, 'I’m still busy with your last sentence.');
      try { this.o.ears.begin(); } catch (e) { return say(409, e instanceof Error ? e.message : String(e)); }
      this.turn = { page, got: 0 };
      this.put({ words: '', says: null, trouble: '' });
      this.o.talks();
      return say(200, '');
    }
    if (at === 'off') { if (this.turn?.page === page) void this.over(asked.get('mode') === 'type' ? 'type' : 'do', asked.has('drop')); return say(200, ''); }
    return say(404, 'There is nothing here.');
  }

  /** A piece of sound: whole numbers of 16 bits, 16,000 a second. */
  private async sound(req: IncomingMessage, say: (status: number, text: string) => void, page: string) {
    const parts: Buffer[] = [];
    let size = 0;
    try { for await (const d of req as AsyncIterable<Buffer>) { size += d.length; if (size <= MOST) parts.push(d); else if (size > MOST * 20) { req.destroy(); return; } } } catch { return; }
    if (size > MOST) return say(413, '');
    if (this.turn?.page !== page) return say(409, '');
    const all = Buffer.concat(parts), n = all.length >> 1, sound = new Float32Array(n);
    for (let i = 0; i < n; i++) sound[i] = all.readInt16LE(i * 2) / 32768;
    this.turn.got += n;
    if (n && this.turn.got <= LONGEST) this.o.ears.more(sound);
    say(200, '');
  }

  /** The phone asks what is new, and the answer waits until something is. */
  private async wait(res: ServerResponse, say: (status: number, text: string, more?: Record<string, string>) => void, v: number) {
    if (this.state.v === v) await new Promise<void>((done) => { const t = setTimeout(done, this.o.hold ?? 8_000), go = () => { clearTimeout(t); done(); }; this.waiting.push(go); res.once('close', go); });
    say(200, JSON.stringify(this.state), { 'Content-Type': 'application/json' });
  }
}
