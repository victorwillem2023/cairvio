import { Socket } from 'node:net';
import { filesAt } from '../src/engine/shape';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
import { growOf, reached, readPlan, twinOf, weighed } from '../src/engine/grow';
import { paceOf, readPace } from '../src/engine/pace';
import { practice, practiceKit, practiceProject, practiceSignIn } from '../src/engine/practice';
import { Session, type Tools } from '../src/engine/session';
import { tidiedIn, tidyFirst, verdict, worseIn } from '../src/engine/verdict';
import { lightsOf } from '../src/shared/lights';
import type { Changes, Effect, Pace, VerdictLine } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });

const score = (name: string, off = 15) => `export function ${name}(route: { km: number; climb: number; quiet: number; shade: number }) {
  let total = 100;
  if (route.km > 40) total -= (route.km - 40) * 0.5;
  if (route.climb > 300) total -= (route.climb - 300) / 20;
  if (route.quiet < 0.5) total -= ${off};
  if (route.shade > 0.7) total += 5;
  const rounded = Math.round(total * 10) / 10;
  if (rounded < 0) return 0;
  if (rounded > 100) return 100;
  const steps = [1, 2, 5];
  return steps.reduce((sum, step) => sum + step, rounded);
}
`;
const lines = (n: number) => Array.from({ length: n }, (_, i) => `export const a${i} = work(${i});`).join('\n');

/** A project with one commit, and what a change makes of it. */
function change(before: Record<string, string>, after: Record<string, string>) {
  const project = mkdtempSync(join(tmpdir(), 'cairvio-grow-'));
  const git = (...a: string[]) => execFileSync('git', a, { cwd: project, encoding: 'utf8' }).trim();
  const put = (files: Record<string, string>) => { for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(project, f)), { recursive: true }); writeFileSync(join(project, f), text); } git('add', '-A'); };
  git('init', '-q', '-b', 'main'); git('config', 'user.name', 't'); git('config', 'user.email', 't@t.t');
  put(before); git('commit', '-qm', 'first');
  const base = git('rev-parse', 'HEAD');
  put(after);
  const tree = git('write-tree');
  return { project, base, tree, commit: () => git('commit', '-qm', 'second') };
}
const grown = (before: Record<string, string>, after: Record<string, string>) => { const c = change(before, after); return growOf(c.project, c, {}); };

describe('ready to grow', () => {
  it('sees code and rules that were there already, and names both places', async () => {
    const grow = await grown({ 'src/score.ts': `export const STEP_BACK = [0, 0.04, 0.1];\n${score('scoreRoute')}` }, { 'src/loop.ts': `export const BACK = [0, 0.04, 0.1];\n${score('scoreLoop', 25)}` });
    expect(grow.again).toMatchObject([{ kind: 'code', name: 'scoreLoop', like: 'scoreRoute' }, { kind: 'rule', name: 'BACK', like: 'STEP_BACK' }]);
  });

  it('leaves code alone that says why it stays apart, and what a change only moved past', async () => {
    const was = { 'src/score.ts': score('scoreRoute'), 'src/loop.ts': score('scoreLoop', 25) };
    expect((await grown(was, { 'src/loop.ts': `// one line above it\n${score('scoreLoop', 25)}` })).again).toEqual([]);
    expect((await grown({ 'src/score.ts': score('scoreRoute') }, { 'src/loop.ts': `// own home: loops are scored by another club\n${score('scoreLoop', 25)}` })).again).toEqual([]);
  });

  it('counts a file only when it went over the most, or a big one grew more than Cairvio lets it', async () => {
    const most = 240; // 60% of 400 lines, of lines that do work
    expect((await grown({ 'src/a.ts': lines(200) }, { 'src/a.ts': lines(most) })).big).toEqual([]);
    expect((await grown({ 'src/a.ts': lines(200) }, { 'src/a.ts': lines(most + 1) })).big).toMatchObject([{ lines: most + 1, most }]);
    expect((await grown({ 'src/a.ts': lines(300) }, { 'src/a.ts': lines(305) })).big).toEqual([]);
    expect((await grown({ 'src/a.ts': lines(300) }, { 'src/a.ts': lines(306) })).big).toMatchObject([{ was: 300, lines: 306 }]);
    expect((await grown({ 'cairvio.json': '{"size":{"maxLines":100}}', 'src/a.ts': lines(50) }, { 'src/a.ts': lines(61) })).big).toMatchObject([{ most: 60 }]);
  });

  it('names a new package', async () => {
    expect((await grown({ 'package.json': '{"dependencies":{"a":"1"}}' }, { 'package.json': '{"dependencies":{"a":"1","zod":"4"}}' })).packages).toEqual(['zod']);
  });

  it('finds the two pieces on main that do one job', async () => {
    const c = change({ 'src/score.ts': score('scoreRoute'), 'src/loop.ts': score('scoreLoop', 25) }, { 'src/x.ts': 'export const x = 1;\n' });
    const [twin, ...more] = await twinOf(c.project);
    expect(more).toEqual([]);
    expect(twin).toMatchObject({ do: 'one-home', spots: expect.arrayContaining(['src/score.ts:1 scoreRoute', 'src/loop.ts:1 scoreLoop']) });
    expect(await twinOf(change({ 'src/a.ts': score('one') }, { 'src/b.ts': score('two', 3) }).project)).toEqual([]);
  });
});

