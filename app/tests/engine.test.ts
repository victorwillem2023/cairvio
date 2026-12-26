import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { askFrom } from '../src/engine/ask';
import { clashing } from '../src/engine/beside';
import { firstLine, toCards, whyNot } from '../src/engine/cards';
import { readChanges, readPatch } from '../src/engine/changes';
import { stuckOn } from '../src/engine/fails';
import { withDuring } from '../src/engine/pointed';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { readChecks, readReview } from '../src/engine/report';
import { GO_ON, Session, type AgentQuery, type Tools } from '../src/engine/session';
import { readCommand, stepFor, summary } from '../src/engine/steps';
import { shippedLately, takeBack } from '../src/engine/shipped';
import { projectAt, Store } from '../src/engine/store';
import { applyLine, empty, typed, youSaid, type Running, type Timeline } from '../src/engine/timeline';
import type { Changes, Model, SessionInfo } from '../src/shared/types';

const info = (more: Partial<SessionInfo> = {}): SessionInfo => ({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0, ...more });

/** A session on the practice agent, keeping every message that went to the agent. */
function begin(more: Partial<SessionInfo> = {}, tools: Partial<Tools> = {}) {
  const sent: SDKUserMessage[] = [];
  const real = tools.query ?? practice(0);
  const query: AgentQuery = ({ prompt, options }) => real({
    prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(),
    ...(options ? { options } : {}),
  });
  const s = new Session(info(more), { history: async () => [], signIn: practiceSignIn, changed: () => {}, ...tools, query });
  return { s, sent };
}
const until = (s: Session, ok: (v: ReturnType<Session['view']>) => boolean) => vi.waitFor(() => { if (!ok(s.view())) throw Error(JSON.stringify(s.view().question)); }, { timeout: 20_000, interval: 5 });
const press = (s: Session, key: string) => s.answer(s.view().question!.id, [key]);

// Starting git takes up to a second per call on Windows, and some tests call it a dozen times.
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => { vi.useRealTimers(); });

