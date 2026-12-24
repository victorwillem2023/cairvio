import { expect, it } from 'vitest';
import type { Card, OpenQuestion, Question } from '../src/shared/types';
import { answerHere, heldUp, keepOrder, markOf, mostFirst, unanswered } from '../src/shared/waiting';

const card = (number: number, needs: (number | string)[] = [], more: Partial<Card> = {}): Card => ({ number, title: `Card ${number}`, labels: [], summary: '', needs, ...more });
const s = (more: object = {}) => ({ id: 'a', project: '/app', ...more });

it('counts what waits for a session, also by way of another card, and not what is done', () => {
  const cards = [card(1), card(2, [1]), card(3, [2]), card(4, [1], { column: 'Done' }), card(5, [4]), card(6)];
  expect(heldUp(s({ card: 1 }), [], cards)).toEqual(['Card 2', 'Card 3']);
  expect(heldUp(s({ card: 6 }), [], cards)).toEqual([]);
  expect(heldUp(s(), [], cards)).toEqual([]);
  // cards that need each other don't go round forever
  expect(heldUp(s({ card: 1 }), [], [card(1, [2]), card(2, [1])])).toEqual(['Card 2']);
});

it('counts the session that waits for this one, unless it was closed', () => {
  expect(heldUp(s({ waiting: 'b' }), [{ id: 'b', title: 'The app' }], [])).toEqual(['The app']);
  expect(heldUp(s({ waiting: 'b' }), [{ id: 'b', title: 'The app', closed: 1 }], [])).toEqual([]);
});

it('takes the card of its own part when two parts have the same number', () => {
  const part = (name: string) => ({ name, path: `/${name}`, repo: name });
  const cards = [card(1, [], { part: part('app') }), card(1, [], { part: part('route'), key: 'route#1' }), card(2, ['route#1'], { part: part('app') })];
  expect(heldUp(s({ project: '/route', card: 1 }), [], cards)).toEqual(['Card 2']);
  expect(heldUp(s({ project: '/app', card: 1 }), [], cards)).toEqual([]);
});

const q = (id: string, holds: string[] = [], since = 1): OpenQuestion => ({ id, title: id, where: 'app', question: null, holds, since });
it('puts what holds up the most first, and then what waits the longest', () => {
  expect(mostFirst([q('new', [], 9), q('old', [], 2), q('two', ['x', 'y'], 8), q('one', ['x'], 1)]).map((x) => x.id)).toEqual(['two', 'one', 'old', 'new']);
});

it('moves nothing under the person’s hand when something is answered or comes in', () => {
  expect(keepOrder([q('b'), q('a')], [q('c', ['x', 'y']), q('a'), q('b')]).map((x) => x.id)).toEqual(['b', 'a', 'c']);
});

it('takes only the answered question off the list, also when another session has one with the same number', () => {
  const asks = (id: string) => ({ ...q(id), question: { kind: 'pick', id: '3', title: '', choices: [], many: false, nth: 1, of: 1 } as Question });
  expect(unanswered([asks('a'), asks('b'), q('c')], [markOf(asks('a'))]).map((x) => x.id)).toEqual(['b', 'c']);
});

it('lets finished work, a plan and a mistake be looked at first', () => {
  const ask = (kind: string, ...keys: string[]) => ({ kind, id: '1', title: '', choices: keys.map((key) => ({ key, label: key })) }) as unknown as Question;
  expect([ask('reply', 'a', 'b'), ask('pick', 'a'), ask('allow', 'yes')].map(answerHere)).toEqual([true, true, true]);
  expect([ask('reply', 'yes'), ask('reply', 'a', 'done'), ask('reply', 'push'), ask('plan', 'yes'), ask('trouble', 'again'), ask('differs', 'a')].map(answerHere)).toEqual([false, false, false, false, false, false]);
});
