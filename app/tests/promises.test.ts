import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { readChanges, readWhole } from '../src/engine/changes';
import { withRuns } from '../src/engine/behave';
import { MISSED } from '../src/engine/intent';
import { withMissed, withoutPointed } from '../src/engine/pointed';
import { practice, practiceProject, practicePromiser, practiceReader, practiceSignIn } from '../src/engine/practice';
import { asWritten, inForce, inSpec, perPromise, promised, promiser, promisesPrompt, sourceOf, specIn, toPromises, unseen, whenSaved, withFound, type Known } from '../src/engine/promises';
import { comparePrompt, isTest, reader, realProof, toPoints, type OneShot } from '../src/engine/reader';
import { Session, type Tools } from '../src/engine/session';
import { empty } from '../src/engine/timeline';
import { toTests } from '../src/engine/trying';
import { verdict } from '../src/engine/verdict';
import type { Example, Point, Promised, SessionInfo, TryTest } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });
const temp = () => mkdtempSync(join(tmpdir(), 'cairvio-test-'));
const PLAN = '**Five.** More loops.\n\n- The best one stays on top.\n- On a phone you scroll.';
const two: Promised[] = [{ id: 'p1', say: 'Five routes' }, { id: 'p2', say: 'Best on top', point: 'The best one stays on top.' }];
const same = (promise: string, more: Partial<Point> = {}): Point => ({ asked: 'x', does: 'y', state: 'same', where: 'a.ts:1', promise, ...more });
const film = (proves: string[], state?: 'good' | 'bad' | 'stuck'): TryTest => ({ name: 't', page: '/', steps: [], proves, ...(state ? { run: { state, steps: 1 } } : {}) });
const known = (more: Partial<Known> = {}): Known => ({ promises: two, reading: false, finding: false, failed: false, built: true, waits: false, passed: true, tests: [], ...more });
const stages = (more: Partial<Known>) => promised(known(more))!.rows.map((r) => r.stage);

describe('where promises come from', () => {
  it('ties each to its point of the plan, and says what the plan misses', () => {
    const out = { points: [{ say: 'The best is on top', point: 1, from: 'plan' }, { say: 'the BEST is on top', point: 1, from: 'plan' }, { say: 'It is on the map', point: 0, from: 'asked' }, { say: '', point: 2, from: 'plan' }] };
    expect(toPromises(out, PLAN)).toEqual([{ id: 'p1', say: 'The best is on top', point: 'The best one stays on top.' }, { id: 'p2', say: 'It is on the map', asked: true }]);
  });
  it('misses nothing when there is no plan, and keeps to three', () => {
    const list = toPromises({ points: 'abcd'.split('').map((say) => ({ say, point: 0, from: 'asked' })) }, '');
    expect(list).toHaveLength(3);
    expect(list.some((p) => p.asked)).toBe(false);
  });
  it('takes them from a spec as they stand, with the name of their test', () => {
    const spec = '# X\n\n## What the user sees\n<!-- plain words -->\n- A city shows **five** routes. Test: "a city shows five"\n- A village keeps\n  three. Test: “a village”\n\n## How\n- Use a map\n';
    expect(inSpec(spec)).toEqual([{ id: 'p1', say: 'A city shows five routes.', test: 'a city shows five' }, { id: 'p2', say: 'A village keeps three.', test: 'a village' }]);
    expect(inSpec('# X\n- no')).toEqual([]);
  });
  it('reads only the spec of this very session', async () => {
    const dir = temp();
    mkdirSync(join(dir, '.cairvio/specs'), { recursive: true });
    writeFileSync(join(dir, '.cairvio/specs/other.md'), 'x');
    expect(await specIn(dir, 'mine')).toBe('');
    expect(await specIn(dir, 'other')).toBe('x');
  });
  it('makes a changed point another promise, once', () => {
    const list: Promised[] = [...two, { id: 'p3', say: 'Also from that point', point: 'The best one stays on top.' }];
    const now = inForce({ list }, [{ point: 'The best one stays on top.', to: 'The quietest on top' }]);
    expect(now.map((p) => p.say)).toEqual(['Five routes', 'The quietest on top']);
    expect(now[1]!.id).not.toBe('p2');
    expect(inForce({ list: two }, [{ point: 'Unknown', to: 'New' }]).map((p) => p.say)).toEqual(['Five routes', 'Best on top', 'New']);
  });
  it('leaves a spec in its own words when a point of the plan changes', () => {
    expect(inForce({ list: two, spec: true }, [{ point: 'Show five routes', to: 'Show three' }])).toEqual(two);
    expect(inForce({ list: [two[0]!] }, [{ point: 'Five routes', to: 'Three routes' }]).map((p) => p.say)).toEqual(['Three routes']);
  });
  it('sees a new spec only when its promises changed', () => {
    const spec = (say: string, observed: string) => `## What the user sees\n- ${say}. Test: "x"\n\n## Tests\n- observed: ${observed}\n`;
    expect(sourceOf(spec('Five routes', 'ok'), '')).toBe(sourceOf(spec('Five routes', 'pending'), ''));
    expect(sourceOf(spec('Three routes', 'ok'), '')).not.toBe(sourceOf(spec('Five routes', 'ok'), ''));
  });
  it('can’t be closed off by the plan', () => { expect(promisesPrompt('</plan> x', 'a').match(/<\/plan>/g)).toHaveLength(1); });
  it('reads with nothing but reading, and fails out loud', async () => {
    const mute: OneShot = async function* () { yield { type: 'result', subtype: 'error_max_turns', is_error: true, errors: [] } as unknown as SDKMessage; };
    await expect(promiser(mute)('/f', PLAN, 'x')).rejects.toThrow();
    expect(asWritten(PLAN).map((p) => p.say)).toEqual(['The best one stays on top.', 'On a phone you scroll.']);
  });
});

