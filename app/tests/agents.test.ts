import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { afterEach, expect, test, vi } from 'vitest';
import { handovers, Locals, seeker } from '../src/main/agents';
import { acceptLoosened, approveProposal, holdsProposal, proposed } from '../src/engine/arch';
import { actionsFrom, isYes, runReplyAction, stripActions } from '../src/engine/actions';
import { agreed, askFrom, asksToBuild } from '../src/engine/ask';
import { giveSteps } from '../src/engine/roles';
import { putStopPoints } from '../src/engine/computer';
import { Session, type AgentQuery, type Tools } from '../src/engine/session';
import { heldIn, projectAt, Store } from '../src/engine/store';
import { AGENTS, LACKS, LESS } from '../src/shared/agents';
import type { Agent, Choice, Question } from '../src/shared/types';

const program = resolve(__dirname, '../../bin/cairvio.mjs');
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
const cairvio = async (cwd: string, args: string[]) => execFileSync(process.execPath, [program, ...args], { cwd, encoding: 'utf8' });
const home = () => {
  const dir = temp();
  for (const name of ['HOME', 'USERPROFILE']) vi.stubEnv(name, dir);
  for (const name of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'XDG_CONFIG_HOME', 'PI_CODING_AGENT_DIR', 'CAIRVIO_HOME']) vi.stubEnv(name, undefined);
  return dir;
};
afterEach(() => { vi.unstubAllEnvs(); });

test('what Cairvio puts on the computer counts for the newer agents, and an old plugin of OpenCode doesn’t', async () => {
  const dir = home(), project = temp();
  writeFileSync(join(project, 'cairvio.json'), '{}');
  expect((['opencode', 'antigravity', 'pi'] as const).map((a) => heldIn(a, project))).toEqual([false, false, true]);
  expect(await putStopPoints(cairvio, ['opencode', 'antigravity'])).not.toEqual([]);
  expect((['opencode', 'antigravity'] as const).map((a) => heldIn(a, project))).toEqual([true, true]);
  // on the computer they say nothing about this project
  expect(projectAt(project).cairvio).toBe(false);
  const plugin = join(dir, '.config/opencode/plugins/cairvio-stop-points.js');
  writeFileSync(plugin, 'export const StopPoints = async () => ({ "tool.execute.before": async () => { /* stop-points */ } });');
  expect(heldIn('opencode', project)).toBe(false);
}, 60_000);

test('a project of only OpenCode is a Cairvio project, and says who isn’t held in it', async () => {
  home();
  const project = temp();
  execFileSync('git', ['init', '-q'], { cwd: project });
  await cairvio(project, ['init', '--agents', 'opencode']);
  expect(projectAt(project)).toMatchObject({ cairvio: true, without: ['claude', 'codex', 'antigravity'] });
}, 60_000);

test.skipIf(process.platform === 'win32')('says of each agent that can’t be picked what is missing', async () => {
  home();
  const bin = temp();
  vi.stubEnv('PATH', bin);
  const s = seeker();
  await s.look();
  expect(s.missing(false)).toEqual(['codex', 'opencode', 'antigravity', 'pi'].map((agent) => ({ agent, why: 'gone' })));
  const put = (name: string, version: string) => { writeFileSync(join(bin, name), `#!/bin/sh\necho ${version}\n`); chmodSync(join(bin, name), 0o755); };
  put('opencode', '1.19.6'); put('pi', '1.11.0');
  await s.look();
  expect(s.missing(true)).toEqual([{ agent: 'opencode', why: 'old' }, { agent: 'antigravity', why: 'gone' }]);
  // updated while the window is open
  put('opencode', '2.6.7');
  await s.look();
  expect(s.missing(true)).toEqual([{ agent: 'antigravity', why: 'gone' }]);
});

test('every newer agent says that it is held less well, and what it lacks', () => {
  for (const a of AGENTS) {
    if (a !== 'claude') expect(LACKS[a]?.gone).toBeTruthy();
    expect(Boolean(LESS[a])).toBe(a !== 'claude' && a !== 'codex');
  }
});

