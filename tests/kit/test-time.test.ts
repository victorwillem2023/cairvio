// The suite's time budget (`testSeconds`) is held against the project's own tests only: the kit's own tests, run after them on a
// kit update, get their own time on the line, and a run beside another gate's tests is said, not compared (lib/testrun.mjs).
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runTests, testTimeLines } from '../../payload/workflow/tools/lib/testrun.mjs';

const dir = mkdtempSync(join(tmpdir(), 'test-time-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Runs the whole suite with a stand-in runner: the project's tests take `own` ms, the kit's `kit` ms. */
function suite(gates: string, own: number, kit: number) {
  const run = (cmd: string) => { nap(cmd === 'npm run test:kit' ? kit : own); return { ok: true, out: '' }; };
  return runTests({
    config: { commands: { testAll: 'own tests', testFiles: 'own tests' }, testPicking: false },
    plan: { mode: 'suite', files: [], note: 'whole suite', whole: true, kit: true } as never,
    graph: { files: new Map(), imports: new Map() }, changed: [], levels: { cache: 'picked' }, isTest: () => true, run,
    readIf: (f) => (f === 'package.json' ? '{ "scripts": { "test:kit": "node --test" } }' : null),
    paths: { passed: join(dir, 'passed.json'), flaky: join(dir, 'flaky.json'), cards: join(dir, 'cards'), gates }, fresh: false,
  });
}

describe('the test time budget', () => {
  it('times the project\'s own tests apart from the kit\'s, and says both', () => {
    const { seconds, kitSeconds, crowded, r } = suite(join(dir, 'alone'), 200, 600);
    assert.ok(seconds >= 0.2 && seconds < 0.6, `the project's tests alone: ${seconds} s`);
    assert.ok(kitSeconds >= 0.6, `the kit's: ${kitSeconds} s`);
    assert.equal(crowded, 0);
    assert.match(r.note ?? '', /the project's tests 0 s, the kit's 1 s/);
  });
  it('counts another gate running tests at the same time, and says it', () => {
    const gates = join(dir, 'crowded');
    mkdirSync(gates, { recursive: true });
    writeFileSync(join(gates, String(process.ppid)), ''); // a gate whose process still runs
    const { crowded, r } = suite(gates, 10, 10);
    assert.equal(crowded, 1);
    assert.match(r.note ?? '', /1 other gate ran tests at the same time/);
  });
  it('a budget under the time gives advice, one over it nothing; beside another gate it is said, not compared', () => {
    assert.match(testTimeLines(78, 60, 0)[0], /^advice: the project's tests took 78 s, the budget is 60 s/);
    assert.deepEqual(testTimeLines(78, 90, 0), []);
    assert.deepEqual(testTimeLines(78, undefined, 0), []);
    assert.match(testTimeLines(140, 90, 2)[0], /^test time: .*140 s while 2 other gates ran tests.*not held against the budget of 90 s/);
  });
});
