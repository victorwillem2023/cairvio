import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lanAddress } from '../src/engine/phone';
import { ScanDesk } from '../src/engine/scandesk';
import { ScanWay } from '../src/engine/scanway';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const ends: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const end of ends.splice(0)) await end(); });

function start(every?: number) {
  let now = 0, address = '127.0.0.1';
  const desk = new ScanDesk(join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'scans'), () => undefined, () => now), changed = vi.fn();
  const way = new ScanWay(changed, () => address, every ? { every } : {});
  ends.push(() => way.close());
  return { desk, way, changed, later: (ms: number) => { now += ms; }, move: (to: string) => { address = to; } };
}
/** What a phone does with the code: it comes in, and keeps its cookie. */
async function comeIn(url: string) {
  const res = await fetch(url, { method: 'POST', redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' } });
  return { status: res.status, to: new URL(res.headers.get('location') ?? '/', url).href, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' };
}
const send = (to: string, cookie: string, origin = new URL(to).origin) => fetch(new URL('send?name=plan.jpg', to), { method: 'POST', body: new Uint8Array(JPG), headers: { cookie, origin } });

describe('the way from a phone to the desk', () => {
  it('lets a phone in with the code, and takes in what it sends', async () => {
    const { desk, way, changed } = start(), first = await way.open(desk);
    desk.open({ key: 's1', name: 'My house' });
    expect(first.qr).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(first.phone).toBeUndefined();
    const { to, cookie } = await comeIn(first.url);
    const page = await fetch(to, { headers: { cookie } }), html = await page.text();
    expect(html).toContain('My house');
    // the page is ours: nothing is put in it, and its own rules stay
    expect(html).not.toContain('__cairvio');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect((await send(to, cookie)).status).toBe(200);
    expect(readFileSync(desk.list('s1')[0]!.files[0]!).equals(JPG)).toBe(true);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    const next = await way.open(desk);
    expect(next.url).not.toBe(first.url);
    expect(next.phone).toBe('iPhone');
  });
  it('keeps out who has no code, an old code, or comes from another site', async () => {
    const { desk, way } = start(), { url } = await way.open(desk);
    desk.open({ key: 's1', name: 'x' });
    const at = `${new URL(url).origin}/scan/`;
    expect((await fetch(at)).status).toBe(403);
    expect((await send(at, '')).status).toBe(403);
    const { cookie } = await comeIn(url);
    expect((await comeIn(url)).status).toBe(403);
    expect((await send(at, cookie, 'http://elsewhere.example')).status).toBe(403);
    expect((await fetch(new URL('/', at), { headers: { cookie } })).status).toBe(404);
    expect(desk.list('s1')).toEqual([]);
  });
  it('shuts when nothing came for ten minutes, and opens again when asked', async () => {
    const { desk, way, later, changed } = start(20), { url } = await way.open(desk);
    desk.open({ key: 's1', name: 'x' });
    await new Promise((r) => setTimeout(r, 80));
    expect((await fetch(url)).status).toBe(200);
    later(11 * 60_000);
    await vi.waitFor(async () => expect(await fetch(url).then(() => true, () => false)).toBe(false));
    expect(changed).toHaveBeenLastCalledWith(true);
    const again = (await way.open(desk)).url;
    // the first try can still go over the line that was just cut
    await vi.waitFor(async () => expect((await fetch(again)).status).toBe(200));
  });
  it('shuts soon after the page on the phone closed, but not when that only loads again', async () => {
    const { desk, way, later, changed } = start(20), { url } = await way.open(desk);
    desk.open({ key: 's1', name: 'x' });
    const { to, cookie } = await comeIn(url), say = (what: string, origin = new URL(to).origin) => fetch(new URL(what, to), { method: 'POST', headers: { cookie, origin } }).then((r) => r.status);
    const rests = () => new Promise((r) => setTimeout(r, 80));
    later(9 * 60_000); expect(await say('here')).toBe(200);
    later(9 * 60_000); await rests();
    expect(await say('bye', 'http://elsewhere.example')).toBe(403);
    expect(await say('bye')).toBe(200);
    expect(await say('here')).toBe(200);
    later(40_000); await rests();
    expect(changed).not.toHaveBeenCalledWith(true);
    const other = await comeIn((await way.open(desk)).url), stays = () => fetch(new URL('here?b', to), { method: 'POST', headers: { cookie: other.cookie, origin: new URL(to).origin } });
    await stays(); await say('bye?a'); await way.leave(); later(40_000); await rests(); // the other phone has its camera open
    expect(changed).not.toHaveBeenCalledWith(true);
    await say('bye?b'); later(40_000);
    await vi.waitFor(() => expect(changed).toHaveBeenLastCalledWith(true));
  });
  it('shuts with the code when no phone came in, and stays for one that did', async () => {
    const { desk, way } = start(), up = (url: string) => fetch(url).then(() => true, () => false), a = await way.open(desk);
    await way.leave();
    expect(await up(a.url)).toBe(false);
    const b = await way.open(desk), left = way.leave();
    await way.open(desk); await left; // the code is back in sight already
    expect(await up(b.url)).toBe(true);
    await comeIn(b.url); await way.leave();
    expect(await up(b.url)).toBe(true);
  });
  it('opens once when it is asked twice at the same time', async () => {
    const { desk, way } = start(), [a, b] = await Promise.all([way.open(desk), way.open(desk)]);
    expect(a.url).toBe(b.url);
  });
  it('moves along to another network', async () => {
    const { desk, way, move } = start(), old = await way.open(desk);
    // a Mac has no second address of its own, so there it is the one on the network
    const other = process.platform === 'darwin' ? lanAddress()! : '127.0.0.2';
    move(other);
    const { url } = await way.open(desk);
    expect(new URL(url).hostname).toBe(other);
    expect((await fetch(url)).status).toBe(200);
    expect(await fetch(old.url).then(() => true, () => false)).toBe(false);
  });
});
