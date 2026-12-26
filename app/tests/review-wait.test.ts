import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
import { noticeFor } from '../src/engine/notice';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { Reviewers } from '../src/engine/reviewer';
import { Session, type Tools } from '../src/engine/session';
import { finished, settleClosed } from '../src/engine/shut';
import type { Project, Remark, SessionInfo } from '../src/shared/types';

Object.assign(globalThis, { window: { cairvio: {} } });
const { Sidebar } = await import('../src/renderer/Sidebar');
const { note } = await import('../src/renderer/sight');

vi.setConfig({ testTimeout: 30_000 });

const temps: string[] = [];
const opened: Session[] = [];
const temp = () => { const d = mkdtempSync(join(tmpdir(), 'cairvio-review-wait-')); temps.push(d); return d; };
afterEach(() => {
  while (opened.length) opened.pop()!.close();
  while (temps.length) { try { rmSync(temps.pop()!, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 }); } catch { /* Windows lock */ } }
});

const hasSave = (s: Session) => {
  const q = s.view().question;
  return q?.kind === 'reply' && q.choices.some((c) => c.key === 'done' || c.key === 'commit-push');
};

async function startHandover(secondTool: NonNullable<Tools['second']>, extra: Partial<Tools> = {}) {
  const project = practiceProject(join(temp(), 'P'));
  const real = practice(0);
  const statesSeen: { state: SessionInfo['state']; save: boolean; reading: boolean }[] = [];
  const tools: Tools = {
    history: async () => [],
    signIn: practiceSignIn,
    changed: (sess) => {
      const reading = sess.view().items.some((it) => it.kind === 'second' && it.state === 'reading');
      statesSeen.push({ state: sess.info.state, save: hasSave(sess), reading });
    },
    look: readChanges,
    notes: join(temp(), 'cairvio-pointed'),
    query: ({ prompt, options }) => real({ prompt: prompt as AsyncIterable<SDKUserMessage>, ...(options ? { options } : {}) }),
    second: secondTool,
    ...extra,
  };
  const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, tools);
  opened.push(s);
  const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(JSON.stringify(s.view().question)); }, { timeout: 20_000, interval: 10 });
  s.say('/work 1');
  await until('reply');
  await s.answer(s.view().question!.id, ['yes']);
  await until('allow');
  await s.answer(s.view().question!.id, ['yes']);
  return { s, statesSeen };
}

