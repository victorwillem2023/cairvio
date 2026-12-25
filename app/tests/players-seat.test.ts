import { expect, test, vi } from 'vitest';

vi.mock('electron', () => ({ dialog: {}, shell: {} }));
const { handlePlayers } = await import('../src/main/players');

/** A window with one game in it. The folder is known once `goOn` is called, as with a large project. */
function seat() {
  const calls = new Map<string, (...a: never[]) => unknown>(), opened: string[] = [], added: unknown[] = [];
  let goOn = () => {};
  const folder = new Promise<string>((r) => { goOn = () => r('/nowhere'); });
  const page = { on: () => undefined, isDestroyed: () => false, focus: () => undefined, capturePage: () => new Promise(() => undefined), executeJavaScript: () => new Promise(() => undefined) };
  const live = { opened: 'http://127.0.0.1:1/', at: null, web: page, drives: () => undefined, open: async (url: string) => { opened.push(url); } };
  const people = handlePlayers(((name: string, run: (...a: never[]) => unknown) => calls.set(name, run)) as never, {
    live: () => live, folder: () => folder, project: () => '/p', notes: () => '', busy: () => null, inside: async () => null, reopen: async () => true, visits: { add: (...a: unknown[]) => added.push(a) },
  } as never);
  return { call: (name: string, ...a: unknown[]) => calls.get(name)!(...(a as never[])), goOn, people, opened, added };
}

test('stopping before the game is open starts no play that nobody can end', async () => {
  for (const how of ['stop', 'leave']) {
    const s = seat(), start = s.call('players-start', 'a');
    if (how === 'stop') await s.call('players-stop'); else s.people.closed();
    s.goOn();
    expect(await start).toBeNull();
    expect(s.opened).toEqual([]);
    expect(s.people.playing()).toBe(false);
  }
});

test('the window stays the player’s until they said whether the maker gets it', async () => {
  const s = seat();
  s.goOn();
  expect(await s.call('players-start', 'a')).toBeNull();
  expect([s.people.playing(), s.people.asking()]).toEqual([true, false]);
  expect(await s.call('players-stop')).toMatchObject({ pictures: 0 });
  expect([s.people.playing(), s.people.asking(), s.added.length]).toEqual([false, true, 0]);
  await s.call('players-give', { says: {} });
  expect([s.people.asking(), s.added.length]).toEqual([false, 1]);
});