// printed by `cairvio verify --plan --json`, 6.3.0, shortened to what is read
const PLAN = (more: object) => JSON.stringify({ phase: 'production', required: [{ id: 'gate' }, { id: 'check:page weight' }, { id: 'check:speed' }, { id: 'check:starts' }], reusable: { mode: 'none', note: 'no tests reached by this change' },
  questions: ['No existing test reaches these code files: name the user-visible failure and choose the smallest lasting check if the risk persists.', 'Does this change alter a user journey/interaction or only visual layout/copy?'], ...more }, null, 2);

describe('the proof Cairvio asks for', () => {
  it('reads which proof is missing and what has to be timed', () => {
    expect(readPlan(PLAN({}))).toEqual({ untested: true, early: false, timed: ['page weight', 'speed'] });
    expect(readPlan(PLAN({ phase: 'prototype', required: [], questions: [] }))).toEqual({ untested: false, early: true, timed: [] });
    expect(readPlan('Cairvio: something went wrong')).toBeNull();
    expect(readPlan('')).toBeNull();
  });
  it('knows a test that stands somewhere else, or has another ending, than the settings say', async () => {
    const code = { 'src/time.mjs': 'export const said = (n) => `${n} seconds`;\n' }, after = { 'src/time.mjs': 'export const said = (n) => `${n} s`;\n' };
    const ran = async (more: Record<string, string>) => { const c = change({ ...code, ...more }, after); return reached(c.project, { tree: c.tree, areas: [{ name: 'Time', files: [{ path: 'src/time.mjs', kind: 'changed' }] }] } as unknown as Changes); };
    for (const at of ['tests/time.test.mjs', 'test/time.js', 'src/time.spec.js', 'src/__tests__/time.jsx', 'time.test.cjs']) {
      expect(await ran({ [at]: `import { said } from '${at.startsWith('src/__') ? '..' : at.startsWith('src/') ? '.' : at.includes('/') ? '../src' : './src'}/time.mjs';\nsaid(1);\n` }), at).toBe(true);
    }
    expect(await ran({ 'src/list.mjs': "import { said } from './time.mjs';\nsaid(1);\n", 'test/other.test.mjs': 'export {};\n' })).toBe(false);
  });
  it('counts no test that only changed itself', async () => {
    const reach = (files: Record<string, string>, more: Record<string, string> = {}) => { const c = change({ 'README.md': 'x', ...more }, files); return reached(c.project, { tree: c.tree, areas: [{ name: 'A', files: Object.keys(files).map((path) => ({ path, kind: 'changed' })) }] } as unknown as Changes); };
    const code = { 'src/time.mjs': 'export const said = 1;\n' }, uses = (at: string) => `import { x } from '${at}';\nx;\n`;
    expect(await reach({ ...code, 'test/other.test.mjs': 'export {};\n' })).toBe(false);
    expect(await reach({ ...code, 'tests/helpers/make.mjs': 'export const x = 1;\n' }, { 'tests/other.test.mjs': uses('./helpers/make.mjs') })).toBe(false);
    expect(await reach({ ...code, 'src/test-utils.mjs': 'export const x = 1;\n' }, { 'src/other.test.mjs': uses('./test-utils.mjs') })).toBe(false);
    expect(await reach({ ...code, 'test/other.test.mjs': 'export {};\n', 'test/time.test.mjs': "import '../src/time.mjs';\n" })).toBe(true);
    // with only tests changed there is no code that misses one
    expect(await reach({ 'test/other.js': 'export {};\n', 'README.md': 'y' })).toBe(true);
    expect(await reach({ 'test/other.js': 'export {};\n', 'src/a.py': 'x = 1\n' })).toBe(false);
  });
});

