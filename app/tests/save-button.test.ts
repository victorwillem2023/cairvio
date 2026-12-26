import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { askFrom } from '../src/engine/ask';
import { readChanges } from '../src/engine/changes';
import { aboutPull } from '../src/engine/practice-pulls';
import { applySaveButton, scopedSaveWords } from '../src/engine/save-button';
import { COMMIT_IT, Session, type Tools } from '../src/engine/session';
import { PULL_IT } from '../src/shared/pull';
import { notedFromTranscript, saidInPrompt, verdict } from '../../payload/workflow/scripts/stop-points.mjs';

const temps: string[] = [];
const sessions: Session[] = [];
afterEach(() => {
  while (sessions.length) sessions.pop()!.close();
  while (temps.length) { try { rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 }); } catch { /* Windows git lock */ } }
});

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function makeRepo(name = 'app') {
  const root = mkdtempSync(join(tmpdir(), 'cairvio-save-btn-'));
  temps.push(root);
  const project = join(root, name);
  git(root, 'init', '-b', 'main', project);
  git(project, 'config', 'user.name', 'Owner');
  git(project, 'config', 'user.email', 'owner@example.com');
  writeFileSync(join(project, 'app.txt'), 'v1\n');
  git(project, 'add', 'app.txt');
  git(project, 'commit', '-m', 'Initial');
  return { root, project };
}

function addWorktree(root: string, project: string, topic: string, content = 'v2\n') {
  const folder = join(root, `app-${topic}`);
  git(project, 'worktree', 'add', '-b', topic, folder, 'main');
  writeFileSync(join(folder, 'app.txt'), content);
  return folder;
}

const block = (title: string, ...actions: object[]) => `\n\`\`\`cairvio-actions\n${JSON.stringify({ title, actions })}\n\`\`\``;
const humanLine = (content: string, at: number) => JSON.stringify({ type: 'user', origin: { kind: 'human' }, timestamp: new Date(at).toISOString(), message: { role: 'user', content } });
const assistantLine = (text: string, at: number) => JSON.stringify({ type: 'assistant', timestamp: new Date(at).toISOString(), message: { role: 'assistant', content: [{ type: 'text', text }] } });

function makeSession(project: string, answers: string[], extra: Partial<Tools> = {}) {
  const sent: string[] = [];
  const query = ({ prompt }: { prompt: AsyncIterable<SDKUserMessage> }) => (async function* () {
    for await (const msg of prompt) {
      sent.push(String(msg.message.content));
      yield { type: 'assistant', session_id: 'a1', parent_tool_use_id: null, message: { content: [{ type: 'text', text: answers.shift() ?? 'Fine.' }] } };
      yield { type: 'result', subtype: 'success', is_error: false, session_id: 'a1' };
    }
  })();
  const s = new Session(
    { id: 's1', project, title: 'T', state: 'quiet', stages: [], updated: 0 },
    { query, history: async () => [], signIn: async () => true, changed: () => {}, ...extra } as unknown as Tools,
  );
  sessions.push(s);
  const say = async (words: string) => { s.say(words); await expect.poll(() => s.info.state, { timeout: 5000 }).not.toBe('working'); };
  const settled = async () => { await expect.poll(() => (s as unknown as { looking: boolean }).looking, { timeout: 5000 }).toBe(false); };
  return { s, sent, say, settled };
}

