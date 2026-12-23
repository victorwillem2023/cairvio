import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { again, fromPlan, MEANT_RAN, outcome, ranLine, runnable, settled, toCases, withRan, withRuns } from '../src/engine/behave';
import { readChanges } from '../src/engine/changes';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { replay, sweep, type Pair } from '../src/engine/replay';
import { Session, type Tools } from '../src/engine/session';
import type { Changes, Example, PromiseView, Ran } from '../src/shared/types';

const AGREED = 'I’d show five in a city, and keep three everywhere else. Long starts above 25 km.';
const raw = (more = {}) => ({ input: 'Bruges', file: 'src/a.ts', function: 'pick', args: '[1]', look: '', of: '', limit: '', promise: 1, same: false, expect: '5', agreed: 'five in a city', ...more });
const cases = (...all: unknown[]) => toCases({ points: all }, ['src/a.ts', 'src/a.test.ts', 'src/b.tsx'], [{ id: 'p1', say: 'Five' }], AGREED, 't');

describe('the examples a reader picks', () => {
  it('keeps what can run, with the promise it is about', () => { expect(cases(raw())).toEqual([{ input: 'Bruges', topic: 't', file: 'src/a.ts', fn: 'pick', args: '[1]', promise: 'p1', expect: { value: 5, agreed: 'five in a city' } }]); });
  it.each([{ file: 'src/a.test.ts' }, { file: 'src/b.tsx' }, { file: '../x.ts' }, { function: 'a.b' }, { function: 'x(1)' }, { args: '{}' }, { args: 'nope' }, { input: '' }])('drops %o', (more) => { expect(cases(raw(more))).toEqual([]); });
  it('takes each once and at most six', () => {
    expect(cases(raw(), raw())).toHaveLength(1);
    expect(cases(...Array.from({ length: 9 }, (_, i) => raw({ args: `[${i}]` })))).toHaveLength(6);
  });
  it('expects only what somebody said', () => {
    expect(fromPlan(5, 'five in a city', AGREED)).toBe(true);
    expect(fromPlan(4, 'five in a city', AGREED)).toBe(false);
    expect(fromPlan(5, 'a city gets five routes', AGREED)).toBe(false);
    expect(fromPlan(25, 'above 25 km', AGREED)).toBe(true);
    expect(fromPlan('Long', 'Long starts above 25 km', AGREED)).toBe(true);
    // a yes or a no in a quote would be the reader's own guess
    expect(fromPlan(true, 'above 25 km', AGREED)).toBe(false);
    expect(cases(raw({ expect: '4' }))[0]!.expect).toBeUndefined();
    expect(cases(raw({ same: true }))[0]).toEqual({ input: 'Bruges', topic: 't', file: 'src/a.ts', fn: 'pick', args: '[1]', same: true });
  });
  it('keeps the words that ask for a change only when somebody said them', () => {
    const more = { expect: '', agreed: '' };
    expect(cases(raw({ ...more, asked: 'five in a city' }))[0]).toMatchObject({ asked: 'five in a city' });
    expect(cases(raw({ ...more, asked: 'minutes as well' }))[0]!.asked).toBeUndefined();
    expect(cases(raw({ ...more, asked: 'five in a city', same: true }))[0]!.asked).toBeUndefined();
  });
  it('says what it can’t run', () => {
    const c = (...paths: string[]) => [{ areas: [{ files: paths.map((path) => ({ path, kind: 'changed' })) }] }] as unknown as Changes[];
    expect(runnable(c('src/a.ts', 'src/b.py'))).toBe('yes');
    expect(runnable(c('app/main.py'))).toBe('language');
    expect(runnable(c('src/b.tsx'))).toBe('screens');
    expect(runnable(c('docs/a.md', 'tests/a.test.ts', 'src/a.css'))).toBeNull();
  });
});

const e: Example = { input: 'x', topic: 't', file: 'a.ts', fn: 'f', args: '[]' };
const gave = (value: unknown, more = {}) => ({ state: 'gave' as const, whole: JSON.stringify([value]), value, ...more });
const is = (before: Pair['before'], after: Pair['after'], more: Partial<Example> = {}) => outcome({ ...e, ...more }, { before, after });

