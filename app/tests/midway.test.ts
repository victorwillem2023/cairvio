import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { asksIfBusy, busyWords, PATIENCE } from '../src/engine/midway';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { howFor } from '../src/engine/atop';
import { withoutPointed } from '../src/engine/pointed';
import { Reviewers } from '../src/engine/reviewer';
import { Session, type Tools } from '../src/engine/session';
import { applyLine, empty, withChanges, youSaid } from '../src/engine/timeline';
import { lasted } from '../src/shared/lasted';
import type { Changes, Picture, SessionInfo, Who } from '../src/shared/types';

/** An agent the test plays by hand: `heard` is what reached it, `gives` what it says. */
function played(info: Partial<SessionInfo> = {}, more: Partial<Tools> = {}) {
  const heard: SDKUserMessage[] = [], out: unknown[] = [], back: string[] = [];
  let wake = () => {};
  const gives = (...m: object[]) => { out.push(...m.map((x) => ({ session_id: 'a1', parent_tool_use_id: null, ...x }))); wake(); };
  const query = ({ prompt }: { prompt: AsyncIterable<SDKUserMessage> }) => {
    void (async () => { for await (const m of prompt) heard.push(m); })();
    const talk = (async function* () { for (;;) { if (out.length) yield out.shift(); else await new Promise<void>((r) => { wake = r; }); } })();
    return Object.assign(talk, {
      interrupt: async () => { gives({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: [] }); },
      cancelAsyncMessage: async (id: string) => { back.push(id); return !reads.has(id); },
    });
  };
  const reads = new Set<string>();
  const read = (m: SDKUserMessage) => { reads.add(m.uuid!); gives({ ...m, isReplay: true }); };
  const s = new Session({ id: 's', project: '/nowhere', title: 'T', state: 'quiet', stages: [], updated: 0, ...info }, { query, history: async () => [], signIn: async () => true, changed: () => {}, ...more } as unknown as Tools);
  const text = (i: number) => String(heard[i]?.message.content);
  const you = () => s.view().items.filter((it) => it.kind === 'you');
  const settle = () => vi.advanceTimersByTimeAsync(1);
  return { s, heard, text, gives, read, you, settle, back, says: (words: string, uuid = 'l1') => gives({ type: 'assistant', uuid, message: { content: [{ type: 'text', text: words }] } }), ends: () => gives({ type: 'result', subtype: 'success', is_error: false }) };
}
async function atWork(more: Partial<Tools> = {}) {
  vi.useFakeTimers();
  const p = played({}, more);
  p.s.say('Build it'); await p.settle();
  p.read(p.heard[0]!); p.says('I start.'); await p.settle();
  return p;
}
afterEach(() => { vi.useRealTimers(); });

