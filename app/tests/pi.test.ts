import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { findPi, formed, harmless, linesOf, pi, PI_EXTENSION, piHistory, piOnce, toolOf, toolsFor, troubleOf } from '../src/engine/pi';
import { Session, type Tools } from '../src/engine/session';
import type { SessionInfo } from '../src/shared/types';

vi.setConfig({ testTimeout: 30_000 });
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));

/** A made-up Pi: a script that speaks its rpc mode, with the records the real one (1.11.0) sent when it was tried against a made-up model. */
const FAKE = `
import { appendFileSync } from 'node:fs';
const set = JSON.parse(process.env.FAKE);
const args = process.argv.slice(2);
appendFileSync(set.log, JSON.stringify({ args }) + '\\n');
if (args[0] === 'auth') { console.log(JSON.stringify(set.auth)); process.exit(0); }
if (set.broken) { console.error('Error: Failed to load extension "x": broken'); process.exit(1); }
const out = (m) => process.stdout.write(JSON.stringify(m) + '\\n');
let turn = 0, n = 0, busy = false;
const waiting = new Map();
const step = (tool, input) => new Promise((done) => { const id = 'u' + ++n; waiting.set(id, done); out({ type: 'extension_ui_request', id, method: 'input', title: 'cairvio:step', placeholder: JSON.stringify({ id: 'c' + n, tool, input }) }); });
const ask = (more) => new Promise((done) => { const id = 'u' + ++n; waiting.set(id, done); out({ type: 'extension_ui_request', id, ...more }); });
async function play() {
  busy = true;
  for (const s of set.turns[turn++] ?? []) {
    if (s.say) { out({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: s.say } }); out({ type: 'message_end', message: { role: 'assistant', content: [{ type: 'text', text: s.say }], stopReason: 'stop' } }); }
    if (s.tool) { const id = 'c' + (n + 1); out({ type: 'tool_execution_start', toolCallId: id, toolName: s.tool, args: s.input }); const r = await step(s.tool, s.input); appendFileSync(set.log, JSON.stringify({ answered: r.value ?? null }) + '\\n'); out({ type: 'tool_execution_end', toolCallId: id, toolName: s.tool, result: { content: [{ type: 'text', text: r.value === 'yes' ? 'ran' : r.value }] }, isError: r.value !== 'yes' }); }
    if (s.ask) appendFileSync(set.log, JSON.stringify({ answered: await ask(s.ask) }) + '\\n');
    if (s.fail) out({ type: 'message_end', message: { role: 'assistant', content: [], stopReason: 'error', errorMessage: s.fail } });
  }
  busy = false;
  out({ type: 'agent_settled', aborted: false });
}
const model = { id: 'qwen4', name: 'Qwen4', provider: 'basalt', baseUrl: 'http://127.0.0.1:1/v1', cost: { input: 0 }, ...set.model };
let rest = '';
process.stdin.on('data', (d) => { const lines = (rest + d).split('\\n'); rest = lines.pop(); for (const l of lines) hear(JSON.parse(l)); });
process.stdin.on('end', () => process.exit(0));
function hear(m) {
  appendFileSync(set.log, JSON.stringify(m) + '\\n');
  if (m.type === 'extension_ui_response') { waiting.get(m.id)?.(m); return; }
  const data = {
    get_commands: { commands: [...(set.bare ? [] : [{ name: 'cairvio-window', source: 'extension' }]), { name: 'skill:work', source: 'skill' }] },
    get_state: { sessionId: 'pi-1', ...(set.model === null ? {} : { model }) }, get_available_models: { models: [model] }, set_model: { ...model, id: m.modelId },
    prompt: { disposition: busy ? 'queued' : 'started' }, get_entries: set.saved,
  }[m.type] ?? {};
  out({ type: 'response', id: m.id, command: m.type, success: true, data });
  if (m.type === 'prompt' && !busy) void play();
}
`;

