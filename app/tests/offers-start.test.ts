import { expect, test } from 'vitest';
import { PRACTICE_SERVERS, practiceAbout, practiceLink } from '../src/engine/practice-offers';
import { Programs } from '../src/engine/offers-programs';
import { handleOffers } from '../src/main/offers';
import { careOf, makeRegister, used } from '../src/shared/offers';
import { startOffers, type StartsIn } from '../src/shared/offers-start';
import type { Scene } from '../src/shared/spoken';

const scene: Scene = { things: [], places: [], roles: [], picked: [], last: [] };

test('a new project can be asked for in every engine that can start one now', async () => {
  let engines: StartsIn[] = [{ name: 'code', title: 'Code' }, { name: 'godot', title: 'Godot' }];
  const begun: unknown[] = [], r = makeRegister();
  r.put(startOffers({ engines: () => engines, begin: async (idea, engine) => { begun.push([idea, engine?.name ?? null]); } }), { from: 'cairvio' });
  expect(r.all()[0]!.inputSchema.properties.in).toEqual({ type: 'string', enum: ['code', 'godot'], description: 'Code, Godot' });
  // a plugin was added: nothing in Cairvio's own list changes for it
  engines = [...engines, { name: 'love', title: 'LÖVE' }, { name: 'bad name', title: 'Bad' }];
  const [offer] = r.all();
  expect(offer!.inputSchema.properties.in).toEqual({ type: 'string', enum: ['code', 'godot', 'love'], description: 'Code, Godot, love = LÖVE' });
  expect(careOf(offer!)).toBe('ask');
  const pick = used({ do: 'start.project', idea: 'A cosy farming sim', in: 'LOVE' }, r.all(), scene, 1);
  expect(pick).toEqual({ name: 'start.project', fields: { idea: 'A cosy farming sim', in: 'love' } });
  expect(await r.run('start.project', (pick as { fields: Record<string, unknown> }).fields, scene)).toEqual({ say: 'Your new project in LÖVE is started. Its first questions are waiting' });
  expect(await r.run('start.project', { idea: 'A racer' }, scene)).toEqual({ say: 'Your new project is started. Its first questions are waiting' });
  // an engine that can't be started here is never passed over without a word
  await expect(r.run('start.project', { idea: 'A racer', in: 'bevy' }, scene)).rejects.toThrow('I couldn’t find what that is about.');
  expect(begun).toEqual([['A cosy farming sim', 'love'], ['A racer', null]]);
  await expect(r.run('start.project', {}, scene)).rejects.toThrow('It isn’t clear which words that is about.');
});

test('with nothing to start in, it still starts, and names no engine', () => {
  const r = makeRegister();
  r.put(startOffers({ engines: () => [], begin: async () => undefined }), { from: 'cairvio' });
  expect(Object.keys(r.all()[0]!.inputSchema.properties)).toEqual(['idea']);
});

test('the window only gets the programs of a project that is open, and a practice window starts nothing real', async () => {
  const calls = new Map<string, (...a: never[]) => unknown>(), asked: string[][] = [];
  const call = (name: string, ...a: unknown[]) => (calls.get(name) as (...x: unknown[]) => unknown)(...a);
  const { stop } = handleOffers((name, run) => { calls.set(name, run as never); }, { ask: async (_p, args) => { asked.push(args); return '[]'; }, known: (p) => p === '/game', practice: true });
  expect([...calls.keys()]).toEqual(['offers-list', 'offers-run', 'offers-close']);
  expect(() => call('offers-list', '/etc')).toThrow('That project isn’t open.');
  expect(() => call('offers-run', 42, 'radio', 'now', {})).toThrow('That project isn’t open.');
  const said = await call('offers-list', '/game') as { owner: string; offers: { name: string }[] }[];
  expect(said.map((s) => [s.owner, s.offers.map((o) => o.name)])).toEqual([['radio', ['now', 'tune', 'forget']]]);
  expect(await call('offers-run', '/game', 'radio', 'tune', { station: 'rain' })).toEqual({ say: 'Radio says: “It plays rain now.”' });
  expect(await call('offers-run', '/game', 'radio', 'now', null)).toEqual({ say: 'Radio says: “It plays rain.”' });
  await expect(call('offers-run', '/game', 'radio', 'tune', { station: 'metal' })).rejects.toThrow('I couldn’t find what that is about.');
  await call('offers-close', '/game');
  await expect(call('offers-run', '/game', 'radio', 'now', {})).rejects.toThrow('That isn’t there any more.');
  expect(asked).toEqual([]);
  stop();
});

test('the pretend radio is careful in the same way as a real program', async () => {
  const p = new Programs(async () => ({ servers: PRACTICE_SERVERS, about: practiceAbout }), async () => practiceLink()), [radio] = await p.list('/x'), r = makeRegister();
  r.put({ owner: radio!.owner, list: () => radio!.offers, run: () => ({ say: 'ok' }) }, { from: 'program', trusted: true });
  expect(r.all().map((o) => [o.name, careOf(o)])).toEqual([['forget', 'hard'], ['now', 'free'], ['tune', 'free']]);
});

test('startMadeFor maps code, Godot, and starter plugins for voice-started projects', async () => {
  (globalThis as { window?: unknown }).window = { cairvio: { starting: { starts: async () => [], begin: async () => 's1' } } };
  const { startMadeFor } = await import('../src/renderer/useStartOffer');
  const love = { name: 'love', title: 'LÖVE', use: '2D games', does: 'LÖVE', by: 'Cairvio', kind: 'game' as const, folder: 'game', shown: true, print: 'p1', words: ['love2d'], ours: true, needs: [], reach: [] };
  expect(startMadeFor(null, [love])).toBeUndefined();
  expect(startMadeFor({ name: 'code' }, [love])).toEqual({ with: 'code', add: [] });
  expect(startMadeFor({ name: 'godot' }, [love])).toEqual({ with: 'godot', add: [] });
  expect(startMadeFor({ name: 'love' }, [love])).toMatchObject({ with: 'plugin', start: { plugin: 'love', title: 'LÖVE' } });
  expect(startMadeFor({ name: 'unknown' }, [love])).toBeUndefined();
});
