import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { addressOf, answers, listens, localAddress, openLine, serve, servedAt } from '../src/engine/live';
import { isPointed, POINTED_FOLDER, withoutPointed, withPointed } from '../src/engine/pointed';
import { practice } from '../src/engine/practice';
import { Session, type AgentQuery } from '../src/engine/session';
import { applyLine, empty, type Line, type Running } from '../src/engine/timeline';

vi.setConfig({ testTimeout: 60_000 });
const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd, stdio: 'ignore' });

describe('where the app is', () => {
  it('hears that an app is gone, without asking it for a page', async () => {
    let asked = 0;
    const app = createServer((_q, r) => { asked++; r.end(); }).listen(0, '127.0.0.1');
    await new Promise((r) => app.once('listening', r));
    const url = `http://127.0.0.1:${(app.address() as { port: number }).port}/plan`;
    expect(await listens(url)).toBe(true);
    await new Promise((r) => app.close(r));
    expect([await listens(url), asked]).toEqual([false, 0]);
  });
  it('reads the address from the hand-over, only on this computer', () => {
    expect(openLine('Built.\n> Open: http://127.0.0.1:5174/plan\n> Try this: press it')).toBe('http://127.0.0.1:5174/plan');
    expect(openLine('**Open:** [the app](x) ')).toBeNull();
    expect(openLine('- **Open:** <http://localhost:8788/>.')).toBe('http://localhost:8788/');
    expect(openLine('Open: https://example.com/')).toBeNull();
    expect(openLine('Open: [the plan](http://[::1]:5174/plan)')).toBeNull();
    expect(openLine('Open: http://[::1]:5174/plan')).toBe('http://[::1]:5174/plan');
    expect(openLine('Open: [http://localhost:5174/](http://localhost:5174/)')).toBe('http://localhost:5174/');
    expect(localAddress('http://127.0.0.1.example.com/')).toBeNull();
    expect(localAddress('file:///etc/hosts')).toBeNull();
    expect(servedAt('The dev server runs already: http://127.0.0.1:8790\n  logs: x')).toBe('http://127.0.0.1:8790/');
  });
  it('finds the port of the session’s own folder', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-'));
    const project = join(dir, 'p');
    execFileSync('git', ['init', '-q', '-b', 'main', project]);
    git(project, 'commit', '--allow-empty', '-m', 'a');
    git(project, 'worktree', 'add', '-b', 'city', join(dir, 'p-city'));
    writeFileSync(join(dir, 'p-city', '.env'), 'KEY=1\r\nPORT=8791\r\n');
    expect(await addressOf(project, 'city')).toBe('http://127.0.0.1:8791/');
    expect(await addressOf(project, 'other')).toBeNull();
  });
  it('sees whether it answers, and says why it did not start', async () => {
    const s = createServer((_q, a) => a.end('hi'));
    await new Promise<void>((r) => { s.listen(0, '127.0.0.1', r); });
    const url = `http://127.0.0.1:${(s.address() as { port: number }).port}/`;
    expect(await answers(url)).toBe(true);
    await new Promise((r) => { s.close(r); s.closeAllConnections(); });
    expect(await answers(url)).toBe(false);
    const program = join(mkdtempSync(join(tmpdir(), 'cairvio-')), 'c.mjs');
    writeFileSync(program, 'console.error(process.argv.slice(2).join(" ")); process.exit(1)');
    expect(await serve(tmpdir(), 'city', program)).toEqual({ why: 'session --serve city --no-ui-loop' });
  });
  it('counts every hand-over, so the app opens again each time', () => {
    const running: Running = new Map();
    const say = (text: string): Line => ({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
    const t = ['Open: http://127.0.0.1:5174/a', 'Working on it', 'Open: http://127.0.0.1:5174/b'].reduce((x, w) => applyLine(x, say(w), running), empty());
    expect(t.app).toEqual({ url: 'http://127.0.0.1:5174/b', turn: 2 });
  });
});

describe('what the person pointed at', () => {
  it('goes along as files to read, and never as words of theirs', () => {
    const sent = withPointed('Make this bigger', ['/tmp/cairvio-pointed/a.json', '/tmp/cairvio-pointed/a.png']);
    expect(sent).toContain('- /tmp/cairvio-pointed/a.png');
    expect(withoutPointed(sent)).toBe('Make this bigger');
    expect(withPointed('Hi', [])).toBe('Hi');
  });
  it('gives an agent only the folder of its own session', async () => {
    const notes = join(mkdtempSync(join(tmpdir(), 'cairvio-')), POINTED_FOLDER);
    const seen: unknown[] = [];
    const query: AgentQuery = ({ options }) => { seen.push(options?.additionalDirectories); return Object.assign((async function* () {})(), { interrupt: async () => undefined }); };
    for (const id of ['one', 'two']) new Session({ id, project: '/p', title: '', state: 'quiet', stages: [], updated: 0 }, { query, notes, history: async () => [], signIn: async () => true, changed: () => {} }).say('Hi');
    await vi.waitFor(() => expect(seen).toEqual([[join(notes, 'one')], [join(notes, 'two')]]));
    expect(existsSync(join(notes, 'two'))).toBe(true);
    expect([join(notes, 'one', 'a.png'), join(notes, 'a.png'), '/w/one/a.png'].map(isPointed)).toEqual([true, true, false]);
  });
  it('lets the practice agent read those files only, also when the words hold a list', async () => {
    const s = new Session({ id: 's', project: '/p', title: '', state: 'quiet', stages: [], updated: 0 }, { query: practice(0), history: async () => [], signIn: async () => true, changed: () => {} });
    s.say('- Make the button bigger\n- And see package.json');
    await vi.waitFor(() => expect(s.info.state).toBe('needs-you'));
    expect(s.question?.kind).toBe('reply');
  });
  it('does not show its own picture a second time', () => {
    const running: Running = new Map();
    const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aa' } };
    const read = (path: string) => [
      { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: path, name: 'Read', input: { file_path: path } }] } },
      { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: path, content: [image] }] } },
    ] as Line[];
    const t = [...read('C:\\Temp\\cairvio-pointed\\a.png'), ...read('/w/after.png')].reduce((x, l) => applyLine(x, l, running), empty());
    expect(t.items.filter((i) => i.kind === 'pictures').flatMap((i) => i.pictures.map((p) => p.name))).toEqual(['after']);
    expect(t.items[0]).toMatchObject({ steps: [{ label: 'What you pointed at' }, { label: 'w/after.png' }] });
  });
  it('leaves the picture of a try in the app with that step', () => {
    const image = { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'aa' } };
    const lines = [
      { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'u1', name: 'mcp__cairvio__use', input: { steps: [{ do: 'press', on: 'Lamp' }] } }] } },
      { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'u1', content: [{ type: 'text', text: '[seen 0a1b2c3d] Your own copy' }, image] }] } },
    ] as Line[], running: Running = new Map();
    const t = lines.reduce((x, l) => applyLine(x, l, running), empty());
    expect(t.items.map((i) => i.kind)).toEqual(['work']);
  });
});
