import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { Session, type Tools } from '../src/engine/session';
import { applyLine, empty, typed, type Timeline } from '../src/engine/timeline';
import { tidiedIn, tidyFirst, verdict, type Known } from '../src/engine/verdict';
import { askFrom } from '../src/engine/ask';
import type { Changes, Effect, Question } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });
const effect = (before: number, after: number): Effect => ({ topic: 't', code: 'c', result: after > before ? 'tangled' : after < before ? 'simpler' : 'same', moved: before === after ? [] : [{ what: 'Very long functions', before, after, where: ['Option "picker"'] }], links: [], parts: [], usedBy: [] });
const ok = (name: string, state: 'ok' | 'failed' | 'advice' = 'ok') => ({ name, label: name, state });
const known = (more: Partial<Known> = {}): Known => ({ intent: [{ asked: 'a', does: 'a', state: 'same' }], checks: [ok('tests'), ok('untested')], passed: true, fresh: true, effects: [effect(1, 1)], measuring: false, timing: false, tidied: false, ...more });
const look = (more: Partial<Known>) => verdict(known(more)).lines.filter((l) => l.tone === 'look').map((l) => l.id);

describe('one answer about a change', () => {
  it('says yes only when everything that was measured is good', () => {
    expect(verdict(known())).toMatchObject({ state: 'good', look: 0 });
    expect(verdict(known({ intent: 'busy' })).state).toBe('busy');
    // busy with one thing doesn't hide that another is wrong
    expect(verdict(known({ intent: 'busy', effects: [effect(1, 2)] })).state).toBe('look');
  });

  it('never calls checks good that didn’t run, failed, stopped halfway or ran before the last edit', () => {
    const { checks: _none, ...without } = known();
    expect(verdict(without)).toMatchObject({ state: 'look' });
    expect(look({ checks: [ok('size', 'failed')], passed: false })).toEqual(['checks']);
    expect(look({ passed: false })).toEqual(['checks']);
    expect(look({ fresh: false })).toEqual(['checks']);
    expect(look({ intent: 'blind' })).toEqual(['asked']);
  });

  it('leaves out what nobody measured, and gives a warning of the phase without holding the work', () => {
    const { intent: _none, ...unread } = known({ effects: [] });
    expect(verdict(unread).lines.map((l) => l.id)).toEqual(['checks', 'tests']);
    expect(verdict(known({ checks: [ok('untested', 'advice')] }))).toMatchObject({ state: 'good' });
  });

  it('holds for code that got worse, a difference and an open mistake', () => {
    expect(look({ effects: [effect(1, 2)] })).toEqual(['shape']);
    expect(look({ intent: [{ asked: 'a', does: 'b', state: 'differs' }] })).toEqual(['asked']);
    const second = { by: 'codex' as const, state: 'read' as const, remarks: [{ what: 'x', why: 'y', weight: 'fix' as const }] };
    expect(look({ second })).toEqual(['second']);
    expect(look({ second: { ...second, sent: [0] } })).toEqual([]);
  });

  it('calls nothing good that was proven on older code', () => {
    const rounds = [{ result: 'ready' as const, findings: [] }] as unknown as NonNullable<Known['rounds']>;
    const tone = (more: Partial<Known>, id: string) => verdict(known(more)).lines.find((l) => l.id === id)?.tone;
    expect(tone({ rounds }, 'review')).toBe('good');
    expect(tone({ rounds, outdated: true }, 'review')).toBe('look');
    expect(verdict(known({ rounds, outdated: true })).state).toBe('look');
    // other eyes on the code as it is now make up for it, and what they find still counts
    const second = (remarks: unknown[]) => ({ by: 'codex', state: 'read', remarks }) as unknown as NonNullable<Known['second']>;
    expect(look({ rounds, outdated: true, second: second([]) })).toEqual([]);
    expect(look({ rounds, outdated: true, second: second([{ what: 'a', why: 'b', weight: 'fix' }]) })).toEqual(['second']);
    expect(look({ rounds, outdated: true, second: { ...second([]), state: 'failed' } })).toEqual(['review']);
    expect(tone({}, 'tests')).toBe('good');
    expect(tone({ fresh: false }, 'tests')).toBeUndefined();
  });

  it('knows its own message again in a saved session, and takes no words of the person for it', () => {
    const text = tidyFirst([effect(1, 2)]);
    expect(tidiedIn(text)).toEqual(['Very long functions: 1 to 2']);
    expect(text).toContain('"Option \\"picker\\""');
    expect(tidiedIn('Cairvio measured it')).toBeNull();
    expect(applyLine(empty(), { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null }, new Map()).items).toMatchObject([{ kind: 'back', facts: ['Very long functions: 1 to 2'] }]);
    expect(typed('hello')).toBe('hello');
  });
});