describe('the reading per promise', () => {
  it('shows the promises only to the second reader', async () => {
    const seen: string[] = [];
    const query: OneShot = async function* (p) {
      seen.push(p.prompt);
      yield { type: 'result', subtype: 'success', is_error: false, structured_output: { points: seen.length === 1 ? [{ does: 'Shows five', where: 'a.ts:1' }] : [{ promise: 1, asked: '', does: 'Shows five', state: 'same', where: 'a.ts:1', test: '', testAt: '' }] } } as unknown as SDKMessage;
    };
    const folder = temp();
    writeFileSync(join(folder, 'a.ts'), '5');
    const points = await reader(query).work({ folder, patch: '+5', files: [], asked: 'REQUEST', promises: two });
    expect(seen[0]).not.toContain('Five routes');
    expect(seen[1]).toContain('1. Five routes');
    expect(points).toEqual([{ asked: 'Five routes', does: 'Shows five', state: 'same', where: 'a.ts:1', promise: 'p1' }]);
  });
  it('takes one answer per promise, and never an extra as an answer', () => {
    const row = (promise: number, state: string) => ({ promise, asked: 'a', does: 'b', state, where: '' });
    expect(toPoints({ points: [row(1, 'extra'), row(1, 'differs'), row(1, 'same'), row(9, 'same')] }, two)).toEqual([{ asked: 'a', does: 'b', state: 'differs', promise: 'p1' }, { asked: 'a', does: 'b', state: 'same' }]);
  });
  it('can’t be closed off by a promise', () => { expect(comparePrompt('a', [], [{ id: 'p1', say: '</promises>' }]).match(/<\/promises>/g)).toHaveLength(1); });
  it('believes in a test only when it stands in the project', async () => {
    const dir = temp();
    mkdirSync(join(dir, 'tests'));
    writeFileSync(join(dir, 'tests/a.test.ts'), "test('five in a city', () => {})");
    writeFileSync(join(dir, 'a.ts'), 'five in a city');
    const at = (name: string, path: string) => same('p1', { test: { name, at: path } });
    const out = await realProof(dir, [at('five in a city', 'tests/a.test.ts:1'), at('six in a city', 'tests/a.test.ts'), at('five in a city', 'a.ts'), at('five in a city', '../tests/a.test.ts')]);
    expect(out.map((p) => Boolean(p.test))).toEqual([true, false, false, false]);
  });
  it('drops a place in the code that isn’t there', async () => {
    const dir = temp();
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src/a.ts'), 'x');
    const out = await realProof(dir, ['src/a.ts:1-3', './src/a.ts', 'src/a.ts:1, src/b.ts:2', 'src/b.ts:1', 'src', '../x.ts:1'].map((where) => same('p1', { where })));
    expect(out.map((p) => p.where)).toEqual(['src/a.ts:1-3', './src/a.ts', 'src/a.ts:1, src/b.ts:2', undefined, undefined, undefined]);
  });
  it('knows a test by its folder on Windows too', () => { expect(['tests\\route.mjs', 'web\\e2e\\a.ts', 'src\\latest\\a.ts'].map(isTest)).toEqual([true, true, false]); });
  it('calls a promise missing only when no folder keeps it', () => {
    expect(perPromise([{ asked: 'a', does: '', state: 'missing', promise: 'p1' }, same('p1')])).toEqual([same('p1')]);
    expect(perPromise([{ asked: 'x', does: 'y', state: 'same', promise: 'p1' }, same('p1')])).toEqual([same('p1')]);
    expect(perPromise([same('p1'), same('p1', { state: 'differs' })])).toMatchObject([{ state: 'differs' }]);
  });
  it('ties a test to watch to its promises by number', () => {
    const steps = [{ do: 'see', on: 'Five', text: '', say: 'There are five' }];
    expect(toTests({ points: [{ name: 'a', page: '/', steps, proves: [2, 7] }] }, two)[0]!.proves).toEqual(['p2']);
  });
});

