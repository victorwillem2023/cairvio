import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { boardColumns } from '../../payload/workflow/tools/lib/boardtext.mjs';
import { toWindow } from '../../payload/workflow/tools/lib/inwindow.mjs';
import { dropFigures, replaces, stillShown, takeFigures, toBoard, toChange } from '../src/engine/figures';
import { boardInPractice, builtInPractice, changeInPractice, troubleInPractice } from '../src/engine/practice-figures';
import { waitsOn } from '../src/shared/ending';
import { floorOf, MOST_TILES } from '../src/shared/figures';

const fresh = () => mkdtempSync(join(tmpdir(), 'cairvio figures '));
const issue = (number: number, title: string, more: object = {}) => ({ number, title, labels: ['effort: small', 'feature'], column: 'Ready', state: 'open', body: '', ...more });

describe('what a tool leaves for the window', () => {
  it('is the board as the tool of the kit makes it, also a big one', () => {
    const all = [issue(1, 'The map'), issue(2, 'The list', { body: 'Depends on: #1' }), issue(3, 'Busy', { column: 'In progress' }), ...Array.from({ length: 200 }, (_, i) => issue(10 + i, `Card ${i}`))];
    const data = boardColumns({ all, ranked: all.filter((c) => c.number !== 3 && c.number !== 2), plan: { limit: 3, count: 1, free: 2, sessions: [[1]], after: [] }, goal: [], types: ['feature'] } as never), dir = fresh();
    expect(toWindow('board', { ...(data as object), goal: 'Maps' }, '', dir)).toBe(true);
    const [card] = takeFigures(dir), b = card!.blocks[0]!;
    if (b.is !== 'board') throw Error('no board');
    expect(b.board.goal).toBe('Maps');
    expect(b.board.lanes.map((l) => l.lane)).toEqual(['doing', 'start', 'waits', 'later']);
    expect(b.board.lanes[1]).toMatchObject({ groups: [{ command: '/work 1', cards: [{ id: '1', title: 'The map', size: 'small', type: 'feature', frees: 1 }] }] });
    expect(b.board.lanes[2]!.groups[0]!.cards[0]).toMatchObject({ id: '2', why: 'Needs “The map” first' });
    expect(b.board.lanes[3]).toMatchObject({ n: 200 });
    expect(b.board.lanes[3]!.groups[0]!.cards.length).toBeLessThan(30);
    // each comes by once, and leaves nothing behind
    expect(takeFigures(dir)).toEqual([]);
    expect(readdirSync(dir)).toEqual([]);
  });
  it('is left for nobody in a terminal', () => {
    expect(toWindow('board', {}, '', '')).toBe(false);
    expect(toWindow('board', {}, '', join(fresh(), 'gone'))).toBe(false);
  });
  it('never breaks the window when it is something else', () => {
    for (const bad of [null, 3, [], {}, { columns: [] }, { columns: [1, 2, 3, 4], cards: 3 }, { parts: 'x' }, { parts: [{ name: 'a', files: [{ title: 'x', st: 'odd' }] }] }]) { expect(toBoard(bad)).toBeNull(); expect(toChange(bad)).toBeNull(); }
    const dir = fresh();
    writeFileSync(join(dir, 'figure-board.json'), '{ half');
    expect(takeFigures(dir)).toEqual([]);
    expect(toBoard({ columns: [{}, { groups: [{ command: '/work 1; rm -rf', cards: [1] }] }, {}, {}], cards: { 1: { title: 'A' } } })!.lanes[1]!.groups[0]).toEqual({ cards: [{ id: '1', title: 'A' }] });
  });
  it('waits for nothing, and the board goes when the person goes on', () => {
    const dir = fresh();
    boardInPractice({ additionalDirectories: [dir] }); changeInPractice({ additionalDirectories: [dir] });
    const [change, board] = takeFigures(dir);
    expect([change!.blocks[0]!.is, board!.blocks[0]!.is]).toEqual(['change', 'board']);
    expect([change!, board!].map(waitsOn)).toEqual([false, false]);
    expect([change!, board!].map(stillShown)).toEqual([true, false]);
  });
});

