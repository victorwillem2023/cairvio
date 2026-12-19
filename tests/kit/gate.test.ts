// The workflow gate (workflow/tools): which tests a change touches, which layer rules a change breaks,
// which files grew too big. The pure parts are tested here with in-memory files; no git, no disk.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { importsOf, resolveImport, buildGraph, affectedTests, keepsTypeBraces } from '../../payload/workflow/tools/lib/graph.mjs';
import { globToRegExp, matchesAny } from '../../payload/workflow/tools/lib/glob.mjs';
import { findViolations, newViolations, violationLine } from '../../payload/workflow/tools/lib/boundaries.mjs';
import { allowanceUsed, byKind, isPlumbing, limitOf, namedTextFiles, plumbingIn, measureOf, oversize, sizeVerdict, takeAllowance, updateSizes, sizeNote, workLineCount } from '../../payload/workflow/tools/lib/size.mjs';
import { securityAdvice } from '../../payload/workflow/tools/lib/securityscan.mjs';
import { hostileAdvice } from '../../payload/workflow/tools/lib/hostilecheck.mjs';
import { addedRanges, reuseFindings, reuseFails } from '../../payload/workflow/tools/lib/likeness.mjs';
import { sourceReaders, sourceRoots, testAdvice, testsAdded } from '../../payload/workflow/tools/lib/testadvice.mjs';
import { countPatterns } from '../../payload/workflow/tools/lib/ratchet.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const GATE_SCRIPT = join(existsSync(resolve(import.meta.dirname, '..', 'tools'))
  ? resolve(import.meta.dirname, '..', 'tools')
  : resolve(import.meta.dirname, '../../payload/workflow/tools'), 'gate.mjs');
