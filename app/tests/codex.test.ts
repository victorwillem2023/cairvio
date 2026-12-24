import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { callsOf, codex, codexHistory, codexOnce, codexSignIn, findCodex, fromCodex, linesOf, toCodex, troubleOf, unwrapped } from '../src/engine/codex';
import { second } from '../src/engine/second';
import { GO_ON, Session, type Tools } from '../src/engine/session';
import type { SessionInfo } from '../src/shared/types';

vi.setConfig({ testTimeout: 30_000 });
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));

/**
 * A made-up Codex: a script that speaks the app server's language, with the messages the real one (0.179) sent when it was
 * tried against a made-up model. `say` holds what it answers to each turn; what it hears goes in a file.
 */
const FAKE = `
import { appendFileSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
const set = JSON.parse(process.env.FAKE);
const out = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
const T = 'th-1';
let turn = 0, asked = 900;
const waiting = new Map();
const ask = (method, params) => new Promise((done) => { const id = ++asked; waiting.set(id, done); out({ id, method, params: { threadId: T, turnId: 't' + turn, ...params } }); });
const note = (method, params) => out({ method, params: { threadId: T, turnId: 't' + turn, ...params } });
async function play() {
  for (const step of set.turns[turn - 1] ?? []) {
    if (step.item) { note('item/started', { item: { ...step.item, status: 'inProgress', aggregatedOutput: null } }); if (step.ask) { const r = await ask(step.ask.method, { itemId: step.item.id, ...step.ask.params }); appendFileSync(set.log, JSON.stringify({ answered: r }) + '\\n'); } note('item/completed', { item: step.item }); }
    else if (step.ask) { const r = await ask(step.ask.method, { itemId: 'x', ...step.ask.params }); appendFileSync(set.log, JSON.stringify({ answered: r }) + '\\n'); }
    else if (step.say) { note('item/agentMessage/delta', { itemId: 'm', delta: step.say }); note('item/completed', { item: { type: 'agentMessage', id: 'm', text: step.say } }); }
    else if (step.note) note(step.note.method, step.note.params);
    else if (step.fail) { note('turn/completed', { turn: { id: 't' + turn, status: 'failed', error: step.fail } }); return; }
  }
  note('turn/completed', { turn: { id: 't' + turn, status: 'completed', error: null } });
}
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  appendFileSync(set.log, line + '\\n');
  if (!m.method) { waiting.get(m.id)?.(m.result ?? m.error); return; }
  const trusted = existsSync(set.log + '.trusted');
  const result = {
    initialize: {}, 'account/read': { account: set.account === undefined ? { type: 'chatgpt' } : set.account, requiresOpenaiAuth: true },
    'thread/start': { thread: { id: T }, model: 'gpt-x' }, 'thread/resume': { thread: { id: T }, model: 'gpt-x' }, 'turn/start': { turn: { id: 't' + (turn + 1), status: 'inProgress' } },
    'account/rateLimits/read': { rateLimits: { primary: { usedPercent: 100, resetsAt: 1900000000 }, secondary: { usedPercent: 40, resetsAt: 1950000000 } } },
    'hooks/list': { data: [{ hooks: [...['userPromptSubmit', 'preToolUse'].map((eventName) => ({ eventName, source: 'project', command: set.hook ?? 'node workflow/scripts/stop-points.mjs', enabled: true, trustStatus: trusted ? 'trusted' : 'untrusted' })), ...(set.hooks ?? [])] }] },
    'model/list': { data: [{ model: 'gpt-z', displayName: 'Z', description: '', hidden: false, isDefault: false }, { model: 'gpt-own', displayName: 'Own', description: '', hidden: false, isDefault: true }] },
    'skills/list': { data: [{ cwd: '', skills: set.skills ?? [], errors: [] }] }, 'thread/read': { thread: { turns: set.saved ?? [] } }, 'account/login/start': { authUrl: 'https://auth.example/x' },
  }[m.method];
  if (m.id !== undefined) out({ id: m.id, result: result ?? {} });
  if (m.method === 'turn/start') { turn++; note('turn/started', { turn: { id: 't' + turn } }); void play(); }
  if (m.method === 'account/login/start') out({ method: 'account/login/completed', params: { success: true } });
});
`;

