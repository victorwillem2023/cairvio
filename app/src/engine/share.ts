import { createHash } from 'node:crypto';
import { readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Held, ShareLook, SharePage } from '../shared/share';
import type { SessionState } from '../shared/types';
import { withBrief } from './pointed';
import { saveFile } from './save';
import { isPlain } from './wanted';

/**
 * An app as one page on claude.ai (an "artifact"). The agent of the session makes the page, in the folder of its session and not in
 * the project. Nothing leaves this computer before the person says yes to that very page. Then a Claude window of their own puts it
 * online: Claude Code does that only in a normal window, not in the way Cairvio starts it.
 */
export const SHARE_FILE = 'share.html';
/** What Claude takes as one page. */
export const MOST_PAGE = 16 << 20;
const LINK_FILE = 'link.txt', EARLIER_FILE = 'link-earlier.txt', PAGE_FILE = 'index.html', SENT_FILE = 'sent.txt';
const LINK = /^https:\/\/claude\.ai\/(?:code\/)?(?:public\/)?artifacts?\/[\w-]+$/;

export const ASK = 'Make one page of this app that can go on claude.ai.';
export const askFor = (file: string) => withBrief(ASK, `- Write it as one HTML file, exactly here: ${JSON.stringify(file)}. Change nothing in the project for it, and commit nothing. Scripts you need for making it go in a temporary folder.
- Everything is inside that file: scripts, styles, fonts, pictures, sounds and 3D models. It loads nothing from another site and no file beside it. It stays under 16 MB.
- It has no server there. It can't reach this computer or other sites, and alert, confirm, print and downloads don't work. What a person saves stays in their own browser. Leave out what can't work without the server, or let the page do it by itself when that is small (computer players instead of other people, for example). Never leave a button that does nothing.
- Nothing private goes in: no keys, no .env, no names, addresses, photos, scans or drawings of mine, no folder of my computer. Use made-up examples instead.
- It has a short <title>, and works on a phone.
- Don't put it online yourself. I look at it first, and press the button for that in Cairvio.
- Try the page before you say it is ready. End with what works in it, and what is different from the real app.`);
/** Asked while a question about the work was still open: this is no answer to that. */
const STILL = '\n- What you asked me before this is still open: this is no yes and no "done" to it. Ask it again when the page is there.';
export const whileWaiting = (words: string, held: Held) => (held === 'waits' ? words + STILL : words);
export const heldBy = (state: SessionState, question: string | undefined): Held => (state === 'quiet' ? null : state !== 'needs-you' ? 'works' : question === undefined || question === 'reply' ? 'waits' : 'asks');
export const REPAIR = 'Repair the page for claude.ai.';
export const repairFor = (file: string, stops: string[]) => withBrief(REPAIR, `- The page is ${JSON.stringify(file)}. Change only that file, and nothing in the project.\n- It can't go online yet:\n${stops.map((s) => `  - ${s}`).join('\n')}\n- Don't put it online yourself.`);

