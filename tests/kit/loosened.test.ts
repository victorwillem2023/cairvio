// What a change loosens in the code rules and the baseline (workflow/tools/lib/loosened.mjs), for the gate's `loosened` stop.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { acceptText, grownBaseline, loosenedSince, looserCommands, looserRules, looserSmoke, notAccepted } from '../../payload/workflow/tools/lib/loosened.mjs';

const KEYS = ['boundaries', 'size', 'ratchets', 'naming'];
const rules: Record<string, any> = {
  boundaries: [{ name: 'core is pure', from: 'src/core/**', forbid: ['src/web/**', 'src/server/**'], forbidNode: true }],
  size: { maxLines: 400, include: ['src/**/*.ts'] },
  ratchets: [{ name: 'packages in core', include: ['src/core/**'], exclude: ['src/core/a.ts'], patterns: ["import .*'(?![./])"], say: 'no packages' }],
};
const copy = (): Record<string, any> => structuredClone(rules);

describe('rules made looser', () => {
  it('a rule bent to fit the code is named: a pattern changed, a file skipped, a limit raised, a check turned off, a rule gone', () => {
    const after = copy();
    after.ratchets[0].patterns = ["import .*'(?![./]|engine/)"];
    after.ratchets[0].exclude.push('src/core/b.ts');
    after.size.maxLines = 500;
    after.boundaries[0].forbidNode = false;
    after.boundaries[0].forbid = ['src/web/**'];
    assert.deepEqual(looserRules(rules, after, KEYS), [
      'boundaries > core is pure > forbid: no longer has src/server/**',
      'boundaries > core is pure > forbidNode: turned off',
      'size > maxLines: raised 400 -> 500',
      'ratchets > packages in core > exclude: now skips src/core/b.ts',
      "ratchets > packages in core > patterns: no longer has import .*'(?![./])",
    ]);
    const gone = copy();
    gone.boundaries = [];
    delete gone.size;
    assert.deepEqual(looserRules(rules, gone, KEYS), ['boundaries: "core is pure" taken out', 'size: taken out (was {"maxLines":400,"include":["src/**/*.ts"]})']);
  });
  it('a stricter rule, a new rule, a reworded reason and a file that moved folder are not looser', () => {
    const after = copy();
    after.size.maxLines = 300;
    after.ratchets[0].say = 'core loads no package';
    after.ratchets[0].exclude = [];
    after.ratchets[0].include = ['src/core/**', 'src/shared/**'];
    after.ratchets.push({ name: 'new one', include: ['src/**'], patterns: ['x'] });
    assert.deepEqual(looserRules(rules, after, KEYS), []);
    const moved = { ratchets: [{ name: 'r', include: ['src/plan/build.ts'], patterns: ['x'] }] };
    assert.deepEqual(looserRules(moved, { ratchets: [{ name: 'r', include: ['src/plan/build/build.ts'], patterns: ['x'] }] }, KEYS), []);
  });
  it('a skip list new to a rule, a file skipped and a folder no longer read are looser', () => {
    const after = copy();
    after.boundaries[0].allow = ['src/core/net.ts'];
    assert.deepEqual(looserRules(rules, after, KEYS), ['boundaries > core is pure > allow: now skips src/core/net.ts']);
    const noSkips = copy();
    delete noSkips.ratchets[0].exclude;
    assert.deepEqual(looserRules(rules, noSkips, KEYS), [], 'a skip list taken out is stricter');
    assert.deepEqual(looserRules({ ratchets: [] }, { ratchets: [{ name: 'no fetch in core', patterns: ['fetch'] }] }, KEYS), [], 'a first rule in an empty list is stricter');
    assert.deepEqual(looserRules({ naming: { except: [] } }, { naming: { except: [{ file: 'src/x.ts' }] } }, KEYS), ['naming > except: now skips {"file":"src/x.ts"}']);
    const code = { roots: ['src', 'lib'], skipFiles: ['src/gen.ts'] };
    assert.deepEqual(looserRules(code, { roots: ['src'], skipFiles: ['src/gen.ts', 'src/core/plan.ts'] }, ['roots', 'skipFiles']), ['roots: no longer has lib', 'skipFiles: now skips src/core/plan.ts']);
  });
  it('a glob swapped for one that matches less is looser, even with the same last segment', () => {
    const after = copy();
    after.boundaries[0].forbid = ['src/web/**', 'src/nowhere/**'];
    after.size.include = ['src/core/*.ts'];
    assert.deepEqual(looserRules(rules, after, KEYS), [
      'boundaries > core is pure > forbid: no longer has src/server/**',
      'size > include: no longer has src/**/*.ts',
    ]);
  });
});

