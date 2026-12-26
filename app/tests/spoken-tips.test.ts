import { expect, test } from 'vitest';
import type { Do, Scene } from '../src/shared/spoken';
import { TIPS, tipsNow } from '../src/shared/spoken-tips';
import { forPrompt, wantsPrompt } from '../src/shared/prompting';
import { next } from '../src/shared/talking';

const scene: Scene = { things: [{ id: 'map', name: 'The map' }, { id: 'roads', name: 'Quiet roads' }, { id: 'mark boat', name: 'boat', sort: 'mark' }], places: [{ id: 'studio', name: 'Studio' }], roles: [{ id: 'maker', name: 'Maker' }], staff: [{ id: 'maker', name: 'Maker' }], kinds: [{ id: 'screen', name: 'Screens' }], settings: [{ id: 'tips', name: 'Tips', options: [{ id: 'on', name: 'On' }, { id: 'off', name: 'Off' }], now: 'on' }], buttons: [{ id: 'press 1', name: 'Rope bridge', care: 'free' }], picked: [], last: [] };
test('every tip does what it promises when it is said', () => {
  for (const [d, tip] of Object.entries(TIPS)) {
    const t = tip?.({ it: 'The map', other: 'Quiet roads', drawn: 'boat', role: 'Maker', picked: false });
    if (!t) continue;
    const n = next(t.replace('…', 'rope bridge'), scene, null), all = n.then === 'do' ? n.all : n.then === 'ask' && n.asks.ask === 'sure' ? n.asks.all : [];
    expect(all[0]?.do, `${d}: ${t} ${JSON.stringify(n)}`).toBe(d);
  }
});
test('tips fit the moment', () => {
  const can = () => true, drew: Do = { do: 'draw', text: 'Boat' };
  expect(tipsNow({ ...scene, last: ['mark boat'], before: drew }, can)[0]).toBe('Make the boat bigger');
  expect(tipsNow({ ...scene, picked: ['roads'] }, can)[0]).toBe('Maker, what do you think of this?');
  expect(tipsNow({ ...scene, things: [], roles: [] }, can)[0]).toBe('Draw a boat');
});
test('while a prompt is written, all is text except a few sentences', () => {
  expect(forPrompt('Make the buttons bigger and circle the map')).toEqual({ is: 'text', text: 'Make the buttons bigger and circle the map' });
  expect(forPrompt('Send it.')).toEqual({ is: 'order', do: 'send' });
  expect(forPrompt('Send it to my friends when it is done')).toMatchObject({ is: 'text' });
  for (const t of ['Back to the board', 'Okay, go back to the map please', 'That’s it']) expect(forPrompt(t), t).toEqual({ is: 'board' });
  expect(forPrompt('Make it blue. Clear everything.')).toMatchObject({ is: 'clear?' });
  for (const t of ['Write a prompt', 'Open my prompt', 'To the prompt']) expect(wantsPrompt(t), t).toBe(true);
  expect(wantsPrompt('Queue make the buttons bigger')).toBe(false);
});
test('a prompt is parked from the board', () => {
  for (const t of ['Queue: make the buttons bigger', 'Queue up make the buttons bigger', 'Add to my prompt make the buttons bigger']) expect(next(t, scene, null), t).toEqual({ then: 'do', all: [{ do: 'type', text: expect.stringMatching(/^make the buttons bigger$/i) }] });
});
