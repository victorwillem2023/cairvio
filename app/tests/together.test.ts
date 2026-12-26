import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { editPart, partBack } from '../src/engine/partpages';
import { readPieces } from '../src/engine/rounds';
import { offerOf, NOTHING_KEPT } from '../src/shared/partmap';
import type { Piece } from '../src/shared/rounds';
import { inOrder, isRule, kindOf, pairOf, pairsOf, worthAsking } from '../src/shared/together';

let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio together ')); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
const piece = (key: string, uses: string[] = [], more: Partial<Piece> = {}): Piece => ({ key, name: key, kind: 'mechanic', step: 'try', uses, own: {}, rounds: [], ...more });
const place = (key: string, uses: string[], more: Partial<Piece> = {}) => piece(key, uses, { kind: 'place', ...more });
const page = (key: string) => readFileSync(join(dir, `world/${key}.md`), 'utf8');
const put = (key: string, kind: string, uses = '', rest = '') => { mkdirSync(join(dir, 'world'), { recursive: true }); writeFileSync(join(dir, `world/${key}.md`), `# ${key}\n\n\`\`\`yaml\nkind: ${kind}\nstep: try\n${uses ? `uses: ${uses}\n` : ''}\`\`\`\n${rest}`); };
const code = (uses: string[], print = 'a-1') => ({ files: [{ folder: '', path: 'x.ts' }], how: 'name' as const, gone: [], uses, print });

test('two rules meet where a third part uses both, or when one uses the other', () => {
  const { pairs, rules } = pairsOf([piece('fish'), piece('tide', [], { kind: 'system' }), piece('sail', ['tide']), place('pier', ['fish', 'tide', 'gone']), place('bay', ['pier', 'fish'])]);
  expect(rules.map((p) => p.key)).toEqual(['fish', 'tide', 'sail']);
  expect(pairs.map((p) => [p.id, p.via.map((v) => v.key), p.direct])).toEqual([['sail tide', [], true], ['fish tide', ['pier'], false]]);
});

test('what only the code says counts too', () => {
  expect(pairsOf([piece('fish'), piece('tide'), place('pier', ['fish'], { real: code(['tide']) })]).pairs.map((p) => p.id)).toEqual(['fish tide']);
});

test('a piece of a part doesn’t meet the part it is in, also when two pages name each other', () => {
  expect(pairsOf([piece('swim', ['dive']), piece('dive', [], { within: 'swim' }), place('bay', ['swim', 'dive'])]).pairs).toEqual([]);
  expect(pairsOf([piece('a', ['c'], { within: 'b' }), piece('b', [], { within: 'a' }), piece('c')]).pairs.map((p) => p.id)).toEqual(['a c']);
});

test('an answer is old when one of the two was opened again later, and not when it went forward', () => {
  const meets = [{ with: 'tide', how: 'good' as const, says: 'Far.', at: '2026-12-10 10:00', prints: ['a-1', '-'] as [string, string] }];
  const of = (rounds: Piece['rounds'], real = code([])) => pairsOf([piece('fish', [], { meets, real }), piece('tide', [], { rounds, real: code([], 'b-1') })]).pairs[0]!;
  expect(kindOf(of([{ at: '2026-12-09', step: 'try', why: '' }, { at: '2026-12-11', step: 'good', why: '' }]))).toBe('done');
  const back = of([{ at: '2026-12-09', step: 'good', why: '' }, { at: '2026-12-11', step: 'try', why: '' }]);
  expect([kindOf(back), back.old.map((p) => p.key), back.moved]).toEqual(['old', ['tide'], []]);
  // code that changed is said, and the answer still counts; a part that had no code then says nothing
  const moved = of([], code([], 'a-2'));
  expect([kindOf(moved), moved.moved.map((p) => p.key)]).toEqual(['done', ['fish']]);
});

test('the newest answer counts, and one about a part that is gone is left over', () => {
  const m = (other: string, at: string, says: string) => ({ with: other, how: 'said' as const, says, at });
  const { pairs, left } = pairsOf([piece('fish', [], { meets: [m('tide', '2026-12-01', 'old'), m('lost', '2026-12-01', 'x')] }), piece('tide', [], { meets: [m('fish', '2026-12-02', 'new')] })]);
  expect(pairs.map((p) => [p.meet?.says, p.holder])).toEqual([['new', 'tide']]);
  expect(left.map((l) => [l.holder.key, l.meet.with])).toEqual([['fish', 'lost']]);
});

test('what goes wrong comes first, then an old answer, then what the next version needs, then what meets most', () => {
  const meets = [{ with: 'b', how: 'bad' as const, says: '', at: '2026-12-01' }];
  const { pairs } = pairsOf([piece('a', [], { meets }), piece('b'), piece('c'), piece('d'), place('p', ['a', 'b', 'c']), place('q', ['b', 'c']), place('r', ['a', 'd'])]);
  expect(inOrder(pairs, null).map((p) => p.id)).toEqual(['a b', 'b c', 'a c', 'a d']);
  expect(inOrder(pairs, { name: '', why: '', parts: [{ key: 'a', step: 'good' }, { key: 'd', step: 'good' }] }).map((p) => p.id)).toEqual(['a b', 'a d', 'b c', 'a c']);
});

