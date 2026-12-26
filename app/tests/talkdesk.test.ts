import { mkdtempSync } from 'node:fs';
import { request } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { X509Certificate } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { ownCert } from '../src/engine/own-cert';
import { ScanWay } from '../src/engine/scanway';
import { TalkDesk } from '../src/engine/talkdesk';

const ends: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const end of ends.splice(0)) await end(); });

/** A phone that said yes to the warning about the certificate. */
const ask = (url: string, method = 'GET', headers: Record<string, string> = {}, body?: Buffer) => new Promise<{ status: number; text: string; headers: Record<string, unknown> }>((done, fail) => {
  const r = request(url, { method, headers, rejectUnauthorized: false }, (a) => { let text = ''; a.on('data', (d) => { text += d; }); a.on('end', () => done({ status: a.statusCode!, text, headers: a.headers })); });
  r.on('error', fail); r.end(body);
});
async function start(heard = 'Circle the map.') {
  const ears = { begin: vi.fn(), more: vi.fn(), end: vi.fn(async () => heard) }, said = vi.fn(), pressed = vi.fn(), here = vi.fn(), to = vi.fn(), talks = vi.fn();
  const desk = new TalkDesk({ computer: 'My <PC>', ears, said, pressed, here, to, talks, hold: 50, silent: 300 });
  const file = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'cert.json');
  const way = new ScanWay(vi.fn(), () => '127.0.0.1', { place: '/talk/', safe: (at) => ownCert(file, at) });
  ends.push(() => way.close());
  const { url } = await way.open(desk), origin = new URL(url).origin, at = `${origin}/talk/`;
  const into = await ask(url, 'POST'), cookie = String((into.headers['set-cookie'] as string[])[0]), as = { cookie: cookie.split(';')[0]!, origin };
  const post = (what: string, body?: Buffer, headers = as) => ask(`${at}${what}`, 'POST', headers, body);
  return { ears, said, pressed, here, to, talks, desk, at, as, cookie, post };
}

it('keeps the certificate of this address, and makes another for another one', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'cert.json'), one = await ownCert(file, '192.168.1.5'), seen = new X509Certificate(one.cert);
  expect(seen.checkIP('192.168.1.5')).toBe('192.168.1.5');
  expect((Date.parse(seen.validTo) - Date.now()) / 86_400_000).toBeLessThan(398);
  expect(await ownCert(file, '192.168.1.5')).toEqual(one);
  expect((await ownCert(file, '10.0.0.2')).cert).not.toBe(one.cert);
});

it('gives the page over https only to who has the code', async () => {
  const { at, as, cookie } = await start();
  expect(at).toMatch(/^https:/);
  expect(cookie).toContain('Secure');
  expect((await ask(at)).status).toBe(403);
  const page = await ask(at, 'GET', as);
  expect(page.text).toContain('My &#60;PC&#62;');
  expect(page.text).not.toContain('My <PC>');
  expect(page.headers['content-security-policy']).toContain("default-src 'none'");
});

it('hands on what is said, and gives the answer back', async () => {
  const { ears, said, desk, post, pressed, here } = await start(), sound = Buffer.alloc(4);
  sound.writeInt16LE(16384, 0); sound.writeInt16LE(-32768, 2);
  expect((await post('on?me=a')).status).toBe(200);
  expect(here).toHaveBeenCalledWith(true);
  await post('sound?me=a', sound);
  expect([...ears.more.mock.calls[0]![0 as never] as Float32Array]).toEqual([0.5, -1]);
  desk.words('Circle');
  expect(JSON.parse((await post('now?me=a&v=0')).text)).toMatchObject({ words: 'Circle' });
  await post('off?me=a');
  await vi.waitFor(() => expect(said).toHaveBeenCalledWith('Circle the map.'));
  desk.show({ says: 'Circled “The map”.', press: [{ id: 'undo', label: 'Undo' }] });
  expect(JSON.parse((await post('now?me=a&v=0')).text)).toMatchObject({ busy: false, says: { press: [{ id: 'undo' }] } });
  await post('press?me=a&id=undo');
  expect(pressed).toHaveBeenCalledWith('undo');
});

it('listens to one phone at a time, and not to another site', async () => {
  const { ears, said, post, as, here } = await start();
  await post('on?me=a');
  expect((await post('on?me=b')).status).toBe(409);
  expect((await post('sound?me=b', Buffer.alloc(4))).status).toBe(409);
  expect((await post('sound?me=a', Buffer.alloc(4), { ...as, origin: 'https://elsewhere.example' })).status).toBe(403);
  expect((await post('sound?me=a', Buffer.alloc(200_000))).status).toBe(413);
  expect(ears.more).not.toHaveBeenCalled();
  // who closes the page halfway said nothing
  await post('bye?me=a'); await post('bye?me=b');
  expect(here).toHaveBeenLastCalledWith(false);
  expect(said).not.toHaveBeenCalled();
});

it('says so when nothing was heard', async () => {
  const { said, post } = await start('');
  await post('on?me=a'); await post('off?me=a');
  await vi.waitFor(async () => expect(JSON.parse((await post('now?me=a&v=0')).text).trouble).toContain('heard nothing'));
  expect(said).not.toHaveBeenCalled();
});

it('hands on every sentence while the phone goes on listening', async () => {
  const { said, desk, post, talks } = await start('');
  await post('on?me=a');
  desk.sentence('Circle the map.'); desk.sentence('Add a boat.');
  expect(said.mock.calls).toEqual([['Circle the map.'], ['Add a boat.']]);
  expect(talks.mock.calls).toEqual([[true]]);
  await post('off?me=a');
  await vi.waitFor(async () => expect(JSON.parse((await post('now?me=a&v=0')).text)).toMatchObject({ busy: false, trouble: '' }));
  expect(talks).toHaveBeenLastCalledWith(false);
});

it('stops when the phone falls asleep', async () => {
  const { said, post, talks } = await start('Half a sen');
  await post('on?me=a');
  await vi.waitFor(() => expect(talks).toHaveBeenLastCalledWith(false));
  expect(said).not.toHaveBeenCalled();
});

it('lets the computer start it, and both choose where the words go', async () => {
  const { desk, post, to } = await start();
  desk.listen(true); desk.to('prompt');
  expect(JSON.parse((await post('now?me=a&v=0')).text)).toMatchObject({ asks: { n: 1, on: true }, to: 'prompt' });
  await post('to?me=a&to=board');
  expect(to).toHaveBeenCalledWith('board');
  expect(JSON.parse((await post('now?me=a&v=0')).text).to).toBe('board');
});
