import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { expect, it, vi } from 'vitest';
import { practiceSignIn } from '../src/engine/practice';
import { Session, type AgentQuery, type Tools } from '../src/engine/session';
import type { Changes, Example, Guarded, Point, SessionInfo } from '../src/shared/types';

// What Cairvio does by itself with work that was handed over: which of it starts, and above all when nothing may start, because each
// costs something of the person's plan or says something about work that isn't there.

type Step = { run: string; out?: string } | { edit: string } | { say: string } | { hangs: true } | { then: () => void };
const PLAN: Step = { run: 'npm run board -- --plan-save 1 --touches "src" --approved --text "Five routes"' };
const FOLDER: Step = { run: 'node workflow/scripts/session.mjs city-options --card 1 --approved' };
const EDIT: Step = { edit: 'src/pick.js' };
const GATE: Step = { run: 'npm run gate', out: 'ok   typecheck (4.1s)\nok   tests (8.2s)\ngate passed in 14.1s, 1 changed files' };
const COMMIT: Step = { run: 'git commit -m "Five routes"', out: '[city-options 1234567] Five routes\n 1 file changed' };
const READY: Step = { say: 'Five routes stand in the list.\n\nOpen: http://127.0.0.1:8788/\n\nNeeded from you: say "done" when it works, or tell me what is wrong.' };
const DONE = [PLAN, FOLDER, EDIT, GATE, READY];

/** An agent that does just these steps, one list for each time it is spoken to. */
const agent = (turns: Step[][]): AgentQuery => ({ prompt }) => {
  let stop = () => {};
  const stopped = new Promise<void>((ok) => { stop = ok; });
  return Object.assign((async function* () {
    const at = { session_id: 't', parent_tool_use_id: null };
    let nth = 0;
    yield { type: 'system', subtype: 'init', session_id: 't', model: 'm', apiKeySource: 'none' };
    for await (const _ of prompt) {
      for (const step of turns.shift() ?? []) {
        const id = `u${++nth}`;
        if ('then' in step) { await new Promise((r) => setTimeout(r, 50)); step.then(); continue; }
        if ('hangs' in step) { await stopped; continue; }
        if ('say' in step) { yield { type: 'assistant', uuid: id, ...at, message: { role: 'assistant', content: [{ type: 'text', text: step.say }] } }; continue; }
        const [name, input] = 'run' in step ? ['Bash', { command: step.run }] : ['Edit', { file_path: step.edit, old_string: 'a', new_string: 'b' }];
        yield { type: 'assistant', uuid: id, ...at, message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } };
        yield { type: 'user', uuid: `r${id}`, ...at, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'run' in step ? step.out ?? 'ok' : 'ok' }] } };
      }
      yield { type: 'result', subtype: 'success', is_error: false, session_id: 't' };
    }
  })() as unknown as AsyncGenerator<SDKMessage>, { interrupt: async () => { stop(); } }) as unknown as ReturnType<AgentQuery>;
};