describe('a change that makes the code worse', () => {
  async function handedOver(asks: boolean) {
    const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-test-')), 'P'));
    const sent: SDKUserMessage[] = [];
    let reads = 0;
    const real = practice(0);
    const tools: Tools = {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, asks: () => asks,
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      weigh: async (_p, c) => ({ ...effect(1, 2), topic: c.topic, code: c.code ?? c.tree }),
      compare: async () => { reads++; return [{ asked: 'five', does: 'five', state: 'same' }]; },
    };
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, tools);
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(JSON.stringify(s.view().question)); }, { timeout: 30_000, interval: 10 });
    s.say('/work 1');
    await until('reply'); await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
    return { s, sent, reads: () => reads };
  }
  const own = (sent: SDKUserMessage[]) => sent.filter((m) => tidiedIn(String(m.message.content)));

  it('goes back once by itself, without a yes in it, before anyone reads the code back', async () => {
    const { s, sent, reads } = await handedOver(false);
    await vi.waitFor(() => { expect(s.view().verdict?.state).toBe('look'); expect(reads()).toBe(1); }, { timeout: 30_000 });
    expect(own(sent)).toHaveLength(1);
    expect(own(sent)[0]!.origin).toBeUndefined();
    expect(s.view().items.filter((it) => it.kind === 'back')).toHaveLength(1);
    expect(s.view().verdict!.lines.find((l) => l.id === 'shape')).toMatchObject({ tone: 'look', say: 'Your code got harder to follow, also after tidying up once' });
    expect(s.info.tidied).toBe(true);
    s.close();
  });

  it('stays with the person when they want to be asked before each step', async () => {
    const { s, sent } = await handedOver(true);
    for (let i = 0; i < 20 && !s.view().verdict; i++) { const q = s.view().question; if (q?.kind === 'allow') await s.answer(q.id, ['yes']); await new Promise((r) => setTimeout(r, 200)); }
    await vi.waitFor(() => { expect(s.view().verdict).toBeDefined(); }, { timeout: 30_000 });
    expect(own(sent)).toHaveLength(0);
    s.close();
  });
});

