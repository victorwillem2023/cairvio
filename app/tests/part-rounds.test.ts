import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { readCast } from '../src/engine/cast';
import { linkPiece, makePiece, movePiece, readPieces } from '../src/engine/rounds';
import { readTale, saveTale } from '../src/engine/tale';
import { adviceOf, changedBelow, leaning, type Piece } from '../src/shared/rounds';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio rounds ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const text = (path: string) => readFileSync(join(dir, path), 'utf8');
const put = (path: string, body: string) => { mkdirSync(join(dir, path, '..'), { recursive: true }); writeFileSync(join(dir, path), body); };
const day = (n: number) => new Date(2026, 11, n, 9, 5);
const piece = (key: string, step: Piece['step'], uses: string[] = [], more: Partial<Piece> = {}): Piece => ({ key, name: key, kind: 'mechanic', ...(step ? { step } : {}), uses, rounds: [], ...more });

test('a part has a page of its own, and goes forward and back with what was said about it', () => {
  expect(readPieces(dir)).toEqual({ pieces: [], odd: [] });
  expect(makePiece(dir, { kind: 'mechanic', name: 'Café  current!' })).toMatchObject({ key: 'cafe_current', name: 'Café current!', step: 'dream', rounds: [] });
  expect(makePiece(dir, { kind: 'mechanic', name: 'Cafe current' }).key).toBe('cafe_current_2');
  movePiece(dir, 'cafe_current', { from: 'dream', to: 'try', now: day(1) });
  expect(movePiece(dir, 'cafe_current', { from: 'try', to: 'good', now: day(2) }).tested).toBe('2026-12-02 09:05');
  expect(() => movePiece(dir, 'cafe_current', { from: 'good', to: 'try' })).toThrow(/why/);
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
  expect(readPieces(dir).pieces).toEqual([{ key: 'bram', name: 'Bram', kind: 'character', uses: [], rounds: [] }]);
  movePiece(dir, 'bram', { from: undefined, to: 'try', now: day(1) });
  expect(readTale(dir).people[0]).toMatchObject({ name: 'Bram', who: 'A keeper.', talk: 'Short.' });
  expect(readCast(dir).people[0]).toMatchObject({ name: 'Bram', look: null, story: true });
  saveTale(dir, { ...readTale(dir), people: [{ ...t.people[0]!, who: 'An old keeper.' }] });
  expect(readPieces(dir).pieces[0]).toMatchObject({ step: 'try', rounds: [{ step: 'try' }] });
});

test('one page that can’t be read hides no other', () => {
  put('world/a.md', '# A\n\n```yaml\nstep: later\n```\n');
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
  expect(adviceOf(all, true).map((a) => [a.id, a.part])).toEqual([['first', 'tide'], ['again', 'sail'], ['test', 'fish']]);
  expect(adviceOf(all, true)[0]!.title).toBe('Find out if “tide” is fun');
  expect(JSON.stringify(adviceOf(all, false))).not.toMatch(/fun|play/);
});
