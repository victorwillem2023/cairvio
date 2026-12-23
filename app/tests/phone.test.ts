import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type IncomingHttpHeaders, type IncomingMessage, type OutgoingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDoor, pickAddress, policyFor, type Door, type DoorOptions } from '../src/engine/phone';
import { mask, serverLine, short } from '../src/engine/phone-log';
import { watchScript } from '../src/engine/phone-watch';
import { MOST_EVENTS, type PhoneEvent, type PhoneState } from '../src/shared/phone';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;
type Sent = { method?: string; headers?: OutgoingHttpHeaders; body?: string | Buffer };
interface Got { status: number; headers: IncomingHttpHeaders; body: string; bytes: Buffer }
const ends: (() => Promise<unknown> | void)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1';
/** What a phone's browser sends when it opens a page over plain http. */
const HTML = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'upgrade-insecure-requests': '1' };
const SCRIPT = '<script src="/__cairvio/watch.js"></script>';
const wait = <T>(check: () => T) => vi.waitFor(check, { timeout: 4000, interval: 10 });

async function app(handler: Handler) {
  const server = createServer(handler);
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
  ends.push(() => stop(server));
  const port = (server.address() as AddressInfo).port;
  return { server, port, url: `http://127.0.0.1:${port}` };
}
const stop = (s: Server) => new Promise<void>((r) => { s.close(() => r()); s.closeAllConnections(); });
function ask(base: string, path: string, o: Sent = {}): Promise<Got> {
  const { hostname, port } = new URL(base);
  return new Promise((done, no) => {
    const req = request({ hostname, port, path, method: o.method ?? 'GET', headers: o.headers, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (d: Buffer) => parts.push(d)).on('error', no).on('end', () => { const bytes = Buffer.concat(parts); done({ status: res.statusCode!, headers: res.headers, body: bytes.toString(), bytes }); });
    }).on('error', no);
    req.end(o.body);
  });
}
/** A door with a phone that came in. `get` asks for something the way that phone does. */
async function phoneAt(target: string, more: Partial<DoorOptions> = {}) {
  const states: PhoneState[] = [];
  const door = await openDoor({ target, address: '127.0.0.1', changed: (s) => states.push(s), ...more });
  ends.push(() => door.close());
  const base = new URL(door.state().url).origin;
  const inn = await ask(base, new URL(door.state().url).pathname, { method: 'POST', headers: { 'user-agent': PHONE } });
  const cookie = inn.headers['set-cookie']![0]!.split(';')[0]!;
  const get = (path: string, o: Sent = {}) => ask(base, path, { ...o, headers: { cookie, ...o.headers } });
  const say = (...list: unknown[]) => get('/__cairvio/events', { method: 'POST', body: JSON.stringify({ list }) });
  return { door, base, cookie, inn, get, say, states };
}
const requests = (d: Door) => d.state().events.filter((e): e is Extract<PhoneEvent, { kind: 'request' }> => e.kind === 'request');
const logs = (d: Door) => d.state().events.filter((e): e is Extract<PhoneEvent, { kind: 'log' }> => e.kind === 'log');
const settled = (d: Door, n = 1) => wait(() => { const r = requests(d); expect(r.length).toBe(n); expect(r.every((e) => e.ms !== null)).toBe(true); return r; });

