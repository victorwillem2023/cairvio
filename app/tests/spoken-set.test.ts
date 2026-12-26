import { expect, test } from 'vitest';
import type { Scene } from '../src/shared/spoken';
import type { Setting } from '../src/shared/spoken-set';
import { next } from '../src/shared/talking';

const flip = [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }];
const settings: Setting[] = [
  { id: 'agent', name: 'New work goes to', also: ['new work', 'agent'], options: [{ id: 'claude', name: 'Claude Code', also: ['Claude'] }, { id: 'codex', name: 'Codex' }], now: 'claude' },
  { id: 'asks', name: 'Ask before each step', also: ['ask first'], options: flip, now: 'on', byHand: ['off'] },
  { id: 'tips', name: 'Tips', also: ['hints'], options: flip, now: 'on' },
  { id: 'effort', name: 'Thinking of Claude Code', also: ['thinking', 'effort'], options: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], now: 'low' },
];
const scene: Scene = {
  things: [{ id: 'map', name: 'The map' }, { id: 'roads', name: 'Quiet roads' }], picked: [], last: [], roles: [{ id: 'maker', name: 'Maker' }], kinds: [], settings,
  places: [{ id: 'studio', name: 'Studio' }, { id: 'settings general', name: 'Settings' }, { id: 'settings agents', name: 'Agents settings', also: ['settings of Agents'] }, { id: 'session 1', name: 'Fix the lantern', also: ['Fix the lantern session'] }, { id: 'session 2', name: 'Lantern sounds', also: ['Lantern sounds session'] }, { id: 'in /house', name: 'House Twin', also: ['House Twin project'] }],
};
const did = (t: string) => { const n = next(t, scene, null); return n.then === 'do' ? n.all : n; };

test.each([
  ['Use Codex for new work', 'agent', 'codex'], ['Switch to Codex', 'agent', 'codex'], ['Change the agent to Codex please', 'agent', 'codex'], ['Turn off tips', 'tips', 'off'], ['Can you turn the tips off?', 'tips', 'off'], ['Hide the hints', 'tips', 'off'],
  ['Set thinking to high', 'effort', 'high'], ['Turn on ask before each step', 'asks', 'on'],
])('%s', (t, what, to) => expect(did(t)).toEqual([{ do: 'set', what, to }]));
test('without a value it asks which', () => {
  const n = next('Change the thinking', scene, null);
  expect(n).toMatchObject({ then: 'ask', asks: { ask: 'more', say: '“Thinking of Claude Code”: Low or High?' } });
  expect(next('High', scene, n.then === 'ask' ? n.asks : null)).toEqual({ then: 'do', all: [{ do: 'set', what: 'effort', to: 'high' }] });
});
test('a voice alone never makes it less careful', () => expect(next('Turn off ask before each step', scene, null)).toMatchObject({ then: 'cannot', instead: 'go to settings' }));
test.each([['Go to settings', 'settings general'], ['Open the agents settings', 'settings agents'], ['Go to the session about the lantern sounds', 'session 2'], ['Open the fix the lantern session', 'session 1'], ['Go to House Twin', 'in /house'], ['Open the project House Twin', 'in /house'], ['Go to the studio', 'studio']])('%s', (t, to) => expect(did(t)).toEqual([{ do: 'go', to }]));
test('two sessions that fit are asked about', () => expect(next('Go to the lantern session', scene, null)).toMatchObject({ then: 'ask', asks: { ask: 'which' } }));
test('the board still goes before the settings', () => {
  expect(did('Put a star on quiet roads')).toEqual([{ do: 'sign', sign: 'star', on: 'roads' }]);
  expect(did('Make the map bigger')).toMatchObject({ then: 'cannot' });
  expect(did('Show quiet roads')).toEqual([{ do: 'pick', on: ['roads'] }]);
});