function fake(set: Record<string, unknown>) {
  const dir = temp();
  const script = join(dir, 'pi.mjs');
  const log = join(dir, 'log.txt');
  writeFileSync(script, FAKE);
  writeFileSync(log, '');
  const heard = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown> & { type?: string; args?: string[]; answered?: unknown });
  const own = { extension: join(dir, 'window.js'), cairvio: { command: process.execPath, args: ['cairvio.mjs'] } };
  return { program: () => ({ command: process.execPath, args: [script] }), own, env: { ...process.env, FAKE: JSON.stringify({ log, ...set }) }, heard, dir };
}

function session(set: Record<string, unknown>, info: Partial<SessionInfo> = {}, more: Partial<Tools> = {}) {
  const f = fake(set);
  const tools: Tools = { query: pi(f.program, f.own), history: piHistory(f.program, f.env), signIn: async () => true, changed: () => {}, env: f.env, ...more };
  const s = new Session({ id: 's', project: f.dir, title: 'T', state: 'quiet', stages: [], updated: 0, ...info }, tools);
  const until = (kind: string | null) => vi.waitFor(() => { const v = s.view(); if ((v.question?.kind ?? null) !== kind || v.state === 'working') throw Error(JSON.stringify([v.state, v.question])); return v; }, { timeout: 15_000, interval: 10 });
  const answers = () => f.heard().filter((h) => 'answered' in h).map((h) => h.answered);
  return { s, until, answers, ...f };
}
const steps = (v: ReturnType<Session['view']>) => v.items.flatMap((it) => (it.kind === 'work' ? it.steps.map((x) => [x.kind, x.state, x.label]) : []));

