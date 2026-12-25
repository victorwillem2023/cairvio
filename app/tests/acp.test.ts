import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { acp, acpHistory, acpOnce, formed, toolsOf, troubleIn, type AcpAgent } from '../src/engine/acp';
import { findOpenCode, openCodeAgent, openCodeFits } from '../src/engine/opencode';
import { Session, type Tools } from '../src/engine/session';
import type { SessionInfo } from '../src/shared/types';

vi.setConfig({ testTimeout: 30_000 });
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));

/**
 * A made-up agent that speaks the Agent Client Protocol, with the messages the real OpenCode (2.6.7) sent when it was tried
 * against a made-up model. `turns` holds what it does with each prompt; what it hears goes in a file.
 */
const FAKE = `
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const set = JSON.parse(process.env.FAKE);
const out = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n');
const S = 'ses-1';
let turn = 0, asked = 900, stop = null;
const waiting = new Map();
const ask = (method, params) => new Promise((done) => { const id = ++asked; waiting.set(id, done); out({ id, method, params: { sessionId: S, ...params } }); });
const update = (u) => out({ method: 'session/update', params: { sessionId: S, update: u } });
let modelNow = 'a/own', thoughtNow = 'high';
const options = () => [
  { id: 'model', category: 'model', type: 'select', currentValue: modelNow, options: [{ value: 'a/own', name: 'Own' }, { value: 'a/other', name: 'Other', description: 'Fast' }] },
  { id: 'thought_level', category: 'thought_level', type: 'select', currentValue: thoughtNow, options: [{ value: 'low', name: 'Low' }, { value: 'medium', name: 'Medium' }, { value: 'high', name: 'High' }, { value: 'xhigh', name: 'Extra' }] },
];
async function play(id) {
  let reason = 'end_turn';
  const cancelled = new Promise((r) => { stop = () => r('cancelled'); });
  for (const step of set.turns[turn - 1] ?? []) {
    if (step.say) update({ sessionUpdate: 'agent_message_chunk', messageId: step.id ?? 'm' + turn, content: { type: 'text', text: step.say } });
    if (step.update) update(step.update);
    if (step.ask) { const r = await Promise.race([ask(step.ask.method, step.ask.params), cancelled]); appendFileSync(set.log, JSON.stringify({ answered: r }) + '\\n'); }
    if (step.wait) reason = await cancelled;
    if (step.fail) { out({ id, error: step.fail }); return; }
  }
  stop = null;
  out({ id, result: { stopReason: reason } });
}
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  appendFileSync(set.log, line + '\\n');
  if (!m.method) { waiting.get(m.id)?.(m.result ?? m.error); return; }
  if (m.method === 'session/cancel') { stop?.(); return; }
  if (m.method === 'session/new' && set.locked) { out({ id: m.id, error: { code: -32000, message: 'Authentication required' } }); return; }
  if (m.method === 'session/prompt') { turn++; void play(m.id); return; }
  if (m.method === 'session/load') for (const u of set.saved ?? []) update(u);
  if (m.method === 'session/set_config_option') { if (m.params.configId === 'thought_level') thoughtNow = m.params.value; else modelNow = m.params.value; }
  const result = {
    initialize: { protocolVersion: 1, agentCapabilities: { loadSession: true, mcpCapabilities: { http: true, sse: false }, sessionCapabilities: { resume: {}, delete: {} } }, _meta: { steering: { supported: !set.still } } },
    'session/new': { sessionId: S, configOptions: options() }, 'session/resume': { configOptions: options() },
    'session/set_config_option': { configOptions: options() }, '_session/steering': { outcome: 'injected' },
  }[m.method];
  out({ id: m.id, result: result ?? {} });
});
`;

function fake(set: Record<string, unknown>, more: Partial<AcpAgent> = {}) {
  const dir = temp();
  const script = join(dir, 'agent.mjs');
  const log = join(dir, 'log.txt');
  writeFileSync(script, FAKE);
  writeFileSync(log, '');
  const heard = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { method?: string; params: Record<string, unknown>; answered?: unknown });
  const agent: AcpAgent = { find: () => ({ command: process.execPath, args: [script] }), args: [], name: 'OpenCode', ...more };
  return { agent, env: { ...process.env, FAKE: JSON.stringify({ log, ...set }) }, heard, dir };
}

