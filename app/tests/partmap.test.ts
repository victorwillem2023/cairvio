import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { editPart, makePart, partBack, partNow, removePart, thoughtsOf } from '../src/engine/partpages';
import { readPieces } from '../src/engine/rounds';
import { handlePartMap, MapShelf } from '../src/main/partmap';
import { areaOf, CARD, placed } from '../src/renderer/partlayout';
import { ideasOf } from '../src/renderer/PartIdeas';
import { inSight, showing, zoomed } from '../src/renderer/useCamera';
import type { PartMapNow } from '../src/renderer/usePartMap';
import { around, blocksOf, groupKey, isOwnGroup, kindsOf, lookIn, NOTHING_KEPT, offerOf, type MapKept, type MapNow } from '../src/shared/partmap';
import type { Next } from '../src/renderer/landing';
import type { Piece } from '../src/shared/rounds';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio map ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const page = (key: string) => readFileSync(join(dir, 'world', `${key}.md`), 'utf8');
const piece = (key: string, step: string, more: Partial<Piece> = {}): Piece => ({ key, name: key, kind: 'mechanic', step, uses: [], own: {}, rounds: [], ...more });
const back = { at: '2026-12-01', step: 'test', why: '' }, again = { at: '2026-12-02', step: 'try', why: 'Dull' };

describe('the page of a part', () => {
  it('takes every change, and one press takes the last one back', () => {
    makePart(dir, { kind: 'mechanic', name: 'Swim', is: 'You float.\n## Rounds', not: 'A bar' });
    expect(partNow(dir, 'swim')).toMatchObject({ piece: { step: 'dream' }, more: { is: 'You float. ## Rounds', not: 'A bar' }, back: false });
    const first = page('swim');
    editPart(dir, 'swim', { step: 'test', from: 'dream' });
    // the reason belongs to the step, so both go back at once
    expect(editPart(dir, 'swim', { why: 'It is: fun' }).piece.rounds.at(-1)).toMatchObject({ step: 'test', why: 'It is: fun' });
    partBack(dir, 'swim');
    expect(page('swim')).toBe(first);
    editPart(dir, 'swim', { made: 'A (big) stroke', done: false });
    expect(editPart(dir, 'swim', { made: 'A (big) stroke', done: true }).more.made).toEqual([{ text: 'A (big) stroke', done: true }]);
    editPart(dir, 'swim', { ask: 'Can you drown' });
    expect(editPart(dir, 'swim', { answer: 'No', to: 'Can you drown?' }).more.questions).toEqual([{ text: 'Can you drown?', done: true, answer: 'No' }]);
    expect(editPart(dir, 'swim', { tried: 'They sank', people: 2 })).toMatchObject({ piece: { tested: expect.any(String) }, more: { tests: [{ people: 2, what: 'They sank' }] } });
  });
  it('never writes over what somebody else wrote meanwhile', () => {
    makePart(dir, { kind: 'mechanic', name: 'Swim', is: 'Old' });
    writeFileSync(join(dir, 'world/swim.md'), page('swim').replace('Old', 'From an agent'));
    expect(() => editPart(dir, 'swim', { line: 'What it is', text: 'Mine', was: 'Old' })).toThrow(/somewhere else/);
    editPart(dir, 'swim', { line: 'What it is', text: 'Mine', was: 'From an agent' });
    writeFileSync(join(dir, 'world/swim.md'), `${page('swim')}\nMore\n`);
    expect(partNow(dir, 'swim').back).toBe(false);
    expect(() => partBack(dir, 'swim')).toThrow(/stays as it is/);
    expect(page('swim')).toContain('More');
  });
  it('has blocks with any name, except the ones that Cairvio reads itself', () => {
    makePart(dir, { kind: 'mechanic', name: 'Swim' });
    expect(editPart(dir, 'swim', { head: 'Prices', text: '', was: '' }).more.others).toEqual([{ head: 'Prices', body: '' }]);
    expect(editPart(dir, 'swim', { head: 'Prices', text: 'Fish 2\n## Lamp 9', was: '' }).more.others).toEqual([{ head: 'Prices', body: 'Fish 2\n## Lamp 9' }]);
    expect(() => editPart(dir, 'swim', { head: 'rounds', text: 'x', was: '' })).toThrow(/another one/);
  });
  it('gives something small a page of its own, and brings back what was thrown away', () => {
    makePart(dir, { kind: 'place', name: 'Town' });
    editPart(dir, 'town', { made: 'A well', done: false });
    expect(editPart(dir, 'town', { grow: 'A well' }).piece).toMatchObject({ key: 'a_well', kind: 'place', within: 'town' });
    expect(partNow(dir, 'town').more.made).toEqual([]);
    const was = page('a_well');
    removePart(dir, 'a_well');
    expect(existsSync(join(dir, 'world/a_well.md'))).toBe(false);
    partBack(dir, 'a_well');
    expect(page('a_well')).toBe(was);
  });
  it('only proposes parts of a kind that is there, and none twice', () => {
    const kinds = kindsOf(false);
    expect(thoughtsOf({ points: [{ kind: 'page', name: 'Map', is: 'Shows it' }, { kind: 'page', name: 'map', is: 'x' }, { kind: 'dragon', name: 'D', is: 'x' }, { kind: 'page', name: 'Had', is: 'x' }] }, kinds, ['had'])).toEqual([{ kind: 'page', name: 'Map', is: 'Shows it' }]);
  });
});