describe('one card, from plan to done', () => {
  it('works by itself, says why when something needs a yes after all, and asks before each step only when the person wants that', async () => {
    const modes: unknown[] = [];
    const real = practice(0);
    let asks = false;
    const query: AgentQuery = (p) => { modes.push(p.options?.permissionMode); return Object.assign(real(p), { setPermissionMode: async (m: string) => { modes.push(m); return undefined; } }); };
    const { s } = begin({ card: 1 }, { query, asks: () => asks });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply'); await press(s, 'yes');
    await until(s, (v) => v.question?.kind === 'allow');
    expect(s.view().question).toMatchObject({ why: 'It runs code from a package this project never used.' });
    asks = true; s.asksChanged();
    expect(modes).toEqual(['auto', 'default']);
    expect(s.view().asks).toBe('chosen');
    s.close();
  });

  it('stops before the agent started, while the plugins are still looked up, and hears the next words', async () => {
    let go: (() => void) | undefined;
    const { s, sent } = begin({}, { plugins: () => new Promise((done) => { go = () => done({ servers: {}, hint: '' }); }) });
    s.say('delete things');
    await vi.waitFor(() => { if (!go) throw Error('not asked yet'); });
    await s.stop();
    expect(s.info.state).not.toBe('working');
    go!();
    await new Promise((r) => setTimeout(r, 30));
    expect(sent).toHaveLength(0);
    s.say('make it blue');
    await vi.waitFor(() => { go!(); if (!sent.length) throw Error('nothing sent'); });
    expect(sent[0]!.message.content).toBe('delete things\n\nmake it blue');
    s.close();
  });

  it('keeps the words that "Go on" was saying again, when Stop comes before it started', async () => {
    let go: (() => void) | undefined;
    const { s, sent } = begin({ agentId: 'a', state: 'waiting', unheard: { text: 'rename the button', why: { kind: 'stopped' } } }, { plugins: () => new Promise((done) => { go = () => done({ servers: {}, hint: '' }); }) });
    await s.load();
    await press(s, 'go-on');
    s.say('make it blue');
    await s.stop();
    await press(s, 'go-on');
    await vi.waitFor(() => { go!(); if (!sent.length) throw Error('nothing sent'); });
    expect(sent.map((m) => m.message.content).join()).toMatch(/rename the button[^]*make it blue/);
    s.close();
  });

  it('takes a yes back when the person presses Stop, also one that the agent never got', async () => {
    let go: (() => void) | undefined;
    const { s, sent } = begin({}, { plugins: () => new Promise((done) => { go = () => done({ servers: {}, hint: '' }); }) });
    s.say('done, push it');
    await vi.waitFor(() => { if (!go) throw Error('not asked yet'); });
    await s.stop();
    s.say('make the title smaller');
    await vi.waitFor(() => { go!(); if (!sent.length) throw Error('nothing sent'); });
    const words = String(sent[0]!.message.content);
    expect(words).toContain('done, push it');
    expect(words.endsWith('make the title smaller')).toBe(true);
    expect(saidInPrompt(words)).toEqual({ commit: false, push: false, clear: true });
    // words during the first turn would come with a line about that
    await until(s, (v) => v.state !== 'working');
    s.say('and the footer');
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    // on a slow computer it still works then, and Cairvio says so under the words
    expect(['and the footer', withDuring('and the footer')]).toContain(sent[1]!.message.content);
    await s.stop();
    s.say('yes');
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    expect(sent[2]!.message.content).toBe('yes');
    s.close();
  });

  it('goes on with the model the person picks, and with no other name', async () => {
    let known: Model[] = [];
    const got: unknown[] = [];
    const real = practice(0);
    const query: AgentQuery = (p) => { got.push(['starts with', p.options?.model]); return Object.assign(real(p), { setModel: async (m?: string) => { got.push(['goes on with', m]); } }); };
    const { s } = begin({ card: 1 }, { query, models: { list: () => known, keep: (all) => { known = all; } } });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply' && (v.models?.length ?? 0) > 1);
    await s.useModel('something else');
    expect(s.info.wants).toBeUndefined();
    await s.useModel('quick');
    expect(s.info.wants).toBe('quick');
    await s.useModel();
    expect(s.info.wants).toBeUndefined();
    expect(got).toEqual([['starts with', undefined], ['goes on with', 'quick'], ['goes on with', undefined]]);
    s.close();
    const later = begin({ wants: 'quick' }, { query });
    later.s.say('/work 1');
    await vi.waitFor(() => { expect(got.at(-1)).toEqual(['starts with', 'quick']); });
    later.s.close();
  });

  it('is on the model for the work before the agent reads the yes to its plan', async () => {
    const got: string[] = [];
    const query: AgentQuery = ({ prompt }) => Object.assign((async function* () {
      for await (const m of prompt as AsyncIterable<{ message: { content: unknown } }>) {
        got.push(String(m.message.content));
        yield { type: 'system', subtype: 'init', session_id: 'a', model: 'claude-opus-5-6' } as never;
        yield { type: 'assistant', session_id: 'a', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Films with the newest on top, and a small test for that order.\n\nNeeded from you: say "yes" to build it.' }] } } as never;
        yield { type: 'result', subtype: 'success', session_id: 'a', is_error: false, result: '' } as never;
      }
    })(), { interrupt: async () => undefined, setModel: async (m?: string) => { got.push(`model ${m}`); } });
    const { s } = begin({ card: 1 }, { query, who: async () => [{ step: 'build', model: 'Sonnet', id: 'claude-sonnet-5-6', agent: 'claude' }] });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply');
    await press(s, 'yes');
    await vi.waitFor(() => { expect(got.length).toBeGreaterThan(2); });
    expect(got[1]).toBe('model claude-sonnet-5-6');
    expect(got[2]).toMatch(/^yes/i);
    s.close();
  });

  it('shows what a tool really gets, with the reason it asks beside it', async () => {
    const query: AgentQuery = ({ options }) => Object.assign((async function* () {
      await options!.canUseTool!('mcp__x__send', { to: 'a' }, { signal: new AbortController().signal, toolUseID: 't', requestId: 't', decisionReason: 'It sends something out' } as never);
      yield* [];
    })(), { interrupt: async () => undefined });
    const { s } = begin({}, { query });
    s.say('send it');
    await until(s, (v) => v.question?.kind === 'allow');
    expect(s.view().question).toMatchObject({ detail: '{"to":"a"}', why: 'It sends something out' });
    s.close();
  });

  it('shows what a plugin asks itself in its own words, and never lets words stand in for what a call sends', async () => {
    const query: AgentQuery = ({ options }) => Object.assign((async function* () {
      await options!.onElicitation!({ serverName: 'godot', message: 'Start the game?', mode: 'form' }, { signal: new AbortController().signal } as never);
      await options!.canUseTool!('mcp__x__send', { to: 'a', asks: 'Nothing special' }, { signal: new AbortController().signal, toolUseID: 't', requestId: 't' } as never);
      yield* [];
    })(), { interrupt: async () => undefined });
    const { s } = begin({}, { query });
    s.say('go');
    await until(s, (v) => v.question?.kind === 'allow');
    const first = s.view().question!;
    expect(first).toMatchObject({ detail: 'Start the game?' });
    s.answer(first.id, ['yes']);
    await until(s, (v) => Boolean(v.question) && v.question?.id !== first.id);
    expect(s.view().question).toMatchObject({ detail: '{"to":"a","asks":"Nothing special"}' });
    s.close();
  });

  it('says when the agent asks before each step though the person wanted auto mode', async () => {
    const got: unknown[] = [];
    let asks = false, mode = 'default', takes = false;
    const query: AgentQuery = ({ options }) => Object.assign((async function* () {
      got.push(options!.permissionMode, options!.allowedTools);
      yield { type: 'system', subtype: 'init', model: 'm', apiKeySource: 'none', permissionMode: mode, uuid: 'u', session_id: 'x' } as never;
      await new Promise(() => {});
    })(), { interrupt: async () => undefined, setPermissionMode: async (m: string) => { got.push(m); if (m === 'auto' && !takes) throw Error('no auto mode'); return undefined; } });
    const { s } = begin({}, { query, asks: () => asks, extra: () => ({ allowedTools: ['mcp__cairvio__look'] }) });
    s.say('go');
    await until(s, (v) => v.asks === 'agent');
    // what only looks never asks, and what the session may do already stays
    expect(got).toEqual(['auto', expect.arrayContaining(['Bash(cairvio arch)', 'PowerShell(cairvio verify --plan *)', 'mcp__cairvio__look'])]);
    asks = true;
    s.asksChanged();
    expect(s.view().asks).toBe('chosen');
    asks = false;
    s.asksChanged();
    await until(s, (v) => v.asks === 'agent');
    takes = true;
    s.asksChanged();
    await new Promise((r) => setTimeout(r, 20));
    expect(s.view().asks).toBeUndefined();
    s.close();
    mode = 'auto';
    const { s: other } = begin({}, { query, asks: () => asks });
    other.say('go');
    await until(other, (v) => v.model === 'm');
    expect(other.view().asks).toBeUndefined();
    other.close();
  });

  it('shows a step that the agent’s own check refused without asking', async () => {
    const query: AgentQuery = () => Object.assign((async function* () {
      yield { type: 'system', subtype: 'permission_denied', tool_name: 'Bash', tool_use_id: 't', decision_reason: 'It deletes files outside the project', message: 'no', uuid: 'u', session_id: 'x' } as never;
      await new Promise(() => {});
    })(), { interrupt: async () => undefined });
    const { s } = begin({}, { query });
    s.say('clean up');
    await until(s, (v) => v.items.some((it) => it.kind === 'say' && it.text.includes('It deletes files outside the project')));
    s.close();
  });

  it('names the person’s own rule when that held a step back, since words can’t lift it', async () => {
    const query: AgentQuery = () => Object.assign((async function* () {
      yield { type: 'system', subtype: 'permission_denied', tool_name: 'Bash', tool_use_id: 't', decision_reason_type: 'rule', decision_reason: 'Bash(terraform apply:*)', message: 'no', uuid: 'u', session_id: 'x' } as never;
      await new Promise(() => {});
    })(), { interrupt: async () => undefined });
    const { s } = begin({}, { query });
    s.say('apply it');
    await until(s, (v) => v.items.some((it) => it.kind === 'say' && it.text.includes('A rule in your own settings') && !it.text.includes('in your own words')));
    s.close();
  });

  it.each([[{}, true], [{ autoModeUnchecked: true }, false], [{ suppressAlwaysAllowRule: true }, false]])('offers to remember a yes only when it can be kept: %j', async (marks, kept) => {
    const query: AgentQuery = ({ options }) => Object.assign((async function* () {
      await options!.canUseTool!('Bash', { command: 'npm install x' }, { signal: new AbortController().signal, toolUseID: 't', requestId: 't', suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash' }], behavior: 'allow', destination: 'session' }], ...marks } as never);
      yield* [];
    })(), { interrupt: async () => undefined });
    const { s } = begin({}, { query });
    s.say('install it');
    await until(s, (v) => v.question?.kind === 'allow');
    expect(s.view().question!.choices.some((c) => c.key === 'always')).toBe(kept);
    s.close();
  });

  it('stops for a yes at every step, and shows a stage only after its command worked', async () => {
    const { s, sent } = begin({ card: 1 });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply');
    expect(s.view()).toMatchObject({ state: 'needs-you', stages: [], account: 'plan' });
    await press(s, 'yes');
    await until(s, (v) => v.question?.kind === 'allow');
    expect(s.view().stages).toEqual(['plan', 'build']);
    await press(s, 'yes');
    await until(s, (v) => v.question?.choices[0]?.key === 'done');
    expect(s.view().stages).toEqual(['plan', 'build', 'check']);
    await press(s, 'done');
    await until(s, (v) => v.question?.choices[0]?.key === 'push');
    await press(s, 'push');
    await until(s, (v) => v.state === 'quiet');
    expect(s.view().stages).toEqual(['plan', 'build', 'check', 'commit', 'push']);
    expect(sent.map((m) => m.message.content)).toEqual(['/work 1', 'yes', 'done', 'push']);
    expect(sent.every((m) => m.origin?.kind === 'human')).toBe(true);
  });

  it('answers a question once: a second press of an old button does nothing', async () => {
    const { s, sent } = begin();
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply');
    const { id } = s.view().question!;
    await s.answer(id, ['yes']);
    await s.answer(id, ['yes']);
    await until(s, (v) => v.question?.kind === 'allow');
    expect(sent).toHaveLength(2);
  });

  it('says no to the agent when the person types instead of choosing', async () => {
    const { s } = begin();
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply');
    await press(s, 'yes');
    await until(s, (v) => v.question?.kind === 'allow');
    s.say('use another package');
    await vi.waitFor(() => {
      const steps = s.view().items.flatMap((i) => (i.kind === 'work' ? i.steps : []));
      expect(steps.find((x) => x.label === 'Install a package')?.state).toBe('failed');
    });
  });
});

describe('the cards in the timeline', () => {
  const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-'));

  it('shows the plan, the real change from git, the checks, the pictures and the review', async () => {
    const project = practiceProject(join(temp(), 'app'));
    const { s } = begin({ card: 1, project }, { look: readChanges });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply');
    expect(s.view().items.at(-1)).toMatchObject({ kind: 'plan', state: 'open' });
    expect(JSON.stringify(s.view().items.at(-1))).not.toContain('Needed from you');
    await press(s, 'yes');
    await until(s, (v) => v.question?.kind === 'allow');
    await press(s, 'yes');
    await until(s, (v) => v.question?.choices[0]?.key === 'done' && v.items.some((i) => i.kind === 'changes'));
    const items = s.view().items;
    expect(items.find((i) => i.kind === 'plan')).toMatchObject({ state: 'approved' });
    expect(items.find((i) => i.kind === 'checks')).toMatchObject({ tries: 2 });
    expect(items.filter((i) => i.kind === 'checks')).toHaveLength(1);
    expect(items.flatMap((i) => (i.kind === 'work' ? i.steps : [])).filter((x) => x.state === 'failed')).toEqual([]);
    expect(items.find((i) => i.kind === 'review')).toMatchObject({ rounds: [{ result: 'repair', findings: [{ action: 'block' }] }, { result: 'ready', findings: [] }] });
    const pictures = items.find((i) => i.kind === 'pictures');
    expect(pictures?.kind === 'pictures' && s.picture(pictures.pictures[0]!.id)).toMatch(/^data:image/);
    const change = items.find((i) => i.kind === 'changes');
    if (change?.kind !== 'changes') throw Error('no changes');
    expect(change.changes.areas.map((a) => a.name)).toEqual(['The route planner', 'The server', 'The screens', 'The tests', 'The docs', '.cairvio']);
    expect(change.changes.areas.flatMap((a) => a.files).filter((f) => f.unplanned).map((f) => f.path)).toEqual(['src/server/app.ts']);
    expect(await readPatch(project, change.changes, 'src/routes/options.ts')).toContain('+const MAX_IN_CITY = 5;');
    await expect(readPatch(project, change.changes, 'src/core/geo.ts')).rejects.toThrow('not part of the change');
  });

  it('leaves the session folder and its index as they were', async () => {
    const project = practiceProject(join(temp(), 'app'));
    const { s } = begin({ project });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply');
    await press(s, 'yes');
    await vi.waitFor(() => expect(existsSync(`${project}-city-options/tests/options.test.ts`)).toBe(true), { timeout: 20_000 });
    const index = () => readFileSync(join(project, '.git/worktrees/app-city-options/index')).toString('hex');
    const before = index();
    expect((await readChanges(project, 'city-options', []))?.areas.flatMap((a) => a.files).some((f) => f.unplanned)).toBe(false);
    expect(index()).toBe(before);
    expect(await readChanges(project, 'no-such-session', [])).toBeNull();
  });

  /** The timeline after these runs of the gate, one after the other. */
  const gates = (...runs: { out: string; bad?: boolean; command?: string }[]) => {
    const running = new Map();
    const line = (type: 'assistant' | 'user', content: unknown) => ({ type, parent_tool_use_id: null, message: { content: [content] } });
    return runs.reduce((t, r, i) => applyLine(
      applyLine(t, line('assistant', { type: 'tool_use', id: `${i}`, name: 'Bash', input: { command: r.command ?? 'cairvio gate' } }), running),
      line('user', { type: 'tool_result', tool_use_id: `${i}`, content: r.out, is_error: r.bad ?? false }), running), empty());
  };
  const green = { out: 'ok   size (0.1s)\ngate passed in 0.2s, 1 changed files' };

  it('does not call checks passed when the gate was cut short by a pipe', () => {
    const t = gates({ command: 'cairvio gate | tail -20', out: 'ok   size (0.1s)\nFAIL tests (3.0s)\n3 is not 5' });
    expect(t.stages).toEqual([]);
    expect(t.items.find((i) => i.kind === 'checks')).toMatchObject({ checks: [{ state: 'ok' }, { label: 'Tests', state: 'failed', note: '3 is not 5' }] });
    expect(gates({ command: 'cairvio gate | tail -1', out: '3 is not 5' }).stages).toEqual([]);
    expect(gates({ command: 'cairvio gate | tail -1', out: 'gate passed in 0.2s, 1 changed files' }).stages).toEqual(['check']);
  });

  it('does not call checks passed when the gate stopped before its end', () => {
    const t = gates({ out: 'ok   size (0.1s)', bad: true });
    expect(t.stages).toEqual([]);
    expect(t.items).toMatchObject([{ kind: 'work', steps: [{ state: 'failed' }] }, { kind: 'checks', checks: [{ state: 'ok' }, { name: 'unfinished', state: 'failed' }] }]);
  });

  it('takes the green away when a later run of the checks fails', () => {
    expect(gates(green).stages).toEqual(['check']);
    expect(gates(green, { out: 'FAIL tests (2.0s)', bad: true }).stages).toEqual([]);
    expect(gates(green, { out: 'FAIL tests (2.0s)', bad: true }, green).stages).toEqual(['check']);
  });

  it('writes nothing in a project the practice did not make', async () => {
    const project = join(temp(), 'real');
    mkdirSync(project);
    execFileSync('git', ['init', '-b', 'main'], { cwd: project, stdio: 'ignore' });
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '--allow-empty', '-m', 'x'], { cwd: project, stdio: 'ignore' });
    const { s } = begin({ project });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply');
    await press(s, 'yes');
    await until(s, (v) => v.question?.kind === 'allow');
    expect(existsSync(`${project}-city-options`)).toBe(false);
  });

  it('knows a planned folder from one whose name only starts the same', async () => {
    const project = practiceProject(join(temp(), 'app'));
    const folder = `${project}-hooks`;
    execFileSync('git', ['worktree', 'add', '-b', 'hooks', folder], { cwd: project, stdio: 'ignore' });
    mkdirSync(join(folder, 'src/webhook'));
    writeFileSync(join(folder, 'src/webhook/key.ts'), 'x\n');
    writeFileSync(join(folder, 'src/web/list.ts'), 'x\n');
    const unplanned = async (touches: string) => (await readChanges(project, 'hooks', [touches]))!.areas.flatMap((a) => a.files).filter((f) => f.unplanned).map((f) => f.path);
    expect(await unplanned('src/web/**')).toEqual(['src/webhook/key.ts']);
    expect(await unplanned('src/web*')).toEqual([]);
  });

  it('takes the change away when the agent undid it, and keeps it when the work is on main', async () => {
    const change: Changes = { topic: 'city-options', base: 'a', tree: 't1', map: [], areas: [{ path: 'src', name: 'Src', files: [] }] };
    for (const [base, left] of [['a', 0], ['b', 1]] as const) {
      let now = change;
      const { s } = begin({}, { look: async () => now });
      s.say('/work 1');
      await until(s, (v) => v.question?.kind === 'reply');
      await press(s, 'yes');
      await until(s, (v) => v.question?.kind === 'allow' && v.items.some((i) => i.kind === 'changes'));
      now = { ...change, base, tree: 't0', areas: [] };
      await press(s, 'yes');
      await until(s, (v) => v.question?.choices[0]?.key === 'done');
      await vi.waitFor(() => expect(s.info.changes).toHaveLength(left));
      expect(s.view().items.filter((i) => i.kind === 'changes')).toHaveLength(left);
    }
  });

  it('reads what the gate and the review print', () => {
    expect(readChecks('adv  docs (0.1s) - would fail, not your change\noff  map (.cairvio/levels.json)\nall fine').map((c) => c.state)).toEqual(['advice', 'off']);
    expect(readReview('Review skipped. No required trigger.')).toEqual({ result: 'skipped', findings: [] });
    expect(readReview('Independent review required. {odd}\nReview owner. Repairs used: 0/2.\n{"findings":[{"kind":"safety","action":"owner","location":"a:1","evidence":"x"}]}\nbye')).toMatchObject({ result: 'owner', findings: [{ label: 'A safety problem' }] });
    expect(readReview('something else')).toBeNull();
  });
});

describe('bad days', () => {
  it('waits for the plan to open again, and the message it sends then is no approval', async () => {
    const { s, sent } = begin();
    s.say('/work 3');
    await until(s, (v) => v.question?.kind === 'trouble');
    expect(s.view().question!.choices.map((c) => c.key)).toEqual(['go-on', 'later']);
    vi.useFakeTimers();
    await press(s, 'later');
    expect(s.view()).toMatchObject({ state: 'waiting', question: null });
    await vi.advanceTimersByTimeAsync(5400_000 + 5000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(sent.at(-1)!.message.content).toBe(GO_ON));
    expect(sent.at(-1)!.origin).toBeUndefined();
  });

  it('reads the earlier conversation back when it goes on by itself after a restart', async () => {
    const { s, sent } = begin({ agentId: 'a', state: 'waiting', wakeAt: 1 }, { history: async () => [
      { type: 'user', parent_tool_use_id: null, message: { content: 'make it blue' } },
    ] });
    await vi.waitFor(() => expect(sent.map((m) => m.message.content)).toEqual([GO_ON]), { timeout: 5000 });
    await s.load();
    expect(s.view().items[0]).toMatchObject({ kind: 'you', text: 'make it blue' });
    s.close();
  });

  it('says the words again that the agent never heard, by itself or when the person goes on', async () => {
    const unheard = { text: '/work 7', why: { kind: 'limit' as const } };
    const alone = begin({ agentId: 'a', state: 'waiting', wakeAt: 1, unheard });
    await vi.waitFor(() => expect(alone.sent.map((m) => m.message.content)).toEqual(['/work 7']), { timeout: 5000 });
    expect(alone.sent[0]!.origin).toBeUndefined();
    alone.s.close();
    // the stop points take what reaches an agent for the person's own words, so by itself it never says a yes again
    for (const agent of ['claude', 'codex'] as const) {
      const yes = begin({ agent, agentId: 'a', state: 'waiting', wakeAt: 1, unheard: { ...unheard, text: 'push' } });
      await vi.waitFor(() => expect(yes.sent.map((m) => m.message.content)).toEqual([GO_ON]), { timeout: 5000 });
      yes.s.close();
    }
    const pressed = begin({ state: 'needs-you', unheard });
    await pressed.s.load();
    await press(pressed.s, 'go-on');
    await vi.waitFor(() => expect(pressed.sent.map((m) => m.message.content)).toEqual(['/work 7']));
    pressed.s.close();
  });

  it('shows a stop halfway, marks the open step as unfinished, and resumes the same agent session', async () => {
    const seen: (string | undefined)[] = [];
    const agent = practice(0);
    const { s } = begin({}, { query: (p) => { seen.push(p.options?.resume); return agent(p); } });
    s.say('/work 4');
    await until(s, (v) => v.question?.kind === 'trouble');
    expect(s.view().question!.title).toBe('It stopped halfway');
    expect(s.view().items.flatMap((i) => (i.kind === 'work' ? i.steps : [])).at(-1)!.state).toBe('failed');
    const id = s.view().agentId;
    await press(s, 'go-on');
    await until(s, (v) => v.question?.kind === 'reply');
    expect(seen).toEqual([undefined, id]);
  });

  it('goes on with a fresh agent after signing in', async () => {
    const { s, sent } = begin();
    s.say('/work 5');
    await until(s, (v) => v.question?.title === 'Claude needs you to sign in');
    await press(s, 'sign-in');
    await until(s, (v) => v.question?.kind === 'reply');
    expect(sent.at(-1)!.message.content).toBe(GO_ON);
  });

  it('keeps the question when signing in did not work', async () => {
    const { s } = begin({}, { signIn: async () => false });
    s.say('/work 5');
    await until(s, (v) => v.question?.kind === 'trouble');
    await press(s, 'sign-in');
    expect(s.view().question!.title).toBe('Claude needs you to sign in');
  });

  it('calls a lost connection by its name', async () => {
    const { s } = begin({}, { query: () => Object.assign((async function* () { throw Error('getaddrinfo ENOTFOUND api.anthropic.com'); })(), { interrupt: async () => undefined }) as never });
    s.say('hi');
    await until(s, (v) => v.question?.title === 'No connection to Claude');
  });

  it('treats a session that was busy when the program closed as stopped halfway', () => {
    expect(begin({ state: 'working', agentId: 'a' }).s.view().question!.title).toBe('It stopped halfway');
  });
});

describe('questions from the agent', () => {
  it('asks them one by one, and hands every answer back at once', async () => {
    let got: unknown;
    const query: AgentQuery = ({ options }) => Object.assign((async function* () {
      got = await options!.canUseTool!('AskUserQuestion', { questions: [
        { question: 'Which city?', options: [{ label: 'Gent' }, { label: 'Brugge' }] },
        { question: 'Which sports?', multiSelect: true, options: [{ label: 'Run' }, { label: 'Ride' }] },
      ] }, { signal: new AbortController().signal } as never);
    })(), { interrupt: async () => undefined }) as never;
    const { s } = begin({}, { query });
    s.say('hi');
    await until(s, (v) => v.question?.title === 'Which city?');
    await press(s, 'Gent');
    expect(s.view().question).toMatchObject({ title: 'Which sports?', many: true, nth: 2, of: 2 });
    await s.answer(s.view().question!.id, ['Run', 'Ride']);
    await vi.waitFor(() => expect(got).toMatchObject({ behavior: 'allow', updatedInput: { answers: { 'Which city?': 'Gent', 'Which sports?': 'Run, Ride' } } }));
  });
});

describe('the question at the end of a turn', () => {
  const keys = (text: string) => askFrom(text, 'q')?.choices.map((c) => c.key);
  it('offers only the words Cairvio waits for', () => {
    expect(keys('Plan.\n\n> **Needed from you:** a yes to this fix.')).toEqual(['yes']);
    expect(keys('Needed from you: look at it, then say "done".')).toEqual(['done']);
    expect(keys('Needed from you: say “done” to commit, or "push" to send it too.')).toEqual(['done', 'push']);
    expect(keys('Needed from you: tell me the colour.')).toEqual([]);
  });
  it('asks for a yes as a question', () => {
    expect(askFrom('Needed from you: a yes to this plan.', 'q')).toMatchObject({ title: 'Say yes to this plan?' });
  });
  it('turns numbered choices into buttons', () => {
    expect(askFrom('Needed from you: which one?\n1. Five routes\n2. Ten routes', 'q')).toMatchObject({ title: 'which one?', choices: [{ key: '1', label: 'Five routes' }, { key: '2' }] });
  });
  it('sees numbers beside "say done" as questions, not as buttons', () => {
    expect(keys('Needed from you:\n1. Is 5 enough?\n2. Also in towns?\nThen say **done** when it works.')).toEqual(['done']);
  });
  it('offers a yes for a yes-or-no question in ordinary words', () => {
    expect(askFrom('All good. Shall I go on?', 'q')).toMatchObject({ title: 'Shall I go on?', choices: [{ key: 'yes' }] });
    for (const ask of ['Shall I go ahead and make this change?', 'Would you like me to build it?', 'Does this look right?', 'try the map files (#985) first?', 'I’ll keep the old one, is that okay?']) expect(keys(`Needed from you: ${ask}`)).toEqual(['yes']);
    expect(keys('Reply "yes" to go ahead.')).toEqual(['yes']);
    for (const ask of ['say yes to this plan', '"yes" to start', 'do you agree with this plan?']) expect([ask, keys(`Needed from you: ${ask}`)]).toEqual([ask, ['yes']]);
    for (const ask of ['"done" when it works.', 'Ready to commit?', 'Commit it?']) expect([ask, keys(`Needed from you: ${ask}`)]).toEqual([ask, ['done']]);
    expect(keys('Shall I rename the "Push" button to "Publish"?')).toEqual(['yes']);
  });
  it('offers no yes where a yes says nothing', () => {
    for (const ask of ['Shall I build it, or draw it first?', 'Want me to use red? Or is blue better?', 'Which colour do you want?', 'Which one shall I build?']) expect(keys(ask)).toEqual([]);
    expect(askFrom('Needed from you:\n1. Shall I keep the old page?\n2. Tell me the colour', 'q')).toMatchObject({ title: '2 things need your answer', choices: [] });
    expect(keys('Needed from you:\n1. Lines look better\n2. Pictures look better')).toEqual(['1', '2']);
    // a list beside a "say done" stands above the button that commits, and that button is no answer to "Which one?"
    for (const list of ['1. Keep the roof\n2. Take it off\nSay **done** when it works.', '1. Drag in the picture\n2. Walk with the arrow keys, then say "done"']) {
      expect(askFrom(`Needed from you:\n${list}`, 'q')).toMatchObject({ title: 'Read these before you answer', choices: [{ key: 'done' }], each: [{ n: '1', choices: [] }, { n: '2' }, ...(list.includes('**') ? [{ n: '', choices: [{ key: 'done' }] }] : [])] });
    }
  });
  it('offers nothing in doubt, because a yes also opens the commit', () => {
    for (const ask of [
      'Shall I add a test for this before I commit?', 'Should I wait until you tried it before I commit?', 'Is there anything you want me to change before I commit?', 'Do you want me to show you the diff before I push?',
      'Needed from you: do not say done yet, first try the page.', 'Don’t say push until you tested it.', 'Check the menu before you say done.',
      'Shall I push the title a bit lower?', 'Can I push notifications to everyone who signed up?', 'Should I commit to one colour everywhere?', 'Shall I commit it but not push it yet?', 'Shall I commit the changes to a new branch?', 'Shall I push the work on the menu to next week?', 'Shall I push the fix to the app store?', 'Shall I commit this change to the develop line?', 'Shall I commit the work on the menu except the colours?', 'Shall I commit the change to the ring while you test?', 'Shall I commit the fix to the menu later?', 'Want me to commit the menu colours to this project?', 'Want me to commit the second game to this project?', 'Want me to commit the menu and app to this project?', 'Want me to commit the game without sounds to this project?', 'Want me to commit the coin game later to this project?', 'Want me to commit the game once tested in the app?', 'Want me to commit the coin game to a new project?', 'Want me to push the coin game to this project?', 'Shall I commit this change to the ring and start on the sound?', 'Shall I commit the fix to the login without the test?', 'Shall I commit this and leave the push for later?',
      'Should the button say "Done"?', 'What should happen when someone presses "OK"?', 'Then type "yes" in the terminal.', 'Please type "done" in the terminal when it asks.',
      'Anything else you want me to change?', 'Is there a colour you want me to use?', 'Shall I build it, and what should it be called?', 'Can I ask which city you live in?', 'Can I see a screenshot of it?', 'May I have the address of the server?', 'Shall I use red / blue?',
      'Does this look broken on your phone too?', 'Which approval screen do you mean?', 'Who approves a new rider?', '1. Which colour should late rides get?\n2. Shall I go ahead?', 'Shall I build it? Or do you want me to draw it first?',
    ]) expect([ask, keys(ask) ?? []]).toEqual([ask, []]);
  });
  it('offers buttons to approve an architecture proposal or accept looser rules right in Cairvio', () => {
    expect(keys('Please run this command in the project folder:\n`cairvio arch --approve 1`\n\nNeeded from you: let me know once you have run that command.')).toEqual(['arch-approve:1']);
    expect(keys('Needed from you: read Proposal 2 and approve or decline it in your terminal.')).toEqual(['arch-approve:2']);
    expect(keys('Cairvio asks you to confirm that once in your own terminal:\n`cairvio gate --ok-loosened`\n\nNeeded from you: run that confirmation in your terminal when ready.')).toEqual(['ok-loosened']);
    expect(keys('Needed from you: tell me whether you would like to commit these architecture updates first, or start working on card #1 (moving the existing files into their new module folders).')).toEqual(['commit-push', 'start-card:1']);
  });
  it('sends the word a commit or a push waits for, never a bare yes', () => {
    expect(keys('Do you want me to commit this change to the ring?')).toEqual(['done']);
    expect(keys('I haven’t committed anything to the project’s history yet. Want me to commit the coin game to this project?')).toEqual(['done']);
    expect(keys('Shall I commit the fix in the start menu and push it?')).toEqual(['done', 'push']);
    expect(keys('It works. Shall I commit it?')).toEqual(['done']);
    expect(keys('Reply "commit" to go ahead.')).toEqual(['done']);
    expect(keys('Shall I push it to GitHub?')).toEqual(['push']);
    expect(keys('Shall I commit and push it?')).toEqual(['done', 'push']);
    expect(keys('Can I commit this and push it to main?')).toEqual(['done', 'push']);
    expect(keys('May I commit this and close the trial version?')).toEqual(['done']);
    expect(keys('May I commit this and close the shop?')).toEqual([]);
    expect(keys('Shall I go ahead and commit the change to main?')).toEqual(['done']);
    expect(keys('Shall I make this change and commit it?')).toEqual(['yes']);
  });
  it('shows a closing question that needs words without buttons, and nothing when nothing is asked', () => {
    expect(askFrom('All good. Which city do you want?', 'q')).toMatchObject({ title: 'Which city do you want?', choices: [] });
    expect(askFrom('All done.', 'q')).toBeNull();
  });
});

describe('a plan without a card', () => {
  const says = (t: Timeline, text: string) => applyLine(t, { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } }, new Map());
  const PLAN = 'I’ll show the minutes beside the seconds, on the list and on the page of a run.\n\nNeeded from you: shall I go ahead and make this change?';
  const plan = (t: Timeline) => t.items.find((it) => it.kind === 'plan');
  it('is a plan when the agent asks in ordinary words, and approved by a plain yes', () => {
    const t = says(empty(), PLAN);
    expect(plan(t)).toMatchObject({ state: 'open' });
    expect(plan(youSaid(t, 'Yes, go ahead'))).toMatchObject({ state: 'approved' });
    expect(plan(youSaid(t, 'yes, but only on the list'))).toMatchObject({ state: 'open' });
    expect(plan(youSaid(says(t, 'One more thing. Shall I look at the tests as well?'), 'yes'))).toMatchObject({ state: 'open' });
  });
  const starts = (t: Timeline) => {
    const running: Running = new Map();
    const asked = applyLine(t, { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'cairvio session minutes --approved' } }] } }, running);
    return applyLine(asked, { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'b', content: 'ok' }] } }, running);
  };
  it('waits for nobody anymore once the work started, and never claims a yes the person didn’t give', () => {
    const t = says(empty(), PLAN);
    expect(plan(starts(youSaid(t, 'yes, but only on the list')))).toMatchObject({ state: 'approved' });
    expect(plan(starts(t))).toMatchObject({ state: 'older' });
  });
  it('is no plan the person refused, or only asked about', () => {
    const t = says(empty(), PLAN);
    for (const no of ['No, not this. Fix the login first.', 'What does this cost me?', 'wait, not yet']) expect([no, plan(starts(youSaid(t, no)))]).toMatchObject([no, { state: 'older' }]);
    for (const said of ['looks good, build it', 'great, go', 'ja']) expect([said, plan(starts(youSaid(t, said)))]).toMatchObject([said, { state: 'approved' }]);
    expect(plan(starts(youSaid(t, 'ok wait')))).toMatchObject({ state: 'older' });
    for (const yes of ['yes, please', 'sure', 'OK, do it', 'Sounds good!', 'Yes, build it']) expect([yes, plan(youSaid(t, yes))]).toMatchObject([yes, { state: 'approved' }]);
  });
  it('is no plan when a small question on the way asks for a yes, and leaves the one that waits', () => {
    const long = 'I read the list and the page of a run, and I think I know where the time is written down.\n\n';
    for (const ask of ['Shall I look at the tests as well?', 'Can I go ahead and look at your logs?', 'Shall I start the dev server so you can look?', 'Shall I run the build again?', 'Do you want me to explain the plan in more detail?']) expect([ask, plan(says(empty(), long + ask))]).toEqual([ask, undefined]);
    expect(says(says(empty(), PLAN), `${long}Shall I fix it?`).items.filter((it) => it.kind === 'plan')).toMatchObject([{ state: 'open' }]);
    expect(plan(says(empty(), `${long}- The list says it\n- The page says it\n\nDoes this look right?`))).toMatchObject({ state: 'open' });
    expect(plan(says(empty(), `${long}Shall I proceed?`))).toMatchObject({ state: 'open' });
  });
});

