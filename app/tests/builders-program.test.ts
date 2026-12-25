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

interface Asked { model: string; stream?: boolean; system?: unknown; tools?: { name: string }[]; messages: unknown[] }
type Block = { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string; input: object };

// Claude's own program, with a service on this computer in place of the real one: what the chat and a helper run on is up to that program, not to us.
test.skipIf(process.platform === 'win32')('Claude’s program builds on with the picked model in the same chat, and a helper runs on it too', async () => {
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
    if (++chat < 4) return write(`chat${chat}`);
    // it asks for another model than the picked one
    if (chat === 4) return { type: 'tool_use', id: 'tu_start', name: q.tools!.find((t) => /^(?:Agent|Task)$/.test(t.name))!.name, input: { description: 'Build it', prompt: 'Write it.', subagent_type: 'code-builder', model: 'opus', run_in_background: false } };
    return done;
  };
  const service = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += String(d); });
    req.on('end', () => {
      if (!/^\/v1\/messages(?:\?|$)/.test(req.url ?? '')) { res.end('{}'); return; }
      const q = JSON.parse(body) as Asked;
      // whether a model can be used is asked without a stream
      if (!q.stream) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: q.model, content: [{ type: 'text', text: 'ok' }], stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } })); return; }
      const b = answer(q), say = (type: string, more: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`);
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
  let programs = 0;
  const run: AgentQuery = (p) => (programs++, query({ ...p, options: { ...p.options, permissionMode: 'acceptEdits' } }));
  const info: SessionInfo = { id: 's', project: dir, title: 'T', state: 'quiet', stages: [], updated: 0, wants: 'claude-opus-5-6' };
  const s = new Session(info, { query: run, history: async () => [], signIn: practiceSignIn, env, changed: () => {}, who: async () => [{ step: 'build', model: 'Sonnet', id: 'claude-sonnet-5-6', agent: 'claude' }] });
  const inside = s as unknown as { t: { stages: string[] } };
  inside.t = { ...inside.t, stages: ['plan', 'build'] };
  try {
    s.say('go');
    await vi.waitFor(() => { if (chat < 5 || s.view().state === 'working') throw Error(seen.join(', ')); }, { timeout: 50_000, interval: 50 });
    // the first change is what tells that it builds: from there on it is the other model, in the same talk
    expect(seen).toEqual(['chat claude-opus-5-6', 'chat claude-sonnet-5-6', 'chat claude-sonnet-5-6', 'chat claude-sonnet-5-6', 'helper claude-sonnet-5-6', 'helper claude-sonnet-5-6', 'chat claude-sonnet-5-6']);
    expect(['chat1', 'chat2', 'chat3', 'helper'].every((f) => existsSync(join(dir, `${f}.ts`)))).toBe(true);
    expect([info.wants, info.moved]).toEqual(['claude-sonnet-5-6', { from: 'claude-opus-5-6' }]);
    expect(programs).toBe(1);
    // after the commit the next words open it again on the model of before
    info.over = true;
    s.say('What is next?');
    await vi.waitFor(() => { if (seen.length < 8 || s.view().state === 'working') throw Error(seen.join(', ')); }, { timeout: 30_000, interval: 50 });
    expect(seen.at(-1)).toBe('chat claude-opus-5-6');
  } finally { s.close(); service.close(); }
}, 60_000);