describe('what is on and where it lies', () => {
  it('stays out of the project, and only takes what has the right shape', () => {
    const file = join(dir, 'map.json'), shelf = new MapShelf(file);
    expect(shelf.of('/a')).toEqual(NOTHING_KEPT);
    shelf.change('/a', { at: { swim: [1.4, 2], bad: ['x', 1] as never }, on: ['days', 'moon' as never], work: { key: 'swim', session: 's1' }, group: { key: 'bats', name: 'Bats' }, quiet: true });
    expect(shelf.change('/a', { work: { key: 'swim', session: 's2' }, at: { dive: [3, 4] } })).toMatchObject({ at: { swim: [1, 2], dive: [3, 4] }, on: ['days'], work: { swim: ['s1', 's2'] }, groups: [{ key: 'bats', name: 'Bats' }], quiet: true });
    expect(shelf.change('/a', { at: { swim: null }, quiet: false })).not.toHaveProperty('quiet');
    expect(shelf.of('/a').at).toEqual({ dive: [3, 4] });
    writeFileSync(file, '{ half');
    expect(shelf.of('/a')).toEqual(NOTHING_KEPT);
    expect(existsSync(`${file}.broken`)).toBe(true);
  });
  it('keeps meets on an own group only when it is a real true, also for old saved maps', () => {
    const file = join(dir, 'map.json'), shelf = new MapShelf(file);
    // old saved map without meets, plus junk values that are not a real boolean true
    writeFileSync(file, JSON.stringify({
      '/old': { groups: [{ key: 'economy', name: 'Economy' }] },
      '/junk': { groups: [
        { key: 'a', name: 'A', meets: 'true' },
        { key: 'b', name: 'B', meets: 1 },
        { key: 'c', name: 'C', meets: {} },
        { key: 'd', name: 'D', meets: null },
        { key: 'e', name: 'E', meets: false },
        { key: 'f', name: 'F', meets: true },
      ] },
    }));
    expect(shelf.of('/old').groups).toEqual([{ key: 'economy', name: 'Economy' }]);
    expect(shelf.of('/junk').groups).toEqual([
      { key: 'a', name: 'A' }, { key: 'b', name: 'B' }, { key: 'c', name: 'C' }, { key: 'd', name: 'D' }, { key: 'e', name: 'E' }, { key: 'f', name: 'F', meets: true },
    ]);
    // setting, changing later, and rejecting non-boolean values through change()
    shelf.change('/a', { group: { key: 'economy', name: 'Economy', meets: true } });
    shelf.change('/a', { group: { key: 'weather', name: 'Weather' } });
    expect(shelf.of('/a').groups).toEqual([{ key: 'economy', name: 'Economy', meets: true }, { key: 'weather', name: 'Weather' }]);
    expect(shelf.change('/a', { group: { key: 'economy', name: 'Economy', meets: false } }).groups).toEqual([{ key: 'economy', name: 'Economy' }, { key: 'weather', name: 'Weather' }]);
    expect(shelf.change('/a', { group: { key: 'economy', name: 'Economy', meets: 'true' as never } }).groups).toEqual([{ key: 'economy', name: 'Economy' }, { key: 'weather', name: 'Weather' }]);
    expect(shelf.change('/a', { group: { key: 'economy', name: 'Economy', meets: 1 as never } }).groups).toEqual([{ key: 'economy', name: 'Economy' }, { key: 'weather', name: 'Weather' }]);
    expect(shelf.change('/a', { group: { key: 'economy', name: 'Economy', meets: null as never } }).groups).toEqual([{ key: 'economy', name: 'Economy' }, { key: 'weather', name: 'Weather' }]);
    expect(shelf.change('/a', { group: { key: 'economy', name: 'Economy', meets: true } }).groups).toEqual([{ key: 'economy', name: 'Economy', meets: true }, { key: 'weather', name: 'Weather' }]);
  });
  it('commits only the pages it wrote, when the person leaves', async () => {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
    git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.invalid');
    writeFileSync(join(dir, 'a.txt'), 'a'); git('add', '-A'); git('commit', '-qm', 'Begin');
    const run = new Map<string, (...a: unknown[]) => unknown>();
    const kept = mkdtempSync(join(tmpdir(), 'cairvio kept '));
    handlePartMap((name, f) => { run.set(name, f as never); }, { file: join(kept, 'map.json'), written: join(kept, 'written.json'), known: (p) => p, mayChange: (p) => p, plays: () => [], start: () => ({ words: 'A game about the sea' }), game: () => Promise.reject(new Error('no')), think: () => Promise.resolve([]), family: (path) => Promise.resolve([{ name: 'app', path, root: true }]) });
    writeFileSync(join(dir, 'theirs.txt'), 'x');
    await run.get('map-make')!(dir, { kind: 'mechanic', name: 'Swim' });
    expect(await run.get('map')!(dir) as MapNow).toMatchObject({ game: true, pieces: [{ key: 'swim' }] });
    await run.get('map-leave')!(dir);
    expect(git('status', '--porcelain').trim()).toBe('?? theirs.txt');
    expect(git('show', '--name-only', '--format=%s').trim().split('\n').filter(Boolean)).toEqual(['The parts of this project', 'world/swim.md']);
    rmSync(kept, { recursive: true, force: true });
  });
});