function fake(set: Record<string, unknown>) {
  const dir = temp();
  const script = join(dir, 'codex.mjs');
  const log = join(dir, 'log.txt');
  writeFileSync(script, FAKE);
  writeFileSync(log, '');
  const heard = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { method?: string; params?: Record<string, never>; answered?: unknown });
  return { program: () => ({ command: process.execPath, args: [script] }), env: { ...process.env, FAKE: JSON.stringify({ log, ...set }) }, heard, log, dir };
}

function session(set: Record<string, unknown>, guarded = false, info: Partial<SessionInfo> = {}, more: Partial<Tools> = {}) {
  const f = fake(set);
  const tools: Tools = { query: codex(f.program, () => guarded), history: codexHistory(f.program, f.env), signIn: async () => true, changed: () => {}, env: f.env, ...more };
  const s = new Session({ id: 's', project: f.dir, title: 'T', agent: 'codex', state: 'quiet', stages: [], updated: 0, ...info }, tools);
  const until = (kind: string | null) => vi.waitFor(() => { const v = s.view(); if ((v.question?.kind ?? null) !== kind || v.state === 'working') throw Error(JSON.stringify([v.state, v.question])); return v; }, { timeout: 15_000, interval: 10 });
  return { s, until, ...f };
}
const run = (id: string, command: string, output: string, exitCode = 0) => ({ type: 'commandExecution', id, command, commandActions: [{ type: 'unknown', command }], aggregatedOutput: output, exitCode, status: exitCode ? 'failed' : 'completed' });