describe('proof belongs to the code it was about', () => {
  /** A session with one approved plan, whose folder holds the code in `tree`. */
  function working() {
    const now = { tree: 'one', late: '' as '' | 'code' | 'docs' };
    let looking = () => {};
    const tools: Tools = {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0),
      since: async () => ({ code: now.late === 'code', any: now.late !== '' }),
      look: async (_p, topic) => { looking(); return { topic, base: 'b', tree: now.tree, code: now.tree, areas: [{ name: 'a', files: [] }] } as unknown as Changes; },
    };
    const s = new Session({ id: 's', project: '/nowhere', title: 'T', state: 'quiet', stages: ['plan'], updated: 0 }, tools);
    const inside = s as unknown as { t: Timeline; handover: { prove: (before: Timeline) => Promise<void> } };
    inside.t = { ...inside.t, stages: ['plan', 'build'], topics: ['x'] };
    let n = 0;
    const ran = async (command: string, output: string) => {
      const before = inside.t, id = `c${++n}`, calls = new Map();
      let t = applyLine(before, { type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] }, parent_tool_use_id: null }, calls);
      t = applyLine(t, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: output }] }, parent_tool_use_id: null }, calls);
      inside.t = t;
      await inside.handover.prove(before);
    };
    const looked = () => { s.info.changes = [{ topic: 'x', base: 'b', tree: now.tree, code: now.tree, areas: [] } as unknown as Changes]; };
    const editOnLook = () => { looking = () => { now.tree = 'two'; inside.t = { ...inside.t, edits: inside.t.edits + 1, fresh: false, reviewed: false }; }; };
    return { s, now, ran, looked, editOnLook, light: () => s.view().verdict?.lines.find((l) => l.id === 'checks') };
  }

  it('makes repairing the main button while a check fails, and gives the old one back once it passes', async () => {
    const { s, now, ran, looked } = working();
    const inside = s as unknown as { closing: Question | null; agreed: string };
    const buttons = () => { const q = s.view().question; return q?.kind === 'reply' ? q.choices.map((c) => `${c.label}${c.main ? ' *' : ''}`) : []; };
    looked();
    inside.closing = askFrom('It is built. Say "done" and I commit it.', 'q1');
    s.info.heeded = [];
    await ran('npm run gate', 'ok   tests (3.1s)\nFAIL network\n\ngate failed');
    expect(buttons()).toEqual(['Done, commit it', 'Repair it *']);
    const said: string[] = [];
    s.say = (text) => { said.push(text); };
    await s.answer('q1', ['repair']);
    expect(said[0]).toMatch(/^A check fails: .+\. Repair that in the code, and run the checks again\.$/);
    now.tree = 'two';
    looked();
    await ran('npm run gate', 'ok   tests (3.1s)\nok   network\n\ngate passed');
    expect(buttons()).toEqual(['Done, commit it *']);
    s.close();
  });

  it('ties a failed run to no code either when an edit came in meanwhile', async () => {
    const { s, ran, editOnLook } = working();
    editOnLook();
    await ran('npm run gate', 'ok   tests (3.1s)\nFAIL layers\n\ngate failed');
    expect(s.info.proven?.checks).toBeUndefined();
  });

  it('doesn’t call an edit checked that came in while it looked at the folder', async () => {
    const { s, ran, looked, light, editOnLook } = working();
    editOnLook();
    await ran('npm run gate', 'ok   layers (0.2s)\nok   tests (3.1s)\n\ngate passed');
    looked();
    expect(s.info.proven?.checks).toBeUndefined();
    expect(light()?.say).toBe('It changed after the last check');
    s.close();
  });

  it('counts checks and a review for no code when someone else wrote a file while it looked', async () => {
    const { s, now, ran, looked, light } = working();
    const review = async () => { await ran('node workflow/tools/review.mjs --run', `Review ready. Repairs used: 0/2.\n${JSON.stringify({ findings: [] })}`); looked(); return s.info.proven?.review; };
    expect(await review()).toBe('one');
    now.late = 'docs';
    expect(await review()).toBe('one');
    now.late = 'code';
    expect(await review()).toBe('went on');
    expect((s as unknown as { work: { outdated: boolean } }).work.outdated).toBe(true);
    await ran('npm run gate', 'ok   layers (0.2s)\nok   tests (3.1s)\n\ngate passed');
    looked();
    expect(light()?.say).toBe('It changed after the last check');
    s.close();
  });

  it('sees a change a command made after the checks passed', async () => {
    const { now, ran, looked, light } = working();
    await ran('npm run gate', 'ok   layers (0.2s)\nok   tests (3.1s)\n\ngate passed');
    looked();
    const first = light();
    await ran("sed -i 's/a/b/' src/a.ts", '');
    now.tree = 'two';
    looked();
    expect([first?.tone, light()?.say]).toEqual(['good', 'It changed after the last check']);
  });
});

describe('the tests to watch', () => {
  const tests = [{ name: 'a', page: '/', steps: [{ do: 'see' as const, on: 'x', say: 'x' }] }];
  const session = (tries: Tools['tries']) => {
    const s = new Session({ id: 's', project: '/nowhere', title: 'T', state: 'quiet', stages: [], updated: 0, changes: [{ topic: 'x', base: 'b', tree: 't', code: 'c', areas: [] } as unknown as Changes] }, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0), ...(tries ? { tries } : {}) });
    const inside = s as unknown as { t: Timeline; handed: boolean; closing: unknown; runs: { propose: () => Promise<void> } };
    inside.t = { ...inside.t, stages: ['plan'], app: { url: 'http://127.0.0.1:1/', turn: 1 } };
    inside.handed = true; inside.closing = { kind: 'reply', title: 'Good?', choices: [{ key: 'done' }] };
    return { s, propose: () => inside.runs.propose() };
  };

  it.each([['nothing to watch', async () => []], ['a reading that failed', async () => { throw Error('no'); }]])('asks once about the same code: %s', async (_name, answer) => {
    const asked = vi.fn(answer);
    const { propose } = session(asked);
    await propose(); await propose(); await propose();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('keeps what went wrong when a new try is stopped halfway', async () => {
    const { s, propose } = session(async () => tests);
    await propose();
    s.tried('c', 0, { state: 'bad', steps: 1, why: 'gone' });
    s.tried('c', 0, { state: 'stuck', steps: 0, why: 'You stopped it.' });
    expect(s.test(0)?.test.run?.state).toBe('bad');
    s.tried('c', 0, { state: 'good', steps: 1 });
    expect(s.test(0)?.test.run?.state).toBe('good');
  });
});

