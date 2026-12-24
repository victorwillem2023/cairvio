import { expect, it } from 'vitest';
import type { Card, OpenQuestion, Question } from '../src/shared/types';
import { askFrom } from '../src/engine/ask';
import { answerHere, askedHere, heldUp, keepOrder, markOf, mostFirst, unanswered } from '../src/shared/waiting';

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

const ask = (kind: string, title: string, keys: string[] = [], more: object = {}) => ({ kind, id: '1', title, choices: keys.map((key) => ({ key, label: key })), ...more }) as unknown as Question;
it('lets finished work, a plan and a mistake be looked at first', () => {
  expect([ask('reply', 'Which colour?', ['1', '2']), ask('pick', 'Which map?', ['Light', 'Dark']), ask('tool', 'Use it?', ['yes'])].map(answerHere)).toEqual([true, true, true]);
  expect([ask('reply', 'Good?', ['yes']), ask('reply', 'Good?', ['a', 'done']), ask('reply', 'Send it?', ['push']), ask('plan', 'Good?', ['yes']), ask('trouble', 'Oh', ['again']), ask('differs', 'Which?', ['a']), ask('pick', 'Does this plan look good?', ['Sure', 'No']), ask('pick', 'The old database?', ['Keep it', 'Delete it'])].map(answerHere)).toEqual(Array(8).fill(false));
});

it('looks at each of several questions, as the agent really asks them', () => {
  const says = (first: string) => answerHere(askFrom(`Needed from you:\n1. ${first}\n2. Which colour do you want?`, 'q')!);
  expect(says('Which name do you want?')).toBe(true);
  for (const first of ['Shall I push it?', 'Shall I commit and push it?', 'Does this plan look good?', 'Shall I delete the old database?', 'Shall I go on?']) expect(says(first), first).toBe(false);
});

it('allows only a whole command here, and nothing for good', () => {
  const allow = ask('allow', 'May it run this?', ['no', 'always', 'yes'], { detail: 'npm test' });
  expect([answerHere(allow), answerHere({ ...allow, command: true } as Question)]).toEqual([false, true]);
  expect(askedHere(allow).choices.map((c) => c.key)).toEqual(['no', 'yes']);
});
