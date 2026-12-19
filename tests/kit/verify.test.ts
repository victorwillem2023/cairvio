import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractPathsFromPlan, formatPlanText, planVerification } from '../../payload/workflow/tools/lib/verify.mjs';

const isCode = (f: string) => /\.(ts|tsx|mjs|js)$/.test(f);
const isTest = (f: string) => /^tests\/.*\.test\.ts$/.test(f);

describe('verify planner', () => {
  it('keeps required checks, lists reached tests, and flags unavailable generators with a fallback', () => {
    const plan = planVerification({
      scope: { source: 'proposed', provisional: true, files: ['src/core/path.ts'] },
      phase: 'pilot',
      lang: 'ts',
      config: { commands: { typecheck: 'tsc --noEmit' } },
      isCode,
      isTest,
      testSelection: { mode: 'files', files: ['tests/path.test.ts'], whole: false, note: '1 test files' },
      tools: { generator: { tool: 'fast-check', declared: false, available: false } },
    });

    assert.equal(plan.scope.provisional, true);
    assert.ok(plan.required.some((r) => r.id === 'gate'));
    assert.deepEqual(plan.reusable.tests, ['tests/path.test.ts']);
    assert.ok(plan.unavailable.some((u) => u.tool === 'fast-check' && !u.available));
    assert.match(formatPlanText(plan), /Verification plan \[provisional\]/);
  });

  it('extracts paths from plan markdown', () => {
    assert.deepEqual(extractPathsFromPlan('Edit `src/core/a.ts` and docs/README.md.'), ['docs/README.md', 'src/core/a.ts']);
  });
});