const PROMISE = 'a city shows five routes';
/** A session with what Cairvio starts by itself after a hand-over and costs something of the plan or of the computer, each only counted. `code`: what git finds in its folder. */
function begin(turns: Step[][], more: Partial<Tools> = {}, info: Partial<SessionInfo> = {}) {
  const git = { code: 'one' };
  const did: Record<string, number> = { facts: 0, compare: 0, tries: 0, guard: 0, examples: 0 };
  const count = (what: string) => { did[what] = (did[what] ?? 0) + 1; };
  const change = (): Changes => ({ topic: 'city-options', base: 'main', tree: `tree-${git.code}`, code: git.code, map: [], areas: [{ path: 'src', name: 'Routes', files: [{ path: 'src/pick.js', kind: 'changed', added: 1, removed: 1, lines: [] }] }] } as unknown as Changes);
  const s = new Session({ id: 's', project: '/p', title: 'Five routes', state: 'quiet', stages: [], updated: 0, ...info }, {
    history: async () => [], signIn: practiceSignIn, changed: () => {}, query: agent(turns), look: async () => change(),
    promises: { read: async () => [{ id: 'p1', say: PROMISE }], spec: async () => '' },
    facts: async () => { count('facts'); return []; },
    compare: async (_p, _c, _a, list) => { count('compare'); return [{ asked: PROMISE, does: 'five', state: 'same', promise: list[0]?.id, test: { name: 'five', at: 'tests/pick.test.js', off: { file: 'src/pick.js', find: '5', how: 'number', number: 3 } } } as Point]; },
    tries: async () => { count('tries'); return [{ name: 'Look at the list', page: '/', steps: [] }]; },
    guard: async (_p, _c, list) => { count('guard'); return Object.fromEntries(list.map((w) => [w.promise, { state: 'caught' as const }])); },
    examples: { pick: async () => { count('examples'); return []; }, run: async () => [] },
    ...more,
  });
  const still = async () => { await vi.waitFor(() => { if (s.info.state === 'working') throw Error('works'); }, { timeout: 10_000, interval: 5 }); await new Promise((r) => setTimeout(r, 150)); };
  return { s, did, git, still };
}
const ALL = { facts: 1, compare: 1, tries: 1, guard: 1, examples: 1 };
const NONE = { facts: 0, compare: 0, tries: 0, guard: 0, examples: 0 };

it('looks at work once when it is handed over, with all it has', async () => {
  const { s, did, still } = begin([DONE]);
  s.say('go');
  await still();
  expect(did).toMatchObject(ALL);
  s.close();
});

it('looks again only when the code is another', async () => {
  const { s, did, git, still } = begin([DONE, [READY], [EDIT, GATE, READY]]);
  s.say('go'); await still();
  s.say('how does it look?'); await still();
  expect(did).toMatchObject(ALL);
  git.code = 'two';
  s.say('make it six'); await still();
  expect(did).toMatchObject({ facts: 2, compare: 2, guard: 2, examples: 2, tries: 2 });
  s.close();
});

it.each([
  ['a question halfway, which says nothing about being ready', [PLAN, FOLDER, EDIT, { say: 'The list is half done.\n\nNeeded from you: which colour do the routes get?' }]],
  ['words that ask nothing, when no checks ran here', [PLAN, FOLDER, EDIT, { say: 'All checks pass.' }]],
  ['work that is committed already', [PLAN, FOLDER, EDIT, GATE, COMMIT, READY]],
])('starts nothing after %s', async (_what, turn) => {
  const { s, did, still } = begin([turn]);
  s.say('go'); await still();
  expect(did).toMatchObject(NONE);
  s.close();
});

// passed checks give it a commit button, and what can be committed is read back first
it.each([
  ['without an app to open', 'All checks pass.', { ...ALL, tries: 0 }],
  ['with an app to open', 'All checks pass.\n\nOpen: http://127.0.0.1:8788/', ALL],
])('looks once at work whose checks passed, though its words ask nothing, %s', async (_what, say, looks) => {
  const { s, did, still } = begin([[PLAN, FOLDER, EDIT, GATE, { say }]]);
  s.say('go'); await still();
  expect(did).toMatchObject(looks);
  expect(s.view().question).toMatchObject({ kind: 'reply' });
  s.close();
});

it('starts nothing for a small change beside the open app, that never had a plan', async () => {
  const { s, did, still } = begin([[EDIT, GATE, READY]], {}, { beside: { folder: '/nowhere', topic: 'city-options' } as NonNullable<SessionInfo['beside']> });
  s.say('make it blue'); await still();
  expect(s.info.changes).toHaveLength(1);
  expect(did).toMatchObject(NONE);
  s.close();
});

/** A promise that is answered later, one for each time it is asked. */
function later<T>() {
  const waits: ((x: T) => void)[] = [];
  return { ask: () => new Promise<T>((ok) => { waits.push(ok); }), waits };
}
const LOOK = [{ name: 'Look', page: '/', steps: [] }];