test('the picked agent is still picked after a restart, and an unknown one is Claude', () => {
  const file = join(temp(), 'c.json');
  for (const [agent, back] of [['pi', 'pi'], ['antigravity', 'antigravity'], ['someone', 'claude']] as [Agent, Agent][]) {
    new Store(file).agent = agent;
    expect(new Store(file).agent).toBe(back);
  }
});

const session = (agent: Agent, tools: Partial<Tools>, error: string) => {
  let blocked = true;
  const starts: string[] = [];
  const query: AgentQuery = ({ prompt }) => Object.assign((async function* () {
    for await (const m of prompt) {
      starts.push(String((m.message.content as { text?: string }[])[0]?.text ?? m.message.content));
      yield (blocked ? { type: 'assistant', uuid: 'a', session_id: 'x', parent_tool_use_id: null, error, unheard: true, message: { role: 'assistant', content: [] } }
        : { type: 'assistant', uuid: 'b', session_id: 'x', parent_tool_use_id: null, message: { role: 'assistant', content: [{ type: 'text', text: 'Done.' }] } }) as never;
      yield { type: 'result', subtype: 'success', is_error: blocked, uuid: 'r', session_id: 'x' } as never;
    }
  })(), { interrupt: async () => undefined, setPermissionMode: async () => undefined, setModel: async () => undefined, supportedModels: async () => [], accountInfo: async () => ({}) }) as never;
  const s = new Session({ id: 's', agent, project: temp(), title: 'T', state: 'quiet', stages: [], updated: 0 }, { query, history: async () => [], signIn: async () => false, changed: () => {}, ...tools });
  return { s, starts, free: () => { blocked = false; } };
};
const ask = (s: Session) => vi.waitFor(() => { const q = s.view().question; if (q?.kind !== 'trouble') throw Error('no question yet'); return q; }, { timeout: 5000 });

test('OpenCode without stop points starts nothing; one press puts them there and says the same words again', async () => {
  let held = 0;
  const { s, starts, free } = session('opencode', { hold: async () => { held++; free(); return true; } }, 'hooks');
  s.say('make a button');
  const q = await ask(s);
  expect(q).toMatchObject({ title: 'OpenCode has no stop points here yet', choices: [{ key: 'go-on' }, { key: 'hold', main: true }] });
  s.answer(q.id, ['hold']);
  await vi.waitFor(() => { expect(starts).toHaveLength(2); });
  expect(held).toBe(1);
  expect(starts[1]).toBe(starts[0]);
  s.close();
});

test('it stays held when the stop points can’t be put there', async () => {
  const { s, starts } = session('antigravity', { hold: async () => false }, 'hooks');
  s.say('make a button');
  s.answer((await ask(s)).id, ['hold']);
  await new Promise((r) => setTimeout(r, 50));
  expect(starts).toHaveLength(1);
  expect(s.view().question).toMatchObject({ kind: 'trouble', detail: expect.stringContaining('didn’t work just now') });
  s.close();
});

test('after signing in in a terminal the person says so here', async () => {
  const { s, starts, free } = session('antigravity', {}, 'authentication_failed');
  s.say('make a button');
  const q = await ask(s);
  expect(q.choices.map((c) => c.key)).toEqual(['go-on', 'sign-in']);
  free();
  s.answer(q.id, ['go-on']);
  await vi.waitFor(() => { expect(starts).toHaveLength(2); });
  s.close();
});

test('models on this computer can be picked before the first session, and only a found way starts Basalt', async () => {
  const dir = home();
  mkdirSync(join(dir, '.pi/agent'), { recursive: true });
  writeFileSync(join(dir, '.pi/agent/models.json'), JSON.stringify({ providers: { basalt: { baseUrl: 'http://127.0.0.1:9/v1', api: 'openai-completions', models: [{ id: 'qwen4', contextWindow: 65536 }] } } }));
  const l = new Locals(join(dir, 'local'), () => process.env);
  await l.look();
  expect(l.of('pi')).toEqual([{ value: 'basalt/qwen4', name: 'qwen4', about: 'On this computer' }]);
  expect(l.of('claude')).toEqual([]);
  expect(await l.list()).toMatchObject([{ id: 'qwen4', state: 'off', starts: [] }]);
  await expect(l.start('http://127.0.0.1:9/v1', '/bin/sh\n\n')).rejects.toThrow('isn’t there anymore');
  expect(existsSync(join(dir, 'local'))).toBe(false);
});