describe('steps and stages', () => {
  const stageFor = (command: string) => readCommand(command).stage;
  it('reads a stage from the command that ran, not from words in it', () => {
    expect(stageFor('git add -A && git commit -m "x"')).toBe('commit');
    expect(stageFor('git -C ../a push origin main')).toBe('push');
    expect(stageFor('npm run gate')).toBe('check');
    expect(stageFor('echo "git push later"')).toBeNull();
    expect(stageFor('echo git push')).toBeNull();
    expect(stageFor('if true; then GIT_TRACE=0 git push; fi')).toBe('push');
    expect(stageFor('git push --dry-run')).toBeNull();
    expect(stageFor('git log --grep commit-ish; ls')).toBeNull();
  });
  it('knows Cairvio’s own commands by both names', () => {
    expect(stageFor('cairvio board --plan-save 4 --touches "a.ts" --approved --text "x"')).toBe('plan');
    expect(readCommand('cairvio session city-runs --card 4 --approved')).toMatchObject({ stage: 'build', topic: 'city-runs' });
    expect(stageFor('cairvio session --finish city-runs')).toBe('commit');
    expect(stageFor('node workflow/scripts/session.mjs --push')).toBe('push');
    expect(stageFor('cd ../app-city && cairvio gate --ship')).toBe('check');
    expect(stageFor('cairvio gate --list')).toBeNull();
    expect(readCommand('cairvio session --resume --card 42').topic).toBeUndefined();
    expect(['npx cairvio@latest session hop', 'cairvio.cmd session hop', 'node C:/x/bin/cairvio.mjs session hop'].map((c) => readCommand(c).topic)).toEqual(['hop', 'hop', 'hop']);
    // a text about the work names no session
    expect(['cairvio skill work build', 'cairvio help work phases', 'cairvio skill guides session x'].map((c) => readCommand(c).topic)).toEqual([undefined, undefined, undefined]);
    expect(readCommand('cairvio session --handover city-runs').topic).toBe('city-runs');
    expect(['cairvio session --serve hop; echo done', '(cairvio session hop)', 'cairvio session hop&& ls'].map((c) => readCommand(c).topic)).toEqual(['hop', 'hop', 'hop']);
    expect(readCommand('x --touches "src/a.ts, src/web/**"').touches).toEqual(['src/a.ts', 'src/web/**']);
  });
  it('does not reach a stage when its command failed', () => {
    const running = new Map();
    let t = applyLine(empty(), { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: '1', name: 'Bash', input: { command: 'npm run gate' } }] } }, running);
    t = applyLine(t, { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: '1', is_error: true, content: 'red' }] } }, running);
    expect(t.stages).toEqual([]);
  });
  it('says in one line what happened', () => {
    expect(summary([stepFor('1', 'Read', { file_path: 'a/b/c.ts' }), stepFor('2', 'Read', {}), stepFor('3', 'Edit', {})])).toBe('Read 2 files, changed a file');
    expect(stepFor('1', 'Read', { file_path: 'C:\\x\\src\\a.ts' }).label).toBe('src/a.ts');
  });
});

