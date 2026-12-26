import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { PATIENCE, type Hearing } from '../src/engine/idea';
import { practiceMaker, practiceThinker } from '../src/engine/practice-start';
import { Starts } from '../src/engine/starting';
import { madeWith } from '../src/shared/ways';

vi.mock('electron', () => ({ app: { getPath: () => tmpdir() }, dialog: {} }));
(globalThis as { window?: unknown }).window = { cairvio: {} };
const { handleStarting } = await import('../src/main/starting');
const { wayNow } = await import('../src/renderer/Ways');

const dirs: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function ipc(hear: Hearing) {
  const dir = mkdtempSync(join(tmpdir(), 'starting-godot-'));
  dirs.push(dir);
  const all = new Starts(join(dir, 'starts.json'), {
    hear, think: practiceThinker(0), maker: practiceMaker(),
    first: { make: async () => ({ session: 's1', folder: dir, topic: 't' }), talked: async () => ({ said: [], told: '' }), busy: () => false, judge: async () => ({} as never), over: () => undefined, packages: async () => undefined },
    draw: { make: () => 'd1', others: () => undefined, change: async () => undefined, halt: async () => undefined, get: () => ({ id: 'd1', rounds: [], state: 'ready' }), html: async () => '', beside: async () => ({ bytes: Buffer.from(''), scene: null }) } as never,
    place: async () => undefined, made: () => undefined, changed: () => undefined,
  });
  const calls = new Map<string, (...a: unknown[]) => unknown>();
  handleStarting((name, fn) => { calls.set(name, fn as never); }, {
    starts: () => all,
    store: () => ({ projectPaths: [], newIn: dir, sessions: [] }) as never,
    win: () => null,
    fitting: () => undefined,
    startTools: async () => [],
    again: { copies: () => [], bring: async () => null },
    demo: false, known: (p) => p, mayChange: (p) => p,
    fromBoard: (_b, fn) => fn(undefined),
    tidy: () => undefined,
    start: () => 's1',
  });
  return { all, dir, call: <T>(name: string, ...a: unknown[]) => calls.get(name)!(...a) as Promise<T> };
}

test('pressing after a PATIENCE timeout in starting-understand does not wait a second PATIENCE in starting-begin', async () => {
  vi.useFakeTimers();
  const idea = 'A fox metroidvania';
  const { call } = ipc(() => new Promise((r) => setTimeout(() => r(null), 25_000)));

  const t0 = Date.now();
  const u = call('starting-understand', idea);
  await vi.advanceTimersByTimeAsync(PATIENCE);
  expect(await u).toBeNull();

  let finishedAt = 0;
  const b = call<string>('starting-begin', idea).then((id) => { finishedAt = Date.now() - t0; return id; });
  await vi.advanceTimersByTimeAsync(PATIENCE);
  await b;

  expect(finishedAt).toBeLessThanOrEqual(PATIENCE);
});

test('a slow Godot reading resolving after PATIENCE never silently starts a Godot project without MayAdd consent', async () => {
  vi.useFakeTimers();
  const idea = 'soulslike in goddot, u are the boss';
  const { all, call } = ipc(() => new Promise((r) => setTimeout(() => r({
    kind: 'game', says: 'A soulslike where you are the boss', engine: 'Godot', told: {}, skip: ['who', 'offline'], asks: [],
  }), PATIENCE + 1_000)));

  const u = call('starting-understand', idea);
  await vi.advanceTimersByTimeAsync(PATIENCE);
  expect(await u).toBeNull();

  const now = wayNow({ words: idea, answers: {} }, null);
  expect(now).toBeNull();
  const b = call<string>('starting-begin', idea, undefined, undefined, undefined);
  await vi.advanceTimersByTimeAsync(1_000);
  const id = await b;

  expect(madeWith(all.get(id))).toBe('code');
});

test('starting-begin and starting-quick never start Godot when made was omitted even if a reading already resolved to Godot', async () => {
  const idea = 'soulslike in goddot, u are the boss';
  const { all, call } = ipc(async () => ({
    kind: 'game', says: 'A soulslike where you are the boss', engine: 'Godot', told: {}, skip: ['who', 'offline'], asks: [],
  }));
  await call('starting-understand', idea);

  const bId = await call<string>('starting-begin', idea, undefined, undefined, undefined);
  const qId = await call<string>('starting-quick', idea, undefined, undefined, undefined);
  expect(madeWith(all.get(bId))).toBe('code');
  expect(madeWith(all.get(qId))).toBe('code');

  // With explicit MayAdd consent, Godot is used as requested.
  const okId = await call<string>('starting-begin', idea, undefined, { with: 'godot', add: [] }, undefined);
  expect(madeWith(all.get(okId))).toBe('godot');
});

