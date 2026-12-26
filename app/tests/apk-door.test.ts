import { mkdtempSync, writeFileSync } from 'node:fs';
import { get, request, type IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openFileDoor, rangeOf, whole, type FileDoor } from '../src/engine/apk-door';

const doors: FileDoor[] = [];
afterEach(async () => { for (const d of doors.splice(0)) await d.close(); });
async function door(o: { size?: number; stays?: number; still?: number; most?: number; name?: string } = {}) {
  const file = join(mkdtempSync(join(tmpdir(), 'door-')), 'x.apk'), bytes = Buffer.alloc(o.size ?? 1000, 'abcdefghij');
  writeFileSync(file, bytes);
  const ended = vi.fn(), changed = vi.fn();
  const d = await openFileDoor({ file, name: o.name ?? 'My <b>app</b>', address: '127.0.0.1', ended, changed, ...o });
  doors.push(d);
  const at = new URL(d.state().url).origin;
  const enter = async () => (await fetch(d.state().url, { method: 'POST', redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0]!;
  return { d, at, bytes, ended, enter, ask: (cookie: string, headers: Record<string, string> = {}, method = 'GET') => fetch(`${at}/app.apk`, { method, headers: { cookie, ...headers } }) };
}
const status = (url: string, headers: Record<string, string>) => new Promise<number>((ok) => { get(url, { headers }, (r) => { r.resume(); ok(r.statusCode!); }); });

describe('the door for an app file', () => {
  it('opens only with the code, once, and only under its own name', async () => {
    const { d, at, enter } = await door();
    expect((await fetch(`${at}/app.apk`)).status).toBe(403);
    expect((await fetch(`${at}/__cairvio/in/wrong`, { method: 'POST' })).status).toBe(403);
    const code = d.state().url, cookie = await enter();
    expect((await fetch(code, { method: 'POST' })).status).toBe(403);
    expect(await status(`${at}/app.apk`, { cookie, host: 'evil.example' })).toBe(403);
    expect(await status(`${at}/app.apk`, { cookie })).toBe(200);
    for (const path of ['/other.apk', '/..%2f..%2fx', '/app.apk?file=C:/x', '//x']) expect((await fetch(at + path, { headers: { cookie } })).status).toBe(404);
    expect((await fetch(`${at}/app.apk`, { method: 'POST', headers: { cookie } })).status).toBe(405);
  });
  it('stops who keeps guessing', async () => {
    const { at } = await door();
    const seen: number[] = [];
    for (let i = 0; i < 12; i++) seen.push((await fetch(`${at}/__cairvio/in/${i}`, { method: 'POST' })).status);
    expect(seen.at(-1)).toBe(429);
  });
  it('gives the whole file, a part of it, or only what is known of it', async () => {
    const { bytes, enter, ask, d } = await door(), cookie = await enter();
    const whole = await ask(cookie);
    expect(Object.fromEntries(['content-type', 'content-length', 'content-disposition', 'cache-control', 'accept-ranges'].map((h) => [h, whole.headers.get(h)]))).toEqual({
      'content-type': 'application/vnd.android.package-archive', 'content-length': '1000', 'content-disposition': 'attachment; filename="My-bappb.apk"', 'cache-control': 'no-store', 'accept-ranges': 'bytes' });
    expect(Buffer.from(await whole.arrayBuffer()).equals(bytes)).toBe(true);
    await vi.waitFor(() => expect(d.state().phone).toBe('done'));
    const part = await ask(cookie, { range: 'bytes=10-19' });
    expect([part.status, part.headers.get('content-range'), part.headers.get('content-length'), await part.text()]).toEqual([206, 'bytes 10-19/1000', '10', 'abcdefghij']);
    expect((await ask(cookie, { range: 'bytes=990-' })).headers.get('content-length')).toBe('10');
    expect((await ask(cookie, { range: 'bytes=5-9', 'if-range': '"another"' })).status).toBe(200);
    expect((await ask(cookie, { range: 'bytes=5-9', 'if-range': whole.headers.get('etag')! })).status).toBe(206);
    const out = await ask(cookie, { range: 'bytes=1000-' });
    expect([out.status, out.headers.get('content-range')]).toEqual([416, 'bytes */1000']);
    const head = await ask(cookie, {}, 'HEAD');
    expect([head.status, head.headers.get('content-length'), await head.text()]).toEqual([200, '1000', '']);
  });
  it('reads a range the way browsers write it', () => {
    expect(rangeOf(undefined, 100)).toBe(null);
    expect(rangeOf('bytes=-10', 100)).toEqual({ from: 90, to: 99 });
    expect(rangeOf('bytes=-0', 100)).toBe(false);
    expect(rangeOf('bytes=50-500', 100)).toEqual({ from: 50, to: 99 });
    expect(rangeOf('bytes=9-3', 100)).toBe(null);
    expect(rangeOf('bytes=0-1,5-6', 100)).toBe(null);
  });
  it('shows the name as text, and nothing of a key', async () => {
    const { at, enter } = await door(), page = await (await fetch(`${at}/`, { headers: { cookie: await enter() } })).text();
    expect(page).toContain('My &#60;b&#62;app');
    expect(page.replace(/<style[\s\S]*?<\/style>|data:[^"')]+/g, '')).not.toMatch(/password|key/i);
  });
  it('is only for a network at home', async () => {
    for (const address of ['8.8.8.8', '0.0.0.0', '172.32.0.1']) await expect(openFileDoor({ file: __filename, name: 'x', address, ended: () => {}, changed: () => {} })).rejects.toThrow('no network');
  });
  it('closes after its time', async () => {
    const { ended, at } = await door({ stays: 200 });
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce(), { timeout: 2000 });
    await expect(fetch(at)).rejects.toThrow();
  });

  const slow = (at: string, cookie: string) => new Promise<IncomingMessage>((ok) => { request(`${at}/app.apk`, { headers: { cookie } }, (r) => { r.pause(); ok(r); }).end(); });
  /** Starts one, takes a little of it, and hangs up. */
  const breakOff = async (at: string, cookie: string) => { const r = await slow(at, cookie); r.on('error', () => {}); await new Promise((ok) => { r.once('data', ok).resume(); }); r.destroy(); await new Promise((ok) => setTimeout(ok, 100)); };
  it('gives the whole file after one that broke off, and leaves the others alone', async () => {
    const wrong = vi.fn();
    process.on('uncaughtException', wrong); process.on('warning', wrong);
    try {
      const { at, enter, ask, bytes, d } = await door({ size: 20_000_000 }), cookie = await enter();
      const other = await slow(at, cookie), got: Buffer[] = [], over = new Promise((ok, no) => { other.once('end', ok); other.once('error', no); });
      await breakOff(at, cookie);
      expect(d.state().phone).not.toBe('done');
      expect(Buffer.from(await (await ask(cookie)).arrayBuffer()).equals(bytes)).toBe(true);
      other.on('data', (b: Buffer) => { got.push(b); }).resume();
      await over;
      expect(Buffer.concat(got).equals(bytes)).toBe(true);
      const many = await Promise.all(Array.from({ length: 14 }, async () => (await (await ask(cookie)).arrayBuffer()).byteLength));
      expect(new Set(many)).toEqual(new Set([bytes.length]));
      await new Promise((ok) => setTimeout(ok, 50));
      expect(wrong).not.toHaveBeenCalled();
    } finally { process.off('uncaughtException', wrong); process.off('warning', wrong); }
  }, 20_000);
  it('says that it is on the phone only when all of it went out', async () => {
    const { at, enter, ask, d, bytes } = await door({ size: 20_000_000 }), cookie = await enter();
    await (await ask(cookie, { range: 'bytes=-10' })).arrayBuffer();
    await new Promise((ok) => setTimeout(ok, 50));
    expect(d.state().phone).toBe('in');
    await breakOff(at, cookie);
    expect(d.state().phone).toBe('in');
    // the phone goes on where it was
    const rest = Buffer.from(await (await ask(cookie, { range: 'bytes=1000-' })).arrayBuffer());
    expect(rest.equals(bytes.subarray(1000))).toBe(true);
    await vi.waitFor(() => expect(d.state().phone).toBe('done'));
    expect(whole([{ from: 5, to: 9 }, { from: 0, to: 4 }], 10)).toBe(true);
    expect(whole([{ from: 6, to: 9 }, { from: 0, to: 4 }], 10)).toBe(false);
  }, 20_000);
  it('outlives a window that is gone while a phone asks', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'door-')), 'x.apk');
    writeFileSync(file, 'abc');
    const d = await openFileDoor({ file, name: 'x', address: '127.0.0.1', ended: () => {}, changed: () => { throw Error('Object has been destroyed'); } });
    doors.push(d);
    const cookie = (await fetch(d.state().url, { method: 'POST', redirect: 'manual' })).headers.get('set-cookie')!.split(';')[0]!;
    expect(await (await fetch(`${new URL(d.state().url).origin}/app.apk`, { headers: { cookie } })).text()).toBe('abc');
  });
  it('finishes a download that is under way when its time is over', async () => {
    const { at, enter, ended, bytes } = await door({ size: 60_000_000, stays: 500, still: 2000 });
    const r = await slow(at, await enter());
    let got = 0;
    r.on('data', (d: Buffer) => { got += d.length; });
    // more than fits on the way, so it is still under way however fast the computer is
    r.pause();
    await new Promise((ok) => setTimeout(ok, 800));
    expect(ended).not.toHaveBeenCalled();
    expect(got).toBeLessThan(bytes.length);
    await new Promise((ok) => { r.once('end', ok); r.resume(); });
    expect(got).toBe(bytes.length);
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce(), { timeout: 3000 });
  }, 20_000);
  it('does not stay open for a phone that stands still', async () => {
    const { at, enter, ended } = await door({ size: 60_000_000, stays: 300, still: 600 });
    const r = await slow(at, await enter());
    r.on('error', () => {});
    await new Promise((ok) => setTimeout(ok, 450));
    expect(ended).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(ended).toHaveBeenCalledOnce(), { timeout: 4000 });
  }, 20_000);
});
