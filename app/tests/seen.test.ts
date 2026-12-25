import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { apart, evened, judgedIt, judging, lookAtIt, lookedIn, lookOf, newIn, sheet, startsQuietly, visible, type Shown } from '../src/engine/seen';
import { Session, type AgentQuery, type Tools } from '../src/engine/session';
import type { Line } from '../src/engine/timeline';
import type { SessionInfo } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir, encoding: 'utf8' });
const put = (dir: string, path: string, text: string) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
const shown = (id: string, more: Partial<Shown> = {}): Shown => ({ seen: { id, at: 1, page: '/', frames: 1, state: 'looking' }, files: [`/tmp/cairvio-pointed/s/look-${id}.jpg`, `/tmp/cairvio-pointed/s/look-${id}.json`], same: false, can: true, ...more });

describe('what can be seen of a change', () => {
  it('knows screens from code behind them, and leaves out what nobody sees', () => {
    for (const f of ['src/App.tsx', 'src/web/list.css', 'index.html', 'public/hero.png', 'src/components/pick.ts', 'client/main.js']) expect([f, visible(f)]).toEqual([f, 'yes']);
    for (const f of ['src/routes/options.ts', 'src/server/public.ts', 'main.py']) expect([f, visible(f)]).toEqual([f, 'perhaps']);
    for (const f of ['tests/a.test.ts', 'README.md', 'docs/a.md', 'package.json', '.github/x.yml', 'vite.config.ts', 'src/a.d.ts', 'notes.sql', 'shot.png', 'src/shots/after.png']) expect([f, visible(f)]).toEqual([f, 'no']);
    expect(visible('src/player.ts', true)).toBe('yes');
    expect(visible('server/score.ts', true)).toBe('perhaps');
  });

  it('reads from git what is new, also when a command changed it or it was committed', async () => {
    const dir = temp(), no = async () => false;
    git(dir, 'init', '-q', '-b', 'main');
    put(dir, 'src/a.css', 'a{}'); put(dir, 'src/b.ts', '1'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'one');
    const own = `${dir}-work`;
    git(dir, 'worktree', 'add', '-q', '-b', 'work', own);
    const start = await lookOf(dir, own, no);
    expect(start.key).toBe('');
    put(own, 'README.md', 'x');
    expect(newIn(start, await lookOf(dir, own, no))).toBe('no');
    put(own, 'src/b.ts', '2');
    const code = await lookOf(dir, own, no);
    expect(newIn(start, code)).toBe('perhaps');
    put(own, 'src/a.css', 'a{color:red}');
    const style = await lookOf(dir, own, no);
    expect(newIn(code, style)).toBe('yes');
    git(own, 'add', '-A'); git(own, 'commit', '-qm', 'two');
    expect(newIn(style, await lookOf(dir, own, no))).toBe('no');
    put(own, 'src/b.ts', '3');
    // the button changed earlier, so this is only about the code
    expect(newIn(style, await lookOf(dir, own, no))).toBe('perhaps');
    put(own, 'src/a.css', 'a{}'); put(own, 'src/b.ts', '1');
    expect((await lookOf(dir, own, no)).key).toBe('');
  });

  it('starts only a page by itself, never something with a window of its own', () => {
    const dir = temp(), dev = (runs: string) => { put(dir, 'package.json', JSON.stringify({ scripts: { dev: runs } })); return startsQuietly(dir, { command: 'npm run dev' }); };
    expect(['vite', 'next dev', 'node server.js', 'cross-env A=1 vite --host'].map(dev)).toEqual([true, true, true, true]);
    expect(['electron-vite dev', 'electron .', 'expo start', 'tauri dev', 'vite build && electron .', 'make'].map(dev)).toEqual([false, false, false, false, false, false]);
    expect(startsQuietly(dir, null)).toBe(false);
  });

  it('compares two pictures, and lays a clip out in one', () => {
    const a = new Uint8Array([10, 10, 10, 255, 200, 200, 200, 255]), b = new Uint8Array([20, 15, 10, 255, 20, 200, 200, 255]);
    expect(apart(a, a)).toBe(0);
    expect(apart(a, b)).toBe(1);
    expect(apart(a, new Uint8Array(4))).toBe(Infinity);
    const one = (n: number) => new Uint8Array([n, n, n, n]), all = sheet([one(1), one(2), one(3), one(4)], 1, 1, 3);
    expect([all.width, all.height, [...all.bytes].filter((_, i) => i % 4 === 0)]).toEqual([3, 2, [1, 2, 3, 4, 0, 0]]);
  });

  it('sends no yes along, and is read back out of a saved session', () => {
    for (const more of [{}, { same: true }, { can: false }]) {
      const text = lookAtIt(shown('0a1b2c3d', more));
      expect(saidInPrompt(text)).toMatchObject({ commit: false, push: false });
      expect(lookedIn(text)).toBe('0a1b2c3d');
    }
    expect(lookedIn('Look at look-0a1b2c3d.jpg')).toBeNull();
    expect([judgedIt('Looks right.'), judgedIt('**Looks right.**'), judgedIt('Can’t see it.'), judgedIt('Looks right on a wide screen, but the button is cut off on a phone.')]).toEqual(['right', 'right', 'unseen', null]);
    expect([judging('Loo'), judging('Looks right.'), judging('Look, the button')]).toEqual([true, true, false]);
  });
});