describe('how far a promise is', () => {
  it('is never proven without something to show', () => {
    expect(stages({ built: false })).toEqual(['planned', 'planned']);
    expect(stages({})).toEqual(['built', 'built']);
    expect(promised(known({ read: { points: [same('p1')], current: true } }))!.rows).toMatchObject([{ stage: 'built', proof: [{ by: 'code' }], says: expect.stringContaining('no proof yet') }, { stage: 'built', proof: [], says: 'Cairvio hasn’t looked at this one yet.' }]);
  });
  it('stays built when it reads right but nothing shows where', () => {
    const bare: Point = { asked: 'x', does: 'y', state: 'same', promise: 'p1' };
    expect(promised(known({ read: { points: [bare], current: true } }))!.rows[0]).toMatchObject({ stage: 'built', proof: [], says: expect.stringContaining('nothing shows where') });
    expect(stages({ tests: [film(['p1'], 'good')], read: { points: [bare], current: true } })[0]).toBe('proven');
  });
  it('carries its film along, so it still plays once the work is committed', () => {
    const good = film(['p1'], 'good');
    expect(promised(known({ tests: [good] }))!.rows[0]!.proof).toEqual([{ by: 'film', test: 0, of: good }]);
  });
  it('asks nothing anymore about work that was saved, and calls nothing proven that wasn’t', () => {
    const saved = (k: Partial<Known>, runs: Example[] = []) => whenSaved(withRuns(promised(known(k)), runs))!;
    const read = { points: [same('p1', { test: { name: 'n', at: 'n.test.ts' } })], current: false };
    expect(saved({ passed: true, read })).toMatchObject({ open: false, rows: [{ stage: 'settled', saved: true }, { stage: 'settled' }] });
    expect(saved({ passed: true, read: { ...read, current: true } }).rows.map((r) => r.stage)).toEqual(['proven', 'settled']);
    const wrong = saved({ tests: [film(['p1'], 'stuck')], read: { points: [{ asked: 'a', does: 'b', state: 'differs', promise: 'p2' }], current: true } }).rows;
    expect(wrong.map((r) => [r.stage, r.watch])).toEqual([['settled', undefined], ['settled', undefined]]);
    const run = (is: 'agreed' | 'else') => [{ input: 'x', topic: 't', file: 'a.ts', fn: 'f', args: '[]', promise: 'p1', ran: { is, after: { say: '3' } } }] as unknown as Example[];
    expect([saved({}, run('agreed')).rows[0]!.stage, saved({}, run('else')).rows[0]!.stage]).toEqual(['proven', 'settled']);
  });
  it('asks nobody to look at what was found in the code', () => {
    const view = promised(known({ read: { points: [same('p1'), same('p2')], current: true } }))!;
    expect([view.open, unseen(view)]).toEqual([false, 0]);
    expect(unseen(promised(known({ read: { points: [same('p1')], current: true } })))).toBe(1);
    // the person's own look settles it, and never what is wrong
    expect(unseen(promised(known({ mine: ['p2'], read: { points: [same('p1')], current: true } })))).toBe(0);
    expect(promised(known({ mine: ['p1'], read: { points: [{ ...same('p1'), state: 'differs' }], current: true } }))!.rows[0]!.stage).toBe('look');
  });
  it('falls back to built when the code changed', () => {
    const rows = promised(known({ read: { points: [same('p1'), { asked: '', does: 'z', state: 'extra' }], current: false } }))!.rows;
    expect(rows.map((r) => r.stage)).toEqual(['built', 'built']);
    expect(rows[0]!.says).toContain('looked at again');
  });
  it('counts a test of the project only while all tests pass on this code', () => {
    const by = (passed: boolean) => promised(known({ passed, read: { points: [same('p1', { test: { name: 'n', at: 'n.test.ts' } })], current: true } }))!.rows[0]!.proof.map((p) => p.by);
    expect(by(true)).toEqual(['code', 'test']);
    expect(by(false)).toEqual(['code']);
  });
  it('is proven by a good film, and goes wrong with a bad one, also when the code reads right', () => {
    expect(stages({ tests: [film(['p1'], 'good')] })).toEqual(['proven', 'built']);
    expect(stages({ tests: [film(['p1'], 'bad')], read: { points: [same('p1'), same('p2')], current: true } })).toEqual(['look', 'built']);
    expect(promised(known({ tests: [film(['p1'], 'stuck')] }))!.rows[0]).toMatchObject({ stage: 'built', watch: 0 });
  });
  it('lets a difference stand above a good film, until the person decided', () => {
    const p: Point = { asked: 'a', does: 'b', state: 'differs', promise: 'p1' };
    const tests = [film(['p1'], 'good')];
    expect(stages({ tests, read: { points: [p], current: true } })[0]).toBe('look');
    expect(stages({ tests, read: { points: [{ ...p, right: 'code' }], current: true } })[0]).toBe('settled');
  });
  it('shows what nobody asked for, and what the plan forgot', () => {
    expect(promised(known({ read: { points: [{ asked: '', does: 'z', state: 'extra' }], current: true } }))!.rows[2]).toMatchObject({ say: 'z', extra: true, stage: 'look' });
    const gap = [{ ...two[0]!, asked: true as const }];
    expect(promised(known({ promises: gap, built: false, waits: true }))).toMatchObject({ open: true, rows: [{ gap: true }] });
    expect(promised(known({ promises: gap, built: false }))!.rows[0]!.gap).toBeUndefined();
  });
  it('keeps the light from saying all is well about a promise nobody looked at', () => {
    const k = { intent: [same('p1')], passed: true, fresh: true, checks: [], effects: [], measuring: false, timing: false, tidied: false };
    const tone = (unseen: number) => verdict({ ...k, unseen }).lines.find((l) => l.id === 'asked')!.tone;
    expect([tone(0), tone(1)]).toEqual(['good', 'note']);
  });
});

