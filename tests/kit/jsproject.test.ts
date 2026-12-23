// What `cairvio init` and the gate read from a JavaScript or TypeScript project (workflow/tools/lib/jsproject.mjs).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '../../payload/workflow/tools/lib/config.mjs';
import { isUsualTest, nodeRun, parsePackage, runsTests, scriptsBehind, testSettings, testsGlob, typecheckCommand, typesIn } from '../../payload/workflow/tools/lib/jsproject.mjs';
import { matchesAny } from '../../payload/workflow/tools/lib/glob.mjs';

const project = (more: object = {}) => ({ files: ['src/a.mjs'], scripts: {}, packages: {}, ...more });

describe('types in a project', () => {
  it('finds none only when nothing shows any', () => {
    assert.equal(typesIn(project({ scripts: { test: 'node --test', build: 'vite build' } })), null);
    for (const more of [{ files: ['packages/a/tsconfig.build.json'] }, { configs: { 'jsconfig.json': { compilerOptions: { checkJs: true } } } }, { files: ['.flowconfig'] }, { typedFile: 'src/a.mjs' }, { files: ['src/a.mts'] }, { files: ['src/a.d.ts'] }, { packages: { typescript: '5' } }, { scripts: { 'type-check': 'x' } }, { scripts: { lint: 'eslint . && tsc --noEmit' } }, { packages: { 'flow-bin': '0' } }, { scripts: { check: 'astro check' } },
      { workspaces: [{ path: 'packages/a/package.json', scripts: { typecheck: 'tsc' }, packages: {} }] }, { workspaces: [{ path: 'packages/a/package.json', scripts: {}, packages: { typescript: '5' } }] }]) {
      assert.ok(typesIn(project(more)), JSON.stringify(more));
    }
    assert.equal(typesIn(project({ files: ['jsconfig.json', 'src/a.js'] })), null, 'one that only names folders');
  });
  it('names the command only when it is plain which one that is', () => {
    const command = (more: object) => typecheckCommand(project(more));
    const typescript = { packages: { typescript: '5' } };
    const root = (more: object = {}) => ({ configs: { 'tsconfig.json': more } });
    assert.equal(command({ scripts: { typecheck: 'tsc --noEmit', build: 'tsc && vite build', 'typecheck:watch': 'tsc --noEmit --watch' } }), 'npm run typecheck');
    assert.equal(command({ scripts: { types: 'npx tsc --noEmit' } }), 'npm run types');
    assert.equal(command({ scripts: { tsc: 'tsc' }, ...root({ compilerOptions: { noEmit: true } }) }), 'npm run tsc');
    assert.equal(command({ ...typescript, ...root() }), 'npx --no-install tsc --noEmit');
    const vite = { 'tsconfig.json': { files: [], references: [{ path: './tsconfig.app.json' }, { path: './node' }] }, 'tsconfig.app.json': { extends: './tsconfig.base.json' }, 'tsconfig.base.json': {}, 'node/tsconfig.json': {} };
    assert.equal(command({ ...typescript, configs: vite }), 'npx --no-install tsc -b --noEmit');
    assert.equal(command({ scripts: { check: 'svelte-kit sync && svelte-check --tsconfig ./tsconfig.json', 'check:watch': 'svelte-kit sync && svelte-check --watch' }, files: ['src/a.svelte'], ...typescript, ...root() }), 'npm run check');
    assert.equal(command({ scripts: { check: 'astro check && tsc --noEmit' }, files: ['src/a.astro'], ...root() }), 'npm run check');
    assert.equal(command({ packages: { typescript: '5', 'vue-tsc': '3' }, files: ['src/a.vue'], ...root() }), 'npx --no-install vue-tsc --noEmit');

    // the usual ways to write the one script that is called "typecheck"
    for (const typecheck of ['tsc -p tsconfig.json --noEmit', 'tsc --noEmit -p .', 'next typegen && tsc --noEmit', 'pnpm -r typecheck', 'npm run typecheck:app && npm run typecheck:node', 'turbo run typecheck']) {
      assert.equal(command({ scripts: { typecheck, 'typecheck:app': 'tsc --noEmit -p a', 'typecheck:node': 'tsc --noEmit -p b' }, ...typescript, ...root() }) ?? command({ scripts: { typecheck }, ...typescript, ...root() }), 'npm run typecheck', typecheck);
    }
    assert.equal(command({ scripts: { 'type-check': 'vue-tsc --build' }, files: ['src/a.vue'], packages: { 'vue-tsc': '3' }, configs: { ...vite, 'node/tsconfig.json': { compilerOptions: { composite: true } } } }), 'npm run type-check');
    assert.equal(command({ ...typescript, configs: { 'tsconfig.json': {}, 'tsconfig.build.json': { extends: './tsconfig.json' } } }), 'npx --no-install tsc --noEmit');

    const unsure: [string, object][] = [
      ['no tsconfig', typescript], ['no package', root()],
      ['no script that ends and only checks', { scripts: { dev: 'tsc --noEmit --watch', build: 'tsc --noEmit && vite build' } }],
      ['several scripts', { scripts: { 'typecheck:web': 'tsc --noEmit', 'typecheck:api': 'tsc --noEmit' }, ...typescript, ...root() }],
      ['a part by -p', { scripts: { typecheck: 'tsc -p web --noEmit' }, ...typescript, ...root() }],
      ['it writes files', { scripts: { tsc: 'tsc' }, ...typescript, ...root() }],
      ['a script of their own', { scripts: { typecheck: 'node check.mjs' }, ...typescript, ...root() }],
      ['the root does not reach a part', { ...typescript, configs: { 'tsconfig.json': {}, 'packages/a/tsconfig.json': {} } }],
      ['the root only points at its parts', { scripts: { typecheck: 'tsc --noEmit' }, configs: vite }],
      ['a part is composite', { ...typescript, configs: { ...vite, 'node/tsconfig.json': { compilerOptions: { composite: true } } } }],
      ['a tsconfig with something odd in it', { ...typescript, configs: { 'tsconfig.json': {}, 'b/tsconfig.json': { references: {} } } }],
      ['a tsconfig that cannot be read', { ...typescript, configs: { 'tsconfig.json': null } }],
      ['components without their checker', { files: ['src/a.svelte'], ...typescript, ...root() }],
      ['components the script leaves out', { scripts: { typecheck: 'tsc --noEmit' }, files: ['src/a.vue'], ...root() }],
    ];
    for (const [why, more] of unsure) assert.equal(command(more), null, why);
  });
  it('reads a package.json with a mark in front', () => assert.deepEqual(parsePackage('\uFEFF{"scripts":{}}'), { scripts: {} }));
});

