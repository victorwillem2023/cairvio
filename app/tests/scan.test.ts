import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPointed, isScene, POINTED_FOLDER, withoutPointed, withPointed } from '../src/engine/pointed';
import { AS_IS, keepScan, nameOf } from '../src/engine/scan';
import { moveTo, practiceWay, ScanDesk } from '../src/engine/scandesk';
import { findPaper, flatten, scanPage, type Corners } from '../src/engine/scanpage';
import { stepFor } from '../src/engine/steps';
import { handleScans } from '../src/main/scan';

vi.mock('electron', () => ({ nativeImage: {} }));

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const folder = () => join(mkdtempSync(join(tmpdir(), 'cairvio-')), POINTED_FOLDER);
const closing: (() => void)[] = [];
afterEach(() => { for (const c of closing.splice(0)) c(); });

async function desk(now = () => 1000) {
  const at = folder(), came: string[] = [], d = new ScanDesk(at, (k) => came.push(k), now);
  const server = createServer((req, res) => void d.answer(req, res, req.url!));
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  closing.push(() => { server.closeAllConnections(); server.close(); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = (name: string, body: Buffer, origin = url) => fetch(`${url}/send?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Uint8Array(body), headers: { Origin: origin } });
  return { d, at, came, url, send };
}

describe('what a phone sends', () => {
  it('keeps a scan in the folder of the talk, under a name of ours', async () => {
    const { d, at, came, send } = await desk();
    d.open({ key: 's1', name: 'My house' });
    expect((await send('done, commit it.jpg', JPG)).status).toBe(200);
    expect(came).toEqual(['s1']);
    const [scan] = d.list('s1');
    expect(scan!.files).toHaveLength(1);
    expect(scan!.files[0]).toMatch(/scan-[0-9a-f]{8}\.jpg$/);
    expect(scan!.files[0]!.startsWith(join(at, 's1'))).toBe(true);
    expect(readFileSync(scan!.files[0]!).equals(JPG)).toBe(true);
    // it waits until it goes, also when the window asks twice
    expect(d.list('s1')).toEqual([scan]);
    expect(d.gone(scan!.id)).toEqual(scan);
    expect(d.list('s1')).toEqual([]);
    expect(came).toEqual(['s1', 's1']);
  });
  it('sends nothing to another talk than the page says', async () => {
    const { d, url } = await desk();
    d.open({ key: 'a', name: 'My house' });
    const to = /const TO = "(\w+)"/.exec(await (await fetch(url)).text())![1]!;
    const send = () => fetch(`${url}/send?to=${to}&name=a.jpg`, { method: 'POST', body: new Uint8Array(JPG), headers: { Origin: url } });
    expect((await send()).status).toBe(200);
    d.open({ key: 'b', name: 'Work' });
    const no = await send();
    expect([no.status, await no.text()]).toEqual([409, expect.stringContaining('“Work”')]);
    expect(d.list('b')).toEqual([]);
  });
  it('lets go of a phone that is gone halfway', async () => {
    let now = 0;
    const d = new ScanDesk(folder(), () => undefined, () => now, 100), server = createServer((req, res) => void d.answer(req, res, req.url!));
    await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
    closing.push(() => { server.closeAllConnections(); server.close(); });
    const { port } = server.address() as AddressInfo;
    d.open({ key: 'a', name: 'x' });
    const phone = connect(port, '127.0.0.1');
    closing.push(() => phone.destroy());
    phone.on('error', () => undefined).write(`POST /send?name=a.jpg HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nOrigin: http://127.0.0.1:${port}\r\nContent-Length: 5000\r\n\r\n`);
    phone.write(JPG);
    // while it sends, the time doesn't count
    await new Promise((r) => setTimeout(r, 40));
    now = 61 * 60_000;
    expect(d.quiet).toBe(false);
    await vi.waitFor(() => expect(d.quiet).toBe(true));
    expect(d.list('a')).toEqual([]);
  });
  it('takes nothing before the person asks for it, or after ten minutes of quiet', async () => {
    let now = 0;
    const { d, at, url, send } = await desk(() => now);
    expect((await send('a.jpg', JPG)).status).toBe(409);
    expect(await (await fetch(url)).text()).toContain('Press “Scan with your phone”');
    d.open({ key: 's1', name: 'x' });
    now = 61 * 60_000;
    expect((await send('a.jpg', JPG)).status).toBe(409);
    expect(existsSync(at)).toBe(false);
  });
  it('refuses another site, other kinds of files, and files that lie about their kind', async () => {
    const { d, at, send } = await desk();
    d.open({ key: 's1', name: 'x' });
    expect((await send('a.jpg', JPG, 'https://elsewhere.example')).status).toBe(403);
    for (const name of ['run.exe', 'x.constructor', '../../a', 'page.html', '']) expect((await send(name, JPG)).status).toBe(422);
    const lied = await send('plan.pdf', JPG);
    expect([lied.status, await lied.text()]).toEqual([422, 'This isn’t a real PDF file.']);
    expect((await send('a.jpg', Buffer.alloc(0))).status).toBe(422);
    expect(d.list('s1')).toEqual([]);
    expect(readdirSync(join(at, 's1'))).toEqual([]);
  });
  it('stops at a file that is too big and keeps nothing of it', async () => {
    const at = folder();
    const much = Readable.from((function* () { yield JPG; for (let i = 0; i < 31; i++) yield Buffer.alloc(1 << 20); })());
    await expect(keepScan(much, at, 'a.jpg', 'a')).rejects.toThrow('too big');
    expect(readdirSync(at)).toEqual([]);
  });
  it('keeps what the phone called a drawing beside it, and moves both to a new talk', async () => {
    const at = folder(), kept = await keepScan(Readable.from([Buffer.from('%PDF-1.7 x')]), join(at, 'new-1'), 'Ground floor <b>.pdf', 'x');
    expect(kept.label).toBe('Ground floor b .pdf');
    const moved = moveTo(kept.files, join(at, 's2'));
    expect(JSON.parse(readFileSync(moved[0]!, 'utf8'))).toMatchObject({ file: moved[1]!.split(/[\\/]/).at(-1), nameOnThePhone: 'Ground floor b .pdf' });
    expect(readdirSync(join(at, 'new-1'))).toEqual([]);
    expect(moved.every(isPointed)).toBe(true);
  });
  it('takes a file of this computer too, with the name the person knows, and tells the agent it is private', async () => {
    const { d, came } = await desk(), into = { key: 's1', name: 'My house' };
    await d.put(into, 'Ground floor.png', Readable.from([Buffer.concat([Buffer.from('\x89PNG', 'latin1'), Buffer.alloc(40)])]));
    await d.put(into, 'rooms.csv', Readable.from([Buffer.from('room,size\nhall,12')]));
    expect(came).toEqual(['s1', 's1']);
    const [plan, rooms] = d.list('s1');
    expect(plan).toMatchObject({ label: 'Ground floor.png', ext: 'png' });
    expect(plan!.files.at(-1)).toMatch(/file-[0-9a-f]{8}\.png$/);
    // a file that is JSON itself keeps what is in it
    await d.put(into, 'data.json', Readable.from([Buffer.from('{"rooms":[1,2]}')]));
    expect(d.list('s1')[2]!.files.map((f) => readFileSync(f, 'utf8'))).toEqual([expect.stringContaining('data.json'), '{"rooms":[1,2]}']);
    expect(JSON.parse(readFileSync(rooms!.files[0]!, 'utf8'))).toMatchObject({ nameOnTheComputer: 'rooms.csv' });
    const text = withPointed('Build it like this', plan!.files);
    expect(text).toMatch(/leave them out of git/);
    expect(text).not.toContain('Ground floor');
    expect(withoutPointed(text)).toBe('Build it like this');
    expect(stepFor('1', 'Read', { file_path: plan!.files.at(-1) }).label).toBe('What you added');
  });
  it('refuses a program, a file that lies and one in the way of Apple, and keeps nothing of them', async () => {
    const { d, at } = await desk(), into = { key: 's1', name: 'My house' }, put = (name: string) => d.put(into, name, Readable.from([Buffer.from('MZ')]));
    await expect(put('setup.exe')).rejects.toThrow(/can’t use this kind/);
    await expect(put('plan.png')).rejects.toThrow(/isn’t a real PNG/);
    await expect(put('IMG_1.HEIC')).rejects.toThrow(/Save it as JPG/);
    expect(d.list('s1')).toEqual([]);
    expect(existsSync(join(at, 's1')) ? readdirSync(join(at, 's1')) : []).toEqual([]);
  });
  it('still takes only its own kinds from a phone', async () => {
    const { d, send } = await desk();
    d.open({ key: 's1', name: 'My house' });
    expect((await send('notes.txt', Buffer.from('hello'))).status).toBe(422);
  });
  it('moves nothing when one of the files is not there', () => {
    const at = folder(), one = join(at, 'scan-0a1b2c3d.pdf');
    mkdirSync(at, { recursive: true });
    writeFileSync(one, 'x');
    expect(() => moveTo([one, join(at, 'scan-ffffffff.pdf')], join(at, 's'))).toThrow();
    expect([existsSync(one), readdirSync(join(at, 's'))]).toEqual([true, []]);
  });
  it('sends drawings as they are, also when a phone calls them images', () => {
    for (const n of ['a.dwg', 'plan.DXF', 'x.pdf', 'room.glb']) expect(AS_IS.test(n)).toBe(true);
    for (const n of ['a.jpg', 'a.heic', 'a.png']) expect(AS_IS.test(n)).toBe(false);
  });
  it('makes names safe to show', () => { expect(nameOf('a\n\nb\u202e/c.pdf')).toBe('a b c.pdf'); });
  it('opens the practice page only with its own secret', async () => {
    const { d } = await desk();
    const { url } = await practiceWay()(d);
    expect((await fetch(url)).status).toBe(200);
    expect((await fetch(new URL('/', url))).status).toBe(404);
  });
});