describe('Codex as the agent', () => {
  it('plays a turn as the same timeline, in the same session the next time', async () => {
    const { s, until, heard } = session({ turns: [[
      { item: run('c1', "/bin/bash -lc 'npm run gate'", 'ok   tests (1.0s)\ngate passed in 2.0s, 1 changed files') },
      { item: { type: 'fileChange', id: 'c2', status: 'completed', changes: [{ path: 'src/a.ts', kind: { type: 'update' }, diff: '@@ -1 +1 @@\n-hi\n+hello\n' }, { path: 'src/b.ts', kind: { type: 'add' }, diff: 'new\n' }] } },
      { say: 'It works.\n\nNeeded from you: say "done" when it is right.' },
    ], [{ say: 'Bye.' }]] });
    s.say('/work 7');
    const v = await until('reply');
    expect(v).toMatchObject({ model: 'gpt-x', account: 'plan', agentId: 'th-1', question: { choices: [{ key: 'done' }] } });
    expect(v.stages).toEqual(['check']);
    expect(v.items.flatMap((it) => (it.kind === 'work' ? it.steps.map((x) => [x.kind, x.state, x.patch]) : []))).toEqual([['run', 'ok', undefined], ['change', 'ok', '-hi\n+hello'], ['change', 'ok', '+new']]);
    s.say('done');
    await until(null);
    const turns = heard().filter((h) => h.method === 'turn/start').map((h) => (h.params as unknown as { input: { text: string }[] }).input[0]!.text);
    expect(turns).toEqual(['$work 7', 'done']);
    // whatever the person's own Codex settings say, it works in the project by itself, and its own reviewer looks at the rest
    expect(heard().find((h) => h.method === 'thread/start')?.params).toMatchObject({ sandbox: 'workspace-write', approvalPolicy: 'on-request', approvalsReviewer: 'auto_review' });
    s.close();
  });

  it('knows how much its talk holds, which Codex says beside it', async () => {
    const { s, until } = session({ turns: [[{ note: { method: 'thread/tokenUsage/updated', params: { tokenUsage: { total: { totalTokens: 900_000 }, last: { totalTokens: 120_000 }, modelContextWindow: 272_000 } } } }, { say: 'Hi.' }]] });
    s.say('one');
    await until(null);
    expect(s.info.holds).toMatchObject({ tokens: 120_000 });
    s.close();
  });

  it('asks before each step when the person wants that, also from the next words on', async () => {
    let asks = true;
    const { s, until, heard } = session({ turns: [[{ say: 'Hi.' }], [{ say: 'Bye.' }]] }, false, {}, { asks: () => asks });
    s.say('one');
    await until(null);
    expect(heard().find((h) => h.method === 'thread/start')?.params).toMatchObject({ sandbox: 'read-only', approvalsReviewer: 'user' });
    asks = false; s.asksChanged();
    s.say('two');
    await until(null);
    await vi.waitFor(() => { expect(heard().filter((h) => h.method === 'turn/start').at(-1)?.params).toMatchObject({ approvalsReviewer: 'auto_review', sandboxPolicy: { type: 'workspaceWrite' } }); });
    s.close();
  });

  it('takes the model the person picks with the next words', async () => {
    const { s, until, heard } = session({ turns: [[{ say: 'Hi.' }], [{ say: 'Bye.' }], [{ say: 'Again.' }]] }, false, {}, { models: { list: () => [{ value: 'gpt-y', name: 'Y', about: '' }], keep: () => {} } });
    s.say('one');
    await until(null);
    await s.useModel('gpt-y');
    s.say('two');
    await vi.waitFor(() => { expect(heard().filter((h) => h.method === 'turn/start').at(-1)?.params).toMatchObject({ model: 'gpt-y' }); });
    await until(null);
    // Codex holds on to a model it was given, so its own one is asked for by name
    await s.useModel();
    s.say('three');
    await vi.waitFor(() => { expect(heard().filter((h) => h.method === 'turn/start')).toHaveLength(3); });
    expect(heard().filter((h) => h.method === 'turn/start').at(-1)?.params).toMatchObject({ model: 'gpt-own' });
    s.close();
  });

  it('shows a step that its own reviewer refused, with the reason', async () => {
    const review = (status: string, rationale: string) => ({ note: { method: 'item/autoApprovalReview/completed', params: { targetItemId: 'x', review: { status, rationale } } } });
    const { s, until } = session({ turns: [[review('approved', 'Fine to do'), review('denied', 'It deletes files outside the project'), { say: 'Hi.' }]] });
    s.say('one');
    const said = (await until(null)).items.flatMap((it) => (it.kind === 'say' ? [it.text] : [])).join('\n');
    expect(said).toContain('It deletes files outside the project');
    expect(said).not.toContain('Fine to do');
    s.close();
  });

  it('answers one question in a fixed form, only reading and without asking anything', async () => {
    const f = fake({ turns: [[{ ask: { method: 'item/commandExecution/requestApproval', params: { command: 'rm -rf x' } } }, { say: '{"points":[{"what":"It breaks","why":"","where":"","weight":"fix"}]}' }]] });
    const look = second(codexOnce(f.program), f.env);
    expect(await look({ folder: f.dir, patch: '+x', files: [], asked: 'five' })).toEqual([{ what: 'It breaks', why: '', weight: 'fix' }]);
    expect(f.heard().find((h) => h.method === 'thread/start')?.params).toMatchObject({ sandbox: 'read-only', approvalPolicy: 'never', ephemeral: true });
    expect(f.heard().find((h) => h.method === 'turn/start')?.params).toMatchObject({ outputSchema: { required: ['points'] } });
    expect(f.heard().flatMap((h) => (h.answered ? [h.answered] : []))).toEqual([{ decision: 'decline' }]);
  });

  it('names the one skill it means when several have that name', async () => {
    const dir = temp();
    const at = (name: string, scope: string, text: string, enabled = true) => { const path = join(dir, `${name}-${scope}.md`); writeFileSync(path, text); return { name, path, scope, enabled }; };
    const old = 'Read .claude/skills/work/SKILL.md from the project root.', own = 'Load the pinned instructions by running:\ncairvio skill show work';
    const { s, until, heard } = session({ skills: [at('work', 'system', own, false), at('work', 'repo', old), at('work', 'user', own), at('tidy', 'user', 'mine'), at('tidy', 'repo', 'ours')], turns: [[{ say: 'Hello.' }], [{ say: 'Hello.' }], [{ say: 'Hello.' }]] });
    s.say('/work 7');
    await until(null);
    s.say('and the map?');
    await until(null);
    s.say('/tidy');
    await until(null);
    expect(heard().filter((h) => h.method === 'turn/start').map((h) => (h.params as unknown as { input: object[] }).input.slice(1))).toEqual([[{ type: 'skill', name: 'work', path: join(dir, 'work-user.md') }], [], [{ type: 'skill', name: 'tidy', path: join(dir, 'tidy-repo.md') }]]);
    s.close();
  });

  it('asks the person before a command or a change goes through, and passes on exactly that answer', async () => {
    const need = (id: string) => ({ item: run(id, `touch ${id}`, ''), ask: { method: 'item/commandExecution/requestApproval', params: { command: `/bin/bash -lc 'touch ${id}'`, reason: 'Outside the folder' } } });
    const { s, until, heard } = session({ turns: [[need('a'), need('b'), need('c'), { ask: { method: 'item/tool/requestUserInput', params: { questions: [{ id: 'q1', question: 'Which one?', options: [{ label: 'Left' }, { label: 'Right' }] }] } } }, { ask: { method: 'item/permissions/requestApproval', params: {} } }]] });
    s.say('go');
    for (const key of ['yes', 'no', 'always']) {
      const v = await until('allow');
      expect(v.question).toMatchObject({ title: 'May it run this?', detail: expect.stringMatching(/^touch [abc]$/), why: 'Outside the folder' });
      await s.answer(v.question!.id, [key]);
    }
    await s.answer((await until('pick')).question!.id, ['Right']);
    await until(null);
    expect(heard().flatMap((h) => (h.answered ? [h.answered] : []))).toEqual([
      { decision: 'accept' }, { decision: 'decline' }, { decision: 'acceptForSession' }, { answers: { q1: { answers: ['Right'] } } }, expect.objectContaining({ code: -32601 }),
    ]);
    s.close();
  });

  it('asks before it changes a file too', async () => {
    const edit = (id: string) => ({ item: { type: 'fileChange', id, status: 'completed', changes: [{ path: `src/${id}.ts`, kind: { type: 'update' }, diff: '@@ -1 +1 @@\n-hi\n+hello\n' }] }, ask: { method: 'item/fileChange/requestApproval', params: {} } });
    const { s, until, heard } = session({ turns: [[edit('a'), edit('b')]] });
    s.say('go');
    for (const [key, file] of [['no', 'src/a.ts'], ['yes', 'src/b.ts']] as const) {
      const v = await until('allow');
      expect(v.question).toMatchObject({ title: 'May it change this file?', detail: file });
      expect(heard().filter((h) => h.answered)).toHaveLength(key === 'no' ? 0 : 1);
      await s.answer(v.question!.id, [key]);
    }
    await until(null);
    expect(heard().flatMap((h) => (h.answered ? [h.answered] : []))).toEqual([{ decision: 'decline' }, { decision: 'accept' }]);
    s.close();
  });

  it('says when the plan is used up, and when it opens again', async () => {
    const { s, until } = session({ turns: [[{ fail: { message: 'limit', codexErrorInfo: 'usageLimitExceeded' } }]] });
    s.say('go');
    expect((await until('trouble')).question).toMatchObject({ title: 'Your Codex plan is used up for now', choices: [{ key: 'go-on' }, { key: 'later' }] });
    s.close();
  });

  it('starts nothing until the stop points are approved, and then says the same words again', async () => {
    const { s, until, heard, log } = session({ turns: [[{ say: 'Hello.' }]] }, true);
    s.say('/work 7');
    expect((await until('trouble')).question).toMatchObject({ title: 'Codex doesn’t follow Cairvio’s stop points here yet' });
    await s.answer(s.view().question!.id, ['go-on']);
    await until('trouble');
    expect(heard().some((h) => h.method === 'turn/start' || h.method === 'thread/start')).toBe(false);
    writeFileSync(`${log}.trusted`, '');
    await s.answer(s.view().question!.id, ['go-on']);
    await until(null);
    expect(heard().filter((h) => h.method === 'turn/start').map((h) => (h.params as unknown as { input: { text: string }[] }).input[0]!.text)).toEqual(['$work 7']);
    s.close();
  });

  it('gets nothing anymore after an early Stop, and hears the words later without the yes', async () => {
    const { s, until, heard } = session({ turns: [[{ say: 'fine' }]] });
    s.say('two'); s.say('commit');
    // its program is on its way, and nothing came back yet
    await new Promise((r) => setTimeout(r, 5));
    await s.stop();
    expect(s.view()).toMatchObject({ question: { kind: 'trouble' } });
    // pressed twice, "Go on" still stands there
    await s.stop();
    expect(s.view()).toMatchObject({ question: { kind: 'trouble' } });
    s.say('four');
    await until(null);
    const words = JSON.stringify(heard().filter((h) => h.method === 'turn/start' || h.method === 'turn/steer').map((h) => h.params));
    expect(words).toContain('two'); expect(words).toContain('four');
    expect(words.replace('Any yes to a commit or a push', '')).not.toContain('commit');
    expect(heard().filter((h) => h.method === 'turn/start')).toHaveLength(1);
    s.close();
  });

  it('takes a message back that waits behind another one', async () => {
    const f = fake({ turns: [[{ say: 'one' }]] });
    const say = (content: string, uuid: string) => ({ type: 'user' as const, uuid: uuid as `${string}-${string}-${string}-${string}-${string}`, message: { role: 'user' as const, content }, parent_tool_use_id: null });
    const q = codex(f.program, () => false)({ prompt: (async function* () { yield say('one', 'a'); yield say('two', 'b'); })(), options: { cwd: f.dir, env: f.env } });
    let back: unknown;
    setTimeout(() => { void q.cancelAsyncMessage!('b').then((r) => { back = r; }); }, 0);
    for await (const _ of q);
    expect(back).toBe(true);
    expect(JSON.stringify(f.heard())).not.toContain('"two"');
    expect(await q.cancelAsyncMessage!('a')).toBe(false);
  });

  it('asks only for the stop points of today when older ones were left beside them', async () => {
    const old = { source: 'project', command: 'node workflow/scripts/stop-points.mjs --codex', enabled: true, trustStatus: 'untrusted' };
    const now = (trustStatus: string, eventName = 'preToolUse', matcher = 'Bash|apply_patch') => ({ eventName, matcher, source: 'project', command: 'cairvio stop-points --codex || exit 2', enabled: true, trustStatus });
    const good = session({ hooks: [old, now('trusted'), now('trusted', 'userPromptSubmit', '*')], turns: [[{ say: 'Hello.' }]] }, true);
    good.s.say('go');
    await good.until(null);
    good.s.close();
    // one not approved, one missing, and one that looks at nothing but edits
    for (const hooks of [[old, now('trusted'), now('untrusted', 'userPromptSubmit')], [now('trusted', 'userPromptSubmit')], [now('trusted', 'userPromptSubmit'), now('trusted', 'preToolUse', 'apply_patch')], [now('trusted', 'userPromptSubmit'), now('trusted', 'preToolUse', 'BashOutput|not-Bash')]]) {
      const half = session({ hooks, turns: [] }, true);
      half.s.say('go');
      await half.until('trouble');
      half.s.close();
    }
  });

  it('still has the first words after the program closed before Codex could hear them', async () => {
    const first = session({ turns: [] }, true);
    first.s.say('/work 7');
    await first.until('trouble');
    const kept = JSON.parse(JSON.stringify(first.s.info)) as SessionInfo;
    first.s.close();
    const f = fake({ turns: [[{ say: 'Hello.' }]] });
    writeFileSync(`${f.log}.trusted`, '');
    const again = new Session(kept, { query: codex(f.program, () => true), env: f.env, history: async () => [], signIn: async () => true, changed: () => {} });
    await again.load();
    expect(again.view().items).toMatchObject([{ kind: 'you', text: '/work 7' }, { kind: 'trouble', trouble: { kind: 'hooks' } }]);
    await again.answer(again.view().question!.id, ['go-on']);
    await vi.waitFor(() => { expect(again.view().items.at(-1)).toMatchObject({ kind: 'say', text: 'Hello.' }); }, { timeout: 10_000 });
    expect(f.heard().filter((h) => h.method === 'turn/start').map((h) => (h.params as unknown as { input: { text: string }[] }).input[0]!.text)).toEqual(['$work 7']);
    expect(again.info.unheard).toBeUndefined();
    again.close();
  });

  it('doesn’t take a yes from before a restart for a new one', async () => {
    const first = session({ turns: [] }, true);
    first.s.say('push');
    await first.until('trouble');
    const kept = JSON.parse(JSON.stringify(first.s.info)) as SessionInfo;
    first.s.close();
    const f = fake({ turns: [[{ say: 'Hello.' }]] }), notes = temp();
    writeFileSync(`${f.log}.trusted`, '');
    const again = new Session(kept, { query: codex(f.program, () => true), env: f.env, history: async () => [], signIn: async () => true, changed: () => {}, notes });
    await again.load();
    await again.answer(again.view().question!.id, ['go-on']);
    await vi.waitFor(() => { expect(again.view().items.at(-1)).toMatchObject({ kind: 'say', text: 'Hello.' }); }, { timeout: 10_000 });
    const [heard] = f.heard().filter((h) => h.method === 'turn/start').map((h) => (h.params as unknown as { input: { text: string }[] }).input[0]!.text);
    expect(heard).toContain(GO_ON);
    expect(saidInPrompt(heard)).toMatchObject({ commit: false, push: false });
    expect(JSON.parse(readFileSync(/^- (.*handed-\d+\.json)$/m.exec(heard!)![1]!, 'utf8'))).toEqual({ notHeardYet: 'push' });
    again.close();
  });

  it('asks to sign in first when nobody is', async () => {
    const { s, until } = session({ account: null, turns: [] });
    s.say('go');
    expect((await until('trouble')).question).toMatchObject({ title: 'Codex needs you to sign in' });
    s.close();
    const f = fake({ turns: [] });
    const opened: string[] = [];
    expect(await codexSignIn(f.program, f.env, (u) => opened.push(u))()).toBe(true);
    expect(opened).toEqual(['https://auth.example/x']);
  });

  it('says it when Codex closes halfway', async () => {
    const f = temp();
    const s = new Session({ id: 's', project: f, title: 'T', agent: 'codex', state: 'quiet', stages: [], updated: 0 }, { query: codex(() => ({ command: process.execPath, args: ['-e', 'console.error("no such model");process.exit(1)'] })), history: async () => [], signIn: async () => true, changed: () => {} });
    s.say('go');
    await vi.waitFor(() => { expect(s.view().question).toMatchObject({ kind: 'trouble', title: 'It stopped halfway' }); }, { timeout: 10_000 });
  });

  it('reads a saved conversation back', async () => {
    const saved = [{ id: 't1', status: 'completed', items: [{ type: 'userMessage', id: 'u', content: [{ type: 'text', text: '$work 7' }] }, { type: 'reasoning', id: 'r' }, run('c1', 'npm run gate', 'FAIL tests (1.0s)', 1), { type: 'agentMessage', id: 'a', text: 'Hm.' }] }];
    const f = fake({ saved });
    expect(await codexHistory(f.program, f.env)('th-1')).toEqual(await linesOf(saved as never));
    const { s } = session({ saved, turns: [] }, false, { agentId: 'th-1' });
    await s.load();
    expect(s.view().items.map((it) => it.kind)).toEqual(['you', 'work', 'checks', 'say']);
    expect(s.view().items[0]).toMatchObject({ text: '/work 7' });
  });
});