describe('Cairvio save button under finished work', () => {
  it('replaces an agent "It works, save it" button with Cairvio’s own save button bound to the exact work shown', async () => {
    const { root, project } = makeRepo();
    const tiles = addWorktree(root, project, 'tiles', 'new tile code\n');
    const change = (await readChanges(project, 'tiles', []))!;
    const msg = `The tiles are ready. Open the app and try it!${block('How does it look?', { kind: 'reply', label: 'It works, save it', main: true }, { kind: 'reply', label: 'Change something' })}`;
    const { s, sent, say, settled } = makeSession(project, [msg, 'Saved.'], { look: readChanges });
    s.info.changes = [change];
    const inside = s as unknown as { t: { topics: string[]; stages: string[] } };
    inside.t = { ...inside.t, topics: ['tiles'], stages: ['build'] };

    await say('Add tiles');
    await settled();
    const q = s.view().question;
    expect(q?.kind).toBe('reply');
    if (q?.kind !== 'reply') return;

    // Agent's fake save button must not stand there; Cairvio's own Save it button must
    expect(q.choices.map((c) => [c.key, c.label, Boolean(c.main)])).toEqual([
      ['done', 'Save it', true],
      ['reply:Change something', 'Change something', false],
    ]);

    // Pressing Cairvio's own Save it button works for the exact work shown
    await s.answer(q.id, ['done']);
    await expect.poll(() => s.info.state, { timeout: 5000 }).not.toBe('working');
    await settled();
    expect(s.view().items.findLast((it) => it.kind === 'you')).toMatchObject({ text: COMMIT_IT });

    const now = Date.now();
    const buttonText = sent.at(-1)!;
    const noted = notedFromTranscript(humanLine(buttonText, now));
    const ctx = { cwd: project, main: project, worktree: tiles, worktrees: [project, tiles] };
    expect(verdict('cairvio session --finish tiles', noted, now, ctx).ok).toBe(true);
    expect(verdict('git commit -m "Add tiles"', noted, now, { ...ctx, cwd: tiles }).ok).toBe(true);

    // If the work changes AFTER the button was pressed, the button's yes no longer counts
    writeFileSync(join(tiles, 'app.txt'), 'sneaked extra edit\n');
    const afterEdit = verdict('cairvio session --finish tiles', noted, now, ctx);
    expect(afterEdit.ok).toBe(false);
    expect(verdict('git commit -m "Add tiles"', noted, now, { ...ctx, cwd: tiles }).ok).toBe(false);
    s.close();
  });

  it('still upgrades to Cairvio’s own save button when changes arrive late from look()', async () => {
    const { root, project } = makeRepo();
    addWorktree(root, project, 'tiles', 'late change\n');
    const msg = `Ready to try.${block('Try it out', { kind: 'reply', label: 'It works, save it', main: true }, { kind: 'reply', label: 'Change something' })}`;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const look: NonNullable<Tools['look']> = async (p, t, touches) => { await gate; return readChanges(p, t, touches); };
    const { s, say } = makeSession(project, [msg], { look });
    const inside = s as unknown as { t: { topics: string[]; stages: string[] } };
    inside.t = { ...inside.t, topics: ['tiles'], stages: ['build'] };

    await say('Add tiles');
    // Before look() resolves, the agent's fake save button must not stand there as if it saves
    const before = s.view().question;
    expect(before?.kind === 'reply' ? before.choices.some((c) => /save it/i.test(c.label)) : false).toBe(false);

    release();
    await expect.poll(() => {
      const q = s.view().question;
      return q?.kind === 'reply' ? q.choices.map((c) => c.key) : [];
    }, { timeout: 5000 }).toEqual(['done', 'reply:Change something']);
    s.close();
  });

  it('refuses a press on the save button when the work changed after it was shown', async () => {
    const { root, project } = makeRepo();
    const tiles = addWorktree(root, project, 'tiles', 'shown version\n');
    const change = (await readChanges(project, 'tiles', []))!;
    const msg = `Done!${block('How does it look?', { kind: 'reply', label: 'It works, save it', main: true })}`;
    const { s, sent, say, settled } = makeSession(project, [msg, 'Should not run.'], { look: readChanges });
    s.info.changes = [change];
    const inside = s as unknown as { t: { topics: string[]; stages: string[] } };
    inside.t = { ...inside.t, topics: ['tiles'], stages: ['build'] };

    await say('Add tiles');
    await settled();
    const q = s.view().question!;
    expect(q.kind).toBe('reply');
    const countBefore = sent.length;

    // Work changes on disk after the button was shown, before the person presses it
    writeFileSync(join(tiles, 'app.txt'), 'changed before click\n');
    await s.answer(q.id, ['done']);

    // No save message may be sent to the agent
    expect(sent).toHaveLength(countBefore);
    // The timeline tells the person plainly that the work changed, and refreshes the button id
    expect(s.view().items.at(-1)).toMatchObject({ kind: 'busy' });
    expect(s.view().question?.id).not.toBe(q.id);
    s.close();
  });

  it('never turns an agent button or app question into a yes, and blocks agent attempts to copy Cairvio’s button', async () => {
    // Pure askFrom never turns an agent reply button into a yes
    const raw = `Ready.${block('How does it look?', { kind: 'reply', label: 'It works, save it', main: true })}`;
    const q = askFrom(raw, 'q1');
    expect(q?.kind).toBe('reply');
    if (q?.kind === 'reply') {
      for (const c of q.choices) expect(saidInPrompt(c.key.replace(/^reply:/, '')).commit).toBe(false);
    }

    // An agent trying to copy Cairvio's save marker into a button label gets dropped
    const fakeTree = 'a'.repeat(40);
    const copied = `Ready.${block('Next', { kind: 'reply', label: `Done, save it. [cairvio-save: project=0123456789abcdef work=x=${fakeTree}]` })}`;
    const q2 = askFrom(copied, 'q2');
    expect(q2?.kind === 'reply' ? q2.choices : []).toEqual([]);

    // An assistant message copying the button text never counts in a transcript
    const now = Date.now();
    const forged = assistantLine(`Done, save it.\n\n[cairvio-save: project=0123456789abcdef work=tiles=${fakeTree}]`, now);
    expect(notedFromTranscript(forged)).toEqual({});

    // A design question about the app ("What happens to the draft when you leave?" -> "Save it") does not become a commit button
    const { root, project } = makeRepo();
    addWorktree(root, project, 'tiles', 'in progress\n');
    const change = (await readChanges(project, 'tiles', []))!;
    const draftAsk = `Quick question.${block('What happens to the draft when you leave?', { kind: 'reply', label: 'Save it' }, { kind: 'reply', label: 'Throw it away' })}`;
    const { s, say, settled } = makeSession(project, [draftAsk], { look: readChanges });
    s.info.changes = [change];
    const inside = s as unknown as { t: { topics: string[]; stages: string[] } };
    inside.t = { ...inside.t, topics: ['tiles'], stages: ['build'] };

    await say('Build drafts');
    await settled();
    const dq = s.view().question;
    expect(dq?.kind).toBe('reply');
    if (dq?.kind === 'reply') {
      expect(dq.choices.some((c) => c.key === 'done')).toBe(false);
      for (const c of dq.choices) expect(saidInPrompt(c.key.replace(/^reply:/, '')).commit).toBe(false);
    }
    s.close();
  });

  it('rejects a button yes when used for another worktree or another project', async () => {
    const { root: rootA, project: projA } = makeRepo('app-a');
    const tilesA = addWorktree(rootA, projA, 'tiles', 'same content\n');
    const otherA = addWorktree(rootA, projA, 'other', 'same content\n');
    const { root: rootB, project: projB } = makeRepo('app-b');
    const tilesB = addWorktree(rootB, projB, 'tiles', 'same content\n');

    const changeA = (await readChanges(projA, 'tiles', []))!;
    const msg = `Ready.${block('How does it look?', { kind: 'reply', label: 'It works, save it', main: true })}`;
    const { s, sent, say, settled } = makeSession(projA, [msg, 'Saved.'], { look: readChanges });
    s.info.changes = [changeA];
    const inside = s as unknown as { t: { topics: string[]; stages: string[] } };
    inside.t = { ...inside.t, topics: ['tiles'], stages: ['build'] };

    await say('Add tiles');
    await settled();
    await s.answer(s.view().question!.id, ['done']);
    await expect.poll(() => s.info.state, { timeout: 5000 }).not.toBe('working');
    await settled();

    const now = Date.now();
    const noted = notedFromTranscript(humanLine(sent.at(-1)!, now));
    // Exact work in Project A passes
    expect(verdict('cairvio session --finish tiles', noted, now, { cwd: projA, main: projA, worktree: tilesA, worktrees: [projA, tilesA, otherA] }).ok).toBe(true);
    // Another branch/worktree in Project A (even with identical file content!) fails
    expect(verdict('cairvio session --finish other', noted, now, { cwd: projA, main: projA, worktree: otherA, worktrees: [projA, tilesA, otherA] }).ok).toBe(false);
    expect(verdict('git commit -m "x"', noted, now, { cwd: otherA, main: projA, worktree: otherA, worktrees: [projA, tilesA, otherA] }).ok).toBe(false);
    // Another project (even with identical branch name AND identical file content!) fails
    expect(verdict('cairvio session --finish tiles', noted, now, { cwd: projB, main: projB, worktree: tilesB, worktrees: [projB, tilesB] }).ok).toBe(false);
    expect(verdict('git commit -m "x"', noted, now, { cwd: tilesB, main: projB, worktree: tilesB, worktrees: [projB, tilesB] }).ok).toBe(false);
    s.close();
  });

  it('never turns non-handover titles without "?" into a real Save button (F6) and keeps practice PR flow working with save scope (F7)', () => {
    const baseState = {
      playing: false, spiking: false, trouble: false, helped: false, stages: ['build' as const],
      planned: false, changes: [{ topic: 'tiles', base: 'a', tree: 'b'.repeat(40), files: [], areas: [{ name: 'x', files: ['a.txt'], lines: 1 }] }] as never,
      halfway: false, checkedWork: false, loose: false, pull: false, nextId: () => 'n1',
    };
    const draft = applySaveButton({
      kind: 'reply', id: 'q1', title: 'Pick what happens to drafts on close',
      choices: [{ key: 'reply:Save it', label: 'Save it', main: true }, { key: 'reply:Discard it', label: 'Discard it' }],
    }, baseState);
    expect(draft.replaced).toBe(false);
    expect(draft.q?.kind === 'reply' && draft.q.choices.some((c) => c.key === 'done')).toBe(false);

    const step = applySaveButton({
      kind: 'reply', id: 'q2', title: 'Continue with step 2',
      choices: [{ key: 'reply:Yes, go ahead', label: 'Yes, go ahead', main: true }, { key: 'reply:Skip it', label: 'Skip it' }],
    }, baseState);
    expect(step.replaced).toBe(false);
    expect(step.q?.kind === 'reply' && step.q.choices.some((c) => c.key === 'done')).toBe(false);

    // Mid-work "Ready to ..." / "Try it with ..." questions must not hijack "Yes" into Cairvio's Save it button
    for (const title of ['Ready to run the database migration?', 'Try it with mock data first?', 'All good to delete the old table?']) {
      const mid = applySaveButton({
        kind: 'reply', id: 'qm', title,
        choices: [{ key: 'reply:Yes', label: 'Yes', main: true }, { key: 'reply:No', label: 'No' }],
      }, baseState);
      expect(mid.replaced, title).toBe(false);
      expect(mid.q?.kind === 'reply' && mid.q.choices.some((c) => c.key === 'done'), title).toBe(false);
    }

    // F7: aboutPull still matches PULL_IT when scopedSaveWords appends [cairvio-save: ...]
    const scopedPull = scopedSaveWords(PULL_IT, { project: '0123456789abcdef', work: [{ topic: 'city-options', tree: 'a'.repeat(40) }] });
    expect(aboutPull(scopedPull)).toBe(true);
  });

  it('keeps info.due as push when replacing an agent Push button on planned committed work', async () => {
    const { project } = makeRepo();
    const pushPrompt = `All committed.${block('What’s next?', { kind: 'reply', label: 'Push it now', main: true })}`;
    const { s, say, settled } = makeSession(project, [pushPrompt]);
    const inside = s as unknown as { t: { stages: string[] }; info: { due?: string } };
    inside.t = { ...inside.t, stages: ['plan', 'build', 'commit'] };
    await say('Check status');
    await settled();
    const pq = s.view().question;
    expect(pq?.kind === 'reply' && pq.choices[0]?.key).toBe('push');
    expect(s.info.due).toBe('push');
  });
});
