import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HookInput, Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { Agreed, alarmsIn, toRest, Unwatched } from '../src/engine/rest';
import { Session, type AgentQuery } from '../src/engine/session';
import { Workshop } from '../src/engine/workshop';

const MIN = 60_000;

describe('which agents go to sleep', () => {
  it('lets one go after ten quiet minutes, and sooner when more than three wait', () => {
    expect(toRest([{ id: 'a', since: 0 }], 9 * MIN)).toEqual([]);
    expect(toRest([{ id: 'a', since: 0 }], 10 * MIN)).toEqual(['a']);
    const five = [5, 1, 4, 2, 3].map((n) => ({ id: `s${n}`, since: n * MIN }));
    expect(toRest(five, 6 * MIN)).toEqual(['s2', 's1']);
    // all just finished: nobody is sent away in the middle of a talk
    expect(toRest(five.map((s) => ({ ...s, since: 6 * MIN })), 6 * MIN + 1000)).toEqual([]);
  });

  it('counts for an app only the time that nobody needed it', () => {
    const w = new Unwatched();
    expect(w.look([{ id: 'a', needed: false }], 0)).toEqual([]);
    expect(w.look([{ id: 'a', needed: true }], 9 * MIN)).toEqual([]);
    expect(w.look([{ id: 'a', needed: false }], 11 * MIN)).toEqual([]);
    expect(w.look([{ id: 'a', needed: false }], 20 * MIN)).toEqual([]);
    expect(w.look([{ id: 'a', needed: false }], 21 * MIN)).toEqual(['a']);
    expect(w.wakes('a')).toBe(true);
    expect(w.wakes('a')).toBe(false);
  });
});

it('keeps a yes for the whole session, and leaves the rest to the program that writes it down', () => {
  const a = new Agreed();
  expect([a.mode, a.dirs, a.settings]).toEqual(['default', [], {}]);
  a.add([
    { type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: 'Read', ruleContent: '//tmp/a (b)/**' }, { toolName: 'WebSearch' }] },
    { type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'touch a' }] },
    { type: 'addDirectories', directories: ['/tmp/a'], destination: 'session' },
    { type: 'setMode', mode: 'acceptEdits', destination: 'session' },
    { type: 'setMode', mode: 'bypassPermissions', destination: 'session' },
  ]);
  expect([a.mode, a.dirs, a.settings]).toEqual(['acceptEdits', ['/tmp/a'], { settings: { permissions: { allow: ['Read(//tmp/a \\(b\\)/**)', 'WebSearch'] } } }]);
  const rule = { type: 'addRules' as const, behavior: 'allow' as const, destination: 'session' as const, rules: [{ toolName: 'Edit', ruleContent: '/.claude/skills/a/**' }] }, any = { type: 'setMode' as const, mode: 'default' as const, destination: 'session' as const }, file = { type: 'addRules' as const, behavior: 'allow' as const, destination: 'localSettings' as const, rules: [{ toolName: 'Bash', ruleContent: 'touch a' }] };
  a.add([rule, any]);
  expect([[rule], [rule, file], [{ ...rule, rules: [{ toolName: 'Edit', ruleContent: '/.claude/**' }] }], [any], []].map((x) => a.covers(x))).toEqual([true, false, false, false, false]);
  a.asksAgain();
  expect(a.covers([rule])).toBe(false);
  expect(a.mode).toBe('default');
});

it('knows the alarms that Claude wrote down for a folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rest-')), write = (text: string) => writeFileSync(join(dir, '.claude', 'scheduled_tasks.json'), text);
  expect(alarmsIn(dir)).toBe(false);
  mkdirSync(join(dir, '.claude'));
  write('{"tasks":[]}');
  expect(alarmsIn(dir)).toBe(false);
  write('{"tasks":[{"id":"a"}]}');
  expect(alarmsIn(dir)).toBe(true);
  write('{"ta');
  expect(alarmsIn(dir)).toBe(true);
});

