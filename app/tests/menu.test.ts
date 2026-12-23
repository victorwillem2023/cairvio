import { expect, it } from 'vitest';
import { commands } from '../src/engine/asking';
import { stepTo } from '../src/renderer/keys';
import { ask, extraAsk, SKILLS } from '../src/shared/skills';

it('goes through a menu with the keys, round at both ends, and to the next one with a letter', () => {
  const list = ['Practice', 'Loop engine', 'Place engine', 'Open another project'];
  expect(['ArrowDown', 'ArrowUp', 'Home', 'End'].map((k) => stepTo(k, -1, list))).toEqual([0, 3, 0, 3]);
  expect([stepTo('ArrowDown', 3, list), stepTo('ArrowUp', 0, list), stepTo('ArrowUp', 2, list)]).toEqual([0, 3, 1]);
  expect([stepTo('p', -1, list), stepTo('p', 0, list), stepTo('P', 2, list)]).toEqual([0, 2, 0]);
  // Enter and the space bar press the button itself, and Esc closes the menu
  expect(['x', 'Enter', ' ', 'Escape', 'Tab'].map((k) => stepTo(k, 0, list))).toEqual([null, null, null, null, null]);
  expect(stepTo('ArrowDown', -1, [])).toBeNull();
});

it('sends a skill with its words, and calls the session what it is about', () => {
  expect(ask('spec', '42', 'Show five routes')).toEqual({ text: '/spec 42', title: 'Show five routes' });
  expect(ask('debug', '  the map stays empty\nafter a refresh ')).toEqual({ text: '/debug the map stays empty\nafter a refresh', title: 'the map stays empty' });
  expect(ask('tidy')).toEqual({ text: '/tidy', title: 'Clean up the board' });
  expect(() => ask('nothing')).toThrow();
  // what stands on a card gets its number, and what stands beside the box gets the words in it
  expect(SKILLS.filter((s) => (s.card || s.box) && !s.needs)).toEqual([]);
  expect(commands().filter((c) => c.skill).map((c) => c.name)).toEqual(SKILLS.map((s) => `/${s.name}`));
});

it('leaves switching an extra to the agent, with the person’s yes', () => {
  expect(extraAsk('deploy', 'Going online', true)).toMatchObject({ title: 'Switch “Going online” on', text: expect.stringMatching(/`cairvio module add deploy`.*wait for my yes/) });
  expect(extraAsk('deploy', 'Going online', false).text).toContain('`cairvio module remove deploy`');
});
