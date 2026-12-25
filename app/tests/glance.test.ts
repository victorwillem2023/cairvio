import { expect, it, vi } from 'vitest';
import { lastWords } from '../src/engine/glance';
import { markOf } from '../src/engine/offers';
import type { Line } from '../src/engine/timeline';
import { handleGlance } from '../src/main/glance';
import { inShort, readsIn, shotsIn } from '../src/shared/glance';
import type { SessionInfo } from '../src/shared/types';

const line = (type: 'assistant' | 'user', text: string) => ({ type, uuid: 'u', session_id: 's', parent_tool_use_id: null, message: { role: type, content: [{ type: 'text', text }] } }) as unknown as Line;
const of = (more: Partial<SessionInfo> = {}): SessionInfo => ({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 1, closed: 2, agentId: 'a', ...more });
const typed = (...all: string[]) => all.map(markOf);

it('says what the person typed last, and never what a button sent for them', async () => {
  const lines = [line('user', 'Make the steep part red'), line('assistant', 'The steep part is **red** now.'), line('user', 'Go on with the plan of the agent')];
  expect(await lastWords(of({ typed: typed('Make the steep part red') }), [], async () => lines)).toEqual({ you: 'Make the steep part red', it: 'The steep part is red now.' });
  // from before Cairvio kept what was typed, nobody knows whose words they are
  expect(await lastWords(of(), [], async () => lines)).toEqual({ it: 'The steep part is red now.' });
});

it('looks in an older part of the talk only for what the newest one does not have', async () => {
  const parts = [[line('user', 'Bigger buttons'), line('assistant', 'Old answer.')], [line('assistant', 'New answer.')]];
  const part = vi.fn(async (nth: number) => parts[nth]!), earlier = [{ agent: 'claude' as const, agentId: 'old' }];
  expect(await lastWords(of({ earlier, typed: typed('Bigger buttons') }), [], part)).toEqual({ you: 'Bigger buttons', it: 'New answer.' });
  part.mockClear();
  expect(await lastWords(of({ earlier }), [], part)).toEqual({ it: 'New answer.' });
  expect(part.mock.calls).toEqual([[1]]);
  // closed right after a hand-over to a fresh session: there is no newer part yet
  const { agentId: _none, ...over } = of({ earlier });
  expect(await lastWords(over, [], part)).toEqual({ it: 'Old answer.' });
});

it('takes the talk that is still in the program, and words the agent never heard', async () => {
  const part = vi.fn(async () => []);
  expect(await lastWords(of({ typed: typed('Stop here', 'And blue') }), [{ id: '1', kind: 'you', text: 'Stop here' }, { id: '2', kind: 'you', text: 'And blue', heard: 'back' }], part)).toEqual({ you: 'Stop here' });
  expect(part).not.toHaveBeenCalled();
  expect((await lastWords(of({ typed: typed('And blue'), unheard: { text: 'And blue', why: { kind: 'offline' } } }), [], part)).you).toBe('And blue');
  // a plan that waits is its last answer too
  expect(await lastWords(of(), [{ id: '1', kind: 'say', text: 'I look first.' }, { id: '2', kind: 'plan', text: 'Five routes.', state: 'open' }], part)).toEqual({ it: 'Five routes.' });
  expect(await lastWords(of(), [], async () => { throw Error('gone'); })).toEqual({});
});

it('shows its last pictures with those of the app at the end, and what can be read again', () => {
  const s = of({ stages: ['commit'], made: [{ id: 'plan 1', kind: 'plan', name: 'Old' }, ...['a', 'b', 'c'].map((x) => ({ id: `picture ${x}`, kind: 'picture' as const, name: x })), { id: 'plan 2', kind: 'plan', name: 'New' }], seen: [{ id: 'x', at: 1, page: '/', frames: 1, state: 'right' }, { id: 'y', at: 2, page: '/map', frames: 1, state: 'right' }], changes: [{ areas: [{ files: [{ path: 'docs/CLIMB.md', name: 'Climb', kind: 'new' }, { path: 'docs/GONE.md', name: 'Gone', kind: 'gone' }, { path: 'src/a.ts', name: 'A', kind: 'new' }] }] }] as never });
  expect(shotsIn(s).map((x) => x.id)).toEqual(['picture b', 'picture c', 'x', 'y']);
  expect(readsIn(s).map((m) => m.name)).toEqual(['New', 'Climb']);
  expect(readsIn({ ...s, stages: [] }).map((m) => m.name)).toEqual(['New']);
});

it('makes one plain line of a text, cut at a word', () => {
  expect(inShort('## Done\n\n- See [the map](https://x.y/z)\n```js\ncode\n```\nIt is `fast`.', 100)).toBe('Done See the map It is fast.');
  expect(inShort('one two, three four', 10)).toBe('one two…');
  expect(inShort('a'.repeat(30), 10)).toBe(`${'a'.repeat(10)}…`);
});

it('reads a closed session once, where its talk is kept, and opens nothing', async () => {
  let run!: (id: string) => unknown;
  const info = of({ beside: { folder: '/p-copy', topic: 't' } });
  const history = vi.fn(async (_id: string, folder: string) => (folder === '/p' ? [line('assistant', 'Done.')] : []));
  handleGlance(((_name: string, f: typeof run) => { run = f; }) as never, { sessions: () => [info], open: () => undefined, toolsFor: () => ({ history }) as never, talks: '/none' });
  const before = structuredClone(info);
  expect([await run('s'), await run('s'), await run('other')]).toEqual([{ it: 'Done.' }, { it: 'Done.' }, {}]);
  expect(history.mock.calls).toEqual([['a', '/p-copy'], ['a', '/p']]);
  expect(info).toEqual(before);
  info.updated = 5;
  await run('s');
  expect(history).toHaveBeenCalledTimes(4);
});