describe('reading Codex', () => {
  it('takes the command out of the shell it runs in', () => {
    expect(unwrapped("/bin/bash -lc 'npm run gate'")).toBe('npm run gate');
    expect(unwrapped(`/bin/zsh -lc 'echo '"'"'hi'"'"''`)).toBe("echo 'hi'");
    expect(unwrapped('"C:\\Program Files\\PowerShell\\7\\pwsh.exe" -NoProfile -Command "git push"')).toBe('git push');
    expect(unwrapped('"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command \'npm run gate\'')).toBe('npm run gate');
    expect(unwrapped('git push')).toBe('git push');
    // the way the real one (on Windows) wrote these three
    const shell = String.raw`"C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command `;
    expect(unwrapped(shell + String.raw`"Write-Output '\\\\server\\share\\a.txt'"`)).toBe(String.raw`Write-Output '\\server\share\a.txt'`);
    expect(unwrapped(shell + String.raw`"Write-Output 'C:\\"'$Recycle.Bin'"' \"two words\""`)).toBe(String.raw`Write-Output 'C:\$Recycle.Bin' "two words"`);
    expect(unwrapped(shell + String.raw`"Write-Output \"C:\\My Files\\a.txt\""`)).toBe(String.raw`Write-Output "C:\My Files\a.txt"`);
    expect(unwrapped('bash scripts/x.sh')).toBe('bash scripts/x.sh');
  });

  it('shows reading and searching as such, and keeps what it does not know quiet', () => {
    const act = (a: object) => callsOf({ type: 'commandExecution', id: 'x', command: 'cat a', commandActions: [a], status: 'completed' })[0]!.name;
    expect(act({ type: 'read', path: '/p/a.ts' })).toBe('Read');
    expect(act({ type: 'search', query: 'max' })).toBe('Grep');
    expect(callsOf({ type: 'reasoning', id: 'r' })).toEqual([]);
  });

  it('knows a skill by a $, and only at the front', () => {
    expect(toCodex('/work 12')).toBe('$work 12');
    expect(toCodex('/home/x is the folder')).toBe('/home/x is the folder');
    expect(fromCodex('$work 12')).toBe('/work 12');
    expect(fromCodex('$5 is enough')).toBe('$5 is enough');
  });

  it('tells a used-up plan from a lost sign-in and a lost connection', () => {
    expect([troubleOf('usageLimitExceeded'), troubleOf('unauthorized'), troubleOf({ httpConnectionFailed: { httpStatusCode: null } }), troubleOf('sandboxError'), troubleOf(null)]).toEqual(['rate_limit', 'authentication_failed', 'offline', null, null]);
  });

  it('finds Codex in the path, and the script behind it on Windows', () => {
    const dir = temp();
    expect(findCodex({ PATH: dir }, false)).toBeNull();
    writeFileSync(join(dir, 'codex'), ''); chmodSync(join(dir, 'codex'), 0o755);
    // a drive's colon would split the path
    if (process.platform !== 'win32') expect(findCodex({ PATH: `/nowhere:${dir}` }, false)).toEqual({ command: join(dir, 'codex'), args: [] });
    const script = join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    mkdirSync(join(script, '..'), { recursive: true }); writeFileSync(script, ''); writeFileSync(join(dir, 'codex.cmd'), '');
    expect(findCodex({ Path: dir }, true)).toEqual({ command: 'node', args: [script] });
  });
});