describe('words sent while the agent works', () => {
  it('ask for an answer first, and the page says when they were read', async () => {
    const p = await atWork();
    p.s.say('Do you need my plans?'); await p.settle();
    expect(p.text(1)).toMatch(/^Do you need my plans\?\n\nFrom Cairvio: this came while you were working\. When it asks something, answer that first/);
    expect(withoutPointed(p.text(1))).toBe('Do you need my plans?');
    expect(p.you().at(-1)).toMatchObject({ text: 'Do you need my plans?', heard: 'waits' });
    p.read(p.heard[1]!); await p.settle();
    expect(p.you().at(-1)).toMatchObject({ heard: 'read' });
    expect(p.s.info.midway).toEqual([{ text: 'Do you need my plans?', after: 'l1' }]);
    await vi.advanceTimersByTimeAsync(PATIENCE + 10);
    expect(p.heard).toHaveLength(2);
    p.s.close();
  });

  it('cut in when a step takes long, together, and the end of that turn is no hand-over', async () => {
    const p = await atWork();
    p.s.say('One?'); await p.settle();
    p.s.say('And two?'); await p.settle();
    await vi.advanceTimersByTimeAsync(PATIENCE);
    expect(p.back).toEqual([p.heard[1]!.uuid, p.heard[2]!.uuid]);
    expect(p.heard[3]).toMatchObject({ priority: 'now', origin: { kind: 'human' } });
    expect(p.text(3).startsWith('One?\n\nAnd two?\n\nFrom Cairvio:')).toBe(true);
    p.ends(); await p.settle();
    expect(p.s.info.state).toBe('working');
    p.read(p.heard[3]!); p.says('Yes, and yes.'); p.ends(); await p.settle();
    expect(p.you().slice(1).map((it) => it.heard)).toEqual(['read', 'read']);
    expect(p.s.info.state).toBe('quiet');
    p.s.close();
  });

  it('never cut in with a yes, and Stop takes that yes back', async () => {
    const p = await atWork();
    p.s.say('commit'); await p.settle();
    expect(p.text(1)).toBe('commit');
    await vi.advanceTimersByTimeAsync(PATIENCE * 2);
    expect(p.heard).toHaveLength(2);
    const stopped = p.s.stop(); await vi.advanceTimersByTimeAsync(100); await stopped;
    expect(p.back).toEqual([p.heard[1]!.uuid]);
    expect(p.you().at(-1)).toMatchObject({ text: 'commit', heard: 'back' });
    expect(p.heard).toHaveLength(2);
    expect(p.s.info.state).toBe('needs-you');
    p.s.close();
  });

  it('never go around a yes that was sent before them', async () => {
    const p = await atWork();
    p.s.say('commit'); await p.settle();
    p.s.say('Wait, fix the header first'); await p.settle();
    await vi.advanceTimersByTimeAsync(PATIENCE * 2);
    expect(p.heard.slice(1).map((m) => String(m.message.content).split('\n')[0])).toEqual(['commit', 'Wait, fix the header first']);
    p.read(p.heard[1]!); await p.settle(); await vi.advanceTimersByTimeAsync(PATIENCE);
    expect(p.heard[3]).toMatchObject({ priority: 'now' });
    p.s.close();
  });

  it('say no yes again after it was taken back or used', async () => {
    const p = await atWork();
    p.s.say('commit'); await p.settle();
    const stopped = p.s.stop(); await vi.advanceTimersByTimeAsync(100); await stopped; await p.settle();
    const q = p.s.view().question!;
    await p.s.answer(q.id, ['go-on']); await p.settle();
    expect(p.text(2)).toMatch(/^Continue where you stopped/);
    p.s.close();
    // an agent that never says what it read
    const o = played();
    o.s.say('Build it'); await o.settle(); o.says('I start.'); await o.settle();
    o.s.say('commit'); await o.settle(); o.says('Saved.'); o.ends(); await o.settle();
    expect(o.s.info.unheard).toBeUndefined();
    o.s.say('Make it blue'); await o.settle(); o.says('Yes.'); await o.settle(); o.s.say('and round'); await o.settle();
    expect(o.s.info.unheard?.text).not.toMatch(/commit/);
    o.s.close();
  });

  const goOn = async (p: ReturnType<typeof played>) => { await p.s.answer(p.s.view().question!.id, ['go-on']); await p.settle(); };
  const stop = async (p: ReturnType<typeof played>) => { const done = p.s.stop(); await vi.advanceTimersByTimeAsync(100); await done; await p.settle(); };
  const human = (p: ReturnType<typeof played>) => p.heard.filter((m) => m.origin?.kind === 'human').map((m) => String(m.message.content).split('\n\nFrom Cairvio')[0]);

  it('say no yes again that it read before Stop', async () => {
    const p = await atWork();
    p.s.say('commit'); await p.settle(); p.read(p.heard[1]!); await p.settle();
    await stop(p); await goOn(p);
    expect(human(p)).toEqual(['Build it', 'commit']);
    expect(p.text(2)).toMatch(/^Continue where you stopped/);
    p.s.close();
  });

  it('forget a yes at Stop too with an agent that never says what it read', async () => {
    vi.useFakeTimers();
    const p = played();
    p.s.say('Build it'); await p.settle(); p.says('I start.'); await p.settle();
    p.s.say('commit'); await p.settle(); await stop(p);
    p.s.say('Make it blue'); await p.settle(); p.s.say('and round'); await p.settle();
    expect(p.s.info.unheard?.text).toMatch(/Make it blue[^]*and round/);
    expect(p.s.info.unheard?.text.split('\n\n')).not.toContain('commit');
    p.s.close();
  });
  it('the same for a yes to a merge: forget a yes at Stop too with an agent that never says what it read', async () => {
    vi.useFakeTimers();
    const p = played();
    p.s.say('Build it'); await p.settle(); p.says('I start.'); await p.settle();
    p.s.say('put it on main'); await p.settle(); await stop(p);
    p.s.say('Make it blue'); await p.settle(); p.s.say('and round'); await p.settle();
    expect(p.s.info.unheard?.text).toMatch(/Make it blue[^]*and round/);
    expect(p.s.info.unheard?.text.split('\n\n')).not.toContain('put it on main');
    p.s.close();
  });

  it('wait in line as well when they answer an open question', async () => {
    const p = await atWork();
    const inside = p.s as unknown as { pending: object[]; info: { state: string } };
    inside.pending = [{ settle: () => {}, question: { id: 'q' }, input: {}, answers: {}, tool: 'Bash' }]; inside.info.state = 'needs-you';
    p.s.say('commit'); await p.settle();
    expect(p.you().at(-1)).toMatchObject({ text: 'commit', heard: 'waits' });
    await stop(p);
    expect(p.you().at(-1)).toMatchObject({ heard: 'back' });
    p.s.close();
  });

  it('are no yes anymore when they go again together with other words', async () => {
    // "wait" takes the yes back in the same message, so those words are the person's again
    for (const [then, again] of [['Make the header blue', []], ['Wait, fix the header first', ['commit\n\nWait, fix the header first']]] as const) {
      const p = await atWork();
      p.s.say('commit'); await p.settle(); p.s.say(then); await p.settle();
      p.gives({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: ['fetch failed'] }); await p.settle();
      await goOn(p);
      expect(human(p)).toEqual(['Build it', 'commit', then, ...again]);
      p.s.close();
    }
  });

  it('are kept when Stop is pressed twice', async () => {
    const p = await atWork();
    p.s.say('Use the blue one'); await p.settle();
    const one = p.s.stop(), two = p.s.stop(); await vi.advanceTimersByTimeAsync(200); await one; await two; await p.settle();
    expect(human(p).filter((x) => x === 'Use the blue one').length).toBeGreaterThanOrEqual(2);
    p.s.close();
  });

  it('go again together with the first request, when nothing was heard yet', async () => {
    vi.useFakeTimers();
    const p = played();
    p.s.say('Build a map'); await p.settle(); p.s.say('make it blue'); await p.settle();
    expect(p.s.info.unheard?.text).toBe('Build a map\n\nmake it blue');
    p.says('Fine.'); await p.settle();
    expect(p.s.info.unheard).toBeUndefined();
    p.s.close();
  });

  it('are heard at once after Stop', async () => {
    const p = await atWork();
    p.s.say('Can you answer me?'); await p.settle();
    const stopped = p.s.stop(); await vi.advanceTimersByTimeAsync(100); await stopped; await p.settle();
    expect(p.text(2)).toMatch(/^Can you answer me\?\n\nFrom Cairvio: I pressed Stop/);
    expect(p.you()).toHaveLength(2);
    expect(p.s.info.state).toBe('working');
    p.s.close();
  });

  it('claim nothing about an agent that never says what it read', async () => {
    vi.useFakeTimers();
    const p = played();
    p.s.say('Build it'); await p.settle(); p.says('I start.'); await p.settle();
    p.s.say('Hello, a question?'); await p.settle();
    expect(p.you().at(-1)!.heard).toBeUndefined();
    p.ends(); await p.settle();
    expect(p.s.info.state).toBe('quiet');
    p.s.close();
  });

  it('stand in the talk again after the program was closed', async () => {
    const line = (uuid: string, text: string, type = 'assistant') => ({ type, uuid, parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
    const p = played({ agentId: 'a1', midway: [{ text: 'And this?', after: 'l1' }, { text: 'Later', after: 'l2' }, { text: 'still busy?', after: 'l3', reply: 'Yes.' }, { text: 'First this.\n\nThen that.', after: 'l2' }] },
      { history: async () => [line('u1', 'Build it', 'user'), line('l1', 'I start.'), line('l2', 'Done.'), line('u2', 'Later', 'user'), line('u3', 'First this.\n\nThen that.', 'user'), line('l3', 'Fine. Say "done" and I commit it.')] } as never);
    await p.s.load();
    expect(p.s.view().items.map((it) => ('text' in it ? it.text : it.kind))).toEqual(['Build it', 'I start.', 'And this?', 'Done.', 'Later', 'First this.\n\nThen that.', 'Fine. Say "done" and I commit it.', 'still busy?', 'Yes.']);
    expect(p.s.view().question).toMatchObject({ kind: 'reply', choices: [{ key: 'done' }] });
    p.s.close();
  });
});

describe('whether it is still busy', () => {
  it('is a question Cairvio knows from the words', () => {
    for (const q of ['still busy?', 'Are you still working on it?', 'hey, are you there?', 'status', 'What are you doing?', 'busy?', 'Still working?', 'is it stuck?', 'so are you building?', 'so you are building?']) expect(asksIfBusy(q), q).toBe(true);
    for (const q of ['Is it working?', 'is this working', 'stop', 'go on', 'going', 'Do you need my plans?', 'What are you doing with my plans?', 'Is the door working now?', 'running', 'commit', 'yes', 'It’s still there', 'it’s stuck', 'it is still running', 'Still there', 'is it still there?', 'still working', 'busy']) expect(asksIfBusy(q), q).toBe(false);
  });

  it('gets an answer at once, and the agent isn’t bothered with it', async () => {
    const p = await atWork();
    p.gives({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }] } }); await p.settle();
    await vi.advanceTimersByTimeAsync(180_000);
    p.s.say('still busy?'); await p.settle();
    expect(p.heard).toHaveLength(1);
    expect(p.s.view().items.at(-1)).toMatchObject({ kind: 'busy', text: 'Yes, it is still working. Now: Run the tests, for 3 minutes. Nothing new came in for 3 minutes. If you don’t trust it, press Stop: what it made stays.' });
    p.s.close();
  });

  it('says what a helper does', () => {
    expect(busyWords({ what: 'A helper is busy: Find the walls', since: 0, moved: 58_000, helpers: [{ name: 'Find the walls', steps: 12, what: 'Reading walls.ts' }] }, 60_000)).toBe('Yes, it is still working. Now: A helper is busy: Find the walls, for 1 minute. Find the walls: 12 steps so far, now reading walls.ts. Something last happened just now.');
    expect([lasted(400), lasted(65_000), lasted(3_900_000)]).toEqual(['1 second', '1 minute', '1 hour and 5 minutes']);
  });
});

