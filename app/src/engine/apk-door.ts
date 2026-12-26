import { open, type FileHandle } from 'node:fs/promises';
import { createServer, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pipeline, Readable } from 'node:stream';
import type { ApkDoor } from '../shared/apk';
import { ASKS } from '../shared/apk-words';
import { CODES, isPrivate, lock, type Came } from './entry';
import { doorOpened, knocks } from './letin';
import { lanAddress } from './phone';
import { escaped, icon, phoneNote, phonePage } from './phone-look';
import { freePort } from './ports';

export interface FileDoor { state(): ApkDoor; close(): Promise<void> }
interface Options {
  /** The one file that goes out. Nothing in a request can name another one. */
  file: string;
  /** The app's name, for the page and the name of the file on the phone. */
  name: string;
  address?: string;
  changed: (s: ApkDoor) => void;
  /** It closed by itself. */
  ended: () => void;
  /** How long it stays open, how long a download may stand still after that, and how much longer all of it may take. */
  stays?: number; still?: number; most?: number;
}

const FILE = '/app.apk';
const REFUSED = phoneNote('Scan the code', 'It is in Cairvio, on your computer. Then you can get the app here.');

const landing = (name: string, bytes: number) => phonePage({
  title: name, style: 'li{margin:0 0 10px}ul{margin:0;padding:0 0 0 18px;color:var(--soft)}main>p{margin-top:12px}',
  body: `<main><h1>${escaped(name)}</h1><p>An app from your computer.</p><a class="big main" href="${FILE}">${icon('down')}Get the app (${Math.max(1, Math.round(bytes / 1e6))} MB)</a><p>Open the file when it is there. The first time, Android asks this:</p><ul>${ASKS.map((a) => `<li>${escaped(a)}</li>`).join('')}</ul></main>`,
});

/** The one range a request asks for. Null: the whole file. False: outside of it. */
export function rangeOf(header: string | undefined, size: number): { from: number; to: number } | null | false {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!m || (!m[1] && !m[2])) return null; // more than one at a time, or something else: a server may answer with all of it
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < Number(m[1])) return null;
  return from >= size || (!m[1] && Number(m[2]) === 0) ? false : { from, to };
}

/** A piece of the file. Every download reads at its own place, so one that breaks off leaves the file open for the others. */
async function* piece(file: FileHandle, from: number, to: number, read: (upTo: number) => void) {
  for (let at = from; at <= to;) {
    const { bytesRead, buffer } = await file.read(Buffer.allocUnsafe(Math.min(256 * 1024, to - at + 1)), 0, undefined, at);
    if (!bytesRead) throw Error('The app file became shorter.');
    at += bytesRead;
    read(at - 1);
    yield buffer.subarray(0, bytesRead);
  }
}
/** Whether these pieces are all of it together. */
export function whole(pieces: readonly { from: number; to: number }[], size: number): boolean {
  let next = 0;
  for (const p of [...pieces].sort((a, b) => a.from - b.from)) if (p.from <= next) next = Math.max(next, p.to + 1);
  return next >= size;
}