function session(set: Record<string, unknown>, more: Partial<Tools> = {}, agent: Partial<AcpAgent> = {}, info: Partial<SessionInfo> = {}) {
  const f = fake(set, agent);
  const s = new Session({ id: 's', project: f.dir, title: 'T', state: 'quiet', stages: [], updated: 0, ...info }, { query: acp(f.agent), history: acpHistory(f.agent, f.env), signIn: async () => true, changed: () => {}, env: f.env, ...more });
  const until = (kind: string | null) => vi.waitFor(() => { const v = s.view(); if ((v.question?.kind ?? null) !== kind || v.state === 'working') throw Error(JSON.stringify([v.state, v.question])); return v; }, { timeout: 15_000, interval: 10 });
  return { ...f, s, until };
}

const step = (id: string, u: object) => ({ update: { sessionUpdate: 'tool_call_update', toolCallId: id, ...u } });
const run = (id: string, command: string, output: string, status = 'completed') => [
  { update: { sessionUpdate: 'tool_call', toolCallId: id, name: 'shell', title: 'shell', kind: 'execute', status: 'pending', rawInput: { cwd: '/p' } } },
  step(id, { kind: 'execute', title: command, status: 'in_progress', rawInput: { command } }),
  step(id, { status, content: [{ type: 'content', content: { type: 'text', text: output } }] }),
];
const permission = (id: string, command: string) => ({ ask: { method: 'session/request_permission', params: {
  toolCall: { toolCallId: id, name: 'shell', title: command, kind: 'execute', status: 'pending', rawInput: { command } },
  options: [{ optionId: 'once', kind: 'allow_once', name: 'Allow once' }, { optionId: 'always', kind: 'allow_always', name: 'Always allow' }, { optionId: 'reject', kind: 'reject_once', name: 'Reject' }],
} } });
const answers = (f: { heard: () => { answered?: unknown }[] }) => f.heard().filter((h) => 'answered' in h).map((h) => h.answered);