const SLOW = `speed (index): first screen 232 ms, usable 1.9 s, a tap answered 32 ms (a slow phone on slow 4G)
  slower than before: usable 1.9 s (was 359 ms, allowed up to 599 ms)
  Load the heavy part after the first screen (import()), show the screen before its data, or make the tap do less before it answers; a slower page that is worth it: npm run speed -- --update, with the owner's yes and why.`;

describe('how fast the pages are', () => {
  it('reads what the two checks print', () => {
    expect(readPace('page weight (index): 221 KB of 250 KB (compressed)', 'speed (index): first screen 204 ms, usable 359 ms (a slow phone on slow 4G)')).toEqual({ worse: [], pages: [{ name: 'index', kb: 221, most: 250, first: '204 ms', usable: '359 ms', compared: true }] });
    expect(readPace('', SLOW)?.worse).toEqual([{ say: 'Slower on a slow phone: usable after 1.9 s, was 359 ms', where: ['index'] }]);
    expect(readPace('page weight (index): 221 KB, the budget is 100 KB (compressed). The biggest: dist/assets/app.js 221 KB.\nLoad the heavy part only where it is used', '')?.worse).toEqual([{ say: 'Too heavy to open: 221 KB, and the most is 100 KB', where: ['index'] }]);
    expect(readPace('page weight (index): 300 KB, heavier than the baseline allows (270 KB, room up to 283.5 KB; the budget is 250 KB, compressed). The biggest: dist/assets/app.js 300 KB.', '')?.worse).toMatchObject([{ say: 'Heavier to open: 270 KB to 300 KB' }]);
    // over the budget as it was before: known, and not worse
    expect(readPace('page weight (index): 300 KB (compressed), over the budget of 250 KB as it was before (the baseline: 290 KB, with room up to 304.5 KB). Heavier than that fails. The biggest: dist/assets/app.js 300 KB.', '')).toEqual({ worse: [], pages: [{ name: 'index', kb: 300 }] });
    expect(readPace('', 'speed walk book: 2 steps, each on slow 4G with a slowed phone and on fast 4G\n  open the app: 900 ms on slow 4G, 300 ms on fast 4G (was 880 ms, 290 ms)\n  pick a route: 2.4 s on slow 4G, 700 ms on fast 4G (was 1.1 s, 600 ms) SLOWER\n  slower than before: pick a route. Load what the step does not need later')?.worse)
      .toEqual([{ say: 'A step got slower on a slow phone: 2.4 s, was 1.1 s', where: ['pick a route'] }]);
  });

  it('claims nothing that was not compared or not measured', () => {
    for (const end of ['; not judged yet: no baseline for it (cairvio speed in the main folder takes one)', '; on another computer than the baseline\'s (Intel(R) Xeon(R) Processor @ 2.10GHz x9): shown, not judged']) {
      const pace = readPace('', `speed (index): first screen 208 ms, usable 1.9 s (a slow phone on slow 4G)${end}`)!;
      expect(pace.pages).toEqual([{ name: 'index', first: '208 ms', usable: '1.9 s' }]);
      expect(light(pace)).toMatchObject({ tone: 'note', say: 'Usable after 1.9 s on a slow phone', more: 'Nothing to compare it with yet' });
    }
    for (const none of ['page weight: no budget ("performance.maxKb" in the config)', 'page weight: no build script, nothing to weigh', 'page weight: no web pages (project.surfaces: package)', 'page weight: the build failed\nx']) expect(readPace(none, 'speed: not timed: no headless browser here (x)')).toBeNull();
  });

  it('builds once, and stops when the work goes on', async () => {
    const asked: string[] = [];
    const ask = async (_f: string, args: string[]) => { asked.push(args.join(' ')); return 'page weight (index): 1 KB of 250 KB (compressed)'; };
    await paceOf('.', ['page weight', 'speed'], ask, () => true);
    expect(asked).toEqual(['perfbudget', 'speed --no-build']);
    asked.length = 0;
    await paceOf('.', ['page weight', 'speed'], ask, () => false);
    expect(asked).toEqual(['perfbudget']);
  });
});