/** Opens a door for one app file to a phone on the same network. Only who came in with the code gets it. It closes by itself. */
export async function openFileDoor(o: Options): Promise<FileDoor> {
  const address = o.address ?? lanAddress();
  if (!address || !(isPrivate(address) || /^127\.\d+\.\d+\.\d+$/.test(address))) throw Error('This computer is on no network that a phone can reach.');
  const stays = o.stays ?? 15 * 60_000, still = o.still ?? 60_000, most = o.most ?? 30 * 60_000;
  const file = await open(o.file, 'r'), { size, mtimeMs } = await file.stat();
  const tag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  const saved = `${o.name.normalize('NFKD').replace(/[^A-Za-z0-9 ._-]/g, '').replace(/^[ .]+|[ .]+$/g, '').replace(/\s+/g, '-').slice(0, 60) || 'app'}.apk`;
  const until = Date.now() + stays;
  let phone: ApkDoor['phone'] = 'none', host = '', closed = false;
  const own = lock({ landing: '/', button: 'Go on', refused: REFUSED, came: () => { phone = 'in'; tell(); } });
  const state = (): ApkDoor => ({ url: `http://${host}${CODES}${own.code()}`, phone, until });
  // the window can be gone just now, and that may not break a download
  const tell = () => { if (!closed) try { o.changed(state()); } catch { /* nobody looks */ } };
  /** The downloads under way: how far each one is, and since when. */
  const going = new Map<ServerResponse, { at: number; sent: number }>();

  /** What each phone got. A download can come in pieces, and one that broke off goes on where it was. */
  const got = new WeakMap<Came, { from: number; to: number }[]>();

  const give = (req: IncomingMessage, res: ServerResponse, who: Came) => {
    const headers: OutgoingHttpHeaders = {
      'content-type': 'application/vnd.android.package-archive', 'content-disposition': `attachment; filename="${saved}"`,
      'accept-ranges': 'bytes', etag: tag, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
    };
    const range = req.headers['if-range'] && req.headers['if-range'] !== tag ? null : rangeOf(req.headers.range, size);
    if (range === false) { res.writeHead(416, { ...headers, 'content-range': `bytes */${size}`, 'content-length': 0 }).end(); return; }
    const { from, to } = range ?? { from: 0, to: size - 1 };
    res.writeHead(range ? 206 : 200, { ...headers, 'content-length': to - from + 1, ...(range ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
    if (req.method === 'HEAD') { res.end(); return; }
    going.set(res, { at: Date.now(), sent: 0 });
    phone = 'loading';
    tell();
    const pieces = got.get(who) ?? [], mine = { from, to: from - 1 };
    got.set(who, pieces);
    pipeline(Readable.from(piece(file, from, to, (at) => { mine.to = at; }), { objectMode: false }), res, (e) => {
      going.delete(res);
      // what was read last didn't all go out when it broke off, so the end of the file only counts when it went well
      if (e) mine.to = Math.min(mine.to, size - 2);
      // a last read can still come in after this, and it went nowhere
      if (mine.to >= from) pieces.push({ ...mine });
      if (whole(pieces, size)) phone = 'done'; else if (!going.size && phone === 'loading') phone = 'in';
      tell();
    });
  };

  const answer = (req: IncomingMessage, res: ServerResponse) => {
    const url = req.url ?? '', from = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
    // a router can let the internet through to this address; and another host means that a page elsewhere made its own name point here
    if (!(isPrivate(from) || from.startsWith('127.')) || req.headers.host !== host || !url.startsWith('/')) return own.answer(res, 403, REFUSED);
    if (url.startsWith(CODES)) return own.comeIn(req, res, url.slice(CODES.length));
    const who = own.who(req);
    if (!who) return own.answer(res, 403, REFUSED);
    req.resume();
    if (req.method !== 'GET' && req.method !== 'HEAD') return own.answer(res, 405, REFUSED, { allow: 'GET, HEAD' });
    if (url === '/') return own.answer(res, 200, landing(o.name, size), { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" });
    if (url === FILE) return give(req, res, who);
    own.answer(res, 404, REFUSED);
  };
  const server = createServer((req, res) => {
    res.on('error', () => {});
    req.on('error', () => {});
    // this runs in the program itself: a request that goes wrong ends there
    try { answer(req, res); } catch { res.destroy(); }
  });
  server.on('connection', knocks(address));
  server.on('clientError', (_e, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); else socket.destroy(); });

  let closing: Promise<void> | null = null;
  const close = () => closing ??= (async () => {
    closed = true;
    clearInterval(watching);
    const gone = new Promise<void>((ok) => { server.close(() => ok()); });
    server.closeAllConnections();
    await gone;
    await file.close().catch(() => undefined);
  })();
  /** After its time it waits for a download that moves, and for no other. */
  const look = () => {
    const now = Date.now();
    for (const [res, was] of going) {
      const sent = res.socket?.bytesWritten ?? 0;
      if (sent !== was.sent) { was.sent = sent; was.at = now; } else if (now - was.at > still) res.destroy();
    }
    if (closed || now < until || (going.size && now < until + most)) return;
    o.ended();
    void close();
  };
  const watching = setInterval(look, Math.min(2000, stays / 4, still / 4));
  watching.unref();
  try {
    const port = await freePort(address);
    await new Promise<void>((ok, no) => { server.once('error', no); server.listen({ port, host: address, exclusive: true }, () => { server.off('error', no); ok(); }); });
  } catch (e) { clearInterval(watching); await file.close(); throw e; }
  server.on('error', () => {});
  server.once('close', doorOpened());
  const { port } = server.address() as AddressInfo;
  host = `${address}:${port}`;
  own.cookie = `cairvio_${port}`;
  return { state, close };
}
