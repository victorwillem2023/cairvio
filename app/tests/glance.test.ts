import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { expect, it, vi } from 'vitest';
import { lastWords } from '../src/engine/glance';
import { markOf } from '../src/engine/offers';
import { practice, practiceSignIn } from '../src/engine/practice';
import { Session } from '../src/engine/session';
import type { Line } from '../src/engine/timeline';
import { handleGlance } from '../src/main/glance';
import { inShort, readsIn, shotsIn } from '../src/shared/glance';
import type { SessionInfo } from '../src/shared/types';

const line = (type: 'assistant' | 'user', text: string) => ({ type, uuid: 'u', session_id: 's', parent_tool_use_id: null, message: { role: type, content: [{ type: 'text', text }] } }) as unknown as Line;
const of = (more: Partial<SessionInfo> = {}): SessionInfo => ({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 1, closed: 2, agentId: 'a', ...more });
const typed = (...all: string[]) => all.map(markOf);

it('says what the person typed last, and never what a button sent for them', async () => {
  const lines = [line('user', 'Make the steep part red'), line('assistant', 'The steep part is **red** now.'), line('user', 'Go on with the plan of the agent')];
  expect(await lastWords(of({ said: 'And thicker' }), [], async () => lines)).toEqual({ you: 'And thicker', it: 'The steep part is red now.' });
  // from before the last words were kept
  expect((await lastWords(of({ typed: typed('Make the steep part red') }), [], async () => lines.slice(0, 2))).you).toBe('Make the steep part red');
  expect((await lastWords(of({ typed: typed('Make the steep part red') }), [], async () => lines)).you).toBeUndefined();
  // said twice: the marks hold it once, at its first place
  expect((await lastWords(of({ typed: typed('yes', 'Bigger') }), [], async () => [line('user', 'yes'), line('user', 'Bigger'), line('user', 'yes')])).you).toBeUndefined();
  // it can't be quoted, and an older answer isn't the last one
  expect(await lastWords(of({ said: '', typed: typed('yes') }), [], async () => [line('user', 'yes'), line('assistant', 'Old.'), line('assistant', '```\ncode\n```')])).toEqual({});
  // they typed something later, while the agent worked, and the saved talk doesn't have it
  expect(await lastWords(of({ typed: typed('Make the steep part red', 'In blue') }), [], async () => lines)).toEqual({ it: 'The steep part is red now.' });
  expect(await lastWords(of(), [], async () => lines)).toEqual({ it: 'The steep part is red now.' });
});

it('keeps what was typed last with the session, and not what a button said', () => {
  const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { query: practice(0), history: async () => [], signIn: practiceSignIn, changed: () => {} });
  s.say('Make it **blue**', [], false, [], true);
  s.say('And round', [], false, [], true);
  s.say('Go on', [], true);
  expect(s.info.said).toBe('And round');
  s.say('```\nTypeError in __init__.py\n```', [], false, [], true);
  expect(s.info.said).toBe('');
  s.say('Look at `__init__.py`', [], false, [], true);
  expect(s.info.said).toBe('Look at __init__.py');
  s.close();
});

it('quotes nothing older after they typed somewhere else', async () => {
  let got: unknown;
  const query = ({ options }: { options: Options }) => Object.assign((async function* () {
    got = await options.canUseTool!('AskUserQuestion', { questions: [{ question: 'Which city?', options: [{ label: 'Gent' }] }, { question: 'Which sport?', options: [{ label: 'Run' }] }] }, { signal: new AbortController().signal } as never);
  })(), { interrupt: async () => {} });
  const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { query: query as never, history: async () => [], signIn: practiceSignIn, changed: () => {} });
  s.say('Bigger buttons', [], false, [], true);
  // a reply of Cairvio itself holds no words of theirs
  s.doneElsewhere('', 'It stands in Godot now.');
  expect(s.info.said).toBe('Bigger buttons');
  s.doneElsewhere('Copy the coin', 'There is a second coin.');
  expect(await lastWords(s.info, s.view().items, async () => [])).not.toHaveProperty('you');
  s.info.said = 'Bigger buttons';
  await vi.waitFor(() => expect(s.question?.title).toBe('Which city?'));
  // a choice they press is a button
  await s.answer(s.question!.id, ['Gent']);
  expect(s.info.said).toBe('Bigger buttons');
  await s.answer(s.question!.id, ['Swimming']);
  expect(s.info.said).toBe('');
  await vi.waitFor(() => expect(got).toMatchObject({ updatedInput: { answers: { 'Which sport?': 'Swimming' } } }));
  s.close();
});

it('looks in an older part of the talk only when the newer one was read and does not have it', async () => {
  const parts = [[line('user', 'Bigger buttons'), line('assistant', 'Old answer.')], [line('assistant', 'New answer.')]];
  const part = vi.fn(async (nth: number) => parts[nth]!), earlier = [{ agent: 'claude' as const, agentId: 'old' }];
  expect(await lastWords(of({ earlier, typed: typed('Bigger buttons') }), [], part)).toEqual({ you: 'Bigger buttons', it: 'New answer.' });
  part.mockClear();
  expect(await lastWords(of({ earlier }), [], part)).toEqual({ it: 'New answer.' });
  expect(part.mock.calls).toEqual([[1]]);
  // the newest part is gone, so nobody knows what was said last
  expect(await lastWords(of({ earlier, typed: typed('Bigger buttons') }), [], async (n) => (n ? [] : parts[0]!))).toEqual({});
  // closed right after a hand-over to a fresh session: there is no newer part yet
  const { agentId: _none, ...over } = of({ earlier });
  expect(await lastWords(over, [], part)).toEqual({ it: 'Old answer.' });
});

it('takes the talk that is still in the program', async () => {
  const part = vi.fn(async () => []);
  // a plan that waits is its last answer too
  expect(await lastWords(of(), [{ id: '1', kind: 'say', text: 'I look first.' }, { id: '2', kind: 'plan', text: 'Five routes.', state: 'open' }], part)).toEqual({ it: 'Five routes.' });
  expect(part).not.toHaveBeenCalled();
  expect(await lastWords(of(), [], async () => { throw Error('gone'); })).toEqual({});
});

it('shows its last pictures with those of the app at the end, and what can be read again', () => {
  const s = of({ stages: ['commit'], made: [{ id: 'plan 1', kind: 'plan', name: 'Old' }, ...['a', 'b', 'c'].map((x) => ({ id: `picture ${x}`, kind: 'picture' as const, name: x })), { id: 'plan 2', kind: 'plan', name: 'New' }], seen: [{ id: 'x', at: 1, page: '/', frames: 1, state: 'right' }, { id: 'y', at: 2, page: '/map', frames: 1, state: 'right' }], changes: [{ areas: [{ files: [{ path: 'docs/CLIMB.md', name: 'Climb', kind: 'new' }, { path: 'docs/GONE.md', name: 'Gone', kind: 'gone' }, { path: 'src/a.ts', name: 'A', kind: 'new' }] }] }] as never });
  expect(shotsIn(s).map((x) => x.id)).toEqual(['picture b', 'picture c', 'x', 'y']);
  expect(readsIn(s).map((m) => m.name)).toEqual(['New', 'Climb']);
  // two folders with the same page
  expect(readsIn({ ...s, changes: [...s.changes!, ...s.changes!] }).map((m) => m.name)).toEqual(['New', 'Climb']);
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
  // nothing could be read, so the next time it is tried again
  info.updated = 6;
  history.mockResolvedValue([]);
  await run('s'); await run('s');
  expect(history).toHaveBeenCalledTimes(8);
});
