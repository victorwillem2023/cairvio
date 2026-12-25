import type { CanUseTool, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { workFolders } from '../src/engine/changes';
import { Session, type AgentQuery } from '../src/engine/session';
import { allCommitted, asksFirst, finished, mustBeClean, repoAt } from '../src/engine/shut';
import { onlyLooks, onlySaves, wentTo } from '../src/engine/steps';
import { applyLine, empty, type Line, type Running } from '../src/engine/timeline';
import type { SessionInfo, SessionState } from '../src/shared/types';

it('keeps a session with a card that nobody pressed yet', () => {
  const card = { id: 'c', title: 'A roof', blocks: [], button: 'board' as const };
  expect([is({ cards: [card] }), is({ cards: [{ ...card, choice: 'no' }] })]).toEqual([false, true]);
});
const is = (more: Partial<SessionInfo>) => finished({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0, ...more });

it('only a session with nothing left to do leaves the list by itself', () => {
  expect([is({ stages: ['plan', 'build', 'check', 'commit'] }), is({ stages: ['commit', 'push'] }), is({}), is({ spike: { question: 'q', end: 'dropped' } })]).toEqual([true, true, true, true]);
  // something waits for the person, or still goes on
  for (const state of ['needs-you', 'working', 'waiting'] as const) expect(is({ stages: ['commit'], state }), state).toBe(false);
  for (const more of [{ alarm: true }, { wakeAt: 5 }, { unread: true }, { loose: true }, { unheard: { text: 'x', why: { kind: 'offline' } } }, { legs: [{ state: 'busy' }] }] as Partial<SessionInfo>[]) expect(is({ stages: ['commit'], ...more }), JSON.stringify(more)).toBe(false);
  // work that isn't committed
  expect([is({ stages: ['plan', 'build'] }), is({ changes: [{}] as never }), is({ beside: { folder: '/p' } as never }), is({ spike: { question: 'q' } })]).toEqual([false, false, false, false]);
});

it('work after a try-out in the same talk counts as work', () => {
  const tried = { spike: { question: 'q', end: 'dropped' as const } };
  expect([is(tried), is({ ...tried, loose: true }), is({ ...tried, changes: [{}] as never }), is({ ...tried, stages: ['check'] })]).toEqual([true, false, false, true]);
});

it('asks before it stops anything', () => {
  const s: SessionInfo = { id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 };
  expect([asksFirst(s, false), asksFirst({ ...s, state: 'needs-you' }, false)]).toEqual([false, false]);
  expect([asksFirst(s, true), asksFirst({ ...s, alarm: true }, false), asksFirst({ ...s, state: 'waiting', wakeAt: 5 }, false), asksFirst({ ...s, state: 'working' }, false)]).toEqual([true, true, true, true]);
});

it('knows a command that only looks, and a folder where everything is committed', async () => {
  for (const c of ['ls -la', 'cd src && grep -rn "a > b" . | head -5', 'git log --oneline', 'cat a.txt 2>/dev/null', 'git push', "sed -n '1,5p' a", 'find . -name x']) expect(onlyLooks(c), c).toBe(true);
  for (const c of ["sed -i 's/a/b/' x.ts", 'git mv a b', 'npx codemod .', 'cat a > b', 'ls; rm x', 'echo $(rm x)', 'echo "$(rm x)"', 'find . -delete', 'ls & npm run fix', 'git diff --output=x', 'git log --outpu=x', 'git diff "--output=x"', 'npm run lint -- --fix', 'npm test -- -u', 'npm run gate -- --update-baseline', "sed -n -i 5p x", "sed -n 5p x -i", "sed -n --in-place 5p x", 'sed -n "w out" x', 'find . "-delete"']) expect(onlyLooks(c), c).toBe(false);
  const dir = mkdtempSync(join(tmpdir(), 'shut-'));
  expect(await allCommitted(dir)).toBe(false);
  execFileSync('git', ['init', '-q'], { cwd: dir });
  expect(await allCommitted(dir)).toBe(true);
  writeFileSync(join(dir, 'x'), '1');
  expect(await allCommitted(dir)).toBe(false);
});

it('asks git where work can be left, and not for a talk beside someone else’s changes', () => {
  const s: SessionInfo = { id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, done: SessionInfo = { ...s, stages: ['commit'] };
  // a talk, and work that was brought to main from a folder of its own
  expect([mustBeClean(s, [], false), mustBeClean(done, [], true)]).toEqual([[], []]);
  // a command that can have changed something, a commit in the project itself, and each folder that is still there
  expect([mustBeClean({ ...s, ran: true }, [], false), mustBeClean({ ...done, places: ['/p', '/q'] }, [], true), mustBeClean(done, [], false), mustBeClean(done, ['/p-a', '/p-b'], true)]).toEqual([['/p'], ['/p', '/q'], ['/p'], ['/p-a', '/p-b']]);
  expect([onlySaves('git add x && git commit -m "a > b"'), onlySaves('npx cairvio session foo --finish'), onlySaves('git commit -m x && npm run make'), onlySaves("sed -i s/a/b/ x && git commit -am y")]).toEqual([true, true, false, false]);
});

/** An agent that does one step for the first words, and asks for it when they say so. */
function talk(info: Partial<SessionInfo> = {}) {
  let ended = false;
  const query = (({ prompt, options }: { prompt: AsyncIterable<{ message: { content: string } }>; options: { canUseTool: CanUseTool; abortController: AbortController } }) => {
    const { signal } = options.abortController, over = new Promise<void>((r) => signal.addEventListener('abort', () => r()));
    return Object.assign((async function* () {
      yield { type: 'system', subtype: 'init', session_id: 'a', model: 'm', apiKeySource: 'none' } as unknown as SDKMessage;
      try {
        for await (const m of prompt) {
          if (m.message.content === 'edit') {
            yield { type: 'assistant', session_id: 'a', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'e', name: 'Edit', input: { file_path: '/p/x.ts', old_string: 'a', new_string: 'b' } }] } } as unknown as SDKMessage;
            yield { type: 'user', session_id: 'a', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: 'e', content: 'ok' }] } } as unknown as SDKMessage;
            yield { type: 'result', subtype: 'success', is_error: false, session_id: 'a' } as unknown as SDKMessage;
            continue;
          }
          if (m.message.content === 'ask') await options.canUseTool('Bash', { command: 'rm x' }, { signal, toolUseID: 't', requestId: 'r' });
          await over;
          return;
        }
      } finally { await new Promise((r) => setTimeout(r, 30)); ended = true; }
    })(), { interrupt: async () => undefined });
  }) as unknown as AgentQuery;
  const tools = { query, history: async () => [], signIn: async () => true, changed: () => undefined };
  const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet' as SessionState, stages: [], updated: 0, ...info }, tools);
  return { s, again: () => new Session(s.info, tools), ended: () => ended };
}