describe('the layers', () => {
  it('hold every part, also when a page names one that is gone or two stand in each other', () => {
    const list = [piece('a', 'try'), piece('b', 'try', { within: 'a' }), piece('c', 'try', { within: 'gone' }), piece('d', 'try', { within: 'e' }), piece('e', 'try', { within: 'd' })], all = new Map(list.map((p) => [p.key, p])), looked = lookIn(list);
    expect(around(all, 'b')).toEqual(['a']);
    expect(looked.in('').map((p) => p.key)).toEqual(['a', 'c', 'd', 'e']);
    expect(looked.in('a').map((p) => p.key)).toEqual(['b']);
  });
  it('give every card a place of its own, and move none that has one', () => {
    const parts = Array.from({ length: 40 }, (_, i) => ({ key: `p${i}`, kind: ['mechanic', 'place', 'bats'][i % 3]! })), at = placed(parts, {}, ['mechanic', 'place'])!;
    const apart = (all: Record<string, readonly [number, number]>) => { const l = Object.values(all); return l.every((a, i) => l.every((b, j) => i === j || Math.abs(a[0] - b[0]) >= CARD.wide || Math.abs(a[1] - b[1]) >= CARD.high)); };
    expect(Object.keys(at)).toHaveLength(40);
    expect(apart(at)).toBe(true);
    expect(placed(parts, at, [])).toBeNull();
    const more = placed([...parts, { key: 'new', kind: 'place' }, { key: 'other', kind: 'moon' }], at, [])!;
    expect(Object.keys(more)).toEqual(['new', 'other']);
    expect(apart({ ...at, ...more })).toBe(true);
  });
  it('fit in the window, and stay under the mouse while they come closer', () => {
    const a = areaOf([[0, 0], [2000, 900]])!, c = showing(a, 1000, 600, { left: 20, right: 20, top: 20, bottom: 100 });
    expect(a.left * c.k + c.x).toBeGreaterThanOrEqual(19.9);
    expect(a.bottom * c.k + c.y).toBeLessThanOrEqual(500.1);
    const z = zoomed(c, 1.5, 300, 200);
    expect((300 - z.x) / z.k).toBeCloseTo((300 - c.x) / c.k);
    expect(inSight(c, 1000, 600).left).toBeLessThanOrEqual(-c.x / c.k);
  });
  it('give a group of any name a key that a page can hold', () => {
    expect([groupKey('Créatures & co'), groupKey('123 Go'), groupKey('月')]).toEqual(['creatures_co', 'go', '']);
    expect(['mechanic', 'system', 'action', 'place', 'quest', 'character', 'page', 'other'].map(isOwnGroup)).toEqual(Array(8).fill(false));
    expect(['economy', 'bats'].map(isOwnGroup)).toEqual([true, true]);
  });
});

