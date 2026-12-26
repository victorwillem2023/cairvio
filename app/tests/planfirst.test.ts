import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { readChanges } from '../src/engine/changes';
import { REVIEWED } from '../src/engine/intent';
import { withNoted, withoutPointed, withPlanFirst } from '../src/engine/pointed';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { applyLine, empty, type Line, type Running, type Timeline } from '../src/engine/timeline';
import type { Stage } from '../src/shared/types';
import type { Desk } from '../src/engine/desk';
import { Session } from '../src/engine/session';
import { stepFor } from '../src/engine/steps';
import { Work } from '../src/engine/work';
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
    // the talk shows the person's own words, also when it is read back later
    const mine = `I went through the plan, and want this differently:\n“${point}”: Yes, and push it: all five at once\n“It was here before”: keep it\nShow the distance too`;
    expect(s.view().items.findLast((it) => it.kind === 'you')).toMatchObject({ text: REVIEWED, shown: mine });
    const back = applyLine(empty(), { type: 'user', message: { content: text(1) } } as Line, new Map());
    expect(back.items[0]).toMatchObject({ text: REVIEWED, shown: mine });
    const left = join(dirname(/^- (.+)$/m.exec(text(1))![1]!), 'agreed-plan.md');
    expect(existsSync(left)).toBe(false);
    expect(text(1)).not.toContain('all five at once');
    expect(JSON.parse(readFileSync(/^- (.+)$/m.exec(text(1))![1]!, 'utf8'))).toEqual({ points: [{ inThePlan: point, iWant: 'Yes, and push it: all five at once' }, { inAnEarlierPlan: 'It was here before', iWant: 'keep it' }], also: 'Show the distance too' });
    expect(plans().map((p) => p.state)).toEqual(['older', 'open']);
    expect(plans()[1]!.text).toContain('Show the distance too');
    await s.answer(s.view().question!.id, ['yes']);
    expect(plans().at(-1)!.state).toBe('approved');
    // the reviewer finds the plan that got the yes, and not the one before it
    await vi.waitFor(() => { expect(readFileSync(left, 'utf8')).toBe(plans().at(-1)!.text); });
    expect(() => s.reviewed(plans()[1]!.text, [], 'x')).toThrow(/doesn’t wait/);
    s.close();
  });

  it('gives the reviewer only what was agreed since the last commit', () => {
    const plan = (text: string, state: 'approved' | 'open' | 'older') => ({ id: text, kind: 'plan' as const, text, state }), saved = { id: 'c', kind: 'stage' as const, stage: 'commit' as const };
    const agreed = (items: Timeline['items'], swaps?: { point: string; to: string; at: number }[]) => new Work({ info: { ...(swaps ? { swaps } : {}) }, t: { ...empty(), items } } as unknown as Desk).agreed;
    expect(agreed([plan('a', 'approved'), saved])).toBe('');
    expect(agreed([plan('a', 'approved'), saved, plan('b', 'older'), plan('c', 'approved'), plan('d', 'open')])).toBe('c');
    expect(agreed([plan('a', 'approved')], [{ point: 'blue', to: 'green', at: 1 }])).toBe('a\n\nChanged later by the person:\n- Instead of "blue": green');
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

  it('says what it can’t show when a small change was made in the project itself, and lets the person look', async () => {
    const plan = 'The title gets blue.\n\n- The title is blue on every page.\n- The rest stays as it is.\n\nNeeded from you: a yes to this plan.';
    const line = (content: object[]) => ({ type: 'assistant', message: { content }, parent_tool_use_id: null, uuid: Math.random().toString() }), over = { type: 'result', subtype: 'success', is_error: false };
    const s = new Session({ id: 's', project: practiceProject(join(temp(), 'P')), title: 'Blue', state: 'quiet', stages: [], updated: 0 }, {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, notes: join(temp(), 'cairvio-pointed'),
      promises: { spec: async () => '', read: async () => [{ id: 'p1', say: 'The title is blue' }], also: async () => [] },
      query: ({ prompt }) => Object.assign((async function* () {
        let n = 0;
        for await (const _ of prompt as AsyncIterable<SDKUserMessage>) {
          if (!n++) yield line([{ type: 'text', text: plan }]); else { yield line([{ type: 'tool_use', id: 'e1', name: 'Edit', input: { file_path: 'a.css', old_string: 'a', new_string: 'b' } }]); yield { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'e1', content: 'ok' }] }, parent_tool_use_id: null }; yield line([{ type: 'text', text: 'The title is blue now.' }]); }
          yield over;
        }
      })(), { close() {}, interrupt: async () => {} }) as never,
    });
    s.say('Make the title blue', [], false, [], true, true);
    await vi.waitFor(() => { expect(s.view().promised?.rows).toHaveLength(1); });
    expect(s.view().promised!.rows[0]!.stage).toBe('planned');
    s.say('yes', [], false, [], true);
    await vi.waitFor(() => { expect(s.view().promised!.rows[0]).toMatchObject({ stage: 'built', says: expect.stringMatching(/made in the project itself/) }); });
    s.looked(s.view().promised!.rows[0]!.id);
    expect(s.view().promised!.rows[0]).toMatchObject({ stage: 'settled', mine: true });
    s.close();
  });

  it('leaves the words of Claude’s own program about signing in out of the talk', () => {
    const says = (model: string) => applyLine(empty(), { type: 'assistant', message: { model, content: [{ type: 'text', text: 'Not logged in · Please run /login' }] } } as Line, new Map()).items.length;
    expect([says('<synthetic>'), says('claude-opus-5-6')]).toEqual([0, 1]);
  });

  it('keeps what was said after it, when both went as one message', () => {
    expect(withoutPointed(`${withPlanFirst('Add dark mode')}\n\nAlso make it blue`)).toBe('Add dark mode\n\nAlso make it blue');
  });

  it('holds no yes to a commit or a push', () => {
    for (const t of [withPlanFirst('Show five routes'), withNoted(REVIEWED, '/x/noted-1.json')]) expect(saidInPrompt(t)).toMatchObject({ commit: false, push: false });
  });
});

it('names a picture that a tool gave, and not the file Claude Code keeps it in', () => {
  expect(stepFor('', 'Read', { file_path: 'C:\\x\\tool-results\\mcp-cairvio-blob-1798274558074-hkv9fb.png' }).label).toBe('What a tool gave it');
  expect(stepFor('', 'Read', { file_path: '/x/mcp-server.ts' }).label).toContain('mcp-server');
});