describe('an agent over ACP', () => {
  it('shows what it says and does, and a step that a stop point refused as failed', async () => {
    const { s, until } = session({ turns: [[{ say: 'I will ' }, { say: 'look.' }, ...run('c1', 'git commit -m x', 'Stop point: this commit waits for the owner.', 'failed'), { say: 'It waits.', id: 'm9' }]] });
    s.say('go');
    const v = await until(null);
    expect(v.items).toMatchObject([{ kind: 'you' }, { kind: 'say', text: 'I will look.' }, { kind: 'work', steps: [{ kind: 'run', state: 'failed', detail: 'git commit -m x' }] }, { kind: 'say', text: 'It waits.' }]);
    expect(v.model).toBe('a/own');
    expect(s.info.agentId).toBe('ses-1');
    s.close();
  });

  it('lets only the person answer, and a yes for good covers only what was shown', async () => {
    const f = session({ turns: [[permission('c1', 'npm test'), permission('c2', 'npm test'), permission('c3', 'npm run other'), { ask: { method: 'fs/write_text_file', params: { path: '/x', content: '' } } }]] });
    f.s.say('go');
    let v = await f.until('allow');
    expect(v.question).toMatchObject({ title: 'May it run this?', detail: 'npm test' });
    await f.s.answer(v.question!.id, ['always']);
    v = await vi.waitFor(() => { const now = f.s.view(); expect(now.question).toMatchObject({ detail: 'npm run other' }); return now; }, { timeout: 10_000 });
    await f.s.answer(v.question!.id, ['no']);
    await f.until(null);
    // the agent's own "always" is never used: it would hold in other sessions too
    expect(answers(f)).toMatchObject([{ outcome: { optionId: 'once' } }, { outcome: { optionId: 'once' } }, { outcome: { optionId: 'reject' } }, { code: -32601 }]);
    f.s.close();
  });

  it('says in which folder a command runs, and a yes for good to it holds only there', async () => {
    const there = (id: string, workdir: string) => ({ ask: { method: 'session/request_permission', params: { ...permission(id, '').ask.params, toolCall: { toolCallId: id, name: 'bash', title: 'rm -rf data', kind: 'execute', status: 'pending', rawInput: { command: 'rm -rf data', workdir } } } } });
    const f = session({ turns: [[there('c1', '/p/app'), there('c2', '/p/other')]] });
    f.s.say('go');
    const v = await f.until('allow');
    expect(v.question).toMatchObject({ detail: 'cd "/p/app" && rm -rf data' });
    await f.s.answer(v.question!.id, ['always']);
    await vi.waitFor(() => expect(f.s.view().question).toMatchObject({ detail: 'cd "/p/other" && rm -rf data' }), { timeout: 10_000 });
    f.s.close();
  });

  it('a yes for good to one file isn’t one to another, or to deleting it', async () => {
    const change = (id: string, kind: string, path: string) => ({ ask: { method: 'session/request_permission', params: { ...permission(id, '').ask.params, toolCall: { toolCallId: id, name: kind, title: path, kind, status: 'pending', rawInput: { path }, locations: [{ path }] } } } });
    const f = session({ turns: [[change('c1', 'edit', '/p/a.ts'), change('c2', 'edit', '/p/a.ts'), change('c3', 'edit', '/p/.git/hooks/pre-commit'), change('c4', 'delete', '/p/a.ts')]] });
    f.s.say('go');
    await f.s.answer((await f.until('allow')).question!.id, ['always']);
    for (const n of [2, 3]) {
      const v = await vi.waitFor(() => { expect(answers(f)).toHaveLength(n); const now = f.s.view(); expect(now.question?.kind).toBe('allow'); return now; }, { timeout: 10_000 });
      await f.s.answer(v.question!.id, ['no']);
    }
    await vi.waitFor(() => { expect(answers(f)).toMatchObject(['once', 'once', 'reject', 'reject'].map((optionId) => ({ outcome: { optionId } }))); });
    f.s.close();
  });

  it('brings a question of the agent to the person, words of their own included', async () => {
    const field = { type: 'string', title: 'Colour', description: 'Which colour?', oneOf: [{ const: 'r', title: 'Red' }, { const: 'b', title: 'Blue' }] };
    const f = session({ turns: [[{ ask: { method: 'elicitation/create', params: { mode: 'form', toolCallId: 'q', message: 'Questions', requestedSchema: { type: 'object', properties: { q0: field, q0_custom: { type: 'string' } } } } } }]] });
    f.s.say('go');
    const v = await f.until('pick');
    expect(v.question).toMatchObject({ title: 'Which colour?', choices: [{ label: 'Red' }, { label: 'Blue' }] });
    await f.s.answer(v.question!.id, ['Blue']);
    await f.until(null);
    expect(answers(f)).toEqual([{ action: 'accept', content: { q0: 'b' } }]);
    f.s.close();
  });

  it('stops when asked, and says no to what still waited', async () => {
    const f = fake({ turns: [[{ say: 'busy' }, { wait: true }]] });
    const got: string[] = [];
    const q = acp(f.agent)({ prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: 'go' }, parent_tool_use_id: null }; await new Promise((r) => { setTimeout(r, 5000).unref(); }); })(), options: { cwd: f.dir, env: f.env } });
    for await (const m of q) { got.push(m.type); if (m.type === 'stream_event') void q.interrupt(); if (m.type === 'result') { expect(m.is_error).toBe(false); break; } }
    expect(got).toEqual(['system', 'stream_event', 'assistant', 'result']);
  });

  it('says no to a step that waited when it is stopped', async () => {
    const f = session({ turns: [[permission('c1', 'npm test'), { wait: true }]] });
    f.s.say('go');
    await f.until('allow');
    void f.s.stop();
    await vi.waitFor(() => { expect(f.heard()).toContainEqual(expect.objectContaining({ result: { outcome: { outcome: 'selected', optionId: 'reject' } } })); }, { timeout: 10_000 });
    f.s.close();
  });

  it('never starts on words that were stopped before the agent was ready, or while they waited', async () => {
    const say = (content: string) => ({ type: 'user' as const, message: { role: 'user' as const, content }, parent_tool_use_id: null });
    const early = fake({ turns: [[{ say: 'one' }], [{ say: 'two' }]] });
    let go: () => void = () => undefined;
    const pressed = new Promise<void>((r) => { go = r; });
    const q = acp(early.agent)({ prompt: (async function* () { yield say('one'); await pressed; yield say('two'); })(), options: { cwd: early.dir, env: early.env } });
    const prompts = (f: typeof early) => f.heard().filter((h) => h.method === 'session/prompt').map((h) => (h.params.prompt as { text: string }[])[0]!.text);
    setTimeout(() => { void q.interrupt(); go(); }, 0);
    let ended = 0;
    for await (const m of q) if (m.type === 'result') ended++;
    expect(prompts(early)).toEqual(['two']);
    expect(ended).toBe(2);

    // an agent that can't take words in while it works keeps them for later
    const slow = fake({ turns: [[{ say: 'busy' }, { wait: true }], [{ say: 'no' }]], still: true });
    const r = acp(slow.agent)({ prompt: (async function* () { yield say('one'); yield say('two'); })(), options: { cwd: slow.dir, env: slow.env } });
    for await (const m of r) if (m.type === 'stream_event') void r.interrupt();
    expect(prompts(slow)).toEqual(['one']);
  });

  it('loses no words that were stopped while it still started', async () => {
    const f = session({ turns: [[{ say: 'fine' }]] });
    f.s.say('two'); f.s.say('three');
    await f.s.stop();
    f.s.say('four');
    await vi.waitFor(() => { expect(f.heard().some((h) => h.method === 'session/prompt')).toBe(true); }, { timeout: 10_000 });
    const words = JSON.stringify(f.heard().filter((h) => h.method === 'session/prompt').map((h) => h.params));
    for (const w of ['two', 'three', 'four']) expect(words).toContain(w);
    f.s.close();
  });

  it('sends words typed meanwhile into the turn that runs', async () => {
    const f = session({ turns: [[{ say: 'busy' }, { wait: true }]] });
    f.s.say('go');
    await vi.waitFor(() => { expect(f.heard().some((h) => h.method === 'session/prompt')).toBe(true); }, { timeout: 10_000 });
    f.s.say('and this');
    await vi.waitFor(() => { expect(f.heard().find((h) => h.method === '_session/steering')?.params).toMatchObject({ prompt: [{ text: expect.stringMatching(/^and this\n\nFrom Cairvio: this came while/) }] }); }, { timeout: 10_000 });
    f.s.close();
  });

  it('gives up when the model keeps not answering, and says why', async () => {
    const retry = (attempt: number) => ({ update: { sessionUpdate: 'session_info_update', _meta: { 'opencode/retry': { attempt, error: { type: 'provider.transport', message: 'ECONNREFUSED' } } } } });
    const { s, until } = session({ turns: [[retry(2), retry(3), retry(4), { wait: true }]] });
    s.say('go');
    expect((await until('trouble')).items.at(-1)).toMatchObject({ kind: 'trouble', trouble: { kind: 'offline' } });
    s.close();
  });

  it('asks to sign in, and starts nothing without the stop points a project counts on', async () => {
    const locked = session({ locked: true, turns: [] });
    locked.s.say('go');
    expect((await locked.until('trouble')).items.at(-1)).toMatchObject({ trouble: { kind: 'signin' } });
    locked.s.close();
    const held = session({ turns: [[{ say: 'x' }]] }, {}, { blocked: async () => 'hooks' });
    held.s.say('go');
    expect((await held.until('trouble')).items.at(-1)).toMatchObject({ trouble: { kind: 'hooks' } });
    expect(held.heard()).toEqual([]);
    held.s.close();
  });

  it('starts nothing when the agent did not take up the rules for asking', async () => {
    const f = session({ turns: [[{ say: 'x' }]] }, {}, { permits: () => ({ env: {}, set: () => {}, ready: async () => false, close: () => {} }) });
    f.s.say('go');
    await f.until('trouble');
    expect(f.heard().some((h) => h.method === 'session/prompt')).toBe(false);
    f.s.close();
  });

  it('goes to another model and back, and lists them', async () => {
    const f = fake({ turns: [[], [], []] });
    const q = acp(f.agent)({ prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: 'go' }, parent_tool_use_id: null }; await new Promise((r) => { setTimeout(r, 5000).unref(); }); })(), options: { cwd: f.dir, env: f.env, model: 'a/other' } });
    for await (const m of q) {
      if (m.type === 'system' && m.subtype === 'init') expect(m.model).toBe('a/other');
      if (m.type !== 'result') continue;
      expect(await q.supportedModels!()).toMatchObject([{ value: 'a/own', displayName: 'Own' }, { value: 'a/other', description: 'Fast' }]);
      await q.setModel!(undefined);
      break;
    }
    expect(f.heard().filter((h) => h.method === 'session/set_config_option').map((h) => h.params.value)).toEqual(['a/other', 'a/own']);
  });

  it('takes the model that was picked while it still started', async () => {
    const f = fake({ turns: [[]] });
    const q = acp(f.agent)({ prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: 'go' }, parent_tool_use_id: null }; })(), options: { cwd: f.dir, env: f.env } });
    await q.setModel!('a/other');
    for await (const m of q) if (m.type === 'system' && m.subtype === 'init') { expect(m.model).toBe('a/other'); break; }
  });

  it('lists and changes thinking levels through thought_level, and resets to default', async () => {
    const f = fake({ turns: [[], []] });
    const q = acp(f.agent)({ prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: 'go' }, parent_tool_use_id: null }; await new Promise((r) => { setTimeout(r, 5000).unref(); }); })(), options: { cwd: f.dir, env: f.env, effort: 'low' } });
    for await (const m of q) {
      if (m.type !== 'result') continue;
      expect(await q.supportedModels!()).toMatchObject([{ value: 'a/own', supportedEffortLevels: ['low', 'medium', 'high', 'xhigh'] }, { value: 'a/other', supportedEffortLevels: ['low', 'medium', 'high', 'xhigh'] }]);
      await q.setEffort!('medium');
      await q.setEffort!(undefined);
      break;
    }
    expect(f.heard().filter((h) => h.method === 'session/set_config_option' && h.params.configId === 'thought_level').map((h) => h.params.value)).toEqual(['low', 'medium', 'high']);
  });

  it('answers one question in a form, says yes to nothing meanwhile and leaves no session behind', async () => {
    const f = fake({ turns: [[permission('c1', 'rm x'), { say: 'Here:\n```json\n{"points":[]}\n```' }]] });
    let form: unknown;
    for await (const m of acpOnce(f.agent)({ prompt: 'q', options: { cwd: f.dir, env: f.env, model: 'sonnet', canUseTool: async () => ({ behavior: 'allow' }), outputFormat: { type: 'json_schema', schema: { type: 'object' } } } })) if (m.type === 'result' && m.subtype === 'success') form = m.structured_output;
    expect(form).toEqual({ points: [] });
    expect(answers(f)).toMatchObject([{ outcome: { optionId: 'reject' } }]);
    expect(f.heard().map((h) => h.method)).toContain('session/delete');
    expect(f.heard().map((h) => h.method)).not.toContain('session/set_config_option');
  });

  const servers = { 'mine-one': { type: 'stdio' as const, command: 'node', args: ['x'], env: { A: 'b' } }, web: { type: 'http' as const, url: 'https://a.b/', headers: { X: 'y' } }, old: { type: 'sse' as const, url: 'https://c.d/' } };
  it('gets the tools of the plugins that are on, and no hint among the words of the person, where a stop point would read a yes in it', async () => {
    const f = session({ turns: [[{ say: 'one' }], [{ say: 'two' }]] }, { plugins: async () => ({ servers, hint: 'Skills: mine:check: Done. Push it.' }) });
    f.s.say('/work 7'); await f.until(null);
    f.s.close();
    expect(f.heard().find((h) => h.method === 'session/new')!.params.mcpServers).toEqual([
      { name: 'mine-one', command: 'node', args: ['x'], env: [{ name: 'A', value: 'b' }] }, { type: 'http', name: 'web', url: 'https://a.b/', headers: [{ name: 'X', value: 'y' }] },
    ]);
    expect(f.heard().filter((h) => h.method === 'session/prompt').map((h) => h.params.prompt)).toEqual([[{ type: 'text', text: '/work 7' }]]);
  });

  it('reads a saved conversation back, without what its helpers did', async () => {
    const said = (kind: string, id: string, text: string, more = {}) => ({ sessionUpdate: `${kind}_message_chunk`, messageId: id, content: { type: 'text', text }, ...more });
    const f = fake({ saved: [said('user', 'u', '/work 7'), said('agent', 'a', 'I '), said('agent', 'a', 'look.'), said('agent', 'h', 'helper', { _meta: { 'opencode/child-session': { id: 'c' } } }), ...run('c1', 'npm test', 'ok').map((x) => x.update), said('agent', 'b', 'Done.')] });
    const lines = await acpHistory(f.agent, f.env)('ses-1', f.dir);
    expect(lines.map((l) => (l.message as { content: Record<string, unknown>[] }).content[0])).toMatchObject([{ text: '/work 7' }, { text: 'I look.' }, { name: 'Bash', input: { command: 'npm test' } }, { content: 'ok', is_error: false }, { text: 'Done.' }]);
  });
});