test('starting-make refuses to create a Godot project when the idea turned to Godot later without MayAdd consent', async () => {
  const { all, call } = ipc(async (idea) => (idea.includes('Godot')
    ? { kind: 'game', says: 'A fox game', engine: 'Godot', told: {}, skip: ['who', 'offline'], asks: [] }
    : { kind: 'app', says: 'Birds', told: {}, skip: [], asks: [] }));
  await call('starting-understand', 'birds');
  const id = await call<string>('starting-begin', 'birds');
  for (const [q, a] of [['who', 'me'], ['where', 'computer'], ['offline', 'no'], ['first', 'See birds']] as const) all.answer(id, q, a);
  await all.say(id, 'Make it a game in Godot');
  await vi.waitFor(() => expect(madeWith(all.get(id))).toBe('godot'));
  expect(all.get(id).made).toBeUndefined();

  const place = { at: 'here' as const, cards: 'here' as const, address: '' };
  await expect(call('starting-make', id, 'Fox', place)).rejects.toThrow(/May|Godot/i);
  expect(all.get(id).path).toBeUndefined();

  // After answering MayAdd (here choosing code, or godot), starting-make proceeds.
  await call('starting-make', id, 'Fox', place, { with: 'godot', add: [] });
  expect(all.get(id).path).toBeTruthy();
  expect(all.get(id).made).toEqual({ with: 'godot', add: [] });
});

test('Starts.other refuses to switch a quick version to Godot without MayAdd consent', async () => {
  const { all, dir } = ipc(async () => ({ kind: 'game', says: 'A fox game', told: {}, skip: ['who', 'offline'], asks: [] }));
  const id = all.quick('A fox game', dir, undefined, { with: 'code', add: [] });
  await vi.waitFor(() => expect(all.get(id).quick?.versions.length).toBe(1));
  const session = all.get(id).quick!.versions[0]!.session;

  await expect(all.other(id, session, { with: 'code', add: [] })).rejects.toThrow(/Godot/i);
});

test('Starts.make, Starts.quick, and Starts.quickOn directly enforce Godot consent and NewProject startStep handles Unity, Unreal, and Blender', async () => {
  const { all, dir } = ipc(async () => ({ kind: 'game', says: 'A Godot game', engine: 'Godot', told: {}, skip: ['who', 'offline'], asks: [] }));
  await all.heard.soon('A platformer in Godot');
  const id = all.begin('A platformer in Godot');
  for (const [q, a] of [['where', 'computer'], ['first', 'Jump']] as const) all.answer(id, q, a);
  await expect(all.make(id, 'Fox', dir)).rejects.toThrow(/May|Godot/i);
  expect(() => all.quick('A platformer in Godot', dir)).toThrow(/May|Godot/i);

  // A persisted unmade quick start lacking made is also refused by quickOn
  const persisted = join(dir, 'persisted-starts.json');
  writeFileSync(persisted, JSON.stringify([{
    id: 'q-unasked', at: 1, name: '', wishes: null, words: 'A platformer in Godot',
    heard: { kind: 'game', says: 'A Godot game', engine: 'Godot', told: {}, skip: ['who', 'offline'], asks: [] },
    answers: {}, quick: { parent: dir, versions: [] },
  }]));
  const reloaded = new Starts(persisted, {
    hear: async () => null, think: practiceThinker(0), maker: practiceMaker(),
    first: { make: async () => ({ session: 's1', folder: dir, topic: 't' }), talked: async () => ({ said: [], told: '' }), busy: () => false, judge: async () => ({} as never), over: () => undefined, packages: async () => undefined },
    draw: {} as never, place: async () => undefined, made: () => undefined, changed: () => undefined,
  });
  await expect(reloaded.quickOn('q-unasked')).rejects.toThrow(/May|Godot/i);

  (globalThis as { window?: unknown }).window = { cairvio: {} };
  const { startStep } = await import('../src/renderer/NewProject');
  expect(startStep('quick', 'unity', { hasStart: true, unsure: false })).toMatchObject({ kind: 'elsewhere', message: expect.stringContaining('Unity') });
  expect(startStep('quick', 'unreal', { hasStart: true, unsure: false })).toMatchObject({ kind: 'elsewhere', message: expect.stringContaining('Unreal') });
  expect(startStep('quick', 'blender', { hasStart: true, unsure: false })).toEqual({ kind: 'may-add', blender: true });
  expect(startStep('quick', 'godot', { hasStart: true, unsure: false })).toEqual({ kind: 'may-add', blender: false });
});
