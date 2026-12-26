import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readCast } from '../src/engine/cast';
import { linkPiece, makePiece, movePiece, nestPiece, readMore, finishNext, readNext, readPieces, saveNext } from '../src/engine/rounds';
import { readTale, saveTale } from '../src/engine/tale';
import { adviceOf, changedBelow, inside, leaning, type Piece } from '../src/shared/rounds';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio rounds ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const text = (path: string) => readFileSync(join(dir, path), 'utf8');
const put = (path: string, body: string) => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), body); };
const day = (n: number) => new Date(2026, 11, n, 9, 5);
const piece = (key: string, step: Piece['step'], uses: string[] = [], more: Partial<Piece> = {}): Piece => ({ key, name: key, kind: 'mechanic', ...(step ? { step } : {}), uses, own: {}, rounds: [], ...more });

test('a part has a page of its own, and goes forward and back with what was said about it', () => {
  expect(readPieces(dir)).toEqual({ pieces: [], odd: [] });
  expect(makePiece(dir, { kind: 'mechanic', name: 'Café  current!' })).toMatchObject({ key: 'cafe_current', name: 'Café current!', step: 'dream', rounds: [] });
  expect(makePiece(dir, { kind: 'mechanic', name: 'Cafe current' }).key).toBe('cafe_current_2');
  movePiece(dir, 'cafe_current', { from: 'dream', to: 'try', now: day(1) });
  expect(movePiece(dir, 'cafe_current', { from: 'try', to: 'good', now: day(2) }).tested).toBe('2026-12-02 09:05');
  expect(movePiece(dir, 'cafe_current', { from: 'good', to: 'good', now: day(3) }).rounds).toHaveLength(2);
  const back = movePiece(dir, 'cafe_current', { from: 'good', to: 'try', why: 'It pushes\nyou under', now: day(3) });
  expect(back).toMatchObject({ step: 'try', tested: '2026-12-02 09:05' });
  expect(back.rounds).toEqual([{ at: '2026-12-01 09:05', step: 'try', why: '' }, { at: '2026-12-02 09:05', step: 'good', why: '' }, { at: '2026-12-03 09:05', step: 'try', why: 'It pushes you under' }]);
  expect(() => movePiece(dir, 'cafe_current', { from: 'good', to: 'test' })).toThrow(/changed just now/);
});

test('whatever else stands on the page stays', () => {
  put('world/pier.md', '# The pier\r\n\r\n```yaml\r\nkind: place\r\nstep: shape\r\nmood: calm\r\nuses: [current, not_there_yet]\r\n```\r\n\r\nWood.\r\n\r\n## Rounds\r\n\r\nA line of mine.\r\n- 2026-11-02, try: Too narrow\r\n\r\n## Notes\r\n\r\nMine.\r\n');
  expect(readPieces(dir).pieces[0]).toMatchObject({ kind: 'place', step: 'shape', uses: ['current', 'not_there_yet'], rounds: [{ at: '2026-11-02', step: 'try', why: 'Too narrow' }] });
  movePiece(dir, 'pier', { from: 'shape', to: 'test', now: day(4) });
  expect(text('world/pier.md')).toBe('# The pier\r\n\r\n```yaml\r\nkind: place\r\nstep: test\r\nmood: calm\r\nuses: current, not_there_yet\r\n```\r\n\r\nWood.\r\n\r\n## Rounds\r\n\r\nA line of mine.\r\n- 2026-11-02, try: Too narrow\r\n- 2026-12-04 09:05, test:\r\n\r\n## Notes\r\n\r\nMine.\r\n');
  expect(readPieces(dir).pieces[0]!.rounds).toHaveLength(2);
  expect(linkPiece(dir, 'pier', []).uses).toEqual([]);
  expect(() => linkPiece(dir, 'pier', ['pier'])).toThrow(/lean/);
});

