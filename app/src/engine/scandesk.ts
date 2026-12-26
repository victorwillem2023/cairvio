import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, join } from 'node:path';
import type { Readable } from 'node:stream';
import type { PhoneWay } from '../shared/types';
import { LOOK_RULES, phoneNote } from './phone-look';
import { keepScan, Refused, type Kept } from './scan';
import { scanPage } from './scanpage';

/** Where scans go: a talk that is there, or the words for a new one in a project. */
export interface Into { key: string; name: string }
/** Tells one place from another on the page of the phone, without saying which it is. */
const markOf = (into: Into) => createHash('sha256').update(into.key).digest('hex').slice(0, 12);
/** So many files wait at most until the person sends them along. */
const MOST = 40;
/** Without a word from the page on the phone for this long, the phone has to be asked again. It says nothing while the phone's camera is open or its screen is off. */
const QUIET = 10 * 60_000;
/** The page on the phone was closed. A page that only loads again is back sooner than this. */
const LEFT = 30_000;

/**
 * Takes in what a phone sends, for the one place the person chose in the window. Who may knock is up to the link with the phone: it
 * calls `answer` only for a phone that is let in.
 */
export class ScanDesk {
  private into: Into | null = null;
  private last = 0;
  /** The pages that are open on phones, and when each was heard. A phone says nothing while its camera is open. */
  private readonly pages = new Map<string, number>();
  /** When the last of them closed. */
  private left: number | null = null;
  private readonly waiting = new Map<string, Kept[]>();
  private coming = 0;
  constructor(private readonly folder: string, private readonly came: (key: string) => void, private readonly now = Date.now, /** So long an upload may stand still: a phone that is gone says nothing. */ private readonly patience = 60_000) {}

  private heard(page = '') { this.last = this.now(); this.left = null; if (page) this.pages.set(page, this.last); }
  private closed(page: string) {
    this.pages.delete(page);
    for (const [p, at] of this.pages) if (this.now() - at > QUIET) this.pages.delete(p);
    if (!this.pages.size) this.left = this.now();
  }
  open(into: Into) { this.into = into; this.heard(); }
  close() { this.into = null; }
  /** Nothing is expected, and nothing is on its way. */
  get quiet() { return !this.coming && (!this.into || this.now() - this.last > QUIET); }
  /** Every page on a phone was closed, a while ago. */
  get empty() { return !this.coming && this.left !== null && this.now() - this.left > LEFT; }
  /** What waits for this place, also after the person looked elsewhere in between. */
  list(key: string): Kept[] { return this.waiting.get(key) ?? []; }
  /** Something the person adds on this computer. It waits with what the phone sends. */
  async put(into: Into, name: string, from: Readable): Promise<void> {
    if ((this.waiting.get(into.key)?.length ?? 0) + this.coming >= MOST) { from.destroy(); throw new Refused('Send these along first. After that there is room for more.'); }
    this.coming++;
    try { this.add(into.key, await keepScan(from, join(this.folder, into.key), name, 'A file', true)); } finally { from.destroy(); this.coming--; }
  }
  private add(key: string, kept: Kept) { this.waiting.set(key, [...this.list(key), kept]); this.came(key); }
  /** It went along with the person's words, or they left it out. */
  gone(id: string): Kept | undefined {
    for (const [key, all] of this.waiting) {
      const it = all.find((k) => k.id === id);
      if (!it) continue;
      this.waiting.set(key, all.filter((k) => k !== it));
      this.came(key);
      return it;
    }
    return undefined;
  }

  /** One request of the phone. `path`: what comes after the place of these pages, such as "" or "send". */
  async answer(req: IncomingMessage, res: ServerResponse, path: string): Promise<void> {
    const say = (status: number, text: string, more: Record<string, string> = {}) => {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', ...more }).end(text);
    };
    // what still comes in isn't read, so the line closes with the answer
    const no = (status: number, why: string) => { say(status, why, { Connection: 'close' }); req.resume(); setTimeout(() => req.destroy(), 2000).unref(); };
    if (this.into && this.now() - this.last > QUIET) this.into = null;
    const { into } = this;
    const [at, query] = path.replace(/^\//, '').split('?', 2);
    if (at === '' && req.method === 'GET') {
      if (!into) return say(200, phoneNote('Not open right now', 'Press “Scan with your phone” in Cairvio first, and open this page again.'), { 'Content-Type': 'text/html; charset=utf-8' });
      this.heard();
      const nonce = randomBytes(16).toString('base64');
      return say(200, scanPage(nonce, into.name, markOf(into)), {
        'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY',
        'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; ${LOOK_RULES}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
      });
    }
    if (!['send', 'here', 'bye'].includes(at!) || req.method !== 'POST') return no(404, 'There is nothing here.');
    // another page in the phone's browser can't send something along
    const { origin, host } = req.headers;
    if (origin !== `http://${host}` && origin !== `https://${host}`) return no(403, 'Not allowed.');
    if (at !== 'send') { req.resume(); const page = (query ?? '').slice(0, 20); if (at === 'here') this.heard(page); else this.closed(page); return say(200, ''); }
    if (!into) return no(409, 'Press “Scan with your phone” in Cairvio first, and try again.');
    // the page says where it goes, and that can have changed since it was opened
    const said = new URLSearchParams(query), meant = said.get('to');
    if (meant && meant !== markOf(into)) return no(409, `Cairvio asks for scans for “${into.name}” now. Open this page again to send them there.`);
    const here = this.waiting.get(into.key) ?? [];
    if (here.length + this.coming >= MOST) return no(409, 'Send these along in Cairvio first. After that there is room for more.');
    const name = said.get('name') ?? '';
    this.coming++;
    req.setTimeout(this.patience, () => req.destroy());
    try {
      const kept = await keepScan(req, join(this.folder, into.key), name, name.replace(/\.\w+$/, '').replace(/[^\w ]/g, '').slice(0, 40) || 'Scan');
      this.heard();
      this.add(into.key, kept);
      say(200, 'ok');
    } catch (e) {
      if (res.headersSent || res.destroyed) return;
      no(e instanceof Refused ? 422 : 500, e instanceof Refused ? e.message : 'Your computer couldn’t keep this file.');
    } finally { this.coming--; }
  }
}

/** What the person sends along goes to the folder its agent may read. All of it or nothing, so a file that is held on to can be sent again. */
export function moveTo(files: string[], folder: string): string[] {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const to = files.map((f) => join(folder, basename(f)));
  try { files.forEach((f, i) => copyFileSync(f, to[i]!)); } catch (e) { for (const f of to) rmSync(f, { force: true }); throw e; }
  // one that can't go now goes when Cairvio starts again
  for (const f of files) try { rmSync(f, { force: true }); } catch { /* held by another program */ }
  return to;
}

/** In practice this computer plays the phone: the page is there for its own browser only. */
export function practiceWay(): (desk: ScanDesk) => Promise<PhoneWay> {
  const secret = randomBytes(9).toString('base64url');
  let up: Promise<PhoneWay> | null = null;
  return (desk) => (up ??= new Promise((done, fail) => {
    const server = createServer((req, res) => {
      const path = req.url ?? '', here = `/${secret}/`;
      // the name has to be ours as well, so no page of elsewhere gets in by giving its own name this address
      if (!path.startsWith(here) || !/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? '')) { res.writeHead(404).end(); return; }
      void desk.answer(req, res, path.slice(here.length));
    });
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/${secret}/` }));
    server.unref();
  }));
}