describe('what was built, and where it keeps going wrong', () => {
  it('is read whole, with what moved, and what was not in the plan', () => {
    const dir = fresh();
    builtInPractice({ additionalDirectories: [dir] }); troubleInPractice({ additionalDirectories: [dir] });
    const cards = takeFigures(dir), built = cards.map((c) => c.blocks[0]!).find((b) => b.is === 'change')!, trouble = cards.map((c) => c.blocks[0]!).find((b) => b.is === 'trouble')!;
    if (built.is !== 'change' || trouble.is !== 'trouble') throw Error('something else');
    expect(built.change).toMatchObject({ built: true, quiet: 59, moved: [{ from: 3, to: 5 }, { from: 4, to: 2.5 }, { was: 'Nothing found' }], words: [{}, { unplanned: true }] });
    expect(built.change.parts[1]!.files[1]).toMatchObject({ unplanned: true });
    expect(trouble.trouble).toMatchObject({ quiet: 59, parts: [{ of: 40, files: [{ changes: 9, repairs: 4 }, {}, {}] }, { files: [] }] });
    expect(cards.map(waitsOn)).toEqual([false, false]);
  });
  it('takes the place of the same drawing, and of no other', () => {
    const dir = fresh(), opts = { additionalDirectories: [dir] };
    changeInPractice(opts); const [plan] = takeFigures(dir);
    builtInPractice(opts); troubleInPractice(opts); const later = takeFigures(dir);
    expect(later.map((c) => [c.blocks[0]!.is, replaces(c, plan!)]).sort()).toEqual([['change', true], ['trouble', false]]);
  });
});

describe('a figure in a big project', () => {
  const part = (i: number) => ({ name: `Part ${i}`, files: [{ title: 'x', st: 'changed' }] });
  it('counts what it leaves out, and cuts no finding away', () => {
    const c = toChange({ built: true, parts: Array.from({ length: 230 }, (_, i) => part(i)), untouched: ['a'], looks: Array.from({ length: 40 }, () => ({ pill: 'x', text: 'y'.repeat(700) })) })!;
    expect([c.n, c.parts.length, c.quiet, c.looks.length, c.looks[0]!.says.length]).toEqual([230, 200, 1, 40, 700]);
    const cards = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i, { title: `Card ${i}`, frees: i ? 0 : 20 }]));
    const b = toBoard({ columns: [{ groups: [{ cards: Object.keys(cards).map(Number) }] }, {}, {}, {}], cards, offers: ['#1 and #2: the same part'] })!;
    expect(b.lanes[0]).toMatchObject({ n: 30, groups: [{ cards: { length: 24, 0: { frees: 20 } } }] });
    expect(b.together).toEqual(['“Card 1” and “Card 2”: the same part']);
  });
  it('tells what was built when no part of the app changed', () => {
    expect(toChange({ built: true, parts: [], looks: [{ pill: 'Check', text: 'Read the new page' }] })).toMatchObject({ n: 0, looks: [{ says: 'Read the new page' }] });
    expect(toChange({ built: true, parts: [part(1)], words: [{ title: 'The old banner', before: 'On every page', now: '' }] })!.words).toHaveLength(1);
  });
  it('keeps two of a kind apart, and forgets those of a turn that was stopped', () => {
    const dir = fresh();
    for (const topic of ['maps', 'lists']) toWindow('change', { topic, headline: `About ${topic}`, parts: [part(1)] }, topic, dir);
    const [a, b] = takeFigures(dir);
    expect([a!.title, b!.title]).toEqual(['What changes in your app: About lists', 'What changes in your app: About maps']);
    expect([replaces(a!, b!), replaces(a!, a!)]).toEqual([false, true]);
    toWindow('board', {}, '', dir); toWindow('change', {}, 'maps', dir); dropFigures(dir);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('the parts of an app as blocks', () => {
  it('stay in sight, each on its own spot, with the ones that change in front', () => {
    for (const [changes, still] of [[1, 0], [1, 1], [3, 58], [4, 900], [40, 5]] as const) {
      const { tiles, view: [x, y, w, h], left } = floorOf(changes, still);
      expect(tiles.length + left).toBe(changes + still);
      expect(tiles.length).toBeLessThanOrEqual(MOST_TILES);
      expect(new Set(tiles.map((t) => `${t.x} ${t.y}`)).size).toBe(tiles.length);
      for (const t of tiles) expect(t.x - 20 >= x && t.x + 20 <= x + w && t.y - 24 >= y && t.y + 10 <= y + h).toBe(true);
      const back = tiles.filter((t) => t.at >= changes).map((t) => t.y);
      expect(Math.min(...tiles.filter((t) => t.at < changes).map((t) => t.y))).toBeGreaterThanOrEqual(Math.max(...back, -Infinity));
    }
  });
});
