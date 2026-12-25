import type { PreToolUseHookInput } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, test } from 'vitest';
import { Builders, HELPER } from '../src/engine/builders';
import type { Desk } from '../src/engine/desk';
import { empty, type Timeline } from '../src/engine/timeline';
import { Work } from '../src/engine/work';
import type { Item, SessionInfo, Who } from '../src/shared/types';

const OPUS = 'claude-opus-5-6', SONNET = 'claude-sonnet-5-6', HAIKU = 'claude-haiku-5-5';
const w = (step: Who['step'], id: string, agent = 'claude'): Who => ({ step, model: id, id, agent });
const LIST = [w('build', SONNET), w('design', OPUS), w('hard', OPUS)];

async function on(model: string | undefined, { plan = 'Do it.', who = LIST, first = '/work 1' }: { plan?: string; who?: Who[]; first?: string } = {}) {
  const info = { id: 's', project: '/p', title: 'T', state: 'working', stages: [], updated: 0 } as SessionInfo;
  const items = [{ id: 'y1', kind: 'you', text: first }, { id: 'p', kind: 'plan', state: 'approved', text: plan }] as unknown as Item[];
  const went: (string | undefined)[] = [], refuses = new Set<string>();
  const desk = {
    info, topic: 'x', spiking: false, model, t: { ...empty(), items } as Timeline, touch: () => {},
    goOn: async (m?: string) => { went.push(m); if (m) info.wants = m; else delete info.wants; if (m && refuses.has(m)) throw Error('no'); desk.model = m === 'haiku' ? HAIKU : m === 'default' ? OPUS : m; },
    tools: { who: async () => who, models: { list: () => [{ value: 'default', name: 'D', about: '', full: OPUS }, { value: 'haiku', name: 'Haiku', about: '', full: `${HAIKU}-20261001` }], keep: () => {} } },
  };
  const b = new Builders(desk as unknown as Desk, new Work(desk));
  await b.read();
  const agents = b.agents();
  const edit = (from?: string, file = '/p-x/src/a.ts') => {
    const out = b.before({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: file }, cwd: '/p', ...(from ? { agent_id: 'a', agent_type: from } : {}) } as PreToolUseHookInput);
    return ('hookSpecificOutput' in out && (out.hookSpecificOutput as { permissionDecisionReason?: string }).permissionDecisionReason) || 'fine';
  };
  const change = ({ from, file = '/p-x/src/a.ts' }: { from?: string; file?: string } = {}) => b.move({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: file }, cwd: '/p', ...(from ? { agent_id: 'a', agent_type: from } : {}) } as PreToolUseHookInput);
  const start = (input: object) => { const out = b.before({ hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: input, cwd: '/p' } as PreToolUseHookInput); return 'hookSpecificOutput' in out ? (out.hookSpecificOutput as { updatedInput?: object }).updatedInput : undefined; };
  let n = 0;
  const checks = (...red: string[]) => {
    const before = desk.t;
    desk.t = { ...desk.t, items: [...desk.t.items.filter((i) => i.kind !== 'checks'), { id: `c${n++}`, kind: 'checks', tries: 1, checks: (red.includes('unfinished') ? red : ['tests', 'types', 'signoff']).map((name) => ({ name, state: red.includes(name) ? 'failed' : 'ok' })) } as unknown as Item] };
    b.checked(before);
  };
  const commit = () => { const before = { ...desk.t, loose: true }; desk.t = { ...desk.t, loose: false, stages: ['plan', 'build', 'commit'] }; b.checked(before); };
  return { b, info, desk, commit, agents, edit, change, went, refuses, start, checks };
}