/** An agent that says these things, one for each message, and changes a file first where that is said. */
function agent(turns: { edit?: boolean; say: string }[]) {
  const sent: SDKUserMessage[] = [], lines: Line[] = [];
  const query: AgentQuery = ({ prompt }) => {
    let n = 0;
    const base = { session_id: 'x', parent_tool_use_id: null };
    const play = (async function* () {
      for await (const m of prompt) {
        sent.push(m);
        lines.push({ type: 'user', message: m.message, parent_tool_use_id: null });
        const now = turns.shift() ?? { say: 'Nothing left.' }, all: Line[] = [];
        if (now.edit) {
          const id = `t${++n}`;
          all.push({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Edit', input: { file_path: 'src/a.css', old_string: 'a', new_string: 'b' } }] }, parent_tool_use_id: null });
          all.push({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] }, parent_tool_use_id: null });
        }
        all.push({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: now.say }] }, parent_tool_use_id: null });
        for (const l of all) { lines.push(l); yield { ...base, ...l, uuid: 'u' } as never; }
        yield { ...base, type: 'result', subtype: 'success', is_error: false, uuid: 'u' } as never;
      }
    })();
    return Object.assign(play, { interrupt: async () => undefined });
  };
  return { sent, lines, query };
}
const info = (): SessionInfo => ({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 });
const DONE = 'The list is bigger.\n\nNeeded from you: say "done" when it works, or tell me what is wrong.';
function begin(turns: Parameters<typeof agent>[0], after: NonNullable<Tools['see']>['after'], own = info()) {
  const a = agent(turns), before = vi.fn();
  const tools: Tools = { query: a.query, history: async () => a.lines, signIn: async () => true, changed: () => {}, see: { before, after } };
  return { ...a, before, tools, s: new Session(own, tools) };
}
const rests = (s: Session) => vi.waitFor(() => { if (s.info.state === 'working') throw Error('still busy'); }, { timeout: 10_000, interval: 5 });
const looks = (s: Session) => s.view().items.flatMap((it) => (it.kind === 'seen' ? it.looks : []));

