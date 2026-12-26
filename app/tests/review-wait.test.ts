import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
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
});
