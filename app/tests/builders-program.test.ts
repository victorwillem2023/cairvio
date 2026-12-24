import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { expect, test, vi } from 'vitest';
import { practiceSignIn } from '../src/engine/practice';
import { Session, type AgentQuery } from '../src/engine/session';
import type { SessionInfo } from '../src/shared/types';

interface Asked { model: string; system?: unknown; tools?: { name: string }[]; messages: unknown[] }
type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: object };

// Claude's own program, with a service on this computer in place of the real one: what a helper runs on is up to that program, not to us.
test.skipIf(process.platform === 'win32')('Claude’s program starts the helper on the picked model, and holds the chat back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-builds-')), home = mkdtempSync(join(tmpdir(), 'cairvio-home-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  const seen: string[] = [];
  let chat = 0, helper = 0;
  const write = (name: string): Block => ({ type: 'tool_use', id: `tu_${name}`, name: 'Write', input: { file_path: join(dir, `${name}.ts`), content: 'x' } });
  const answer = (q: Asked): Block => {
    const done: Block = { type: 'text', text: 'Done.' };
    if ((q.tools?.length ?? 0) < 4) return done;
    if (JSON.stringify(q.system).includes('You build one part of a card')) { seen.push(`helper ${q.model}`); return helper++ ? done : write('helper'); }
    seen.push(`chat ${q.model}`);
    // it asks for another model than the picked one
    if (!chat++) return { type: 'tool_use', id: 'tu_start', name: q.tools!.find((t) => /^(?:Agent|Task)$/.test(t.name))!.name, input: { description: 'Build it', prompt: 'Write it.', subagent_type: 'code-builder', model: 'opus', run_in_background: false } };
    return chat < 6 ? write(`chat${chat - 1}`) : done;
  };
  const service = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += String(d); });
    req.on('end', () => {
      if (!/^\/v1\/messages(?:\?|$)/.test(req.url ?? '')) { res.end('{}'); return; }
      const q = JSON.parse(body) as Asked, b = answer(q), say = (type: string, more: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      say('message_start', { message: { id: `m${seen.length}`, type: 'message', role: 'assistant', model: q.model, content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      say('content_block_start', { index: 0, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } });
      say('content_block_delta', { index: 0, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      say('content_block_stop', { index: 0 });
      say('message_delta', { delta: { stop_reason: b.type === 'text' ? 'end_turn' : 'tool_use' }, usage: { output_tokens: 1 } });
      say('message_stop', {});
      res.end();
    });
  });
  await new Promise<void>((ready) => { service.listen(0, '127.0.0.1', ready); });
  const env = { PATH: process.env.PATH!, HOME: home, CLAUDE_CONFIG_DIR: join(home, '.claude'), ANTHROPIC_API_KEY: 'practice', ANTHROPIC_BASE_URL: `http://127.0.0.1:${(service.address() as AddressInfo).port}`, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
  const run: AgentQuery = (p) => query({ ...p, options: { ...p.options, permissionMode: 'acceptEdits' } });
  const info: SessionInfo = { id: 's', project: dir, title: 'T', state: 'quiet', stages: [], updated: 0, wants: 'claude-opus-5-6' };
  const s = new Session(info, { query: run, history: async () => [], signIn: practiceSignIn, env, changed: () => {}, who: async () => [{ step: 'build', model: 'Sonnet', id: 'claude-sonnet-5-6', agent: 'claude' }] });
  const inside = s as unknown as { t: { stages: string[] } };
  inside.t = { ...inside.t, stages: ['plan', 'build'] };
  try {
    s.say('go');
    await vi.waitFor(() => { if (chat < 6 || s.view().state === 'working') throw Error(seen.join(', ')); }, { timeout: 50_000, interval: 50 });
    expect([...new Set(seen)]).toEqual(['chat claude-opus-5-6', 'helper claude-sonnet-5-6']);
    expect(['helper', 'chat1', 'chat2', 'chat3', 'chat4'].map((f) => existsSync(join(dir, `${f}.ts`)))).toEqual([true, true, true, true, false]);
    const steps = s.view().items.flatMap((it) => (it.kind === 'work' ? it.steps : []));
    expect(steps[0]).toMatchObject({ kind: 'helper', model: 'claude-sonnet-5-6' });
    expect(steps.at(-1)).toMatchObject({ state: 'failed', output: expect.stringContaining('code-builder') as string });
  } finally { s.close(); service.close(); }
}, 60_000);