test('a character keeps its one page, and the story and its looks go on reading it', () => {
  const t = saveTale(dir, { ...readTale(dir), people: [{ key: 'bram', name: 'Bram', who: 'A keeper.', talk: 'Short.', like: '' }] });
  expect(readPieces(dir).pieces).toEqual([{ key: 'bram', name: 'Bram', kind: 'character', uses: [], own: {}, rounds: [] }]);
  movePiece(dir, 'bram', { from: undefined, to: 'try', now: day(1) });
  expect(readTale(dir).people[0]).toMatchObject({ name: 'Bram', who: 'A keeper.', talk: 'Short.' });
  expect(readCast(dir).people[0]).toMatchObject({ name: 'Bram', look: null, story: true });
  saveTale(dir, { ...readTale(dir), people: [{ ...t.people[0]!, who: 'An old keeper.' }] });
  expect(readPieces(dir).pieces[0]).toMatchObject({ step: 'try', rounds: [{ step: 'try' }] });
});

test('one page that can’t be read hides no other', () => {
  mkdirSync(join(dir, 'world'), { recursive: true }); writeFileSync(join(dir, 'world/a.md'), Buffer.from([0x23, 0x20, 0xe9, 0x0a]));
  put('world/b.md', '# B\n'); put('characters/b.md', '# Other B\n'); put('world/Not a key.md', 'x');
  const { pieces, odd } = readPieces(dir);
  expect(pieces.map((p) => p.name)).toEqual(['B']);
  expect(odd).toHaveLength(2);
  expect(odd[0]).toContain('world/a.md');
});

test('what leans on it is found all the way, also in a circle', () => {
  const all = [piece('a', 'try', ['c']), piece('b', 'try', ['a']), piece('c', 'try', ['b'])];
  expect(leaning(all, 'a').map((p) => p.key).sort()).toEqual(['b', 'c']);
});

test('what helps most is what others stand on, then what changed below, then what nobody tried', () => {
  const round = (at: string) => ({ rounds: [{ at, step: 'try' as const, why: 'x' }] });
  const all = [piece('fish', 'test'), piece('sail', 'good', ['wind'], { tested: '2026-12-02 09:00' }), piece('wind', 'shape', [], round('2026-12-02 10:00')), piece('tide', 'try'), piece('pier', 'shape', ['tide']), piece('idea', 'dream')];
  expect(changedBelow(all, all[1]!).map((p) => p.key)).toEqual(['wind']);
  expect(adviceOf(all, true).map((a) => [a.id, a.part])).toEqual([['first', 'tide'], ['again', 'sail'], ['test', 'fish'], ['dream', 'idea']]);
  const made = { ...piece('supper', 'dream'), real: { files: [{ folder: '', path: 'supper.gd' }], how: 'name', gone: [], uses: [], print: 'x' } } as unknown as (typeof all)[number];
  expect(adviceOf([made], true)).toMatchObject([{ title: 'Say how far “supper” is' }]);
  const listed = { ...made, real: { ...made.real!, files: [{ folder: '', path: 'data/supper.json' }] } };
  expect(adviceOf([listed], true)[0]!.title).toBe('Make a rough version of “supper”');
  expect(adviceOf(all, true)[0]!.title).toBe('Find out if “tide” is fun');
  expect(JSON.stringify(adviceOf(all, false))).not.toMatch(/fun|play/);
});

test('the page of a part says what is open, what was tried and what it still needs', () => {
  put('world/swim.md', `# Swim

## What it is

You swim where the tide
lets you.

## Must not become

A breath meter.

## Open questions

- [ ] Can you swim at night: yes or no?
- [x] Do you drown?: No, you wash up.

## Made of

- [x] Stroke
- [ ] Holding on
- just a line

## Versions

- Ride the tide: it pulls you along (chosen)
- Heavy water

## Needs

### Sounds

- [ ] Under water

### Numbers

- [x] swim_speed

### Something else

- [ ] Not ours

## Smells like

Salt.

## Tests

- 2026-12-10, 1 person: Lost the shore
- 2026-12-17, 3 people: Everybody: fine
- soon
`);
  expect(readMore(dir, 'swim')).toEqual({
    is: 'You swim where the tide lets you.', not: 'A breath meter.',
    questions: [{ text: 'Can you swim at night: yes or no?', done: false, answer: '' }, { text: 'Do you drown?', done: true, answer: 'No, you wash up.' }],
    made: [{ text: 'Stroke', done: true }, { text: 'Holding on', done: false }],
    versions: [{ name: 'Ride the tide', why: 'it pulls you along', chosen: true }, { name: 'Heavy water', why: '', chosen: false }],
    needs: [{ kind: 'Sounds', all: [{ text: 'Under water', done: false }] }, { kind: 'Numbers', all: [{ text: 'swim_speed', done: true }] }, { kind: 'Something else', all: [{ text: 'Not ours', done: false }] }],
    others: [{ head: 'Smells like', body: 'Salt.' }],
    tests: [{ at: '2026-12-17', people: 3, what: 'Everybody: fine' }, { at: '2026-12-10', people: 1, what: 'Lost the shore' }],
  });
  const before = text('world/swim.md');
  movePiece(dir, 'swim', { from: undefined, to: 'try', now: day(1) });
  for (const l of before.split('\n')) expect(text('world/swim.md')).toContain(l);
  expect(readMore(dir, makePiece(dir, { kind: 'mechanic', name: 'Dive' }).key)).toEqual({ is: '', not: '', questions: [], made: [], versions: [], needs: [], tests: [], others: [] });
});