it('a folder with scans that can’t be emptied never keeps the program from starting', () => {
  const at = folder(), on = (where: string) => handleScans(() => undefined, { folder: where } as never);
  mkdirSync(at, { recursive: true });
  on(at).clear();
  expect(existsSync(at)).toBe(false);
  // no system takes this name, so the removal itself throws
  expect(() => on(`${at}\0`).clear()).not.toThrow();
});

describe('what the agent hears', () => {
  const scan = '/n/cairvio-pointed/s/scan-0a1b2c3d.jpg', point = '/n/cairvio-pointed/s/0a1b2c3d.json';
  it('names scans apart from what was pointed at, and never as the person’s words', () => {
    const text = withPointed('Make it 3D', [point, scan]);
    expect(text).toContain(`running app (read these files first):\n- ${point}\n`);
    expect(text).toContain(`:\n- ${scan}`);
    expect(withoutPointed(text)).toBe('Make it 3D');
    expect(withoutPointed(withPointed('Make it 3D', [scan]))).toBe('Make it 3D');
    expect(withPointed('x', [])).toBe('x');
    expect(stepFor('1', 'Read', { file_path: scan }).label).toBe('What you scanned');
  });
});

/** A made-up photo: a light sheet between these corners on a dark table, darker towards its right side. */
function photo(width: number, height: number, c: Corners) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const inside = c.every(([ax, ay], i) => { const [bx, by] = c[(i + 1) % 4]!; return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0; });
    data.set(inside ? [235, 235, x > width / 2 ? 200 : 235, 255] : [60, 50, 40, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}
describe('a paper in a photo', () => {
  const corners: Corners = [[40, 30], [190, 45], [205, 150], [25, 140]];
  it('finds its corners', () => {
    const found = findPaper(photo(240, 180, corners))!;
    found.forEach(([x, y], i) => { expect(Math.abs(x - corners[i]![0])).toBeLessThan(4); expect(Math.abs(y - corners[i]![1])).toBeLessThan(4); });
  });
  it('finds them when a thick frame cuts the drawing in two', () => {
    const from = photo(240, 180, corners);
    for (let y = 55; y < 130; y++) for (let x = 55; x < 180; x++) if (x < 60 || x > 174 || y < 60 || y > 124) from.data.set([20, 20, 20, 255], (y * 240 + x) * 4);
    findPaper(from)!.forEach(([x, y], i) => { expect(Math.hypot(x - corners[i]![0], y - corners[i]![1])).toBeLessThan(5); });
  });
  it('says so when there is none', () => { expect(findPaper(photo(240, 180, [[0, 0], [0, 0], [0, 0], [0, 0]]))).toBeNull(); expect(findPaper(photo(240, 180, [[100, 80], [130, 80], [130, 100], [100, 100]]))).toBeNull(); });
  it('lays it flat, without the table around it', () => {
    const flat = flatten(photo(240, 180, corners), corners, 100);
    expect(flat.width).toBe(100);
    const red = (x: number, y: number) => flat.data[(y * flat.width + x) * 4]!;
    for (const [x, y] of [[3, 3], [96, 3], [96, flat.height - 4], [3, flat.height - 4], [50, 30]] as const) expect(red(x, y)).toBeGreaterThan(225);
  });
  it('gives a plan its own proportions back, from any side', () => {
    // a real sheet of 210 by 297, tipped and turned in front of a lens
    for (const [tip, turn, side, lens] of [[0.5, 0.2, 0.3, 1200], [0.6, 0, 0, 1200], [0, 0, 0, 1200], [0.3, 1.2, -0.4, 1500]] as const) {
      const c = ([[-105, -148.5], [105, -148.5], [105, 148.5], [-105, 148.5]] as const).map(([x, y]) => {
        const a = x * Math.cos(turn) - y * Math.sin(turn), b = x * Math.sin(turn) + y * Math.cos(turn);
        const y1 = b * Math.cos(tip), z1 = b * Math.sin(tip), x2 = a * Math.cos(side) + z1 * Math.sin(side), z = 600 + z1 * Math.cos(side) - a * Math.sin(side);
        return [800 + (lens * x2) / z, 600 + (lens * y1) / z];
      }) as Corners;
      const flat = flatten({ width: 1600, height: 1200, data: new Uint8ClampedArray(1600 * 1200 * 4) }, c, 300);
      expect(Math.abs(flat.width / flat.height / (210 / 297) - 1)).toBeLessThan(0.03);
    }
  });
  it('puts a point where it belongs, seen from above', () => {
    // a square seen at an angle: the middle of the paper is where its diagonals cross
    const from = photo(240, 180, corners), [p, q, r, s] = corners;
    const t = ((q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0])) / ((r[0] - p[0]) * (s[1] - q[1]) - (r[1] - p[1]) * (s[0] - q[0]));
    const mx = Math.round(p[0] + t * (r[0] - p[0])), my = Math.round(p[1] + t * (r[1] - p[1]));
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) from.data.set([0, 0, 0, 255], ((my + y) * 240 + mx + x) * 4);
    const flat = flatten(from, corners, 180);
    expect(flat.data[(Math.floor(flat.height / 2) * flat.width + Math.floor(flat.width / 2)) * 4]!).toBeLessThan(60);
  });
});

it('the page shows the name of the talk as words, and its script is whole', () => {
  const page = scanPage('n0', '<img src=x>');
  expect(page).not.toContain('<img src=x>');
  const script = /<script nonce="n0">([\s\S]*)<\/script>/.exec(page)![1]!;
  expect(() => new Function(script)).not.toThrow();
});

it('knows the files of a scene the person picked as theirs', () => {
  const at = `/tmp/${POINTED_FOLDER}/s1/scene-1766500000000/day.png`;
  expect([isPointed(at), isScene(at)]).toEqual([true, true]);
  const model = join(at, '..', 'm', 'polyhaven', 'sofa', 'textures', 'sofa.jpg');
  expect([isPointed(model), isScene(model)]).toEqual([true, true]);
  for (const kind of ['video', 'music']) { const own = `/tmp/${POINTED_FOLDER}/s1/${kind}-1766500000000/tracks.json`; expect([isPointed(own), isScene(own)]).toEqual([true, false]); }
  expect(isPointed(`/tmp/${POINTED_FOLDER}/s1/part/menu/Menu.tsx`)).toBe(false);
  expect(stepFor('', 'Read', { file_path: at }).label).toContain('The scene you picked');
});