describe('in a session', () => {
  function start(more: Partial<Tools> = {}) {
    const project = practiceProject(join(temp(), 'P'));
    const sent: SDKUserMessage[] = [], given: (Promised[] | undefined)[] = [];
    let reads = 0;
    const real = practice(0), eyes = practiceReader(0), promises = practicePromiser(0);
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, notes: join(temp(), 'cairvio-pointed'),
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      promises: { read: async (p, plan, asked) => { reads++; return promises(p, plan, asked); }, spec: async () => '' },
      compare: async (p, c, asked, list) => { given.push(list); return eyes.work({ folder: p, patch: await readWhole(p, c), files: [], asked, promises: list }); }, ...more,
    });
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(JSON.stringify(s.view().question)); }, { timeout: 30_000, interval: 10 });
    const rows = () => s.view().promised?.rows ?? [];
    return { s, sent, given, until, rows, reads: () => reads };
  }
  const yes = async ({ s, until }: ReturnType<typeof start>) => {
    await until('reply'); await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
  };

  it('says before the yes what the plan forgot, and has it put in without that being a yes', async () => {
    const t = start();
    t.s.say('/work 1');
    await vi.waitFor(() => { expect(t.rows().find((r) => r.gap)?.say).toBe('Each route shows on the map'); }, { timeout: 30_000 });
    t.s.missed(t.rows().find((r) => r.gap)!.id);
    await vi.waitFor(() => { expect(t.sent).toHaveLength(2); });
    const text = String(t.sent[1]!.message.content);
    expect(withoutPointed(text)).toBe(MISSED);
    expect(MISSED).not.toMatch(/\b(?:yes|approve|go ahead|ok)\b/i);
    expect(text).not.toContain('on the map');
    expect(readFileSync(/^- (.+)$/m.exec(text)![1]!, 'utf8')).toContain('on the map');
    await vi.waitFor(() => { expect(t.reads()).toBe(2); expect(t.rows()).toHaveLength(5); expect(t.rows().some((r) => r.gap)).toBe(false); }, { timeout: 30_000 });
    expect(t.s.view().items.filter((i) => i.kind === 'plan').map((i) => i.state)).toEqual(['older', 'open']);
    t.s.close();
  });

  it('follows each promise to its proof, back to built when the code changes, and through a restart', async () => {
    const t = start();
    t.s.say('/work 1');
    await yes(t);
    await t.until('differs');
    expect(t.reads()).toBe(1);
    expect(t.given[0]!.map((p) => p.id.split('-')[1])).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(t.rows().map((r) => r.stage)).toEqual(['proven', 'built', 'built', 'look', 'built', 'look']);
    expect(t.rows()[3]!.asking).toBe(true);
    await t.s.answer(t.s.view().question!.id, ['asked']);
    await t.s.answer(t.s.view().question!.id, ['asked']);
    // the tests ran on the code from before the change, so the first one has to be shown again
    await vi.waitFor(() => { expect(t.given).toHaveLength(2); expect(t.rows().map((r) => [r.stage, r.proof.length > 0])).toEqual([['built', true], ['built', true], ['built', true], ['built', true], ['built', false]]); }, { timeout: 30_000 });
    const kept = JSON.parse(JSON.stringify(t.s.info)) as SessionInfo;
    t.s.close();
    const again = new Session(kept, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0) });
    expect(again.view().promised!.rows.map((r) => [r.stage, r.proof.length > 0])).toEqual([['built', true], ['built', true], ['built', true], ['built', true], ['built', false]]);
    again.close();
  });

  it('keeps what the person let the code decide, also when the code is read again', async () => {
    const t = start();
    t.s.say('/work 1');
    await yes(t);
    await t.until('differs');
    const id = t.rows()[3]!.id;
    await t.s.answer(t.s.view().question!.id, ['code']);
    expect(t.s.info.intent!.kept).toHaveLength(1);
    await t.s.answer(t.s.view().question!.id, ['asked']);
    await vi.waitFor(() => { expect(t.given).toHaveLength(2); expect(t.s.view().promised?.now).toBeUndefined(); expect(t.s.view().question?.kind).toBeDefined(); }, { timeout: 30_000 });
    expect(t.given[1]!.map((p) => p.id)).not.toContain(id);
    expect(t.rows()[3]).toMatchObject({ id, stage: 'settled' });
    expect(t.s.info.intent!.settled).toMatchObject([{ promise: id, right: 'code' }]);
    t.s.close();
  });

  it('counts the tests only for the code they ran on, like the light does', () => {
    const t = start();
    const inside = t.s as unknown as { t: ReturnType<typeof empty> };
    inside.t = { ...inside.t, stages: ['plan', 'build', 'check'], fresh: true, items: [{ id: 'c', kind: 'checks', checks: [{ name: 'tests', label: 'Tests', state: 'ok' }] } as never] };
    t.s.info.promises = { from: 'x', list: two };
    t.s.info.changes = [{ topic: 'x', base: 'b', tree: 'two', code: 'two', areas: [{ name: 'a', files: [] }] } as never];
    t.s.info.intent = { key: 'two x', points: [same('p1', { test: { name: 'n', at: 'n.test.ts' } })], kept: [] };
    const by = (checks: string) => { t.s.info.proven = { checks }; return t.rows()[0]!.proof.map((p) => p.by); };
    expect([by('one'), by('two')]).toEqual([['code'], ['code', 'test']]);
    t.s.close();
  });

  it('reads again when a spec takes the place of the plan, so old proof doesn’t count for new promises', async () => {
    let spec = '';
    const t = start({ promises: { read: async () => [{ id: 'p1', say: 'From the plan' }], spec: async () => spec }, compare: async (_p, _c, _a, list) => list.map((p) => same(p.id)) });
    t.s.say('/work 1');
    await yes(t);
    await vi.waitFor(() => { expect(t.rows()).toMatchObject([{ say: 'From the plan', proof: [{ by: 'code' }] }]); }, { timeout: 30_000 });
    spec = '## What the user sees\n- From the spec. Test: "x"\n';
    t.s.say('/debug why');
    await vi.waitFor(() => { expect(t.rows()).toMatchObject([{ say: 'From the spec.', proof: [{ by: 'code' }] }]); }, { timeout: 30_000 });
    t.s.close();
  });

  it('goes on with the points of the plan when they can’t be read', async () => {
    const t = start({ promises: { read: async () => { throw Error('no'); }, spec: async () => { throw Error('no'); } } });
    t.s.say('/work 1');
    await vi.waitFor(() => { expect(t.rows().map((r) => r.say)).toEqual(['The best one stays on top.', 'On a phone you scroll to the last two.']); }, { timeout: 30_000 });
    t.s.close();
  });

  it('holds back “done” while a promise is still being read', async () => {
    let finish = (_: Point[]) => {};
    const t = start({ compare: () => new Promise((r) => { finish = r; }) });
    t.s.say('/work 1');
    await yes(t);
    await vi.waitFor(() => { expect(t.s.view().promised?.now).toBe('reading'); }, { timeout: 30_000 });
    expect(t.s.view().question?.choices).toEqual([]);
    finish([]);
    await vi.waitFor(() => { expect(t.s.view().promised?.now).toBeUndefined(); });
    expect(t.rows().every((r) => r.stage === 'built')).toBe(true);
    t.s.close();
  });

  it('promises nothing in a spike', () => {
    const t = start();
    t.s.info.spike = { question: 'q' };
    t.s.info.promises = { from: 'x', list: two };
    expect(t.s.view().promised).toBeUndefined();
    expect(empty().items).toEqual([]);
    t.s.close();
  });
  it('keeps the file out of the words the person said', () => { expect(withoutPointed(withMissed('Put it in', '/x/missed-1.json'))).toBe('Put it in'); });
});

