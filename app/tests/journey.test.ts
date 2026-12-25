import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { planParts, readPlan, savePlan } from '../src/engine/journey';
import { editPart } from '../src/engine/partpages';
import { movePiece, readPieces, whenIn } from '../src/engine/rounds';
import { byDoors, freeOf, landsAt, levelsOf, newLevels, notesOf, planOf, reachedOf, type Plan, type Play } from '../src/shared/journey';
import { NOTHING_KEPT, offerOf } from '../src/shared/partmap';
import type { Piece, When } from '../src/shared/rounds';
import { NOWHERE, type World } from '../src/shared/world';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio journey ')); mkdirSync(join(dir, 'world')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const piece = (key: string, kind: string, when?: When, uses: string[] = [], more: Partial<Piece> = {}): Piece => ({ key, name: key, kind, step: 'try', uses, own: {}, rounds: [], ...(when ? { when } : {}), ...more });
const plan = (by: Partial<Plan> = {}): Plan => ({ unit: 'minute', long: 10, feel: [], ...by });
const text = (path: string) => readFileSync(join(dir, path), 'utf8');
const put = (key: string, yaml: string) => writeFileSync(join(dir, `world/${key}.md`), `# ${key}\n\n\`\`\`yaml\nkind: place\n${yaml}\n\`\`\`\n\nMine.\n`);
/** Levels in a row of names, with doors between those that are given. */
const world = (names: string[], doors: [string, string][]): World => ({ ...NOWHERE, places: names.map((name, id) => ({ id, name, file: `levels/${name}.tscn`, x: 0, y: 0, w: 1, h: 1 })), ways: doors.map(([a, b]) => ({ from: names.indexOf(a), to: names.indexOf(b), a: [0, 0], b: [0, 0] })) });
const notes = (pieces: Piece[], p = plan(), w = NOWHERE, plays: Play[] = []) => notesOf(pieces, p, w, plays).map((n) => n.id);
const played = (...places: [string, number][]): Play => ({ ms: 1e7, older: false, places: places.map(([name, m]) => ({ name, at: m * 60_000 })) });

test('a place that needs what somebody learns later is pointed at, and one where they learn it is fine', () => {
  const need = (at: number) => notes([piece('marsh', 'place', [2, 4], ['trade']), piece('trade', 'mechanic', [at, at])]);
  expect(need(4)).toEqual([]);
  expect(need(5)).toEqual(['early marsh trade']);
  // what the code uses counts too, and a part that isn't on the line says nothing
  expect(notes([piece('marsh', 'place', [2, 4], [], { real: { files: [], how: 'name', gone: [], uses: ['trade'], print: '' } }), piece('trade', 'mechanic', [6, 6])])).toEqual(['early marsh trade']);
  expect(notes([piece('marsh', 'place', [2, 4], ['trade']), piece('pier', 'place', [1, 1]), piece('trade', 'mechanic')])).toEqual([]);
});

test('too much at once, a long time without anything new, and tension that stays the same', () => {
  const rule = (k: string, at: number) => piece(k, 'mechanic', [at, at]);
  expect(notes([rule('a', 1), rule('b', 1), rule('c', 1), rule('d', 5), rule('e', 9)])).toEqual(['many 1']);
  expect(notes([rule('a', 1), rule('b', 6)])).toEqual(['quiet 1', 'quiet 6']);
  expect(notes([rule('a', 1), rule('b', 5), rule('c', 9)], plan({ feel: [1, 2, 2, 2, 2, 3, 4, 5, 5, 1] }))).toEqual(['flat 2']);
});

test('the doors in the level files say when a place is planned before the only way to it', () => {
  const at = (harbour: When, marsh: When, cliffs: When) => [piece('harbour', 'place', harbour), piece('marsh', 'place', marsh), piece('cliffs', 'place', cliffs)];
  const row = world(['harbour', 'marsh', 'cliffs'], [['harbour', 'marsh'], ['marsh', 'cliffs']]);
  expect(notes(at([1, 2], [3, 4], [5, 6]), plan(), row)).toEqual([]);
  expect(notesOf(at([1, 2], [5, 6], [3, 4]), plan(), row, [])).toMatchObject([{ id: 'door cliffs', part: 'cliffs', title: 'In your game, the way to “cliffs” leads through marsh' }]);
  // another way round, or a level without any door: then nobody can tell
  expect(notes(at([1, 2], [5, 6], [3, 4]), plan(), world(['harbour', 'marsh', 'cliffs'], [['harbour', 'marsh'], ['marsh', 'cliffs'], ['cliffs', 'harbour']]))).toEqual([]);
  expect(notes(at([1, 2], [5, 6], [3, 4]), plan(), world(['harbour', 'marsh', 'cliffs'], [['harbour', 'marsh']]))).toEqual([]);
  // a level in between that nobody planned is no obstacle
  expect(notes(at([1, 2], [5, 6], [3, 4]), plan(), world(['harbour', 'marsh', 'cliffs', 'cave'], [['harbour', 'marsh'], ['harbour', 'cave'], ['cave', 'cliffs']]))).toEqual([]);
});