describe('what two runs say', () => {
  const stuck = { state: 'stuck' as const, why: 'It needs the internet' }, five = { expect: { value: 5, agreed: 'five' } };
  it('knows the five outcomes', () => {
    expect(is(gave(3), gave(5), { ...five, of: 'routes' })).toEqual({ is: 'agreed', before: { say: '3 routes', count: 3 }, after: { say: '5 routes', count: 5 } });
    expect(is(gave(3), gave(4), five).is).toBe('else');
    expect(is(gave(3), gave(3)).is).toBe('same');
    expect(is(gave(3), gave(4), { same: true }).is).toBe('also');
    expect(is(stuck, gave(5), five)).toEqual({ is: 'unknown', why: 'It needs the internet, in the old code' });
  });
  it('keeps a change that was asked for apart from one that wasn’t, and says neither when it isn’t known', () => {
    const was = gave('61 seconds'), now = gave('1:01 minutes'), asked = 'show minutes as well', both = { before: { say: '61 seconds' }, after: { say: '1:01 minutes' } };
    expect(is(was, now, { asked })).toMatchObject({ is: 'changed', asked, ...both });
    expect(is(was, now)).toMatchObject({ is: 'changed', ...both });
    expect(is(was, now).asked).toBeUndefined();
    expect(is(was, now, { same: true })).toMatchObject({ is: 'also', ...both });
    expect(is(was, { state: 'threw', why: 'a' }, { same: true }).is).toBe('also');
    // the words are about the count, and the price is what changed
    const price = is(gave({ count: 3, price: 1 }, { part: 3 }), gave({ count: 3, price: 2 }, { part: 3 }), { look: 'count', asked: 'five of them' });
    expect(price).toMatchObject({ is: 'changed', after: { say: 'price: 2' } });
    expect(price.asked).toBeUndefined();
  });
  it('is never sure about what it can’t compare', () => {
    expect(is(gave({ $: 'nothing' }, { empty: true }), gave({ $: 'nothing' }, { empty: true })).is).toBe('unknown');
    expect(is(gave([1], { vague: true }), gave([1], { vague: true })).is).toBe('unknown');
    expect(is({ state: 'threw', why: 'a' }, { state: 'threw', why: 'a' }).is).toBe('unknown');
    expect(is(gave(1), { state: 'absent' }).is).toBe('unknown');
    expect(is({ state: 'absent' }, gave(5)).is).toBe('unknown');
    expect(is({ state: 'absent' }, gave(5), five).is).toBe('agreed');
    expect(is(gave(5), { state: 'threw', why: 'a' }).is).toBe('changed');
  });
  it('shows the first thing that differs', () => {
    expect(is(gave([{ topSpeed: 20, name: 'a' }]), gave([{ topSpeed: 30, name: 'a' }]))).toMatchObject({ is: 'changed', before: { say: '1. top speed: 20' }, after: { say: '1. top speed: 30' } });
    expect(is(gave([1, 2], { part: 2 }), gave([1, 3], { part: 2 }), { look: 'length' })).toMatchObject({ is: 'changed', before: { say: '2.: 2' }, after: { say: '2.: 3' } });
  });
  it('says when more changed than what was agreed', () => {
    const count = { look: 'count', expect: { value: 5, agreed: 'five' } };
    const both = (was: { count: number; price: number }, now: { count: number; price: number }) => is(gave(was, { part: was.count }), gave(now, { part: now.count }), count);
    expect(both({ count: 5, price: 10 }, { count: 5, price: 0 })).toMatchObject({ is: 'changed', before: { say: 'price: 10' }, after: { say: 'price: 0' } });
    const more = both({ count: 3, price: 10 }, { count: 5, price: 0 });
    expect(more).toMatchObject({ is: 'agreed', why: 'Something else in the result changed too' });
    expect(ranLine([{ ...e, ran: more }])!.tone).toBe('note');
    expect(both({ count: 3, price: 10 }, { count: 5, price: 10 }).why).toBeUndefined();
    expect(is(gave([1, 2, 3], { part: 3 }), gave([1, 2, 3, 4, 5], { part: 5 }), { ...count, look: 'length' })).toMatchObject({ is: 'agreed' });
  });
  it('never shows two results that look alike as a change', () => {
    expect(is(gave({ $: 'set', in: [1, 2] }), gave({ $: 'set', in: [1, 3] }))).toMatchObject({ is: 'changed', before: { say: '2.: 2' }, after: { say: '2.: 3' } });
    const long = 'a'.repeat(100);
    expect(is(gave(`${long}x`), gave(`${long}y`)).after!.say).toBe(`…${'a'.repeat(15)}y`);
    expect(is(gave({ $: '…' }, { whole: 'one' }), gave({ $: '…' }, { whole: 'two' }))).toMatchObject({ is: 'unknown' });
  });
  it('keeps a yes as long as it gives the same', () => {
    const [first] = settled([e], [{ before: gave(1), after: gave(2) }]);
    const kept = [{ ...first!, choice: 'keep' as const }];
    expect(settled([e], [{ before: gave(1), after: gave(2) }], kept)[0]!.choice).toBe('keep');
    expect(settled([e], [{ before: gave(1), after: gave(3) }], kept)[0]!.choice).toBeUndefined();
    const lists = (now: unknown[]) => [{ before: gave([1]), after: gave(now) }];
    const two = [{ ...settled([e], lists([1, 2]))[0]!, choice: 'keep' as const }];
    expect(settled([e], lists([1, 2]), two)[0]!.choice).toBe('keep');
    expect(settled([e], lists([8, 9]), two)[0]!.choice).toBeUndefined();
    expect(again({ key: 'k', plan: '', list: kept })).toBeNull();
    expect(again({ key: 'k', plan: '', list: [{ ...first!, choice: 'undo' }] })).toHaveLength(1);
  });
});