const plain: Effect = { topic: 't', code: 'c', result: 'same', moved: [], links: [], parts: [], usedBy: [], grow: { again: [], big: [], packages: [] } };
const known = (effects: Effect[], timing = false) => ({ checks: [{ name: 'tests', label: 'Tests', state: 'ok' as const }], passed: true, fresh: true, effects, measuring: false, timing, tidied: false });
const light = (pace: Pace) => verdict(known([{ ...plain, pace }])).lines.find((l) => l.id === 'fast');

describe('the lights', () => {
  it('stand for a measurement, and for nothing else', () => {
    const { grow: _none, ...bare } = plain;
    expect(verdict(known([bare])).lines.map((l) => l.id)).toEqual(['checks', 'shape']);
    expect(verdict(known([plain])).lines.map((l) => l.id)).toEqual(['checks', 'shape', 'grow']);
    expect(verdict(known([plain], true))).toMatchObject({ state: 'busy' });
    expect(light(readPace('', SLOW)!)).toMatchObject({ tone: 'look' });
    expect(verdict(known([{ ...plain, proof: { untested: true, early: true, timed: [] } }])).lines.at(-1)).toMatchObject({ id: 'tests', tone: 'note' });
  });

  it('never stand in a row longer than seven, and hide nothing by sharing one', () => {
    const all = (['asked', 'checks', 'shape', 'grow', 'fast', 'tests', 'review', 'second'] as const).map((id): VerdictLine => ({ id, tone: id === 'second' ? 'look' : 'good', say: id }));
    const row = lightsOf(all);
    expect(row).toHaveLength(7);
    expect(row.find((l) => l.id === 'review')).toMatchObject({ tone: 'look', lines: [{ id: 'review' }, { id: 'second' }] });
    expect(row.flatMap((l) => l.lines)).toHaveLength(all.length);
    expect(lightsOf(all.slice(0, 7))).toHaveLength(7);
    expect(lightsOf([...all, { id: 'asked', tone: 'good', say: 'one more' }])).toHaveLength(7);
  });
});