test('any installed agent can take over from any other, including when stop points hold Codex', async () => {
  const here: Agent[] = ['claude', 'codex', 'antigravity'];
  const stub = {} as Tools;
  const h = handovers('codex', () => here, () => stub, (a) => (a === 'antigravity' ? 'gemini-4-neon' : undefined));
  expect(h.others?.()).toEqual(['claude', 'antigravity']);
  expect(h.other?.('antigravity')).toMatchObject({ agent: 'antigravity', wants: 'gemini-4-neon' });
  expect(h.other?.('codex')).toBeNull();
  expect(h.other?.()).toMatchObject({ agent: 'claude' });
  const notes = temp();
  const { s } = session('codex', { notes, ...h }, 'hooks');
  s.say('make a button');
  const q = await ask(s);
  expect(q.choices.map((c) => c.key)).toEqual(['hand:claude', 'hand:antigravity', 'go-on', 'terminal']);
  expect(s.view().hands).toEqual(['claude', 'antigravity']);
  s.close();
});

test('thinking level persists per agent and can be set per step in roles config', () => {
  const file = join(temp(), 'store.json');
  const s = new Store(file);
  s.wantEffort('antigravity', 'medium');
  expect(new Store(file).effort('antigravity')).toBe('medium');
  s.wantEffort('antigravity', undefined);
  expect(new Store(file).effort('antigravity')).toBeUndefined();

  const roles = join(temp(), 'config.json');
  giveSteps(roles, { build: { agent: 'antigravity', id: 'gemini-4-neon', effort: 'medium' }, plan: { agent: 'antigravity', id: 'gemini-4-neon', effort: 'high' } }, null);
  const saved = JSON.parse(readFileSync(roles, 'utf8')) as { models: Record<string, { model: string; effort: string }>; assignments: Record<string, string> };
  expect(saved.models[saved.assignments.build!]?.effort).toBe('medium');
  expect(saved.models[saved.assignments.work!]?.effort).toBe('high');
});

test('approveProposal approves a waiting proposal directly in Cairvio without a terminal', () => {
  const dir = temp();
  writeFileSync(join(dir, 'cairvio.json'), '{"schemaVersion":1}\n');
  mkdirSync(join(dir, 'docs/architecture/proposals'), { recursive: true });
  const file = join(dir, 'docs/architecture/proposals/001-shape.md');
  const map = { list: [{ name: 'core', path: 'src/core', tier: 0, uses: [] }] };
  writeFileSync(file, `# Proposal 1: Shape\n\nState: waiting\n\n## The new map\n\n\`\`\`json\n${JSON.stringify(map, null, 2)}\n\`\`\`\n`);
  execFileSync('git', ['init', '-q'], { cwd: dir }); mkdirSync(join(dir, 'src/core'), { recursive: true }); writeFileSync(join(dir, 'src/core/a.ts'), '');
  // no rule gets looser, and still a file goes to another part
  expect(proposed(dir, 1)).toEqual({ title: 'Shape', looser: [], moved: ['src/core/a.ts: from no part to core'], map });
  expect([holdsProposal(dir, 1), holdsProposal(dir, 2)]).toEqual([true, false]);
  // another map than the one that was shown is not approved
  expect(() => approveProposal(dir, 1, { list: [] })).toThrow('changed while you looked');
  expect(approveProposal(dir, 1)).toBe('approved');
  expect(JSON.parse(readFileSync(join(dir, '.cairvio/arch-modules.json'), 'utf8'))).toEqual(map);
  expect(readFileSync(file, 'utf8')).toMatch(/State: approved \d{4}-\d\d-\d\d/);
  expect(approveProposal(dir, 1)).toBe('already');
});

