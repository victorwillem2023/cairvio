import { mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { heldBy, tooFull } from '../src/engine/onward';
import { withOnward, withoutPointed } from '../src/engine/pointed';
import { Session, type AgentQuery, type Tools } from '../src/engine/session';
import type { Line } from '../src/engine/timeline';
import type { SessionInfo } from '../src/shared/types';

const HOUR = 60 * 60_000;
vi.setConfig({ testTimeout: 30_000 });
afterEach(() => { vi.restoreAllMocks(); });

interface Turn { say?: string; tokens?: number; more?: Partial<SDKMessage>[]; dies?: true }

/** A made-up Claude that keeps each session by its id, as the real one does, and says how much it holds. */
function long(turns: Turn[], more: Partial<SessionInfo> = {}, tools: Partial<Tools> = {}) {
  const notes = mkdtempSync(join(tmpdir(), 'cairvio-test-'));
  const kept = new Map<string, Line[]>(), started: (string | undefined)[] = [], sent: { id: string; text: string; origin: unknown }[] = [];
  let clock = Date.now(), nth = 0, ids = 0;
  const query = (({ prompt, options }: Parameters<AgentQuery>[0]) => (async function* () {
    started.push(options?.resume);
    const id = options?.resume ?? `s${++ids}`;
    for await (const m of prompt as AsyncIterable<SDKUserMessage>) {
      const { say = 'Fine.', tokens = 0, more = [], dies } = turns[nth++] ?? {};
      sent.push({ id, text: String(m.message.content), origin: m.origin });
      if (dies) throw Error('spawn failed');
      const line = { type: 'assistant', uuid: `u${nth}`, parent_tool_use_id: null, session_id: id, message: { content: [{ type: 'text', text: say }], usage: { input_tokens: 5, cache_read_input_tokens: tokens } } };
      kept.set(id, [...(kept.get(id) ?? []), m as Line, line as unknown as Line]);
      yield { type: 'system', subtype: 'init', session_id: id, model: 'm', apiKeySource: 'none' } as unknown as SDKMessage;
      yield line as unknown as SDKMessage;
      for (const x of more) yield { session_id: id, parent_tool_use_id: null, ...x } as SDKMessage;
      yield { type: 'result', subtype: 'success', session_id: id, result: say, is_error: false } as unknown as SDKMessage;
    }
  })()) as unknown as AgentQuery;
  const all: Tools = { query, history: async (id) => kept.get(id) ?? [], signIn: async () => true, changed: () => {}, notes, talks: join(notes, 'talks'), now: () => clock, ...tools };
  const open = (info: SessionInfo) => new Session(info, all);
  const s = open({ id: 's', project: notes, title: 'Seconds on the list', state: 'quiet', stages: [], updated: 0, ...more });
  const tell = async (text: string, on = s) => {
    const before = nth;
    on.say(text);
    await vi.waitFor(() => { if (nth === before || on.info.state === 'working') throw Error(on.info.state); }, { timeout: 10_000, interval: 5 });
  };
  const file = () => /^- (.+onward-\d+\.md)$/m.exec(sent.at(-1)!.text)?.[1];
  return { s, tell, open, sent, started, kept, notes, file, later: (ms: number) => { clock += ms; } };
}
const kinds = (s: Session) => s.view().items.map((it) => (it.kind === 'you' || it.kind === 'say' ? it.text : it.kind));

describe('when a talk is too full', () => {
  it('goes on while the service still has it at hand, unless it holds very much', () => {
    const at = (tokens: number, quiet: number) => tooFull({ tokens, at: 0 }, quiet);
    expect([at(99_000, 9 * HOUR), at(150_000, HOUR / 2), at(150_000, HOUR), at(250_000, HOUR / 12), at(250_000, HOUR / 6), tooFull(undefined, HOUR)]).toEqual([false, false, true, false, true, false]);
  });
  it('counts what the talk itself holds, and not a helper, a mistake or an agent that doesn’t say', () => {
    const m = (more: object, usage?: object) => ({ type: 'assistant', parent_tool_use_id: null, message: { content: [], usage }, ...more }) as unknown as SDKMessage;
    const usage = { input_tokens: 1, cache_read_input_tokens: 20, cache_creation_input_tokens: 300, output_tokens: 4000 };
    expect([m({}, usage), m({ parent_tool_use_id: 'x' }, usage), m({ error: 'rate_limit' }, usage), m({}), { type: 'system', subtype: 'holds', tokens: 7 } as unknown as SDKMessage].map(heldBy)).toEqual([4321, 0, 0, 0, 7]);
  });
  it('adds nothing that counts as a yes, or that the person sees', () => {
    const text = withOnward('make it blue', '/notes/s/onward-1.md');
    expect(saidInPrompt(text)).toMatchObject({ commit: false, push: false });
    expect(withoutPointed(text)).toBe('make it blue');
  });
});

describe('one long talk', () => {
  it('goes on in a fresh session that has everything the person said, and reads as one talk after a restart too', async () => {
    const { s, tell, open, sent, started, file, later } = long([{ say: 'Shown as seconds.' }, { say: 'They are blue now.', tokens: 150_000 }, { say: 'Bigger now.', tokens: 9000 }, { say: 'And rounder.' }]);
    await tell('Show the seconds on the list, not the minutes');
    await tell('make them blue');
    later(HOUR);
    await tell('and a bit bigger');
    expect(started).toEqual([undefined, undefined]);
    expect(sent.map((m) => m.id)).toEqual(['s1', 's1', 's2']);
    expect(sent[2]).toMatchObject({ text: expect.stringMatching(/^and a bit bigger\n\nFrom Cairvio: /), origin: { kind: 'human' } });
    const read = readFileSync(file()!, 'utf8');
    for (const words of ['Show the seconds on the list, not the minutes', 'make them blue', 'They are blue now.', 'don’t greet them']) expect(read).toContain(words);
    expect(read).not.toContain('and a bit bigger');
    expect(readFileSync(/^(.+talk-\d+\.md)$/m.exec(read)![1]!, 'utf8')).toContain('Shown as seconds.');
    expect(s.info).toMatchObject({ agentId: 's2', earlier: [{ agent: 'claude', agentId: 's1' }], holds: { tokens: 9005 } });
    const shown = ['Show the seconds on the list, not the minutes', 'Shown as seconds.', 'make them blue', 'They are blue now.', 'hands', 'and a bit bigger', 'Bigger now.'];
    expect(kinds(s)).toEqual(shown);
    // it has read them now
    await tell('rounder');
    expect(sent.at(-1)).toMatchObject({ id: 's2', text: 'rounder' });
    s.close();
    const again = open(structuredClone(s.info));
    await again.load();
    expect(kinds(again)).toEqual([...shown, 'rounder', 'And rounder.']);
    again.close();
  });

  it('keeps the first part when the agent threw it away', async () => {
    const { s, tell, open, kept, notes, later } = long([{ say: 'Blue now.', tokens: 150_000 }]);
    await tell('make it blue'); later(HOUR); await tell('bigger');
    await vi.waitFor(() => expect(readdirSync(join(notes, 'talks', 's'))).toContain('part-0.json'));
    s.close();
    kept.delete('s1');
    const again = open(structuredClone(s.info));
    await again.load();
    expect(kinds(again)).toEqual(['make it blue', 'Blue now.', 'hands', 'bigger', 'Fine.']);
    again.close();
  });

  it('keeps a part that stands under a folder that is gone', async () => {
    const lines = [{ type: 'user', parent_tool_use_id: null, message: { content: 'make it blue' } }] as Line[];
    const { s, tell, notes, later } = long([{ tokens: 150_000 }], { beside: { folder: '/gone', topic: 'x' } as NonNullable<SessionInfo['beside']> }, { history: async (_id, dir) => (dir === '/gone' ? lines : []) });
    await tell('make it blue'); later(HOUR); await tell('bigger');
    await vi.waitFor(() => expect(JSON.parse(readFileSync(join(notes, 'talks', 's', 'part-0.json'), 'utf8'))).toEqual(lines));
    s.close();
  });

  it('switches after a restart, before anything runs', async () => {
    const { s, tell, open, sent, started, later } = long([{ tokens: 150_000 }]);
    await tell('make it blue'); s.close(); later(HOUR);
    const again = open(structuredClone(s.info));
    await again.load();
    await tell('bigger', again);
    expect(started).toEqual([undefined, undefined]);
    expect(sent.at(-1)!.id).toBe('s2');
    again.close();
  });

  it('gives the notes again when the fresh one did not start, and never switches twice', async () => {
    const { s, tell, sent, file, later } = long([{ say: 'Blue now.', tokens: 150_000 }, { dies: true }, {}]);
    await tell('make it blue'); later(HOUR); await tell('bigger');
    expect(s.view().question).toMatchObject({ kind: 'trouble' });
    const first = file();
    expect(first).toBeDefined();
    await tell('much bigger');
    expect(file()).toBe(first);
    expect(sent.at(-1)!.text.match(/From Cairvio: where this work stands/g)).toHaveLength(1);
    expect(s.info.earlier).toHaveLength(1);
    s.close();
  });

  const stays = async (turn: Turn, words = 'make it bigger', more: Partial<SessionInfo> = {}, tools: Partial<Tools> = {}) => {
    const x = long([{ tokens: 150_000, ...turn }], more, tools);
    await x.tell('make it blue'); x.later(HOUR); await x.tell(words);
    x.s.close();
    return x.sent.at(-1)!.id === 's1' && !x.s.info.earlier;
  };
  it('stays with the one that waits for an answer or a yes, or has something running', async () => {
    expect(await stays({ say: 'Needed from you: which colour should the page of a run get?' })).toBe(true);
    expect(await stays({ say: 'I’ll show the minutes beside the seconds, on the list and on the page of a run.\n\nNeeded from you: shall I go ahead and make this change?' })).toBe(true);
    expect(await stays({ say: 'It works.\n\nNeeded from you: say "done" when it is right.' }, 'done')).toBe(true);
    expect(await stays({ say: 'Blue now.' }, 'commit it')).toBe(true);
    expect(await stays({}, '/ship')).toBe(true);
    expect(await stays({ more: [{ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'b', ambient: false }] } as unknown as Partial<SDKMessage>] })).toBe(true);
    expect(await stays({}, undefined, { alarm: true })).toBe(true);
    expect(await stays({}, undefined, { cards: [{ id: 'c', title: 'Which blue?', blocks: [], button: 'answer' }] })).toBe(true);
  });
  it('goes on with a fresh one when finished work only waits for a "done"', async () => {
    expect(await stays({ say: 'It works.\n\nNeeded from you: say "done" when it is right.' })).toBe(false);
    expect(await stays({ say: 'It works.\n\nNeeded from you: 1. Which colour do you want? 2. Say "done" when it is right.' })).toBe(true);
  });
  it('goes on with the old one when the notes can’t be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { s, tell, sent, notes, later } = long([{ tokens: 150_000 }], { id: 'a/file' });
    await tell('make it blue');
    writeFileSync(join(notes, 'taken'), '');
    s.info.id = 'taken/x';
    later(HOUR); await tell('bigger');
    expect(sent.at(-1)).toMatchObject({ id: 's1', text: 'bigger' });
    expect(s.info.earlier).toBeUndefined();
    s.close();
  });
  it('gives no command the notes as its subject, and gives them with the next words', async () => {
    const { s, tell, sent, file, later } = long([{ tokens: 150_000 }, { dies: true }, {}, {}]);
    await tell('make it blue'); later(HOUR); await tell('bigger'); await tell('/ship');
    expect(sent.at(-1)!.text).toBe('/ship');
    await tell('rounder');
    expect(file()).toBeDefined();
    s.close();
  });
  it('tells which files went along, and keeps every message when one is very long', async () => {
    const { s, tell, notes, file, later } = long([{}, { tokens: 150_000 }]);
    mkdirSync(join(notes, 's')); writeFileSync(join(notes, 's', 'file-0011aabb.png'), '');
    await tell('make it like this'); await tell(`Only the errors count. ${'x'.repeat(40_000)} And fix them.`); later(HOUR); await tell('bigger');
    const read = readFileSync(file()!, 'utf8');
    for (const words of [join(notes, 's', 'file-0011aabb.png'), '1. ', 'make it like this', 'Only the errors count.', 'And fix them.']) expect(read).toContain(words);
    expect(read).not.toMatch(/- .*onward-/);
    s.close();
  });
  it('always names how to work here and what the person chose, however many messages came after', async () => {
    const decided = [{ id: 'a', about: 'Colour of the button', chose: 'Blue', instead: ['Green'], to: 'Green' }, { id: 'b', about: 'Name of the list', chose: 'Runs', instead: ['Loops'] }];
    const { s, tell, notes, file, later } = long([{ tokens: 150_000 }], { decided });
    const at = join(notes, 's'), put = (name: string, sec: number) => { writeFileSync(join(at, name), ''); utimesSync(join(at, name), sec, sec); };
    mkdirSync(at); put('how-we-work.md', 1); put('choices-1.json', 2);
    for (let i = 0; i < 70; i++) { put(`now-${i}.json`, 100 + i); put(`now-${i}.png`, 100 + i); put(`measured-${i}.json`, 100 + i); }
    await tell('Just build it'); later(HOUR); await tell('bigger');
    const read = readFileSync(file()!, 'utf8');
    expect(read).toContain(`Read it before you do anything:\n- ${join(at, 'how-we-work.md')}\n`);
    for (const words of [join(at, 'choices-1.json'), join(at, 'measured-69.json'), 'Colour of the button: Blue → Green']) expect(read).toContain(words);
    for (const words of ['now-', 'measured-9.json', 'Name of the list']) expect(read).not.toContain(words);
    s.close();
  });
  it('takes no old yes along in what the person says now', async () => {
    const { s, tell, sent, file, later } = long([{}, { say: 'Committed.', tokens: 150_000 }]);
    await tell('make it blue'); await tell('commit it'); later(HOUR); await tell('now make it bigger');
    expect(saidInPrompt(sent.at(-1)!.text)).toMatchObject({ commit: false, push: false });
    expect(readFileSync(file()!, 'utf8')).toMatch(/A yes in here was for that moment[\s\S]*commit it/);
    s.close();
  });
});
