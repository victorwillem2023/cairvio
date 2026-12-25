import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { drawer, type DrawWork } from '../src/engine/draw';
import { Examples, examplesPart, looking } from '../src/engine/examples';
import { Studio } from '../src/engine/studio';

vi.mock('electron', () => ({ BrowserWindow: class {}, nativeImage: {}, session: {} }));
const START = '11111111-1111-4111-8111-111111111111', JPG = (n = 0) => new Uint8Array([0xff, 0xd8, n]), SMALL = 'data:image/png;base64,AAAA';
const shelf = () => { const at = join(mkdtempSync(join(tmpdir(), 'examples-')), 'examples'); return { at, all: new Examples(at) }; };
const x = (name: string) => ({ name, small: SMALL, measured: 'the colours #112233' });
const fence = (n: string, b: string) => `<${n}>\n${b}\n</${n}>`;

test('an example is kept with what they like about it, and goes with its picture', async () => {
  const { at, all } = shelf();
  all.add(START, x('stripe.com'), JPG());
  all.add(START, x('the same again'), JPG());
  const [one] = all.list(START);
  expect(all.list(START)).toHaveLength(1);
  all.take(START, one!.id, ['Colours', 'Whatever']);
  expect(await all.given(START)).toEqual([{ name: 'stripe.com', take: ['Colours'], measured: 'the colours #112233', picture: { data: Buffer.from(JPG()).toString('base64'), mimeType: 'image/jpeg' } }]);
  all.drop(START, one!.id);
  expect(readdirSync(join(at, START))).toEqual(['list.json']);
  all.tidy([]);
  expect(existsSync(join(at, START))).toBe(false);
});

test('only pictures get in, a few of them, and only beside a start', () => {
  const { all } = shelf();
  expect(() => all.add(START, x('a'), new Uint8Array([1, 2]))).toThrow('can’t be shown');
  expect(() => all.add(START, { ...x('a'), small: 'https://x.y/a.png' }, JPG())).toThrow('can’t be shown');
  expect(() => all.add('../..', x('a'), JPG())).toThrow('isn’t there');
  for (let i = 0; i < 4; i++) all.add(START, x(`${i}`), JPG(i));
  expect(() => all.add(START, x('5'), JPG(5))).toThrow('4 examples are enough');
});

test('nothing is drawn before every example was looked at', async () => {
  const given = [1, 2].map((n) => ({ name: `Example ${n}`, take: n === 1 ? ['Mood'] : [], measured: '', picture: { data: 'AAAA', mimeType: 'image/jpeg' } }));
  const look = looking(given, () => {}), see = (n: number) => (look.tools[0]!.handler as (a: object, b: unknown) => Promise<{ isError?: boolean }>)({ example: n }, {});
  expect(() => look.all()).toThrow('1 and 2');
  await see(1);
  expect(() => look.all()).toThrow('call "example" with 2.');
  expect((await see(9)).isError).toBe(true);
  await see(2);
  look.all();
  expect(examplesPart(given, fence)).toMatch(/2 examples[\s\S]*1\. Example 1\. Take over: mood\.[\s\S]*2\. Example 2\. Take over: what makes it good\.[\s\S]*no logo/);
  expect(examplesPart([], fence)).toBe('');
  looking([], () => {}).all();
});

test('the first looks get the examples, and the prompt says so first', async () => {
  const works: DrawWork[] = [], at = mkdtempSync(join(tmpdir(), 'examples-'));
  const given = [{ name: 'stripe.com', take: [], measured: '', picture: { data: 'AAAA', mimeType: 'image/jpeg' } }];
  const studio = new Studio(at, async (w) => { works.push(w); }, async () => [], () => {}, undefined, undefined, undefined, undefined, async (project) => (project === '/mine' ? given : []));
  await studio.rest(studio.make('/mine', 'screen', 'plants', 'The first screen'));
  await studio.rest(studio.make('/mine', 'screen', 'plants'));
  expect(works.map((w) => w.examples)).toEqual([given, undefined]);
  let prompt = '', tools: string[] = [];
  await drawer((p) => { prompt = p.prompt; tools = p.options!.allowedTools!; return (async function* () {})(); })({ ...works[0]!, looks: [] }).catch(() => {});
  expect(prompt).toMatch(/^The person showed an example[\s\S]*Design and build the main screen/);
  expect(tools).toContain('mcp__easel__example');
});

test('only an address on the web is opened', async () => {
  const { webAddress } = await import('../src/main/page-shot');
  expect(['stripe.com', 'http://linear.app/x', ' https://a.b/c?d '].map(webAddress)).toEqual(['https://stripe.com/', 'https://linear.app/x', 'https://a.b/c?d']);
  for (const no of ['', 'calm and blue', 'localhost:3000', 'https://192.168.1.4/', 'file:///c:/x', 'javascript:alert(1)', 'https://me:pw@a.b', 'printer.local', 'word']) expect(webAddress(no)).toBeNull();
});