it('closing one that works keeps the words it didn’t read, and it can go on later', async () => {
  const { s, again, ended } = talk();
  s.say('build it');
  await vi.waitFor(() => expect(s.info.agentId).toBe('a'));
  s.say('and make the header blue');
  await s.letGo();
  // its program is gone before another one can start
  expect(ended()).toBe(true);
  const next = again();
  expect([next.info.state, next.view().question?.kind]).toEqual(['needs-you', 'trouble']);
  expect(next.info.unheard?.text).toContain('and make the header blue');
});

it('closing on a question in the middle of a step leaves a way on', async () => {
  const { s, again } = talk();
  s.say('ask');
  await vi.waitFor(() => expect(s.info.state).toBe('needs-you'));
  await s.letGo();
  expect(again().view().question?.kind).toBe('trouble');
});

it('one that waited for its own time doesn’t go on while it is closed', async () => {
  const { s, again } = talk({ state: 'waiting', wakeAt: Date.now() + 60_000 });
  await s.letGo();
  const next = again();
  expect([next.info.wakeAt, next.info.state, next.view().question?.kind]).toEqual([undefined, 'needs-you', 'trouble']);
});

it('a change that isn’t committed is known, also without a folder of its own', async () => {
  const { s } = talk();
  s.say('edit');
  await vi.waitFor(() => expect([s.info.loose, s.busy]).toEqual([true, false]));
  expect(finished({ ...s.info, state: 'quiet' })).toBe(false);
  s.close();
});

