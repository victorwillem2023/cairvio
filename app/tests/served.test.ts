import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { serves } from '../src/engine/rest';
import { HANDED, Served, type Work } from '../src/engine/served';
import { Session, type AgentQuery } from '../src/engine/session';
import { connected, lineTo, listens, whose } from '../src/engine/whose';

function project(...topics: string[]) {
  const main = join(mkdtempSync(join(tmpdir(), 'served-')), 'shop'), git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: main });
  mkdirSync(main);
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'x');
  topics.forEach((t, i) => { git('worktree', 'add', '-q', '-b', t, `${main}-${t}`); mkdirSync(join(`${main}-${t}`, '.cairvio')); writeFileSync(join(`${main}-${t}`, '.env'), `PORT=${8800 + i}\n`); });
  return main;
}

describe('the localhost apps of work cards', () => {
  it('end once nobody used them for three hours, and never while someone does', async () => {
    const main = project('a', 'b', 'c', 'd', 'e');
    const rested: string[] = [], gone: string[] = [], down = new Set([8804]);
    const used = { page: true, browser: true };
    let ending: Promise<unknown> | undefined;
    const s = new Served({
      works: (): Work[] => [...['a', 'b', 'c', 'd', 'e'].map((t) => ({ id: `s-${t}`, project: main, topic: t })), { id: 's-b2', project: main, topic: 'b' }],
      // the second session in b's folder is the one that needs it
      needed: (id) => id === 's-b2' && used.page, connected: async (port) => port === 9802 && used.browser, listens: async (port) => !down.has(port),
      rest: async (_p, topic) => { rested.push(topic); await new Promise((r) => setTimeout(r, 5)); if (topic === 'b') ending = s.ending('s-b2'); return topic === 'd' ? 'Left running: --serve did not start it.' : `The dev server of ${topic} rests.`; },
      gone: (id) => { gone.push(id); down.add(8800 + 'abcde'.indexOf(id.at(2)!)); },
    }, 0);
    await s.look(() => 0);
    await s.look(() => HANDED - 1);
    expect(rested).toEqual([]);
    await s.look(() => HANDED);
    expect([rested, gone]).toEqual([['a', 'd'], ['s-a']]);
    used.page = used.browser = false;
    // their three hours begin when they were last used
    await s.look(() => HANDED + 1);
    expect(gone).toEqual(['s-a']);
    await s.look(() => 2 * HANDED + 1);
    expect(gone).toEqual(['s-a', 's-b', 's-b2', 's-c']);
    // opening it at that moment waits for it
    expect(ending).toBeInstanceOf(Promise);
    expect(s.ending('s-b2')).toBeUndefined();
  });

  it('knows whether a browser is connected', async () => {
    const server = createServer((_q, r) => r.end('hi'));
    await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r); });
    const { port } = server.address() as { port: number };
    try {
      expect(await connected(port)).toBe(false);
      const line = connect(port, '127.0.0.1');
      await new Promise((r) => { line.once('connect', r); });
      expect(await connected(port)).toBe(true);
      line.destroy();
      // Windows keeps a closed line in its list for minutes, and Cairvio counts it on purpose
      if (process.platform !== 'win32') await vi.waitFor(async () => expect(await connected(port)).toBe(false));
    } finally { server.close(); }
    const dutch = ['  Proto  Lokaal adres          Extern adres           Status          PID', '  TCP    127.0.0.1:8788         0.0.0.0:0              LUISTEREN       4120', '  TCP    127.0.0.1:50122        127.0.0.1:8788         TIME_WAIT       0', '  TCP    127.0.0.1:50123        127.0.0.1:8790         TOT STAND GEBRACHT       996', '  TCP    [::1]:8792             [::]:0                 LUISTEREN       77'].join('\r\n');
    expect([8788, 8790, 8792].map((p) => lineTo(dutch, p))).toEqual([true, true, false]);
    // a line that only looked whether it runs
    expect(lineTo(dutch, 8788, new Set([50122]))).toBe(false);
  });

  it.skipIf(process.platform !== 'linux')('are not used by Cairvio looking at them on Windows, where a closed line stays in the list', async () => {
    const root = join(mkdtempSync(join(tmpdir(), 'win-')), 'w'), list = `${root}\\System32\\netstat.exe`, was = process.platform;
    // the lines of this computer, closed ones too, written as Windows does
    writeFileSync(list, `#!${process.execPath}\nconst at = (x) => '127.0.0.1:' + parseInt(x.split(':')[1], 16); for (const l of require('fs').readFileSync('/proc/net/tcp', 'utf8').trim().split('\\n').slice(1)) { const [, a, b] = l.trim().split(/\\s+/); console.log('  TCP ', at(a), at(b), 'X', 1); }`);
    chmodSync(list, 0o755);
    const server = createServer((_q, r) => r.end('hi')), port = await new Promise<number>((ok) => server.listen(0, '127.0.0.1', () => ok((server.address() as { port: number }).port)));
    vi.stubEnv('SystemRoot', root);
    Object.defineProperty(process, 'platform', { value: 'win32' });
    try {
      expect(await listens(port)).toBe(true);
      await whose(`http://127.0.0.1:${port}/`, root);
      expect(await connected(port)).toBe(false);
      const line = connect(port, '127.0.0.1');
      await new Promise((ok) => line.on('connect', ok));
      line.destroy();
      expect(await connected(port)).toBe(true);
    } finally { Object.defineProperty(process, 'platform', { value: was }); vi.unstubAllEnvs(); server.close(); }
  });

  it('end right away with a closed session, unless other work or a browser still needs them', async () => {
    const main = project('a', 'b'), rested: string[] = [], shut = new Set(['a', 'b1', 'b2']);
    let browser = true;
    const s = new Served({
      works: (): Work[] => [{ id: 'a', project: main, topic: 'a' }, { id: 'b1', project: main, topic: 'b' }, { id: 'b2', project: main, topic: 'b' }],
      needed: () => false, connected: async (port) => port === 8800 && browser, listens: async () => true, gone: () => undefined,
      rest: async (_p, topic) => { rested.push(topic); return `The dev server of ${topic} rests.`; },
    }, 0);
    const end = (id: string) => s.end(id, (other) => !shut.has(other));
    await end('a');
    expect(rested).toEqual([]);
    browser = false;
    await end('a');
    shut.delete('b2');
    await end('b1');
    expect(rested).toEqual(['a']);
    shut.add('b2');
    await end('b1');
    expect(rested).toEqual(['a', 'b']);
  });

  it('are told from other work beside the talk by their command', () => {
    expect(serves('npm run dev')).toEqual({});
    expect(serves('cd "../my shop" && npm run dev')).toEqual({ at: '../my shop' });
    // what could not be started again just so, or does more than that
    for (const c of ['npm test', 'npm run dev:seed', 'DATA_DIR=/tmp/copy npm run dev', 'npm run dev & node train.js', 'python3 -m http.server', 'npx vite-node import.ts', 'node train.js > vite.log']) expect(serves(c), c).toBeNull();
  });

  it('keep Claude awake only as far as the app needs it, and other work always', async () => {
    const live = (...ids: string[]) => ({ type: 'system', subtype: 'background_tasks_changed', session_id: 't', tasks: ids.map((id) => ({ task_id: `task-${id}` })) });
    // Claude tells that a task is there before it tells which step began it
    const at = (id: string, command: string, ...more: string[]) => [
      { type: 'assistant', session_id: 't', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command, run_in_background: true } }] } },
      live(id, ...more),
      { type: 'system', subtype: 'task_started', session_id: 't', task_id: `task-${id}`, tool_use_id: id },
    ];
    const query = (({ prompt }: { prompt: AsyncIterable<{ message: { content: string } }> }) => (async function* () {
      yield { type: 'system', subtype: 'init', session_id: 't', model: 'm', apiKeySource: 'none' } as unknown as SDKMessage;
      for await (const m of prompt) {
        for (const x of m.message.content === 'both' ? at('y', 'npm test', 'x') : at('x', 'npm run dev')) yield x as unknown as SDKMessage;
        yield { type: 'result', subtype: 'success', is_error: false, session_id: 't' } as unknown as SDKMessage;
      }
    })()) as unknown as AgentQuery;
    const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { query, history: async () => [], signIn: async () => true, changed: () => undefined });
    s.say('serve');
    await vi.waitFor(() => expect(s.idleSince).not.toBeNull());
    expect(s.serving).toEqual([undefined]);
    s.say('both');
    await vi.waitFor(() => expect(s.info.state).toBe('quiet'));
    expect(s.idleSince).toBeNull();
    s.close();
  });
});