describe('what it means for the rest', () => {
  const ran = (x: Ran['is'], more: Partial<Example> = {}): Example => ({ ...e, ran: { is: x, before: { say: 'a' }, after: { say: 'b' } }, ...more });
  it('never turns green with something unchecked', () => {
    expect(ranLine([ran('agreed'), ran('unknown')])).toMatchObject({ tone: 'note', more: '1 of 2 couldn’t be checked' });
    expect(ranLine([ran('agreed'), ran('same')])!.tone).toBe('good');
    expect(ranLine([ran('also')])!.tone).toBe('look');
    expect(ranLine([ran('also', { choice: 'keep' })])!.tone).toBe('good');
    expect(withRan({ state: 'good', look: 0, lines: [] }, 'busy').state).toBe('busy');
    expect(withRan({ state: 'good', look: 0, lines: [] }, { key: '', plan: '', list: [], cannot: 'language' }).lines).toEqual([]);
  });
  it('raises no alarm over what was asked for, and still says that it changed', () => {
    const asked = { ...e, ran: { ...ran('changed').ran!, asked: 'minutes' } };
    expect(ranLine([ran('agreed'), asked])).toMatchObject({ tone: 'note', say: expect.stringContaining('What you asked for changed') as string });
    expect(ranLine([asked, ran('changed')])).toMatchObject({ tone: 'look', say: 'Something changed. See if that is what you want' });
    expect(ranLine([asked, ran('changed'), ran('also')])!.say).toBe('Something changed that you never asked for');
    expect(ranLine([{ ...asked, choice: 'keep' }])!.tone).toBe('good');
  });
  it('proves a promise, or asks to look at it', () => {
    const view: PromiseView = { rows: [{ id: 'p1', say: 'Five', stage: 'built', proof: [], says: 'x' }], open: true };
    expect(withRuns(view, [ran('agreed', { promise: 'p1' })])).toMatchObject({ open: false, rows: [{ stage: 'proven', proof: [{ by: 'ran', after: 'b' }] }] });
    expect(withRuns(view, [ran('agreed', { promise: 'p1' }), ran('else', { promise: 'p1' })])!.rows[0]!.stage).toBe('look');
    expect(withRuns(view, [ran('unknown', { promise: 'p1' })])!.rows[0]!.stage).toBe('built');
  });
});

describe('what the person does with a change they asked for', () => {
  it('goes back in words that fit, or stays', async () => {
    const top = mkdtempSync(join(tmpdir(), 'cairvio-test-')), project = practiceProject(join(top, 'P'));
    const sent: string[] = [], real = practice(0);
    const tools: Tools = {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, asks: () => false, notes: join(top, 'notes'),
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(String((m as SDKUserMessage).message.content)); yield m; } })(), ...(options ? { options } : {}) }),
      examples: { pick: async () => [{ ...e, asked: 'minutes' }, { ...e, args: '[1]' }], run: async (_p, _c, list) => list.map(() => ({ before: gave('a'), after: gave('b') })) },
    };
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, tools);
    const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(kind); }, { timeout: 30_000, interval: 10 });
    s.say('/work 1');
    await until('reply'); await s.answer(s.view().question!.id, ['yes']);
    await until('allow'); await s.answer(s.view().question!.id, ['yes']);
    const list = () => s.view().examples?.list ?? [];
    await vi.waitFor(() => expect(list().map((x) => x.ran?.is)).toEqual(['changed', 'changed']), { timeout: 30_000 });
    // without words that ask for it there is nothing it could have been meant as: that one is kept or undone
    s.decide(1, 'fix');
    expect(list()[1]!.choice).toBeUndefined();
    s.decide(1, 'keep');
    expect(list()[1]!.choice).toBe('keep');
    s.decide(0, 'fix');
    await vi.waitFor(() => expect(sent.some((m) => m.startsWith(MEANT_RAN))).toBe(true), { timeout: 30_000 });
    s.close();
    rmSync(top, { recursive: true, force: true, maxRetries: 3 });
  }, 60_000);
});