it('what is left to commit stays known when the talk is read back, and a closed one says nothing anymore', async () => {
  const { s, again } = talk({ loose: true, ran: true, agentId: 'a' });
  await s.load();
  expect([s.info.loose, s.info.ran]).toEqual([true, true]);
  await s.letGo();
  const next = again(), { updated } = next.info;
  s.show();
  await new Promise((r) => setTimeout(r, 5));
  expect(next.info.updated).toBe(updated);
});

it('a commit in the talk that is read back takes away nothing that was known after it', async () => {
  const line = (type: string, content: object[]) => ({ type, session_id: 'a', parent_tool_use_id: null, message: { content } });
  const history = async () => [line('assistant', [{ type: 'tool_use', id: 'c', name: 'Bash', input: { command: 'git commit -am x' } }]), line('user', [{ type: 'tool_result', tool_use_id: 'c', content: '[main 1234567] x' }])] as never;
  const of = async (more: Partial<SessionInfo>) => {
    const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: ['commit'], updated: 0, agentId: 'a', ...more }, { query: (() => undefined) as never, history, signIn: async () => true, changed: () => undefined });
    await s.load();
    s.show();
    return [s.info.loose, s.info.ran];
  };
  // a helper changed something after it, and the saved talk doesn't say so
  expect(await of({ loose: true, ran: true })).toEqual([true, true]);
  expect(await of({})).toEqual([undefined, undefined]);
});

it('the code of a try-out goes with it, and what changes after that is work', async () => {
  const { s } = talk({ loose: true, spike: { question: 'q' } });
  s.info.spike = { question: 'q', end: 'dropped' };
  s.show();
  expect(s.info.loose).toBeUndefined();
  s.say('edit');
  await vi.waitFor(() => expect([s.info.loose, s.busy]).toEqual([true, false]));
  s.close();
});

it('finds every folder the work still has, and says so when it can’t tell', async () => {
  const project = join(mkdtempSync(join(tmpdir(), 'shut-')), 'shop'), at = (cwd: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b', ...args], { cwd, stdio: 'pipe' });
  execFileSync('git', ['init', '-q', project]);
  at(project, 'commit', '-q', '--allow-empty', '-m', 'x');
  for (const t of ['one', 'two', 'dark-one']) at(project, 'worktree', 'add', '-q', '-b', t, `../shop-${t}`);
  const names = async (...topics: string[]) => (await workFolders(project, topics))?.map((f) => basename(f)) ?? null;
  expect([await names('one', 'two'), await names('one', 'gone'), await names()]).toEqual([['shop-one', 'shop-two'], ['shop-one'], []]);
  // on another branch it is still its folder
  at(`${project}-two`, 'checkout', '-q', '-b', 'other');
  expect(await names('two')).toEqual(['shop-two']);
  // halfway a rebase it stands on no branch
  at(`${project}-one`, 'checkout', '-q', '--detach');
  expect([await names('one'), await names('two')]).toEqual([null, ['shop-two']]);
  expect(await workFolders(tmpdir(), ['one'])).toBeNull();
});

/** What a talk with these steps leaves behind. */
function after(...steps: [name: string, input: object, output?: string][]) {
  const running: Running = new Map();
  return steps.reduce((t, [name, input, content = 'ok'], i) => [
    { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: `${i}`, name, input }] } },
    { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: `${i}`, content }] } },
  ].reduce((u, line) => applyLine(u, line as Line, running), t), empty());
}

it('a tool nobody knows can have changed files, and so can a helper', () => {
  expect([after(['mcp__files__write', {}]).ran, after(['Agent', { description: 'x' }]).ran]).toEqual([true, true]);
  expect([after(['Read', { file_path: 'x' }]).ran, after(['Agent', { subagent_type: 'Explore' }]).ran]).toEqual([undefined, undefined]);
});

