import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { afterEach, expect, it } from 'vitest';
import type { OneShot } from '../src/engine/reader';
import { bodyOf, sureReader } from '../src/engine/testlook';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) rmSync(d, { recursive: true, force: true, maxRetries: 5 }); });

const FILE = `import { it } from 'vitest';
it('asks once, also after a quick double press', () => {
  press('Untick everything'); press('Untick everything');
  expect(questions()).toBe(1);
});
it('unticks all after a yes', () => {
  press('Yes');
  expect(ticked()).toBe(0);
});
`;
const CANCEL = 'Cancel keeps all ticks', YES = 'Yes unticks everything';

/** Two promises with a test each, as the first look says it, and `looks` is what the second one says. */
async function look(looks: unknown) {
  const folder = mkdtempSync(join(tmpdir(), 'cairvio-look-')); made.push(folder);
  mkdirSync(join(folder, 'tests')); writeFileSync(join(folder, 'tests/list.test.ts'), FILE); writeFileSync(join(folder, 'a.ts'), 'x');
  const row = (promise: number, test: string) => ({ promise, asked: '', does: 'It does', state: 'same', where: 'a.ts:1', test, testAt: 'tests/list.test.ts:2' });
  const asked: string[] = [];
  const query: OneShot = async function* (p) {
    asked.push(p.prompt);
    const out = asked.length === 1 ? [{ does: 'x', where: '' }] : asked.length === 2 ? [row(1, 'asks once, also after a quick double press'), row(2, 'unticks all after a yes')] : looks;
    yield (out === 'fails' ? { type: 'result', subtype: 'error_max_turns', is_error: true, errors: [] } : { type: 'result', subtype: 'success', is_error: false, structured_output: { points: out } }) as unknown as SDKMessage;
  };
  const points = await sureReader(query).work({ folder, patch: '+x', files: [], asked: 'x', promises: [{ id: 'p1', say: CANCEL }, { id: 'p2', say: YES }] });
  return { asked, tests: points.map((p) => p.test?.name), where: points.map((p) => p.where) };
}
const yes = { pair: 2, happens: "press('Yes');", result: 'expect(ticked()).toBe(0);' };

it('believes in a test only when somebody who sees just the test points at both lines', async () => {
  const { asked, tests, where } = await look([yes]);
  expect(tests).toEqual([undefined, 'unticks all after a yes']);
  // the place in the code stays: it was read, and that is all it says
  expect(where).toEqual(['a.ts:1', 'a.ts:1']);
  expect(asked[2]).toContain(CANCEL);
  // each pair shows only its own test
  expect(asked[2]!.split('Pair 2\n')[0]).not.toContain("press('Yes')");
});
it('takes no line that isn’t in that test, and not its name', async () => {
  const cancel = { pair: 1, happens: "press('Cancel');", result: 'expect(questions()).toBe(1);' };
  expect((await look([cancel, { ...yes, happens: 'unticks all after a yes' }, { pair: 9, happens: 'x', result: 'x' }])).tests).toEqual([undefined, undefined]);
});
it('calls nothing proven when nobody could look', async () => { expect((await look('fails')).tests).toEqual([undefined, undefined]); });
it('finds one test in the languages projects are made in', () => {
  expect(bodyOf('def test_a():\n    x()\n\ndef test_b():\n    y()\n', 'test_a')).toBe('def test_a():\n    x()\n\n');
  expect(bodyOf('func test_a():\n\tx()\nfunc test_b():\n\ty()\n', 'test_b')).toBe('func test_b():\n\ty()\n');
  expect(bodyOf('x', 'gone')).toBeNull();
});