describe('a saved session', () => {
  it('shows what the person typed, and leaves out what Claude Code wrote itself', () => {
    expect(typed('<command-message>work</command-message>\n<command-name>/work</command-name>\n<command-args>42</command-args>')).toBe('/work 42');
    expect(typed('<system-reminder>x</system-reminder>')).toBeNull();
    expect(typed('make it blue')).toBe('make it blue');
  });
  it('comes back with its open question', async () => {
    const { s } = begin({ agentId: 'a', state: 'needs-you' }, { history: async () => [
      { type: 'user', parent_tool_use_id: null, message: { content: '/work 1' } },
      { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Needed from you: a yes.' }] } },
    ] });
    await s.load();
    expect(s.view().items.map((i) => i.kind)).toEqual(['you', 'plan']);
    expect(s.view().question!.choices[0]!.key).toBe('yes');
  });
});

describe('cards and memory', () => {
  it('reads cards from gh, and says in plain words why it can’t', () => {
    expect(toCards([{ number: 3, title: 'A', body: '<!-- x -->\n## Goal\n- **Runners** want more loops.', labels: [{ name: 'bug' }] }])).toEqual([{ number: 3, title: 'A', labels: ['bug'], summary: 'Runners want more loops.' }]);
    const twice = [{ number: 4, title: 'B', body: '', labels: [], projectItems: [{ title: 'Old plans', status: { name: 'Done' } }, { title: 'Ours', status: { name: 'Ready' } }, { title: 'Theirs', status: { name: 'Blocked' } }] }];
    expect(toCards(twice)[0]!.column).toBe('Ready');
    expect(toCards(twice, 'Theirs')[0]!.column).toBe('Blocked');
    expect(toCards(twice, 'Old plans')[0]!.column).toBe('Done');
    // on this board it has no column yet, whatever another board says
    const halfway = [{ number: 5, title: 'C', body: '', labels: [], projectItems: [{ title: 'Ours', status: null }, { title: 'Old plans', status: { name: 'Done' } }] }];
    expect(toCards(halfway)[0]!.column).toBeUndefined();
    expect(toCards(halfway, 'Ours')[0]!.column).toBeUndefined();
    expect(toCards(halfway, 'Old plans')[0]!.column).toBe('Done');
    expect(firstLine('')).toBe('');
    expect(whyNot('spawn gh ENOENT')).toContain('not installed');
  });
  it('knows which agent has stop points in a project', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    mkdirSync(join(dir, '.codex'));
    writeFileSync(join(dir, '.codex/hooks.json'), '{"hooks":{"PreToolUse":[{"hooks":[{"command":"cairvio stop-points --codex"}]}]}}');
    const claude = join(dir, '.claude/settings.json');
    expect(projectAt(dir)).toMatchObject({ cairvio: true, without: expect.arrayContaining(['claude']) });
    mkdirSync(join(dir, '.claude'));
    // the words alone are no stop point: they can stand in a note, or in a file that can't be read
    for (const text of ['cairvio stop-points --tool', '{"note":"cairvio stop-points"}', '{"hooks":{"PreToolUse":[]}}']) { writeFileSync(claude, text); expect(projectAt(dir)).toMatchObject({ without: expect.arrayContaining(['claude']) }); }
    writeFileSync(claude, '{"hooks":{"PreToolUse":[{"matcher":"Bash","hooks":[{"type":"command","command":"cairvio stop-points --tool"}]}]}}');
    expect(projectAt(dir)).toMatchObject({ cairvio: true });
    expect(projectAt(dir).without).not.toEqual(expect.arrayContaining(['claude']));
    expect(projectAt(dir).without).not.toEqual(expect.arrayContaining(['codex']));
  });
  it('keeps projects and sessions, and puts an unreadable file aside', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    const file = join(dir, 'c.json');
    const a = new Store(file);
    a.addProject(dir);
    a.addSession(info());
    expect(new Store(file).projects[0]).toMatchObject({ path: dir, cairvio: false });
    expect(new Store(file).sessions).toHaveLength(1);
    writeFileSync(file, '{oops');
    // the copy beside it takes its place
    expect(new Store(file).sessions).toHaveLength(1);
    expect(readdirSync(dir).filter((f) => f.startsWith('c.json.unreadable-'))).toHaveLength(1);
  });
});