/** An agent that says what `also` gives with each answer, and needs a moment to end. */
function agent(also: (words: string) => unknown[] = () => []) {
  const log: string[] = [];
  let nth = 0;
  const query = (({ prompt, options }: { prompt: unknown; options?: { resume?: string } }) => {
    const me = ++nth;
    log.push(`start ${me}${options?.resume ? ` with ${options.resume}` : ''}`);
    return (async function* () {
      yield { type: 'system', subtype: 'init', session_id: 'talk', model: 'm', apiKeySource: 'none' } as unknown as SDKMessage;
      for await (const m of prompt as AsyncIterable<{ message: { content: string } }>) {
        const words = String(m.message.content);
        log.push(`${me} heard ${words}`);
        yield { type: 'assistant', session_id: 'talk', parent_tool_use_id: null, message: { content: [{ type: 'text', text: `Did ${words}.` }] } } as unknown as SDKMessage;
        for (const x of also(words)) yield x as SDKMessage;
        yield { type: 'result', subtype: 'success', is_error: false, session_id: 'talk' } as unknown as SDKMessage;
      }
      await new Promise((r) => setTimeout(r, 60));
      log.push(`end ${me}`);
    })();
  }) as unknown as AgentQuery;
  return { log, query };
}
const talk = (query: AgentQuery, more: object = {}) => new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0 }, { query, history: async () => [], signIn: async () => true, changed: () => undefined, ...more });
const done = (s: Session) => vi.waitFor(() => { if (s.info.state === 'working' || s.busy) throw Error('busy'); }, { timeout: 5000, interval: 5 });

