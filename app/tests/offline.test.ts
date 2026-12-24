import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { expect, it, vi } from 'vitest';
import { AGAIN, endedBy, unreached } from '../src/engine/offline';
import { practiceSignIn } from '../src/engine/practice';
import { Session, type AgentQuery } from '../src/engine/session';

const retry = (attempt: number, more: object = {}) => ({ type: 'system', subtype: 'api_retry', attempt, max_retries: 10, retry_delay_ms: 500, error_status: null, error: 'unknown', session_id: 'a', uuid: `r${attempt}`, ...more }) as unknown as SDKMessage;
const GONE = 'API Error: No internet route — check your connection or VPN (ENETUNREACH)';

/** A session whose agent says only what the test lets through. */
function begin() {
  const line: SDKMessage[] = [];
  let next = () => {};
  const query = (() => Object.assign((async function* () { for (;;) { if (line.length) yield line.shift()!; else await new Promise<void>((done) => { next = done; }); } })(), { interrupt: async () => undefined })) as unknown as AgentQuery;
  const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query });
  return { s, hear: (...all: SDKMessage[]) => { line.push(...all); next(); } };
}
const soon = (ok: () => void) => vi.waitFor(ok, { timeout: 5000, interval: 5 });

it('knows a missing connection from a busy or a slow server, and from a first miss', () => {
  expect([retry(1), retry(2), retry(2, { error_status: 529 }), retry(2, { no_response: { waited_ms: 1, retry_wait_ms: 1 } })].map(unreached)).toEqual([false, true, false, false]);
  expect([endedBy(GONE), endedBy('API Error: 500'), endedBy('')]).toEqual([{ kind: 'offline', detail: GONE }, { kind: 'stopped', detail: 'API Error: 500' }, { kind: 'stopped' }]);
  const others = ['API Error: Unable to connect to API: Self-signed certificate detected', 'Connection error. CERT_HAS_EXPIRED', 'Unable to connect to proxy (ECONNREFUSED)', 'connect ECONNREFUSED 127.0.0.1:3845', 'fetch failed: connect ECONNREFUSED ::1:3000'];
  expect(others.map(endedBy)).toEqual(others.map((detail) => ({ kind: 'stopped', detail })));
  // a line that dropped can name TLS or a proxy too
  expect(['ECONNRESET: Client network socket disconnected before secure TLS connection was established', 'fetch failed: SSL connection timed out (ETIMEDOUT)', 'ENOTFOUND api.example.invalid, check your connection, VPN or proxy'].map((w) => endedBy(w).kind)).toEqual(['offline', 'offline', 'offline']);
  // the model of another agent can run on this computer, and its question says so
  expect([endedBy('Unable to connect: connect ECONNREFUSED 127.0.0.1:11434').kind, endedBy('Unable to connect: self-signed certificate').kind]).toEqual(['offline', 'stopped']);
});

it('says that there is no connection while it tries again, until something comes in', async () => {
  const { s, hear } = begin();
  s.say('Make the title green');
  hear(retry(1), retry(2));
  await soon(() => expect(s.view().doing?.what).toBe(AGAIN));
  hear({ type: 'stream_event', event: { type: 'message_start' }, parent_tool_use_id: null, session_id: 'a', uuid: 'e' } as unknown as SDKMessage);
  await soon(() => expect(s.view().doing?.what).toBe(''));
  s.close();
});

it('ends on a connection that was gone when it gives up', async () => {
  const { s, hear } = begin();
  s.say('Make the title green');
  hear(retry(2), { type: 'assistant', error: 'server_error', parent_tool_use_id: null, session_id: 'a', uuid: 'm', message: { id: 'm', role: 'assistant', content: [{ type: 'text', text: GONE }] } } as unknown as SDKMessage,
    { type: 'result', subtype: 'success', is_error: true, result: GONE, session_id: 'a', uuid: 'x' } as unknown as SDKMessage);
  await soon(() => expect(s.view().items.at(-1)).toMatchObject({ kind: 'trouble', trouble: { kind: 'offline' } }));
  expect(s.view().doing?.what ?? '').toBe('');
  s.close();
});

it('takes the words away after Stop', async () => {
  const { s, hear } = begin();
  s.say('Make the title green');
  hear(retry(2));
  await soon(() => expect(s.view().doing?.what).toBe(AGAIN));
  await s.stop();
  expect(s.view().doing?.what ?? '').toBe('');
  s.close();
});