describe('who may come in', () => {
  it('refuses everything without the code, and forwards nothing', async () => {
    let hits = 0;
    const a = await app((_q, r) => { hits++; r.end('secret'); });
    a.server.on('upgrade', (_q, s) => { hits++; s.destroy(); });
    const door = await openDoor({ target: a.url, address: '127.0.0.1', changed: () => {} });
    ends.push(() => door.close());
    const base = new URL(door.state().url).origin;
    for (const path of ['/', '/__cairvio/watch.js', '/__cairvio/events', '/__cairvio/in/wrong']) {
      const got = await ask(base, path, { headers: { cookie: `cairvio_${new URL(base).port}=x` } });
      expect(got.status).toBe(403);
      expect(got.body).not.toContain('secret');
    }
    expect(await upgrade(base, {})).toContain('403');
    expect(hits).toBe(0);
    expect(door.state()).toMatchObject({ phone: null, events: [], errors: 0 });
    expect(door.state().url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/__cairvio\/in\/[\w-]{43}$/);
  });
  it('lets a code work once, and a preview of the link does not use it up', async () => {
    const a = await app((_q, r) => r.end('hi'));
    const door = await openDoor({ target: `${a.url}/plan?day=2`, address: '127.0.0.1', changed: () => {} });
    ends.push(() => door.close());
    const { origin, pathname } = new URL(door.state().url);
    for (let i = 0; i < 3; i++) expect((await ask(origin, pathname)).body).toContain('method="post"');
    expect(door.state().url).toBe(origin + pathname);
    const inn = await ask(origin, pathname, { method: 'POST', headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 15) Mobile' } });
    expect([inn.status, inn.headers.location]).toEqual([303, '/plan?day=2']);
    expect(inn.headers['set-cookie']![0]).toMatch(/^cairvio_\d+=[\w-]{43}; HttpOnly; SameSite=Lax; Path=\/$/);
    expect(door.state().phone).toEqual({ device: 'Android phone', live: true });
    expect(door.state().url).not.toContain(pathname);
    const again = await ask(origin, pathname, { method: 'POST' });
    expect([again.status, again.headers['set-cookie']]).toEqual([403, undefined]);
  });
  it('stops who keeps guessing', async () => {
    const door = await openDoor({ target: 'http://127.0.0.1:9/', address: '127.0.0.1', changed: () => {} });
    ends.push(() => door.close());
    const { origin, pathname } = new URL(door.state().url);
    for (let i = 0; i < 10; i++) expect((await ask(origin, `/__cairvio/in/${i}`, { method: 'POST' })).status).toBe(403);
    expect((await ask(origin, pathname, { method: 'POST' })).status).toBe(429);
  });
  it('reaches no other host or port', async () => {
    let other = 0;
    const b = await app((_q, r) => { other++; r.end('other'); });
    const a = await app((q, r) => { if (q.url === '/away') r.writeHead(302, { location: `${b.url}/x` }); r.end(q.url); });
    const p = await phoneAt(a.url);
    expect((await p.get(`${b.url}/x`)).status).toBe(403);
    expect((await p.get('/', { headers: { host: `127.0.0.1:${b.port}` } })).status).toBe(403);
    expect((await p.get('/', { headers: { host: 'evil.example' } })).status).toBe(403);
    expect((await p.get(`//127.0.0.1:${b.port}/x`)).body).toBe(`//127.0.0.1:${b.port}/x`);
    expect((await p.get(`/@127.0.0.1:${b.port}/`)).status).toBe(200);
    expect((await p.get('/away')).headers.location).toBe(`${b.url}/x`);
    expect(other).toBe(0);
    for (const target of ['http://192.168.1.1/', 'http://example.com/', 'file:///etc/hosts']) await expect(openDoor({ target, address: '127.0.0.1', changed: () => {} })).rejects.toThrow();
    await expect(openDoor({ target: a.url, address: '0.0.0.0', changed: () => {} })).rejects.toThrow();
  });
  it('picks the address of a real adapter', () => {
    const net = (address: string, mac = '11:22:33:44:55:66', internal = false) => [{ address, mac, internal, family: 'IPv4' as const }];
    expect(pickAddress({ 'vEthernet (WSL)': net('172.20.0.1'), Tailscale: net('100.101.1.2'), 'Ethernet 2': net('192.168.56.1', '0a:00:27:00:00:0b'), 'Wi-Fi': net('192.168.1.20') })).toBe('192.168.1.20');
    expect(pickAddress({ eth0: net('81.2.3.4'), wlan0: net('10.0.0.5') })).toBe('10.0.0.5');
    expect(pickAddress({ docker0: net('172.17.0.1') })).toBe('172.17.0.1');
    expect(pickAddress({ lo: net('127.0.0.1', '', true), 'Wi-Fi': net('169.254.3.4') })).toBeNull();
  });
});

describe('what goes through', () => {
  it('makes the app think it is reached at its own address', async () => {
    let seen: IncomingMessage | undefined, body = '';
    const a = await app((q, r) => { seen = q; q.on('data', (d) => { body += d; }).on('end', () => r.end('ok')); });
    const p = await phoneAt(a.url);
    const big = 'x'.repeat(300_000);
    await p.get('/save', { method: 'POST', body: big, headers: { cookie: `mine=1; ${p.cookie}; b=2`, origin: p.base, referer: `${p.base}/plan`, 'x-request-id': 'page-id-123' } });
    expect(body).toBe(big);
    expect(seen!.headers).toMatchObject({ host: `127.0.0.1:${a.port}`, origin: a.url, referer: `${a.url}/plan`, cookie: 'mine=1; b=2', 'x-request-id': 'page-id-123' });
    expect(seen!.headers.traceparent).toMatch(/^00-[\da-f]{32}-[\da-f]{16}-01$/);
    // a page of someone else must not look like the app's own
    await p.get('/save', { method: 'POST', headers: { origin: 'http://evil.example' } });
    expect(seen!.headers.origin).toBe('http://evil.example');
  });
  it('makes redirects and cookies fit the phone', async () => {
    let port = 0;
    const a = await app((q, r) => {
      if (q.url === '/r') return void r.writeHead(302, { location: `http://localhost:${port}/next?a=1#b` }).end();
      r.writeHead(200, { 'set-cookie': ['s=1; Domain=localhost; Path=/; Secure; HttpOnly; SameSite=None', 'cairvio_1=x'], 'strict-transport-security': 'max-age=1', 'content-security-policy': 'upgrade-insecure-requests' }).end('{}');
    });
    port = a.port;
    const p = await phoneAt(a.url);
    expect((await p.get('/r')).headers.location).toBe(`${p.base}/next?a=1#b`);
    const { headers } = await p.get('/c');
    expect(headers['set-cookie']).toEqual(['s=1; Path=/; HttpOnly']);
    expect([headers['strict-transport-security'], headers['content-security-policy']]).toEqual([undefined, undefined]);
  });
  it('keeps a cookie whose name a browser only takes over https', async () => {
    let got: string | undefined;
    const a = await app((q, r) => { got = q.headers.cookie; r.writeHead(200, { 'set-cookie': '__Host-session=1; Secure; Path=/' }).end('{}'); });
    const p = await phoneAt(a.url);
    const set = (await p.get('/in')).headers['set-cookie']![0]!;
    expect(set).toBe('cairvio-__Host-session=1; Path=/');
    await p.get('/me', { headers: { cookie: `a=1; ${p.cookie}; ${set.split(';')[0]}` } });
    expect(got).toBe('a=1; __Host-session=1');
  });
  it('puts its script first in a page, and nowhere else', async () => {
    const pages: Record<string, [Buffer, OutgoingHttpHeaders?]> = {
      '/plain': [Buffer.from('<!doctype html><html lang="a>b"><head><title>é</title><script>1</script></head>')],
      '/latin': [Buffer.from('<head><meta charset="iso-8859-1"><title>\xE9</title>', 'latin1'), { 'content-type': 'text/html' }],
      '/bare': [Buffer.from('hello')],
      '/comment': [Buffer.from('<!-- <head> --><!doctype html><p>x')],
      '/zip': [gzipSync('<head></head>'), { 'content-encoding': 'gzip' }],
    };
    const a = await app((q, r) => { const [b, h] = pages[q.url!]!; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': b.length, ...h }).end(b); });
    const p = await phoneAt(a.url);
    const open = (path: string) => p.get(path, { headers: HTML });
    expect((await open('/plain')).body).toBe(`<!doctype html><html lang="a>b"><head>${SCRIPT}<title>é</title><script>1</script></head>`);
    expect((await open('/latin')).bytes.toString('latin1')).toBe(`<head><meta charset="iso-8859-1">${SCRIPT}<title>\xE9</title>`);
    expect((await open('/bare')).body).toBe(`${SCRIPT}hello`);
    expect((await open('/comment')).body).toBe(`<!-- <head> --><!doctype html>${SCRIPT}<p>x`);
    expect((await open('/zip')).body).toBe(`<head>${SCRIPT}</head>`);
    // a piece of html the page itself fetched stays as it is
    expect((await p.get('/plain', { headers: { accept: '*/*' } })).body).not.toContain('__cairvio');
    const fetched = { accept: 'text/html, */*; q=0.01' };
    for (const headers of [fetched, { ...fetched, 'x-requested-with': 'XMLHttpRequest' }, { ...HTML, 'x-requested-with': 'XMLHttpRequest' }]) expect((await p.get('/plain', { headers })).body).not.toContain('__cairvio');
    // an Android app that shows the page says its own name there
    expect((await p.get('/plain', { headers: { ...HTML, 'x-requested-with': 'com.example.scanner' } })).body).toContain('__cairvio');
    expect((await p.get('/__cairvio/watch.js')).body).toContain('cairvio.watch');
  });
  it('gets a page whole, so an old copy on the phone never stands without the script', async () => {
    const seen: IncomingHttpHeaders[] = [];
    const a = await app((q, r) => { seen.push(q.headers); if (q.headers['if-none-match'] || q.headers['if-modified-since']) return void r.writeHead(304, { 'content-security-policy': "script-src 'none'" }).end(); r.writeHead(200, { 'content-type': 'text/html', etag: '"1"' }).end('<head></head>'); });
    const p = await phoneAt(a.url), old = { 'if-none-match': '"1"', 'if-modified-since': 'Wed, 23 Dec 2026 10:00:00 GMT' };
    const got = await p.get('/', { headers: { ...HTML, ...old } });
    expect([got.status, got.body]).toEqual([200, `<head>${SCRIPT}</head>`]);
    // anything else may still come from the phone's own copy
    expect((await p.get('/a.js', { headers: old })).status).toBe(304);
  });
  it('keeps the length of a message, also when a header says to drop it', async () => {
    const seen: string[] = [];
    const a = await app((q, r) => { let body = ''; q.on('data', (d) => { body += d; }).on('end', () => { seen.push(`${q.method} ${q.url} ${q.headers['content-length']} ${body}`); r.writeHead(200, { connection: 'content-length', 'content-length': '2' }).end('ok'); }); });
    const p = await phoneAt(a.url), body = 'GET /other HTTP/1.1\r\nHost: x\r\n\r\n';
    const got = await p.get('/one', { method: 'DELETE', body, headers: { connection: 'content-length', 'content-length': body.length } });
    expect([got.body, got.headers['content-length']]).toEqual(['ok', '2']);
    expect(seen).toEqual([`DELETE /one ${body.length} ${body}`]);
  });
  it('opens the page’s own rules no further than needed', () => {
    const d = 'http://10.0.0.2:5';
    expect(policyFor("default-src 'self'; img-src *", d)).toEqual({ header: "default-src 'self'; img-src *", nonce: null });
    expect(policyFor("default-src 'none'", d).header).toBe(`default-src 'none'; script-src ${d}/__cairvio/watch.js; connect-src ${d}/__cairvio/events ${d}/__cairvio/place`);
    expect(policyFor("script-src 'nonce-abc' 'strict-dynamic'; connect-src https://x.example", d)).toEqual({ header: `script-src 'nonce-abc' 'strict-dynamic'; connect-src https://x.example ${d}/__cairvio/events ${d}/__cairvio/place`, nonce: 'abc' });
  });
  it('gives the rules in the page itself the same room', async () => {
    const rules = "upgrade-insecure-requests; connect-src 'none'; img-src https://a.example/?a=1&amp;b=2";
    const a = await app((_q, r) => { r.writeHead(200, { 'content-type': 'text/html' }).write('<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-'); setTimeout(() => r.end(`Security-Policy" content="${rules}"><title>é</title></head><body><meta http-equiv="Content-Security-Policy" content="x">`), 30); });
    const p = await phoneAt(a.url), { body } = await p.get('/', { headers: HTML });
    expect(body).toBe(`<!doctype html><html><head><meta charset="utf-8">${SCRIPT}<meta http-equiv="Content-Security-Policy" content="connect-src ${p.base}/__cairvio/events ${p.base}/__cairvio/place; img-src https://a.example/?a=1&amp;b=2"><title>é</title></head><body><meta http-equiv="Content-Security-Policy" content="x">`);
  });
  it('streams an answer that never ends', async () => {
    let more: (() => void) | undefined, over = false;
    const a = await app((q, r) => {
      r.writeHead(200, { 'content-type': 'text/event-stream' }).write('data: 1\n\n');
      more = () => r.write('data: 2\n\n');
      q.socket.on('close', () => { over = true; });
    });
    const p = await phoneAt(a.url);
    const got: string[] = [];
    const req = request(`${p.base}/live`, { headers: { cookie: p.cookie }, agent: false }, (r) => { r.on('data', (d) => got.push(String(d))).on('error', () => {}); }).on('error', () => {});
    req.end();
    await wait(() => expect(got.join('')).toBe('data: 1\n\n'));
    expect(requests(p.door)[0]).toMatchObject({ status: 200, use: 'data' });
    more!();
    await wait(() => expect(got.join('')).toContain('data: 2'));
    req.destroy();
    await wait(() => expect(over).toBe(true));
    expect(p.door.state().errors).toBe(0);
  });
  it('carries a WebSocket both ways, only for the phone’s own page', async () => {
    const a = await app((_q, r) => r.end());
    let seen: IncomingHttpHeaders = {};
    a.server.on('upgrade', (q, s) => {
      seen = q.headers;
      const accept = createHash('sha1').update(`${q.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
      s.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
      s.on('error', () => {}).on('end', () => s.end()).on('data', (f: Buffer) => {
        if ((f[0]! & 15) !== 1) return void s.end();
        const words = Buffer.from(f.subarray(6).map((b, i) => b ^ f[2 + (i % 4)]!));
        s.write(Buffer.concat([Buffer.from([0x81, words.length]), words]));
      });
    });
    const p = await phoneAt(a.url);
    const Client = WebSocket as unknown as new (url: string, o: { headers: Record<string, string> }) => WebSocket;
    const ws = new Client(`${p.base.replace('http', 'ws')}/hmr?token=abc`, { headers: { cookie: p.cookie, origin: p.base } });
    const said = await new Promise((ok, no) => { ws.onopen = () => ws.send('hello'); ws.onmessage = (m) => ok(m.data); ws.onerror = no; });
    expect(said).toBe('hello');
    expect(seen).toMatchObject({ host: `127.0.0.1:${a.port}`, origin: a.url });
    expect(seen.cookie).toBeUndefined();
    expect(requests(p.door)[0]).toMatchObject({ path: '/hmr?token=•••', status: 101, use: 'data' });
    expect(await upgrade(p.base, { cookie: p.cookie, origin: 'http://127.0.0.1:1' })).toContain('403');
    const closed = new Promise((ok) => { ws.onclose = ok; });
    await p.door.close();
    await closed;
  });
  it('says so when the app does not answer or breaks off', async () => {
    const a = await app((_q, r) => { r.writeHead(200, { 'content-length': 100 }); r.write('half'); setImmediate(() => r.destroy()); });
    const p = await phoneAt(a.url);
    await expect(p.get('/half')).rejects.toThrow();
    await stop(a.server);
    const got = await p.get('/', { headers: HTML });
    expect(got.status).toBe(502);
    expect(got.body).toContain('doesn’t answer');
    const [half, dead] = await settled(p.door, 2);
    expect(half).toMatchObject({ status: 200, failed: expect.stringContaining('halfway') });
    expect(dead).toMatchObject({ status: null, use: 'page', failed: 'The app doesn’t answer.' });
    expect(p.door.state().errors).toBe(2);
  });
});

describe('what the window hears', () => {
  it('shows a request while it is under way and when it is done', async () => {
    let finish: (() => void) | undefined;
    const a = await app((_q, r) => { finish = () => r.writeHead(200, { 'content-type': 'application/json' }).end('{"a":1}'); });
    const p = await phoneAt(a.url);
    const got = p.get('/api/goals');
    await wait(() => expect(finish).toBeDefined());
    expect(requests(p.door)).toMatchObject([{ method: 'GET', path: '/api/goals', status: null, ms: null, use: 'data' }]);
    const { id } = requests(p.door)[0]!;
    finish!();
    await got;
    expect(await settled(p.door)).toMatchObject([{ id, status: 200, bytes: 7 }]);
    await wait(() => expect(p.states.at(-1)?.events).toMatchObject([{ status: 200 }]));
    p.door.clear();
    expect(p.door.state()).toMatchObject({ events: [], phone: { device: 'iPhone', live: true } });
  });
  it('counts errors over the events it keeps, and lets good files go first', async () => {
    const a = await app((q, r) => { r.statusCode = Number(q.url!.split('/')[2]) || 200; r.end(); });
    const p = await phoneAt(a.url);
    await p.get('/api/404');
    await p.get('/a.png/', { headers: { accept: 'image/png' } });
    await p.get('/x/404', { headers: { accept: 'image/png' } });
    await p.get('/x/500', { headers: { accept: 'image/png' } });
    await settled(p.door, 4);
    expect(p.door.state().errors).toBe(2);
    const fill = async (n: number, from: number) => { for (let i = 0; i < n; i += 50) await p.say(...Array.from({ length: 50 }, (_, j) => ({ k: 'log', l: 'info', t: `line ${from + i + j}` }))); };
    await fill(MOST_EVENTS - 50, 0);
    await p.say(...Array.from({ length: 47 }, (_, j) => ({ k: 'log', l: 'error', t: `bad ${j}` })));
    expect(p.door.state().events).toHaveLength(MOST_EVENTS);
    expect(requests(p.door).map((e) => e.path)).toEqual(['/api/404', '/x/404', '/x/500']);
    expect(p.door.state().errors).toBe(49);
    await fill(MOST_EVENTS, 1000);
    expect(p.door.state()).toMatchObject({ errors: 0 });
    expect(p.door.state().events).toHaveLength(MOST_EVENTS);
  });
  it('takes from the page only what has the right shape', async () => {
    const p = await phoneAt('http://127.0.0.1:9/');
    await p.say({ k: 'open', p: '/plan#a', ms: 12.4 }, { k: 'log', l: 'info', t: 'a', p: '/plan' }, { k: 'log', l: 'info', t: 'a', p: '/plan' }, { k: 'log', l: 'nope', t: 'b' }, { k: 'log', l: 'warn', t: 5 }, { k: 'open', p: 'http://x' }, null, 7,
      { k: 'log', l: 'error', t: 'y'.repeat(5000) });
    expect(p.door.state().events).toMatchObject([{ kind: 'open', path: '/plan#a', ms: 12 }, { kind: 'log', text: 'a', times: 2, page: '/plan' }, { kind: 'log', level: 'error' }]);
    expect(logs(p.door)[1]!.text).toHaveLength(1000);
    const post = (body: string, headers = {}) => p.get('/__cairvio/events', { method: 'POST', body, headers });
    expect((await post('{')).status).toBe(400);
    expect((await post('null')).status).toBe(400);
    expect((await post('{"list":[]}', { origin: 'http://evil.example' })).status).toBe(403);
    expect((await post('x'.repeat(70_000)).catch(() => ({ status: 413 }))).status).toBe(413);
    expect(p.door.state().events).toHaveLength(3);
  });
  it('says so when a page came through that it cannot look into', async () => {
    const a = await app((_q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end('<head></head>'));
    const p = await phoneAt(a.url, { blindAfter: 80 }), blind = () => p.door.state().blind;
    // a browser that doesn't say it opens a page
    await p.get('/', { headers: { accept: HTML.accept } });
    expect(blind()).toBeUndefined();
    await wait(() => expect(blind()).toBe(true));
    await p.get('/__cairvio/watch.js');
    expect(blind()).toBeUndefined();
    // a piece the page fetches while its script talks is no page
    await p.get('/part', { headers: { accept: HTML.accept } });
    await new Promise((r) => { setTimeout(r, 150); });
    expect(blind()).toBeUndefined();
  });
  it('waits for no script on the way to another address', async () => {
    const a = await app((_q, r) => r.writeHead(302, { location: 'https://example.com/', 'content-type': 'text/html' }).end('<p>Moved</p>'));
    const p = await phoneAt(a.url, { blindAfter: 50 });
    await p.get('/', { headers: HTML });
    await new Promise((r) => { setTimeout(r, 120); });
    expect(p.door.state().blind).toBeUndefined();
  });
  it('sees the phone go away and come back', async () => {
    const p = await phoneAt('http://127.0.0.1:9/', { goneAfter: 200 });
    expect(p.door.state().phone).toEqual({ device: 'iPhone', live: true });
    await wait(() => expect(p.states.at(-1)?.phone).toEqual({ device: 'iPhone', live: false }));
    await p.say({ k: 'hi' });
    await wait(() => expect(p.states.at(-1)?.phone?.live).toBe(true));
  });
  it('lays the server’s own lines beside the request they belong to', async () => {
    const log = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'dev.log');
    writeFileSync(log, '{"msg":"old","requestId":"page-id-123"}\n');
    const write = (o: object | string) => appendFileSync(log, `${typeof o === 'string' ? o : JSON.stringify({ time: new Date().toISOString(), level: 'info', ...o })}\n`);
    const open: (() => void)[] = [];
    const a = await app((q, r) => {
      const trace = q.headers.traceparent!.toString().split('-')[1];
      if (q.url === '/mine') { write({ msg: 'goal saved', level: 'error', requestId: q.headers['x-request-id'], token: 'abc', error: { kind: 'Bad', message: 'no room' } }); write({ msg: 'by trace', requestId: trace }); r.end(); }
      else if (q.url === '/own') { write({ msg: 'own name', requestId: 'the-app-9' }); setTimeout(() => { r.setHeader('x-request-id', 'the-app-9'); r.end(); }, 250); }
      else open.push(() => r.end());
    });
    const p = await phoneAt(a.url, { log });
    const texts = (path: string) => requests(p.door).find((e) => e.path === path)?.server?.map((l) => l.text) ?? [];
    await p.get('/mine', { headers: { 'x-request-id': 'page-id-123' } });
    await wait(() => expect(texts('/mine')).toEqual(['goal saved: Bad: no room  token=•••', 'by trace']));
    expect(requests(p.door)[0]!.server![0]!.level).toBe('error');
    await p.get('/own');
    await wait(() => expect(texts('/own')).toEqual(['own name']));
    // one alone: a line without a name is its own
    const one = p.get('/one');
    await wait(() => expect(open).toHaveLength(1));
    write({ msg: 'nameless' });
    await wait(() => expect(texts('/one')).toEqual(['nameless']));
    // two at once: nobody can tell
    const two = p.get('/two');
    await wait(() => expect(open).toHaveLength(2));
    write({ msg: 'whose' });
    write({ msg: 'marker', requestId: 'page-id-123' });
    await wait(() => expect(texts('/mine')).toContain('marker'));
    open.forEach((f) => f());
    await Promise.all([one, two]);
    // emptied, then gone, then there again
    writeFileSync(log, '');
    write({ msg: 'after', requestId: 'page-id-123' });
    await wait(() => expect(texts('/mine')).toContain('after'));
    rmSync(log);
    write({ msg: 'again', requestId: 'page-id-123' });
    await wait(() => expect(texts('/mine')).toContain('again'));
    expect(JSON.stringify(p.door.state())).not.toMatch(/whose|"old/);
  });
});

describe('secrets', () => {
  it('hides them in any shape', () => {
    const hidden = ['Authorization: Basic S3CRETS3CRET', 'Bearer S3CRETS3CRET', 'eyJhbGciOiJI.S3CRET.x', '/cb?code=S3CRET&a=1', '/x#access_token=S3CRET', '/in?next=%2Fcb%3Ftoken%3DS3CRET', '{"apiKey":"S3CRET"}', '{"user":{"session":{"id":"S3CRET"}}}',
      '{\\"password\\":\\"S3CRET\\"}', '{"password":"S3CRET', "{ refreshToken: 'a\\'S3CRET' }", 'Cookie: a=1; b=S3CRET', 'token S3CRET1234', 'postgres://me:S3CRET@db/x', '/reset-password/S3CRET123', 'accesstoken=S3CRET', 'signature => S3CRET', 'sk-S3CRETS3CRETS3CRET', '{"keys":["S3CRET"]}', '{"2faCode":"S3CRET"}', '2fa_code: S3CRET'];
    for (const text of hidden) expect(mask(text), text).not.toContain('S3CRET');
    for (const [text, secret] of [['{"password":"ELEPHANT"}', 'ELEPHANT'], ['token=EABCDEF', 'EABCDEF'], ['{"pin":123}', '123'], ['reset_code=404', '404'], ['code=EABCDEF', 'EABCDEF']] as const) expect(mask(text), text).not.toContain(secret);
    for (const text of ['GET /plan?day=2&page=3', 'monkey: 3', 'statusCode: 500', "code: 'ENOENT'", 'Unexpected token \'<\', "<!doctype "... is not valid JSON', 'token: undefined', 'author=Kim', 'a unique "key" prop']) expect(mask(text)).toBe(text);
    expect(mask('/cb?code=S3CRET&a=1')).toBe('/cb?code=•••&a=1');
    expect(serverLine('\x1b[31mError: no\x1b[0m password=S3CRET')).toMatchObject({ level: 'error', text: 'Error: no password=•••' });
  });
  it('hides them where they stand in words, in pairs and in addresses', () => {
    for (const [text, secret] of [['[["email","a@b.c"],["password","hunter2pass"]]', 'hunter2pass'], ['[["password","hunter', 'hunter'], ['[\\"token\\",\\"abcdef\\"]', 'abcdef'], ['password correcthorsebattery', 'correct'], ['password hunter2', 'hunter2'], ['the password is hunter2.', 'hunter2'], ['Password p@sswd!x', 'sswd'],
      ['pw=hunter2', 'hunter2'], ['{"pass word":"x1y"}', 'x1y'], ['/magic/abcdef12345', 'abcdef12345'], ['/login/abcdef12345?a=1', 'abcdef12345'], ['password: my secret phrase', 'phrase'], ['password: my secret phrase', 'my'], ['{password: one two, name: Kim}', 'two'],
      ['postgres://u:p@ss@h/db', 'ss'], ['postgres://u:p@ss@h/db', 'u:p'], [`${'\\'.repeat(31)}"password${'\\'.repeat(31)}":${'\\'.repeat(31)}"S3CRET${'\\'.repeat(31)}"`, 'S3CRET'], [`${'x'.repeat(100)}_password=S3CRET`, 'S3CRET']] as const) expect(mask(text), text).not.toContain(secret);
    expect(mask('postgres://u:p@ss@h/db')).toBe('postgres://•••@h/db');
    expect(mask('password: my secret phrase user: kim')).toBe('password: ••• user: kim');
    expect(mask('{"pass":3,"fail":1}')).toBe('{"pass":•••,"fail":1}');
    expect(mask('Error: no password=S3CRET status=500')).toBe('Error: no password=••• status=500');
    for (const text of ['password is required', 'The password is too short.', 'Forgot password?', 'Forgot password? Click here', 'password reset link sent', 'password authentication failed for user "kim"', 'Enter your password to go on', 'password must have 8 characters', '/login/forgot-password', '/login', 'GET /magic/show', '["name","email"]', 'http://localhost:3000/plan', 'http://localhost:3000/@fs/a:b']) expect(mask(text)).toBe(text);
  });
  it('hides what is packed twice, stands in a longer name, or holds a quote', () => {
    for (const [text, secret] of [['/a?u=%252Fcb%253Ftoken%253DS3C', 'S3C'], ['/a?u=%2Fcb%3Ftoken%3DS3C%ZZ', 'S3C'], ['/magic-link/abcdef12345', 'abcdef12345'], ['/verify-email/abc123def456', 'abc123def456'],
      ['/verify/123456', '123456'], ['/invite/AbCdEfGhIjKl', 'AbCdEf'], ["password: it's mine", 'mine'], ['password is: hunter2', 'hunter2'], ['password "my secret phrase"', 'phrase'], ['pw hunter22', 'hunter22']] as const) expect(mask(text), text).not.toContain(secret);
    for (const text of ['/routes/bruges-2024', '/a?u=%2Fcb%3Froute%3D3', 'the join between a and b']) expect(mask(text)).toBe(text);
    expect(short('z'.repeat(9000))).toBe('(9000 characters without a space)');
  });
  it('is quick, whatever it gets', () => {
    const parts = ['://:', '://', ':', '\\', '"', "'", ' ', '\n', '%25', '%26a%3D', '&a=', '?a=%26b=', ';', '=', '/', '/a1', '/aaa/', '/login/', 'a', 'A', 'a.', 'a ', '1', '@', '://a:b', '[', '["', '[ ', '["a ', '{', '[{', '"a', '"a ', 'password', 'password ', 'password is ', 'password:', 'password: ', 'password:a ', 'password:, ', 'password:{', 'password:"\\', 'password .', 'key ', 'key a', 'token.', 'Bearer ', 'Bearer', 'eyJ', 'eyJ-', '.a', 'sk-', 'sk', '-', '_', '•', '\x1b[', '\x1b[1', 'code:ERR_', 'error'];
    const heads = ['', 'password', 'password:', 'password: a', '://', '"', '["password",', '/login/', 'Bearer ', '\x1b['];
    const slow: string[] = [];
    for (const head of heads) for (const part of parts) {
      const text = (head + part.repeat(65_536)).slice(0, 65_535) + '\x01';
      for (const [name, run] of [['mask', mask], ['short', short], ['serverLine', serverLine]] as const) {
        // the best of three: another program can take the processor for a moment
        let best = Infinity;
        for (let i = 0; i < 3 && best > 500; i++) { const from = performance.now(); run(text); best = Math.min(best, performance.now() - from); }
        if (best > 500) slow.push(`${name} ${JSON.stringify(head)} ${JSON.stringify(part)} ${Math.round(best)} ms`);
      }
    }
    expect(slow).toEqual([]);
  }, 60_000);
  it('leaves no half of one where a long text is cut', () => {
    for (const secret of ['sk-S3CRETS3CRETS3CRET', 'postgres://me:S3CRET!S3CRET@db/x', '/reset-password/S3CRETabcdefgh1', 'password S3CRETword1', '["password","S3CRETword"]', 'eyJS3CRETS3CRET', 'token=S3CRETS3CRET']) {
      // hidden first, so that what stands at the cut still fits in what is shown
      for (let n = 7900; n <= 8010; n++) expect(short(`token=${'x'.repeat(n - 6)} ${secret}`), `${n} ${secret}`).not.toMatch(/S3C/);
    }
    expect(short('a b '.repeat(5000), 20)).toBe(`${'a b '.repeat(5).slice(0, 19)}…`);
  });
  it('lets none into an event', async () => {
    const a = await app((_q, r) => { r.writeHead(500, { 'content-type': 'application/json', 'set-cookie': 'sid=S3CRET' }).end(`{"error":"no","token":"S3CRET","more":"${'z'.repeat(3000)}"}`); });
    const p = await phoneAt(a.url);
    await p.get('/api?key=S3CRET', { method: 'POST', body: '{"note":"S3CRET"}', headers: { authorization: 'Bearer S3CRETS3CRET', cookie: `${p.cookie}; sid=S3CRET` } });
    await p.say({ k: 'log', l: 'error', t: 'sent {"password":"S3CRET"}', p: '/in?token=S3CRET' }, { k: 'open', p: '/in?token=S3CRET' });
    const [r] = await settled(p.door);
    expect(r!.answer).toMatch(/^\{"error":"no","token":"•••"/);
    expect(r!.answer).toHaveLength(1000);
    expect(JSON.stringify(p.door.state().events)).not.toContain('S3CRET');
    expect(JSON.stringify(p.door.state().events)).not.toContain(p.cookie.split('=')[1]);
  });
});

describe('the script in the page', () => {
  /** Just enough of a browser to run it. */
  function browser() {
    const on: Record<string, ((e: unknown) => void)[]> = {}, sent: Record<string, unknown>[] = [], printed: unknown[][] = [];
    const later: (() => void)[] = [];
    const listen = (name: string, f: (e: unknown) => void) => { (on[name] ??= []).push(f); };
    const location = { pathname: '/', search: '', hash: '', origin: 'http://10.0.0.2:5' };
    const print = (...a: unknown[]) => { printed.push(a); };
    const window: Record<string, unknown> = {
      setTimeout: (f: () => void) => { later.push(f); }, setInterval: () => 0, addEventListener: listen, console: { log: print, info: print, warn: print, error: print },
      history: { pushState: (_s: unknown, _t: string, to: string) => { location.pathname = to; }, replaceState: () => {} },
    };
    window.top = window;
    const navigator = { sendBeacon: () => { throw Error('A page can hide where a beacon comes from.'); } };
    window.fetch = (_u: string, { body }: { body: string }) => { expect(body.length).toBeLessThan(60_000); sent.push(...(JSON.parse(body) as { list: Record<string, unknown>[] }).list); return Promise.resolve(); };
    const context = { window, navigator, location, document: { visibilityState: 'visible', addEventListener: listen }, performance: { now: () => 1, getEntriesByType: () => [{ loadEventEnd: 812.6 }] } };
    runInNewContext(watchScript(), context);
    return { window, console: window.console as Console, history: window.history as History, sent, printed, fire: (name: string, e: unknown = {}) => on[name]?.forEach((f) => f(e)), run: () => { while (later.length) later.shift()!(); } };
  }
  it('reports the console, errors and addresses, and leaves the page as it was', () => {
    const b = browser();
    const round: Record<string, unknown> = { a: 1, get bad() { throw new Error('no'); } };
    round.self = round;
    b.console.log('user', round);
    b.console.warn('%cBig %s', 'color:red', 'news');
    b.console.error(Array.from({ length: 1e5 }, () => 'x'.repeat(1000)));
    b.fire('error', { message: 'Boom', filename: 'a.js', lineno: 3 });
    b.fire('unhandledrejection', { reason: 'nope' });
    b.history.pushState(null, '', '/plan');
    b.fire('load');
    b.run();
    expect(b.printed[0]).toEqual(['user', round]);
    expect(b.sent.map((e) => [e.k, e.l ?? e.p])).toEqual([['log', 'info'], ['log', 'warn'], ['log', 'error'], ['log', 'error'], ['log', 'error'], ['open', '/plan'], ['open', '/plan']]);
    expect(b.sent[0]!.t).toBe('user {"a":1,"bad":"(could not be read)","self":"(itself)"}');
    expect(b.sent[1]!.t).toBe('Big news');
    expect(String(b.sent[2]!.t).length).toBeLessThan(2100);
    expect([b.sent[3]!.t, b.sent[4]!.t, b.sent[6]!.ms]).toEqual(['Boom (a.js:3)', 'Unhandled rejection: nope', 813]);
  });
  it('caps a flood, and does not go round when reading a value logs again', () => {
    const b = browser();
    b.console.log({ get a() { b.console.log('inside'); return 1; } });
    for (let i = 0; i < 5000; i++) b.console.log(i);
    b.run();
    expect(b.printed).toHaveLength(5002);
    expect(b.sent).toHaveLength(201);
    expect(b.sent.at(-1)!.t).toContain('more lines were left out');
  });
});

describe('closing', () => {
  it('ends everything at once, also twice', async () => {
    const a = await app(() => { /* never answers */ });
    const log = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'dev.log');
    const p = await phoneAt(a.url, { log });
    const hanging = expect(p.get('/slow')).rejects.toThrow();
    await wait(() => expect(requests(p.door)).toHaveLength(1));
    await Promise.all([p.door.close(), p.door.close()]);
    await p.door.close();
    await hanging;
    const said = p.states.length;
    await expect(ask(p.base, '/')).rejects.toThrow(/ECONNREFUSED/);
    await wait(async () => expect(await new Promise((r) => { a.server.getConnections((_e, n) => r(n)); })).toBe(0));
    expect(p.states).toHaveLength(said);
    expect(p.door.state().phone?.live).toBe(false);
  });
});

/** The first line of the answer to a bare WebSocket handshake. */
function upgrade(base: string, headers: Record<string, string>): Promise<string> {
  const { hostname, port, host } = new URL(base);
  return new Promise((done, no) => {
    const s = connect(Number(port), hostname, () => s.write(`GET /ws HTTP/1.1\r\n${Object.entries({ host, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', ...headers }).map(([k, v]) => `${k}: ${v}\r\n`).join('')}\r\n`));
    s.on('data', (d) => { done(String(d).split('\r\n')[0]!); s.destroy(); }).on('error', no);
  });
}
