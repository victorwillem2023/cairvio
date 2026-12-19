// Which tests the gate runs (lib/testplan.mjs): the kit's own tests only when what they test may have changed, so an app change
// runs the app's tests and not the kit's 40-odd files.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { matchesAny } from '../../payload/workflow/tools/lib/glob.mjs';
import { gateOnlySettings, testPlan } from '../../payload/workflow/tools/lib/testplan.mjs';

const allTests = ['tests/core/plan.test.ts', 'tests/server/goal.test.ts', 'workflow/tests/board.test.ts', 'workflow/tests/session-stack.test.ts'];
const base = { whole: false, unknown: false, reached: [] as string[], allTests, changed: ['src/core/plan.ts'], forced: false, matches: matchesAny };

describe('which tests the gate runs', () => {
  it('gate:all for an app change runs every one of the app\'s tests and none of the kit\'s, and says so', () => {
    const p = testPlan({ ...base, whole: true });
    assert.equal(p.mode, 'files');
    assert.deepEqual(p.files, ['tests/core/plan.test.ts', 'tests/server/goal.test.ts']);
    assert.match(p.note, /^all 2 of the project's test files; the kit's own tests skipped/);
  });
  it('the kit\'s tests too, by their own script after the project\'s (never through testAll, nor handed to its runner), when the machinery changed or when forced', () => {
    for (const changed of [['workflow/tools/gate.mjs'], ['workflow/record'], ['package-lock.json'], ['workflow/scripts/session.mjs']]) {
      const p = testPlan({ ...base, whole: true, changed });
      assert.deepEqual([p.files, p.kit], [['tests/core/plan.test.ts', 'tests/server/goal.test.ts'], true], changed[0]);
    }
    assert.equal(testPlan({ ...base, whole: true, forced: true }).kit, true, '--kit, the kit\'s self-test');
  });
  it('the owner\'s settings under workflow/ are not machinery: the kit\'s tests stay skipped', () => {
    for (const changed of [['workflow/levels.json'], ['workflow/tools/baseline.json'], ['workflow/specs/x.md'], ['workflow/tools/unused-baseline.json'],
      ['workflow/names.json'], ['workflow/config/gate.json'], ['workflow/config/rules.json'], ['workflow/tools/speed-baseline.json']]) {
      assert.notEqual(testPlan({ ...base, whole: true, changed }).kit, true, changed[0]);
    }
  });
  it('the session tests copy the other settings into their repos: a change there is still machinery', () => {
    for (const changed of [['workflow/config/sessions.json'], ['workflow/config/board.json'], ['workflow/config/project.json'], ['workflow/config/security.json']]) assert.equal(testPlan({ ...base, whole: true, changed }).kit, true, changed[0]);
  });
  it('an unknown file runs the app\'s tests, not the whole suite with the kit\'s', () => {
    const p = testPlan({ ...base, unknown: true, changed: ['public/logo.png'] });
    assert.equal(p.mode, 'files');
    assert.match(p.note, /\(an unknown file changed\); the kit's own tests skipped/);
  });
  it('the quick gate drops a reached kit test unless the machinery changed', () => {
    const reached = ['tests/core/plan.test.ts', 'workflow/tests/board.test.ts'];
    assert.deepEqual(testPlan({ ...base, reached }).files, ['tests/core/plan.test.ts']);
    assert.deepEqual(testPlan({ ...base, reached, changed: ['workflow/tools/lib/board.mjs'] }).files, reached);
    assert.equal(testPlan({ ...base }).mode, 'none');
  });
  it("a runner that takes no file list runs its whole suite, marked for the kit's tests only when the kit's files changed", () => {
    assert.deepEqual([testPlan({ ...base, whole: true, suite: true }).mode, testPlan({ ...base, whole: true, suite: true }).kit], ['suite', false]);
    assert.equal(testPlan({ ...base, whole: true, suite: true, changed: ['workflow/record'] }).kit, true);
  });
  it('a project with hundreds of test files of its own still runs only its own (in batches), not the kit\'s with them', () => {
    const many = [...Array.from({ length: 400 }, (_, i) => `tests/t${i}.test.ts`), 'workflow/tests/gate.test.ts'];
    const p = testPlan({ ...base, whole: true, allTests: many });
    assert.equal(p.mode, 'files');
    assert.equal(p.files.length, 400);
  });
});

describe('a settings change only the gate reads', () => {
  const was = JSON.stringify({ size: { maxLines: 300 }, naming: { files: 'kebab' }, board: { wip: 2 }, session: { prefix: 'app' } }, null, 2);
  const now = (o: Record<string, unknown>) => JSON.stringify({ ...JSON.parse(was), ...o }, null, 2);
  it('names the gate settings that moved, when nothing else did (layout alone is no change)', () => {
    assert.deepEqual(gateOnlySettings(was, now({ size: { maxLines: 250 }, naming: { files: 'camel' } })), ['naming', 'size']);
    assert.deepEqual(gateOnlySettings(was, now({ copies: { minLines: 8 } })), ['copies'], 'a gate setting added');
    assert.equal(gateOnlySettings(was, JSON.stringify(JSON.parse(was))), null, 'the same settings, laid out otherwise');
  });
  it('is null when another setting moved too, or a text is missing or not JSON', () => {
    assert.equal(gateOnlySettings(was, now({ size: { maxLines: 250 }, board: { wip: 3 } })), null);
    assert.equal(gateOnlySettings(was, now({ session: { prefix: 'x' } })), null);
    assert.equal(gateOnlySettings(null, was), null, 'a new settings file');
    assert.equal(gateOnlySettings(was, '{ not json'), null);
  });
});
