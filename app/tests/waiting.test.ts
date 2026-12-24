import { expect, it } from 'vitest';
import type { Card, OpenQuestion, Question } from '../src/shared/types';
import { askFrom } from '../src/engine/ask';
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

const ask = (kind: string, title: string, labels: string[] = [], more: object = {}) => ({ kind, id: '1', title, choices: labels.map((label) => ({ key: label, label })), ...more }) as unknown as Question;
const pick = (title: string, labels = ['Light', 'Dark']) => answerHere(ask('pick', title, labels));
it('answers only a choice between things here', () => {
  for (const title of ['Which map?', 'Which colour do you want for the button?', 'Welke kleur wil je?', 'Welk lettertype past het best?']) expect(pick(title), title).toBe(true);
  for (const title of ['Shall I put the site online?', 'Upgrade to the paid tier for $20?', 'Ready to start building?', 'Zal ik de oude database verwijderen?', 'Mag de site online?', 'Zal ik betalen voor het domein?', 'Klopt dit voorstel?', 'Darf ich das löschen?', 'What now?',
    'I erase the old data. Which colour?', 'Which colour? I erase the old data.', 'Which colour, and shall I put it online?', 'Which colour do you want and may it go online?', 'Welke kleur en mag het online?', 'Which colour (the old data goes)?', 'Which colour?\nThe old data goes.', '']) expect(pick(title), title).toBe(false);
});
it('opens the session when the agent does something with what is picked', () => {
  for (const title of ['Which database shall I empty?', 'Which of these may I throw away?', 'Which account gets charged?', 'Welke tabel zal ik leegmaken?', 'Which users to delete?', 'Which backup goes?', 'Welke rekening wordt belast?', 'Which one?', 'Which database do you want emptied?']) expect(pick(title), title).toBe(false);
});
it('takes no yes or no as a thing, and needs two of them', () => {
  for (const labels of [['Yes', 'No'], ['Ja, bouw het', 'Nee'], ['Keep it', 'Delete it'], ['Go live', 'Wait'], ['Blue'], ['Blue', 'Blue'], [], ['Blue', 'push']]) expect(pick('Which one?', labels), labels.join()).toBe(false);
  expect(answerHere({ ...ask('pick', 'Which one?'), choices: [{ key: 'A', label: 'A', hint: 'This will delete the old data' }, { key: 'B', label: 'B' }] } as Question)).toBe(false);
});
it('opens the session for a plan, a command, a tool and what the list can’t show whole', () => {
  for (const kind of ['plan', 'trouble', 'differs', 'place', 'reach', 'tool', 'allow']) expect(answerHere(ask(kind, 'Which one?', ['Light', 'Dark'], { detail: 'git push', command: true })), kind).toBe(false);
  const clash = (n: number) => answerHere(ask('clash', 'Another session changes the same place', ['wait', 'join'], { files: Array(n).fill('a') }));
  expect([clash(3), clash(4)]).toEqual([true, false]);
});
it('shows every line an agent asks with, or none can be answered here', () => {
  const says = (text: string) => answerHere(askFrom(text, 'q')!);
  expect(says('Needed from you:\nWhich colour?\n1. Blue\n2. Red')).toBe(true);
  // the list doesn't show what stands above the question
  for (const above of ['It works.', 'I will erase the old data.']) expect(says(`${above}\n\nNeeded from you:\nWhich colour?\n1. Blue\n2. Red`), above).toBe(false);
  expect(says('I will erase the old data. Needed from you: which one?\n1. Blue\n2. Red')).toBe(false);
  expect(says('Needed from you:\n1. Blue\n2. Red')).toBe(true);
  for (const text of ['Which colour?\nI will erase the old data.\n1. Blue\n2. Red', 'I will erase the old data.\nWhich colour?\n1. Blue\n2. Red', 'Which colour?\n1. Blue\n2. Red\nThe old data goes.', 'Which colour?\n1. Blue\n- the old data goes\n2. Red', '1. Which name?\n2. Which colour?', '1. Shall I push it?\n2. Which colour?', 'Shall I go on?', 'Which colour?', 'say "done" when it works.']) expect(says(`Needed from you:\n${text}`), text).toBe(false);
});
