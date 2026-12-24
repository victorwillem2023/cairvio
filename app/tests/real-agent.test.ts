import { existsSync, mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getSessionMessages, query } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { Session, type Tools } from '../src/engine/session';
import { ASK_TOOL } from '../src/engine/toolbox';
import type { SessionInfo } from '../src/shared/types';

/**
 * The real program of Claude Code, with a made-up model behind it: no sign-in, no internet and nothing of anyone's plan. The practice
 * agent says what we think Claude Code sends; this says what it does send, and in which order.
 */
type Said = { role: string; content: string | { type: string; text?: string; content?: unknown }[] };
/** Everything the model was sent, one text for each request of the talk itself. */
const heard: string[] = [];
let server: Server, env: Record<string, string | undefined>;

const run = (code: string) => ({ command: `node -e "${code}"`, description: 'Runs it' });
function answer(messages: Said[]): { text: string } | { bash: object } | { ask: object } {
  // Claude Code adds messages of its own around the person's, so all that is new counts
  const blocks = messages.slice(messages.findLastIndex((m) => m.role === 'assistant') + 1).flatMap((m) => (typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content));
  const words = blocks.map((b) => b.text ?? '').join('\n');
  if (words.includes('write it down')) return { bash: run("require('fs').writeFileSync('note.txt','x')") };
  if (words.includes('take your time')) return { bash: run("require('fs').writeFileSync('began.txt','x');setTimeout(()=>{},4000)") };
  if (words.includes('take an hour')) return { bash: run("require('fs').writeFileSync('began.txt','x');setTimeout(()=>{},40000)") };
  if (words.includes('check the recipe')) return { ask: { why: 'I miss it.', make: { name: 'Recipe check', as: 'skill', gives: 'You see what is missing.' } } };
  return { text: blocks.some((b) => b.type === 'tool_result') ? 'It is written down.' : 'I heard you.' };
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      if (!/^\/v1\/messages(?:\?|$)/.test(req.url ?? '')) { res.writeHead(404, { 'content-type': 'application/json' }).end('{}'); return; }
      const { messages, tools, model } = JSON.parse(body) as { messages: Said[]; tools?: unknown[]; model: string };
      if (tools?.length) heard.push(JSON.stringify(messages));
      const a = tools?.length ? answer(messages) : { text: 'A talk' }, id = `x${Math.random().toString(36).slice(2)}`;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (type: string, more: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`);
      send('message_start', { message: { id, type: 'message', role: 'assistant', model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      send('content_block_start', { index: 0, content_block: 'text' in a ? { type: 'text', text: '' } : { type: 'tool_use', id, name: 'ask' in a ? ASK_TOOL : 'Bash', input: {} } });
      send('content_block_delta', { index: 0, delta: 'text' in a ? { type: 'text_delta', text: a.text } : { type: 'input_json_delta', partial_json: JSON.stringify('ask' in a ? a.ask : a.bash) } });
      send('content_block_stop', { index: 0 });
      send('message_delta', { delta: { stop_reason: 'text' in a ? 'end_turn' : 'tool_use' }, usage: { output_tokens: 1 } });
      send('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
  // nothing of the person's own Claude Code: not its sign-in, its settings or its saved talks
  const home = mkdtempSync(join(tmpdir(), 'claude-'));
  vi.stubEnv('CLAUDE_CONFIG_DIR', home);
  env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:CLAUDE|ANTHROPIC)/i.test(k))), CLAUDE_CONFIG_DIR: home,
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ANTHROPIC_API_KEY: 'made-up', NO_PROXY: '127.0.0.1', no_proxy: '127.0.0.1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
  };
});
afterAll(() => { vi.unstubAllEnvs(); server.closeAllConnections(); server.close(); });
vi.setConfig({ testTimeout: 240_000 });

const begin = (more: Partial<SessionInfo> = {}, tools: Partial<Tools> = {}) => new Session({ id: 's', project: mkdtempSync(join(tmpdir(), 'work-')), title: 'T', state: 'quiet', stages: [], updated: 0, ...more }, {
  query: query as Tools['query'], env, asks: () => true, signIn: async () => false, changed: () => {},
  history: async (id, dir) => (await getSessionMessages(id, { dir })).flatMap((m) => (m.type === 'system' ? [] : [{ ...m, type: m.type }])),
  ...tools,
});
const until = (s: Session, ok: (v: ReturnType<Session['view']>) => boolean) => vi.waitFor(() => { const v = s.view(); if (!ok(v)) throw Error(`${v.state} ${JSON.stringify(v.question)} ${JSON.stringify(v.items).slice(-600)}`); }, { timeout: 60_000, interval: 20 });
const lines = (s: Session) => s.view().items.map((it) => (it.kind === 'you' || it.kind === 'say' ? `${it.kind}: ${it.text}` : it.kind === 'work' ? `work: ${it.steps.map((x) => x.state).join(' ')}` : it.kind));

it('asks before a step, does it after a yes, ends its turn, and is the same talk after closing the program', async () => {
  const s = begin();
  s.say('write it down');
  await until(s, (v) => v.question?.kind === 'allow');
  expect(s.info.state).toBe('needs-you');
  expect(existsSync(join(s.info.project, 'note.txt'))).toBe(false);
  await s.answer(s.view().question!.id, ['yes']);
  await until(s, (v) => v.state === 'quiet');
  expect(existsSync(join(s.info.project, 'note.txt'))).toBe(true);
  const was = ['you: write it down', 'work: ok', 'say: It is written down.'];
  expect(lines(s)).toEqual(was);
  s.close();

  const again = begin(JSON.parse(JSON.stringify(s.info)) as SessionInfo);
  await again.load();
  expect(lines(again)).toEqual(was);
  again.say('and now?');
  await until(again, (v) => v.state === 'quiet' && v.items.at(-1)?.kind === 'say');
  expect(lines(again)).toEqual([...was, 'you: and now?', 'say: I heard you.']);
  expect(heard.at(-1)).toContain('write it down');
  again.close();
});

it('hears what is said during a step, and stands still once all of it is done', async () => {
  const s = begin();
  s.say('take your time');
  await until(s, (v) => v.question?.kind === 'allow');
  await s.answer(s.view().question!.id, ['yes']);
  await vi.waitFor(() => { if (!existsSync(join(s.info.project, 'began.txt'))) throw Error('not begun'); }, { timeout: 20_000 });
  s.say('is it blue?');
  await vi.waitFor(() => { if (!heard.at(-1)!.includes('is it blue?')) throw Error('not heard'); }, { timeout: 30_000 });
  // it came along with what the step gave, and not after the agent was done with it
  const first = heard.find((h) => h.includes('is it blue?'))!;
  expect(first).toContain('tool_result');
  expect(first).not.toContain('It is written down.');
  await until(s, (v) => v.state === 'quiet');
  expect(lines(s).filter((l) => l === 'you: is it blue?')).toHaveLength(1);
  s.close();
});

it('stops in the middle of a step, and hears the next words', async () => {
  const s = begin();
  s.say('take an hour');
  await until(s, (v) => v.question?.kind === 'allow');
  await s.answer(s.view().question!.id, ['yes']);
  await vi.waitFor(() => { if (!existsSync(join(s.info.project, 'began.txt'))) throw Error('not begun'); }, { timeout: 20_000 });
  await s.stop();
  await until(s, (v) => v.state !== 'working');
  s.say('make it red');
  await until(s, (v) => v.state === 'quiet' && v.items.at(-1)?.kind === 'say');
  expect(heard.at(-1)).toContain('make it red');
  s.close();
});

it('waits for the answer about a plugin, however short tools may take on this computer', async () => {
  const toolbox = { ready: async () => ({ plugins: [], free: [] }), refused: () => [], refuse: () => {}, lay: async () => {}, away: async () => {}, on: async () => {} };
  const s = begin({}, { env: { ...env, MCP_TOOL_TIMEOUT: '2000' }, notes: mkdtempSync(join(tmpdir(), 'notes-')), toolbox });
  s.say('check the recipe');
  await until(s, (v) => v.question?.kind === 'tool');
  await new Promise((r) => { setTimeout(r, 5000); });
  expect(s.view().question?.kind).toBe('tool');
  await s.answer(s.view().question!.id, ['yes']);
  await until(s, (v) => v.state === 'quiet');
  expect(heard.at(-1)).toContain('They said yes: make it here and now');
  s.close();
});

it('goes on in a fresh talk once the old one holds too much: the model reads the notes, and the person one talk', async () => {
  const notes = mkdtempSync(join(tmpdir(), 'notes-')), s = begin({}, { notes });
  s.say('Show the seconds, not the minutes');
  await until(s, (v) => v.state === 'quiet' && v.items.at(-1)?.kind === 'say');
  const first = s.info.agentId;
  // what Claude Code said it holds
  expect(s.info.holds?.tokens).toBeGreaterThan(0);
  s.info.holds = { tokens: 150_000, at: Date.now() - 2 * 60 * 60_000 };
  s.say('and a bit bigger');
  await until(s, (v) => v.state === 'quiet' && v.items.at(-1)?.kind === 'say');
  expect(s.info).toMatchObject({ earlier: [{ agentId: first }] });
  expect(s.info.agentId).not.toBe(first);
  expect(heard.at(-1)).toContain('onward-');
  expect(heard.at(-1)).not.toContain('Show the seconds');
  const was = ['you: Show the seconds, not the minutes', 'say: I heard you.', 'hands', 'you: and a bit bigger', 'say: I heard you.'];
  expect(lines(s)).toEqual(was);
  s.close();
  const again = begin(JSON.parse(JSON.stringify(s.info)) as SessionInfo, { notes });
  await again.load();
  expect(lines(again)).toEqual(was);
  again.close();
});