describe('a session that sleeps', () => {
  it('ends its agent by itself, and goes on in the same talk with the next words', async () => {
    const { log, query } = agent();
    const s = talk(query);
    s.say('one');
    expect(s.idleSince).toBeNull();
    await done(s);
    expect(s.idleSince).not.toBeNull();
    const before = s.view();
    s.sleep();
    expect(s.idleSince).toBeNull();
    expect(s.view().items).toEqual(before.items);
    expect(s.view().state).toBe('quiet');
    // said while the first one still puts its things away
    s.say('two');
    await done(s);
    expect(log).toEqual(['start 1', '1 heard one', 'end 1', 'start 2 with talk', '2 heard two']);
    expect(s.view().items.filter((i) => i.kind === 'trouble')).toEqual([]);
  });

  it('starts again after the plugins changed only when the old program is gone', async () => {
    const { log, query } = agent();
    const s = talk(query);
    s.say('one');
    await done(s);
    s.renew();
    s.say('two');
    await done(s);
    expect(log).toEqual(['start 1', '1 heard one', 'end 1', 'start 2 with talk', '2 heard two']);
  });

  it('opens again for a model that was picked while it worked, once, and only for Claude', async () => {
    const who = async () => [{ step: 'build' as const, model: 'Opus', id: 'claude-opus-5-6', agent: 'claude' as const }];
    for (const kind of ['claude', 'codex'] as const) {
      const models: unknown[] = [], picked: string[] = [];
      // picked in the middle of its first answer
      const { log, query } = agent((words) => { if (words === 'one') { picked.push(s.info.state); s.usePart('build', 'opus-old'); } return []; });
      const seen = ((p: Parameters<AgentQuery>[0]) => { models.push(p.options?.agents?.['code-builder']?.model); return query(p); }) as AgentQuery;
      const s = new Session({ id: 's', project: '/p', title: 'T', state: 'quiet', stages: [], updated: 0, agent: kind }, { query: seen, history: async () => [], signIn: async () => true, changed: () => undefined, who, models: { list: () => [{ value: 'opus-old', name: 'Opus 5.5', about: '', full: 'claude-opus-5-5' }], keep: () => {} } });
      s.say('one');
      await done(s);
      expect(picked).toEqual(['working']);
      expect(s.info.parts).toEqual(kind === 'claude' ? { build: 'claude-opus-5-5' } : undefined);
      expect(log).not.toContain('end 1');
      for (const words of ['two', 'three']) { s.say(words); await done(s); }
      expect(models).toEqual(kind === 'claude' ? ['claude-opus-5-6', 'claude-opus-5-5'] : [undefined]);
      expect(log.filter((l) => l.includes('heard')).map((l) => l.slice(2))).toEqual(['heard one', 'heard two', 'heard three']);
      s.close();
    }
  });

  it('keeps an app that runs when another model is picked', async () => {
    const events = [
      { type: 'assistant', session_id: 'talk', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'x', name: 'Bash', input: { command: 'npm run dev', run_in_background: true } }] } },
      { type: 'system', subtype: 'task_started', session_id: 'talk', task_id: 't', tool_use_id: 'x' },
      { type: 'system', subtype: 'background_tasks_changed', session_id: 'talk', tasks: [{ task_id: 't' }] },
    ];
    const { log, query } = agent((words) => (words === 'serve' ? events : []));
    const s = talk(query);
    s.say('serve');
    await done(s);
    expect(s.serving).toHaveLength(1);
    s.info.parts = { build: 'claude-opus-5-5' };
    s.say('two');
    await vi.waitFor(() => expect(log).toContain('1 heard two'));
    expect(log.filter((l) => l.startsWith('start'))).toEqual(['start 1']);
    s.close();
  });

  it('takes a yes back with Stop, and loses no words, while a new program still starts', async () => {
    const { log, query } = agent();
    const s = talk(((p: Parameters<AgentQuery>[0]) => Object.assign(query(p), { interrupt: async () => undefined })) as AgentQuery);
    s.say('one');
    await done(s);
    s.renew();
    s.say('two');
    s.say('three');
    s.say('commit');
    await s.stop();
    expect(s.view().items.findLast((i) => i.kind === 'you')).toMatchObject({ text: 'commit', heard: 'back' });
    s.say('four');
    await done(s);
    const heard = log.filter((l) => l.includes('heard')).slice(1).join();
    for (const w of ['two', 'three', 'four']) expect(heard).toContain(w);
    expect(heard.replace('Any yes to a commit or a push', '')).not.toContain('commit');
    // a stop that nothing answered doesn't keep it awake
    await s.stop();
    expect(s.idleSince).not.toBeNull();
  });

  it('keeps the program through a change of the plugins while something of it still runs', async () => {
    const { log, query } = agent((words) => (words === 'serve' ? [{ type: 'system', subtype: 'background_tasks_changed', session_id: 'talk', tasks: [{ task_id: 't' }] }] : []));
    const s = talk(query);
    s.say('serve');
    await vi.waitFor(() => expect(s.info.state).toBe('quiet'));
    s.renew();
    s.say('two');
    await vi.waitFor(() => expect(log.at(-1)).toBe('1 heard two'));
    expect(log.filter((l) => l.startsWith('start'))).toEqual(['start 1']);
    s.close();
  });

  it('stays awake while something runs beside the talk, and with an alarm set', async () => {
    const tasks = (all: object[]) => ({ type: 'system', subtype: 'background_tasks_changed', session_id: 'talk', tasks: all });
    const { log, query } = agent((words) => (words === 'serve' ? [tasks([{ task_id: 't' }])] : words === 'stop it' ? [tasks([{ task_id: 'w', ambient: true }])]
      : words === 'later' ? [{ type: 'assistant', session_id: 'talk', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: 'x', name: 'ScheduleWakeup', input: {} }] } }] : []));
    const s = talk(query);
    s.say('serve');
    await vi.waitFor(() => expect(s.info.state).toBe('quiet'));
    expect(s.idleSince).toBeNull();
    s.sleep();
    s.say('stop it');
    await done(s);
    expect(s.idleSince).not.toBeNull();
    s.say('later');
    await done(s);
    expect(s.idleSince).toBeNull();
    expect(log.filter((l) => l.startsWith('start'))).toEqual(['start 1']);
    // the alarm outlives a new start of the program
    expect(s.info.alarm).toBe(true);
  });

  it('may sleep again once its alarm has rung, and gets back what the person agreed to', async () => {
    const seen: Options[] = [];
    let alarms: object[] = [{ id: 'a' }];
    const query = (({ prompt, options }: { prompt: AsyncIterable<unknown>; options: Options }) => {
      seen.push(options);
      return (async function* () {
        const signal = new AbortController().signal, session = { session_id: 'talk' };
        for await (const _ of prompt) {
          if (seen.length === 1 && alarms.length) await options.canUseTool!('Read', { file_path: '/x/a' }, { signal, toolUseID: 't', requestId: 'r', suggestions: [{ type: 'addDirectories', directories: ['/x'], destination: 'session' }] });
          await options.hooks!.Stop![0]!.hooks[0]!({ hook_event_name: 'Stop', session_crons: alarms } as unknown as HookInput, undefined, { signal });
          yield { type: 'result', subtype: 'success', is_error: false, ...session } as unknown as SDKMessage;
        }
      })();
    }) as unknown as AgentQuery;
    const s = talk(query);
    s.say('one');
    const q = await vi.waitFor(() => { const { question } = s.view(); if (!question) throw Error('none'); return question; });
    s.answer(q.id, ['always']);
    await done(s);
    expect([s.info.alarm, s.idleSince]).toEqual([true, null]);
    alarms = [];
    s.say('two');
    await done(s);
    expect(s.info.alarm).toBeUndefined();
    s.sleep();
    s.say('three');
    await done(s);
    expect(seen.map((o) => o.additionalDirectories)).toEqual([[], ['/x']]);
  });

  it('hears in the middle of its work what the person took back in a real program, once, and a helper doesn’t', async () => {
    const heard: unknown[] = [];
    let news: string | null = 'They took back “roofs”.';
    const query = (({ prompt, options }: { prompt: AsyncIterable<unknown>; options: Options }) => (async function* () {
      const uses = async (more: object) => { for (const { matcher, hooks } of options.hooks!.PreToolUse!) if (!matcher) for (const h of hooks) { const did = await h({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: {}, tool_use_id: 't', ...more } as unknown as HookInput, 't', { signal: new AbortController().signal }); if ('hookSpecificOutput' in did) heard.push(did.hookSpecificOutput); } };
      for await (const _ of prompt) {
        await uses({ agent_id: 'helper' }); await uses({}); await uses({});
        yield { type: 'result', subtype: 'success', is_error: false, session_id: 'talk' } as unknown as SDKMessage;
      }
    })()) as unknown as AgentQuery;
    const s = talk(query, { tookBack: () => { const now = news; news = null; return now; } });
    s.say('finish it');
    await done(s);
    expect(heard).toEqual([{ hookEventName: 'PreToolUse', additionalContext: 'They took back “roofs”.' }]);
  });

  it('stays awake while it only makes a plan, and when nobody could know what else it runs', async () => {
    const tool = (name: string) => [{ type: 'assistant', session_id: 'talk', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', id: name, name, input: {} }] } }];
    const s = talk(agent((words) => (words === 'plan' ? tool('EnterPlanMode') : [])).query);
    s.say('plan');
    await done(s);
    expect(s.idleSince).toBeNull();
    const other = talk(agent().query);
    other.info.agent = 'codex';
    other.say('one');
    await done(other);
    expect(other.idleSince).toBeNull();
  });
});

