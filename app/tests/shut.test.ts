import type { CanUseTool, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { expect, it, vi } from 'vitest';
import { Session, type AgentQuery } from '../src/engine/session';
import { finished } from '../src/engine/shut';
import type { SessionInfo, SessionState } from '../src/shared/types';

const is = (more: Partial<SessionInfo>) => finished({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0, ...more });

it('only a session with nothing left to do leaves the list by itself', () => {
  expect([is({ stages: ['plan', 'build', 'check', 'commit'] }), is({ stages: ['commit', 'push'] }), is({}), is({ spike: { question: 'q', end: 'dropped' } })]).toEqual([true, true, true, true]);
  // something waits for the person, or still goes on
  for (const state of ['needs-you', 'working', 'waiting'] as const) expect(is({ stages: ['commit'], state }), state).toBe(false);
  for (const more of [{ alarm: true }, { wakeAt: 5 }, { unread: true }, { loose: true }, { unheard: { text: 'x', why: { kind: 'offline' } } }, { legs: [{ state: 'busy' }] }] as Partial<SessionInfo>[]) expect(is({ stages: ['commit'], ...more }), JSON.stringify(more)).toBe(false);
  // work that isn't committed
  expect([is({ stages: ['plan', 'build'] }), is({ changes: [{}] as never }), is({ beside: { folder: '/p' } as never }), is({ spike: { question: 'q' } })]).toEqual([false, false, false, false]);
});

/** An agent that does one step for the first words, and asks for it when they say so. */
function talk(info: Partial<SessionInfo> = {}) {
  let ended = false;
  const query = (({ prompt, options }: { prompt: AsyncIterable<{ message: { content: string } }>; options: { canUseTool: CanUseTool; abortController: AbortController } }) => {
    const { signal } = options.abortController, over = new Promise<void>((r) => signal.addEventListener('abort', () => r()));
    return Object.assign((async function* () {
      yield { type: 'system', subtype: 'init', session_id: 'a', model: 'm', apiKeySource: 'none' } as unknown as SDKMessage;
      try {
        for await (const m of prompt) {
          if (m.message.content === 'edit') {
            yield { type: 'assistant', session_id: 'a', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'e', name: 'Edit', input: { file_path: '/p/x.ts', old_string: 'a', new_string: 'b' } }] } } as unknown as SDKMessage;
            yield { type: 'user', session_id: 'a', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'e', content: 'ok' }] } } as unknown as SDKMessage;
            yield { type: 'result', subtype: 'success', is_error: false, session_id: 'a' } as unknown as SDKMessage;
            continue;
          }
          if (m.message.content === 'ask') await options.canUseTool('Bash', { command: 'rm x' }, { signal, toolUseID: 't', requestId: 'r' });
          await over;
          return;
        }
      } finally { await new Promise((r) => setTimeout(r, 30)); ended = true; }
    })(), { interrupt: async () => undefined });
  }) as unknown as AgentQuery;
  const tools = { query, history: async () => [], signIn: async () => true, changed: () => undefined };
  const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet' as SessionState, stages: [], updated: 0, ...info }, tools);
  return { s, again: () => new Session(s.info, tools), ended: () => ended };
}

it('closing one that works keeps the words it didn’t read, and it can go on later', async () => {
  const { s, again, ended } = talk();
  s.say('build it');
  await vi.waitFor(() => expect(s.info.agentId).toBe('a'));
  s.say('and make the header blue');
  await s.letGo();
  // its program is gone before another one can start
  expect(ended()).toBe(true);
  const next = again();
  expect([next.info.state, next.view().question?.kind]).toEqual(['needs-you', 'trouble']);
  expect(next.info.unheard?.text).toContain('and make the header blue');
});

it('closing on a question in the middle of a step leaves a way on', async () => {
  const { s, again } = talk();
  s.say('ask');
  await vi.waitFor(() => expect(s.info.state).toBe('needs-you'));
  await s.letGo();
  expect(again().view().question?.kind).toBe('trouble');
});

it('one that waited for its own time doesn’t go on while it is closed', async () => {
  const { s, again } = talk({ state: 'waiting', wakeAt: Date.now() + 60_000 });
  await s.letGo();
  const next = again();
  expect([next.info.wakeAt, next.info.state, next.view().question?.kind]).toEqual([undefined, 'needs-you', 'trouble']);
});

it('a change that isn’t committed is known, also without a folder of its own', async () => {
  const { s } = talk();
  s.say('edit');
  await vi.waitFor(() => expect([s.info.loose, s.busy]).toEqual([true, false]));
  expect(finished({ ...s.info, state: 'quiet' })).toBe(false);
  s.close();
});