it('starts nothing twice for the same code while the first is still busy', async () => {
  const read = later<Point[]>(), tries = later<typeof LOOK>(), picks = later<never[]>();
  const { s, did, still } = begin([DONE, [READY]], { compare: read.ask, tries: tries.ask, examples: { pick: picks.ask, run: async () => [] } });
  s.say('go'); await still();
  s.say('is it ready?'); await still();
  expect([read, tries, picks].map((x) => x.waits.length)).toEqual([1, 1, 1]);
  expect(did.facts).toBe(1);
  s.close();
});

it('drops what was found about older code, also when that answer comes last', async () => {
  const read = later<Point[]>(), tries = later<typeof LOOK>();
  const { s, git, still } = begin([DONE, [EDIT, GATE, READY]], { compare: read.ask, tries: tries.ask });
  const says = (does: string): Point[] => [{ asked: PROMISE, does, state: 'same' }];
  s.say('go'); await still();
  git.code = 'two';
  s.say('make it six'); await still();
  read.waits[1]!(says('new')); tries.waits[1]!([{ ...LOOK[0]!, name: 'new' }]); await still();
  read.waits[0]!(says('old')); tries.waits[0]!([{ ...LOOK[0]!, name: 'old' }]); await still();
  expect(s.info.intent!.points.map((p) => p.does)).toEqual(['new']);
  expect(s.view().trying!.tests.map((t) => t.name)).toEqual(['new']);
  s.close();
});

it('doesn’t ask again for tests to watch when that gave nothing for this code, and never without an app to open', async () => {
  let asked = 0;
  const tries = async () => { asked++; throw Error('no'); };
  const { s, still } = begin([DONE, [READY]], { tries });
  s.say('go'); await still(); s.say('is it ready?'); await still();
  expect(asked).toBe(1);
  s.close();
  const none = begin([[PLAN, FOLDER, EDIT, GATE, { say: 'It is a tool without pages.\n\nNeeded from you: say "done" when it works.' }]]);
  none.s.say('go'); await none.still();
  expect(none.did).toMatchObject({ compare: 1, tries: 0 });
  none.s.close();
});

it.each([
  ['no tests ran', [PLAN, FOLDER, EDIT, { run: 'npm run gate', out: 'ok   typecheck (4.1s)\ngate passed in 4.1s, 1 changed files' }, READY]],
  ['no checks ran at all', [PLAN, FOLDER, EDIT, READY]],
])('breaks no code to try a test when %s', async (_why, turn) => {
  const { s, did, still } = begin([turn]);
  s.say('go'); await still();
  expect(did).toMatchObject({ compare: 1, guard: 0 });
  s.close();
});

it('breaks no code to try a test when a command changed the code after the checks', async () => {
  const turn: Step[] = [PLAN, FOLDER, EDIT, GATE];
  const { s, git, did, still } = begin([turn]);
  turn.push({ then: () => { git.code = 'two'; } }, READY);
  s.say('go'); await still();
  expect(did).toMatchObject({ compare: 1, guard: 0 });
  s.close();
});

it('goes on reading newer code when the answer about the older code comes first', async () => {
  const read = later<Point[]>();
  const { s, git, still } = begin([DONE, [EDIT, GATE, READY]], { compare: read.ask });
  const card = () => s.view().items.findLast((it) => it.kind === 'intent');
  s.say('go'); await still();
  git.code = 'two';
  s.say('make it six'); await still();
  read.waits[0]!([{ asked: PROMISE, does: 'old', state: 'same' }]); await still();
  expect(card()).toMatchObject({ state: 'reading' });
  expect(s.info.intent).toBeUndefined();
  read.waits[1]!([{ asked: PROMISE, does: 'new', state: 'same' }]); await still();
  expect(card()).toMatchObject({ state: 'read' });
  expect(s.info.intent!.points.map((p) => p.does)).toEqual(['new']);
  s.close();
});

