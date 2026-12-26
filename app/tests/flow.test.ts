import { describe, expect, it } from 'vitest';
import { readChecks } from '../src/engine/report';
import { flowOf, gateOf, repairOf, untried } from '../src/shared/flow';
import type { PromiseRow, SessionView, TryTest, VerdictLine } from '../src/shared/types';

const row = (id: string, stage: PromiseRow['stage'], more: Partial<PromiseRow> = {}): PromiseRow => ({ id, say: `Promise ${id}`, stage, proof: [], ...more });
const test = (name: string, state?: 'good' | 'bad' | 'stuck'): TryTest => ({ name, page: '/', steps: [{ do: 'see', on: 'x', say: 'x' }], ...(state ? { run: { state, steps: 1 } } : {}) });
const good: VerdictLine[] = [{ id: 'asked', tone: 'good', say: 'It does what you asked' }, { id: 'checks', tone: 'good', say: 'Every check passes' }, { id: 'review', tone: 'good', say: 'A fresh agent reviewed it' }];
const verdict = (lines: VerdictLine[]) => ({ state: 'look' as const, look: lines.filter((l) => l.tone === 'look').length, lines });
const swap = (line: VerdictLine) => verdict([...good.filter((l) => l.id !== line.id), line]);
const reply = { kind: 'reply' as const, id: 'q1', title: 'Say done', choices: [{ key: 'done', label: 'Save it', main: true }] };
const view = (more: Partial<SessionView> = {}): SessionView => ({
  id: 's', title: 'Night', state: 'quiet', items: [], live: '', stages: ['plan', 'build', 'check'], card: 1, question: reply,
  verdict: verdict(good), promised: { rows: [row('a', 'proven')], open: false }, ...more,
}) as unknown as SessionView;
const failed = { id: 'c', kind: 'checks', tries: 1, checks: [{ name: 'size', label: 'Files stay small', state: 'failed' }, { name: 'docs', label: 'Docs', state: 'advice' }, { name: 'tests', label: 'Tests', state: 'ok' }, { name: 'map', label: 'Map', state: 'off' }] } as unknown as SessionView['items'][number];
const states = (v: SessionView) => Object.fromEntries(flowOf(v)!.steps.map((s) => [s.id, s.state]));
const stop = (v: SessionView) => flowOf(v)!.stop;