test('acceptLoosened writes loosened-ok.json directly in Cairvio without a terminal', async () => {
  const dir = temp();
  writeFileSync(join(dir, 'cairvio.json'), '{"schemaVersion":1}\n');
  const ask = async () => 'This change loosens the code rules:\n  baseline modules: 34 files\nOnly the owner accepts this.';
  // the person sees them first, and a no changes nothing
  const shown: string[][] = [];
  expect(await acceptLoosened(dir, ask, async (rules) => { shown.push(rules); return false; })).toBe('no');
  expect([shown.length, existsSync(join(dir, '.cairvio/loosened-ok.json'))]).toEqual([1, false]);
  expect(await acceptLoosened(dir, ask)).toBe('accepted');
  const ok = JSON.parse(readFileSync(join(dir, '.cairvio/loosened-ok.json'), 'utf8')) as { ok: unknown[] };
  expect(JSON.stringify(ok.ok)).toContain('baseline modules: 34 files');
  expect(await acceptLoosened(dir, async () => 'nothing loosened that you have not accepted')).toBe('already');
});

test('dynamic cairvio-actions block turns into allowlisted buttons and strips from displayed prose', async () => {
  const msg = [
    'Your agreed shape and four tidy-up cards are ready.',
    '```cairvio-actions',
    JSON.stringify({
      title: 'What would you like to do next?',
      actions: [
        { kind: 'ship', main: true },
        { kind: 'start-card', card: 1, label: 'Start card #1' },
        { kind: 'owner', action: 'arch-approve', proposal: 2 },
        { kind: 'owner', action: 'ok-loosened' },
        { kind: 'reply', label: 'Show details' },
        { kind: 'shell', command: 'rm -rf /' },
      ],
    }),
    '```',
  ].join('\n');
  const q = askFrom(msg, 'q1');
  expect(q?.kind).toBe('reply');
  if (q?.kind === 'reply') {
    expect(q.title).toBe('What would you like to do next?');
    expect(q.choices.map((c) => c.key)).toEqual(['commit-push', 'start-card:1', 'arch-approve:2', 'ok-loosened', 'reply:Show details']);
  }
  expect(stripActions(msg)).toBe('Your agreed shape and four tidy-up cards are ready.');
  expect(stripActions('Working...\n```cairvio-actions\n{"title":"partial')).toBe('Working...');
  expect(actionsFrom('No block here', 'q2')).toBeNull();

  const said: string[] = [], started: number[] = [];
  const tools = {
    approveArch: async () => false, acceptLoosened: async () => true,
    startCard: async (_p: string, n: number) => { started.push(n); },
  } as unknown as Tools;
  await runReplyAction('commit-push', { project: '/p', tools, say: (t) => said.push(t) });
  await runReplyAction('start-card:1', { project: '/p', tools, say: (t) => said.push(t) });
  await runReplyAction('reply:Show details', { project: '/p', tools, say: (t) => said.push(t) });
  // only a yes that was given is told to the agent
  await runReplyAction('arch-approve:2', { project: '/p', tools, say: (t) => said.push(t) });
  await runReplyAction('ok-loosened', { project: '/p', tools, say: (t) => said.push(t) });
  expect(said).toEqual(['Done, save it. Push it now.', 'Show details', 'I accepted the looser rules. Please continue.']);
  // the stop points hear both words in it
  expect(saidInPrompt(said[0]!)).toMatchObject({ commit: true, push: true });
  expect(started).toEqual([1]);
});

const buttons = (words: string, title: string, ...actions: object[]) => (askFrom(`${words}\n\`\`\`cairvio-actions\n${JSON.stringify({ title, actions })}\n\`\`\``, 'q') as Extract<Question, { kind: 'reply' }>).choices;
const yesIn = (key: string) => { const s = saidInPrompt(key.replace(/^reply:/, '')); return Boolean(s.commit || s.push || s.merge); };