describe('each part of a card runs on its own model', () => {
  test('every helper has the model that is set, and none is made for another agent', async () => {
    expect(Object.fromEntries(Object.entries((await on(OPUS)).agents).map(([k, a]) => [k, a.model]))).toEqual({ [HELPER.build]: SONNET, [HELPER.design]: OPUS, [HELPER.hard]: OPUS });
    const other = await on(OPUS, { who: [w('build', 'gpt-5.5', 'codex'), w('design', OPUS)] });
    expect(other.agents[HELPER.build]!.model).toBe('inherit');
    expect(other.b.hint()).not.toContain(HELPER.build);
    expect(other.edit()).toBe('fine');
    expect(other.b.shown.map((p) => [p.job, p.by])).toEqual([['build', 'codex'], ['design', undefined]]);
    expect((await on(OPUS, { who: [] })).b.hint()).toBe('');
  });

  test('one chat builds the whole card, on the model for that kind of work', async () => {
    const on1 = async (model: string | undefined, plan: string, more: { first?: string; who?: Who[] } = {}) => { const o = await on(model, { plan, ...more }); await o.change(); await o.change(); return o.went; };
    expect(await on1(OPUS, 'Kind of work: code')).toEqual([SONNET]);
    expect(await on1(SONNET, 'Kind of work: code')).toEqual([]);
    expect(await on1(`${OPUS}[1m]`, '**Kind of work:** creative, the new title screen')).toEqual([]);
    expect(await on1(SONNET, 'Kind of work: creative')).toEqual([OPUS]);
    expect(await on1(SONNET, 'Kind of work: both. The list is code, the picture is creative.')).toEqual([OPUS]);
    expect(await on1(SONNET, 'A new look.', { first: '/ui 4' })).toEqual([OPUS]);
    expect(await on1(undefined, 'Kind of work: code')).toEqual([]);
    expect(await on1(OPUS, 'Kind of work: code', { who: [w('build', 'gpt-5.5', 'codex'), w('design', OPUS)] })).toEqual([]);
    // it is never held back for it
    const { edit } = await on(OPUS);
    expect(Array.from({ length: 6 }, () => edit()).every((x) => x === 'fine')).toBe(true);
  });

  test('it moves only for a change of the card, never for a helper, and not over a model picked by hand', async () => {
    const { change, went, info, b, commit } = await on(OPUS);
    await change({ file: '/p/docs/a.md' }); await change({ file: '/tmp/a.ts' }); await change({ from: HELPER.hard });
    b.pick(true);
    await change();
    expect(went).toEqual([]);
    b.give('design', 'haiku'); // not what this card is about
    await change();
    expect(went).toEqual([]);
    b.give('build', 'haiku'); // the last thing they picked counts
    await change();
    b.give('build'); // and taking it back does too
    await change();
    expect([went, info.byHand, info.parts]).toEqual([['haiku', undefined], true, { design: `${HAIKU}-20261001` }]);
    b.pick(true);
    expect(info.parts).toBeUndefined();
    commit(); b.home();
    expect(info.byHand).toBe(true);
  });

  test('it moves for a small script that writes the code too, once there is a yes to the plan', async () => {
    const run = (o: Awaited<ReturnType<typeof on>>, command: string) => o.b.move({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: '/p-x' } as PreToolUseHookInput);
    const o = await on(OPUS, { plan: 'Kind of work: code' });
    await run(o, 'cat src/a.ts && npm test');
    expect(o.went).toEqual([]);
    await run(o, "python - <<'EOF'\nopen('src/a.ts','w').write('x')\nEOF");
    expect(o.went).toEqual([SONNET]);
    const early = await on(OPUS, { plan: 'Kind of work: code' });
    early.desk.t = { ...early.desk.t, stages: ['plan'], items: early.desk.t.items.map((it) => (it.kind === 'plan' ? { ...it, state: 'open' as const } : it)) };
    await run(early, 'cat > plan.json <<END\n{}\nEND');
    expect(early.went).toEqual([]);
  });

  test('it moves at the yes to the plan already, because the first step that writes holds all the code', async () => {
    const said = async (asked: Partial<Item>, text: string, model = OPUS) => {
      const o = await on(model);
      o.desk.t = { ...o.desk.t, items: [{ id: 'y1', kind: 'you', text: '/work 1' }, { id: 'p', ...asked }, { id: 'y2', kind: 'you', text }] as unknown as Item[] };
      await o.b.begin();
      return o;
    };
    const plan = { kind: 'plan', state: 'open', text: 'Newest films on top.' } as Partial<Item>;
    const loose = { kind: 'say', text: 'I will put the newest film on top, with a small test for the order.\nIt touches one file.\n\nShall I go on with this plan?' } as Partial<Item>;
    for (const asked of [plan, { ...plan, state: 'approved' } as Partial<Item>, loose, { kind: 'say', text: 'Kind of work: code\nOk?' } as Partial<Item>]) expect((await said(asked, 'yes')).went).toEqual([SONNET]);
    for (const text of ['Yes, but make it smaller', 'yes?', 'not yet', 'What does it cost?']) expect((await said(plan, text)).went).toEqual([]);
    for (const text of ['Newest on top.\n\nNeeded from you: is this plan what you meant?', 'Newest on top.\n\nWith your go I build this plan with a script.']) expect((await said({ kind: 'say', text } as Partial<Item>, 'Yes, go ahead')).went).toEqual([SONNET]);
    expect((await said({ kind: 'say', text: 'Shall I look at the tests before I write the plan?' } as Partial<Item>, 'yes')).went).toEqual([]);
    expect((await said({ kind: 'say', text: 'Shall I look at the tests first?' } as Partial<Item>, 'yes')).went).toEqual([]);
    // a yes to a plan that came as plain words still counts at the first change
    const o = await said({ kind: 'say', text: 'Newest on top then. Fine?' } as Partial<Item>, 'Yes, go ahead');
    await o.change({ from: HELPER.build });
    expect(o.went).toEqual([]);
    await o.change();
    expect(o.went).toEqual([SONNET]);
  });

  test('a model that can’t be used leaves the chat where it was, and is tried once', async () => {
    const o = await on(OPUS);
    o.info.wants = 'default'; o.refuses.add(SONNET);
    await o.change(); await o.change();
    expect(o.went).toEqual([SONNET, 'default']);
    expect([o.info.wants, o.info.moved]).toEqual(['default', undefined]);
  });

  test('what the person picks while it moves stays, and picking again lets it move again', async () => {
    const o = await on(OPUS), go = o.desk.goOn;
    o.desk.goOn = async (m) => { await go(m); o.b.pick(true); o.info.wants = 'haiku'; };
    await o.change();
    expect([o.info.wants, o.info.moved, o.info.byHand]).toEqual(['haiku', undefined, true]);
    o.desk.goOn = go;
    o.b.pick(false); delete o.info.wants; o.desk.model = OPUS;
    await o.change();
    expect(o.went).toEqual([SONNET, SONNET]);
  });

  test('after the commit the next thing is planned on the model of before, and its plan counts again', async () => {
    const o = await on(OPUS);
    o.info.wants = 'default';
    await o.change();
    expect([o.info.wants, o.info.moved]).toEqual([SONNET, { from: 'default' }]);
    expect(o.b.home()).toBe(false);
    o.commit();
    expect(o.b.home()).toBe(true);
    expect([o.info.wants, o.info.moved, o.b.home()]).toEqual(['default', undefined, false]);
    o.desk.model = OPUS;
    expect(o.info.kinds).toBeUndefined();
    o.desk.t = { ...o.desk.t, items: [...o.desk.t.items, { id: 'p2', kind: 'say', text: 'The next one.\n**Kind of work:** creative' } as unknown as Item] };
    await o.change();
    expect([o.went, o.info.kinds]).toEqual([[SONNET], ['design']]);
    // and one without a word about the kind of work is code
    const p = await on(OPUS, { plan: 'Kind of work: creative' });
    await p.change(); p.commit(); await p.change();
    expect(p.went).toEqual([]);
    p.b.home();
    await p.change();
    expect(p.went).toEqual([SONNET]);
  });

  test('what is said while it builds doesn’t change the kind of work', async () => {
    const o = await on(OPUS, { plan: 'Kind of work: code' });
    await o.change();
    for (const text of ['Kind of work: creative', 'This kind of work needs both creative and code.']) o.desk.t = { ...o.desk.t, items: [...o.desk.t.items, { id: text, kind: 'say', text } as unknown as Item] };
    await o.change();
    expect(o.went).toEqual([SONNET]);
  });

  test('after two failed tries the stronger model takes over, until the checks pass', async () => {
    const { edit, checks, info } = await on(SONNET);
    checks('tests'); // it was red already
    expect(info.failed).toEqual({ names: ['tests'], by: {} });
    edit(); checks('tests', 'signoff');
    expect(info.failed).toEqual({ names: ['tests'], by: { code: 1 } });
    checks('tests'); // nothing was changed for it
    expect(info.failed?.by).toEqual({ code: 1 });
    expect(edit(HELPER.build)).toBe('fine'); checks('tests');
    expect(edit(HELPER.build)).toContain(HELPER.hard);
    expect(edit()).toContain(HELPER.hard);
    expect(edit(HELPER.hard)).toBe('fine');
    checks();
    expect(info.failed).toBeUndefined();
    expect(edit(HELPER.build)).toBe('fine');
  });

  test('another check that fails is a first try, and without a stronger model nobody is stopped', async () => {
    const a = await on(SONNET);
    a.edit(); a.checks('tests'); a.edit(); a.checks('types');
    expect(a.info.failed).toEqual({ names: ['types'], by: { code: 1 } });
    const b = await on(SONNET, { who: [w('build', SONNET)] });
    b.edit(); b.checks('tests'); b.edit(); b.checks('tests');
    expect(b.edit()).toBe('fine');
  });

  test('a model for one card counts at once, and the list stays', async () => {
    const { b, info, start } = await on(OPUS);
    expect(start({ subagent_type: HELPER.build, prompt: 'x', model: 'opus' })).toEqual({ subagent_type: HELPER.build, prompt: 'x' });
    b.give('build', 'haiku');
    expect(info.parts).toEqual({ build: `${HAIKU}-20261001` });
    expect(start({ subagent_type: HELPER.build, prompt: 'x' })).toEqual({ subagent_type: HELPER.build, prompt: 'x', model: 'haiku' });
    expect(b.shown[0]).toMatchObject({ job: 'build', id: `${HAIKU}-20261001`, own: true, listed: SONNET });
    b.give('build', 'no such model');
    expect(info.parts).toEqual({ build: `${HAIKU}-20261001` });
    b.give('build');
    expect(info.parts).toBeUndefined();
    expect(start({ subagent_type: 'Explore', model: 'haiku' })).toBeUndefined();
  });

  test('nobody is held back for a helper that can’t be started', async () => {
    const late = await on(SONNET, { who: [] });
    late.desk.tools.who = async () => LIST; // picked while the program ran without helpers
    await late.b.read();
    expect(late.b.stale).toBe(true);
    late.edit(); late.checks('tests'); late.edit(); late.checks('tests');
    expect(Array.from({ length: 5 }, () => late.edit()).at(-1)).toBe('fine');
    // one that was only not picked yet can be started after all
    const { b, desk, edit, checks, start } = await on(SONNET, { who: [w('build', SONNET)] });
    desk.tools.who = async () => LIST;
    await b.read();
    edit(); checks('tests'); edit(); checks('tests');
    expect(edit()).toContain(HELPER.hard);
    expect(start({ subagent_type: HELPER.hard })).toEqual({ subagent_type: HELPER.hard, model: 'opus' });
  });

  test('tries are counted for who made them, and a commit ends them', async () => {
    const { edit, checks, info, desk, commit } = await on(SONNET, { plan: 'Kind of work: both' });
    edit(HELPER.build); checks('tests'); edit(HELPER.design); checks('tests');
    expect(info.failed?.by).toEqual({ code: 1, creative: 1 });
    expect(edit(HELPER.build)).toBe('fine');
    desk.t = { ...desk.t, fails: { 'check tests': { what: 'Tests', times: 2 } } };
    checks('unfinished');
    checks('tests');
    expect(info.failed?.by.code).toBe(2);
    expect(desk.t.fails).toEqual({}); // the stronger one isn't stopped for the tries before it
    commit();
    expect(info.failed).toBeUndefined();
  });

  test('another agent hears nothing about these helpers', async () => {
    const { b, info } = await on(OPUS);
    info.agent = 'codex';
    expect([b.agents(), b.hint(), b.shown]).toEqual([{}, '', []]);
    b.give('build', 'haiku');
    expect(info.parts).toBeUndefined();
  });
});