test('the offer names two real parts and where they meet, and waits until there is something to weigh', () => {
  const many = ['fish', 'tide', 'sail', 'swim', 'wind'].map((k) => piece(k)), pier = place('pier', ['fish', 'tide']);
  expect(worthAsking([...many.slice(0, 4), pier], null)).toBeUndefined();
  expect(offerOf([...many, pier], NOTHING_KEPT)).toEqual({ view: 'pairs', title: 'See how your parts work together', why: '“fish” and “tide” meet in pier. Nobody said yet what happens then.' });
  // two dreams don't meet yet
  expect(worthAsking([...many.map((p) => ({ ...p, step: 'dream' as const })), pier], null)).toBeUndefined();
  expect(offerOf([...many, pier], { ...NOTHING_KEPT, on: ['pairs'] })).toBeNull();
});

test('the answer stands on one page, beside whatever else is there, and can be changed, taken away and put back', () => {
  put('fish', 'mechanic', '', '\nQuiet.\n\n## Together\n\nA line of mine.\n- sail: good, 2026-12-01: They *help*.\n\n## Notes\n\nMine.\n');
  put('tide', 'system'); put('sail', 'mechanic');
  const tide = page('tide'), at = () => readPieces(dir).pieces.find((p) => p.key === 'fish')!.meets?.find((m) => m.with === 'tide');
  editPart(dir, 'fish', { meet: 'tide', to: { how: 'bad', says: 'At low tide:\nthe pier <!-- is --> dry.' }, was: '' }, 'a-1 -');
  expect(at()).toMatchObject({ how: 'bad', says: 'At low tide: the pier is dry.', prints: ['a-1', '-'] });
  expect(page('tide')).toBe(tide);
  expect(page('fish')).toContain('A line of mine.\n- sail: good, 2026-12-01: They *help*.\n- tide: bad, ');
  expect(page('fish')).toContain('## Notes\n\nMine.');
  expect(() => editPart(dir, 'fish', { meet: 'tide', to: { how: 'good', says: '' }, was: '' })).toThrow(/changed/);
  expect(() => editPart(dir, 'fish', { meet: 'nobody', to: { how: 'good', says: '' }, was: '' })).toThrow();
  editPart(dir, 'fish', { meet: 'tide', to: { how: 'none', says: '' }, was: at()!.at });
  expect(at()).toMatchObject({ how: 'none', says: '' });
  editPart(dir, 'fish', { meet: 'tide', to: null, was: at()!.at });
  expect(at()).toBeUndefined();
  expect(page('fish')).toContain('A line of mine.');
  partBack(dir, 'fish');
  expect(at()).toMatchObject({ how: 'none' });
});

test('any two can be picked, also when nothing brings them together', () => {
  const a = piece('a'), b = piece('b'), now = pairsOf([b, a]);
  expect(now.pairs).toEqual([]);
  expect(pairOf(now, b, a)).toMatchObject({ id: 'a b', holder: 'a', via: [], direct: false });
});

test('an own group shows up in Together only when meets is true', () => {
  const prices = piece('prices', [], { kind: 'economy' }), tax = piece('tax', ['tide'], { kind: 'economy' }), tide = piece('tide', [], { kind: 'system' }), market = place('market', ['prices', 'tax', 'tide']);
  const parts = [prices, tax, tide, market];
  const off = [{ key: 'economy', name: 'Economy' }], on = [{ key: 'economy', name: 'Economy', meets: true as const }];
  const bad = [{ key: 'economy', meets: 'true' as never }, { key: 'economy', meets: 1 as never }, { key: 'economy', meets: {} as never }, { key: 'economy', meets: null as never }];
  expect(isRule(prices)).toBe(false);
  expect(isRule(prices, off)).toBe(false);
  expect(isRule(prices, bad)).toBe(false);
  expect(isRule(prices, on)).toBe(true);
  expect(pairsOf(parts).rules.map((p) => p.key)).toEqual(['tide']);
  expect(pairsOf(parts, off).pairs).toEqual([]);
  expect(pairsOf(parts, bad).pairs).toEqual([]);
  const found = pairsOf(parts, on);
  expect(found.rules.map((p) => p.key)).toEqual(['prices', 'tax', 'tide']);
  expect(found.pairs.map((p) => [p.id, p.via.map((v) => v.key), p.direct])).toEqual([['tax tide', ['market'], true], ['prices tax', ['market'], false], ['prices tide', ['market'], false]]);
});

test('an own group with meets counts for offering Together, and one without stays quiet', () => {
  const own = ['prices', 'tax', 'trade', 'debt', 'rent'].map((k) => piece(k, [], { kind: 'economy' })), market = place('market', ['prices', 'tax']);
  const off = [{ key: 'economy', name: 'Economy' }], on = [{ key: 'economy', name: 'Economy', meets: true as const }];
  expect(worthAsking([...own, market], null)).toBeUndefined();
  expect(worthAsking([...own, market], null, off)).toBeUndefined();
  expect(offerOf([...own, market], { ...NOTHING_KEPT, groups: off })).toBeNull();
  expect(worthAsking([...own, market], null, on)?.id).toBe('prices tax');
  expect(offerOf([...own, market], { ...NOTHING_KEPT, groups: on })).toEqual({ view: 'pairs', title: 'See how your parts work together', why: '“prices” and “tax” meet in market. Nobody said yet what happens then.' });
});