it('work from before a try-out stays known when the try-out ends', async () => {
  const edit: [string, object] = ['Edit', { file_path: '/p/x.ts', old_string: 'a', new_string: 'b' }], start: [string, object] = ['Bash', { command: 'npx cairvio session spike-a' }];
  expect([after(edit, start).before, after(start, edit).before]).toEqual([{ loose: true, ran: false }, { loose: false, ran: false }]);
  const commit = (branch: string): [string, object, string] => ['Bash', { command: 'git commit -am x' }, `[${branch} 1234567] x`];
  // a commit in the try-out's own folder holds nothing of it, and one elsewhere does
  expect([after(edit, start, commit('spike-a')).before?.loose, after(edit, start, commit('main')).before]).toEqual([true, undefined]);
  const lines = (...steps: [string, object][]) => steps.flatMap(([name, input], i) => [
    { type: 'assistant', session_id: 'a', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: `${i}`, name, input }] } },
    { type: 'user', session_id: 'a', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: `${i}`, content: 'ok' }] } }]);
  const ends = async (...steps: [string, object][]) => {
    const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0, agentId: 'a', spike: { question: 'q', topic: 'spike-a' } }, { query: (() => undefined) as never, history: async () => lines(...steps) as never, signIn: async () => true, changed: () => undefined });
    await s.load();
    s.builds('other');
    return [s.info.loose, finished(s.info)];
  };
  expect([await ends(edit, start), await ends(start, edit)]).toEqual([[true, false], [undefined, true]]);
});

it('a closed one never starts by itself, also not after a restart', async () => {
  const { s, again } = talk({ state: 'waiting', wakeAt: Date.now() + 60_000, closed: 1 });
  expect([s.info.wakeAt, s.info.state]).toEqual([undefined, 'needs-you']);
  s.info.legs = [{ session: 'x', name: 'X', state: 'busy' }] as never;
  await s.letGo();
  s.legCame('x', '1');
  // the engine is still told about when it opens
  expect(again().info.legs?.[0]?.state).toBe('busy');
});

it('only Claude says what it still runs, so another agent is never sure', async () => {
  const { s } = talk({ agent: 'codex' }), { s: claude } = talk();
  expect(s.unsure).toBe(false);
  for (const x of [s, claude]) { x.say('edit'); await vi.waitFor(() => expect([x.info.loose, x.busy]).toEqual([true, false])); }
  expect([s.unsure, claude.unsure]).toEqual([true, false]);
  s.close(); claude.close();
});

it('going on in a terminal can change files', () => {
  const { s } = talk();
  s.info.said = 'Bigger buttons';
  s.elsewhere();
  // what they typed there is newer, and nobody here knows it
  expect([s.info.ran, finished({ ...s.info, state: 'quiet' }), s.info.said]).toEqual([true, false, '']);
});

it('remembers a change in the project itself, whatever is committed in a folder after it', () => {
  const edit = (path: string): [string, object] => ['Edit', { file_path: path, old_string: 'a', new_string: 'b' }];
  const start: [string, object] = ['Bash', { command: 'npx cairvio session foo' }], commit: [string, object, string] = ['Bash', { command: 'git commit -am x' }, '[foo 1234567] x'];
  const run = (command: string): [string, object] => ['Bash', { command }];
  const { loose, ran, places } = after(edit('/p/x.ts'), start, edit('/p-foo/y.ts'), commit);
  expect([loose, ran, places]).toEqual([false, false, ['/p/x.ts', '/p-foo/y.ts']]);
  // a command runs in the project unless it goes elsewhere first, and one that only looks can take the next one along
  expect(after(start, run('sed -i s/a/b/ x.ts'), commit).places).toEqual(['.']);
  expect(after(start, run('cd /p-foo && npm run fix'), commit).places).toEqual(['/p-foo']);
  expect(after(run('cd "/other repo" && ls'), run('rm x')).places).toEqual(['.', '/other repo']);
  expect(after(run('cp a ../other/b')).places).toEqual(['.', '../other/b']);
  expect(after(['mcp__files__write', { path: 'C:\\other\\b' }]).places).toEqual(['.', 'C:\\other\\b']);
  expect(after(['mcp__files__write', { files: [{ path: '/q/b' }] }]).places).toEqual(['.', '/q/b']);
  expect(after(['NotebookEdit', { notebook_path: '/q/n.ipynb' }]).places).toEqual(['/q/n.ipynb']);
  // only looking, and saving
  expect(after(run('cat /p/x.ts'), start, commit).places).toBeUndefined();
});