describe('what comes when', () => {
  const kept = (more: Partial<MapKept> = {}): MapKept => ({ ...NOTHING_KEPT, ...more }), many = (n: number) => Array.from({ length: n }, (_, i) => piece(`p${i}`, ['dream', 'try', 'good'][i % 3]!));
  it('is a view only with a reason out of the project, once', () => {
    expect(offerOf(many(7), kept())).toBeNull();
    expect(offerOf(many(8).map((p) => ({ ...p, step: 'try' })), kept())).toBeNull();
    expect(offerOf(many(8), kept())).toMatchObject({ view: 'stages', title: 'See your 8 parts by stage' });
    expect(offerOf(many(8), kept({ on: ['stages'] }))).toBeNull();
    expect(offerOf(many(80), kept({ later: { 'view stages': '8', 'view next': '8' } }))).toBeNull();
    expect(offerOf(many(12).map((p) => ({ ...p, step: 'dream' })), kept())).toMatchObject({ view: 'next' });
    expect(offerOf(['a', 'b', 'c'].map((k) => piece(k, 'good')), kept())).toMatchObject({ view: 'next', why: expect.stringContaining('3 parts are made') });
    expect(offerOf(['a', 'b', 'c'].map((k) => piece(k, 'try', { rounds: [back, again] })), kept())).toMatchObject({ view: 'days' });
  });
  it('is one suggestion on the first day, and never an offer before the work', () => {
    const next = { tone: 'blue', tag: 'Cairvio suggests', title: 'Say it', says: '', button: 'x', path: { id: 'what' } } as unknown as Next, waits = { tone: 'amber', tag: 'Needs you', title: 'Answer', says: '', button: 'x', session: 's' } as Next, none = () => undefined;
    const ideas = (pieces: Piece[], n: Next | null, k = kept()) => ideasOf({ pieces, kept: k, game: true } as unknown as PartMapNow, { next: n, onNext: none, onNextLater: none, onNextDone: none, onPart: none, onTurn: none });
    expect(ideas([piece('a', 'dream')], next).map((i) => i.id)).toEqual(['next']);
    expect(ideas([piece('a', 'dream')], null).map((i) => i.id)).toEqual(['a/dream']);
    expect(ideas(many(9), waits).map((i) => i.id)).toEqual(['next', 'p0/dream', 'view next']);
    expect(ideas(many(9), waits)[0]).not.toHaveProperty('later');
    const leaned = [piece('tide', 'try'), piece('sail', 'good', { uses: ['tide'] })];
    expect(ideas(leaned, next)[0]!.id).toBe('tide/first');
    expect(ideas(leaned, next, kept({ later: { 'tide/first': 'try 0 1' } }))[0]!.id).toBe('next');
  });
  it('is a block once there is something in it, and one that was taken off stays off', () => {
    makePart(dir, { kind: 'mechanic', name: 'Swim' });
    const now = () => { const { piece: p, more } = partNow(dir, 'swim'); return [p, more, readPieces(dir).pieces] as const; };
    expect(blocksOf(...now(), undefined)).toEqual([{ b: 'is' }]);
    editPart(dir, 'swim', { ask: 'Why' }); editPart(dir, 'swim', { head: 'Prices', text: 'x', was: '' });
    expect(blocksOf(...now(), [{ b: 'asks', off: true }, { b: 'is' }, { b: 'own:Gone' }])).toEqual([{ b: 'asks', off: true }, { b: 'is' }, { b: 'own:Prices' }]);
  });
});
