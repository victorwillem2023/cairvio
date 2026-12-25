import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it } from 'vitest';
import { COMMIT_IT, PUSH_IT, Session, type Tools } from '../src/engine/session';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';

const HELD = 'Stop point: this commit waits for the owner. They have not said "done" in this chat in the last 3 hours.';
/** An agent that gives one answer to each message, and counts how often it was started. With `held` a stop point refused its commit first. */
function talk(answers: string[], held?: string) {
  const starts: (string | undefined)[] = [];
  const query = ({ prompt, options }: { prompt: AsyncIterable<SDKUserMessage>; options: { resume?: string } }) => (async function* () {
    starts.push(options.resume);
    for await (const _ of prompt) {
      if (held) {
        yield { type: 'assistant', session_id: 'a1', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'c', name: 'Bash', input: { command: 'cairvio session --finish x' } }] } };
        yield { type: 'user', session_id: 'a1', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'c', is_error: true, content: held }] } };
      }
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

it('still knows after the program was closed which of its questions got no answer', async () => {
  const ASKS = 'It is built.\n\nNeeded from you:\n1. Which colour do you want for the roof?\n2. What do you call the second map?\n3. Say "done" and I commit it.';
  const { s, say } = talk([ASKS, 'Blue it is.']);
  const open = (x: Session) => (x as unknown as { asksOwn: boolean }).asksOwn;
  await say('Make it darker');
  const q = s.view().question!;
  expect([q.kind === 'reply' && q.each?.length, open(s)]).toEqual([3, true]);
  await s.answer(q.id, ['0=Blue']);
  await expect.poll(() => s.info.state).not.toBe('working');
  const text = s.view().items.findLast((it) => it.kind === 'you');
  expect(open(s)).toBe(true);
  s.close();
  const line = (type: string, words: string) => ({ type, uuid: words, parent_tool_use_id: null, message: { content: [{ type: 'text', text: words }] } });
  const again = new Session(structuredClone(s.info), { query: () => { throw Error('no'); }, history: async () => [line('user', 'Make it darker'), line('assistant', ASKS), line('user', text?.kind === 'you' ? text.text : ''), line('assistant', 'Blue it is.')], signIn: async () => true, changed: () => {} } as unknown as Tools);
  await again.load();
  expect(open(again)).toBe(true);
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

describe('finished work that is not committed', () => {
  const change = { topic: 'x', base: 'b', tree: 't', code: 'c', map: [], areas: [{ path: 'src', name: 'Src', files: [] }] };
  const TWO = 'Only for two short answers.\n\n1. **May a fresh reviewer check it?** I advise yes.\n2. **May I save it then?** I advise yes.\n\nIf you agree with both, just reply "yes to both". After that I show you a plan.';
  const working = (answers: string[], held?: string) => { const all = talk(answers, held); Object.assign(all.s.info, { changes: [change] }); const inside = all.s as unknown as { t: { stages: string[] } }; inside.t = { ...inside.t, stages: ['build'] }; return { ...all, inside }; };

  it('keeps its button when the agent goes on about something else, also when code changed since', async () => {
    const { s, say, buttons, inside } = working([DONE, TWO, 'I looked, and all is well.']);
    await say('Make it darker');
    expect(s.info.due).toBe('commit');
    s.say('Where do you need me?');
    (inside.t as unknown as { edits: number }).edits++;
    await expect.poll(() => s.info.state).toBe('needs-you');
    expect(s.view().question).toMatchObject({ title: 'This work isn’t saved yet', choices: [{ key: 'done', label: 'Save it' }] });
    // it says so when nobody read the newest code
    inside.t = { ...inside.t, items: [...(inside.t as unknown as { items: object[] }).items, { id: 'r', kind: 'review', rounds: [{ result: 'ready', findings: [] }] }], reviewed: false } as never;
    expect(s.view().question).toMatchObject({ title: 'This work isn’t saved yet. The newest code isn’t reviewed' });
    expect(buttons()).toEqual(['done']);
    s.close();
  });
  it('knows the agent’s own “commit and push” button as the same hand-over, and keeps the commit under its other buttons', async () => {
    const block = (...actions: object[]) => `\n\`\`\`cairvio-actions\n${JSON.stringify({ title: 'What next?', actions })}\n\`\`\``;
    const { s, say, buttons } = working([`It is built.${block({ kind: 'ship' })}`, 'It draws less light.', `Two ways.${block({ kind: 'reply', label: 'Rounder' }, { kind: 'reply', label: 'Flatter' })}`]);
    await say('Make it darker');
    expect([s.info.due, buttons()]).toEqual(['commit', ['commit-push']]);
    await say('What does it do at night?');
    expect(buttons()).toEqual(['commit-push']);
    await say('And the roof?');
    expect(buttons()).toEqual(['reply:Rounder', 'reply:Flatter', 'done']);
    s.close();
  });
  it('has it when a stop point held the commit for their word, however the agent asks', async () => {
    const { s, say, buttons } = working(['Cairvio wants your word once more before this can go in.'], HELD);
    await say('Yes, but first tell me what it does');
    expect(s.view().question).toMatchObject({ title: 'This work isn’t saved yet', choices: [{ key: 'done', label: 'Save it' }] });
    s.close();
    const other = working(['It failed.'], 'Exit code 1');
    await other.say('Go on');
    expect(other.buttons()).toEqual([]);
    other.s.close();
    expect(buttons()).toEqual(['done']);
  });
  it('has it when they say yes and ask for something new at once: that saves nothing until they press it', async () => {
    const words = 'Yes, save it. And make the version again so my friend can play';
    expect(saidInPrompt(words)).toMatchObject({ commit: false });
    expect(saidInPrompt('Yes, save it')).toMatchObject({ commit: true });
    const { s, say, buttons } = working(['I need your word for that.'], HELD);
    await say(words);
    expect(buttons()).toEqual(['done']);
    s.close();
  });
  it('has none before anything was handed over or checked, and none after the commit', async () => {
    const { s, say, buttons, inside } = working(['It draws less light.', DONE, 'It is saved.']);
    await say('How does it work?');
    expect(buttons()).toEqual([]);
    await say('Make it darker');
    inside.t = { ...inside.t, stages: ['build', 'commit'] };
    await say('done');
    expect(buttons()).toEqual([]);
    s.close();
  });
  it('keeps the push the agent offered', async () => {
    const { s, say, buttons, inside } = working(['It is committed.\n\nNeeded from you: say "push" to send it to GitHub.', 'It has 3 files.']);
    inside.t = { ...inside.t, stages: ['build', 'commit'] };
    await say('done');
    await say('What is in it?');
    expect(buttons()).toEqual(['push']);
    s.close();
  });
  it('never brings back a question that was answered, only the commit', async () => {
    const { s, say } = working([DONE, 'Shall I also make the buttons bigger?', 'Fine, I leave them as they are.']);
    await say('Make it darker'); await say('Hm');
    expect(s.view().question).toMatchObject({ choices: [{ key: 'yes' }, { key: 'done', label: 'Save it as it is' }] });
    await say('no');
    expect(s.view().question).toMatchObject({ title: 'This work isn’t saved yet', choices: [{ key: 'done' }] });
    expect(s.info.stands).toBeUndefined();
    s.close();
  });
  it('reads nothing of the plan again only because the button is still there', async () => {
    const { s, say } = working([DONE, 'Which colour do you want?']);
    await say('Make it darker');
    const inside = s as unknown as { delivered: boolean };
    expect(inside.delivered).toBe(true);
    await say('And the roof');
    expect(inside.delivered).toBe(false);
    s.close();
  });
  it('says itself what its button is for, in words that hold as the yes to just that', async () => {
    expect([COMMIT_IT, PUSH_IT].map(saidInPrompt)).toEqual([{ commit: true, push: false, clear: false }, { commit: false, push: true, clear: false }]);
    const { s, say } = working([DONE, 'Tell me when you are signed in.', 'Fine.']);
    await say('Make it darker'); await say('Hm');
    await s.answer(s.view().question!.id, ['done']);
    expect(s.view().items.findLast((it) => it.kind === 'you')).toMatchObject({ text: COMMIT_IT });
    s.close();
  });
  it('takes the button away when nothing is left to commit', async () => {
    const { s, say, buttons, inside } = working([DONE, 'All of it is out again.']);
    await say('Make it darker'); s.say('Take it all out');
    (inside.t as unknown as { edits: number }).edits++;
    await expect.poll(() => s.info.state).toBe('needs-you');
    expect(buttons()).toEqual(['done']);
    s.info.changes = [];
    (s as unknown as { offerLate: () => void }).offerLate();
    expect([buttons(), s.info.state]).toEqual([[], 'quiet']);
    s.close();
  });
  it('offers no push over newer work', async () => {
    const { s, say, buttons, inside } = working(['It is committed.\n\nNeeded from you: say "push" to send it to GitHub.', 'I changed one more thing.']);
    inside.t = { ...inside.t, stages: ['build', 'commit'] };
    await say('done');
    s.say('And the roof?');
    Object.assign(inside.t, { loose: true, edits: 1 });
    await expect.poll(() => s.info.state).not.toBe('working');
    expect(buttons()).toEqual([]);
    s.close();
  });
  it('gives no button to work that was stopped halfway, also after a question about it, until it is handed over again', async () => {
    const { s, say, buttons, inside } = working([DONE, 'Working on it.', 'I changed two files so far.', DONE]);
    const late = () => (s as unknown as { offerLate: () => void }).offerLate();
    await say('Make it darker');
    late();
    await say('And the roof');
    (inside.t as unknown as { edits: number }).edits++;
    (s as unknown as { halt: (why: object) => void }).halt({ kind: 'stopped' });
    expect(s.view().question).toMatchObject({ kind: 'trouble' });
    s.info.changes = [{ ...change, code: 'half', tree: 'half' }];
    await say('What did you change so far?');
    late();
    expect([buttons(), s.info.halfway]).toEqual([[], true]);
    // put back to how it was handed over, it can be committed again
    s.info.changes = [change];
    late();
    expect(buttons()).toEqual(['done']);
    s.info.changes = [{ ...change, code: 'more', tree: 'more' }];
    late();
    expect(buttons()).toEqual([]);
    await say('Finish it');
    expect([buttons().includes('done') || s.view().question?.kind === 'reply', s.info.halfway]).toEqual([true, undefined]);
    s.close();
  });
  it('takes no words from before a stop for a new hand-over', async () => {
    const { s, say, buttons } = working([DONE, '']);
    await say('Make it darker');
    (s as unknown as { halt: (why: object) => void }).halt({ kind: 'stopped' });
    s.info.changes = [{ ...change, code: 'half', tree: 'half' }];
    await say('/compact');
    expect([buttons(), s.info.halfway]).toEqual([[], true]);
    s.close();
  });
  it('still knows after a restart that it was stopped halfway', () => {
    const { s } = working([]);
    const again = new Session({ ...structuredClone(s.info), state: 'needs-you', broken: true }, { query: () => { throw Error('no'); }, history: async () => [], signIn: async () => true, changed: () => {} } as unknown as Tools);
    expect(again.view().question).toMatchObject({ kind: 'trouble' });
    s.close(); again.close();
  });
});