describe('the end of a turn', () => {
  const change = { topic: 'x', base: 'b', tree: 't', code: 'c', areas: [{ name: 'a', files: [] }] } as unknown as Changes;
  it('is no hand-over while a helper goes on behind it', async () => {
    const p = await atWork();
    const inside = p.s as unknown as { t: { stages: string[] } };
    inside.t = { ...inside.t, stages: ['plan', 'build'] }; p.s.info.changes = [change];
    p.gives({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'h1', task_type: 'local_agent', description: 'Build the walls' }] });
    p.says('Yes, I am building. Say "done" when you are happy.'); p.ends(); await p.settle();
    expect(p.s.view()).toMatchObject({ doing: { helpers: [{ name: 'Build the walls', steps: 0 }] } });
    expect(p.s.view().verdict).toBeUndefined();
    p.gives({ type: 'system', subtype: 'background_tasks_changed', tasks: [] }); await p.settle();
    expect(p.s.view().verdict).toBeDefined();
    p.s.close();
  });
  it('is a hand-over when only the app itself keeps running', async () => {
    const p = await atWork();
    const inside = p.s as unknown as { t: { stages: string[] } };
    inside.t = { ...inside.t, stages: ['plan', 'build'] }; p.s.info.changes = [change];
    p.gives({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_id: 'b1', task_type: 'local_bash', description: 'Start the app' }] });
    p.says('It is built. Say "done" and I commit it.'); p.ends(); await p.settle();
    expect(p.s.view().verdict).toBeDefined();
    expect(p.s.view().doing).toBeUndefined();
    p.s.close();
  });
  it('that only answered something asks for no yes', async () => {
    const p = await atWork();
    const inside = p.s as unknown as { t: { stages: string[] } };
    inside.t = { ...inside.t, stages: ['plan', 'build'] }; p.s.info.changes = [change];
    p.says('I use made-up plans. The screens come next.'); p.ends(); await p.settle();
    expect(p.s.view().verdict).toBeUndefined();
    p.s.close();
  });
});