describe('really running it', () => {
  let dir = '';
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  const put = (files: Record<string, string>) => { for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); } };
  const c = { base: '', tree: '' };
  beforeAll(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-behave-')));
    process.env.CAIRVIO_TEST_SECRET = 'mine';
    put({
      'tsconfig.json': '{ // short names\n "compilerOptions": { "paths": { "@/*": ["./src/*"] }, } }',
      '.gitignore': 'node_modules', 'node_modules/sizes/package.json': '{ "name": "sizes", "version": "1.0.0", "main": "index.js" }', 'node_modules/sizes/index.js': 'module.exports.most = process.env.SIZES_MOST ?? 100;',
      'src/limit.ts': 'export const LIMIT: number = 25;',
      'src/a.ts': "import { most } from 'sizes';\nimport { LIMIT } from '@/limit';\nenum Size { Short = 'Short', Long = 'Long' }\nexport const size = (km: number): string => (km > LIMIT ? Size.Long : Size.Short);\nexport const top = () => most;\n",
      'src/odd.mjs': `import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import net from 'node:net';
import dgram from 'node:dgram';
import dns from 'node:dns';
import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
const quiet = (f) => { try { return f(); } catch { return 'fine'; } };
export const web = async () => { try { return await (await fetch('https://example.com')).text(); } catch { return 'fine'; } };
export const socket = () => quiet(() => { net.connect(80, '127.0.0.1'); return 'out'; });
export const write = () => quiet(() => writeFileSync('x.txt', 'x'));
export const outside = () => quiet(() => readFileSync(${JSON.stringify(join(tmpdir(), 'cairvio-no-such-file'))}, 'utf8'));
export const other = () => quiet(() => execSync('ls').toString());
export const secret = () => process.env.CAIRVIO_TEST_SECRET ?? 'none';
export const now = () => [Date.now(), new Date().toISOString(), Math.random(), crypto.randomUUID()];
export const forever = () => { for (;;); };
export const never = () => new Promise(() => {});
export const loud = (list) => { console.log('hello'); list.push(1); };
export const fn = () => ({ go: () => 1 });
export const packet = () => quiet(() => { new dgram.Socket('udp4').send('x', 9, '127.0.0.1'); return 'out'; });
export const name = () => quiet(() => { new dns.Resolver().resolve4('a.invalid', () => {}); return 'out'; });
export const names = () => new dns.promises.Resolver().resolve4('a.invalid').catch(() => 'fine');
export const ask = () => (existsSync('data/settings.json') ? 1 : 25);
export const size = () => quiet(() => statSync('data/settings.json').size);
class Money { #cents = 100; currency = 'EUR'; }
class Open { currency = 'EUR'; }
export const hidden = () => new Money();
export const open = () => new Open();
export const extra = () => Object.assign([1], { total: 2 });
export const env = () => Object.keys(process.env).sort();
`,
      'src/broken.mjs': 'export const x = () => 1;',
      'src/top.mjs': "import 'sizes';\nconst LIMIT = Number(process.env.LIMIT ?? 25);\nexport const limit = () => LIMIT;",
      'src/where.mjs': "import { join } from 'node:path';\nexport const where = () => [join(import.meta.dirname, 'x'), process.cwd(), import.meta.url];",
      'src/wrong.mjs': "export const wrong = () => Object.assign(Error('Failed'), { code: 'ONE' });\nexport const bytes = () => { const b = new Uint8Array(30000); b[25000] = 1; return b; };\nexport const big = () => Array.from({ length: 9000 }, (_, i) => i);",
      'src/kept.mjs': "import { most } from 'sizes';\nexport const kept = () => most;",
    });
    git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-q', '-m', 'one'); c.base = git('rev-parse', 'HEAD');
    put({ 'src/limit.ts': 'export const LIMIT: number = 24;', 'src/broken.mjs': "import './gone.mjs';\nexport const x = () => 1;", 'src/wrong.mjs': "export const wrong = () => Object.assign(Error('Failed'), { code: 'TWO' });\nexport const bytes = () => { const b = new Uint8Array(30000); b[25000] = 2; return b; };\nexport const big = () => Array.from({ length: 9000 }, (_, i) => (i === 8000 ? 1 : i));", 'src/new.ts': 'export const fresh = (n: number) => n * 2;' });
    git('add', '-A'); c.tree = git('write-tree'); git('reset', '-q', '--hard');
  });
  afterAll(() => { delete process.env.CAIRVIO_TEST_SECRET; rmSync(dir, { recursive: true, force: true }); });
  const go = (file: string, fn: string, args = '[]') => ({ input: fn, topic: 't', file, fn, args });
  const run = async (list: Example[]) => settled(list, await replay(dir, c, dir, list)).map((x) => x.ran);

  it('gives both results for the same input', async () => {
    expect(((all) => all.map((r) => { const { mark: _mark, ...rest } = r!; return rest; }))(await run([go('src/a.ts', 'size', '[24]'), go('src/a.ts', 'size', '[25]'), go('src/a.ts', 'size', '[26]'), go('src/kept.mjs', 'kept'), { ...go('src/new.ts', 'fresh', '[2]'), expect: { value: 4, agreed: 'four' } }]))).toEqual([
      { is: 'same', before: { say: 'Short' }, after: { say: 'Short' } }, { is: 'changed', before: { say: 'Short' }, after: { say: 'Long' } }, { is: 'same', before: { say: 'Long' }, after: { say: 'Long' } },
      { is: 'same', before: { say: '100' }, after: { say: '100' } }, { is: 'agreed', before: { say: 'Not there yet' }, after: { say: '4' } },
    ]);
  }, 40_000);
  it('closes the ways out, also when the code hides that', async () => {
    const got = await run(['web', 'socket', 'write', 'outside', 'other', 'secret'].map((f) => go('src/odd.mjs', f)));
    expect(got.map((r) => r!.why)).toEqual(['It needs the internet', 'It needs the internet', 'It writes files', 'It reads a file that isn’t in the copy', 'It starts another program', 'It reads a setting that isn’t in the copy']);
  }, 40_000);
  it('closes the classes beside the functions, and notices a file or a setting that isn’t there', async () => {
    const got = await run([...['packet', 'name', 'names', 'ask', 'size'].map((f) => go('src/odd.mjs', f)), go('src/top.mjs', 'limit')]);
    expect(got.map((r) => r!.why)).toEqual([...Array<string>(3).fill('It needs the internet'), ...Array<string>(2).fill('It reads a file that isn’t in the copy'), 'It reads a setting that isn’t in the copy']);
  }, 40_000);
  it('sees no difference in the place of the copy, and says so when it can’t look inside', async () => {
    const got = await run([go('src/where.mjs', 'where'), go('src/odd.mjs', 'open'), go('src/odd.mjs', 'hidden'), go('src/odd.mjs', 'extra')]);
    expect(got.map((r) => r!.is)).toEqual(['same', 'same', 'unknown', 'unknown']);
  }, 40_000);
  it('shows the place that differs in something large', async () => {
    const got = await run([go('src/wrong.mjs', 'wrong'), go('src/wrong.mjs', 'bytes'), go('src/wrong.mjs', 'big')]);
    expect(got[0]).toMatchObject({ is: 'changed', before: { say: 'Failed (ONE)' }, after: { say: 'Failed (TWO)' } });
    expect(got[1]!.is).toBe('unknown');
    expect(got[2]).toMatchObject({ is: 'changed', before: { say: '8001.: 8000' }, after: { say: '8001.: 1' } });
  }, 40_000);
  it('clears copies that stayed behind, but not one that is in use', async () => {
    const [old, young] = ['old', 'young'].map((n) => mkdtempSync(join(tmpdir(), `cairvio-replay-${n}-`))) as [string, string];
    utimesSync(old, 1, 1);
    await sweep();
    expect([existsSync(old), existsSync(young)]).toEqual([false, true]);
    rmSync(young, { recursive: true });
  });
  it('has one clock and one luck, and gives up on what doesn’t end or start', async () => {
    const got = await run([go('src/odd.mjs', 'now'), go('src/odd.mjs', 'never'), go('src/odd.mjs', 'loud', '[[]]'), go('src/odd.mjs', 'fn'), go('src/broken.mjs', 'x'), go('src/odd.mjs', 'forever')]);
    expect(got.map((r) => r!.is)).toEqual(['same', 'unknown', 'same', 'unknown', 'unknown', 'unknown']);
    expect(got[4]!.why).toMatch(/^The code didn’t start/);
    expect(got[5]!.why).toMatch(/8 seconds/);
  }, 60_000);
  it('leaves nothing behind, and nothing in the project', () => {
    expect(readdirSync(tmpdir()).filter((f) => f.startsWith('cairvio-replay-'))).toEqual([]);
    expect(git('status', '--porcelain')).toBe('');
  });
});