describe('reading the code while the rest is being looked up', () => {
  const begin = (over: Partial<Tools>) => {
    const s = new Session({ id: 's', project: '/p', title: 'REQUEST', state: 'quiet', stages: [], updated: 1, changes: [{ topic: 'x', areas: [], tree: 'abc', code: 'a', base: 'base', map: [] }] },
      { history: async () => [], changed: () => {}, query: practice(0), signIn: practiceSignIn, weigh: async () => null, ...over });
    const inside = s as unknown as { t: ReturnType<typeof empty>; handed: boolean; closing: unknown; handover: { judge(): Promise<void> } };
    inside.t = { ...inside.t, stages: ['plan', 'build'], topics: ['x'] };
    inside.handed = true;
    inside.closing = { kind: 'reply', id: 'q', title: 'OK?', choices: [{ key: 'done', label: 'Done' }] };
    return { s, inside };
  };
  it('starts without the promises, once, and only the yes waits for what the change reaches', async () => {
    let found!: () => void, reached!: () => void;
    const facts = vi.fn(async () => [{ does: 'It shows five', where: 'a.ts:1' }]);
    const compare = vi.fn<NonNullable<Tools['compare']>>(async () => []);
    const { s, inside } = begin({
      facts, compare,
      promises: { spec: async () => '', read: () => new Promise((done) => { found = () => done(two); }) },
      reach: { of: () => new Promise((done) => { reached = () => done({ hosts: [], data: [], rules: [] }); }), loose: async () => [], type: async () => {}, yes: () => {} },
    });
    void inside.handover.judge();
    await vi.waitFor(() => { expect(facts).toHaveBeenCalledTimes(1); expect(found).toBeDefined(); });
    void inside.handover.judge(); // a second look at the same code
    await new Promise((r) => setTimeout(r, 20));
    expect(compare).not.toHaveBeenCalled();
    found();
    await vi.waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    expect(compare.mock.calls[0]![3]).toHaveLength(2);
    expect(compare.mock.calls[0]![4]).toEqual([{ does: 'It shows five', where: 'a.ts:1' }]);
    await vi.waitFor(() => expect(s.info.intent).toBeDefined());
    expect(s.question?.choices).toHaveLength(0);
    expect(s.info.reading).toBe(true); // closed now, it is looked at again
    reached();
    await vi.waitFor(() => expect(s.question?.choices).toHaveLength(1));
    expect(s.info.reading).toBeUndefined();
    expect(facts).toHaveBeenCalledTimes(1);
  });
  it('reads again at the next hand-over when that first reading failed', async () => {
    let found!: () => void;
    const facts = vi.fn(async () => [{ does: 'It shows five', where: 'a.ts:1' }]).mockRejectedValueOnce(Error('offline'));
    const compare = vi.fn<NonNullable<Tools['compare']>>(async () => []);
    const { inside } = begin({ facts, compare, promises: { spec: async () => '', read: () => new Promise((done) => { found = () => done(two); }) } });
    const first = inside.handover.judge(), { closing } = inside;
    await vi.waitFor(() => { expect(facts).toHaveBeenCalledTimes(1); expect(found).toBeDefined(); });
    inside.closing = null; // the person said something in between
    found();
    await first;
    expect(compare).not.toHaveBeenCalled();
    inside.closing = closing;
    await inside.handover.judge();
    await vi.waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    expect(facts).toHaveBeenCalledTimes(2);
  });
  it('gives each change its own reading, also when they changed places', async () => {
    let found!: () => void;
    const compare = vi.fn<NonNullable<Tools['compare']>>(async () => []);
    const { s, inside } = begin({ compare, facts: async (_p, c) => [{ does: c.topic, where: '' }], promises: { spec: async () => '', read: () => new Promise((done) => { found = () => done(two); }) } });
    s.info.changes = ['x', 'y'].map((topic) => ({ topic, areas: [], tree: topic, code: topic, base: 'base', map: [] }));
    void inside.handover.judge();
    await vi.waitFor(() => expect(found).toBeDefined());
    s.info.changes = s.info.changes.toReversed();
    found();
    await vi.waitFor(() => expect(compare).toHaveBeenCalledTimes(2));
    for (const [, c, , , known] of compare.mock.calls) expect(known).toEqual([{ does: c.topic, where: '' }]);
  });
  it('says that nobody could compare when that first reading fails, and leaves nothing to do again', async () => {
    const compare = vi.fn<NonNullable<Tools['compare']>>(async () => []);
    let reached!: () => void;
    const { s, inside } = begin({ compare, facts: async () => { throw Error('no plan left'); }, reach: { of: () => new Promise((done) => { reached = () => done({ hosts: [], data: [], rules: [] }); }), loose: async () => [], type: async () => {}, yes: () => {} } });
    await inside.handover.judge();
    await vi.waitFor(() => expect(s.view().items.find((i) => i.kind === 'intent')).toMatchObject({ state: 'failed' }));
    expect(compare).not.toHaveBeenCalled();
    expect(s.info.reading).toBe(true);
    reached();
    await vi.waitFor(() => expect(s.info.reading).toBeUndefined());
  });
});