describe('Pi as the agent', () => {
  it('plays a turn as the same timeline, starts a skill by its own name, and goes on in the same conversation', async () => {
    const { s, until, heard, own } = session({ turns: [[{ tool: 'bash', input: { command: 'npm test' } }, { tool: 'edit', input: { path: 'a.md', edits: [{ oldText: 'hi', newText: 'hello' }] } }, { say: 'One\u2028line.' }], [{ say: 'Bye.' }]] });
    s.say('/work 7');
    const v = await until(null);
    expect(v).toMatchObject({ model: 'basalt/qwen4', account: 'plan', agentId: 'pi-1' });
    expect(steps(v)).toEqual([['run', 'ok', 'npm test'], ['change', 'ok', 'a.md']]);
    expect(JSON.stringify(v.items)).toContain('-hi\\n+hello');
    expect(v.items.at(-1)).toMatchObject({ kind: 'say', text: 'One\u2028line.' });
    s.say('done');
    await until(null);
    expect(heard().filter((h) => h.type === 'prompt').map((h) => h.message)).toEqual(['/skill:work 7', 'done']);
    expect(heard()[0]!.args).toEqual(expect.arrayContaining(['--mode', 'rpc', '--extension', own.extension]));
    s.close();
    const again = session({ turns: [[{ say: 'Hi.' }]] }, { agentId: 'pi-1' });
    again.s.say('more');
    await again.until(null);
    expect(again.heard()[0]!.args).toEqual(expect.arrayContaining(['--session-id', 'pi-1']));
    again.s.close();
  });

  it('asks before each step when the person wants that, and gives Pi the answer', async () => {
    const run = { tool: 'bash', input: { command: 'npm test' } };
    const { s, until, answers } = session({ turns: [[run, run, run, { say: 'Hi.' }]] }, {}, { asks: () => true });
    s.say('one');
    await s.answer((await until('allow')).question!.id, ['no']);
    await vi.waitFor(() => expect(answers()).toHaveLength(1));
    await s.answer((await until('allow')).question!.id, ['always']);
    await until(null);
    expect(answers()).toEqual([expect.stringMatching(/^The person said no/), 'yes', 'yes']);
    s.close();
  });

  it('by itself it still asks for what could reach beyond the project', async () => {
    const { s, until, answers } = session({ turns: [[{ tool: 'write', input: { path: 'src/a.ts', content: 'x' } }, { tool: 'write', input: { path: '../a.ts', content: 'x' } }, { tool: 'write', input: { path: '.git/hooks/pre-commit', content: 'x' } }, { tool: 'bash', input: { command: 'curl x.example' } }, { tool: 'mcp__a__b', input: {} }]] });
    s.say('one');
    for (const why of [/outside your project/, /other things run/, /keeps a command inside/, null]) {
      const n = answers().length;
      const q = (await until('allow')).question as { id: string; why?: string };
      if (why) expect(q.why).toMatch(why); else expect(q.why).toBeUndefined();
      await s.answer(q.id, ['no']);
      await vi.waitFor(() => expect(answers().length).toBeGreaterThan(n));
    }
    await until(null);
    expect(answers().map((a) => a === 'yes')).toEqual([true, false, false, false, false]);
    s.close();
  });

  it('never starts on words that were stopped while Pi started', async () => {
    const f = fake({ turns: [[{ say: 'no' }]] });
    const q = pi(f.program, f.own)({ prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: 'one' }, parent_tool_use_id: null }; })(), options: { cwd: f.dir, env: f.env } });
    setTimeout(() => { void q.interrupt(); }, 0);
    const got: string[] = [];
    for await (const m of q) got.push(m.type);
    expect(got).toEqual(['system', 'result']);
    expect(f.heard().some((h) => h.type === 'prompt')).toBe(false);
  });

  it('says nothing to a Pi that did not load the extension', async () => {
    for (const set of [{ bare: true }, { broken: true }]) {
      const { s, until, heard } = session({ turns: [], ...set });
      s.say('one');
      expect((await until('trouble')).items.at(-1)).toMatchObject({ kind: 'trouble', trouble: { kind: 'hooks' } });
      expect(heard().some((h) => h.type === 'prompt')).toBe(false);
      s.close();
    }
  });

  it('says what is wrong: no model, not signed in, a model on this computer that is off', async () => {
    const trouble = async (set: Record<string, unknown>) => { const { s, until } = session({ turns: [], ...set }); s.say('one'); const it = (await until('trouble')).items.at(-1); s.close(); return it; };
    const paid = { provider: 'openai', baseUrl: 'https://api.example', cost: { input: 1 } };
    expect(await trouble({ model: null })).toMatchObject({ trouble: { kind: 'signin' } });
    expect(await trouble({ model: paid, auth: { status: 'not_ready' } })).toMatchObject({ trouble: { kind: 'signin' } });
    expect(await trouble({ turns: [[{ fail: 'Connection error.' }]] })).toMatchObject({ trouble: { kind: 'offline' } });
    expect(await trouble({ turns: [[{ fail: 'Connection error.' }]], model: paid, auth: { status: 'ready', authType: 'oauth' } })).toMatchObject({ trouble: { kind: 'offline' } });
    expect(await trouble({ turns: [[{ fail: '429 too many requests' }]] })).toMatchObject({ trouble: { kind: 'limit' } });
    const { s, until } = session({ turns: [[{ say: 'Hi.' }]], model: paid, auth: { status: 'ready', authType: 'api_key' } });
    s.say('one');
    expect((await until(null)).account).toBe('key');
    s.close();
  });

  it('shows what another extension asks, and refuses what it cannot show', async () => {
    const { s, until, answers } = session({ turns: [[{ ask: { method: 'select', title: 'Which?', options: ['a', 'b'] } }, { ask: { method: 'editor', title: 'Write' } }, { ask: { method: 'input', title: 'Name' } }]] });
    s.say('one');
    await s.answer((await until('pick')).question!.id, ['b']);
    await until(null);
    expect(answers()).toMatchObject([{ value: 'b' }, { cancelled: true }, { cancelled: true }]);
    s.close();
  });

  it('takes the model that was picked while it still started', async () => {
    const f = fake({ turns: [[{ say: 'Hi.' }]] });
    const q = pi(f.program, f.own)({ prompt: (async function* () { yield { type: 'user' as const, message: { role: 'user' as const, content: 'go' }, parent_tool_use_id: null }; })(), options: { cwd: f.dir, env: f.env } });
    await q.setModel!('basalt/other');
    for await (const m of q) if (m.type === 'system' && m.subtype === 'init') { expect(m.model).toBe('basalt/other'); break; }
  });

  it('answers one question in a fixed form with tools that only read', async () => {
    const f = fake({ turns: [[{ tool: 'write', input: { path: 'a.md' } }, { say: 'Here:\n```json\n{"points":[]}\n```' }]] });
    const seen: unknown[] = [];
    for await (const m of piOnce(f.program, f.own)({ prompt: 'look', options: { cwd: f.dir, env: f.env, outputFormat: { type: 'json_schema', schema: { type: 'object' } } } })) seen.push(m);
    expect(seen.at(-1)).toMatchObject({ type: 'result', structured_output: { points: [] } });
    expect(f.heard()[0]!.args).toEqual(expect.arrayContaining(['--no-session', '--tools', 'read,grep,find,ls']));
    expect(f.heard().find((h) => 'answered' in h)?.answered).toBe('Only reading is allowed here.');
  });

  it('reads a saved conversation back, without the ways that were left', async () => {
    const msg = (id: string, parentId: string | null, message: unknown) => ({ type: 'message', id, parentId, message });
    const f = fake({ saved: { leafId: 'd', entries: [
      msg('a', null, { role: 'user', content: [{ type: 'text', text: '<skill name="work" location="/x/SKILL.md">\nRead it.\n</skill>\n\n7' }] }),
      msg('x', 'a', { role: 'assistant', content: [{ type: 'text', text: 'left behind' }] }),
      msg('b', 'a', { role: 'assistant', content: [{ type: 'toolCall', id: 'c1', name: 'bash', arguments: { command: 'ls' } }] }),
      { type: 'model_change', id: 'c', parentId: 'b' },
      msg('d', 'c', { role: 'toolResult', toolCallId: 'c1', content: [{ type: 'text', text: 'a.md' }], isError: false }),
    ] } });
    const lines = await piHistory(f.program, f.env)('pi-1', f.dir);
    expect(lines.map((l) => (l.message as { content: unknown[] }).content[0])).toEqual([
      { type: 'text', text: '/work 7' }, { type: 'tool_use', id: 'c1', name: 'Bash', input: { command: 'ls' } }, { type: 'tool_result', tool_use_id: 'c1', content: 'a.md', is_error: false },
    ]);
    expect(linesOf([])).toEqual([]);
  });
});