function gateRepo(fn: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-cli-'));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  try {
    mkdirSync(join(dir, 'workflow/config'), { recursive: true });
    writeFileSync(join(dir, 'workflow/config/project.json'), '{}\n');
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env });
    execFileSync('git', ['add', '-A'], { cwd: dir, env });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'init'], { cwd: dir, env });
    fn(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
import { changeSize, outgrewLine, reviewDue, reviewLine, securityYes } from '../../payload/workflow/tools/lib/reviewdue.mjs';

const files = (o: Record<string, string>) => new Map(Object.entries(o));

describe('glob matching', () => {
  it('** crosses folders, * stays inside one', () => {
    assert.ok(globToRegExp('src/core/**').test('src/core/a/b.ts'));
    assert.ok(globToRegExp('src/*.ts').test('src/a.ts'));
    assert.ok(!globToRegExp('src/*.ts').test('src/a/b.ts'));
    assert.ok(matchesAny('docs/GUIDE.md', ['**/*.md']));
  });
});

describe('reading imports', () => {
  it('finds static, type-only, re-export, side-effect and dynamic imports, also across lines', () => {
    const src = [
      "import a from './a';",
      "import type { B } from '../b';",
      "import {",
      '  c,',
      "} from './c';",
      "export * from './d';",
      "import './e';",
      "const f = await import('./f');",
      "import { readFileSync } from 'node:fs';",
    ].join('\n');
    assert.deepEqual(importsOf(src).sort(), ['../b', './a', './c', './d', './e', './f', 'node:fs']);
  });
  it('resolves extensionless, index and .js-for-.ts specifiers, and leaves packages alone', () => {
    const set = new Set(['src/a/x.ts', 'src/a/y/index.ts', 'src/b.ts']);
    assert.equal(resolveImport('src/a/z.ts', './x', set), 'src/a/x.ts');
    assert.equal(resolveImport('src/a/z.ts', './y', set), 'src/a/y/index.ts');
    assert.equal(resolveImport('src/a/z.ts', '../b.js', set), 'src/b.ts');
    assert.equal(resolveImport('src/a/z.ts', 'maplibre-gl', set), null);
  });
});

describe('affected tests', () => {
  const graph = buildGraph(
    files({
      'src/core/a.ts': 'export const a = 1;',
      'src/core/b.ts': "import { a } from './a';",
      'src/web/c.ts': "import { a } from '../core/a';",
      'src/core/lonely.ts': 'export const l = 1;',
      'tests/fakes.ts': "import { a } from '../src/core/a';",
      'tests/b.test.ts': "import '../src/core/b';",
      'tests/c.test.ts': "import '../src/web/c';",
      'tests/uses-fakes.test.ts': "import './fakes';",
      'tests/lonely.test.ts': "import '../src/core/lonely';",
      'tests/css.test.ts': "readFileSync(new URL('../src/web/styles.css', import.meta.url))",
    }),
    ['src/web/styles.css', 'src/core/a.ts', 'src/core/b.ts', 'src/web/c.ts', 'src/core/lonely.ts', 'tests/fakes.ts'],
  );
  const isTest = (f: string) => f.endsWith('.test.ts');

  it('a change to a core file selects every test that reaches it through any chain of imports', () => {
    const r = affectedTests(graph, ['src/core/a.ts'], { isTest });
    assert.deepEqual(r.tests, ['tests/b.test.ts', 'tests/c.test.ts', 'tests/uses-fakes.test.ts']);
    assert.equal(r.all, false);
  });
  it('a change nothing imports selects only the test for it, not the whole suite', () => {
    const r = affectedTests(graph, ['src/core/lonely.ts'], { isTest });
    assert.deepEqual(r.tests, ['tests/lonely.test.ts']);
  });
  it('a test file that changed runs itself', () => {
    const r = affectedTests(graph, ['tests/b.test.ts'], { isTest });
    assert.deepEqual(r.tests, ['tests/b.test.ts']);
  });
  it('a non-code file a test reads by name (styles.css) selects that test', () => {
    const r = affectedTests(graph, ['src/web/styles.css'], { isTest });
    assert.deepEqual(r.tests, ['tests/css.test.ts']);
  });
  it('an unknown non-code file runs everything, because the safe answer is all tests', () => {
    const r = affectedTests(graph, ['config/mystery.dat'], { isTest });
    assert.equal(r.all, true);
  });
  it('code the graph cannot read runs the tests testsNaming lists for it, or everything when one of them is gone', () => {
    const naming = { 'src/router/**': ['tests/b.test.ts', 'tests/lonely.test.ts'] };
    assert.deepEqual(affectedTests(graph, ['src/router/leg.rs'], { isTest, naming }), { tests: ['tests/b.test.ts', 'tests/lonely.test.ts'], all: false });
    assert.equal(affectedTests(graph, ['src/router/leg.rs'], { isTest }).all, true, 'not mapped: everything');
    assert.equal(affectedTests(graph, ['src/router/leg.rs'], { isTest, naming: { 'src/router/**': ['tests/gone.test.ts'] } }).all, true);
  });
  it('changes that cannot affect code (docs) select nothing', () => {
    const r = affectedTests(graph, ['docs/GUIDE.md'], { isTest, ignore: ['docs/**'] });
    assert.deepEqual(r.tests, []);
    assert.equal(r.all, false);
  });
});

describe('layer boundaries', () => {
  const rules = [
    { name: 'core is pure', from: 'src/core/**', forbid: ['src/web/**'], forbidNode: true },
    { name: 'web has no server', from: 'src/web/**', forbid: ['src/server/**'], forbidNode: false },
  ];
  const graph = buildGraph(
    files({
      'src/core/ok.ts': "import './helper';",
      'src/core/helper.ts': 'export {};',
      'src/core/bad.ts': "import '../web/ui';",
      'src/core/io.ts': "import { readFileSync } from 'node:fs';",
      'src/web/ui.ts': "import '../server/app';",
      'src/server/app.ts': 'export {};',
    }),
    [],
  );

  it('core importing web, or a node module, is a violation', () => {
    const v = findViolations(graph, rules).map((x) => x.key).sort();
    assert.deepEqual(v, [
      'core is pure|src/core/bad.ts|src/web/ui.ts',
      'core is pure|src/core/io.ts|node:fs',
      'web has no server|src/web/ui.ts|src/server/app.ts',
    ]);
  });
  it('a violation already in the baseline is accepted; a new one fails', () => {
    const all = findViolations(graph, rules);
    const fresh = newViolations(all, ['core is pure|src/core/bad.ts|src/web/ui.ts']);
    assert.equal(fresh.length, 2);
    assert.ok(!fresh.some((v) => v.key.includes('bad.ts')));
  });
  it('with reach, a folder never gets there through other files either, a lazy load aside, and the line names the chain', () => {
    const g = buildGraph(files({
      'src/phone/start.ts': "import '../shared/x';\nimport type { Map } from './map';\nconst later = () => import('./map');",
      'src/phone/map.ts': "import maplibre from 'maplibre-gl';",
      'src/shared/x.ts': "import '../screens/plan';",
      'src/screens/plan.ts': "import 'maplibre-gl';",
    }));
    const rule = { name: 'phone stays apart', from: 'src/phone/start.ts', forbid: ['src/screens/**'], forbidUse: ['maplibre-gl'], reach: true };
    assert.deepEqual(findViolations(g, [rule]).map(violationLine), [
      'phone stays apart: src/phone/start.ts -> src/shared/x.ts -> src/screens/plan.ts',
      'phone stays apart: src/phone/start.ts -> src/shared/x.ts -> src/screens/plan.ts -> maplibre-gl',
    ]);
    assert.deepEqual(findViolations(g, [{ ...rule, reach: false }]), [], 'one step deep sees nothing');
    assert.deepEqual(findViolations(g, [{ ...rule, allow: ['src/screens/plan.ts'] }]), [], 'an allowed front door: what is behind it is its own');
    assert.deepEqual(findViolations(g, [{ name: 'map later', from: 'src/phone/start.ts', forbid: ['src/phone/map.ts'], reach: true }]), []);
  });
  it('with reach, a package or Node module loaded only later is not counted, for any file; one loaded now still is', () => {
    const g = buildGraph(files({
      'src/phone/start.ts': "import '../shared/card';\nimport '../shared/disk';\nimport '../shared/both';\nconst gl = () => import('maplibre-gl');",
      'src/shared/card.ts': "import type { Map } from 'maplibre-gl';\nexport const load = () => import('maplibre-gl');",
      'src/shared/disk.ts': "export const read = () => import('node:fs');",
      'src/shared/both.ts': "import { readFileSync } from 'fs';\nexport const later = () => import('node:fs');",
    }));
    const rule = { name: 'phone stays apart', from: 'src/phone/start.ts', forbidUse: ['maplibre-gl'], forbidNode: true, reach: true };
    assert.deepEqual(findViolations(g, [rule]).map(violationLine), ['phone stays apart: src/phone/start.ts -> src/shared/both.ts -> node:fs'], 'fs is loaded now by both.ts');
    // without reach the file's own imports all count, a later one too, as before
    assert.deepEqual(findViolations(g, [{ ...rule, reach: false }]).map(violationLine), ['phone stays apart: src/phone/start.ts imports maplibre-gl']);
  });
  it('with reach, an import only for types is not followed, as the browser never loads it; one for a value still is', () => {
    const g = buildGraph(files({
      'src/phone/start.ts': "import type { Plan } from '../shared/plan';\nimport { type Route, type Stop } from '../shared/route';\nexport type { Pin } from '../shared/pin';\nimport { fit } from '../shared/fit';\nimport type { Kind } from '../screens/kind';",
      'src/shared/plan.ts': "import '../screens/plan';",
      'src/screens/plan.ts': "import 'maplibre-gl';",
      'src/screens/kind.ts': "import 'maplibre-gl';",
      'src/shared/route.ts': "import '../screens/plan';",
      'src/shared/pin.ts': "import '../screens/plan';",
      'src/shared/fit.ts': "import type { LngLat } from 'maplibre-gl';\nexport type Box = number[]\nimport { zoom } from '../screens/zoom'",
      'src/screens/zoom.ts': 'export const zoom = 1;',
    }));
    const rule = { name: 'phone stays apart', from: 'src/phone/start.ts', forbid: ['src/screens/**'], forbidUse: ['maplibre-gl'], reach: true };
    // the file's own type import still counts, as without reach; what is behind it is not loaded
    assert.deepEqual(findViolations(g, [rule]).map(violationLine), ['phone stays apart: src/phone/start.ts -> src/shared/fit.ts -> src/screens/zoom.ts', 'phone stays apart: src/phone/start.ts imports src/screens/kind.ts']);
    assert.deepEqual(findViolations(g, [{ ...rule, reach: false }]).map(violationLine), ['phone stays apart: src/phone/start.ts imports src/screens/kind.ts']);
    // with verbatimModuleSyntax, `import { type Route }` stays `import {}`: route.ts is loaded
    // (also when a package's base sets it: create-vue's tsconfig extends @vue/tsconfig)
    const tsconfigs: Record<string, string> = { 'tsconfig.json': '{ "extends": "@vue/tsconfig/tsconfig.dom.json" }', 'node_modules/@vue/tsconfig/tsconfig.dom.json': '{ "compilerOptions": { "verbatimModuleSyntax": true } }' };
    assert.equal(keepsTypeBraces(undefined, (f) => (f === 'tsconfig.json' ? '{}' : null)), false);
    for (const o of ['"erasableSyntaxOnly": true', '"importsNotUsedAsValues": "preserve"']) assert.equal(keepsTypeBraces(undefined, (f) => (f === 'tsconfig.json' ? `{ "compilerOptions": { ${o} } }` : null)), true, `${o}: Node keeps it`);
    const app: Record<string, string> = { 'web/tsconfig.json': '{ "extends": "@vue/tsconfig/tsconfig.dom.json" }', 'web/node_modules/@vue/tsconfig/tsconfig.dom.json': '{ "compilerOptions": { "verbatimModuleSyntax": true } }' };
    assert.equal(keepsTypeBraces([{ root: 'web' }], (f) => app[f] ?? null), true, "an app's own node_modules");
    const kept = buildGraph(g.files, [], { keepBraces: keepsTypeBraces(undefined, (f) => tsconfigs[f] ?? null) });
    assert.ok(findViolations(kept, [rule]).map(violationLine).includes('phone stays apart: src/phone/start.ts -> src/shared/route.ts -> src/screens/plan.ts'));
    // loaded too: a default import named `type`, a value named `type` renamed, a comment in the braces, a Node module under its other spelling
    const g2 = buildGraph(files({
      'src/phone/start.ts': "import type, { fit } from '../screens/fit';\nimport { type as kind } from '../screens/kinds';\nimport {\n  pan, // export type Box later\n} from '../screens/pan';\nimport type { Server } from 'http';\nimport { createServer } from 'node:http';",
      'src/screens/fit.ts': '', 'src/screens/kinds.ts': '', 'src/screens/pan.ts': '',
    }));
    assert.deepEqual(findViolations(g2, [{ ...rule, forbidNode: true }]).map(violationLine).sort(), ['node:http', 'src/screens/fit.ts', 'src/screens/kinds.ts', 'src/screens/pan.ts'].map((t) => `phone stays apart: src/phone/start.ts imports ${t}`));
    assert.deepEqual(findViolations(g2, [{ name: 'no http', from: 'src/phone/start.ts', forbidUse: ['http'], reach: true }]).map((v) => v.target), ['http']);
  });
});

describe('file size', () => {
  const lines = (n: number) => 'x\n'.repeat(n);
  it('reads a stylesheet or page only when a glob names its ending, and counts its lines that are not blank, a comment or a brace', () => {
    const paths = ['src/web/css/a.css', 'src/web/b.css', 'src/web/logo.png', 'src/web/page.html', 'src/web/c.scss'];
    assert.deepEqual(namedTextFiles(paths, ['src/web/css/*.css', 'src/**', 'src/**/*.{html,ts}'], matchesAny), ['src/web/css/a.css', 'src/web/page.html']);
    const css = 'a {\n  color: red;\n  /* why */\n}\n\n';
    assert.deepEqual(oversize(files({ 'src/web/css/a.css': css, 'src/a.ts': 'x: number;\ny: string;\n' }), 1, byKind(workLineCount)), { 'src/web/css/a.css': 2 });
    const red = (include: string[]) => ({ name: include[0], include, patterns: ['red'] });
    assert.deepEqual(countPatterns(files({ 'src/web/css/a.css': css, 'src/a.ts': "'red'" }), [red(['src/**']), red(['src/**/*.css'])], (f: string) => f.endsWith('.ts')), { 'src/**': 1, 'src/**/*.css': 1 }, 'each rule reads a stylesheet only when it names .css');
    assert.deepEqual(countPatterns(files({ 'src/a.html': 'red' }), [red(['src/**'])], (f: string) => f.endsWith('.html')), { 'src/**': 1 }, 'a page the project reads as code, as before');
    assert.deepEqual(['  color: red;', '/* why */'].map(plumbingIn('src/a.css')), [false, true], 'a property is work in a stylesheet');
  });
  it('a new file over the limit still fails', () => {
    const sizes = oversize(files({ 'src/a.ts': lines(500), 'src/b.ts': lines(600), 'src/c.ts': lines(10) }), 400);
    assert.deepEqual(sizes, { 'src/a.ts': 500, 'src/b.ts': 600 });
    const w = sizeVerdict({ ...sizes, 'src/new.ts': 401 }, { 'src/a.ts': 500, 'src/b.ts': 600 });
    assert.deepEqual(w.failing, [{ file: 'src/new.ts', lines: 401 }]);
  });
  it('a baselined file that grows now fails the size check', () => {
    const v = sizeVerdict({ 'src/a.ts': 500, 'src/b.ts': 600 }, { 'src/a.ts': 500, 'src/b.ts': 550 });
    assert.deepEqual(v.failing, [{ file: 'src/b.ts', was: 550, lines: 600 }]);
    assert.deepEqual(v.grown, [{ file: 'src/b.ts', was: 550, now: 600 }]);
  });
  it('a baselined file that shrinks or stays the same passes', () => {
    const v = sizeVerdict({ 'src/a.ts': 500, 'src/b.ts': 520 }, { 'src/a.ts': 500, 'src/b.ts': 550 });
    assert.deepEqual(v.failing, []);
    assert.deepEqual(v.grown, []);
  });
  it('--update-baseline refuses to raise a number and names the file', () => {
    const r = updateSizes({ 'src/a.ts': 450, 'src/b.ts': 700, 'src/new.ts': 410 }, { 'src/a.ts': 500, 'src/b.ts': 600 }, null);
    assert.equal(r.ok, false);
    assert.deepEqual(r.raised.map((x: { file: string }) => x.file), ['src/b.ts', 'src/new.ts']);
    assert.equal(r.next, undefined);
  });
  it('--update-baseline lowers numbers and drops files that are now small', () => {
    const r = updateSizes({ 'src/a.ts': 450 }, { 'src/a.ts': 500, 'src/gone.ts': 900 }, null);
    assert.equal(r.ok, true);
    assert.deepEqual(r.next, { 'src/a.ts': 450 });
  });
  it('--update-baseline with --allow-growth raises it and prints the reason', () => {
    const r = updateSizes({ 'src/b.ts': 610 }, { 'src/b.ts': 600 }, 'import rewrite');
    assert.equal(r.ok, true);
    assert.deepEqual(r.next, { 'src/b.ts': 610 });
    assert.match(r.message ?? '', /import rewrite/);
    assert.match(r.message ?? '', /src\/b\.ts 600 -> 610/);
  });
  it('the gate command refuses to raise a number without --allow-growth', () => {
    gateRepo((dir) => {
      const r = spawnSync(process.execPath, [GATE_SCRIPT, '--update-baseline', '--allow-growth'], { cwd: dir, encoding: 'utf8' });
      assert.notEqual(r.status, 0);
      assert.match(r.stdout + r.stderr, /reason/);
    });
  });
  it('--update-baseline keeps the reason of a file that is still big', () => {
    const r = updateSizes({ 'src/a.ts': 450, 'src/b.ts': 600 }, { 'src/a.ts': 500, 'src/b.ts': 600 }, null, { 'src/a.ts': 'one parser, one job' });
    assert.equal(r.ok, true);
    assert.deepEqual(r.nextReasons, { 'src/a.ts': 'one parser, one job' });
  });
  it('--update-baseline drops the reason of a file that is no longer big', () => {
    const r = updateSizes({ 'src/a.ts': 450 }, { 'src/a.ts': 500, 'src/gone.ts': 900 }, null, { 'src/a.ts': 'keep', 'src/gone.ts': 'old reason' });
    assert.deepEqual(r.nextReasons, { 'src/a.ts': 'keep' });
    const none = updateSizes({ 'src/a.ts': 450 }, { 'src/a.ts': 500, 'src/gone.ts': 900 }, null, { 'src/gone.ts': 'old reason' });
    assert.deepEqual(none.nextReasons, {});
  });
  it('counts the lines that hold work: plumbing (imports, fields, new X(ctx), one-line pass-throughs) is not counted', () => {
    const switchboard = ["import { Refining } from './refining';", '', 'export class Controller {', '  private refining: Refining;', '  // one line per action', '  constructor(ctx: Ctx) {', '    this.refining = new Refining(ctx);', '  }', '  another() { return this.refining.another(); }', '  undo = () => this.refining.undo();', '  plan(goal: Goal) {', '    const weeks = goal.weeks * 2;', '    return weeks > 10 ? this.long(weeks) : this.short(weeks);', '  }', '}', ''].join('\n');
    assert.equal(workLineCount(switchboard), 5, 'the class and constructor lines, and the three lines of plan');
    assert.equal(isPlumbing('  another() { this.count++; return this.refining.another(); }'), false, 'a pass-through that also does something is work');
    for (const work of ['  timeout: 5000,', '  total: price * qty + tax,', '  default: break;', '  count: items.length,']) assert.equal(isPlumbing(work), false, `an object property or a case label is work: ${work}`);
    for (const field of ['  cache: Map<string, Plan>;', '  mode: Mode | null;', '  items: Item[];']) assert.equal(isPlumbing(field), true, `a typed field: ${field}`);
    assert.notEqual(measureOf({ sizes: { 'src/a.ts': 500 } }), workLineCount, 'an older baseline keeps counting every line');
    assert.equal(measureOf(null), workLineCount, 'a first baseline counts work lines');
    assert.equal(limitOf({ maxLines: 400 }), 240, 'work lines have a lower limit: a 400-line file holds about 240');
    assert.equal(limitOf({ maxLines: 400, maxWorkLines: 300 }), 300);
    assert.equal(limitOf({ maxLines: 400 }, measureOf({ sizes: { 'a.ts': 1 } })), 400, 'counting every line keeps maxLines');
    assert.equal(measureOf({ sizeMeasure: 'work', sizes: { 'src/a.ts': 500 } }), workLineCount);
  });
  it('a big file may grow by its allowance a card, tracked with the card, until the total says it needs its split', () => {
    const base = { sizes: { 'src/c.ts': 600 } };
    const v = sizeVerdict({ 'src/c.ts': 604 }, base.sizes, {}, { allowance: 5, total: 25, used: {} });
    assert.deepEqual([v.failing.length, v.allowed.map((a) => a.by)], [0, [4]]);
    const after = takeAllowance(base, v.allowed, '547');
    assert.deepEqual(after, { sizes: { 'src/c.ts': 604 }, allowed: { 'src/c.ts': [{ card: '547', lines: 4 }] } });
    assert.equal(sizeVerdict({ 'src/c.ts': 611 }, after.sizes, {}, { allowance: 5, total: 25, used: allowanceUsed(after.allowed) }).failing.length, 1, 'more than the allowance a card');
    const full = sizeVerdict({ 'src/c.ts': 608 }, after.sizes, {}, { allowance: 5, total: 25, used: { 'src/c.ts': 22 } });
    assert.equal(full.failing[0].capped, true, 'the total is used: it needs its split card');
    assert.equal(sizeVerdict({ 'src/c.ts': 601 }, base.sizes).failing.length, 1, 'no allowance set: growth fails as before');
  });
  it('a reason for a file that is not in the size list fails the size check', () => {
    const v = sizeVerdict({ 'src/a.ts': 500 }, { 'src/a.ts': 500 }, { 'src/a.ts': 'ok', 'src/small.ts': 'stale' });
    assert.deepEqual(v.stale, ['src/small.ts']);
    assert.equal(sizeVerdict({ 'src/a.ts': 500 }, { 'src/a.ts': 500 }).stale.length, 0);
  });
  it('the size note counts the files that have a reason', () => {
    const sizes = { 'src/a.ts': 500, 'src/b.ts': 600 };
    const v = sizeVerdict(sizes, sizes, { 'src/a.ts': 'one job' });
    assert.equal(sizeNote(sizes, v, { 'src/a.ts': 'one job' }), '2 big files, 1 with a reason, none grown');
  });
  it('a file that got smaller than the limit drops out of the baseline list', () => {
    const v = sizeVerdict({ 'src/a.ts': 500 }, { 'src/a.ts': 500, 'src/gone.ts': 900 });
    assert.deepEqual(v.shrunk, ['src/gone.ts']);
  });
});

describe('security-review advice', () => {
  const diffOf = (file: string, ...added: string[]) =>
    [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, '@@ -1,0 +1 @@', ...added.map((l) => '+' + l)].join('\n');

  it('advises a security-review when the diff adds an outbound fetch in src', () => {
    const a = securityAdvice(diffOf('src/server/x.ts', 'const r = await fetch(url);'));
    assert.deepEqual(a, ['advice: src/server/x.ts adds an outbound fetch: run the security-review skill before --finish']);
  });
  it('advises a security-review when the diff adds a server route in src/server', () => {
    const a = securityAdvice(diffOf('src/server/app.ts', "if (url.pathname === '/api/upload') {"));
    assert.deepEqual(a, ['advice: src/server/app.ts adds a server route: run the security-review skill before --finish']);
  });
  it('advises on a file read, and ignores comments and removed lines', () => {
    assert.equal(securityAdvice(diffOf('src/server/y.ts', 'const t = readFileSync(p);')).length, 1);
    assert.deepEqual(securityAdvice(diffOf('src/server/y.ts', '// calls fetch(url) later')), []);
    const removed = ['--- a/src/a.ts', '+++ b/src/a.ts', '@@ -1 +0,0 @@', '-await fetch(u);'].join('\n');
    assert.deepEqual(securityAdvice(removed), []);
  });
  it('says nothing for a diff that only changes tests or docs', () => {
    const diff = diffOf('tests/x.test.ts', 'await fetch(u);') + '\n' + diffOf('docs/GUIDE.md', 'fetch(url)');
    assert.deepEqual(securityAdvice(diff), []);
  });
  it('advice does not make the gate fail', () => {
    gateRepo((dir) => {
      const r = spawnSync(process.execPath, [GATE_SCRIPT, '--advice', '--base', 'HEAD'], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 0);
      // the advice, and what is loosened when the phase loosens anything (a prototype does)
      for (const l of r.stdout.split('\n').filter(Boolean)) assert.match(l, /^(advice: |levels \(workflow\/levels\.json, phase )/);
    });
  });
});

describe('hostile-input advice', () => {
  const diffOf = (file: string, ...added: string[]) =>
    [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, '@@ -1,0 +1 @@', ...added.map((l) => '+' + l)].join('\n');

  it('advises a hostile-input test when the diff reads input in src/server and adds no refusal test', () => {
    const a = hostileAdvice(diffOf('src/server/x.ts', 'const data = JSON.parse(await res.text());'));
    assert.deepEqual(a, ['advice: src/server/x.ts reads input but no new test says what it refuses']);
  });
  it('says nothing when the diff adds a test named for what it refuses', () => {
    const diff = diffOf('src/server/x.ts', 'const data = JSON.parse(text);') + '\n' +
      diffOf('tests/x.test.ts', "  it('refuses a page over 13 MB', () => {");
    assert.deepEqual(hostileAdvice(diff), []);
    for (const word of ['rejects', 'caps', 'too large', 'hostile']) {
      const d = diffOf('src/core/y.ts', 'readFileSync(p)') + '\n' + diffOf('tests/y.test.ts', `test('${word} it', () => {`);
      assert.deepEqual(hostileAdvice(d), [], word);
    }
  });
  it('says nothing for a diff outside src/core, src/server and src/server', () => {
    const diff = diffOf('src/web/x.ts', 'JSON.parse(s)') + '\n' + diffOf('src/pipeline/z.ts', 'await fetch(u)') + '\n' + diffOf('src/core/c.ts', '// JSON.parse(x)');
    assert.deepEqual(hostileAdvice(diff), []);
  });
  it('advice does not make the gate fail', () => {
    gateRepo((dir) => {
      const r = spawnSync(process.execPath, [GATE_SCRIPT, '--advice', '--base', 'HEAD'], { cwd: dir, encoding: 'utf8' });
      assert.equal(r.status, 0);
      // the advice, and what is loosened when the phase loosens anything (a prototype does)
      for (const l of r.stdout.split('\n').filter(Boolean)) assert.match(l, /^(advice: |levels \(workflow\/levels\.json, phase )/);
    });
  });
});

describe('reuse-before-new advice', () => {
  const fn = (name: string) => [`export function ${name}(list) {`, '  const kept = list.filter((x) => x.ok && x.km > 0);', '  const total = kept.reduce((s, x) => s + x.km, 0);', '  const most = kept.reduce((m, x) => Math.max(m, x.km), 0);', '  if (!kept.length) return null;', '  const mean = total / kept.length;', '  return { total, most, mean };', '}'];
  it('a function the diff adds that looks like one already there is one advice line naming that home', () => {
    const files = new Map([['src/core/exit.ts', fn('chooseExit').join('\n')], ['src/core/to-route.ts', fn('pickExit').join('\n')]]);
    const diff = ['diff --git a/src/core/to-route.ts b/src/core/to-route.ts', '--- a/src/core/to-route.ts', '+++ b/src/core/to-route.ts', '@@ -0,0 +1,8 @@', ...fn('pickExit').map((l) => '+' + l)].join('\n');
    const lines = reuseFails(reuseFindings(files, addedRanges(diff)));
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^src\/core\/to-route\.ts:1 pickExit looks like chooseExit \(\d+% alike\), whose home is src\/core\/exit\.ts:1 \(chooseExit\)$/);
  });
});

describe('advice on the tests a change adds', () => {
  const all = (text: string) => new Set(text.split('\n').map((_, i) => i + 1));
  const bug = "import { climb } from '../src/climb/up';\nit('a bug', () => {\n  assert.equal(climb(1).say, 'You climb 300 metres before lunch');\n  assert.equal(climb(1).m, 300, 'the climb before lunch is short');\n});";
  const old = "import { climb } from '../src/climb/up';\nimport { down } from '../src/climb/down';\nit('a', () => {});\nit('b', () => {});";
  const reads = "it('stays small', () => {\n  const t = readFileSync(join(root, 'src', 'web', 'boot.ts'), 'utf8');\n  readFileSync('dist/index.html', 'utf8');\n});";
  const g = buildGraph(files({ 'src/climb/up.ts': '', 'src/climb/down.ts': '', 'tests/bug-123.test.ts': bug, 'tests/climbs.test.ts': old, 'tests/boot.test.ts': reads }));
  const run = (prototype: boolean) => testAdvice({ tests: new Map([['tests/bug-123.test.ts', bug], ['tests/climbs.test.ts', old], ['tests/boot.test.ts', reads]]),
    added: new Map([['tests/bug-123.test.ts', all(bug)], ['tests/boot.test.ts', all(reads)]]), fresh: ['tests/bug-123.test.ts'], imports: g.imports,
    isSource: (f: string) => f.startsWith('src/'), roots: sourceRoots({ size: { include: ['src/**/*.ts', 'tests/**'] } }), prototype });
  it('names the file to join, the test that reads the source, and (in a prototype) the whole sentence, never the message', () => {
    assert.deepEqual(run(true), [
      'advice: tests/bug-123.test.ts is a new test file with 1 test, and tests/climbs.test.ts already tests the same part: add it there',
      'advice: tests/bug-123.test.ts:3 compares a whole sentence ("You climb 300 metres before lunch"): check the fact in it (the number, the unit, the day), so new words do not break the test',
      'advice: tests/boot.test.ts:2 reads the source as text: what the code looks like (which file imports which, how long a file is, a pattern that may not come back) is a gate rule (boundaries with "reach", ratchets, size in workflow/config/rules.json), not a test',
    ]);
    assert.equal(run(false).length, 2, 'the sentence only while prototyping');
  });
  it('lists the test files that read the source, most first, for npm run health', () => {
    const twice = "readFileSync('src/a.ts', 'utf8');\nreadFileSync('src/b.ts', 'utf8');";
    assert.deepEqual(sourceReaders(new Map([['tests/boot.test.ts', reads], ['tests/two.test.ts', twice], ['tests/climbs.test.ts', old]]), ['src']),
      [{ file: 'tests/two.test.ts', lines: 2 }, { file: 'tests/boot.test.ts', lines: 1 }]);
  });
  it('counts the new test files and the tests the commits added, less the ones taken out, and only the project\'s own', () => {
    const patch = ['commit a1', 'diff --git a/tests/climbs.test.ts b/tests/climbs.test.ts', 'new file mode 100644', '--- /dev/null', '+++ b/tests/climbs.test.ts', "+it('a', () => {});", "+test('b', () => {});",
      'commit b2', 'diff --git a/tests/old.test.ts b/tests/old.test.ts', 'deleted file mode 100644', "-it('c', () => {});",
      'diff --git a/workflow/tests/gate.test.ts b/workflow/tests/gate.test.ts', "+it('kit', () => {});",
      'commit c3', 'diff --git a/tests/a.test.ts b/tests/phone.test.ts', 'similarity index 90%', 'rename from tests/a.test.ts', "+it('d', () => {});",
      'diff --git "a/tests/caf\\303\\251_test.py" "b/tests/caf\\303\\251_test.py"', 'new file mode 100644', '+def test_menu():', '+async def test_bill():',
      'diff --git a/tests/route.rs b/tests/route.rs', '+#[test]', '+#[tokio::test]'].join('\n');
    assert.deepEqual(testsAdded(patch, (f: string) => !f.startsWith('workflow/')), { commits: 3, files: 2, tests: 6 }, 'a rename is no new file; Python and Rust tests count');
  });
});

describe('the review: and outgrew: lines (the size of the change, not only its label)', () => {
  const at = { lines: 800, files: 25 };
  it('says a 900-line change on a card labelled small is due, and a 100-line one is not', () => {
    const big = { lines: 900, files: 12 };
    assert.match(reviewLine(reviewDue({ size: big, effort: 'small', at }), { size: big, effort: 'small' }), /^review: due \(900 lines in 12 files, from 800 lines or 25 files.*the label says small\)$/);
    const small = { lines: 100, files: 3 };
    assert.equal(reviewLine(reviewDue({ size: small, effort: 'small', at }), { size: small, effort: 'small' }), 'review: not due (100 lines in 3 files; the label says small)');
  });
  it('counts 25 files as enough on their own, and keeps the label rule under the size', () => {
    assert.ok(reviewDue({ size: { lines: 200, files: 25 }, at }).due);
    assert.match(reviewDue({ size: { lines: 50, files: 2 }, effort: 'large', label: true, at }).why[0], /a large card/);
  });
  it('is due for a file that keeps coming back, a security trigger or a sensitive file, and never by size without a threshold', () => {
    const size = { lines: 10, files: 1 };
    assert.match(reviewDue({ size, back: ['src/foot.ts'] }).why[0], /src\/foot.ts, which keeps coming back/);
    assert.ok(reviewDue({ size, security: true }).due);
    assert.ok(reviewDue({ size, sensitive: ['src/pay.ts'] }).due);
    assert.ok(!reviewDue({ size: { lines: 5000, files: 90 }, at: null }).due);
    assert.match(reviewDue({ size: { lines: 600, files: 3 }, at: { lines: 500 } }).why[0], /from 500 lines a change is reviewed$/);
  });
  it("reads the security triggers: a yes answer counts, the template's 'If yes' does not", () => {
    assert.ok(securityYes('## Security triggers\nNew endpoint? no.\nA call to an outside service? yes. Its plan\n## Next\nx? yes'));
    assert.ok(!securityYes('## Security triggers\nNew endpoint, file reader? no. If yes: limits\n## Next\nA call? yes'));
    assert.ok(!securityYes('## Security triggers\nUntrusted input read? yes/no.\nA hot path? yes / no'));
  });
  it('counts only files with changed lines', () => {
    assert.deepEqual(changeSize([{ file: 'a.ts', lines: 3 }, { file: 'b.png', lines: 0 }]), { lines: 3, files: 1 });
  });
  it('says a session with no spec outgrew the light route past the size, on a deleted source file or a removed dependency', () => {
    const size = { lines: 1400, files: 40 };
    assert.equal(outgrewLine({ size, at }), 'outgrew: 1,400 lines in 40 files and no spec: say the plan to the owner before going on (/work, step 3)');
    assert.match(outgrewLine({ size: { lines: 30, files: 2 }, at, deleted: ['src/overpass.ts'] }) ?? '', /src\/overpass.ts deleted/);
    assert.match(outgrewLine({ size: { lines: 30, files: 2 }, at, removed: ['overpass-client'] }) ?? '', /overpass-client taken out/);
    assert.equal(outgrewLine({ size, at, spec: true }), null);
    assert.equal(outgrewLine({ size: { lines: 30, files: 2 }, at }), null);
  });
});
