import { expect, test } from 'vitest';
import { answers, asksClear, cleared } from '../src/shared/clear';
import { next } from '../src/shared/talking';

test.each(['Clear everything.', 'Can we clear everything?', 'Start again', 'Can we clear everything or start again?', 'Okay, let’s start over.', 'No wait, clear that please.', 'Could you clear all the text?', 'Delete everything', 'Start from scratch', 'Remove everything', 'Wipe it', 'Let’s begin again', 'Get rid of all that', 'Throw it all away', 'Scratch that', 'Reset', 'A fresh start please', 'Can you remove the text?'])('%s', (t) => expect(asksClear(t)).toBe(true));
test.each(['This button should clear everything', 'Clear everything on the map after a week', 'You can start again when you lose', 'The start again button', 'Start again at the last bridge', 'Make it clear', 'It is all clear', 'Start the game again', 'Delete it', 'Clear the map', 'Remove the lantern', 'Try the bridge again'])('no: %s', (t) => expect(asksClear(t)).toBe(false));

test('into a box, “delete it” is about the text', () => expect(asksClear('Delete it, please.', true)).toBe(true));
test('nothing goes before a yes', () => {
  expect(cleared('I want a red door. Clear everything.')).toEqual({ text: 'I want a red door.', asks: { nth: 0, rest: '' } });
  expect(cleared('A red door. Can we start again? A blue one.')).toEqual({ text: 'A red door. A blue one.', asks: { nth: 0, rest: 'A blue one.' } });
  expect(cleared('A red door. Clear everything. Start again.')).toEqual({ text: 'A red door.', asks: { nth: 0, rest: '' } });
});
test('a yes right behind it clears, a no leaves it', () => {
  expect(cleared('A red door. Clear everything. Yes, please. A blue one.')).toEqual({ text: 'A blue one.', gone: 'A red door.' });
  expect(cleared('A red door. Clear everything. No. And a window.')).toEqual({ text: 'A red door. And a window.' });
  expect(cleared('A red door. Clear everything. And a window. Yes.')).toMatchObject({ text: 'A red door. And a window. Yes.', asks: { rest: 'And a window. Yes.' } });
});
test('an answer can be pressed while the talk goes on', () => {
  expect(cleared('A red door. Clear everything. A blue one.', [true])).toEqual({ text: 'A blue one.', gone: 'A red door.' });
  expect(cleared('A red door. Clear everything. A blue one. Wipe it.', [false])).toEqual({ text: 'A red door. A blue one.', asks: { nth: 1, rest: '' } });
});
test('without that nothing changes', () => {
  for (const t of ['', 'I want a red door. When you lose, you can start again.', 'Version 2.5 is out… nice', 'Yes. No.']) expect(cleared(t)).toEqual({ text: t });
});
test('as an order it is asked first, and a bare yes will do because it can be taken back', () => {
  const s = { things: [{ id: 'a', name: 'The map' }], places: [], roles: [], picked: ['a'], last: [] }, asked = next('Can we clear everything?', s, null);
  expect(asked).toEqual({ then: 'ask', asks: { ask: 'sure', all: [{ do: 'clear' }], hard: false } });
  if (asked.then === 'ask') expect(next('Yes', s, asked.asks)).toEqual({ then: 'do', all: [{ do: 'clear' }] });
  expect(next('Delete it', s, null)).toMatchObject({ then: 'ask', asks: { all: [{ do: 'drop' }] } });
});
test('an answer on its own', () => { expect(answers('Yes, please.')).toBe(true); expect(answers('No.')).toBe(false); expect(answers('Yes and a door')).toBe(null); });