describe('baseline grown', () => {
  const was = { sizeMeasure: 'work', sizes: { 'src/a.ts': 420 }, functions: { 'src/a.ts:run': 80 }, cycles: ['a <-> b'], ratchets: { hatches: 3 }, quality: { pass: 9 } };
  it('more accepted entries, a new accepted row and a number that rose are named', () => {
    const now = { ...was, functions: { 'src/a.ts:run': 90, 'src/b.ts:go': 70 }, cycles: ['a <-> b', 'c <-> d'], ratchets: { hatches: 4 } };
    assert.deepEqual(grownBaseline(was, now), [
      'baseline functions: newly accepted src/b.ts:go',
      'baseline functions > src/a.ts:run: 80 -> 90',
      'baseline cycles: newly accepted c <-> d',
      'baseline ratchets > hatches: 3 -> 4',
    ]);
  });
  it('code moved to another folder, a size inside its allowance, a new rule\'s first count and a better score are not growth', () => {
    const now = { ...was, sizes: { 'src/a.ts': 424 }, allowed: { 'src/a.ts': [{ card: 7, lines: 4 }] }, functions: { 'src/x/a.ts:run': 80 },
      cycles: ['x/a <-> x/b'], ratchets: { hatches: 3, 'new rule': 5 }, quality: { pass: 10 }, folderCycles: ['p <-> q'] };
    assert.deepEqual(grownBaseline(was, now), []);
  });
  it('a file of the same name in another folder is no move while the first is still there; a new shape rule\'s row is a first count', () => {
    const now = { ...was, sizes: { 'src/web/a.ts': 410 }, shapes: { Trip: 3 } };
    assert.deepEqual(grownBaseline({ ...was, shapes: {} }, now, { exists: (p) => p === 'src/a.ts' }), ['baseline sizes: newly accepted src/web/a.ts']);
    assert.deepEqual(grownBaseline({ ...was, shapes: {} }, now), [], 'src/a.ts gone: a move');
  });
  it('a circle fixed and another accepted in its place, and a lower accepted score, are named', () => {
    assert.deepEqual(grownBaseline(was, { ...was, cycles: ['c <-> d'] }), ['baseline cycles: newly accepted c <-> d']);
    assert.deepEqual(grownBaseline(was, { ...was, quality: { pass: 7 } }), ['baseline quality: pass 9 -> 7']);
    assert.deepEqual(grownBaseline({ ...was, quality: { pass: 9, total: 10 } }, { ...was, quality: { pass: 9, total: 12 } }), ['baseline quality: pass 9/10 -> 9/12']);
  });
});

describe('the owner\'s OK', () => {
  it('an accepted line is not asked again; a new one is', () => {
    const ok = acceptText(['size > maxLines: raised 400 -> 500'], null, '2026-12-09');
    assert.deepEqual(notAccepted(['size > maxLines: raised 400 -> 500', 'width > max: raised 25 -> 30'], ok), ['width > max: raised 25 -> 30']);
    assert.equal(JSON.parse(acceptText(['size > maxLines: raised 400 -> 500'], ok, '2026-12-10')).ok.length, 1);
  });
});

