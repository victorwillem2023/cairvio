import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { planner } from '../src/engine/atop';
import { callIn, talkIs, WhoFile, whoIsThere } from '../src/engine/atop-who';
import { FIRST_TEAM } from '../src/shared/roles';

const now = { level: 'res://levels/town.tscn', selected: [] as string[] };
it('shows only what really goes on in the open editor, and who can be called', () => {
  const all = whoIsThere({ team: FIRST_TEAM, now, by: null, talk: null });
  expect(all.map((w) => w.name)).toEqual(['You', 'Maker', 'Dreamer', 'Player', 'Doubter', 'Salesperson']);
  expect(all.map((w) => w.is)).toEqual(['you', '', '', '', '', '']);
  expect(all[0]!.says).toBe('Has “town” open');
  const busy = whoIsThere({ team: FIRST_TEAM, now: { ...now, selected: ['Houses/Mill', 'Tree'] }, by: 'doubter', talk: { title: 'Add a mill', is: 'asks' } });
  expect(busy.slice(0, 3)).toMatchObject([{ says: 'At Mill and 1 more' }, { name: 'Add a mill', is: 'asks' }, { name: 'Doubter', is: 'busy' }]);
  // somebody who left the team isn't there
  expect(whoIsThere({ team: FIRST_TEAM.map((m) => (m.id === 'seller' ? { ...m, gone: true as const } : m)), now, by: null, talk: null }).some((w) => w.name === 'Salesperson')).toBe(false);
  expect(whoIsThere({ team: FIRST_TEAM, now: { level: '', selected: [] }, by: null, talk: null })[0]!.says).toBe('No level is open');
});

it('writes only what changed, and shows that Cairvio is still there', () => {
  const dir = mkdtempSync(join(tmpdir(), 'who-')), file = join(dir, 'who.json'), who = new WhoFile(dir), list = whoIsThere({ team: FIRST_TEAM, now, by: null, talk: null }), t = 1_800_000_000_000;
  who.tell(list, t);
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(list);
  who.tell(list, t + 2500);
  expect(statSync(file).mtimeMs).toBe(t + 2500);
  who.gone();
  expect(existsSync(file)).toBe(false);
  who.tell(list, t + 2600);
  expect(existsSync(file)).toBe(true);
  rmSync(dir, { recursive: true });
});

it('has the agent that was called answer in its own role', async () => {
  const asked: string[] = [], query = (async function* ({ prompt }: { prompt: AsyncIterable<{ message: { content: { text: string }[] } }> }) { for await (const m of prompt) asked.push(m.message.content.at(-1)!.text); yield { type: 'result', subtype: 'success', is_error: false, structured_output: { say: 'It is dark.', changes: [] } }; }) as unknown as Parameters<typeof planner>[0];
  const w = { level: { level: 'a', parts: [], selected: [], cut: false }, words: 'What goes wrong?', before: [] }, { signal } = new AbortController();
  await planner(query, '.')({ ...w, as: { name: 'Doubter', does: 'Finds what goes wrong.' } }, signal);
  await planner(query, '.')(w, signal);
  expect(asked[0]).toMatch(/They called Doubter[^]*Finds what goes wrong[^]*What goes wrong\?/);
  expect(asked[1]).not.toContain('called');
});

it('hears who is called in the bar, and leaves what is about the level alone', () => {
  const call = (t: string, parts: string[] = ['.', 'Ground']) => callIn(t, FIRST_TEAM, parts);
  expect(call('Doubter, what goes wrong here?')).toEqual({ by: 'doubter', as: { name: 'Doubter', does: expect.any(String) } });
  expect(call('Player, is this too dark?').by).toBe('user');
  expect(call('Player, a bit more to the left', ['.', 'Houses/Player2']).by).toBe('maker');
  expect(call('@player is this too dark?', ['Player']).by).toBe('user');
  for (const t of ['Make the tree bigger', 'Call the player Bob', 'Player: twice as big', 'Ask the player for a name when the level starts', 'Sales: put a sign here', 'Maker, make it red']) expect(call(t)).toEqual({ by: 'maker' });
});

it('says of the agent in the talk only what is so now', () => {
  const still = { busy: false, asks: false, wonders: false, stuck: false }, job = { ready: false, sent: true, ended: false };
  expect(talkIs(null, still)).toBeNull();
  expect(talkIs(null, { ...still, busy: true })).toBe('elsewhere');
  expect(talkIs(job, { ...still, busy: true })).toBe('busy');
  expect(talkIs({ ...job, sent: false }, { ...still, busy: true })).toBe('wait');
  expect(talkIs({ ...job, ready: true }, still)).toBe('put');
  expect(talkIs(job, { ...still, wonders: true })).toBe('asks');
  expect(talkIs(job, { ...still, asks: true, stuck: true })).toBe('stuck');
  // it stopped with that, and did something else since
  expect(talkIs({ ...job, ended: true }, still)).toBeNull();
  expect(talkIs({ ...job, ended: true }, { ...still, busy: true })).toBe('elsewhere');
});