describe('tests in a project', () => {
  it('knows them by name or folder, and what stands beside them', () => {
    for (const f of ['src/a.test.js', 'a.spec.tsx', 'test/a.cjs', 'src/__tests__/a.jsx', 'tests/deep/a.mts', 'src/support/a.test.js']) assert.ok(isUsualTest(f), f);
    for (const f of ['src/a.js', 'src/latest/a.js', 'tests/fixtures/a.js', 'tests/a.json', 'tests/types.d.ts', 'src/contest.js']) assert.ok(!isUsualTest(f), f);
  });
  it('knows a script that runs nothing', () => {
    for (const s of [undefined, '', 'echo "Error: no test specified" && exit 1', 'echo later', 'exit 0', 'true', 'echo "todo; later"', "echo 'a && b' && exit 0"]) assert.ok(!runsTests(s), String(s));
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
  it('reads which files a script gives to node\'s own runner, or that it can\'t tell', () => {
    for (const [script, command, files] of [
      ['node --test', 'node --test', []],
      ['node --import tsx --test --test-reporter=spec "tests/**/*.test.ts" ./a.mjs', 'node --import tsx --test --test-reporter=spec', ['tests/**/*.test.ts', 'a.mjs']],
      ['node --test --import ./setup.mjs --test-concurrency 2', 'node --test --import ./setup.mjs --test-concurrency 2', []],
      ['node --test test', 'node --test', ['test']],
    ] as const) assert.deepEqual(nodeRun(script), { command, files }, script);
    for (const s of [undefined, 'vitest run', 'node --test-reporter=spec x.mjs', 'node --test && vitest run', 'node --test "test/[ab].mjs"', 'node --test .']) assert.equal(nodeRun(s), null, String(s));
  });
  it('lets all tests run when node takes one the setting misses', () => {
    const all = (files: string[], script = 'node --test') => testSettings(project({ files }), nodeRun(script), DEFAULTS.roots).all ?? false;
    for (const f of ['a-test.mjs', 'b_test.mjs', 'test-x.mjs', 'test.mjs', 'src/test.mjs', 'test/a.mjs']) assert.ok(all([f, 'test/b.test.mjs']), f);
    assert.ok(all(['src/a.ts', 'a-test.mjs']), 'also where the default setting stays');
    assert.ok(all(['tests/a.spec.mjs', 'tests/b.mjs'], 'node --test tests/'));
    assert.ok(!all(['test/a.test.mjs', 'src/a.spec.js', 'src/latest.mjs']));
    assert.ok(!all(['tests/a.spec.mjs', 'b-test.mjs'], 'node --test --test-reporter=spec "tests/*.spec.mjs"'));
    assert.equal(testSettings(project({ files: ['test/a.test.mjs', 'src/a.spec.js'] }), nodeRun('node --test --test-reporter=spec'), DEFAULTS.roots).tests, '**/*.test.{js,mjs,cjs,jsx,ts,mts,cts,tsx}');
  });
  it('follows a script into the ones it runs', () => {
    const scripts = { check: 'npm run -s check:web && yarn lint', 'check:web': 'tsc', lint: 'npm run check', other: 'x' };
    assert.deepEqual(scriptsBehind('npm run check', scripts), ['check', 'check:web', 'lint']);
    assert.deepEqual(scriptsBehind('npm t', { test: 'x' }), ['test']);
  });
});