describe('the commands that check', () => {
  const commands = { typecheck: 'npm run typecheck', testAll: 'npm test', testFiles: 'node --test' };
  const scripts = { typecheck: 'npm run types', types: 'tsc --noEmit', test: 'node --test "tests/a.test.mjs"', lint: 'eslint .' };
  const looser = (now: object, scriptsNow: object = {}, was: object = commands) => looserCommands(was as typeof commands, { ...was, ...now } as typeof commands, scripts, { ...scripts, ...scriptsNow });
  it('another command, one taken out, or another script behind it is named, whole', () => {
    assert.deepEqual(looser({ typecheck: 'node --version' }), ['commands.typecheck: changed from npm run typecheck to node --version']);
    assert.deepEqual(looser({ typecheck: undefined }), ['commands.typecheck: taken out (was npm run typecheck)']);
    assert.deepEqual(looser({ testAll: 'true', testFiles: 'node --version' }).length, 2);
    assert.deepEqual(looser({ testFiles: 'node --version' }, {}, { testAll: 'npm test' }), ['commands.testFiles: now node --version, before that every test ran']);
    assert.deepEqual(looser({}, { types: 'exit 0' }), ['package.json script "types": changed from tsc --noEmit to exit 0']);
    for (const test of ['exit 0', 'node --test "tests/a.test.mjs" || true', 'node --test --test-name-pattern=x "tests/a.test.mjs"', 'node --test tests/b.test.mjs']) assert.equal(looser({}, { test }).length, 1, test);
    const long = 'x'.repeat(100);
    assert.ok(looser({}, { types: `${long}1` })[0]?.endsWith('1'), 'never cut short: the OK covers all of it');
  });
  it('more test files, a script no check uses, and a command that was missing are not looser', () => {
    assert.deepEqual(looser({}, { test: 'node --test "tests/a.test.mjs" tests/b.test.mjs', lint: 'true' }), []);
    assert.deepEqual(looser({ testFiles: undefined }), []);
    assert.deepEqual(looser({ typecheck: 'tsc', testAll: 'npm test' }, {}, {}), []);
  });
  it('another tests setting counts when a test that is there falls out of it', () => {
    const since = (tests: string) => loosenedSince({ configFrom: () => ({ tests: 'tests/**/*.test.ts' }), ruleKeys: [], config: { tests }, baselineFile: 'b.json', show: () => null, readText: () => null, paths: () => ['tests/a.test.ts', 'src/b.test.ts'] });
    assert.deepEqual(since('src/**/*.test.ts'), ['tests: changed from tests/**/*.test.ts to src/**/*.test.ts']);
    assert.deepEqual(since('**/*.test.ts'), []);
  });
});

describe('smoke walks made looser', () => {
  const walk = JSON.stringify({ critical: true, steps: [{ goto: '/' }, { click: 'Save' }] });
  it('flags a deleted walk, critical turned off, or fewer steps', () => {
    assert.deepEqual(looserSmoke(walk, null, 'tests/smoke/save.json'), ['tests/smoke/save.json: smoke walk deleted']);
    assert.deepEqual(looserSmoke(walk, JSON.stringify({ critical: false, steps: [{ goto: '/' }] }), 'tests/smoke/save.json'), [
      'tests/smoke/save.json: critical turned off',
      'tests/smoke/save.json: steps reduced 2 -> 1',
    ]);
  });
  it('allows adding steps or turning critical on', () => {
    assert.deepEqual(looserSmoke(walk, JSON.stringify({ critical: true, steps: [{ goto: '/' }, { click: 'Save' }, { see: 'Saved' }] }), 'tests/smoke/save.json'), []);
    assert.deepEqual(looserSmoke(JSON.stringify({ critical: false, steps: [{ goto: '/' }] }), walk, 'tests/smoke/save.json'), []);
    assert.deepEqual(looserSmoke(null, walk, 'tests/smoke/new.json'), []);
  });
});
