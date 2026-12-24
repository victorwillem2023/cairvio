import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { expect, it } from 'vitest';
import { Session, type Tools } from '../src/engine/session';

/** An agent that gives one answer to each message, and counts how often it was started. */
function talk(answers: string[]) {
  const starts: (string | undefined)[] = [];
  const query = ({ prompt, options }: { prompt: AsyncIterable<SDKUserMessage>; options: { resume?: string } }) => (async function* () {
    starts.push(options.resume);
    for await (const _ of prompt) {
      yield { type: 'assistant', session_id: 'a1', parent_tool_use_id: null, message: { content: [{ type: 'text', text: answers.shift() ?? 'Fine.' }] } };
      yield { type: 'result', subtype: 'success', is_error: false, session_id: 'a1' };
    }
  })();
  const s = new Session({ id: 's', project: '/nowhere', title: 'T', state: 'quiet', stages: [], updated: 0 }, { query, history: async () => [], signIn: async () => true, changed: () => {} } as unknown as Tools);
  const say = async (words: string) => { s.say(words); await expect.poll(() => s.info.state).not.toBe('working'); };
  const buttons = () => { const q = s.view().question; return q?.kind === 'reply' ? q.choices.map((c) => c.key) : []; };
  return { s, starts, say, buttons };
}
const DONE = 'It is built. Say "done" and I commit it.';

it('keeps the hand-over standing when a question about it changes nothing', async () => {
  const { s, say, buttons } = talk([DONE, 'It draws the map with less light.', 'Because the lamps are near.']);
  await say('Make it darker');
  expect(buttons()).toEqual(['done']);
  await say('What does it do at night?');
  expect(buttons()).toEqual(['done']);
  await say('And why?');
  expect(buttons()).toEqual(['done']);
  s.close();
});

it('still has that button after the program was closed', async () => {
  const { s, say, buttons } = talk([DONE, 'It draws the map with less light.']);
  await say('Make it darker'); await say('What does it do at night?');
  expect(buttons()).toEqual(['done']);
  s.close();
  const line = (type: string, text: string) => ({ type, uuid: text, parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
  const again = new Session(structuredClone(s.info), { query: () => { throw Error('no'); }, history: async () => [line('user', 'Make it darker'), line('assistant', DONE), line('user', 'What does it do at night?'), line('assistant', 'It draws the map with less light.')], signIn: async () => true, changed: () => {} } as unknown as Tools);
  await again.load();
  expect(again.view().question).toMatchObject({ choices: [{ key: 'done' }] });
  again.close();
});

it('lets the hand-over go when the code changed, or after the yes', async () => {
  const one = talk([DONE, 'Done differently now.']);
  await one.say('Make it darker');
  one.s.say('A bit less');
  const inside = one.s as unknown as { t: { edits: number } };
  inside.t = { ...inside.t, edits: inside.t.edits + 1 };
  await expect.poll(() => one.s.info.state).not.toBe('working');
  expect(one.buttons()).toEqual([]);
  const two = talk([DONE, 'It is saved.']);
  await two.say('Make it darker');
  await two.say('done');
  expect(two.buttons()).toEqual([]);
  one.s.close(); two.s.close();
});

it('starts the agent again with the next words after the plugins changed, and goes on in the same talk', async () => {
  const { s, starts, say } = talk([]);
  await say('One');
  await say('Two');
  expect(starts).toEqual([undefined]);
  s.renew();
  expect(starts).toHaveLength(1);
  await say('Three');
  await say('Four');
  expect(starts).toEqual([undefined, 'a1']);
  s.close();
});
