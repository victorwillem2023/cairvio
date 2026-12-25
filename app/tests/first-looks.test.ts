import { expect, test, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { critic, improving, lost, type Critic } from '../src/engine/better';
import { drawPrompt, type Drawer, type DrawWork, type Shot } from '../src/engine/draw';
import { withLetters } from '../src/engine/letters';
import { pageNotes } from '../src/engine/first-looks';
import { pickBetter } from '../src/engine/pick-better';
import { Studio } from '../src/engine/studio';
import type { Start } from '../src/shared/types';

const FONT = Buffer.from('wOF2 letters'), CSS = `/* cyrillic */
@font-face { font-family: 'Fraunces'; font-style: normal; font-weight: 100 900; src: url(https://fonts.gstatic.com/s/fraunces/v1/cyr.woff2) format('woff2'); unicode-range: U+0301, U+0400-045F; }
/* latin */
@font-face { font-family: 'Fraunces'; font-style: normal; font-weight: 100 900; src: url(https://fonts.gstatic.com/s/fraunces/v1/lat.woff2) format('woff2'); unicode-range: U+0000-00FF; }`;
const LINK = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:wght@400;900&amp;display=swap">';

test('letters from the web come to stand beside the drawing', async () => {
  const get = vi.fn(async (url: string) => (url.includes('googleapis') ? Buffer.from(CSS) : FONT)), kept: Buffer[] = [];
  const { html, missing } = await withLetters(`<html><head>${LINK}<style>h1{font-family:Fraunces}</style></head><body>Basil</body></html>`, (b) => { kept.push(b); return 'a/0123456789abcdef.woff2'; }, get);
  expect(missing).toEqual([]);
  expect(html).not.toContain('https://');
  expect(html).toContain("url(a/0123456789abcdef.woff2) format('woff2');unicode-range:U+0000-00FF}</style></head>");
  // only the letters the page uses, and nothing of the page goes out
  expect(get.mock.calls.map(([u]) => u)).toEqual(['https://fonts.googleapis.com/css2?family=Fraunces:wght@400;900&display=swap', 'https://fonts.gstatic.com/s/fraunces/v1/lat.woff2']);
  expect(kept).toEqual([FONT]);
});

test('without internet a page goes on in other letters, and says which', async () => {
  const none = await withLetters(`<head>${LINK}</head>x`, () => 'a/x', async () => { throw Error('offline'); });
  expect(none).toEqual({ html: '<head></head>x', missing: ['Fraunces'] });
  const odd = await withLetters(`<head>${LINK}</head>x`, () => 'a/x', async (u) => Buffer.from(u.includes('googleapis') ? CSS : '<html>'));
  expect(odd.missing).toEqual(['Fraunces']);
  const own = '<style>@font-face{src:url(a/1.woff2)}</style>x';
  expect(await withLetters(own, () => '', async () => { throw Error('not asked'); })).toEqual({ html: own, missing: [] });
  expect(pageNotes('<p>x', ['Fraunces'])).toMatch(/could not be fetched: Fraunces[\s\S]*Nothing in it answers to a press/);
  expect(pageNotes('<input type="checkbox">', [])).toBe('');
});

test('what a next version lost is found, and what only moved is not', () => {
  const was = '<style>b{width:99px}</style><h1>Plants</h1><button>Undo</button><button><b>Add</b> a plant</button><input placeholder="Search"><p>3 days, 1.5 l</p>';
  expect(lost(was, was)).toEqual([]);
  expect(lost(was, '<h1>Plants</h1><button aria-label="Undo"></button><label>add a <i>plant</i></label><p>13 days, 1.5 l</p>')).toEqual(['Search', '3']);
  for (const x of ['Total:5', 'No.3', '$.99']) expect(lost(x, x)).toEqual([]);
  expect(lost('&#8364;12 <button>Save &mdash; now</button>', '€12 <button>Save — now</button>')).toEqual([]);
});

const PAGE = (more = '') => `<!doctype html><html><body><button>Watered</button><button>Undo</button>${more}</body></html>`;
const sheet = (html: string) => ({ letter: 'A', name: 'Tags', idea: 'Tags', html });
const SHOTS = [{ type: 'image', data: 'AAAA', mimeType: 'image/jpeg' }] as unknown as Shot[];
const work = (over: Partial<DrawWork> = {}) => ({ words: 'plants', from: sheet(PAGE()), better: { seen: async () => SHOTS }, stop: new AbortController(), doing: () => {}, show: async () => SHOTS, ...over }) as unknown as DrawWork;

test('a pick is made better in at most two rounds, and what got lost comes back', async () => {
  const gaps: string[][] = [], look = vi.fn<Critic>(async () => ['Letters / small / bigger']);
  const draw: Drawer = async (w) => { gaps.push(w.gaps!); await w.show(sheet(gaps.length < 3 ? '<button>Watered</button>' : PAGE())); };
  await improving(draw, look)(work());
  expect(look).toHaveBeenCalledTimes(2);
  expect(gaps.map((g) => g.length)).toEqual([1, 2, 1]);
  expect(gaps[2]![0]).toContain('“Undo” was in the design they picked');
});

test('a pick that is good already stays as it is, and a stop is a stop', async () => {
  const draw = vi.fn<Drawer>(async () => {});
  await improving(draw, async () => [])(work());
  const stop = new AbortController();
  await improving(draw, async () => { stop.abort(); return ['x']; })(work({ stop }));
  expect(draw).not.toHaveBeenCalled();
  await improving(draw, async () => { throw Error('there is nothing to look at'); })(work({ better: { seen: async () => [] } }));
  expect(draw).not.toHaveBeenCalled();
  await improving(draw, async () => [])(work({ better: undefined }));
  expect(draw).toHaveBeenCalledTimes(1);
});

test('the one who looks gets only pictures, and says in plain words why it could not', async () => {
  let sent = '';
  const query = (reply: object) => (p: { prompt: AsyncIterable<unknown> }) => (async function* () { for await (const m of p.prompt) sent = JSON.stringify(m); yield reply; })();
  const shots = SHOTS;
  const good = query({ type: 'result', subtype: 'success', is_error: false, structured_output: { remarks: Array.from({ length: 9 }, () => ({ where: 'Title', wrong: 'small', change: 'bigger' })) } });
  const list = await critic(good as never, '/tmp')({ words: 'plants', shots }, new AbortController().signal);
  expect(list).toEqual(Array(5).fill('Title / small / bigger'));
  expect(sent).toContain('AAAA');
  await expect(critic(query({ type: 'result', subtype: 'error_during_execution', is_error: true }) as never, '/tmp')({ words: '', shots }, new AbortController().signal)).rejects.toThrow('Nobody could look at it');
});

test('making a pick better draws the same idea, with the remarks', () => {
  const p = drawPrompt({ shape: 'screen', words: 'plants', notes: [], three: false, from: sheet(PAGE()), gaps: ['Letters too small'] });
  expect(p).toMatch(/the idea stays[\s\S]*1\. Letters too small/);
});

test('a picked look gets one round of its own, and the pick itself stays', async () => {
  const made: DrawWork[] = [];
  const draw: Drawer = async (w) => {
    made.push(w);
    if (w.better) { await w.show({ ...sheet(PAGE('<i>new</i>')) }); return; }
    for (const letter of ['A', 'B', 'C']) await w.show({ ...sheet(PAGE()), letter });
  };
  const at = mkdtempSync(join(tmpdir(), 'better-')), studio = new Studio(at, draw, async () => [], () => {});
  const id = studio.make('/nowhere', 'screen', 'plants', 'The first screen');
  await studio.rest(id);
  const first = studio.get(id).rounds[0]!.versions[0]!;
  let start = { id: 's', drawing: id, picked: { version: first.id }, answers: {}, words: 'plants' } as unknown as Start;
  await pickBetter(studio, first.id, () => start, (picked) => { start = { ...start, picked }; });
  await studio.rest(id);
  const round = studio.get(id).rounds.at(-1)!;
  expect(round).toMatchObject({ better: true, from: first.id, three: false });
  expect(start.picked).toEqual({ version: first.id, asked: [round.id] });
  expect(await studio.html(id, first.id)).not.toContain('new');
  // picking it again doesn't pay for it again
  start = { ...start, picked: { version: first.id } };
  await pickBetter(studio, first.id, () => start, () => { throw Error('no'); });
  expect(made).toHaveLength(2);
});

test('nothing new begins after a stop, or while they say something themselves', async () => {
  const at = { id: 'd', rounds: [{ id: 'r', three: true, asked: '', versions: [{ id: 'a' }] }], state: 'drawing' } as never;
  const better = vi.fn(async () => 'x'), start = { drawing: 'd', picked: { version: 'a' }, answers: {}, words: 'plants' } as unknown as Start;
  const draw = (state: string, rest: boolean) => ({ get: () => ({ ...(at as object), state }) as never, halt: async () => {}, rest: async () => rest, better });
  await pickBetter(draw('drawing', false), 'a', () => start, () => {});
  await pickBetter(draw('ready', true), 'a', () => start, () => {}, () => true);
  expect(better).not.toHaveBeenCalled();
});

test('the older way to ask Google for letters works too', async () => {
  const urls: string[] = [];
  await withLetters('<head><link href="https://fonts.googleapis.com/css?family=Roboto:700,400|Lora"></head>x', () => '', async (u) => { urls.push(u); throw Error('offline'); });
  expect(urls).toEqual(['https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap', 'https://fonts.googleapis.com/css2?family=Lora&display=swap']);
});