it('an app that slept comes back at the same address', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'rest-'));
  writeFileSync(join(folder, 'server.js'), "require('http').createServer((q, r) => r.end('hi')).listen(process.env.PORT, '127.0.0.1');");
  const shop = new Workshop(() => process.env), way = { command: 'node server.js' };
  try {
    const first = await shop.start('a', folder, way);
    expect(first).toHaveProperty('url');
    shop.rest('a');
    expect(shop.has('a')).toBe(false);
    expect(shop.url('a')).toBeNull();
    const { url } = first as { url: string };
    await vi.waitFor(async () => { if (await fetch(url).then(() => true, () => false)) throw Error('still there'); }, { timeout: 5000 });
    expect(await shop.start('a', folder, way)).toEqual(first);
  } finally { shop.stopAll(); }
}, 30_000);

it.skipIf(process.platform === 'win32')('an app that takes its time to end is not taken for the new one', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'rest-')), port = 20_000 + Math.floor(Math.random() * 9000);
  mkdirSync(join(folder, '.cairvio'));
  writeFileSync(join(folder, '.env'), `PORT=${port}\n`);
  writeFileSync(join(folder, 'server.js'), "process.on('SIGTERM', () => setTimeout(() => process.exit(), 1200)); require('http').createServer((q, r) => r.end(String(process.pid))).listen(process.env.PORT, '127.0.0.1');");
  const shop = new Workshop(() => process.env), way = { command: 'node server.js' }, pid = async (at: object) => (await fetch((at as { url: string }).url)).text();
  try {
    const first = await shop.start('a', folder, way), old = await pid(first);
    shop.rest('a');
    const next = await shop.start('a', folder, way);
    expect(next).toEqual(first);
    expect(shop.has('a')).toBe(true);
    expect(await pid(next)).not.toBe(old);
  } finally { shop.stopAll(); }
}, 30_000);
