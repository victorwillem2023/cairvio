import { afterEach, expect, test } from 'vitest';
import type { ProgramSaid } from '../src/shared/offers-tools';

afterEach(() => { delete (globalThis as { window?: unknown }).window; });

test('the programs of a project stand in the window’s register while somebody talks, and go when they stop', async () => {
  const ran: unknown[] = [], closed: string[] = [];
  const said: ProgramSaid[] = [{ owner: 'radio', title: 'Radio', about: 'a radio', offers: [{ name: 'tune', description: 'Plays another station.', inputSchema: { type: 'object', properties: { station: { type: 'string', enum: ['jazz', 'rain'] } }, required: ['station'] } }] }, { owner: 'broken', title: 'Broken', about: '', offers: [], why: 'Broken didn’t answer when Cairvio asked what it can do' }];
  (globalThis as { window?: unknown }).window = { cairvio: { offers: { list: async () => said, run: async (...a: unknown[]) => { ran.push(a); return { say: 'Radio says: “ok”' }; }, close: async (p: string) => { closed.push(p); } } } };
  const { linkPrograms, offers } = await import('../src/renderer/offers');
  const out = await linkPrograms('/game');
  expect(offers.all().map((o) => [o.full, o.from, o.from === 'program' && o.trusted])).toEqual([['radio.tune', 'program', true]]);
  expect(await offers.run('radio.tune', { station: 'rain', x: 1 }, { things: [], places: [], roles: [], picked: [], last: [] })).toEqual({ say: 'Radio says: “ok”' });
  expect(ran).toEqual([['/game', 'radio', 'tune', { station: 'rain' }]]);
  out();
  expect(offers.all()).toEqual([]);
  expect(closed).toEqual(['/game']);
});