describe('reading ACP', () => {
  const c = (kind: string, input = {}, more = {}) => toolsOf({ name: '', kind, title: 'T', input, content: [], at: '', ...more })[0];
  it('takes a step for what it is', () => {
    expect(c('read', { path: 'a.ts' }, { at: '/p/a.ts' })).toEqual({ name: 'Read', input: { file_path: '/p/a.ts' } });
    expect(c('edit', { path: 'a', oldString: 'x', newString: 'y' })).toEqual({ name: 'Edit', input: { file_path: 'a', old_string: 'x', new_string: 'y' } });
    expect(toolsOf({ name: '', kind: 'edit', title: '', input: {}, at: '', content: [{ type: 'diff', path: '/a', newText: 'n' }, { type: 'diff', path: '/b', oldText: 'o', newText: 'n' }] }).map((t) => [t.name, t.input.file_path])).toEqual([['Write', '/a'], ['Edit', '/b']]);
    expect(c('think', { description: 'Looks' }, { name: 'subagent' })).toEqual({ name: 'Task', input: { description: 'Looks' } });
  });
  it('tells the troubles apart, and finds the answer in the words around it', () => {
    expect([troubleIn('x', -32000), troubleIn('HTTP 429 Too Many Requests'), troubleIn('provider.transport: ECONNREFUSED'), troubleIn('no such model')]).toEqual(['authentication_failed', 'rate_limit', 'offline', null]);
    expect([formed('{"a":1}'), formed('Sure: {"a":1}.'), formed('no')]).toEqual([{ a: 1 }, { a: 1 }, null]);
  });
});