it('tries the tests of newer code beside a try that still runs, and shows only the newest', async () => {
  const tried = later<Guarded>(), ran = later<never[]>();
  const example = { input: 'Bruges', file: 'src/pick.js', fn: 'pick', args: [] } as unknown as Example;
  const { s, git, still } = begin([DONE, [READY], [EDIT, GATE, READY]], { guard: tried.ask, examples: { pick: async () => [example], run: ran.ask } });
  s.say('go'); await still();
  s.say('is it ready?'); await still();
  expect([tried.waits.length, ran.waits.length]).toEqual([1, 1]);
  git.code = 'two';
  s.say('make it six'); await still();
  expect([tried.waits.length, ran.waits.length]).toEqual([2, 2]);
  tried.waits[0]!({ 'reques-p1': { state: 'missed' } }); ran.waits[0]!([]); await still();
  expect(s.info.guards).toBeUndefined();
  expect(s.view().replayed).toBe('busy');
  tried.waits[1]!({ 'reques-p1': { state: 'caught' } }); ran.waits[1]!([]); await still();
  expect(s.info.guards!.list).toEqual({ 'reques-p1': { state: 'caught' } });
  expect(s.info.examples!.key).toContain('two');
  expect(s.info.reading).toBeUndefined();
  s.close();
});

it('knows at once that checks are about code that changed in the same command', async () => {
  const at: { s?: Session; saw?: unknown[] } = {}, both: Step = { run: "sed -i 's/five/six/' src/pick.js\nnpm run gate 2>&1 | grep -vE '^(ok|levels)'", out: 'gate passed in 13.9s, 1 changed files' };
  const { s, git, still } = begin([DONE, [EDIT, { then: () => { git.code = 'two'; } }, both, { then: () => { at.saw = [at.s!.info.proven?.checks, at.s!.info.changes?.[0]?.tree]; } }, READY]]);
  at.s = s;
  s.say('go'); await still();
  s.say('make it six'); await still();
  expect(at.saw).toEqual(['tree-two', 'tree-two']);
  expect(s.view().verdict?.lines.find((l) => l.id === 'checks')).toMatchObject({ tone: 'good' });
  s.close();
});

it('tries the tests once they passed, but not while the agent is still working', async () => {
  const { s, did, still } = begin([[PLAN, FOLDER, EDIT, READY], [GATE, { hangs: true }], [GATE, READY]]);
  s.say('go'); await still();
  s.say('run the checks'); await new Promise((r) => setTimeout(r, 300));
  expect(s.info.proven?.checks).toBe('tree-one');
  expect(did).toMatchObject({ compare: 1, guard: 0 });
  await s.stop(); await still();
  s.say('again'); await still();
  expect(did).toMatchObject({ compare: 1, guard: 1 });
  s.close();
});

it('starts nothing by itself about work that was handed over before the program opened', async () => {
  const lines = [
    { type: 'user', uuid: 'a', message: { role: 'user', content: 'go' } },
    { type: 'assistant', uuid: 'b', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'x', name: 'Bash', input: { command: (FOLDER as { run: string }).run } }] } },
    { type: 'user', uuid: 'c', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'x', content: 'ok' }] } },
    { type: 'assistant', uuid: 'd', message: { role: 'assistant', content: [{ type: 'text', text: (READY as { say: string }).say }] } },
  ];
  const { s, did, still } = begin([], { history: async () => lines as never }, { agentId: 't' });
  await s.load(); await still();
  expect(s.view().question).toMatchObject({ kind: 'reply' });
  expect(s.info.changes).toHaveLength(1);
  expect(did).toMatchObject(NONE);
  s.close();
  // the program closed halfway the reading, so that one is done again
  const half = begin([], { history: async () => lines as never }, { agentId: 't', reading: true });
  await half.s.load(); await half.still();
  expect(half.did).toMatchObject({ compare: 1 });
  half.s.close();
});