describe('one piece of work', () => {
  const change = (tree: string) => ({ topic: 'x', base: 'b', tree, areas: [] }) as unknown as Changes;
  it('has one card with what changed, at the newest place', () => {
    let t = withChanges(empty(), change('1'));
    const { id } = t.items[0]!;
    t = withChanges(youSaid(t, 'A question?'), change('2'));
    expect(t.items.map((it) => it.kind)).toEqual(['you', 'changes']);
    expect(t.items[1]).toMatchObject({ id, changes: { tree: '2' } });
    const saved = { ...t, items: [...t.items, { id: 's', kind: 'stage' as const, stage: 'commit' as const }] };
    expect(withChanges(youSaid(saved, 'More'), change('3')).items.filter((it) => it.kind === 'changes')).toHaveLength(2);
  });
  it('keeps the tries of one picture together', () => {
    const shown = (t: ReturnType<typeof empty>, name: string, n: number) => {
      const running = new Map();
      t = applyLine(t, { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: `r${n}`, name: 'Read', input: { file_path: `/x/${name}.png` } }] } }, running);
      return applyLine(t, { type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: `r${n}`, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA' } }] }] } }, running);
    };
    let t = shown(shown(empty(), 'sheet-0', 1), 'door', 2);
    t = shown(youSaid(t, 'And now?'), 'sheet-0', 3);
    expect(t.items.flatMap((it) => (it.kind === 'pictures' ? [it.pictures.map((p: Picture) => p.name)] : []))).toEqual([['door'], ['sheet 0', 'sheet 0']]);
  });
});

