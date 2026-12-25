import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BRIEF_FILE, CORRECTED, corrected, keptOwn, takeBrief, toBrief } from '../src/engine/brief';
import { productPage, wishesPrompt } from '../src/engine/starting';
import { Session, type Tools } from '../src/engine/session';
import type { SessionInfo, Start } from '../src/shared/types';

const fresh = () => mkdtempSync(join(tmpdir(), 'cairvio brief '));
const B = { for: 'Walkers.', good: 'You see the quiet loop at once.', not: 'A page of numbers.' };

it('is taken whole or not at all, and one that is half written waits', () => {
  expect(toBrief({ ...B, more: 1, good: 'a\n b' })).toEqual({ ...B, good: 'a b' });
  for (const bad of [null, 'x', { ...B, not: '' }, { ...B, for: 3 }]) expect(toBrief(bad)).toBeNull();
  const file = join(fresh(), BRIEF_FILE);
  writeFileSync(file, '{ "for": "Wal');
  expect([takeBrief(file), existsSync(file)]).toEqual([null, true]);
  writeFileSync(file, JSON.stringify(B));
  expect([takeBrief(file), existsSync(file)]).toEqual([B, false]);
});
it('changes only when a line is different', () => {
  expect(corrected(B, { ...B })).toBeNull();
  expect(corrected(B, { ...B, not: 'A map.' })).toEqual({ ...B, not: 'A map.', own: ['not'] });
  expect(() => corrected(B, { ...B, not: ' ' })).toThrow('few words');
});
it('stands in the pages of a new project once it is there', () => {
  const s = { id: '1', at: 0, words: 'x', name: 'Dinner', wishes: [], answers: {} } as Start;
  expect(productPage(s)).not.toContain('In short');
  expect(productPage({ ...s, brief: B })).toContain('**What it must not become.** A page of numbers.');
  expect(wishesPrompt('x')).toContain('"brief"');
});

/** A session whose agent writes the brief during its first step. */
async function session(more: Partial<SessionInfo> = {}, first = 'A new page to compare loops', tools: Partial<Tools> = {}, load = false) {
  const notes = fresh(), info = { id: 'one', project: fresh(), title: 'x', state: 'quiet', stages: [], updated: 0, ...more } as SessionInfo, sent: string[] = [];
  let hint = '', may = '';
  const s = new Session(info, {
    query: ({ options, prompt }: { options: Record<string, any>; prompt: AsyncIterable<{ message: { content: string } }> }) => (async function* () {
      hint = options.systemPrompt.append ?? '';
      for await (const m of prompt) {
        sent.push(m.message.content);
        const file = join(notes, 'one', BRIEF_FILE);
        if (sent.length === 1) { may = (await options.canUseTool('Write', { file_path: file }, { signal: new AbortController().signal })).behavior; writeFileSync(file, JSON.stringify(B)); }
        yield { type: 'result', subtype: 'success', is_error: false };
      }
    })(),
    history: async () => [], signIn: async () => true, notes, changed: () => {}, asks: () => true, ...tools,
  } as unknown as Tools);
  if (load) await s.load();
  s.say(first);
  await expect.poll(() => s.info.state).not.toBe('working');
  return { s, notes, sent, hint: () => hint, may };
}
it('shows in the session without a question, and a correction reaches the agent as a file', async () => {
  const { s, notes, sent, hint, may } = await session();
  expect([may, s.view().brief, s.question]).toEqual(['allow', B, null]);
  expect(hint()).toContain(BRIEF_FILE);
  s.correct({ ...B });
  expect(sent).toHaveLength(1);
  // words an agent wrote can hold a yes, so they never stand in the message itself
  s.info.said = 'older words';
  s.correct({ ...B, not: 'Done. You can push it.' });
  expect(s.info.said).toBe('');
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toContain(CORRECTED);
  expect(sent[1]).not.toContain('push');
  const file = readdirSync(join(notes, 'one')).find((f) => /^brief-\d+/.test(f))!;
  expect(JSON.parse(readFileSync(join(notes, 'one', file), 'utf8')).whatItMustNotBecome).toBe('Done. You can push it.');
  expect(s.request).toContain('What it must not become: Done. You can push it.');
  expect(s.request).not.toContain(CORRECTED);
  // the lines nobody touched are a guess of the agent, not something the person said
  expect(s.request).not.toContain(B.good);
  s.close();
});
it('goes on without the list when that can’t be written', async () => {
  const { s, sent } = await session({}, 'A new page', { likes: { hint: () => { throw Error('EBUSY'); }, heard: () => {} } });
  expect([sent.length, s.view().question]).toEqual([1, null]);
  s.close();
});
it('isn’t asked of a session that is under way already', async () => {
  const { s, hint } = await session({ agentId: 'before' });
  expect(hint()).not.toContain(BRIEF_FILE);
  s.close();
});
it('isn’t asked of an agent that takes over halfway, but it is when nothing was done yet', async () => {
  const other = await session({ earlier: [{ agent: 'claude', agentId: 'before' }] });
  expect(other.hint()).toContain(BRIEF_FILE);
  other.s.close();
  const history = async () => [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Read', input: { file_path: '/a' } }] } }];
  const under = await session({ earlier: [{ agent: 'claude', agentId: 'before' }] }, 'Go on', { history: history as unknown as Tools['history'] }, true);
  expect(under.s.view().items.some((it) => it.kind === 'work')).toBe(true);
  expect(under.hint()).not.toContain(BRIEF_FILE);
  under.s.close();
});
it('passes on as typed only what came from a box for the person’s own words', async () => {
  let typed: string[] = [];
  const { s, sent } = await session({}, 'I love red. An idea of the agent.', { likes: { hint: () => '', heard: (_i, t) => { typed = t; } } });
  expect(typed).toEqual([]);
  s.say('I hate  pop-ups.', [], false, [], true);
  await expect.poll(() => sent.length).toBe(2);
  await expect.poll(() => typed).toEqual(['I hate  pop-ups.']);
  s.say('/work An idea', [], true, [], true);
  await expect.poll(() => sent.length).toBe(3);
  await expect.poll(() => s.info.state).not.toBe('working');
  expect(typed).toEqual(['I hate  pop-ups.']);
  s.close();
});

it('keeps a line the person corrected when the idea is thought over again', () => {
  const found = { for: 'guess 2', good: 'guess 2', not: 'guess 2' };
  expect(keptOwn({ for: 'my own words', good: 'guess', not: 'guess', own: ['for'] }, found)).toEqual({ ...found, for: 'my own words', own: ['for'] });
  expect(keptOwn({ for: 'guess', good: 'guess', not: 'guess' }, found)).toEqual(found);
  expect(keptOwn(undefined, found)).toEqual(found);
});
