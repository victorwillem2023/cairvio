// Every rule of docs/ARCHITECTURE.md's *Rules and where each lives* names the test that keeps it, or says why it has none
// (workflow/tools/lib/rulerows.mjs, `ruleTestProblems`): the gate fails on a row with neither, and on a test file that is not there.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ruleTestProblems } from '../../payload/workflow/tools/lib/rulerows.mjs';

const there = new Set(['tests/water.test.ts', 'tests/spurs.test.ts']);
const exists = (p: string) => there.has(p);
const doc = (rows: string, header = '| Rule | Its home | Copies today | Its test |') => `# Architecture

## Rules and where each lives
<!-- generated: contracts -->
| Rule every kind keeps | Seam | Its test |
|---|---|---|
| comes back | shape | |
<!-- /generated -->
${header}
|---|---|---|---|
${rows}

## Where state lives
| Thing | Where | Who | Its test |
|---|---|---|---|
| plans | the server | the server | |
`;

describe('every rule names the test that keeps it', () => {
  it('passes a row with a test that is there, and one that says why it has none', () => {
    const text = doc([
      '| A loop stays on land | `src/pipeline/water.ts` (`rg -n water\\|land src`) | none | `tests/water.test.ts`, `tests/spurs.test.ts` |',
      '| Sign-in is made by its library | `src/server/accounts/auth.ts` | none | no test: kept by better-auth, not by our code |',
    ].join('\n'));
    assert.deepEqual(ruleTestProblems('docs/ARCHITECTURE.md', text, exists), []);
  });
  it('fails an empty cell, a bare "none", a reason too short and a test file that is not there, each with its line', () => {
    const text = doc([
      '| A route lands near the distance asked | `src/pipeline/generate/correct.ts` | none |  |',
      '| A route starts where it was asked | `src/pipeline/generate/starts-at-start.ts` | none | none |',
      '| A mile is 1.609344 km | `src/core/units.ts` | none | no test: ok |',
      '| Dead-end spurs are cut out | `src/pipeline/despur.ts` | none | `tests/missing.test.ts` |',
    ].join('\n'));
    const out = ruleTestProblems('docs/ARCHITECTURE.md', text, exists);
    assert.equal(out.length, 4, out.join('\n'));
    assert.match(out[0], /^docs\/ARCHITECTURE\.md:11: the rule "A route lands near the distance asked" names no test/);
    assert.match(out[1], /:12: the rule "A route starts where it was asked" names no test/);
    assert.match(out[2], /:13: .*"no test:" needs its reason/);
    assert.match(out[3], /:14: .*tests\/missing\.test\.ts is not there/);
  });
  it('fails a rules table with no column for its tests, and leaves the generated block and other sections alone', () => {
    const out = ruleTestProblems('docs/ARCHITECTURE.md', doc('| A route gets its name | `src/core/describe.ts` | none |', '| Rule | Its home | Copies today |'), exists);
    assert.equal(out.length, 1, out.join('\n'));
    assert.match(out[0], /:9: the rules table has no "Its test" column/);
    assert.deepEqual(ruleTestProblems('docs/ARCHITECTURE.md', '# Architecture\n\nNo table.\n', exists), []);
  });
  it('reads the column by the name the config gives', () => {
    const text = doc('| A route gets its name | `src/core/describe.ts` | none | `tests/water.test.ts` |', '| Rule | Its home | Copies today | Kept by |');
    assert.deepEqual(ruleTestProblems('docs/ARCHITECTURE.md', text, exists, 'Kept by'), []);
  });
  it('knows a test file in Python, Go and Rust, and a Playwright spec, and not a plain source file', () => {
    const named = ['`tests/test_water.py`', '`spurs_test.go`', '`src/router/src/tests.rs`', '`src/router/src/loops_tests.rs`', '`e2e/plan.spec.ts`'];
    const rows = [...named, '`src/latest.rs`'].map((t) => `| A rule | \`src/a.ts\` | none | ${t} |`).join('\n');
    const out = ruleTestProblems('docs/ARCHITECTURE.md', doc(rows), () => true);
    assert.equal(out.length, 1, out.join('\n'));
    assert.match(out[0], /:16: the rule "A rule" names no test/);
  });
});
