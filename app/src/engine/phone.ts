import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, request as plainRequest, type ClientRequest, type IncomingHttpHeaders, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from 'node:http';
import { request as safeRequest } from 'node:https';
import { isIPv4, type AddressInfo } from 'node:net';
import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';
import { pipeline, Transform, type Duplex } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { MOST_EVENTS, type PhoneEvent, type PhoneState, type ServerLine } from '../shared/phone';
import type { Fix } from '../shared/played';
import { localAddress } from './live';
import { serverLine, short, tail, type Heard } from './phone-log';
import { OWN, watchScript } from './phone-watch';

export interface Door { state(): PhoneState; clear(): void; close(): Promise<void> }
export interface DoorOptions {
  /** The app on this computer. Its path is where the phone lands. */
  target: string;
  /** Pages of Cairvio itself for the phone, in place of an app. Then `target` only says where the phone lands. */
  pages?: (req: IncomingMessage, res: ServerResponse) => void;
  address?: string;
  /** The file the app's server writes to. */
  log?: string | null;
  changed: (s: PhoneState) => void;
  /** The location to play to the page. Null: the phone's own counts. */
  place?: () => Fix | null;
  /** After how long without a word the phone counts as gone. */
  goneAfter?: number;
  /** How long a page may stay silent before the window hears that nothing can look into it. */
  blindAfter?: number;
}
type Request = Extract<PhoneEvent, { kind: 'request' }>;

const CODES = `${OWN}in/`;
const MOST_TRIES = 10;
const MOST_REPORT = 64 * 1024;
const MOST_SERVER_LINES = 20;
/** The phone went to another page before the app had answered. That is no fault of the app. */
const LEFT = 'The phone stopped waiting for the answer.';

// ---- which address the phone can reach

const VIRTUAL = /vethernet|wsl|docker|vmware|virtualbox|vbox|hyper-v|vpn|tailscale|zerotier|wireguard|hamachi|nordlynx|loopback|bluetooth|^(?:wg|tun|tap|utun|br-|bridge|veth|virbr|ham|ppp|lxc|podman)/i;
/** VirtualBox names its adapter "Ethernet 2", so its hardware address has to tell. */
const VIRTUAL_MAC = /^(?:0a:00:27|00:50:56|00:15:5d|02:42)/i;
const isPrivate = (ip: string) => /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);

/** The address a phone on the same network most likely reaches: a real adapter before a virtual one, a private address before a public one. */
export function pickAddress(all: Record<string, Pick<NetworkInterfaceInfo, 'address' | 'family' | 'internal' | 'mac'>[] | undefined>): string | null {
  const found = Object.entries(all).flatMap(([name, list]) => (list ?? [])
    .filter((n) => n.family === 'IPv4' && !n.internal && !n.address.startsWith('169.254.'))
    // 100.64.0.0/10 is what Tailscale hands out
    .map((n) => ({ ip: n.address, rank: (VIRTUAL.test(name) || VIRTUAL_MAC.test(n.mac) || /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(n.address) ? 4 : 0) + (isPrivate(n.address) ? 0 : 2) + (/^(?:wi-?fi|wlan|wl|en|eth)/i.test(name) ? 0 : 1) })));
  return found.sort((a, b) => a.rank - b.rank)[0]?.ip ?? null;
}
export const lanAddress = (): string | null => pickAddress(networkInterfaces());

// ---- small things about http