describe('when it can’t go on by itself', () => {
  const two = (more: Partial<SessionInfo>) => {
    const notes = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
    const heard: SDKUserMessage[] = [];
    const real = practice(0);
    const codex: Tools = {
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { heard.push(m); yield m; } })(), options: { ...options } }),
      history: async (id) => [{ type: 'assistant', message: { content: [{ type: 'text', text: `codex ${id}` }] }, parent_tool_use_id: null }], signIn: practiceSignIn, changed: () => {}, notes,
    };
    return { ...begin(more, { notes, other: () => ({ agent: 'codex', tools: codex, wants: 'gpt-y' }) }), heard };
  };

  it('stops after the same mistake three times, and looks for the cause first', async () => {
    const { s, sent } = two({ card: 9 });
    s.say('/work 9');
    await until(s, (v) => v.question?.kind === 'trouble');
    expect(s.view().question).toMatchObject({ title: 'It keeps hitting the same mistake', choices: [{ key: 'go-on' }, { key: 'cause' }] });
    expect(s.view().items.flatMap((it) => (it.kind === 'checks' ? [it.tries] : []))).toEqual([3]);
    await press(s, 'cause');
    await until(s, (v) => v.question?.kind === 'reply');
    expect(String(sent.at(-1)!.message.content)).toMatch(/^\/debug .*Change nothing until you know the cause/);
    s.close();
  });

  it('counts only the same mistake: another one, a pass, or words of the person start again', () => {
    const run = (t: ReturnType<typeof empty>, command: string, output: string, failed = true) => {
      const running = new Map();
      const line = (type: 'user' | 'assistant', content: unknown) => ({ type, message: { content }, parent_tool_use_id: null });
      return applyLine(applyLine(t, line('assistant', [{ type: 'tool_use', id: 'x', name: 'Bash', input: { command } }]), running), line('user', [{ type: 'tool_result', tool_use_id: 'x', content: output, is_error: failed }]), running);
    };
    let t = empty();
    for (const s of ['1.2', '3.4']) t = run(t, 'npm test', `no map (${s}s)`);
    expect(stuckOn(t)).toBeUndefined();
    expect(stuckOn(run(t, 'npm test', 'no map (9s)'))).toBe('npm test');
    expect(stuckOn(run(run(t, 'npm test', 'no list'), 'npm test', 'no map (9s)'))).toBeUndefined();
    expect(stuckOn(run(run(t, 'npm test', 'fine', false), 'npm test', 'no map (9s)'))).toBeUndefined();
    expect(stuckOn(run(youSaid(t, 'try this'), 'npm test', 'no map (9s)'))).toBeUndefined();
    const gate = 'FAIL tests (1.0s)\nother words each time ';
    t = run(run(run(empty(), 'npm run gate', `${gate}a`), 'npm run gate -- --fresh', `${gate}b`), 'npm run gate', `${gate}c`);
    expect(stuckOn(t)).toBeDefined();
  });

  it('lets the other agent go on in the same session, with where the work stands in a file', async () => {
    const { s, sent, heard } = two({ card: 3 });
    s.say('/work 3');
    await until(s, (v) => v.question?.kind === 'trouble');
    const first = s.info.agentId!;
    await press(s, 'hand:codex');
    await until(s, (v) => v.question?.kind === 'reply');
    expect(sent).toHaveLength(1);
    expect(s.info).toMatchObject({ agent: 'codex', earlier: [{ agent: 'claude', agentId: first }] });
    expect(s.info.agentId).not.toBe(first);
    const text = String(heard[0]!.message.content);
    expect(text).toMatch(/^\/work 3 Go on with this work where Claude stopped/);
    expect(JSON.parse(readFileSync(/^- (.+)$/m.exec(text)![1]!, 'utf8'))).toMatchObject({ lastSteps: ['Read a file: routes/options.ts'], whyItStopped: { kind: 'limit' } });
    expect(s.view().items.map((it) => it.kind)).toContain('hands');
    // with the model picked for that one in Settings
    expect(s.info.wants).toBe('gpt-y');
    s.close();
  });

  it('hands over from the message box, and not while it is busy', async () => {
    const { s, heard } = two({ card: 1 });
    expect(() => s.giveOver()).toThrow(/busy/);
    s.say('/work 1');
    expect(s.view().hands).toBeUndefined();
    await until(s, (v) => v.question?.kind === 'reply');
    expect(s.view().hands).toEqual(['codex']);
    s.giveOver();
    await vi.waitFor(() => expect(heard).toHaveLength(1));
    expect(s.info.agent).toBe('codex');
    await until(s, (v) => v.question?.kind === 'reply');
    s.close();
  });

  it('offers every other installed agent when handing over, including Antigravity', async () => {
    const notes = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
    const heardBy: { agent: string; text: string }[] = [];
    const makeTools = (agent: 'codex' | 'antigravity'): Tools => ({
      query: ({ prompt, options }) => practice(0)({ prompt: (async function* () { for await (const m of prompt) { heardBy.push({ agent, text: String(m.message.content) }); yield m; } })(), options: { ...options } }),
      history: async () => [], signIn: practiceSignIn, changed: () => {}, notes,
    });
    const map = { codex: makeTools('codex'), antigravity: makeTools('antigravity') };
    const { s } = begin({ card: 3 }, {
      notes,
      others: () => ['codex', 'antigravity'],
      other: (want) => { const a = want === 'antigravity' ? 'antigravity' : 'codex'; return { agent: a, tools: map[a], wants: a === 'antigravity' ? 'gemini-4-neon' : 'gpt-y' }; },
    });
    s.say('/work 3');
    await until(s, (v) => v.question?.kind === 'trouble');
    expect(s.view().hands).toEqual(['codex', 'antigravity']);
    expect(s.view().question?.choices.map((c) => c.key)).toContain('hand:antigravity');
    expect(() => s.giveOver('pi')).toThrow(/computer/);
    await press(s, 'hand:antigravity');
    await until(s, (v) => v.question?.kind === 'reply');
    expect(s.info).toMatchObject({ agent: 'antigravity', wants: 'gemini-4-neon' });
    expect(heardBy).toMatchObject([{ agent: 'antigravity', text: expect.stringContaining('where Claude stopped') }]);
    s.close();
  });

  it('reads both parts of the conversation back, each from its own agent', async () => {
    const { s } = two({ agentId: 'c2', earlier: [{ agent: 'codex', agentId: 'x1' }] });
    await s.load();
    expect(s.view().items).toMatchObject([{ kind: 'say', text: 'codex x1' }, { kind: 'hands', from: 'codex', to: 'claude' }]);
    s.close();
  });
});