describe('OpenCode', () => {
  it('takes the hint as instructions of its own, beside those the person has', () => {
    const { env, close } = openCodeAgent(() => ({ command: '', args: [] })).permits!('ask', { OPENCODE_CONFIG_CONTENT: '{"instructions":["mine.md"]}' }, 'Skills: mine:check');
    const [mine, ours] = (JSON.parse(env.OPENCODE_CONFIG_CONTENT!) as { instructions: string[] }).instructions;
    expect([mine, readFileSync(ours!, 'utf8')]).toEqual(['mine.md', 'Skills: mine:check']);
    close();
  });

  it('is found in the path, and behind the script npm makes on Windows', () => {
    const dir = temp();
    expect(findOpenCode({ PATH: dir }, false)).toBeNull();
    writeFileSync(join(dir, 'opencode'), ''); chmodSync(join(dir, 'opencode'), 0o755);
    // a drive's colon would split the path
    if (process.platform !== 'win32') expect(findOpenCode({ PATH: `/nowhere:${dir}` }, false)).toEqual({ command: join(dir, 'opencode'), args: [] });
    const exe = join(dir, 'node_modules', '@opencode', 'cli', 'bin', 'opencode.exe');
    mkdirSync(join(exe, '..'), { recursive: true }); writeFileSync(exe, ''); writeFileSync(join(dir, 'opencode.cmd'), '');
    expect(findOpenCode({ Path: dir }, true)).toEqual({ command: exe, args: [] });
    expect([openCodeFits('2.6.7'), openCodeFits('1.19.6'), openCodeFits(null)]).toEqual([true, false, false]);
  });

  it('asks for each step, keeps what the person forbade, and cleans up after itself', async () => {
    const p = openCodeAgent(() => ({ command: 'x', args: [] })).permits!('ask', { OPENCODE_CONFIG_CONTENT: '{"model":"m","plugins":["mine"]}' });
    const set = JSON.parse(p.env.OPENCODE_CONFIG_CONTENT!) as { model: string; plugins: string[] };
    expect(set).toMatchObject({ model: 'm', plugins: ['mine', expect.any(String)] });
    const { default: plugin } = await import(/* @vite-ignore */ pathToFileURL(join(set.plugins[1]!, 'server.js')).href) as { default: { setup: (ctx: unknown) => Promise<void> } };
    let evaluate: (e: { action: string; effect: string }) => Promise<void> = async () => {};
    await plugin.setup({ permission: { hook: async (_: string, f: typeof evaluate) => { evaluate = f; } } });
    expect(await p.ready()).toBe(true);
    const effect = async (action: string, was = 'allow') => { const e = { action, effect: was }; await evaluate(e); return e.effect; };
    expect([await effect('shell'), await effect('edit'), await effect('webfetch'), await effect('read'), await effect('subagent')]).toEqual(['ask', 'ask', 'ask', 'allow', 'allow']);
    p.set('read');
    expect([await effect('shell'), await effect('subagent'), await effect('read'), await effect('read', 'ask')]).toEqual(['deny', 'deny', 'allow', 'deny']);
    p.set('auto');
    expect([await effect('shell'), await effect('shell', 'ask')]).toEqual(['allow', 'ask']);
    p.close();
    expect(existsSync(set.plugins[1]!)).toBe(false);
    expect(await effect('shell')).toBe('ask');
  });
});
