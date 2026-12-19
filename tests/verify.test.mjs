import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  extractPathsFromPlan,
  formatPlanText,
  planVerification,
} from '../payload/workflow/tools/lib/verify.mjs';

const isCode = (f) => /\.(ts|tsx|mjs|js|py|rs|go)$/.test(f);
const isTest = (f) => /^tests\/.*\.test\.ts$/.test(f);

describe('verification planner (lib/verify.mjs)', () => {
  it('produces identical output offline for identical inputs, including provisional pre-edit plans', () => {
    const input = {
      scope: { source: 'proposed', provisional: true, files: ['src/core/distance.ts'] },
      phase: 'pilot',
      lang: 'ts',
      config: { commands: { typecheck: 'tsc --noEmit' } },
      isCode,
      isTest,
      testSelection: { mode: 'files', files: ['tests/distance.test.ts'], whole: false, note: '1 test files' },
      tools: {
        generator: { tool: 'fast-check', declared: true, available: true },
        measure: { available: true },
      },
    };
    const a = planVerification(input);
    const b = planVerification(input);
    assert.deepEqual(a, b);
    assert.equal(formatPlanText(a), formatPlanText(b));
    assert.equal(a.scope.provisional, true);
    assert.deepEqual(a.reusable.tests, ['tests/distance.test.ts']);
    assert.match(a.reusable.coverageNote, /not whether an assertion covers/i);
    assert.ok(a.optional.some((o) => o.method === 'property' && o.tool === 'fast-check'));
    assert.ok(a.questions.some((q) => /never assume symmetry from a filename/i.test(q)));
    assert.match(a.note, /never counts as a pass/i);
  });

  const cases = [
    {
      name: 'unknown scope retains normal gate fallback',
      input: {
        scope: { source: 'unknown', provisional: true, files: [] },
        phase: 'prototype',
        lang: 'ts',
        config: { commands: { typecheck: 'tsc --noEmit' } },
        isCode,
        isTest,
        testSelection: { mode: 'suite', files: [], whole: true, note: 'whole suite (an unknown file changed)' },
        graphUnknown: true,
      },
      check(plan) {
        assert.equal(plan.scope.source, 'unknown');
        assert.equal(plan.reusable.whole, true);
        assert.ok(plan.required.some((r) => r.id === 'gate'));
        assert.equal(plan.settled, false);
        assert.ok(plan.questions.some((q) => /--files/i.test(q)));
      },
    },
    {
      name: 'unknown dependency graph retains conservative whole-suite selection',
      input: {
        scope: { source: 'diff', provisional: false, files: ['src/core/calc.py'] },
        phase: 'pilot',
        lang: 'python',
        config: { commands: { typecheck: 'uv run mypy src' } },
        isCode,
        isTest: (f) => /test_.*\.py$/.test(f),
        testSelection: { mode: 'suite', files: [], whole: true, note: 'whole suite' },
        graphUnknown: true,
        tools: { generator: { tool: 'hypothesis', declared: false, available: false } },
      },
      check(plan) {
        assert.equal(plan.reusable.mode, 'suite');
        assert.equal(plan.reusable.whole, true);
        assert.ok(plan.unavailable.some((u) => u.tool === 'hypothesis' && !u.declared && !u.available && /boundary rows/i.test(u.fallback)));
      },
    },
    {
      name: 'declared but unavailable generator is distinguished from not declared',
      input: {
        scope: { source: 'diff', provisional: false, files: ['src/core/calc.ts'] },
        phase: 'prototype',
        lang: 'ts',
        config: {},
        isCode,
        isTest,
        testSelection: { mode: 'none', files: [], whole: false, note: 'no tests reached by this change' },
        tools: {
          generator: {
            tool: 'fast-check',
            declared: true,
            available: false,
            reason: 'fast-check is declared in package.json but not installed in node_modules.',
          },
        },
      },
      check(plan) {
        const u = plan.unavailable.find((x) => x.tool === 'fast-check');
        assert.ok(u);
        assert.equal(u.declared, true);
        assert.equal(u.available, false);
        assert.ok(plan.optional.some((o) => o.method === 'example-or-table'));
        assert.match(formatPlanText(plan), /declared, not available/);
      },
    },
    {
      name: 'docs-only change covered by link/doc check is settled by scripts without AI questions',
      input: {
        scope: { source: 'diff', provisional: false, files: ['docs/GUIDE.md'] },
        phase: 'production',
        lang: 'ts',
        config: {},
        isCode,
        isTest,
        testSelection: { mode: 'none', files: [], whole: false, note: 'no tests reached by this change' },
        dueProjectChecks: [{ name: 'links', command: 'npm run check:links' }],
      },
      check(plan) {
        assert.equal(plan.settled, true);
        assert.deepEqual(plan.questions, []);
        assert.ok(plan.required.some((r) => r.id === 'check:links'));
        assert.ok(plan.required.some((r) => r.id === 'docs'));
        assert.match(formatPlanText(plan), /settled by scripts/i);
      },
    },
    {
      name: 'sensitive paths, permissions, and critical walks stay required',
      input: {
        scope: { source: 'diff', provisional: false, files: ['src/server/auth.ts', 'src/web/login.tsx'] },
        phase: 'production',
        lang: 'ts',
        ship: true,
        config: { security: { signIn: true, server: 'src/server/' } },
        isCode,
        isTest,
        testSelection: { mode: 'files', files: ['tests/security/routes.test.ts'], whole: true, note: 'all 1 of the project\'s test files' },
        sensitiveMatched: ['src/server/auth.ts'],
        tools: {
          browser: { declared: true, available: false },
          smokeWalks: [{ name: 'sign-in', file: 'tests/smoke/sign-in.json', critical: true }],
        },
      },
      check(plan) {
        const ids = plan.required.map((r) => r.id);
        assert.ok(ids.includes('gate'));
        assert.ok(ids.includes('sensitive'));
        assert.ok(ids.includes('permissions'));
        assert.ok(ids.includes('critical-walks'));
        assert.ok(plan.unavailable.some((u) => u.tool === 'browser' && u.declared && !u.available));
      },
    },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const plan = planVerification(c.input);
      c.check(plan);
    });
  }

  it('extracts file paths from plan text safely without executing commands', () => {
    const planText = [
      'Touches `src\\core\\route.ts` and `tests/route.test.ts`.',
      'Also updates docs/GUIDE.md.',
      'Do not run: $(rm -rf /) or `npm run bad`.',
    ].join('\n');
    assert.deepEqual(extractPathsFromPlan(planText), [
      'docs/GUIDE.md',
      'src/core/route.ts',
      'tests/route.test.ts',
    ]);
  });
});