describe('what goes back to the agent', () => {
  const bad: Effect = { ...plain, grow: { again: [{ kind: 'code', name: 'scoreLoop', like: 'scoreRoute', where: ['Loop', 'Score'], at: ['src/loop (new).ts:1', 'src/say "yes".ts:1'] }], big: [{ file: 'List', at: 'src/list.ts', lines: 251, most: 240 }], packages: [] }, proof: { untested: true, early: true, timed: [] }, pace: readPace('', SLOW)! };
  it('names all that got worse and the missing proof, and is known again in a saved session', () => {
    const text = tidyFirst([bad]);
    expect(worseIn([bad])).toEqual(['Almost the same code twice: scoreLoop and scoreRoute', 'A file got too big: 251 lines, and the most is 240', 'Slower on a slow phone: usable after 1.9 s, was 359 ms', 'No test runs the code you changed']);
    expect(tidiedIn(text)).toEqual(worseIn([bad]));
    expect(text).toContain('"src/say \\"yes\\".ts:1"');
    expect(text).toContain('own home');
  });

  it('sends work back for a missing test alone only after the prototype', () => {
    const only = (early: boolean): Effect[] => [{ ...plain, proof: { untested: true, early, timed: [] } }];
    expect(worseIn(only(true))).toEqual([]);
    expect(worseIn(only(false))).toEqual(['No test runs the code you changed']);
  });

  it('times the pages beside the hand-over, and sends slow ones back once', async () => {
    const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-test-')), 'P'));
    const sent: SDKUserMessage[] = [], real = practice(0), ask = practiceKit(0);
    let release = () => undefined as void, timed = 0;
    const tools: Tools = {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, asks: () => false,
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      weigh: (p, c) => weighed(p, c, p, ask),
      pace: async () => { timed++; await new Promise<void>((r) => { release = r; }); return readPace('', SLOW); },
    };
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, tools);
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(kind); }, { timeout: 30_000, interval: 10 });
    s.say('/work 1');
    await until('reply'); await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
    const own = () => sent.filter((m) => tidiedIn(String(m.message.content)));
    const fast = () => s.view().verdict?.lines.find((l) => l.id === 'fast');
    await vi.waitFor(() => expect(fast()).toMatchObject({ tone: 'busy' }), { timeout: 30_000 });
    // the hand-over is there already, and nothing went back yet
    expect(own()).toHaveLength(0);
    release();
    await vi.waitFor(() => expect(own()).toHaveLength(1), { timeout: 30_000 });
    expect(own()[0]!.origin).toBeUndefined();
    // the same slow page again stays with the person
    await vi.waitFor(() => { release(); expect(fast()).toMatchObject({ tone: 'look' }); }, { timeout: 30_000 });
    expect(own()).toHaveLength(1);
    expect(timed).toBeGreaterThan(0);
    s.close();
  });

  it('never wakes the agent again for what is still being timed when its project is thrown away', async () => {
    const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-test-')), 'P'));
    const sent: SDKUserMessage[] = [], real = practice(0), ask = practiceKit(0);
    let release = () => undefined as void, ended = 0;
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, asks: () => false,
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      weigh: (p, c) => weighed(p, c, p, ask),
      pace: async () => { await new Promise<void>((r) => { release = r; }); ended++; return readPace('', SLOW); },
    });
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(kind); }, { timeout: 30_000, interval: 10 });
    s.say('/work 1');
    await until('reply'); await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
    await vi.waitFor(() => expect(s.view().verdict?.lines.find((l) => l.id === 'fast')).toMatchObject({ tone: 'busy' }), { timeout: 30_000 });
    const before = sent.length;
    s.leave();
    release();
    await vi.waitFor(() => expect(ended).toBe(1));
    await new Promise((done) => setTimeout(done, 400));
    expect(sent).toHaveLength(before);
  });
});

it('reads the text of a file once, however many versions and questions it is in', async () => {
  const { project, commit } = change({ a: 'one', b: 'one', c: 'two' }, { c: 'new' });
  const ends = vi.spyOn(Socket.prototype, 'end');
  const texts = async (want = '') => [...(await filesAt(project, 'HEAD^{tree}', (p) => p.startsWith(want))).values()];
  try {
    expect(await texts('a')).toEqual(['one']);
    expect(await Promise.all([texts(), texts('c')])).toEqual([['one', 'one', 'two'], ['two']]);
    commit();
    expect(await texts()).toEqual(['one', 'one', 'new']);
    const asked = ends.mock.calls.flatMap(([input]) => (typeof input === 'string' ? input.trim().split('\n').filter((l) => /^[\da-f]{40}$/.test(l)) : []));
    expect(asked).toHaveLength(3);
    expect(new Set(asked).size).toBe(3);
  } finally { ends.mockRestore(); }
});
