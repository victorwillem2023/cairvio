// What `cairvio init` and the gate read from a JavaScript or TypeScript project (workflow/tools/lib/jsproject.mjs).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isUsualTest, runsTests, testsGlob, typecheckCommand, typesIn } from '../../payload/workflow/tools/lib/jsproject.mjs';
import { matchesAny } from '../../payload/workflow/tools/lib/glob.mjs';

const project = (more: object = {}) => ({ files: ['src/a.mjs'], scripts: {}, packages: {}, tsconfig: '', ...more });

describe('types in a project', () => {
  it('finds none only when nothing shows any', () => {
    assert.equal(typesIn(project({ scripts: { test: 'node --test', build: 'vite build' } })), null);
    for (const more of [{ files: ['packages/a/tsconfig.build.json'] }, { files: ['jsconfig.json'] }, { files: ['src/a.mts'] }, { files: ['src/a.d.ts'] }, { packages: { typescript: '5' } }, { scripts: { 'type-check': 'x' } }, { scripts: { lint: 'eslint . && tsc --noEmit' } }]) {
      assert.ok(typesIn(project(more)), JSON.stringify(more));
    }
  });
  it('names the command only when it is plain which one that is', () => {
    const command = (more: object) => typecheckCommand(project(more));
    assert.equal(command({ scripts: { 'type-check': 'tsc', typecheck: 'tsc' } }), 'npm run typecheck');
    assert.equal(command({ scripts: { types: 'npx tsc -p . --noEmit' } }), 'npm run types');
    assert.equal(command({ scripts: { dev: 'tsc --noEmit --watch', build: 'tsc --noEmit && vite build' } }), null);
    assert.equal(command({ packages: { typescript: '5' }, tsconfig: '{}' }), 'npx --no-install tsc --noEmit');
    assert.equal(command({ packages: { typescript: '5' }, tsconfig: '{"files":[],"references":[]}' }), 'npx --no-install tsc -b --noEmit');
    assert.equal(command({ packages: { typescript: '5' } }), null);
    assert.equal(command({ tsconfig: '{}' }), null);
  });
});

describe('tests in a project', () => {
  it('knows them by name or folder, and what stands beside them', () => {
    for (const f of ['src/a.test.js', 'a.spec.tsx', 'test/a.cjs', 'src/__tests__/a.jsx', 'tests/deep/a.mts', 'src/support/a.test.js']) assert.ok(isUsualTest(f), f);
    for (const f of ['src/a.js', 'src/latest/a.js', 'tests/fixtures/a.js', 'tests/a.json', 'tests/types.d.ts', 'src/contest.js']) assert.ok(!isUsualTest(f), f);
  });
  it('knows a script that runs nothing', () => {
    for (const s of [undefined, '', 'echo "Error: no test specified" && exit 1', 'echo later', 'exit 0', 'true']) assert.ok(!runsTests(s), String(s));
    for (const s of ['node --test', 'echo start && vitest run', 'node -e "process.exit(0)"']) assert.ok(runsTests(s), s);
  });
  it('changes the setting only when the default misses tests', () => {
    const glob = (files: string[], typed = false) => testsGlob({ files, typed });
    assert.equal(glob(['tests/a.test.ts', 'tests/e2e/walk.spec.ts'], true), null);
    assert.equal(glob(['src/a.ts'], true), null);
    for (const [files, other] of [[['src/a.test.js', 'tests/b.test.mjs'], 'tests/helper.mjs'], [['src/a.spec.ts', 'b.test.ts'], 'src/a.ts'], [['test/a.js', 'test/b.js'], 'test/data/c.js'], [['test/unit/a.js'], 'src/a.js']] as const) {
      const found = glob([...files])!;
      for (const f of files) assert.ok(matchesAny(f, [found]), `${found}: ${f}`);
      assert.ok(!matchesAny(other, [found]), `${found}: ${other}`);
    }
    assert.ok(matchesAny('src/first.test.js', [glob(['src/a.js'])!]), 'no tests yet: the first one is found');
  });
});