it('finds the repo a path lies in', () => {
  const root = mkdtempSync(join(tmpdir(), 'shut-')), project = join(root, 'shop'), other = join(root, 'shop-user-settings');
  for (const f of [project, other, join(project, 'copy')]) execFileSync('git', ['init', '-q', f]);
  expect(['.', 'src/x.ts', join(project, 'gone', 'x.ts')].map((p) => repoAt(project, p))).toEqual([[project], [project], [project]]);
  expect([repoAt(project, '../shop-user-settings/a/b.ts'), repoAt(project, 'copy/x.ts'), repoAt(project, join(root, 'x'))]).toEqual([[other], [join(project, 'copy')], []]);
  // a project without git has nothing that says it is saved
  expect([repoAt(root, 'x'), repoAt(root, tmpdir())]).toEqual([[root], []]);
});

it('stays when its talk can’t be read back', async () => {
  const of = async (history: () => Promise<never[]>) => { const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: ['commit'], updated: 0, agentId: 'a' }, { query: (() => undefined) as never, history, signIn: async () => true, changed: () => undefined }); await s.load(); return s.unknown; };
  expect([await of(async () => { throw Error('gone'); }), await of(async () => []), await of(async () => [{ type: 'user', parent_tool_use_id: null, message: { content: 'x' } }] as never)]).toEqual([true, true, false]);
});

it('follows a command to every folder it can work in', () => {
  const at = (command: string, went?: string[]) => wentTo(command, went).places;
  expect(at('cd /q && make')).toEqual(['/q']);
  // it can come back, or go on here when the first step fails
  for (const c of ['pushd /q && make && popd && sed -i x y', 'cd /q && make && cd - && rm x', 'cd /q; rm x']) expect(at(c), c).toEqual(expect.arrayContaining(['.', '/q']));
  expect(at('cd /q/My\\ Shop && rm x')).toEqual(['/q/My Shop']);
  expect(at('cd "$HOME/q" && rm x')).toEqual(['~/q']);
  expect(at('cd .. && cd other && rm x')).toEqual(expect.arrayContaining(['../other']));
  expect(at('cd .copies/x && rm x')).toEqual(['.', '.copies/x']);
  expect(at('cd "$X" && rm x')).toContain('?');
  expect(at('cd "$(git rev-parse --show-toplevel)" && rm x')).toEqual(['.']);
  for (const c of ['(cd /q && make) && rm x', 'cd /q && make; rm x', 'cd /q && make || rm x', 'cd /q && make & rm x']) expect(at(c), c).toEqual(expect.arrayContaining(['.', '/q']));
  expect(at('cd /q && make 2>&1 | tail -3')).toEqual(['/q']);
  // a name whose value stands there, a new folder, and a script that is only written
  expect([at('T=$(mktemp -d) && cd "$T" && npm pack x'), at('D=/q; cd $D && rm x')]).toEqual([['.', '/tmp'], expect.arrayContaining(['.', '/q'])]);
  expect(at('mkdir -p src/a && cd $_ && touch x')).toEqual(['.', 'src/a']);
  expect(at('cat > x.sh <<\'EOF\'\ncd "$(dirname "$0")"\nEOF')).toEqual(['.']);
  expect(at('bash <<EOF\ncd /q\nrm x\nEOF')).toContain('/q');
  expect(at('sed -i s/a/b/ .worktrees/x/a.ts')).toEqual(['.', '.worktrees/x/a.ts']);
  // saying the same again adds nothing, and going back and forth stays small
  let went: string[] = [];
  for (let i = 0; i < 200; i++) ({ went } = wentTo(i % 3 ? 'cd app && npm test' : 'cd ../web && npm test', went));
  expect(went.length).toBeLessThan(13);
  expect(wentTo('cd app && x', wentTo('cd app && x').went).went).toEqual(['app']);
  // the next one can begin where this one ended
  expect(at('rm x', wentTo('cd ../web && ls', ['~/q/api']).went)).toEqual(expect.arrayContaining(['.', '../web', '~/q/web']));
  expect(at('npm i https://host/x.tgz')).toEqual(['.']);
  const long = Date.now();
  wentTo(`${'\n'.repeat(50_000)}${' cd'.repeat(20_000)}`);
  expect(Date.now() - long).toBeLessThan(1000);
});

it('reads a talk back by the folder it began in, also when that is gone', async () => {
  const history = async (_: string, dir: string) => (dir === '/gone' ? [{ type: 'user', parent_tool_use_id: null, message: { content: 'x' } }] : []) as never;
  const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0, agentId: 'a', beside: { folder: '/gone' } as never }, { query: (() => undefined) as never, history, signIn: async () => true, changed: () => undefined });
  await s.load();
  expect(s.unknown).toBe(false);
});

