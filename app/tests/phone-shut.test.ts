import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Phone } from '../src/main/phone';
import type { PhoneState } from '../src/shared/phone';

const ends: (() => Promise<unknown> | void)[] = [];
afterEach(async () => { for (const end of ends.splice(0).reverse()) await end(); });

const stop = (s: Server) => new Promise<void>((r) => { s.close(() => r()); s.closeAllConnections(); });
async function app(port = 0) {
  const server = createServer((_q, a) => a.end('the app'));
  await new Promise<void>((r) => { server.listen(port, '127.0.0.1', r); });
  ends.push(() => stop(server));
  return { server, port: (server.address() as AddressInfo).port };
}
function phone(patience?: number) {
  const told: (PhoneState | null)[] = [];
  const p = new Phone((s) => told.push(s), patience);
  ends.push(() => p.close());
  const open = async (port: number) => { const o = await p.open(`http://127.0.0.1:${port}/`, tmpdir(), null, '127.0.0.1'); return o.ok ? new URL(o.state.url).origin : null; };
  return { p, told, open };
}
const reached = (at: string) => fetch(at).then(() => true, () => false);

describe('when the door for the phone shuts', () => {
  it('stays for the same app, also under its other name, and shuts for another one', async () => {
    const { p, open, told } = phone(), { port } = await app();
    const at = (await open(port))!;
    p.follow(`http://localhost:${port}/plan`);
    expect(await reached(at)).toBe(true);
    p.follow(`http://127.0.0.1:${port + 1}/`);
    await vi.waitFor(async () => expect(await reached(at)).toBe(false));
    expect(told.at(-1)).toBe(null);
  });
  it('stays when the window finds no app for a moment, and shuts when the app stays away', async () => {
    const { p, open } = phone(1000), { port, server } = await app(), at = (await open(port))!;
    await stop(server);
    p.follow(null);
    const back = await app(port);
    await new Promise((r) => { setTimeout(r, 1200); });
    expect(await reached(at)).toBe(true);
    await stop(back.server);
    p.follow(null);
    expect(await reached(at)).toBe(true);
    await vi.waitFor(async () => expect(await reached(at)).toBe(false), { timeout: 5000 });
  });
  it('shuts when that app ended, and not for another one', async () => {
    const { p, open } = phone(), { port } = await app(), at = (await open(port))!;
    p.ended(`http://127.0.0.1:${port + 1}/`);
    expect(await reached(at)).toBe(true);
    p.ended(`http://localhost:${port}/`);
    await vi.waitFor(async () => expect(await reached(at)).toBe(false));
  });
  it('does not open for an app that is gone already', async () => {
    const { p } = phone(), { port, server } = await app();
    await stop(server);
    expect(await p.open(`http://127.0.0.1:${port}/`, tmpdir(), null, '127.0.0.1')).toEqual({ ok: false, why: 'no-app' });
  });
  it('never opens for an app the window left while it was opening', async () => {
    const { p } = phone(), { port } = await app();
    const opening = p.open(`http://127.0.0.1:${port}/`, tmpdir(), null, '127.0.0.1');
    await Promise.resolve();
    await Promise.resolve();
    p.follow(`http://127.0.0.1:${port + 1}/`);
    expect((await opening).ok).toBe(false);
  });
  it('a Stop that comes while the last one still shuts counts', async () => {
    const { p, open, told } = phone(), { port } = await app();
    await open(port);
    const again = p.open(`http://127.0.0.1:${port}/`, tmpdir(), null, '127.0.0.1');
    void p.close();
    expect((await again).ok).toBe(false);
    expect(told.at(-1)).toBe(null);
  });
  it('waits for an app that starts again, and shuts when it stays away', async () => {
    const { open } = phone(1000), { port, server } = await app(), at = (await open(port))!;
    await stop(server);
    await new Promise((r) => { setTimeout(r, 300); });
    const back = await app(port);
    await new Promise((r) => { setTimeout(r, 1200); });
    expect(await reached(at)).toBe(true);
    await stop(back.server);
    await vi.waitFor(async () => expect(await reached(at)).toBe(false), { timeout: 5000 });
  });
});