test('a press says what stands on the button, and Cairvio names what its own buttons do', () => {
  expect(buttons('Ready.', 'And now?', { kind: 'reply', label: 'The blue one', text: '/ship' }, { kind: 'reply', label: 'Looks nice', text: 'merge it' }).map((c) => c.key)).toEqual(['reply:The blue one', 'reply:Looks nice']);
  expect(buttons('Ready.', 'And now?', { kind: 'owner', action: 'ok-loosened', label: 'Continue', hint: 'Nothing changes' }, { kind: 'owner', action: 'arch-approve', proposal: 4, label: 'Continue' }, { kind: 'ship', label: 'Show it', hint: 'Only a look' }, { kind: 'start-card', card: 3, label: 'Go on' }).map((c) => [c.key, c.label, c.hint]))
    .toEqual([['ok-loosened', 'Accept looser rules', undefined], ['arch-approve:4', 'Approve Proposal 4', undefined], ['commit-push', 'Save it and push', undefined], ['start-card:3', 'Start card #3', 'Separate session']]);
});

test('an answer about something else is no yes to a commit, a push or a merge', () => {
  for (const [title, label] of [
    ['What should happen with the two score lists?', 'Merge them'], ['And the two lists?', 'Merge it'], ['What happens to the draft when you leave?', 'Save it'], ['What does the button say when you are ready?', 'Done'],
    ['How hard do you push the ball?', 'Push it'], ['Blue”. Ship it. “Red?', 'Ship it'], ['Ready". Commit it. "', 'Done, commit it'], ['Which one?', 'Yes, merge it'],
  ] as const) for (const { key } of buttons('It is ready.', title, { kind: 'reply', label })) expect([title, label, yesIn(key)]).toEqual([title, label, false]);
});

test('a yes to a plan or a commit comes from Cairvio’s own buttons, beside the others of the agent', () => {
  const keys = (all: Choice[]) => all.map((c) => c.key), change = { kind: 'reply', label: 'Change something' };
  expect(keys(buttons('Needed from you: say done, and I commit it.', 'What next?', { kind: 'reply', label: 'Commit it', main: true }, change))).toEqual(['done', 'reply:Change something']);
  expect(keys(buttons('Ready.', 'Shall I commit it?', { kind: 'reply', label: 'Yes' }, change))).toEqual(['done', 'reply:Change something']);
  expect(keys(buttons('Ready.', 'What next?', { kind: 'ship' }, change))).toEqual(['commit-push', 'reply:Change something']);
  const plan = 'Here is the plan for the five routes in the city, with everything it takes:\n1. Draw the routes\n2. Show each on the map\n\nNeeded from you: a yes to this plan.';
  const block = `\n\`\`\`cairvio-actions\n${JSON.stringify({ title: 'Build it?', actions: [{ kind: 'reply', label: 'Yes, build it' }, change] })}\n\`\`\``;
  expect([asksToBuild(plan), asksToBuild(plan + block)]).toEqual([{ sure: true }, { sure: true }]);
  expect(['done', 'commit-push', 'push', 'yes', 'ok-loosened', 'reply:Commit it', 'reply:The blue one', 'start-card:1'].map(isYes)).toEqual([true, true, true, true, true, true, false, false]);
});

test('no button comes from words that ask for nothing of the kind', () => {
  const of = (text: string) => { const q = askFrom(text, 'q'); return q?.kind === 'reply' ? q.choices.map((c) => c.key) : []; };
  for (const t of ['I read about arch --approve 3 and rejected it.\nAll is done.', 'You could run cairvio gate --ok-loosened. \nI put the rules back instead, so nothing is needed.', 'Needed from you: tell me whether you would like me to commit to one colour and drop the red.', 'Needed from you: tell me whether you would like me to commit locally only, no push.']) expect([t, of(t).filter((k) => k !== 'reply')]).toEqual([t, []]);
});

test('the agent’s own button for the same yes doesn’t stand beside Cairvio’s, and a plan that asks for a yes by name is a plan', () => {
  const words = 'The newest film comes on top, with a small test for that order.\n\nNeeded from you: say yes to go on with this plan.';
  const labels = buttons(words, 'Build it?', { kind: 'reply', label: 'Yes, build it', main: true }, { kind: 'reply', label: 'Make it smaller' }).map((c) => c.label);
  expect(labels).toEqual(['Yes, go ahead', 'Make it smaller']);
  expect(asksToBuild(words)).toEqual({ sure: true });
  expect(asksToBuild('Shall I look at the tests first, before I write a plan for the films?')).toBeNull();
  const asking = 'The newest film comes on top, with a small test for that order.\n\nNeeded from you: do you say yes to this plan, so I can build it?';
  expect([buttons(asking, 'Build it?').map((c) => c.label), asksToBuild(asking)]).toEqual([['Yes, go ahead'], { sure: true }]);
  expect(asksToBuild('The newest film comes on top, with a small test for that order.\n\nNeeded from you: which colour, before you say yes to this plan?')).toBeNull();
});