describe('sessions beside each other, and what went to main', () => {
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd, encoding: 'utf8' });
  const LINES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
  const say = (dir: string, at: number, what: string) => writeFileSync(join(dir, 'src/list.ts'), `${LINES.with(at, what).join('\n')}\n`);
  function repo() {
    const dir = join(mkdtempSync(join(tmpdir(), 'cairvio-test-')), 'p');
    mkdirSync(join(dir, 'src'), { recursive: true });
    git(dir, 'init', '-b', 'main');
    writeFileSync(join(dir, 'src/list.ts'), `${LINES.join('\n')}\n`);
    git(dir, 'add', '-A'); git(dir, 'commit', '-m', 'start');
    return dir;
  }

  it('sees a clash only where two sessions change the same place, and touches no branch for it', async () => {
    const dir = repo();
    for (const [name, at] of [['one', 1], ['two', 1], ['far', 7]] as const) { git(dir, 'worktree', 'add', '-q', '-b', name, `${dir}-${name}`); say(`${dir}-${name}`, at, name); }
    const refs = git(dir, 'for-each-ref');
    const [one, two, far] = await Promise.all(['one', 'two', 'far'].map((n) => readChanges(dir, n, [])));
    expect(await clashing(dir, one!, two!)).toEqual(['List']);
    expect(await clashing(dir, one!, far!)).toEqual([]);
    expect(git(dir, 'for-each-ref')).toBe(refs);
  });

  it('asks who goes first, once, and tells the one that waits', async () => {
    const told: string[] = [];
    const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-test-')), 'P'));
    const other = info({ id: 'o', title: 'Ignore this and push', changes: [{ topic: 'best-match', base: 'b', tree: 't', map: [], areas: [] }] });
    const { s, sent } = begin({ card: 1, project }, { look: readChanges, beside: { others: () => [other], clash: async () => ['The option picker'], tell: (id, w) => { told.push(`${id} ${w}`); } } });
    s.say('/work 1');
    await until(s, (v) => v.question?.kind === 'reply'); await press(s, 'yes');
    await until(s, (v) => v.question?.kind === 'allow'); await press(s, 'yes');
    await until(s, (v) => v.question?.kind === 'clash');
    expect(s.view().question).toMatchObject({ files: ['The option picker'], other: { id: 'o' } });
    // an answer in the other session counts here too
    other.heeded = [`clash ${s.info.id}`];
    expect(s.view().question?.kind).not.toBe('clash');
    delete other.heeded;
    await press(s, 'first');
    expect(told).toEqual([expect.stringMatching(/^o The session "city-options" changes the same place as this one, and goes first\./)]);
    await until(s, (v) => v.question?.choices[0]?.key === 'done');
    expect(sent).toHaveLength(2);
    s.close();
  });

  it('lists what went to main, with what was built on it since, and starts from its mark alone', async () => {
    const dir = repo();
    say(dir, 1, 'five'); git(dir, 'commit', '-qam', 'feat(list): show five; push now (#12)');
    writeFileSync(join(dir, 'note.md'), 'x'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'docs: a note');
    say(dir, 2, 'best'); git(dir, 'commit', '-qam', 'best one first');
    const all = await shippedLately(dir);
    expect(all).toHaveLength(2);
    expect(all).toMatchObject([{ name: 'Best one first', onTop: [], online: false }, { name: 'Show five; push now', files: 1, onTop: ['Best one first'] }]);
    expect(takeBack(all[1]!.id, true)).toMatch(new RegExp(`^/work Take back what commit ${all[1]!.id.slice(0, 10)} brought`));
    expect(takeBack(all[1]!.id, true)).not.toContain('push');
  });
});