describe('the way from the plan to the yes', () => {
  it('isn’t there for a talk, or for an idea that is only tried', () => {
    const bare = view(); delete bare.card; delete bare.verdict; delete bare.promised;
    expect(flowOf(bare)).toBeNull();
    expect(flowOf(view({ spike: { question: 'x' } } as unknown as Partial<SessionView>))).toBeNull();
  });
  it('waits only for the yes when all of it was shown', () => {
    expect(states(view())).toEqual({ plan: 'done', build: 'done', checks: 'done', proof: 'done', review: 'done', yes: 'stuck' });
    expect(stop(view())).toMatchObject({ tone: 'good', button: { act: { do: 'answer', question: 'q1', key: 'done' } } });
  });
  it('never calls it all shown while a promise isn’t', () => {
    const v = view({ promised: { rows: [row('a', 'proven'), row('b', 'built')], open: true } });
    expect(states(v).proof).toBe('open');
    expect(stop(v)).toMatchObject({ tone: 'open', more: expect.stringContaining('1 promise') });
  });
  it('counts what the person looked at, and not what nobody asked for', () => {
    const v = view({ promised: { rows: [row('a', 'proven'), row('b', 'settled', { mine: true }), row('x', 'settled', { extra: true })], open: false } });
    expect(flowOf(v)!.steps.find((s) => s.id === 'proof')).toMatchObject({ state: 'done', part: { done: 2, of: 2 } });
  });
  it('stands still at the first step that needs an eye', () => {
    const v = view({ verdict: verdict([{ id: 'checks', tone: 'look', say: 'It changed after the last check' }, { id: 'review', tone: 'look', say: 'It changed after the review' }]) });
    expect(states(v)).toMatchObject({ checks: 'stuck', review: 'stuck', yes: 'later' });
    expect(stop(v)).toMatchObject({ say: 'It changed after the last check', button: { act: { do: 'say' } } });
  });
  it('offers the repair the question under the talk offers too', () => {
    const v = view({ items: [failed], verdict: swap({ id: 'checks', tone: 'look', say: '1 check fails' }), question: { ...reply, choices: [...reply.choices, { key: 'repair', label: 'Repair it' }] } });
    expect(stop(v)).toMatchObject({ say: 'One check stops it: Files stay small', more: 'It found this: files that grow too long to follow.', button: { label: 'Repair it', act: { do: 'answer', question: 'q1', key: 'repair' } } });
    expect(repairOf({ ...v, question: reply })).toMatchObject({ do: 'say', text: expect.stringContaining('Files stay small') });
    expect(repairOf({ ...v, state: 'working' })).toBeNull();
    expect(gateOf(v)).toMatchObject({ stops: [{ name: 'size' }], warns: [{ name: 'docs' }], fine: [{ name: 'tests' }], off: 1 });
  });
  it('never counts a check that can’t read a game as fine, nor as switched off', () => {
    const checks = readChecks('off  naming (not checked) - Cairvio can\'t read the code of a Godot game for this\noff  map (.cairvio/levels.json)\nok   tests (0.1s)');
    expect(gateOf(view({ items: [{ kind: 'checks', id: 'c', checks }] } as Partial<SessionView>))).toMatchObject({ fine: [{ name: 'tests' }], off: 1, unread: [{ name: 'naming', label: 'Clear names' }] });
  });
  it('has older code reviewed again, by who can', () => {
    const v = view({ verdict: swap({ id: 'review', tone: 'look', say: 'It changed after the review' }), items: [{ id: 'r', kind: 'review', rounds: [{ result: 'repair', findings: [] }] }] as unknown as SessionView['items'] });
    expect(stop({ ...v, other: { agent: 'codex' } })!.button!.act).toEqual({ do: 'second' });
    expect(stop(v)!.button!.act.do).toBe('say');
  });
  it('opens the promise that is wrong, and the test that went wrong', () => {
    expect(stop(view({ promised: { rows: [row('a', 'proven'), row('b', 'look')], open: true } }))!.button!.act).toEqual({ do: 'show', step: 'proof', row: 'b' });
    const v = view({ trying: { tests: [test('one', 'good'), test('two', 'bad')] }, verdict: swap({ id: 'tried', tone: 'look', say: 'It went wrong' }) });
    expect(stop(v)!.button!.act).toEqual({ do: 'show', step: 'proof', row: 't1' });
  });
  it('tries what is left, and says what it tries', () => {
    const tests = [test('one', 'good'), test('two'), test('three', 'stuck')];
    expect(untried(tests)).toEqual([1]);
    // the promise it is for was settled in another way
    expect(untried([{ ...test('two'), proves: ['a'] }], [row('a', 'settled')])).toEqual([]);
    expect(stop(view({ trying: { tests } }))!.button).toEqual({ label: 'Try the rest', act: { do: 'try', tests: [1] } });
    expect(stop(view({ trying: { tests, now: { test: 1, step: 0 } } }))).toMatchObject({ tone: 'busy', say: expect.stringContaining('two'), button: { act: { do: 'stop' } } });
  });
  it('never lets a test out of sight cover up what waits for the person', () => {
    const trying = { tests: [test('one')], now: { test: 0, step: 0, hidden: true as const } };
    const q = { kind: 'differs', id: 'd', title: 'Which one is right?', choices: [] } as unknown as SessionView['question'];
    expect(stop(view({ trying }))).toMatchObject({ tone: 'busy', say: 'Trying it out of sight: one' });
    expect(stop(view({ trying, question: q }))).toMatchObject({ tone: 'look', more: 'Which one is right?' });
  });
  it('lets a question go first, and brings up what the plan forgot', () => {
    const q = { kind: 'differs', id: 'd', title: 'Which one is right?', choices: [] } as unknown as SessionView['question'];
    expect(stop(view({ question: q }))).toMatchObject({ tone: 'look', more: 'Which one is right?' });
    const plan = { ...view({ question: { kind: 'plan', id: 'p', title: '', plan: '', choices: [] }, stages: [], items: [{ id: 'p', kind: 'plan', text: 'x', state: 'open' }] as unknown as SessionView['items'], promised: { rows: [row('a', 'planned', { gap: true })], open: true } }) };
    delete plan.verdict;
    expect(states(plan)).toMatchObject({ plan: 'stuck', build: 'later', yes: 'later' });
    expect(stop(plan)!.button!.act).toEqual({ do: 'gap', promise: 'a' });
  });
  it('calls nothing shown when nothing was', () => {
    const v = view({ verdict: swap({ id: 'asked', tone: 'note', say: 'Nobody could compare it' }), promised: { rows: [], open: false } });
    expect(states(v).proof).toBe('open');
    expect(stop(v)).toMatchObject({ tone: 'open', say: 'Ready for your yes', more: expect.stringContaining('look at it yourself') });
  });
  it('says it when a test couldn’t be done', () => {
    expect(stop(view({ trying: { tests: [test('Night', 'stuck')] } }))).toMatchObject({ tone: 'open', more: expect.stringContaining('1 test couldn’t') });
  });
  it('is quiet while the agent builds, and all done after the yes', () => {
    const v = view({ state: 'working', stages: ['plan'], question: null }); delete v.verdict;
    expect(states(v)).toMatchObject({ plan: 'done', build: 'busy', checks: 'later' });
    expect(stop(v)).toBeNull();
    const kept = view({ stages: ['plan', 'build', 'check', 'commit'], question: null }); delete kept.verdict;
    // only what happened gets its tick
    expect(states(kept)).toMatchObject({ plan: 'done', build: 'done', checks: 'open', proof: 'done', review: 'open', yes: 'done' });
    const all = { ...kept, items: [{ ...failed, checks: [{ name: 'tests', label: 'Tests', state: 'ok' }] }, { id: 'r', kind: 'review', rounds: [{ result: 'ready', findings: [] }] }] as unknown as SessionView['items'] };
    expect(new Set(Object.values(states(all)))).toEqual(new Set(['done']));
    // without a list of promises, what showed it before the yes still counts
    expect(states({ ...kept, promised: undefined, wasShown: true } as unknown as SessionView).proof).toBe('done');
    const saved = { ...kept, promised: { rows: [row('a', 'proven'), row('b', 'settled', { saved: true })], open: false } };
    expect(flowOf(saved)!.steps.find((s) => s.id === 'proof')).toMatchObject({ state: 'open', part: { done: 1, of: 2 } });
    expect(stop(kept)).toMatchObject({ tone: 'good', more: 'It is kept on this computer.' });
  });
});