test('two ways to say yes stand there without a bare yes, which would not say which way', () => {
  const words = 'You type the total, and the page says what each person pays.\n\n1. **In your browser (my advice).** You just open the page.\n2. **In a file on this computer.** You start a small program each time.\n\nNeeded from you: a yes to this plan, with the last bill kept in your browser or in a file.';
  const ways = [{ kind: 'reply', label: 'Yes, in my browser', main: true }, { kind: 'reply', label: 'Yes, in a file' }, { kind: 'reply', label: 'Change the plan first' }];
  expect(buttons(words, 'Build this plan?', ...ways).map((c) => c.label)).toEqual(['Yes, in my browser', 'Yes, in a file', 'Change the plan first']);
  // it is still a plan that waits, and the answer is a yes to it
  const asked = `${words}\n\n\`\`\`cairvio-actions\n${JSON.stringify({ title: 'Build this plan?', actions: ways })}\n\`\`\``;
  expect(asksToBuild(asked)).toEqual({ sure: true });
  expect(agreed('Yes, in my browser', true, askFrom(asked, 'q'))).toBe(true);
  // with one way there is nothing to choose
  expect(buttons(words, 'Build this plan?', ways[0]!, ways[2]!).map((c) => c.label)).toEqual(['Yes, go ahead', 'Yes, in my browser', 'Change the plan first']);
});

test('a plan is seen as one when only its buttons ask for the yes, and no button there saves or sends', () => {
  const plan = 'You type the total, and the page says what each person pays.\n\n- The cents add up.\n- It follows your typing.';
  const asks = (title: string, ...actions: object[]) => asksToBuild(`${plan}\n\n\`\`\`cairvio-actions\n${JSON.stringify({ title, actions })}\n\`\`\``);
  const two = [{ kind: 'reply', label: 'Yes, in my browser' }, { kind: 'reply', label: 'Yes, in a file' }];
  for (const title of ['Build this plan?', 'Shall I build this?', 'Do you say yes to this plan?']) for (const actions of [[{ kind: 'reply', label: 'Yes, build it' }, { kind: 'reply', label: 'Change it' }], two]) expect([title, asks(title, ...actions)]).toEqual([title, { sure: true }]);
  const words = `${plan}\n\nNeeded from you: a yes to this plan.`;
  expect(buttons(words, 'Build it?', ...two, { kind: 'ship' }, { kind: 'reply', label: 'Yes, commit it' }).map((c) => c.key)).toEqual(['reply:Yes, in my browser', 'reply:Yes, in a file']);
});

test('a yes that picks a way gets a button for each way', () => {
  const plan = '**Which food it starts on:**\n1. **Water (my advice).** Every time the page loads, it starts the same way.\n2. **The food you used last in this sitting.** If you refresh, it is still there.\n\nNeeded from you: ';
  const q = askFrom(`${plan}say "yes, with 1" or "yes, with 2", or tell me what to change.`, 'q');
  expect(q).toMatchObject({ kind: 'reply', choices: [{ key: 'reply:yes, with 1', label: 'Yes, with 1', hint: 'Water (my advice)' }, { key: 'reply:yes, with 2', label: 'Yes, with 2', hint: 'The food you used last in this sitting' }] });
  expect(agreed('yes, with 1', false, q)).toBe(true);
  // one way is no choice, and no button ever stands for a push
  for (const ask of ['say "yes, with 1", or tell me what to change.', 'say "yes, to push" or "yes, to commit"']) expect((askFrom(plan + ask, 'q') as { choices: Choice[] }).choices.filter((c) => c.key.startsWith('reply:'))).toEqual([]);
});