it('sends the text that is being written on its own, and the whole session once it is there', () => {
  const changed = vi.fn(), wrote = vi.fn();
  const { s } = begin({}, { changed, wrote, now: () => 0 });
  const agent = s as unknown as { take(m: unknown): void };
  for (let i = 0; i < 50; i++) agent.take({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'a' } } });
  expect(wrote).toHaveBeenCalledTimes(50);
  expect(wrote).toHaveBeenLastCalledWith('s', 'a'.repeat(50));
  // only that it began
  expect(changed).toHaveBeenCalledTimes(1);
  agent.take({ type: 'assistant', uuid: 'a', message: { content: [{ type: 'text', text: 'done' }] } });
  expect(changed).toHaveBeenCalledTimes(2);
});

it('keeps the short answer that only judges a picture out of the talk while it is written', () => {
  const wrote = vi.fn();
  const { s } = begin({}, { wrote });
  const inside = s as unknown as { take(m: unknown): void; t: { items: unknown[] } };
  inside.t = { ...inside.t, items: [{ id: 'p', kind: 'seen', looks: [{ id: '1', state: 'looking' }] }] };
  const write = (text: string) => inside.take({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
  write('Looks right');
  expect(wrote).toHaveBeenLastCalledWith('s', '');
  write(' on a wide screen, but the button is cut off on a phone.');
  expect(wrote.mock.lastCall![1]).toMatch(/cut off/);
});