describe('who looks at a change', () => {
  const made = (picked: Who | undefined, full: number | null = null, here = ['claude', 'codex'] as const) => {
    let now = 1000;
    const r = new Reviewers({ picked: async () => picked, here: () => [...here], codexFull: async () => full, changed: () => {}, now: () => now });
    return { r, later: (ms: number) => { now += ms; }, of: async (built: 'claude' | 'codex' = 'claude') => { r.of('/p', built); await new Promise((x) => setTimeout(x)); return r.of('/p', built); } };
  };
  const opus: Who = { step: 'review', model: 'Claude Opus 5.6', id: 'claude-opus-5-6', agent: 'claude' };
  it('is the reviewer the person picked, and otherwise the agent that didn’t build it', async () => {
    expect(await made(opus).of()).toEqual({ agent: 'claude', model: 'Claude Opus 5.6', id: 'claude-opus-5-6' });
    expect(await made(undefined).of()).toEqual({ agent: 'codex' });
    expect(await made(undefined).of('codex')).toEqual({ agent: 'claude' });
    expect(await made({ ...opus, agent: 'gemini' }).of()).toEqual({ agent: 'codex' });
  });
  it('is another one as long as that plan is used up', async () => {
    expect(await made(undefined, 9000).of()).toEqual({ agent: 'claude', full: { agent: 'codex', until: 9000 } });
    const m = made(opus);
    await m.of(); m.r.spent('claude', 5000);
    expect(m.r.of('/p', 'claude')).toEqual({ agent: 'codex', full: { agent: 'claude', until: 5000 } });
    m.later(5000);
    expect(m.r.of('/p', 'claude')).toMatchObject({ agent: 'claude' });
  });
});