describe('Save it and Needs you wait for a second reviewer', () => {
  it('hides both "Save it" and "Needs you" while the automatic second review is running, and shows them when done', async () => {
    let finish!: (r: Remark[]) => void;
    const { s, statesSeen } = await startHandover({
      by: () => ({ agent: 'codex' }),
      look: () => new Promise((r) => { finish = r; }),
    });

    await vi.waitFor(() => {
      expect(s.view().items.some((it) => it.kind === 'second' && it.state === 'reading')).toBe(true);
    }, { timeout: 20_000, interval: 10 });

    // Neither "Save it" nor "Needs you" may show while Codex is looking
    expect(hasSave(s)).toBe(false);
    expect(s.info.state).not.toBe('needs-you');
    expect(statesSeen.some((x) => x.reading && (x.state === 'needs-you' || x.save))).toBe(false);

    finish([]);
    await vi.waitFor(() => {
      expect(s.info.state).toBe('needs-you');
      expect(hasSave(s)).toBe(true);
    }, { timeout: 20_000, interval: 10 });
  });

  it('hides both "Save it" and "Needs you" during a manual secondLook(), and restores them when done', async () => {
    let finish!: (r: Remark[]) => void;
    const { s } = await startHandover({
      // full initially so automatic review skips, allowing manual secondLook()
      by: () => ({ agent: 'codex', full: { agent: 'codex', until: 1 } }),
      look: () => new Promise((r) => { finish = r; }),
    });

    await vi.waitFor(() => {
      expect(s.info.state).toBe('needs-you');
      expect(hasSave(s)).toBe(true);
    }, { timeout: 20_000, interval: 10 });

    const run = s.secondLook();
    expect(s.view().items.some((it) => it.kind === 'second' && it.state === 'reading')).toBe(true);
    expect(hasSave(s)).toBe(false);
    expect(s.info.state).not.toBe('needs-you');

    finish([]);
    await run;
    expect(s.info.state).toBe('needs-you');
    expect(hasSave(s)).toBe(true);
  });

  it('shows "Save it" and "Needs you" when the second reviewer fails, and says that it failed', async () => {
    let fail!: (e: Error) => void;
    const { s } = await startHandover({
      by: () => ({ agent: 'codex' }),
      look: () => new Promise((_, rej) => { fail = rej; }),
    });

    await vi.waitFor(() => {
      expect(s.view().items.some((it) => it.kind === 'second' && it.state === 'reading')).toBe(true);
    }, { timeout: 20_000, interval: 10 });
    expect(hasSave(s)).toBe(false);
    expect(s.info.state).not.toBe('needs-you');

    fail(new Error('Codex crashed'));
    await vi.waitFor(() => {
      expect(s.info.state).toBe('needs-you');
      expect(hasSave(s)).toBe(true);
    }, { timeout: 20_000, interval: 10 });

    const v = s.view();
    expect(v.verdict?.lines.find((l) => l.id === 'second')?.say).toMatch(/codex/i);
    expect(v.question?.kind === 'reply' ? v.question.title : '').toMatch(/codex/i);
  });

  it('shows "Save it" and "Needs you" when stopped during a second review, and says it stopped', async () => {
    let seenSignal: AbortSignal | undefined;
    const { s } = await startHandover({
      by: () => ({ agent: 'codex' }),
      look: (_p, _c, _a, _by, { signal }) => { seenSignal = signal; return new Promise(() => {}); },
    });

    await vi.waitFor(() => {
      expect(s.view().items.some((it) => it.kind === 'second' && it.state === 'reading')).toBe(true);
    }, { timeout: 20_000, interval: 10 });
    expect(hasSave(s)).toBe(false);
    expect(s.info.state).not.toBe('needs-you');

    await s.stop();
    expect(seenSignal?.aborted).toBe(true);
    expect(s.info.state).toBe('needs-you');
    expect(hasSave(s)).toBe(true);
    const v = s.view();
    expect(v.verdict?.lines.find((l) => l.id === 'second')?.say).toMatch(/stopped/i);
    expect(v.question?.kind === 'reply' ? v.question.title : '').toMatch(/stopped/i);
  });

  it('never stays hidden forever when a second reviewer hangs without answering', async () => {
    let seenSignal: AbortSignal | undefined;
    const { s } = await startHandover({
      by: () => ({ agent: 'codex' }),
      look: (_p, _c, _a, _by, { signal }) => { seenSignal = signal; return new Promise(() => {}); },
      timeoutMs: 80,
    } as NonNullable<Tools['second']>);

    await vi.waitFor(() => {
      expect(s.info.state).toBe('needs-you');
      expect(hasSave(s)).toBe(true);
    }, { timeout: 20_000, interval: 10 });

    expect(seenSignal?.aborted).toBe(true);
    const v = s.view();
    expect(v.verdict?.lines.find((l) => l.id === 'second')?.say).toMatch(/codex/i);
    expect(v.question?.kind === 'reply' ? v.question.title : '').toMatch(/codex/i);
  });

  it('refuses a forged "done" answer while the second reviewer is still looking', async () => {
    let finish!: (r: Remark[]) => void;
    const sent: SDKUserMessage[] = [];
    const real = practice(0);
    const { s } = await startHandover(
      { by: () => ({ agent: 'codex' }), look: () => new Promise((r) => { finish = r; }) },
      { query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }) },
    );

    await vi.waitFor(() => {
      expect(s.view().items.some((it) => it.kind === 'second' && it.state === 'reading')).toBe(true);
    }, { timeout: 20_000, interval: 10 });

    const before = sent.length;
    const q = s.view().question;
    if (q) await s.answer(q.id, ['done']);
    expect(sent).toHaveLength(before);
    expect(s.info.state).not.toBe('needs-you');

    finish([]);
    await vi.waitFor(() => {
      expect(s.info.state).toBe('needs-you');
      expect(hasSave(s)).toBe(true);
    }, { timeout: 20_000, interval: 10 });
  });

  it('shows a reviewing session under Working (never Needs you), and restores Needs you after restart', () => {
    const project: Project = { path: '/p/app', name: 'App', cairvio: true };
    const info: SessionInfo = { id: 'r1', project: project.path, title: 'Review task', state: 'quiet', reviewing: true, stages: ['plan', 'build', 'check'], updated: 0 };
    expect(note(info)).toBe('Reviewing');
    expect(finished(info)).toBe(false);
    const nothing = () => undefined;
    const html = renderToStaticMarkup(createElement(Sidebar, {
      projects: [project], project, unmade: [], linked: [], whole: false, under: {}, onWhole: nothing, sessions: [info], openId: null, place: 'board', onStart: nothing, onLinked: nothing, onProject: nothing, onAdd: nothing, onOpen: nothing, onPage: nothing, onShut: nothing, onPlace: nothing, onFind: nothing, onThrow: nothing, binned: 0, onBin: nothing,
    }));
    expect(html).toContain('Working');
    expect(html).toContain('Reviewing');
    expect(html).not.toContain('Needs you');
    expect(html).not.toContain('Earlier');

    const restored = { ...info };
    settleClosed(restored);
    expect(restored.reviewing).toBeUndefined();
    expect(restored.state).toBe('needs-you');

    const reopened = new Session({ ...info }, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0) });
    opened.push(reopened);
    expect(reopened.info.reviewing).toBeUndefined();
    expect(reopened.info.state).toBe('needs-you');
  });

  it('keeps automatic second review active on replaced agent save buttons (F8), clears stale wait on send (F10), and suppresses false quiet notices while reviewing (F12)', async () => {
    // F12: entering second review never fires "It's done, and nothing waits for you."
    expect(noticeFor('working', { state: 'quiet', title: 'Task', reviewing: true } as SessionInfo, null)).toBeNull();
    expect(noticeFor('working', { state: 'quiet', title: 'Task' }, null)).toEqual({ title: 'Task', body: 'It’s done, and nothing waits for you.' });

    // F8: replacing an agent's "It works, save it" button keeps handsOver=true so automatic second review still runs
    const project = practiceProject(join(temp(), 'F8'));
    const real = practice(0);
    let finishLook!: (r: Remark[]) => void;
    let lookCalls = 0;
    const actionsHandover = 'The routes are ready.\n```cairvio-actions\n{"title":"How does it look?","actions":[{"kind":"reply","label":"It works, save it","main":true}]}\n```';
    let turned = false;
    const s = new Session(
      { id: 'f8', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 },
      {
        history: async () => [],
        signIn: practiceSignIn,
        changed: () => {},
        look: readChanges,
        notes: join(temp(), 'cairvio-pointed'),
        query: ({ prompt, options }) => Object.assign((async function* () {
          for await (const m of real({ prompt: prompt as AsyncIterable<SDKUserMessage>, ...(options ? { options } : {}) })) {
            if (!turned && m.type === 'assistant' && m.message.content.some((b) => b.type === 'text' && b.text.includes('say "done"'))) {
              turned = true;
              yield { ...m, message: { ...m.message, content: [{ type: 'text', text: actionsHandover }] } } as never;
            } else yield m;
          }
        })(), { interrupt: async () => undefined }),
        second: {
          by: () => ({ agent: 'codex' }),
          look: () => { lookCalls++; return new Promise((r) => { finishLook = r; }); },
        },
      },
    );
    opened.push(s);
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(JSON.stringify(s.view().question)); }, { timeout: 20_000, interval: 10 });
    s.say('/work 1');
    await until('reply');
    await s.answer(s.view().question!.id, ['yes']);
    await until('allow');
    await s.answer(s.view().question!.id, ['yes']);

    await vi.waitFor(() => expect(lookCalls).toBe(1), { timeout: 20_000, interval: 10 });
    expect(hasSave(s)).toBe(false);
    expect(s.info.state).not.toBe('needs-you');
    finishLook([]);
    await vi.waitFor(() => { expect(s.info.state).toBe('needs-you'); expect(hasSave(s)).toBe(true); }, { timeout: 20_000, interval: 10 });

    // F10: sending a new message while weigh() is still in flight clears awaitingSecond so a later turn is never stuck under Reviewing
    let releaseWeigh!: () => void;
    const s10 = await startHandover(
      { by: () => ({ agent: 'codex' }), look: async () => [] },
      { weigh: () => new Promise((r) => { releaseWeigh = () => r(null); }) },
    );
    await vi.waitFor(() => expect((s10.s as unknown as { handover: { awaitingSecond: boolean } }).handover.awaitingSecond).toBe(true), { timeout: 20_000, interval: 10 });
    s10.s.say('save it');
    expect((s10.s as unknown as { handover: { awaitingSecond: boolean } }).handover.awaitingSecond).toBe(false);
    releaseWeigh();
  });

  it('avoids cold-cache Needs you flashes (F9) and skips waiting on single-agent installs (F11)', async () => {
    let resolvePick!: (v: undefined) => void;
    const revBoth = new Reviewers({
      picked: () => new Promise((r) => { resolvePick = r; }),
      here: () => ['claude', 'codex'],
      codexFull: async () => null,
      changed: () => {},
    });
    // Cold cache with codex installed: mayLook is true immediately (prevents Needs you flash while settings load)
    expect((revBoth as unknown as { mayLook: (p: string, b: 'claude') => boolean }).mayLook('/p', 'claude')).toBe(true);
    resolvePick(undefined);
    await vi.waitFor(() => expect(revBoth.of('/p', 'claude')).toEqual({ agent: 'codex' }));
    expect((revBoth as unknown as { mayLook: (p: string, b: 'claude') => boolean }).mayLook('/p', 'claude')).toBe(true);

    // Single-agent install (only claude, no picked reviewer): once loaded, mayLook is false so handover never pauses 3s under Reviewing
    const revSolo = new Reviewers({
      picked: async () => undefined,
      here: () => ['claude'],
      codexFull: async () => null,
      changed: () => {},
    });
    expect((revSolo as unknown as { mayLook: (p: string, b: 'claude') => boolean }).mayLook('/p', 'claude')).toBe(true);
    await vi.waitFor(() => expect((revSolo as unknown as { mayLook: (p: string, b: 'claude') => boolean }).mayLook('/p', 'claude')).toBe(false));

    // End-to-end single-agent handover with mayLook: () => false never enters reviewing or waits 3s in startLook
    let everReviewed = false, everCombing = false;
    const { s: sSolo } = await startHandover(
      { by: () => null, mayLook: () => false, look: async () => [] },
      { changed: (sess) => { if (sess.info.reviewing) everReviewed = true; if ((sess as unknown as { looks: { combing: boolean } }).looks.combing) everCombing = true; } },
    );
    await vi.waitFor(() => { expect(sSolo.info.state).toBe('needs-you'); expect(hasSave(sSolo)).toBe(true); }, { timeout: 20_000, interval: 10 });
    expect(everReviewed).toBe(false);
    expect(everCombing).toBe(false);
    expect(sSolo.info.reviewing).toBeUndefined();
  });
});