describe('answers that take a while', () => {
  const change = { topic: 'x', base: 'b', tree: 'one', code: 'one', areas: [{ name: 'a', files: [] }] } as unknown as Changes;
  type Inside = { t: Timeline; closing: unknown; handed: boolean; heeds: { typing: string }; send: (text: string) => void; handover: { judge: () => Promise<void> } };
  function waiting(more: Partial<Tools>) {
    const s = new Session({ id: 's', project: '/nowhere', title: 'T', state: 'needs-you', stages: [], updated: 0, changes: [change] }, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0), ...more });
    const inside = s as unknown as Inside, sent: string[] = [];
    inside.send = (text) => { sent.push(text); };
    inside.t = { ...inside.t, topics: ['x'], stages: ['plan', 'build', 'check'], fresh: true, items: [{ id: 'c', kind: 'checks', checks: [ok('tests')] }] as Timeline['items'] };
    inside.closing = { kind: 'reply', id: 'q', title: 'ok?', choices: [] };
    return { s, inside, sent };
  }

  it('doesn’t say yes to looser rules for somebody who meanwhile put them back', async () => {
    const free: (() => void)[] = [];
    const reach = { of: async () => ({ hosts: [], data: [], rules: [] }), type: async () => {}, yes: () => {}, loose: () => new Promise<never[]>((r) => free.push(() => r([]))) } as unknown as NonNullable<Tools['reach']>;
    const { s, inside, sent } = waiting({ reach });
    s.info.reach = { key: 'one', hosts: [], data: [], rules: [{ id: 'r', say: 'x' }] } as unknown as NonNullable<typeof s.info.reach>;
    inside.heeds.typing = 'typing';
    const { id } = s.question!;
    const all = [s.answer(id, ['done']), s.answer(id, ['done']), s.answer(id, ['out'])];
    free.forEach((f) => f());
    await Promise.all(all);
    expect(s.info.heeded).toEqual([expect.stringMatching(/ out$/)]);
    expect(sent).toHaveLength(1);
  });

  it('is never good before the work was compared with the request', async () => {
    const { s, inside } = waiting({ compare: async () => [], weigh: async () => null, promises: { spec: async () => '', read: () => new Promise(() => {}) } as unknown as NonNullable<Tools['promises']> });
    const asked = () => s.view().verdict?.lines.find((l) => l.id === 'asked');
    expect(asked()).toMatchObject({ tone: 'look', say: 'Nobody compared it with your request yet' });
    inside.handed = true;
    void inside.handover.judge();
    await vi.waitFor(() => { expect(s.view().promised?.now).toBe('finding'); });
    expect(asked()?.tone).toBe('busy');
    // closed now, it starts again after opening
    expect(s.info.reading).toBe(true);
    s.close();
  });

  it('measures the newest work to its end before reading it back, also when an older measurement ends first', async () => {
    const free: Record<string, () => void> = {}, read: string[] = [];
    const { s, inside } = waiting({ weigh: (_p, c) => new Promise((r) => { free[c.code!] = () => r(null); }), compare: async (_p, c) => { read.push(c.code!); return []; } });
    inside.handed = true;
    const older = inside.handover.judge();
    s.info.changes = [{ ...change, tree: 'two', code: 'two' }];
    const newer = inside.handover.judge();
    free['one']!();
    await older;
    expect(read).toEqual([]);
    expect(s.view().verdict?.lines.find((l) => l.id === 'asked')?.tone).toBe('busy');
    free['two']!();
    await newer;
    await vi.waitFor(() => { expect(read).toEqual(['two']); });
    s.close();
  });
});