describe('words said in a real program with the bar', () => {
  it('stand in the talk and are no yes to a plan, also after Cairvio was closed', async () => {
    const p = await atWork();
    p.s.doneElsewhere('yes, go ahead', 'Made the coin bigger.');
    expect(p.s.view().items.at(-1)).toMatchObject({ kind: 'elsewhere', text: 'yes, go ahead', reply: 'Made the coin bigger.' });
    expect(p.you()).toHaveLength(1);
    expect(p.heard).toHaveLength(1);
    const { midway } = p.s.info;
    expect(midway).toEqual([{ text: 'yes, go ahead', after: 'l1', reply: 'Made the coin bigger.', elsewhere: true }]);
    p.s.close();
    const line = (uuid: string, text: string, type = 'assistant') => ({ type, uuid, parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
    const again = played({ agentId: 'a1', midway }, { history: async () => [line('u1', 'Build it', 'user'), line('l1', 'I start.')] } as never);
    await again.s.load();
    expect(again.s.view().items.map((it) => it.kind)).toEqual(['you', 'say', 'elsewhere']);
    again.s.close();
  });

  it('keep the drawing that went with them after Cairvio was closed', async () => {
    const notes = mkdtempSync(join(tmpdir(), 'notes-')), id = '12345678-aaaa', p = await atWork({ notes });
    const drawn = { id, label: 'What you drew in Godot', picture: 'data:image/jpeg;base64,aGk=' };
    mkdirSync(join(notes, 's'), { recursive: true }); writeFileSync(join(notes, 's', 'godot-12345678-small.jpg'), 'hi');
    p.s.doneElsewhere('Put a coin here', 'Done.', drawn);
    const { midway } = p.s.info;
    p.s.close();
    // the picture itself isn't in what is saved with every change
    expect(JSON.stringify(midway)).not.toContain('base64');
    const line = (uuid: string, text: string, type = 'assistant') => ({ type, uuid, parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
    const reads = async () => { const again = played({ agentId: 'a1', midway }, { notes, history: async () => [line('u1', 'Build it', 'user'), line('l1', 'I start.')] } as never); await again.s.load(); const it = again.s.view().items.at(-1); again.s.close(); return it; };
    expect(await reads()).toMatchObject({ kind: 'elsewhere', pointed: [drawn] });
    rmSync(notes, { recursive: true });
    expect(await reads()).toMatchObject({ pointed: [{ id, label: 'What you drew in Godot' }] });
  });

  it('go to the agent when it has to make something, and stay no yes', async () => {
    const notes = mkdtempSync(join(tmpdir(), 'notes-')); vi.useFakeTimers();
    const p = played({}, { notes }), how = howFor(['/n/godot-12345678.json'], '/n/godot-ready.json'), drew = { id: '12345678', label: 'What you drew in Godot', picture: 'data:image/jpeg;base64,aGk=' };
    p.s.say('Build it'); await p.settle(); p.read(p.heard[0]!); p.says('I start.'); await p.settle();
    // never in between other work
    expect(p.s.fromBar(how, 'yes, commit it and draw a hat', drew)).toBe(false);
    p.ends(); await p.settle();
    expect(p.s.fromBar(how, 'yes, commit it and draw a hat', drew)).toBe(true);
    await p.settle();
    // the stop points of a project read each message for a yes, so their words are only in the file
    expect(p.text(1)).not.toContain('draw a hat');
    expect(saidInPrompt(p.text(1))).toMatchObject({ commit: false, push: false });
    expect(p.heard[1]!.origin).toBeUndefined();
    expect(p.you()).toHaveLength(1);
    expect(p.s.atWork).toMatchObject({ busy: true, asks: false, wonders: false, halted: false });
    expect(p.s.info.unheard?.text).toBe(p.text(1));
    p.says('A hat.', 'l2'); p.ends(); await p.settle();
    expect(p.s.info.unheard).toBeUndefined();
    p.s.arrived('Your hat is there.', [{ name: 'hat.png', src: 'data:image/png;base64,aGk=' }]);
    expect(p.s.view().items.slice(-2)).toMatchObject([{ kind: 'elsewhere', text: '', reply: 'Your hat is there.' }, { kind: 'pictures', pictures: [{ name: 'hat' }] }]);
    p.s.arrived('Again.', [{ name: 'hat.png', src: 'data:image/png;base64,aGo=' }]);
    expect(p.s.info.made).toMatchObject([{ kind: 'picture', name: 'hat' }]);
    const said = p.text(1), { midway } = p.s.info;
    p.s.close();
    mkdirSync(join(notes, 's'), { recursive: true }); writeFileSync(join(notes, 's', 'godot-12345678-small.jpg'), 'hi');
    const line = (uuid: string, text: string, type = 'assistant') => ({ type, uuid, parent_tool_use_id: null, message: { content: [{ type: 'text', text }] } });
    const again = played({ agentId: 'a1', midway }, { notes, history: async () => [line('u1', 'Build it', 'user'), line('l1', 'I start.'), line('u2', said, 'user'), line('l2', 'A hat.')] } as never);
    await again.s.load();
    expect(again.s.view().items).toMatchObject([{ kind: 'you' }, { kind: 'say' }, { kind: 'elsewhere', text: 'yes, commit it and draw a hat', pointed: [drew] }, { kind: 'say' }, { kind: 'elsewhere', text: '' }, { kind: 'elsewhere', text: '' }]);
    again.s.close();
  });

  it('show each picture once, also when the agent looked at it and for a next request', async () => {
    vi.useFakeTimers();
    const p = played(), src = 'data:image/png;base64,aGk=';
    for (const [n, name] of ['hat.png', 'cap.png'].entries()) {
      expect(p.s.fromBar('HOW', `draw ${name}`)).toBe(true); await p.settle();
      p.read(p.heard[n]!);
      p.gives({ type: 'assistant', uuid: `r${n}`, message: { content: [{ type: 'tool_use', id: `t${n}`, name: 'Read', input: { file_path: `/x/${name}` } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `t${n}`, content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: `aGk${n}` } }] }] } });
      await p.settle();
      p.s.doneElsewhere('copy the coin', 'There is a second coin.');
      p.ends(); await p.settle();
      p.s.arrived('It is there.', [{ name, src }]);
    }
    expect(p.s.view().items.flatMap((it) => (it.kind === 'pictures' ? [it.pictures.map((x) => x.name)] : []))).toEqual([['hat'], ['cap']]);
    p.s.close();
  });

  it('wait for a person who stopped the agent or has to answer it', async () => {
    const p = await atWork();
    p.gives({ type: 'assistant', message: { content: [{ type: 'text', text: 'One.' }] } }); await p.settle();
    await p.s.stop(); await p.settle();
    // what Cairvio itself has to say doesn't start it again, and a new request does
    expect(p.s.fromBar('Repair it.')).toBe(false);
    expect(p.s.fromBar('HOW', 'draw a hat')).toBe(true);
    p.s.close();
  });
});