it('knows the folder of a worktree tool and of Codex, and leaves notes aside', () => {
  const run = (command: string, more = {}): [string, object] => ['Bash', { command, ...more }], enter: [string, object, string] = ['EnterWorktree', { name: 'x' }, 'Created worktree at /p/.claude/worktrees/x on branch x'];
  expect(after(enter, run('rm x')).places).toEqual(expect.arrayContaining(['.', '/p/.claude/worktrees/x']));
  expect(after(enter, ['ExitWorktree', {}], run('rm x')).places).not.toContain('?');
  expect(after(['EnterWorktree', {}], run('rm x')).places).toContain('?');
  expect(after(run('rm x', { cwd: '/q' })).places).toEqual(['.', '/q']);
  expect([after(['Write', { file_path: '/tmp/n.md' }]).loose, after(['Write', { file_path: '/p/tmp/n.md' }]).loose]).toEqual([undefined, true]);
});

it('looks again where its work is, because a folder can have become a repo since', async () => {
  const root = mkdtempSync(join(tmpdir(), 'shut-')), project = join(root, 'p'), other = join(root, 'q');
  for (const d of [project, other]) mkdirSync(d);
  const { s } = talk({ project });
  (s as unknown as { t: object }).t = { ...(s as unknown as { t: object }).t, places: [other] };
  s.show();
  expect(s.info.places).toEqual([]);
  execFileSync('git', ['init', '-q', other]);
  s.placesNow();
  expect(s.info.places).toEqual([other]);
});

it('finds where a script writes that is fed to another program or written first', () => {
  for (const c of ["python3 - <<'EOF'\nopen('/q/x.txt','w').write('1')\nEOF", "cat > /tmp/x.py <<EOF\nopen('/q/x.txt','w')\nEOF\npython3 /tmp/x.py"]) expect(wentTo(c).places, c).toEqual(expect.arrayContaining(['.', '/q/x.txt']));
});

it('counts a command from its start, because a program that stops halfway never says how it ended', () => {
  const begins = (name: string, input: object) => applyLine(empty(), { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: '1', name, input }] } } as Line, new Map());
  const { ran, places } = begins('Bash', { command: 'cd /q && npm run make' });
  expect([ran, places]).toEqual([true, ['/q']]);
  expect(begins('Edit', { file_path: '/q/x.ts' }).places).toEqual(['/q/x.ts']);
  expect([begins('Bash', { command: 'ls' }).ran, begins('Read', { file_path: '/q/x' }).places]).toEqual([undefined, undefined]);
});

it('keeps apart what several calls in one message change', () => {
  const calls = { edit: ['Edit', { file_path: '/p/a.ts' }, 'ok'], make: ['Bash', { command: 'npm run make' }, 'ok'], commit: ['Bash', { command: 'git commit -am x' }, '[main 1234567] x'], spike: ['Bash', { command: 'npx cairvio session spike-x' }, 'ok'], enter: ['EnterWorktree', {}, 'Created worktree at /p/.claude/worktrees/x on branch x'] } as const;
  type Name = keyof typeof calls;
  const beside = (names: Name[], ended: Name[] = names) => {
    const running: Running = new Map(), line = (type: string, content: object[]) => ({ type, parent_tool_use_id: null, message: { content } }) as Line;
    const t = applyLine(empty(), line('assistant', names.map((n) => ({ type: 'tool_use', id: n, name: calls[n][0], input: calls[n][1] }))), running);
    return ended.reduce((u, n) => applyLine(u, line('user', [{ type: 'tool_result', tool_use_id: n, content: calls[n][2] }]), running), t);
  };
  expect([beside(['edit', 'spike']).before, beside(['make', 'spike']).before, beside(['make', 'commit', 'spike']).before]).toEqual([{ loose: true, ran: false }, { loose: false, ran: true }, { loose: false, ran: false }]);
  // the commit ended, and the command beside it was cut off
  expect([beside(['commit', 'make'], ['commit']).ran, beside(['commit']).ran]).toEqual([true, false]);
  expect(beside(['enter', 'make']).places).toEqual(['.', '/p/.claude/worktrees/x']);
});