describe('a picture after each change', () => {
  it('has the agent look before the person has to, and keeps what it handed over', async () => {
    let n = 0;
    const { s, sent, before } = begin([{ edit: true, say: DONE }, { say: 'Looks right.' }], async () => shown(`0000000${++n}`));
    s.say('make the list bigger');
    await rests(s);
    expect(before).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.origin).toBeUndefined();
    expect(looks(s)).toMatchObject([{ id: '00000001', state: 'right' }]);
    // the picture stands above the last words, and the question is the one of the hand-over
    expect(s.view().items.slice(-2)).toMatchObject([{ kind: 'seen' }, { kind: 'say', text: DONE }]);
    expect(s.view().question).toMatchObject({ kind: 'reply' });
    expect(s.info.seen).toMatchObject([{ id: '00000001', state: 'right' }]);
    s.close();
  });

  it('takes a new one after a repair, and stops asking after three', async () => {
    let n = 0;
    const fix = { edit: true, say: DONE };
    const { s, sent } = begin([fix, fix, fix, fix, fix], async (_i, { known }) => { expect(known).toHaveLength(n); return shown(`0000000${++n}`); });
    s.say('make the list bigger');
    await rests(s);
    expect(sent).toHaveLength(4);
    expect(looks(s).map((l) => l.state)).toEqual(['repaired', 'repaired', 'repaired', 'shown']);
    expect(s.view().items.filter((it) => it.kind === 'seen')).toHaveLength(1);
    expect(s.view().question).toMatchObject({ kind: 'reply' });
    s.close();
  });

  it('costs nothing when no file was touched, nothing new shows, or the app gives no picture', async () => {
    const after = vi.fn(async () => null);
    const { s, sent } = begin([{ say: 'It is a list.' }, { edit: true, say: DONE }, { edit: true, say: DONE }], after);
    s.say('what is this?'); await rests(s);
    expect(after).not.toHaveBeenCalled();
    s.say('change the server'); await rests(s);
    after.mockRejectedValueOnce(Error('no window'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    s.say('again'); await rests(s);
    quiet.mockRestore();
    expect(after).toHaveBeenCalledTimes(2);
    expect(sent).toHaveLength(3);
    expect(looks(s)).toEqual([]);
    expect(s.view().question).toMatchObject({ kind: 'reply' });
    s.close();
  });

  it('lets go of the picture when the person stops or speaks first, and takes it later', async () => {
    const stops: AbortSignal[] = [];
    let give: (x: Shown | null) => void = () => undefined;
    const { s, sent } = begin([{ edit: true, say: DONE }, { say: 'Sure.' }, { say: 'Looks right.' }], (_i, _a, stop) => { stops.push(stop); return new Promise((r) => { give = r; }); });
    s.say('make the list bigger');
    await vi.waitFor(() => expect(stops).toHaveLength(1));
    expect(s.view()).toMatchObject({ state: 'working', looks: true, question: null });
    await s.stop();
    expect(stops[0]!.aborted).toBe(true);
    expect(s.info.state).not.toBe('working');
    give(shown('00000001'));
    await new Promise((r) => setTimeout(r, 20));
    expect(sent).toHaveLength(1);
    s.say('is it on the phone too?');
    await vi.waitFor(() => expect(stops).toHaveLength(2));
    give(shown('00000002'));
    await rests(s);
    expect(sent).toHaveLength(3);
    expect(looks(s)).toMatchObject([{ id: '00000002', state: 'right' }]);
    s.close();
  });

  it('keeps a remark about the picture, and the question of the hand-over with it', async () => {
    for (const say of ['The footer was cut off before my change already.', 'Looks right. The footer was cut off before.']) {
      const first = begin([{ edit: true, say: DONE }, { say }], async () => shown('00000001'));
      first.s.say('make the list bigger');
      await rests(first.s);
      first.s.close();
      const later = new Session(JSON.parse(JSON.stringify(first.s.info)) as SessionInfo, first.tools);
      await later.load();
      for (const s of [first.s, later]) {
        expect(s.view().items.at(-1)).toMatchObject({ kind: 'say', text: say });
        expect(s.view().question).toMatchObject({ kind: 'reply' });
        expect(looks(s)).toMatchObject([{ state: 'shown' }]);
      }
      later.close();
    }
  });

  it('is handed over, not stopped halfway, when the program closes during the picture', async () => {
    const first = begin([{ edit: true, say: DONE }], () => new Promise(() => undefined));
    first.s.say('make the list bigger');
    await vi.waitFor(() => expect(first.s.view().looks).toBe(true));
    const crashed = JSON.stringify(first.s.info);
    first.s.close();
    for (const saved of [crashed, JSON.stringify(first.s.info)]) {
      const s = new Session(JSON.parse(saved) as SessionInfo, first.tools);
      await s.load();
      expect(s.view()).toMatchObject({ state: 'needs-you', question: { kind: 'reply' } });
      s.close();
    }
  });

  it('keeps the question of the hand-over after a repair that asks nothing', async () => {
    let n = 0;
    const { s } = begin([{ edit: true, say: DONE }, { edit: true, say: 'The button was cut off. I repaired it.' }, { say: 'Looks right.' }], async () => shown(`0000000${++n}`));
    s.say('make the list bigger'); await rests(s);
    expect(s.view().question).toMatchObject({ kind: 'reply' });
    s.close();
  });

  it('also stops what the person said meanwhile, when they press Stop during a picture', async () => {
    let work: () => void = () => undefined;
    const interrupt = vi.fn(async () => undefined), base = { session_id: 'x', parent_tool_use_id: null, uuid: 'u' };
    const query: AgentQuery = ({ prompt }) => Object.assign((async function* () {
      for await (const m of prompt) {
        void m;
        await new Promise<void>((r) => { work = r; });
        yield { ...base, type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'e', name: 'Edit', input: { file_path: 'src/a.css', old_string: 'a', new_string: 'b' } }] } } as never;
        yield { ...base, type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'e', content: 'ok' }] } } as never;
        yield { ...base, type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: DONE }] } } as never;
        yield { ...base, type: 'result', subtype: 'success', is_error: false } as never;
      }
    })(), { interrupt });
    const s = new Session(info(), { query, history: async () => [], signIn: async () => true, changed: () => {}, see: { before: () => undefined, after: () => new Promise(() => undefined) } });
    s.say('one'); await new Promise((r) => setTimeout(r, 30));
    s.say('two'); work();
    await vi.waitFor(() => expect(s.view().looks).toBe(true));
    await s.stop();
    expect(interrupt).toHaveBeenCalledOnce();
    s.close();
  });

  it('keeps the last picture with its own round after a restart', async () => {
    let n = 0;
    const fix = { edit: true, say: DONE };
    const first = begin([fix, fix, fix, fix, { say: 'It is a list.' }], async () => shown(`0000000${++n}`));
    first.s.say('make the list bigger'); await rests(first.s);
    first.s.say('what is it?'); await rests(first.s);
    first.s.close();
    const s = new Session(JSON.parse(JSON.stringify(first.s.info)) as SessionInfo, first.tools);
    await s.load();
    expect(looks(s).map((l) => l.id)).toEqual(['00000001', '00000002', '00000003', '00000004']);
    const kinds = s.view().items.map((it) => it.kind);
    expect(kinds.lastIndexOf('seen')).toBeLessThan(kinds.lastIndexOf('you'));
    s.close();
  });

  it('is the same after the program closed', async () => {
    let n = 0;
    const first = begin([{ edit: true, say: DONE }, { edit: true, say: DONE }, { say: 'Looks right.' }], async () => shown(`0000000${++n}`));
    first.s.say('make the list bigger');
    await rests(first.s);
    first.s.close();
    const s = new Session(JSON.parse(JSON.stringify(first.s.info)) as SessionInfo, first.tools);
    await s.load();
    expect(looks(s)).toMatchObject([{ id: '00000001', state: 'repaired' }, { id: '00000002', state: 'right', at: 1 }]);
    expect(s.view().items.at(-1)).toMatchObject({ kind: 'say', text: DONE });
    expect(s.view().question).toMatchObject({ kind: 'reply' });
    expect(s.view().items.filter((it) => it.kind === 'you')).toHaveLength(1);
    s.close();
  });
});

it('compares two pictures that differ a line in height, and no others', () => {
  const row = 8, a = new Uint8Array(10 * row), b = new Uint8Array(9 * row);
  expect(apart(...evened(a, b, row))).toBe(0);
  expect(apart(...evened(a, new Uint8Array(5 * row), row))).toBe(Infinity);
});