const mb = (n: number) => `${(n / (1 << 20)).toFixed(1)} MB`;
const ATTRIBUTE = /<(?:script|img|iframe|audio|video|source|link)\b[^>]{0,2000}?\s(?:src|href)\s*=\s*["']?([^"'\s>]+)/gi;
const IMPORT = /(?:^|[;}\n])[ \t]*import\s*(?:[\w$\s{},*]{0,500}?\bfrom\s*)?["']((?:https?:)?\/\/[^"']+|\.{0,2}\/[^"']+)["']/g;
/** Keys by their real shape. The built code of an app is full of words like "key", so those say nothing here. */
const KEYS = /\bsk-(?=[\w-]*\d)[\w-]{20,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bgithub_pat_\w{20,}|\bAKIA[A-Z0-9]{16}\b|\bAIza[\w-]{35}|\bxox[abprs]-[\w-]{10,}|\b[sr]k_live_\w{16,}|\bglpat-[\w-]{20}|\beyJ[\w-]{10,}\.eyJ[\w-]{10,}|-----BEGIN [A-Z ]{0,20}PRIVATE KEY-----|^[A-Z_]{0,40}(?:KEY|TOKEN|SECRET|PASSWORD)[A-Z_]{0,40}=\S{8,}/m;
/** An address in the app, like /users/12, is no folder of a computer. */
const HOMES = /\b[A-Z]:[\\/]{1,4}Users[\\/]{1,4}[^\\/\s"'%$<]+|(?<![\w.-])\/(?:home|Users)\/[\w.-]+\//;

/** Takes out what stands between two marks, and gives it. By hand, because a pattern is slow on marks that never close. */
function cutOut(text: string, open: RegExp, close: string): { rest: string; parts: string[] } {
  const parts: string[] = [], low = text.toLowerCase();
  let rest = '', at = 0;
  for (const m of text.matchAll(open)) {
    const from = m.index + m[0].length;
    if (m.index < at) continue;
    const to = low.indexOf(close, from);
    if (to < 0) break;
    parts.push(text.slice(from, to));
    rest += text.slice(at, from);
    at = to;
  }
  return { rest: rest + text.slice(at), parts };
}

/** What stands in the way of a page, and what the person should know about it. Read from its text; nothing of it runs. */
export function checkPage(html: string, bytes = Buffer.byteLength(html), home = homedir()): Pick<SharePage, 'stops' | 'notes'> {
  const stops: string[] = [], notes: string[] = [];
  if (!/<(?:!doctype html|html|body|script|div|canvas|main)\b/i.test(html)) stops.push('This is not a page yet.');
  if (bytes > MOST_PAGE) { stops.push(`It is ${mb(bytes)}, and a page may be ${mb(MOST_PAGE)}.`); return { stops, notes }; }
  // pictures and models inside the page are long rows of letters that can look like anything
  const text = html.replace(/[\w+/]{200,}={0,2}/g, '');
  if (KEYS.test(text)) stops.push('It holds something that looks like a password or a key.');
  if (HOMES.test(text) || (home.length > 5 && text.includes(home))) stops.push('It names a folder of your computer.');
  // what a script writes can look like a tag, so only the page itself is read for these
  const { rest, parts } = cutOut(text, /<script\b[^>]{0,2000}>/gi, '</script'), tags = cutOut(rest, /<!--/g, '-->').rest;
  const beside = new Set<string>(), others = new Set<string>();
  const hostOf = (to: string) => /^(?:https?:)?\/\/([^/?#]+)/i.exec(to)?.[1];
  const needs = (to: string) => { if (/^(?:data:|blob:|#|about:|javascript:)/i.test(to)) return; const host = hostOf(to); if (host) others.add(host); else beside.add(to.slice(0, 80)); };
  for (const [tag, to] of tags.matchAll(ATTRIBUTE)) if (!/^<link/i.test(tag) || /\brel\s*=\s*["']?(?:stylesheet|modulepreload)/i.test(tag)) needs(to!);
  for (const [, to] of tags.matchAll(/\burl\(\s*["']?([^"')\s]+)/gi)) needs(to!);
  for (const code of parts) {
    for (const [, host] of code.matchAll(/\b(?:fetch|WebSocket|EventSource)\(\s*["'`](?:https?|wss?):\/\/([^/"'`?#]+)/g)) others.add(host!);
    for (const [, to] of code.matchAll(IMPORT)) others.add(hostOf(to!) ?? to!.slice(0, 80));
    if (/^\s*\{\s*"(?:imports|scopes)"/.test(code)) for (const [, host] of code.matchAll(/"https?:\/\/([^/"]+)/g)) others.add(host!);
  }
  if (beside.size) stops.push(`It needs files that don’t come along: ${[...beside].slice(0, 3).join(', ')}.`);
  if (others.size) notes.push(`It gets something from ${[...others].slice(0, 3).join(', ')}. That may not work on claude.ai.`);
  return { stops, notes };
}

const read = (file: string) => { try { return isPlain(file) ? readFileSync(file) : null; } catch { return null; } };
const print = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** `pages`: Cairvio's own folder, with a folder in it for each project that has a page. */
export class Sharing {
  private readonly asks = new Map<string, number>();
  private readonly looks = new Map<string, string>();
  private readonly seen = new Map<string, { stamp: string; page: SharePage }>();
  constructor(private readonly pages: string, private readonly now: () => number = Date.now) {}

  folder(project: string) { return join(this.pages, createHash('sha256').update(project).digest('hex').slice(0, 16)); }

  /** The agent of this session was asked for a page. */
  asked(file: string) { this.asks.set(file, this.now()); }

  page(file: string): SharePage | null {
    let stamp: string, at: number, size: number;
    try { ({ mtimeMs: at, size } = statSync(file)); stamp = `${at} ${size}`; } catch { return null; }
    const was = this.seen.get(file);
    if (was?.stamp === stamp) return was.page;
    // far too large to read, and it can't go anyway
    const bytes = size > MOST_PAGE * 4 ? null : read(file);
    if (!bytes && size <= MOST_PAGE * 4) return null;
    const page: SharePage = { at, bytes: size, mark: bytes ? print(bytes) : '', ...(bytes ? checkPage(bytes.toString('utf8'), size) : { stops: [`It is ${mb(size)}, and a page may be ${mb(MOST_PAGE)}.`], notes: [] }) };
    this.seen.set(file, { stamp, page });
    return page;
  }

  /** Where the page stands. While a new address isn't there yet, the earlier one still counts. */
  link(project: string): ShareLook['link'] {
    for (const name of [LINK_FILE, EARLIER_FILE]) {
      const file = join(this.folder(project), name), url = read(file)?.toString('utf8').trim() ?? '';
      // a Claude window wrote it, so only an address of a page on claude.ai counts
      if (LINK.test(url)) return { url, at: statSync(file).mtimeMs };
    }
    return null;
  }

  private sent(project: string) {
    const [at, mark, fresh] = read(join(this.folder(project), SENT_FILE))?.toString('utf8').split(' ') ?? [];
    return { at: Number(at) || 0, mark, fresh: fresh === 'new' };
  }

  look(project: string, file: string): Omit<ShareLook, 'held'> {
    const page = this.page(file), link = this.link(project), sent = this.sent(project), asked = this.asks.get(file) ?? 0;
    return {
      page, asked: asked > (page?.at ?? 0), looked: Boolean(page && this.looks.get(file) === page.mark), link,
      // it waits only for the page that lies here: after a change the person decides again
      sent: Boolean(page && page.mark === sent.mark && sent.at > (link?.at ?? 0)), newer: Boolean(page && page.mark !== sent.mark),
    };
  }

  /** A copy of the page for the person to look at. A yes is only for what this showed. */
  show(file: string): string {
    const bytes = read(file), copy = join(this.pages, 'look', PAGE_FILE);
    if (!bytes) throw Error('The page isn’t there anymore. Have it made again.');
    saveFile(copy, bytes);
    this.looks.set(file, print(bytes));
    return copy;
  }

  /**
   * Lays the page ready that the person said yes to, and gives the folder and the words for the Claude window. `mark`: the page they
   * saw. `fresh`: on a new address, also when it had one.
   */
  ready(project: string, file: string, mark: string, fresh = false): { folder: string; words: string } {
    const page = this.page(file), bytes = read(file);
    if (!page || !bytes) throw Error('The page isn’t there anymore. Have it made again.');
    if (page.mark !== mark || print(bytes) !== mark) throw Error('The page changed meanwhile. Look at it again before you say yes.');
    const sent = this.sent(project), again = sent.mark === mark && this.look(project, file).sent;
    // the same page that got a yes before may go once more, when its window was closed
    if (this.looks.get(file) !== mark && !again) throw Error('Look at the page first.');
    if (page.stops.length) throw Error(page.stops[0]);
    const folder = this.folder(project), anew = fresh || (again && sent.fresh), link = this.link(project), at = join(folder, LINK_FILE);
    if (anew && link && LINK.test(read(at)?.toString('utf8').trim() ?? '')) renameSync(at, join(folder, EARLIER_FILE));
    else if (!link) rmSync(at, { force: true });
    saveFile(join(folder, PAGE_FILE), bytes);
    saveFile(join(folder, SENT_FILE), `${this.now()} ${mark}${anew ? ' new' : ''}`);
    return { folder, words: wordsFor(anew ? null : link?.url ?? null) };
  }

  /** The window didn't open, or the person waits for it no longer. */
  stop(project: string) { rmSync(join(this.folder(project), SENT_FILE), { force: true }); }
}

/** For the Claude window. No quotes, percent signs or ampersands: on Windows these words go through cmd. */
export const wordsFor = (link: string | null) => `${link ? `Update my artifact ${link} with the page index.html in this folder.` : 'Publish the page index.html in this folder as a new artifact.'} Keep it private and change nothing in the page. When it is online, write only its address in link.txt in this folder${link ? ', also when it is the same address' : ''}. If you cannot publish artifacts here, say why in plain words and stop.`;
/** The one file it may write without asking. */
export const MAY_WRITE = `Edit(${LINK_FILE})`;
