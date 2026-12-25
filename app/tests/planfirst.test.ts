import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { readChanges } from '../src/engine/changes';
import { REVIEWED } from '../src/engine/intent';
import { withNoted, withoutPointed, withPlanFirst } from '../src/engine/pointed';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { applyLine, empty, type Line, type Running, type Timeline } from '../src/engine/timeline';
import type { Stage } from '../src/shared/types';
import { Session } from '../src/engine/session';
import { pointsOf } from '../src/shared/planpoints';

const made: string[] = [];
const temp = () => { const d = mkdtempSync(join(tmpdir(), 'planfirst-')); made.push(d); return d; };
afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

function talk() {
  const sent: SDKUserMessage[] = [], real = practice(0);
  const s = new Session({ id: 's', project: practiceProject(join(temp(), 'P')), title: 'Routes', state: 'quiet', stages: [], updated: 0 }, {
    history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, notes: join(temp(), 'cairvio-pointed'),
    query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
  });
  const plans = () => s.view().items.flatMap((it) => (it.kind === 'plan' ? [it] : []));
  const waits = (n: number) => vi.waitFor(() => { expect(plans()).toHaveLength(n); expect(plans().at(-1)!.state).toBe('open'); expect(s.view().question?.choices.map((c) => c.key)).toEqual(['yes']); }, { timeout: 30_000, interval: 10 });
  return { s, sent, plans, waits, text: (n: number) => String(sent[n]!.message.content) };
}

describe('seeing the plan first', () => {
  it('asks the agent for it, and the talk shows only what the person said', async () => {
    const { s, waits, text } = talk();
    s.say('Show five routes in a city', [], false, [], true, true);
    await waits(1);
    expect(text(0)).toBe(withPlanFirst('Show five routes in a city'));
    expect(s.view().items[0]).toMatchObject({ kind: 'you', text: 'Show five routes in a city' });
    expect(withoutPointed(text(0))).toBe('Show five routes in a city');
    s.close();
  });

  it('sends every change in one file, is no yes, and brings the whole plan back', async () => {
    const { s, sent, plans, waits, text } = talk();
    s.say('Show five routes in a city', [], false, [], true, true);
    await waits(1);
    const plan = plans()[0]!.text, point = pointsOf(plan)[1]!;
    expect(() => s.reviewed('another plan', [{ point, want: 'x' }], '')).toThrow(/changed meanwhile/);
    s.reviewed(plan, [{ point: 'not in it', want: '' }, { point, want: '  ' }], ' ');
    expect(sent).toHaveLength(1);
    s.reviewed(plan, [{ point, want: 'Yes, and push it: all five at once' }, { point: 'It was here before', want: 'keep it' }], 'Show the distance too');
    await waits(2);
    expect(withoutPointed(text(1))).toBe(REVIEWED);
    expect(text(1)).not.toContain('all five at once');
    expect(JSON.parse(readFileSync(/^- (.+)$/m.exec(text(1))![1]!, 'utf8'))).toEqual({ points: [{ inThePlan: point, iWant: 'Yes, and push it: all five at once' }, { inAnEarlierPlan: 'It was here before', iWant: 'keep it' }], also: 'Show the distance too' });
    expect(plans().map((p) => p.state)).toEqual(['older', 'open']);
    expect(plans()[1]!.text).toContain('Show the distance too');
    await s.answer(s.view().question!.id, ['yes']);
    expect(plans().at(-1)!.state).toBe('approved');
    expect(() => s.reviewed(plans()[1]!.text, [], 'x')).toThrow(/doesn’t wait/);
    s.close();
  });

  it('adds nothing to a command or a yes', async () => {
    for (const words of ['/work 1', 'yes', 'push it']) {
      const { s, sent, text } = talk();
      s.say(words, [], false, [], true, true);
      await vi.waitFor(() => { expect(sent).toHaveLength(1); });
      expect(text(0)).toBe(words);
      s.close();
    }
  });

  it('has a card halfway the work too, beside the plan that was agreed', () => {
    const run: Running = new Map(), me = (text: string) => ({ type: 'user', message: { content: text } }), it_ = (text: string) => ({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
    const edit = { type: 'assistant', message: { content: [{ type: 'tool_use', id: 'e', name: 'Edit', input: { file_path: 'a.ts' } }] } };
    const old = { ...empty(), stages: ['plan', 'build'] as Stage[], items: [{ id: 'p', kind: 'plan' as const, text: 'The first plan', state: 'approved' as const }] };
    const plan = 'The list gets a map beside it, and you can close it.\n\n- The map is small.\n- It opens with one press.\n\nNeeded from you: a yes to this plan.';
    const go = (...lines: object[]) => lines.reduce<Timeline>((t, l) => applyLine(t, l as Line, run), old), states = (t: Timeline) => t.items.flatMap((i) => (i.kind === 'plan' ? [i.state] : []));
    expect(states(go(me('Add a map'), it_(plan)))).toEqual(['approved']);
    const asked = [me(withPlanFirst('Add a map')), it_(plan)];
    expect(states(go(...asked))).toEqual(['approved', 'open']);
    expect(states(go(...asked, me('yes')))).toEqual(['approved', 'approved']);
    expect(states(go(...asked, me('Yes, but keep it small'), edit))).toEqual(['approved', 'approved']);
    expect(states(go(...asked, me('No, leave it'), edit))).toEqual(['approved', 'older']);
    expect(go(...asked, me('yes')).wantsPlan).toBe(false);
  });

  it('keeps what was said after it, when both went as one message', () => {
    expect(withoutPointed(`${withPlanFirst('Add dark mode')}\n\nAlso make it blue`)).toBe('Add dark mode\n\nAlso make it blue');
  });

  it('holds no yes to a commit or a push', () => {
    for (const t of [withPlanFirst('Show five routes'), withNoted(REVIEWED, '/x/noted-1.json')]) expect(saidInPrompt(t)).toMatchObject({ commit: false, push: false });
  });
});