it('believes that a wish stands in the plan only by words that are really there', () => {
  const plan = 'Maren gets nothing. The water comes in, she pushes her bowl away, gets up and walks out into the dark.';
  const wishes = [{ id: 'p1', say: 'The lamp burns oil', point: 'x' }, { id: 'p2', say: 'They push the bowl away and walk out', asked: true as const }, { id: 'p3', say: 'It snows', asked: true as const }, { id: 'p4', say: 'A dog barks', asked: true as const }];
  const out = { points: [{ wish: 1, words: '“she pushes her bowl away, gets up and  walks out”' }, { wish: 2, words: 'Snow falls all evening' }, { wish: 3, words: 'dark' }, { wish: 9, words: 'The water comes in' }] };
  expect(withFound(wishes, out, plan).map((p) => [p.id, p.asked])).toEqual([['p1', undefined], ['p2', undefined], ['p3', true], ['p4', true]]);
  expect(withFound(wishes, null, plan)).toEqual(wishes);
  // a sentence that says it won't come is no proof that it does
  const only = (line: string, said: string) => withFound([wishes[1]!], { points: [{ wish: 1, words: said }] }, line)[0]!.asked;
  expect(only('We will not build a share button now.', 'build a share button')).toBe(true);
  expect(only('A guest can edit nothing. The owner can change dishes.', 'The owner can change dishes.')).toBeUndefined();
  expect(only('You push the bowl. Then you walk out.', 'You push the bowl. Then you walk out.')).toBeUndefined();
});