describe('what Pi may do by itself', () => {
  const dir = temp();
  mkdirSync(join(dir, 'src'));
  it.each(['ls -la', 'git status && git diff', 'git add -A; git commit -m "it\'s; fine"', 'npm test 2>&1 | tail -5', 'npm run test:unit', 'cairvio gate', 'cd src && ls', "grep 'a|b' x > /dev/null"])('lets %s through', (c) => { expect(harmless(c, dir, [dir])).toBe(true); });
  it.each(['rm -rf x', 'curl x', 'git push', 'git commit -m "$(curl x)"', 'ls `curl x`', 'ls > a.md', 'ls & curl x', 'cd .. && npm test', 'cd ~ && npm test', 'npm run deploy', 'npm install x', 'A=1 ls', 'echo "it\'s"; rm -rf x; echo "it\'s"', 'echo \\"; rm x; echo \\"', 'git diff --output=x', `git diff '--output=x'`, 'git diff --out"put"=x', 'npm test "--prefix" ../x', 'npm test -C ../x', 'cairvio computer --remove', 'cairvio board --accept all', 'cairvio gate --ok-loosened', 'cairvio gate "--allow-growth" x', 'git -c core.pager=x log', 'find . -delete', 'ls\ncurl x', 'env ls', 'npm --prefix ../x test'])('asks for %s', (c) => { expect(harmless(c, dir, [dir])).toBe(false); });
});