test('the next version has a page of its own, and what else stands on it stays', () => {
  expect(readNext(dir)).toBeNull();
  const v = { name: 'First evening', why: 'One friend can play it to the end.', parts: [{ key: 'swim', step: 'good' as const }, { key: 'pier', step: 'shape' as const }] };
  saveNext(dir, v);
  expect(readNext(dir)).toEqual(v);
  put('docs/NEXT_VERSION.md', `${text('docs/NEXT_VERSION.md')}\n## Notes\n\nMine.\n`);
  saveNext(dir, { ...v, parts: [] });
  expect(readNext(dir)).toEqual({ ...v, parts: [] });
  expect(text('docs/NEXT_VERSION.md')).toBe('# First evening\n\nOne friend can play it to the end.\n\n## Parts\n\n## Notes\n\nMine.\n');
  saveNext(dir, v);
  finishNext(dir, '2026-12-25');
  expect(readNext(dir)).toBeNull();
  saveNext(dir, { ...v, name: 'Second' });
  expect(text('docs/NEXT_VERSION.md')).toContain('- 2026-12-25, First evening: swim, pier');
  expect(text('docs/NEXT_VERSION.md')).toContain('Mine.');
  expect(() => saveNext(dir, { ...v, parts: [{ key: '../x', step: 'good' }] })).toThrow(/can’t be/);
});

test('no order and no step is forced on a part', () => {
  makePiece(dir, { kind: 'smell', name: 'Fog' });
  expect(movePiece(dir, 'fog', { from: 'dream', to: 'good', now: day(1) }).step).toBe('good');
  expect(movePiece(dir, 'fog', { from: 'good', to: 'waiting for music', now: day(2) })).toMatchObject({ step: 'waiting for music', rounds: [{ step: 'good' }, { step: 'waiting for music' }] });
  expect(movePiece(dir, 'fog', { from: 'waiting for music', to: 'try', now: day(3) }).kind).toBe('smell');
  expect(() => movePiece(dir, 'fog', { from: 'try', to: 'a: b' })).toThrow(/colon/);
  expect(adviceOf([piece('a', 'waiting for music'), piece('b', 'test', ['a'])], true).map((a) => a.part)).toEqual(['b']);
  put('world/bell.md', '# Bell\n\n```yaml\nkind: place\nmood: calm\n```\n');
  expect(readPieces(dir).pieces.find((p) => p.key === 'bell')!.own).toEqual({ mood: 'calm' });
});

test('a part can hold parts, as deep as wanted and never itself', () => {
  for (const name of ['Harbour', 'Pier', 'Lamp']) makePiece(dir, { kind: 'place', name });
  nestPiece(dir, 'pier', 'harbour'); nestPiece(dir, 'lamp', 'pier');
  expect(inside(readPieces(dir).pieces, 'harbour').map((p) => p.key)).toEqual(['pier']);
  expect(() => nestPiece(dir, 'harbour', 'lamp')).toThrow(/inside itself/);
  expect(movePiece(dir, 'lamp', { from: 'dream', to: 'try' }).within).toBe('pier');
  expect(nestPiece(dir, 'lamp', null).within).toBeUndefined();
});