const HOP = ['connection', 'keep-alive', 'proxy-connection', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'];
/** The headers that belong to the message, without those of this one connection. */
function endToEnd(headers: IncomingHttpHeaders): OutgoingHttpHeaders {
  // without its length nobody knows where a message ends, so that stays whatever the sender says
  const drop = new Set([...HOP, ...String(headers.connection ?? '').toLowerCase().split(',').map((n) => n.trim()).filter((n) => n !== 'content-length')]);
  return Object.fromEntries(Object.entries(headers).filter(([k, v]) => v !== undefined && !drop.has(k)));
}
const page = (words: string, more = '') => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Cairvio</title><body style="font:18px system-ui;margin:3em 1.5em">${words}${more}</body></html>`;
const PAGE = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' };
const REFUSED = page('<p>Scan the code in Cairvio to open the app here.</p>');
const DEAD = page('<p>The app doesn’t answer.</p><p>Is it still running on the computer?</p>');

/** What asks for html, but not from code that says so itself (jQuery and the like). An Android app that shows pages puts its own name in that header. It can be a page, or a piece of one. */
const maybePage = (req: IncomingMessage) => /^text\/html\b/.test(String(req.headers.accept ?? '')) && !/^XMLHttpRequest$/i.test(String(req.headers['x-requested-with'] ?? ''));
function useOf(req: IncomingMessage): Request['use'] {
  const dest = req.headers['sec-fetch-dest'], accept = String(req.headers.accept ?? '');
  if (dest) return /^(?:document|iframe|frame)$/.test(String(dest)) ? 'page' : dest === 'empty' ? 'data' : 'file';
  // A browser leaves that header out on plain http to another computer, which is what a phone does here.
  // It does say there that it would rather have https, and only for a page. Safari too: CachedResourceLoader.cpp in WebKit.
  if (maybePage(req) && req.headers['upgrade-insecure-requests'] === '1') return 'page';
  if (req.method !== 'GET' && req.method !== 'HEAD') return 'data';
  return /^(?:image|font|audio|video|text\/css)\b/.test(accept) || /\.(?:m?[jt]sx?|css|scss|vue|svelte|map|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|otf|mp[34]|webm|wasm|webmanifest)$/i.test(req.url!.split('?')[0]!) ? 'file' : 'data';
}
const isFile = (type: string) => /^(?:image|font|audio|video)\/|^text\/css|javascript|wasm/i.test(type);

/** A browser refuses these names on plain http, so on the phone such a cookie has another one. */
const SAFE_NAME = /^\s*(__(?:Host|Secure)-)/i, PHONE_NAME = /^\s*cairvio-(__(?:Host|Secure)-)/i;
/** The app thinks it is reached at its own address, so its cookies have to fit the phone's plain http. */
function cookieFor(line: string): string | null {
  if (/^\s*cairvio_\d+\s*=/.test(line)) return null;
  // SameSite=None and Partitioned are only valid beside Secure
  return line.split(';').filter((part, i) => i === 0 || !/^\s*(?:domain\s*=|secure\s*$|partitioned\s*$|samesite\s*=\s*none\s*$)/i.test(part)).join(';').replace(SAFE_NAME, 'cairvio-$1');
}

/** Lets the one script and its reports through, and changes nothing where they already may. `nonce` goes on the script's tag. */
export function policyFor(header: string, door: string): { header: string; nonce: string | null } {
  let nonce: string | null = null;
  const policies = header.split(',').map((policy) => {
    const parts = policy.split(';').map((d) => d.trim()).filter((d) => d && !/^upgrade-insecure-requests\b/i.test(d)).map((d) => d.split(/\s+/));
    const of = (...names: string[]) => names.map((n) => parts.find((d) => d[0]!.toLowerCase() === n)).find(Boolean);
    const allow = (own: string, rule: string[] | undefined, source: string) => {
      if (!rule) return;
      const now = rule.slice(1).filter((s) => s.toLowerCase() !== "'none'");
      // the rule for everything keeps its words: only a narrower one is laid beside it
      if (rule[0]!.toLowerCase() === 'default-src') parts.push([own, ...now, source]);
      else rule.splice(1, rule.length, ...now, source);
    };
    const open = (rule: string[] | undefined) => !rule || rule.some((s) => /^(?:'self'|\*|http:)$/i.test(s));
    const script = of('script-src-elem', 'script-src', 'default-src');
    const given = script?.map((s) => /^'nonce-([\w+/=-]+)'$/i.exec(s)?.[1]).find(Boolean);
    const strict = script?.some((s) => /^'strict-dynamic'$/i.test(s));
    if (given && (nonce === null || nonce === given)) nonce = given;
    else if (strict) { nonce ??= randomBytes(16).toString('base64'); allow('script-src', script, `'nonce-${nonce}'`); }
    else if (!open(script)) allow('script-src', script, `${door}${OWN}watch.js`);
    const connect = of('connect-src', 'default-src');
    if (!open(connect)) { allow('connect-src', connect, `${door}${OWN}events`); allow('connect-src', of('connect-src'), `${door}${OWN}place`); }
    return parts.map((d) => d.join(' ')).join('; ');
  });
  return { header: policies.filter(Boolean).join(', '), nonce };
}

const TAG_REST = `(?:"[^"]*"|'[^']*'|[^>"'])*>`;
const HEAD = new RegExp(`^(?:\\xEF\\xBB\\xBF)?(?:\\s+|<!--[\\s\\S]*?-->|<!doctype[^>]*>)*(?:<html(?=[\\s>])${TAG_REST}(?:\\s+|<!--[\\s\\S]*?-->)*)?(<head(?=[\\s>])${TAG_REST})?`, 'i');
const META = new RegExp(`<meta(?=[^>]*\\bhttp-equiv\\s*=\\s*["']?content-security-policy\\b)${TAG_REST}`, 'gi');
/** The page can carry its rules in itself too. They get the same room as those in the header. */
const metaRules = (head: string, door: string) => head.replace(META, (tag) => tag.replace(/(\bcontent\s*=\s*)(?:"([^"]*)"|'([^']*)')/i, (_all, lead: string, a?: string, b?: string) => {
  const rules = (a ?? b ?? '').replace(/&(?:#39|#x27|apos);/gi, "'").replace(/&quot;/gi, '"').replace(/&amp;/gi, '&');
  return `${lead}"${policyFor(rules, door).header.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`;
}));
/** Puts the script in front of the page's own. It works on bytes, so any charset comes through whole; only the start of the page waits. */
function withScript(tag: string, door: string): Transform {
  let start: Buffer | null = Buffer.alloc(0);
  const put = (all: Buffer, last: boolean): Buffer | null => {
    if (/^(?:\xFF\xFE|\xFE\xFF)/.test(all.toString('latin1', 0, 2))) return all; // UTF-16: these bytes would be nonsense in it
    const text = all.toString('latin1', 0, 64 * 1024), found = HEAD.exec(text)!;
    const rest = text.slice(found[0].length);
    const unsure = !found[1] && (rest.length < 3 || (rest.startsWith('<!--') ? !rest.includes('-->') : rest.startsWith('<') && !rest.includes('>')));
    // the rules in the page stand in its head, so that comes in whole first
    const end = /<\/head\s*>|<body[\s>]/i.exec(rest)?.index ?? (found[1] ? -1 : rest.length);
    if ((unsure || end < 0) && !last && all.length < 64 * 1024) return null;
    // A browser looks for the charset in the first 1024 bytes only: don't push it out of there.
    const charset = /<meta\s[^>]*charset[^>]*>/i.exec(rest.slice(0, 1024));
    const at = found[0].length + (charset && !/<script|http-equiv=["']?content-sec/i.test(rest.slice(0, charset.index)) ? charset.index + charset[0].length : 0);
    const until = found[0].length + (end < 0 ? rest.length : end);
    return Buffer.concat([Buffer.from(text.slice(0, at) + tag + (until > at ? metaRules(text.slice(at, until), door) : ''), 'latin1'), all.subarray(Math.max(at, until))]);
  };
  return new Transform({
    transform(chunk: Buffer, _e, done) {
      if (!start) return done(null, chunk);
      start = Buffer.concat([start, chunk]);
      const out = put(start, false);
      if (!out) return done();
      start = null;
      done(null, out);
    },
    flush(done) { done(null, start?.length ? put(start, true) : undefined); },
  });
}
const DECODERS: Record<string, () => Transform> = { gzip: createGunzip, 'x-gzip': createGunzip, deflate: createInflate, br: createBrotliDecompress };

const deviceOf = (agent: string) => /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) ? 'iPad' : /Android/.test(agent) ? 'Android phone' : 'Phone';
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const failed = (e: PhoneEvent) => e.kind === 'log' ? e.level === 'error'
  : e.kind === 'request' && ((e.failed !== undefined && e.failed !== LEFT) || (e.status ?? 0) >= 500 || (e.use === 'data' && (e.status ?? 0) >= 400));

/** Opens a door to the app for a phone on the same network. Only who came in with the code gets through, and only to this one app. */
export async function openDoor(o: DoorOptions): Promise<Door> {
  if (!localAddress(o.target)) throw new Error('The app is not on this computer.');
  const target = new URL(o.target);
  const address = o.address ?? lanAddress();
  if (!address) throw new Error('This computer is on no network that a phone can reach.');
  if (!isIPv4(address) || address === '0.0.0.0') throw new Error(`Not an address to listen on: ${address}`);
  const goneAfter = o.goneAfter ?? 12_000, blindAfter = o.blindAfter ?? 10_000;
  const landing = target.pathname + target.search + target.hash;
  const to = { host: target.hostname.replace(/^\[|\]$/g, ''), port: Number(target.port || (target.protocol === 'https:' ? 443 : 80)) };
  const send = target.protocol === 'https:' ? safeRequest : plainRequest;

  let events: PhoneEvent[] = [], count = 0, closed = false, code = '';
  const newCode = () => { code = randomBytes(32).toString('base64url'); };
  newCode();
  /** The phones that came in, by their cookie, the last one last. */
  const phones = new Map<string, { device: string; seen: number }>();
  const tries = new Map<string, { n: number; until: number }>();
  const open = new Set<{ destroy: () => unknown }>();
  const hold = <T extends Duplex | ClientRequest>(x: T): T => { open.add(x); x.once('close', () => open.delete(x)); return x; };

  // ---- what the window sees

  let timer: ReturnType<typeof setTimeout> | null = null;
  const tell = () => { if (!closed) timer ??= setTimeout(() => { timer = null; o.changed(state()); }, 100); };
  const live = (p: { seen: number }) => Date.now() - p.seen < goneAfter;
  const current = () => { const all = [...phones.values()].reverse(); return all.find(live) ?? all[0]; };
  let host = '', door = '', cookie = '';
  const state = (): PhoneState => {
    const p = current();
    return { url: `${door}${CODES}${code}`, phone: p ? { device: p.device, live: !closed && live(p) } : null, events: [...events], errors: events.filter(failed).length, ...(blind ? { blind } : {}) };
  };
  /** A page came through and its script never said a word: it isn't in there, or the page keeps it out. */
  let blind = false, silence: ReturnType<typeof setTimeout> | undefined;
  /** Whether the script in the page that went last has said something. */
  let speaks = false;
  const pageWent = (whole: boolean) => { if (whole) speaks = false; else if (speaks) return; silence ??= setTimeout(() => { blind = true; tell(); }, blindAfter); };
  const spoke = () => { speaks = true; clearTimeout(silence); silence = undefined; if (blind) { blind = false; tell(); } };
  let wasLive = false;
  const watching = setInterval(() => { const p = current(), now = !!p && live(p); if (now !== wasLive) { wasLive = now; tell(); } }, Math.min(1000, goneAfter / 4));

  const add = (e: PhoneEvent) => {
    let at = events.length;
    while (at > 0 && events[at - 1]!.at > e.at) at--;
    events.splice(at, 0, e);
    // One page can load hundreds of files. The ones that went well go first, so they don't push out what the person looks for.
    while (events.length > MOST_EVENTS) {
      const file = events.findIndex((x) => x.kind === 'request' && x.use === 'file' && x.status !== null && !failed(x));
      events.splice(Math.max(file, 0), 1);
    }
    tell();
  };
  const change = (id: string, make: (e: Request) => Request) => {
    const at = events.findIndex((e) => e.id === id), e = events[at];
    if (e?.kind === 'request') { events[at] = make(e); tell(); }
  };

  // ---- what the app's server says about a request

  /** Requests for more than a file, and when they were under way. */
  let spans: { id: string; from: number; to: number | null }[] = [];
  const byName = new Map<string, string>();
  /** Lines whose request isn't known yet: the app can pick a name of its own, and says so only in its answer. */
  let early: { heard: Heard; at: number }[] = [];
  const attach = (id: string, h: Heard, at: number) => change(id, (e) => (e.server?.length ?? 0) >= MOST_SERVER_LINES ? e
    : { ...e, server: [...(e.server ?? []), { at, level: h.level, text: h.text } satisfies ServerLine] });
  const name = (name: string, id: string) => {
    byName.delete(name);
    byName.set(name, id);
    if (byName.size > MOST_EVENTS * 3) byName.delete(byName.keys().next().value!);
    const mine = early.filter((l) => l.heard.id === name);
    if (mine.length) { early = early.filter((l) => l.heard.id !== name); for (const l of mine) attach(id, l.heard, l.at); }
  };
  const heard = (raw: string, since: number) => {
    const h = serverLine(raw);
    if (!h) return;
    const now = Date.now(), at = h.at ?? now;
    if (h.id) {
      const id = byName.get(h.id);
      if (id) attach(id, h, at);
      else early = [...early.filter((l) => now - l.at < 60_000), { heard: h, at }].slice(-200);
      return;
    }
    // No name on it: it can only be told whose it is when one request alone was under way.
    const from = h.at ?? since;
    const could = spans.filter((s) => s.from <= at && (s.to ?? Infinity) >= from);
    if (could.length === 1) attach(could[0]!.id, h, at);
  };

  /** Follows one request from start to end. */
  const follow = (req: IncomingMessage, use: Request['use']) => {
    const id = `r${++count}`, from = performance.now(), at = Date.now();
    const headers = endToEnd(req.headers);
    for (const h of ['expect', 'upgrade-insecure-requests', 'cookie']) delete headers[h];
    const cookies = String(req.headers.cookie ?? '').split(';').filter((c) => c.trim() && !/^\s*cairvio_\d+\s*=/.test(c)).map((c) => c.trim().replace(PHONE_NAME, '$1')).join('; ');
    if (cookies) headers.cookie = cookies;
    headers.host = target.host;
    // Only the door's own address becomes the app's. A foreign one stays, so the app can still refuse it.
    if (headers.origin === door) headers.origin = target.origin;
    if (String(headers.referer ?? '').startsWith(`${door}/`)) headers.referer = target.origin + String(headers.referer).slice(door.length);
    const trace = /^[\da-f]{2}-([\da-f]{32})-/.exec(String(headers.traceparent ?? ''))?.[1] ?? randomBytes(16).toString('hex');
    headers.traceparent ??= `00-${trace}-${randomBytes(8).toString('hex')}-01`;
    if (!/^[\w.:-]{8,128}$/.test(String(headers['x-request-id'] ?? ''))) headers['x-request-id'] = trace;
    // an app writes either of the two in its log
    name(trace, id);
    name(String(headers['x-request-id']), id);
    const span = { id, from: at, to: null as number | null };
    if (use !== 'file') spans = [...spans, span].slice(-MOST_EVENTS);
    add({ id, at, kind: 'request', method: req.method ?? 'GET', path: short(req.url!, 300), status: null, ms: null, bytes: null, use });
    return {
      headers,
      answered: (ans: IncomingMessage) => { const own = ans.headers['x-request-id']; if (typeof own === 'string' && own.length <= 200) name(own, id); },
      /** `went` is what became known about it. */
      end: (went: Partial<Request>) => {
        span.to ??= Date.now();
        change(id, (e) => ({ ...e, ms: e.ms ?? Math.round(performance.now() - from), ...went }));
      },
    };
  };
  const why = (e: NodeJS.ErrnoException) => /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ETIMEDOUT/.test(`${e.code}${e.message}`) ? 'The app doesn’t answer.' : 'The app broke off without an answer.';

  // ---- who may come in

  const who = (req: IncomingMessage) => {
    for (const part of String(req.headers.cookie ?? '').split(';')) {
      const at = part.indexOf('=');
      const p = part.slice(0, at).trim() === cookie ? phones.get(part.slice(at + 1).trim()) : undefined;
      if (p) return p;
    }
    return null;
  };
  const answer = (res: ServerResponse, status: number, body: string, headers: OutgoingHttpHeaders = {}) => {
    res.writeHead(status, { ...PAGE, ...(status >= 400 ? { connection: 'close' } : {}), ...headers });
    res.end(body);
  };
  const comeIn = (req: IncomingMessage, res: ServerResponse, given: string) => {
    req.resume();
    const from = req.socket.remoteAddress ?? '', now = Date.now();
    const known = tries.get(from), t = known && known.until > now ? known : { n: 0, until: now + 60_000 };
    if (t.n >= MOST_TRIES) return answer(res, 429, page('<p>Too many tries. Wait a minute, then scan the code again.</p>'));
    if (!same(given, code)) {
      if (who(req)) return answer(res, 303, '', { location: landing });
      if (tries.size > 1000) tries.clear();
      tries.set(from, { ...t, n: t.n + 1 });
      return answer(res, 403, page('<p>This code was used already.</p><p>Scan the one that is in Cairvio now.</p>'));
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      // An app that shows a preview of a link only gets this far, so the code is still good for the phone.
      // No form-action: a browser holds it against every redirect that follows, and the app may send who isn't signed in elsewhere.
      const nonce = randomBytes(16).toString('base64');
      return answer(res, 200, page('<form method="post"><button style="font:inherit">Open</button></form>', `<script nonce="${nonce}">document.forms[0].submit()</script>`),
        { 'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'` });
    }
    if (req.method !== 'POST') return answer(res, 405, REFUSED);
    newCode();
    const mine = randomBytes(32).toString('base64url');
    phones.set(mine, { device: deviceOf(String(req.headers['user-agent'] ?? '')), seen: now });
    if (phones.size > 50) phones.delete(phones.keys().next().value!);
    wasLive = true;
    tell();
    answer(res, 303, '', { location: landing, 'set-cookie': `${cookie}=${mine}; HttpOnly; SameSite=Lax; Path=/` });
  };

  /** The page is not to be trusted: only what has the right shape goes on. */
  const report = (body: string) => {
    let list: unknown;
    try { list = (JSON.parse(body) as { list?: unknown } | null)?.list; } catch { return false; }
    if (!Array.isArray(list)) return false;
    for (const one of list.slice(0, 50) as unknown[]) {
      if (!one || typeof one !== 'object') continue;
      const { k, l, t, p, ms, ago } = one as Record<string, unknown>;
      const at = Date.now() - (typeof ago === 'number' && ago > 0 ? Math.min(ago, 10_000) : 0);
      const path = typeof p === 'string' && p.startsWith('/') ? short(p, 300) : null;
      if (k === 'open' && path) {
        add({ id: `o${++count}`, at, kind: 'open', path, ...(typeof ms === 'number' && ms >= 0 && ms < 3_600_000 ? { ms: Math.round(ms) } : {}) });
      } else if (k === 'log' && typeof t === 'string' && (l === 'info' || l === 'warn' || l === 'error')) {
        const text = short(t);
        const last = events.findLastIndex((e) => e.kind !== 'request'), e = events[last];
        if (e?.kind === 'log' && e.text === text && e.level === l && e.page === (path ?? undefined)) { events[last] = { ...e, times: (e.times ?? 1) + 1 }; tell(); }
        else add({ id: `l${++count}`, at, kind: 'log', level: l, text, ...(path ? { page: path } : {}) });
      }
    }
    return true;
  };
  const script = watchScript();
  const ours = (req: IncomingMessage, res: ServerResponse) => {
    spoke();
    if (req.url === `${OWN}watch.js` && (req.method === 'GET' || req.method === 'HEAD')) return answer(res, 200, script, { 'content-type': 'text/javascript; charset=utf-8' });
    if (req.url === `${OWN}place` && req.method === 'GET') {
      const fix = o.place?.() ?? null;
      return fix ? answer(res, 200, JSON.stringify(fix), { 'content-type': 'application/json' }) : answer(res, 204, '');
    }
    if (req.url !== `${OWN}events` || req.method !== 'POST') return answer(res, 404, REFUSED);
    if (req.headers.origin && req.headers.origin !== door) return answer(res, 403, REFUSED);
    const parts: Buffer[] = [];
    let size = 0;
    req.on('data', (d: Buffer) => {
      size += d.length;
      if (size <= MOST_REPORT) parts.push(d);
      else if (!res.headersSent) { answer(res, 413, ''); res.once('finish', () => req.destroy()); }
    });
    req.on('end', () => { if (!res.headersSent) { const ok = report(Buffer.concat(parts).toString('utf8')); res.writeHead(ok ? 204 : 400).end(); } });
  };

  // ---- through to the app

  const forward = (req: IncomingMessage, res: ServerResponse) => {
    const use = useOf(req), it = follow(req, use), headers = it.headers;
    headers['accept-encoding'] = 'identity'; // it stays on this network, and the page and a failed answer can be read as they are
    // whole and new: an answer of "you have it already" would leave the phone with a page without room for the script
    if (use === 'page') for (const h of ['range', 'if-none-match', 'if-modified-since']) delete headers[h];
    if (req.headers['transfer-encoding']) { headers['transfer-encoding'] = 'chunked'; delete headers['content-length']; }
    let left = false, ans: IncomingMessage | null = null;
    const up = hold(send({ ...to, method: req.method, path: req.url, headers, agent: false, setHost: false, rejectUnauthorized: false }));
    res.on('close', () => { if (!res.writableFinished && !ans?.errored) { left = true; up.destroy(); } });
    req.on('error', () => up.destroy());
    up.on('error', (e) => {
      if (ans) return;
      it.end({ failed: left ? LEFT : why(e) });
      req.unpipe(up);
      req.resume();
      if (!left && !res.headersSent) answer(res, 502, DEAD);
    });
    up.on('response', (a) => {
      ans = a;
      it.answered(a);
      const status = a.statusCode ?? 502, type = String(a.headers['content-type'] ?? '');
      const kind = use !== 'page' && isFile(type) ? 'file' as const : use;
      const out = endToEnd(a.headers);
      for (const h of ['strict-transport-security', 'alt-svc']) delete out[h];
      if (out['set-cookie']) out['set-cookie'] = [out['set-cookie'] as string[]].flat().map(cookieFor).filter((c) => c !== null);
      if (a.headers.location) out.location = back(a.headers.location);

      const body = req.method !== 'HEAD' && status !== 204 && status !== 304;
      if (body && (status < 300 || status >= 400) && (use === 'page' || (!req.headers['sec-fetch-dest'] && maybePage(req))) && /^text\/html\b/i.test(type)) pageWent(use === 'page');
      const packed = String(a.headers['content-encoding'] ?? 'identity').toLowerCase(), decoder = DECODERS[packed];
      const inject = use === 'page' && /^text\/html\b/i.test(type) && !/charset\s*=\s*"?utf-16/i.test(type) && (packed === 'identity' || !!decoder);
      const steps: Transform[] = [];
      let nonce: string | null = null;
      const policy = a.headers['content-security-policy'];
      if (policy) {
        const p = inject ? policyFor(String(policy), door) : { header: String(policy).replace(/upgrade-insecure-requests\s*;?/gi, ''), nonce: null };
        nonce = p.nonce;
        if (p.header.trim()) out['content-security-policy'] = p.header; else delete out['content-security-policy'];
      }
      if (inject) {
        // without a mark the phone can't take this copy, script and all, for a piece the app fetches later
        for (const h of ['content-length', 'accept-ranges', 'etag', 'last-modified']) delete out[h];
        if (body) {
          if (decoder) { delete out['content-encoding']; steps.push(decoder()); }
          steps.push(withScript(`<script src="${OWN}watch.js"${nonce ? ` nonce="${nonce}"` : ''}></script>`, door));
        }
      }

      let bytes = 0, kept = 0;
      const words: Buffer[] = [];
      const readable = kind !== 'file' && status >= 400 && packed === 'identity' && /^text\/|json|xml/i.test(type);
      const counted = new Transform({ transform(d: Buffer, _e, done) {
        bytes += d.length;
        if (readable && kept < 16_000) { words.push(d.subarray(0, 16_000 - kept)); kept += d.length; }
        done(null, d);
      } });
      try { res.writeHead(status, out); } catch { up.destroy(); it.end({ failed: 'The app’s answer could not be read.' }); answer(res, 502, DEAD); return; }
      // This answer never ends by itself, so it counts from its start.
      if (/^text\/event-stream\b/i.test(type)) { res.flushHeaders(); it.end({ status, use: kind }); }
      pipeline([a, counted, ...steps, res], (e) => {
        const said = readable && kept ? short(Buffer.concat(words).toString('utf8')) : '';
        it.end({ status, bytes, use: kind, ...(e && !left ? { failed: 'The app stopped halfway through its answer.' } : {}), ...(said ? { answer: said } : {}) });
      });
    });
    req.pipe(up);
  };
  /** An address of the app itself becomes one of the door. Any other stays: the phone goes there by itself, never through here. */
  const back = (location: string) => {
    if (!/^(?:https?:)?\/\//i.test(location)) return location;
    try {
      const url = new URL(location, target);
      const port = Number(url.port || (url.protocol === 'https:' ? 443 : 80));
      return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && port === to.port ? door + url.pathname + url.search + url.hash : location;
    } catch { return location; }
  };

  const server = createServer((req, res) => {
    res.on('error', () => {});
    const url = req.url ?? '';
    // Another host here means that a web page elsewhere made its own name point at this computer.
    if (req.headers.host !== host || !url.startsWith('/')) return answer(res, 403, REFUSED);
    if (url.startsWith(CODES)) return comeIn(req, res, url.slice(CODES.length));
    const p = who(req);
    if (!p) return answer(res, 403, REFUSED);
    p.seen = Date.now();
    if (o.pages) return o.pages(req, res);
    if (url.startsWith(OWN)) return ours(req, res);
    forward(req, res);
  });
  // a big scan over slow Wi-Fi takes longer than the five minutes Node gives a request
  if (o.pages) server.requestTimeout = 0;
  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    hold(socket).on('error', () => socket.destroy());
    const refuse = (status: string) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, () => socket.destroy()); };
    const p = who(req), url = req.url ?? '';
    // A page of someone else can open a socket too, and the browser sends the cookie along between ports of one address.
    if (!p || o.pages || req.headers.host !== host || !url.startsWith('/') || url.startsWith(OWN) || String(req.headers.upgrade).toLowerCase() !== 'websocket'
      || (req.headers.origin !== undefined && req.headers.origin !== door)) return refuse('403 Forbidden');
    p.seen = Date.now();
    const it = follow(req, 'data');
    let done = false;
    const end = (went: Partial<Request>) => { if (!done) { done = true; it.end(went); } };
    const up = hold(send({ ...to, method: 'GET', path: url, headers: { ...it.headers, connection: 'Upgrade', upgrade: 'websocket' }, agent: false, setHost: false, rejectUnauthorized: false }));
    socket.on('close', () => { end({ failed: LEFT }); up.destroy(); });
    up.on('error', (e) => { end({ failed: why(e) }); if (!socket.destroyed) refuse('502 Bad Gateway'); });
    up.on('response', (a) => { a.resume(); it.answered(a); end({ status: a.statusCode ?? 502 }); refuse(`${a.statusCode} ${a.statusMessage}`); });
    up.on('upgrade', (a, app, first) => {
      hold(app).on('error', () => socket.destroy());
      it.answered(a);
      end({ status: 101 });
      const lines: string[] = [];
      for (let i = 0; i < a.rawHeaders.length; i += 2) {
        const value = /^set-cookie$/i.test(a.rawHeaders[i]!) ? cookieFor(a.rawHeaders[i + 1]!) : a.rawHeaders[i + 1]!;
        if (value !== null) lines.push(`${a.rawHeaders[i]}: ${value}\r\n`);
      }
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join('')}\r\n`, 'latin1');
      if (first.length) socket.write(first);
      if (head.length) app.write(head);
      app.on('close', () => socket.destroy());
      socket.on('close', () => app.destroy());
      socket.pipe(app).pipe(socket);
    });
    up.end();
  });
  server.on('clientError', (_e, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); else socket.destroy(); });

  const stopTail = o.log ? await tail(o.log, heard) : null;
  try {
    await new Promise<void>((ok, no) => { server.once('error', no); server.listen({ port: 0, host: address, exclusive: true }, () => { server.off('error', no); ok(); }); });
  } catch (e) { clearInterval(watching); await stopTail?.(); throw e; }
  server.on('error', () => {});
  const port = (server.address() as AddressInfo).port;
  host = `${address}:${port}`;
  door = `http://${host}`;
  // a cookie is shared by all ports of an address, so each door has a name of its own
  cookie = `cairvio_${port}`;

  let closing: Promise<void> | null = null;
  return {
    state,
    clear: () => { events = []; spans = []; early = []; tell(); },
    close: () => closing ??= (async () => {
      closed = true;
      if (timer) clearTimeout(timer);
      clearInterval(watching);
      clearTimeout(silence);
      const gone = new Promise<void>((ok) => { server.close(() => ok()); });
      for (const x of [...open]) x.destroy();
      server.closeAllConnections();
      await Promise.all([gone, stopTail?.()]);
    })(),
  };
}