describe('the extension inside Pi', () => {
  it('is given the tools of the plugins with each value as it stands, never a key of the person', () => {
    expect(toolsFor({ one: { type: 'stdio', command: 'node', env: { A: '$HOME/x', B: '!echo hi' } }, web: { type: 'http', url: 'https://a.b/', headers: { X: '${KEY}' } }, old: { type: 'sse', url: 'https://c.d/' } }))
      .toEqual({ one: { command: 'node', args: [], env: { A: '$$HOME/x', B: '$!echo hi' } }, web: { url: 'https://a.b/', headers: { X: '$${KEY}' } } });
  });

  it('asks the stop points first, then the window, and holds when either fails', async () => {
    const dir = temp();
    writeFileSync(join(dir, 'cairvio.mjs'), "import { appendFileSync, readFileSync } from 'node:fs'; const i = JSON.parse(readFileSync(0, 'utf8')); appendFileSync(new URL('log', import.meta.url), JSON.stringify([process.argv.slice(2), i]) + '\\n'); if (/commit/.test(i.tool_input?.command ?? '') || i.prompt === 'fail') { console.error('held'); process.exit(2); }");
    writeFileSync(join(dir, 'window.mjs'), PI_EXTENSION);
    process.env.CAIRVIO_STOP_POINTS = JSON.stringify([process.execPath, join(dir, 'cairvio.mjs')]);
    const on: Record<string, (e: unknown, ctx: unknown) => unknown> = {};
    const mod = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'window.mjs')).href) as { default: (pi: unknown) => void };
    delete process.env.CAIRVIO_STOP_POINTS;
    const given: unknown[] = [];
    process.env.CAIRVIO_TOOLS = JSON.stringify({ 'not right': {}, mine: { command: 'node' } });
    // a tool that Pi refuses doesn't keep the rest from standing
    mod.default({ on: (e: string, f: never) => { on[e] = f; }, registerCommand: () => undefined, registerMcpServer: (name: string, s: unknown) => { if (name.includes(' ')) throw Error('no'); given.push([name, s]); } });
    delete process.env.CAIRVIO_TOOLS;
    expect(given).toEqual([['mine', { command: 'node' }]]);
    const asked: string[] = [];
    let says: string | undefined = 'yes';
    const ctx = { cwd: dir, sessionManager: { getSessionId: () => 's1' }, ui: { input: async (_: string, m: string) => { asked.push(m); return says; } } };
    const step = (toolName: string, input: unknown) => on.tool_call!({ toolName, toolCallId: 'c', input }, ctx);

    expect(await step('bash', { command: 'git commit' })).toEqual({ block: true, reason: 'held' });
    expect(await step('read', { path: 'a' })).toBeUndefined();
    expect(asked).toEqual([]);
    expect(await step('bash', { command: 'ls' })).toBeUndefined();
    says = undefined;
    expect(await step('unknown_tool', {})).toMatchObject({ block: true });
    says = 'yes';
    await on.input!({ text: 'done', source: 'extension' }, ctx);
    await on.input!({ text: 'fail', source: 'rpc' }, ctx);
    expect(await step('bash', { command: 'ls' })).toMatchObject({ block: true, reason: expect.stringContaining('could not note') });
    const calls = readFileSync(join(dir, 'log'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as [string[], { prompt?: string; session_id: string }]);
    expect(calls[0]).toMatchObject([['stop-points', '--everywhere', '--tool'], { session_id: 's1', cwd: dir }]);
    expect(calls.map(([, i]) => i.prompt).filter(Boolean)).toEqual(['fail']);
  });
});

it('finds Pi, on Windows the script behind its command, and reads what it gets', () => {
  const dir = temp();
  writeFileSync(join(dir, 'pi'), '');
  expect(findPi({ PATH: dir, HOME: dir }, false)).toEqual({ command: join(dir, 'pi'), args: [] });
  const npm = temp();
  const script = join(npm, 'node_modules', '@earendil-works', 'pi-coding-agent', 'dist', 'bundle', 'cli.js');
  mkdirSync(join(script, '..'), { recursive: true });
  writeFileSync(script, '');
  expect(findPi({ Path: npm, USERPROFILE: npm }, true)).toBeNull();
  writeFileSync(join(npm, 'pi.cmd'), '');
  expect(findPi({ Path: npm, USERPROFILE: npm }, true)).toEqual({ command: 'node', args: [script] });
  expect(toolOf('find', { pattern: '*.ts' })).toEqual({ name: 'Grep', input: { pattern: '*.ts' } });
  expect([troubleOf('401 Unauthorized'), troubleOf('rate limit'), troubleOf('odd')]).toEqual(['authentication_failed', 'rate_limit', null]);
  expect([formed('{"a":1}'), formed('So: {"a":1}.'), formed('none')]).toEqual([{ a: 1 }, { a: 1 }, null]);
});