test('the order of the doors puts the other places behind the first one', () => {
  const w = world(['The Harbour', 'cliffs', 'marsh', 'attic', 'test room'], [['The Harbour', 'marsh'], ['marsh', 'cliffs']]), all = [piece('harbour', 'place', [1, 2], [], { name: 'Harbour' }), piece('cliffs', 'place'), piece('marsh', 'place'), piece('attic', 'place')];
  expect(byDoors(all, w)).toEqual({ marsh: [3, 4], cliffs: [5, 6] });
  expect(byDoors(all.map(({ when: _, ...p }) => p), w)).toEqual({});
  expect(newLevels(all, w).map((l) => l.name)).toEqual(['test room']);
  expect([...levelsOf([piece('dock', 'place', undefined, [], { real: { files: [{ folder: '/x', path: 'levels/attic.tscn' }], how: 'page', gone: [], uses: [], print: '' } })], w)]).toEqual([['dock', [3]]]);
});

test('when players really got there stands beside the plan, and a big difference is said', () => {
  const all = [piece('harbour', 'place', [1, 2]), piece('marsh', 'place', [7, 8])], plays = [played(['harbour', 0], ['Marsh', 2.5]), played(['marsh', 3.2], ['marsh', 9]), played(['Harbour', 0.2], ['marsh', 30])];
  expect(reachedOf(all, 'minute', plays).map((r) => [r.part.key, r.at, r.people])).toEqual([['harbour', 1, 2], ['marsh', 4, 3]]);
  expect(notesOf(all, plan(), NOWHERE, plays)).toMatchObject([{ id: 'played marsh', title: 'Players get to “marsh” in minute 4', why: 'You planned minute 7 to 8. 3 players got there, and this is the middle one.' }]);
  // one step beside it is close enough, and a chapter can't be timed
  expect(notes([all[0]!, piece('marsh', 'place', [5, 6])], plan(), NOWHERE, plays)).toEqual([]);
  expect(reachedOf(all, 'chapter', plays)).toEqual([]);
});

test('a new one lands where it is needed first', () => {
  const all = [piece('harbour', 'place', [1, 3], ['fish']), piece('marsh', 'place', [4, 6], ['swim', 'fish']), piece('swim', 'mechanic'), piece('hide', 'mechanic'), piece('cliffs', 'place'), piece('q', 'quest', undefined, ['marsh'])];
  expect(landsAt(all[2]!, all)).toEqual([4, 4]);
  expect(landsAt(all[3]!, all)).toEqual([1, 1]);
  expect(landsAt(all[4]!, all)).toEqual([7, 8]);
  expect(landsAt(all[5]!, all)).toEqual([4, 6]);
  expect(freeOf(all).map((p) => p.key)).toEqual(['swim', 'cliffs', 'hide', 'q']);
  expect(planOf(null, [piece('x', 'place', [12, 14])], true)).toEqual({ unit: 'minute', long: 14, feel: [] });
});

test('when a part comes stands on its page, and everything else there stays', () => {
  put('marsh', 'mood: calm'); put('pier', 'journey: evening');
  planParts(dir, { marsh: [3, 5] }, { marsh: null });
  expect(text('world/marsh.md')).toBe('# marsh\n\n```yaml\nkind: place\nmood: calm\njourney: 3-5\n```\n\nMine.\n');
  // another change on the page leaves it alone, and words of the person that Cairvio can't read stay too
  movePiece(dir, 'marsh', { from: undefined, to: 'try' }); editPart(dir, 'pier', { uses: ['marsh'] });
  expect(readPieces(dir).pieces.map((p) => p.when)).toEqual([[3, 5], undefined]);
  expect(text('world/pier.md')).toContain('journey: evening');
  // one that was changed meanwhile holds back the others too
  expect(() => planParts(dir, { pier: [1, 1], marsh: [1, 1] }, { pier: null, marsh: null })).toThrow(/changed just now/);
  expect(text('world/pier.md')).toContain('journey: evening');
  expect(() => planParts(dir, { marsh: [5, 3] }, { marsh: [3, 5] })).toThrow();
  planParts(dir, { marsh: null }, { marsh: [3, 5] });
  expect(text('world/marsh.md')).not.toContain('journey');
  expect([whenIn('4'), whenIn('4 to 6'), whenIn('6-4'), whenIn('0'), whenIn('999')]).toEqual([[4, 4], [4, 6], null, null, null]);
});

test('how long it is and how it should feel stand on a page of their own, beside what somebody wrote there', () => {
  expect(readPlan(dir)).toBeNull();
  const first = savePlan(dir, plan({ unit: 'hour', long: 20, feel: [1, 2, 5] }), null);
  expect(first).toEqual({ unit: 'hour', long: 20, feel: [1, 2, 5] });
  writeFileSync(join(dir, 'docs/JOURNEY.md'), `${text('docs/JOURNEY.md')}\nIt ends in the rain.\n`);
  expect(savePlan(dir, plan({ unit: 'hour', long: 12 }), first)).toEqual({ unit: 'hour', long: 12, feel: [] });
  expect(text('docs/JOURNEY.md')).toContain('- unit: hour\n- long: 12\n- feel:\n\nIt ends in the rain.\n');
  expect(() => savePlan(dir, plan(), first)).toThrow(/changed somewhere else/);
  expect(() => savePlan(dir, plan({ long: 1000 }), readPlan(dir))).toThrow();
});

test('it is offered from three places on', () => {
  const places = (n: number) => Array.from({ length: n }, (_, i) => piece(`p${i}`, 'place'));
  expect(offerOf(places(2), NOTHING_KEPT)).toBeNull();
  expect(offerOf(places(3), NOTHING_KEPT)).toMatchObject({ view: 'journey', why: expect.stringContaining('3 places') });
  expect(offerOf(places(3), { ...NOTHING_KEPT, later: { 'view journey': '3' } })).toBeNull();
});
