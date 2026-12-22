// End-to-end build loop with fake host/check/review layers in disposable git worktrees (offline).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, relative, resolve } from 'node:path';
import { approvalScope, normalizeUsage, remoteRoles, runBuildLoop } from '../payload/workflow/tools/lib/buildrunner.mjs';
import {
  acquireLoopLock, assertSafePath, headSha, loadState, loopPaths, restoreSnapshot, saveState, snapshotDigest, snapshotWorkspace, writeSnapshot,
} from '../payload/workflow/tools/lib/buildstate.mjs';
import { validateInitialScope } from '../payload/workflow/tools/lib/buildrepair.mjs';

const kit = resolve(import.meta.dirname, '..');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function loopConfig({ maxRetries = 2, retryEnabled = true, maxCompilerCorrections = 1, coderAvailable = true, reviewRole = 'flash', coderFallback = null, difficultRetry = { maxOutputTokens: 16384, maxUses: 1, on: ['outputTruncated', 'reasoningLimitWithFailure', 'progressWithFailures'] } } = {}) {
  const overrides = { complexBuild: 'coder', repair: 'coder', escalation: 'flash', independentReview: reviewRole };
  return {
    models: {
      sub: { model: 'sub-model', opencode: 'vendor/sub', effort: 'providerDefault', available: true, local: false, timeoutSeconds: 60 },
      flash: { model: 'flash-model', opencode: 'vendor/flash', effort: 'providerDefault', local: false, timeoutSeconds: 60 },
      coder: { model: 'coder-model', opencode: 'local/coder', effort: 'high', local: true, timeoutSeconds: 30, variants: { high: { base: 'high-8k', raised: 'high-16k' } }, contextTokens: 32768, available: coderAvailable, ...(coderFallback ? { fallbacks: coderFallback } : coderAvailable ? {} : { fallbacks: ['flash'] }) },
    },
    assignments: { work: 'flash', build: 'coder', debug: 'coder', review: reviewRole },
    overrides,
    defaultProfile: 'budget',
    profiles: {
      budget: { assignments: { work: 'flash', build: 'coder', debug: 'coder', review: reviewRole }, overrides },
      cloud: { assignments: { work: 'flash', build: 'sub', debug: 'sub', review: reviewRole }, overrides: { complexBuild: 'sub', repair: 'sub', escalation: 'sub', independentReview: reviewRole } },
    },
    retry: {
      enabled: retryEnabled, maxRetries, maxMinutes: 8, stopOnRepeatedFailure: true, stopOnRegression: true,
      targeted: { enabled: true, allowGeneratedTestRepair: true, maxFiles: 1, maxFeedbackChars: 4000, maxCompilerCorrections }, maxContinuations: 0,
    },
    localCoding: { maxEffort: 'high', maxOutputTokens: 8192, ...(difficultRetry ? { difficultRetry } : {}) },
  };
}

function makeProject(t, opts = {}) {
  const root = mkdtempSync(join(tmpdir(), 'kit-loop-'));
  const main = join(root, 'main');
  mkdirSync(main);
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  git(main, 'init', '-q', '-b', 'main');
  git(main, 'config', 'user.email', 'test@example.invalid');
  git(main, 'config', 'user.name', 'Test');
  const write = (rel, text) => { const p = join(main, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, text); };
  write('package.json', JSON.stringify({ name: 'loop-demo', private: true, type: 'module' }, null, 2));
  write('workflow/config/models.json', JSON.stringify(opts.decomposition ? { ...loopConfig(opts), localCoding: { ...loopConfig(opts).localCoding, decomposition: opts.decomposition } } : loopConfig(opts), null, 2));
  write('workflow/levels.json', JSON.stringify({ phase: 'prototype' }, null, 2));
  write('workflow/config.json', JSON.stringify({
    commands: { typecheck: 'node scripts/typecheck.mjs', testAll: 'node scripts/test-all.mjs' },
    tests: 'tests/**/*.test.js',
    checks: [{ name: 'lint', command: 'node scripts/lint.mjs', when: ['src/**', 'tests/**'] }],
    sensitive: { paths: [] }, board: {},
  }, null, 2));
  write('scripts/typecheck.mjs', `import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
function walk(d) { return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
const files = ['src', 'tests'].filter((d) => { try { return statSync(d).isDirectory(); } catch { return false; } }).flatMap(walk);
let bad = 0;
for (const f of files) if (readFileSync(f, 'utf8').includes('TS_ERROR')) { console.log(relative(process.cwd(), f).replace(/\\\\/g, '/') + '(1,1): error TS2322: Type mismatch'); bad++; }
process.exit(bad ? 1 : 0);
`);
  write('scripts/lint.mjs', `import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
function walk(d) { return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
const files = ['src', 'tests'].filter((d) => { try { return statSync(d).isDirectory(); } catch { return false; } }).flatMap(walk);
let bad = 0;
for (const f of files) if (readFileSync(f, 'utf8').includes('LINT_ERROR')) { console.log(relative(process.cwd(), f).replace(/\\\\/g, '/') + ':1:1 LINT_ERROR'); bad++; }
process.exit(bad ? 1 : 0);
`);
  write('scripts/test-all.mjs', `import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
function walk(d) { return readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; }); }
const files = statSync('tests') ? walk('tests').filter((f) => f.endsWith('.test.js')) : [];
const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
const r = spawnSync(process.execPath, ['--test', '--test-reporter=./workflow/tools/lib/quiet-reporter.mjs', ...files], { stdio: 'inherit', env });
process.exit(r.status ?? 1);
`);
  write('workflow/tools/gate.mjs', `import { spawnSync } from 'node:child_process';
for (const c of ['node scripts/typecheck.mjs', 'node scripts/test-all.mjs', 'node scripts/lint.mjs']) {
  const r = spawnSync(c, { shell: true, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
process.exit(0);
`);
  mkdirSync(join(main, 'workflow/tools/lib'), { recursive: true });
  copyFileSync(join(kit, 'payload/workflow/tools/lib/quiet-reporter.mjs'), join(main, 'workflow/tools/lib/quiet-reporter.mjs'));
  write('src/calc.js', 'export function add(a, b) { return a + b; }\nexport function sub(a, b) { return a - b; }\n');
  write('tests/calc.test.js', `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { add, sub } from '../src/calc.js';\n\ntest('adds two numbers', () => { assert.equal(add(2, 3), 5); });\ntest('subtracts two numbers', () => { assert.equal(sub(5, 2), 3); });\n`);
  write('workflow/specs/topic.md', opts.spec ?? `# Spec: loop\n\nOwner approval: approved on 2026-12-18\nEnd state: calc helpers work.\n\n## Files that change\n- \`src/calc.js\`\n- \`tests/generated.test.js\`\n\n## What the user sees\n- Value: adds 2 + 3 = 5.\n`);
  git(main, 'add', '-A');
  git(main, 'commit', '-q', '-m', 'base');
  const dir = join(root, 'session');
  git(main, 'worktree', 'add', '-q', '-b', 'topic', dir, 'main');
  git(main, 'config', 'branch.topic.card', '12');
  git(main, 'config', 'branch.topic.kitApproved', '2026-12-18');
  return { root, main, dir, write: (rel, text) => { const p = join(dir, rel); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, text); }, read: (rel) => readFileSync(join(dir, rel), 'utf8') };
}

const generatedFaulty = `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { add } from '../src/calc.js';\n\ntest('generated adds', () => {\n  assert.equal(add(2, 2), 5);\n});\n`;
const generatedFixed = `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { add } from '../src/calc.js';\n\ntest('generated adds', () => {\n  assert.equal(add(2, 3), 5);\n});\n`;
const generatedBadType = `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { add } from '../src/calc.js';\n\ntest('generated adds', () => {\n  assert.equal(add(2, 2 TS_ERROR), 5);\n});\n`;
const cleanVerdict = () => ({ requirements: 'ok', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'ok', findings: [], host: 'fake', model: 'review-model' });
function okResult(request, extra = {}) {
  return { ok: true, exitCode: 0, signal: null, timedOut: false, failure: null, finishReason: 'stop', truncated: false, observedModel: request.providerId, observedCap: null, reasoningLimit: false, stepStarts: 1, seconds: 0.01, events: [{ type: 'step_start', stepStart: true, at: 1 }, { type: 'finish', finishReason: 'stop', model: request.providerId, at: 2 }], usage: [], ...extra };
}
function scriptedHost(actions) {
  const calls = [];
  const host = async (args) => {
    const i = calls.length;
    calls.push({ request: args.request, prompt: args.prompt, title: args.title });
    const action = actions[i];
    if (!action) throw new Error('unexpected extra writer call #' + (i + 1));
    return action({ ...args, index: i, calls });
  };
  return { host, calls };
}
function depsWith(host, extra = {}) {
  const reviews = [];
  const review = async (ctx) => { reviews.push(ctx); if (extra.review) return extra.review(ctx, reviews.length - 1); return { verdict: cleanVerdict(), ctx: null, seconds: 0 }; };
  return { deps: { host, review, ...(extra.deps ?? {}) }, reviews };
}
const writeCalc = (p, addBody, subBody = 'return a - b;') => p.write('src/calc.js', `export function add(a, b) { ${addBody} }\nexport function sub(a, b) { ${subBody} }\n`);

test('passes first time, runs checks before review, and requires owner verification', async (t) => {
  const p = makeProject(t);
  const { host, calls } = scriptedHost([({ cwd, request }) => { writeCalc(p, 'return a + b;'); p.write('tests/generated.test.js', generatedFixed); return okResult(request); }]);
  const { deps, reviews } = depsWith(host);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.ok, true, JSON.stringify(report));
  assert.equal(report.status, 'passed');
  assert.equal(report.ownerVerificationRequired, true);
  assert.equal(calls.length, 1);
  assert.equal(reviews.length, 1);
  assert.equal(report.counters.dispatches, 1);
  assert.equal(report.counters.repairs, 0);
  assert.equal(report.history.find((h) => h.validation)?.validation.ok, true);
  assert.equal(report.history.find((h) => h.type === 'dispatch').cap, 8192);
});

test('repairs a failing production test in the implicated file and preserves protected tests', async (t) => {
  const p = makeProject(t);
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return a * b;'); return okResult(request); },
    ({ request }) => { writeCalc(p, 'return a + b; /* fixed */'); return okResult(request); },
  ]);
  const { deps, reviews } = depsWith(host);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(calls.length, 2);
  assert.equal(report.counters.repairs, 1);
  assert.equal(reviews.length, 1);
  assert.match(calls[1].prompt, /src\/calc\.js/);
  assert.match(p.read('tests/calc.test.js'), /add\(2, 3\)/);
});

test('repairs only a faulty generated test after independent tests pass and freezes production bytes', async (t) => {
  const p = makeProject(t);
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); p.write('tests/generated.test.js', generatedFaulty); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
  ]);
  const { deps, reviews } = depsWith(host);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(calls.length, 2);
  assert.match(calls[1].prompt, /generated adds/);
  assert.match(calls[1].prompt, /Production files are frozen/);
  assert.ok(reviews.length === 1);
  // production byte identity
  assert.equal(p.read('src/calc.js'), 'export function add(a, b) { return a + b; /* built */ }\nexport function sub(a, b) { return a - b; }\n');
  // writer history includes the test-only writer
  assert.equal(report.writerHistory.length, 2);
  assert.ok(report.writerHistory.some((w) => w.editKind === 'test'));
});

test('regression fixture: truncation, faulty generated test, compiler-error repair; maxRetries 2 stops with parent intact, 3 permits one correction and no fifth writer', async (t) => {
  const scenario = async (maxRetries, maxCompilerCorrections = 1) => {
    const p = makeProject(t, { maxRetries, maxCompilerCorrections });
    const actions = [
      ({ request }) => { writeCalc(p, 'return a + b; /* built */'); p.write('tests/generated.test.js', generatedFaulty); return { ...okResult(request), ok: false, truncated: true, finishReason: 'length' }; },
      ({ request }) => { writeCalc(p, 'return a + b; /* built */'); p.write('tests/generated.test.js', generatedFaulty); return okResult(request); },
      ({ request }) => { p.write('tests/generated.test.js', generatedBadType); return okResult(request); },
      ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
      () => { throw new Error('fifth writer must never run'); },
    ];
    const { host, calls } = scriptedHost(actions);
    const { deps, reviews } = depsWith(host);
    const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
    return { p, report, calls, reviews };
  };
  const two = await scenario(2);
  assert.equal(two.report.status, 'stopped');
  assert.equal(two.report.reason, 'regression');
  assert.equal(two.calls.length, 3);
  assert.equal(two.p.read('tests/generated.test.js'), generatedFaulty, 'parent candidate remains intact');
  assert.equal(two.reviews.length, 0);
  const three = await scenario(3);
  assert.equal(three.report.status, 'passed', JSON.stringify(three.report));
  assert.equal(three.calls.length, 4, 'no fifth writer');
  assert.deepEqual(three.calls.map((c) => c.request.outputCap), [8192, 16384, 8192, 8192]);
  assert.equal(three.report.counters.raised, 1);
  assert.equal(three.report.counters.compilerCorrections, 1);
  assert.equal(three.reviews.length, 1, 'one fresh review after the corrected candidate');
  assert.equal(three.p.read('tests/generated.test.js'), generatedFixed);
  assert.equal(three.p.read('src/calc.js'), 'export function add(a, b) { return a + b; /* built */ }\nexport function sub(a, b) { return a - b; }\n');
  const state = loadState(three.p.dir);
  assert.equal(state.reviewHistory.length, 1);
  const noSub = await scenario(3, 0);
  assert.equal(noSub.report.reason, 'regression');
  assert.equal(noSub.calls.length, 3, 'compiler sublimit zero stops without a fourth writer');
  assert.equal(noSub.p.read('tests/generated.test.js'), generatedFaulty);
});

test('host failure on a compiler-correction dispatch does not charge the compiler sublimit again on resume', async (t) => {
  const p = makeProject(t, { maxRetries: 3, maxCompilerCorrections: 1 });
  const actions = [
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); p.write('tests/generated.test.js', generatedFaulty); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedBadType); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedBadType); return { ...okResult(request), ok: false, failure: 'timeout' }; },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
  ];
  const { host, calls } = scriptedHost(actions);
  const { deps, reviews } = depsWith(host);
  const first = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(first.status, 'stopped');
  assert.equal(first.reason, 'timeout');
  assert.equal(first.counters.dispatches, 3);
  assert.equal(first.counters.repairs, 2);
  assert.equal(first.counters.compilerCorrections, 1);
  assert.equal(loadState(p.dir).nextAction.compilerCorrection, false, 'host retry is a repair, not another compiler correction');
  const resumed = await runBuildLoop({ dir: p.dir, card: '12', resume: true, deps });
  assert.equal(resumed.status, 'passed', JSON.stringify(resumed));
  assert.equal(resumed.counters.compilerCorrections, 1, 'host retry does not consume a second compiler sublimit slot');
  assert.equal(calls.length, 4);
  assert.equal(reviews.length, 1);
});

test('correct test-only replacement reaches the same final result within three calls', async (t) => {
  const p = makeProject(t, { maxRetries: 2 });
  const actions = [
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); p.write('tests/generated.test.js', generatedFaulty); return { ...okResult(request), ok: false, truncated: true, finishReason: 'length' }; },
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); p.write('tests/generated.test.js', generatedFaulty); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
    () => { throw new Error('fourth writer must not run'); },
  ];
  const { host, calls } = scriptedHost(actions);
  const { deps, reviews } = depsWith(host);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((c) => c.request.outputCap), [8192, 16384, 8192]);
  assert.equal(reviews.length, 1);
  assert.equal(report.counters.raised, 1);
});

test('baseline preflight catches a path-triggered lint failure that an empty-diff gate skips; host mismatches stop and restore parent', async (t) => {
  const p = makeProject(t);
  writeCalc(p, 'return a + b; /* LINT_ERROR */');
  git(p.dir, 'add', 'src/calc.js');
  git(p.dir, 'commit', '-q', '-m', 'lint error baseline');
  let called = 0;
  const fake = async () => { called++; throw new Error('must not dispatch'); };
  const d = depsWith(fake);
  const blocked = await runBuildLoop({ dir: p.dir, card: '12', deps: d.deps });
  assert.equal(blocked.status, 'baseline-blocked');
  assert.equal(blocked.reason, 'red-baseline');
  assert.ok(blocked.baseline.failures.some((f) => f.check === 'lint'), 'project-config path-triggered lint was preflighted');
  assert.equal(called, 0);
  // host-reported model/cap mismatch stops writes and restores the parent
  const p2 = makeProject(t);
  const mismatch = depsWith(async ({ request }) => { writeCalc(p2, 'return a + b; /* attempted */'); return { ...okResult(request), observedModel: 'other/model' }; });
  const badModel = await runBuildLoop({ dir: p2.dir, card: '12', deps: mismatch.deps });
  assert.equal(badModel.reason, 'model-mismatch');
  assert.equal(p2.read('src/calc.js'), 'export function add(a, b) { return a + b; }\nexport function sub(a, b) { return a - b; }\n', 'parent restored after rejected dispatch');
  const p3 = makeProject(t);
  const clamped = depsWith(async ({ request }) => { writeCalc(p3, 'return a + b; /* attempted */'); return { ...okResult(request), observedCap: 4096 }; });
  const badCap = await runBuildLoop({ dir: p3.dir, card: '12', deps: clamped.deps });
  assert.equal(badCap.reason, 'host-clamped');
});

test('difficult retry: three attempts use high effort on base, base, raised caps with one raised use and one review', async (t) => {
  const p = makeProject(t, { maxRetries: 2 });
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return a * b;', 'return a + b;'); return okResult(request); },
    ({ request }) => { writeCalc(p, 'return a * b;', 'return a - b;'); return okResult(request); },
    ({ request }) => { writeCalc(p, 'return a + b;', 'return a - b;'); return okResult(request); },
    () => { throw new Error('fourth writer must not run'); },
  ]);
  const { deps, reviews } = depsWith(host);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((c) => c.request.outputCap), [8192, 8192, 16384]);
  assert.deepEqual(calls.map((c) => c.request.effort), ['high', 'high', 'high']);
  assert.equal(report.counters.raised, 1);
  assert.equal(reviews.length, 1);
  const decisions = report.history.filter((h) => h.type === 'decision');
  assert.equal(decisions.filter((d) => d.difficult).length, 1);
  assert.ok(decisions.some((d) => (d.triggers ?? []).includes('progressWithFailures')));
});

test('review block consumes a remaining repair slot, reruns validation and excludes every writer model', async (t) => {
  const p = makeProject(t);
  let n = 0;
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); return okResult(request); },
    ({ request }) => { writeCalc(p, 'return a + b; /* repaired */'); return okResult(request); },
  ]);
  const { deps, reviews } = depsWith(host, {
    review: () => {
      n++;
      return n === 1
        ? { verdict: { ...cleanVerdict(), findings: [{ action: 'block', kind: 'other', location: 'src/calc.js:1', evidence: 'concrete defect' }] }, ctx: null, seconds: 0 }
        : { verdict: cleanVerdict(), ctx: null, seconds: 0 };
    },
  });
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(calls.length, 2);
  assert.equal(reviews.length, 2);
  assert.ok(reviews.every((r) => r.writers.some((w) => w.model === 'coder-model' && w.opencode === 'local/coder')));
  assert.equal(report.counters.repairs, 1);
  assert.equal(report.reviewHistory.length, 2);
});

test('quota stops without replay, exposes handoff, preserves events, and resume with a new profile keeps counters and requires remote confirmation', async (t) => {
  const p = makeProject(t, { maxRetries: 2 });
  const actions = [
    ({ request, onEvent }) => { onEvent?.({ type: 'step_start', stepStart: true, at: 1 }); return { ...okResult(request), ok: false, failure: 'quota', exitCode: 1, events: [{ type: 'step_start', stepStart: true, at: 1 }, { type: 'error', error: 'quota exceeded', at: 2 }], stderrTail: 'secret token=ghp_' + 'x'.repeat(30) }; },
    ({ request }) => { writeCalc(p, 'return a + b; /* resumed */'); return okResult(request); },
  ];
  const { host, calls } = scriptedHost(actions);
  const { deps } = depsWith(host);
  const first = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(first.status, 'stopped');
  assert.equal(first.reason, 'quota');
  assert.equal(calls.length, 1);
  const events = readFileSync(loopPaths(p.dir).events, 'utf8');
  assert.match(events, /"stepStart":true/);
  assert.equal(events.includes('ghp_'), false, 'secrets are not written to event logs');
  const stateAfter = loadState(p.dir);
  assert.equal(stateAfter.counters.dispatches, 1);
  assert.equal(stateAfter.pending, null);
  assert.ok(stateAfter.writerHistory.length === 1);
  const switched = await runBuildLoop({ dir: p.dir, card: '12', profile: 'cloud', resume: true, deps });
  assert.equal(switched.status, 'stopped');
  assert.equal(switched.reason, 'confirm-remote');
  assert.equal(calls.length, 1, 'no dispatch before remote confirmation');
  const resumed = await runBuildLoop({ dir: p.dir, card: '12', profile: 'cloud', resume: true, confirmRemote: true, deps });
  assert.equal(resumed.status, 'passed', JSON.stringify(resumed));
  assert.equal(resumed.counters.dispatches, 2, 'interrupted/spent dispatch retained across switch');
  assert.ok(resumed.writerHistory.length >= 2, 'writer history retained');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].request.modelRef, 'local/coder#high-8k');
  assert.equal(calls[1].request.modelRef, 'vendor/sub', 'profile switch dispatches the selected remote model');
});

test('stops on timeout and local unavailability without any cloud writer request; zero retries permits one build only', async (t) => {
  const p = makeProject(t);
  const timeoutHost = async ({ request }) => ({ ...okResult(request), ok: false, timedOut: true, failure: 'timeout', events: [{ type: 'step_start', stepStart: true }] });
  const { deps } = depsWith(timeoutHost);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'stopped');
  assert.equal(report.reason, 'timeout');
  assert.ok(readFileSync(loopPaths(p.dir).events, 'utf8').includes('stepStart'));
  // local coder unavailable: no cloud fallback in the resolver or runner
  const p2 = makeProject(t, { coderAvailable: false, maxRetries: 2 });
  let called = 0;
  const fake = async () => { called++; throw new Error('no writer should run'); };
  const d2 = depsWith(fake);
  const unavailable = await runBuildLoop({ dir: p2.dir, card: '12', deps: d2.deps });
  assert.equal(unavailable.status, 'stopped');
  assert.equal(unavailable.reason, 'no-available-route');
  assert.equal(called, 0, 'no cloud implementation request');
  // zero retries still builds once and stops on failure
  const p3 = makeProject(t, { maxRetries: 0 });
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p3, 'return a * b;'); return okResult(request); },
    ({ request }) => { p3.write('src/escalation.js', 'export const bad = 1;\n'); return okResult(request); },
  ]);
  const d3 = depsWith(host);
  const zero = await runBuildLoop({ dir: p3.dir, card: '12', deps: d3.deps });
  assert.equal(zero.status, 'stopped');
  assert.equal(zero.reason, 'budget');
  assert.equal(calls.filter((c) => c.request.role === 'coder').length, 1, 'one writer dispatch only');
  assert.equal(calls[1].request.agent, 'plan', 'escalation is read-only');
  assert.equal(zero.escalationHistory.length, 1);
  assert.equal(zero.escalationHistory[0].ran, true);
  assert.equal(zero.escalationHistory[0].editedAndReverted, true);
  assert.equal(existsSync(join(p3.dir, 'src/escalation.js')), false, 'escalation edits are reverted');
});

test('dry-run writes nothing and launches no model; dirty baseline, disabled retry and tampering are blocked; lock is exclusive', async (t) => {
  const p = makeProject(t);
  let called = 0;
  const fake = async () => { called++; throw new Error('dry-run must not dispatch'); };
  const { deps } = depsWith(fake);
  const dry = await runBuildLoop({ dir: p.dir, card: '12', dryRun: true, deps });
  assert.equal(dry.dryRun, true);
  assert.equal(called, 0);
  assert.equal(existsSync(loopPaths(p.dir).state), false);
  assert.equal(existsSync(loopPaths(p.dir).events), false);
  assert.equal(dry.routes.initial.ok, true);
  assert.equal(dry.routes.initial.outputCap, 8192);
  assert.match(dry.routes.review.role, /flash/);
  const cli = spawnSync(process.execPath, [join(kit, 'payload/workflow/tools/build-loop.mjs'), '12', '--dry-run', '--json'], { cwd: p.dir, encoding: 'utf8' });
  assert.equal(cli.status, 0, cli.stderr + cli.stdout);
  const cliJson = JSON.parse(cli.stdout);
  assert.equal(cliJson.dryRun, true);
  assert.equal(cliJson.routes.initial.role, 'coder');
  assert.equal(called, 0);
  // dirty workspace stops before any host call
  p.write('src/extra.js', 'export const x = 1;\n');
  const dirty = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(dirty.reason, 'dirty-workspace');
  assert.equal(called, 0);
  rmSync(join(p.dir, 'src/extra.js'));
  // disabled retry keeps the legacy path
  const p2 = makeProject(t, { retryEnabled: false });
  const d2 = depsWith(fake);
  const disabled = await runBuildLoop({ dir: p2.dir, card: '12', deps: d2.deps });
  assert.equal(disabled.status, 'disabled');
  assert.equal(called, 0);
  // an owner edit between runs is preserved and stops the loop
  const p3 = makeProject(t);
  const lockRelease = acquireLoopLock(p3.dir);
  await assert.rejects(() => runBuildLoop({ dir: p3.dir, card: '12', deps }), /Another build loop is running/);
  lockRelease();
  const run1 = depsWith(scriptedHost([({ request, onEvent }) => { onEvent?.({ type: 'step_start', stepStart: true }); return { ...okResult(request), ok: false, failure: 'timeout' }; }]).host);
  const first = await runBuildLoop({ dir: p3.dir, card: '12', deps: run1.deps });
  assert.equal(first.reason, 'timeout');
  p3.write('src/owner.js', 'export const keep = 1;\n');
  const run2 = depsWith(scriptedHost([() => { throw new Error('must not run after tampering'); }]).host);
  const tampered = await runBuildLoop({ dir: p3.dir, card: '12', resume: true, deps: run2.deps });
  assert.equal(tampered.status, 'stopped');
  assert.ok(['workspace-changed', 'dirty-workspace', 'protected-file', 'outside-scope'].includes(tampered.reason), tampered.reason);
  assert.equal(p3.read('src/owner.js'), 'export const keep = 1;\n', 'owner edit preserved');
  // an interrupted pending dispatch never overwrites/removes an owner file on resume
  const p4 = makeProject(t);
  const stop = await runBuildLoop({ dir: p4.dir, card: '12', deps: depsWith(scriptedHost([({ request }) => ({ ...okResult(request), ok: false, failure: 'timeout' })]).host).deps });
  assert.equal(stop.reason, 'timeout');
  const pendingState = loadState(p4.dir);
  pendingState.pending = { attempt: 2, kind: 'repair', role: 'coder', model: 'coder-model', target: null, request: {} };
  saveState(p4.dir, pendingState);
  p4.write('owner-notes.txt', 'keep my notes\n');
  let extra = 0;
  const afterPending = await runBuildLoop({ dir: p4.dir, card: '12', resume: true, deps: depsWith(scriptedHost([() => { extra++; throw new Error('must not dispatch'); }]).host).deps });
  assert.equal(afterPending.status, 'stopped');
  assert.ok(['interrupted', 'workspace-changed'].includes(afterPending.reason), afterPending.reason);
  assert.equal(extra, 0);
  assert.equal(p4.read('owner-notes.txt'), 'keep my notes\n');
});

test('worktree safety: protected file edits and out-of-span/weakened test edits are rejected while preserving parent and unrelated files', async (t) => {
  const p = makeProject(t);
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); p.write('tests/generated.test.js', generatedFaulty); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed.replace("test('generated adds'", "test.skip('generated adds'")); return okResult(request); },
  ]);
  const { deps } = depsWith(host);
  const rejected = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(rejected.status, 'stopped');
  assert.equal(calls.length, 2, 'writer called only for the initial build and one rejected repair');
  assert.equal(rejected.reason, 'weakened-assertion');
  assert.equal(p.read('tests/generated.test.js'), generatedFaulty, 'parent candidate preserved');
  // protected file edit on the initial build
  const p2 = makeProject(t);
  const { host: host2, calls: calls2 } = scriptedHost([
    ({ request }) => { writeCalc(p2, 'return a + b; /* built */'); p2.write('workflow/config/models.json', readFileSync(join(p2.dir, 'workflow/config/models.json'), 'utf8').replace('budget', 'budget ')); return okResult(request); },
  ]);
  const d2 = depsWith(host2);
  const blocked = await runBuildLoop({ dir: p2.dir, card: '12', deps: d2.deps });
  assert.equal(blocked.status, 'stopped');
  assert.equal(blocked.reason, 'protected-file');
  assert.equal(calls2.length, 1);
});

test('decomposed tasks get fresh prompts, aggregate validation and a single independent review', async t => {
  const p = makeProject(t, { decomposition: { enabled: true } });
  const validations = [];
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return b + a;'); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
  ]);
  const { deps, reviews } = depsWith(host, { deps: { runValidation({ paths }) {
    validations.push(paths);
    return { ok: true, executed: ['tests'], failures: [] };
  } } });
  const dry = await runBuildLoop({ dir: p.dir, card: '12', dryRun: true, deps });
  assert.deepEqual(dry.tasks, [['src/calc.js'], ['tests/generated.test.js']]);
  assert.equal(calls.length, 0);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(report.counters.repairs, 0);
  assert.equal(calls.length, 2);
  assert.doesNotMatch(calls[0].prompt, /generated\.test/);
  assert.doesNotMatch(calls[1].prompt, /calc\.js/);
  assert.equal(validations.length, 2);
  assert.deepEqual(validations[1].sort(), dry.tasks.flat());
  assert.equal(reviews.length, 1);
});

test('resume preserves the completed task and charges only the failed task retry', async t => {
  const p = makeProject(t, { decomposition: { enabled: true } });
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return b + a;'); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFaulty); return okResult(request, { ok: false, failure: 'timeout' }); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
  ]);
  const { deps } = depsWith(host);
  const opts = { dir: p.dir, card: '12', deps };
  const failed = await runBuildLoop(opts);
  assert.equal(failed.reason, 'timeout');
  assert.match(p.read('src/calc.js'), /b \+ a/);
  assert.ok(!existsSync(join(p.dir, 'tests/generated.test.js')));
  const done = await runBuildLoop({ ...opts, resume: true });
  assert.equal(done.ok, true, JSON.stringify(done));
  assert.equal(done.counters.repairs, 1);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].prompt, calls[1].prompt);
});

test('too many tasks stop before dispatch and remote profile keeps its normal flow', async t => {
  const p = makeProject(t, { decomposition: { enabled: true, maxTasks: 1 } });
  const opts = { dir: p.dir, card: '12', dryRun: true };
  assert.equal((await runBuildLoop(opts)).reason, 'invalid-task-scope');
  assert.equal((await runBuildLoop({ ...opts, profile: 'cloud' })).tasks, undefined);
});

test('assertSafePath resolves a worktree reached through a symlinked directory', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'kit-safe-path-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const real = join(root, 'real');
  mkdirSync(real);
  const link = join(root, 'link');
  try { symlinkSync(real, link, process.platform === 'win32' ? 'junction' : 'dir'); }
  catch (error) { t.skip('directory symlinks not available: ' + error.code); return; }
  const full = assertSafePath(link, 'src/app.js');
  assert.equal(relative(realpathSync(real), full).replace(/\\/g, '/'), 'src/app.js');
});

test('restoreSnapshot removes a file recorded as deleted instead of resurrecting base content', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'kit-restore-deleted-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.invalid');
  git(root, 'config', 'user.name', 'Test');
  writeFileSync(join(root, 'kept.txt'), 'base\n');
  git(root, 'add', '-A'); git(root, 'commit', '-q', '-m', 'base');
  const base = headSha(root);
  rmSync(join(root, 'kept.txt'));
  const deleted = snapshotWorkspace(root, base);
  assert.equal(deleted.files['kept.txt'].exists, false);
  writeSnapshot(root, 'deleted', deleted);
  writeFileSync(join(root, 'kept.txt'), 'base\n');
  const restored = restoreSnapshot(root, base, deleted);
  assert.equal(existsSync(join(root, 'kept.txt')), false);
  assert.equal(snapshotDigest(restored), snapshotDigest(deleted));
});

test('approved plan scope includes extensionless files like Dockerfile', (t) => {
  const spec = (files) => `# Spec: loop\n\nOwner approval: approved on 2026-12-18\nEnd state: files.\n\n## Files that change\n${files.map((f) => '- `' + f + '`').join('\n')}\n`;
  const config = { tests: 'tests/**/*.test.js' };
  const snapshot = (rel, text) => ({ baseSha: 'b', files: { [rel]: { exists: true, content: Buffer.from(text).toString('base64') } } });
  const both = makeProject(t, { spec: spec(['Dockerfile', 'src/a.ts']) });
  const bothScope = approvalScope(both.dir, 'topic', '12');
  assert.deepEqual(bothScope.allowedPaths, ['Dockerfile', 'src/a.ts']);
  assert.equal(validateInitialScope({ before: { baseSha: 'b', files: {} }, after: snapshot('Dockerfile', 'FROM node:26\n'), config, allowedPaths: bothScope.allowedPaths, protectedPaths: [], baselineTestFiles: new Set(), generatedTests: new Set() }).ok, true);
  const only = makeProject(t, { spec: spec(['Dockerfile']) });
  const onlyScope = approvalScope(only.dir, 'topic', '12');
  assert.deepEqual(onlyScope.allowedPaths, ['Dockerfile']);
  const outside = validateInitialScope({ before: { baseSha: 'b', files: {} }, after: snapshot('src/other.js', 'export const x = 1;\n'), config, allowedPaths: onlyScope.allowedPaths, protectedPaths: [], baselineTestFiles: new Set(), generatedTests: new Set() });
  assert.equal(outside.ok, false);
  assert.equal(outside.reason, 'outside-scope');
});

test('a passed state stops on later tampering; a benchmark red-baseline candidate stays baseline-blocked', async (t) => {
  const p = makeProject(t);
  const run1 = depsWith(scriptedHost([({ request }) => { writeCalc(p, 'return a + b; /* built */'); return okResult(request); }]).host);
  const passed = await runBuildLoop({ dir: p.dir, card: '12', deps: run1.deps });
  assert.equal(passed.status, 'passed');
  p.write('src/calc.js', 'export function add(a, b) { return a + b; /* owner */ }\nexport function sub(a, b) { return a - b; }\n');
  const tampered = await runBuildLoop({ dir: p.dir, card: '12', resume: true, deps: run1.deps });
  assert.equal(tampered.ok, false);
  assert.equal(tampered.status, 'stopped');
  assert.equal(tampered.reason, 'workspace-changed');
  assert.match(p.read('src/calc.js'), /owner/);
  const p2 = makeProject(t);
  const run2 = depsWith(scriptedHost([({ request }) => { writeCalc(p2, 'return a + b; /* built */'); return okResult(request); }]).host);
  assert.equal((await runBuildLoop({ dir: p2.dir, card: '12', deps: run2.deps })).status, 'passed');
  git(p2.dir, 'add', '-A'); git(p2.dir, 'commit', '-q', '-m', 'owner commit');
  const moved = await runBuildLoop({ dir: p2.dir, card: '12', resume: true, deps: run2.deps });
  assert.equal(moved.ok, false);
  assert.equal(moved.status, 'stopped');
  assert.equal(moved.reason, 'base-changed');
  const p3 = makeProject(t);
  writeCalc(p3, 'return a + b; /* LINT_ERROR */');
  git(p3.dir, 'add', 'src/calc.js'); git(p3.dir, 'commit', '-q', '-m', 'red baseline');
  const run3 = depsWith(scriptedHost([({ request }) => { writeCalc(p3, 'return a + b; /* built */'); return okResult(request); }]).host);
  const benchmark = await runBuildLoop({ dir: p3.dir, card: '12', allowRedBaseline: true, deps: run3.deps });
  assert.equal(benchmark.ok, false);
  assert.equal(benchmark.status, 'baseline-blocked');
  assert.equal(benchmark.reason, 'baseline-blocked');
  assert.equal(run3.reviews.length, 0);
});

test('decomposed tasks run without consuming repair slots when maxRetries is 0', async (t) => {
  const p = makeProject(t, { decomposition: { enabled: true }, maxRetries: 0 });
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
  ]);
  const { deps, reviews } = depsWith(host);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(report.counters.repairs, 0);
  assert.equal(report.counters.dispatches, 2);
  assert.equal(calls.length, 2);
  assert.equal(reviews.length, 1);
});

test('a truncated decomposed task stops incomplete and resume retries it as a counted repair', async (t) => {
  const p = makeProject(t, { decomposition: { enabled: true }, difficultRetry: null });
  const { host, calls } = scriptedHost([
    ({ request }) => { writeCalc(p, 'return a + b; /* built */'); return okResult(request); },
    ({ request }) => { p.write('tests/generated.test.js', generatedFaulty); return { ...okResult(request), ok: false, truncated: true, finishReason: 'length' }; },
    ({ request }) => { p.write('tests/generated.test.js', generatedFixed); return okResult(request); },
  ]);
  const { deps, reviews } = depsWith(host);
  const first = await runBuildLoop({ dir: p.dir, card: '12', deps });
  assert.equal(first.status, 'stopped');
  assert.equal(first.reason, 'incomplete');
  assert.equal(first.counters.dispatches, 2);
  assert.equal(first.counters.repairs, 0);
  const state = loadState(p.dir);
  assert.equal(state.nextAction.action, 'repair');
  assert.equal(state.nextAction.retryInitial, true);
  assert.equal(existsSync(join(p.dir, 'tests/generated.test.js')), false);
  const resumed = await runBuildLoop({ dir: p.dir, card: '12', resume: true, deps });
  assert.equal(resumed.status, 'passed', JSON.stringify(resumed));
  assert.equal(resumed.counters.repairs, 1);
  assert.equal(resumed.counters.dispatches, 3);
  assert.equal(calls.length, 3);
  assert.equal(reviews.length, 1);
});

test('remoteRoles includes opposite and fallback roles reachable from a profile', () => {
  const cfg = {
    models: {
      primary: { model: 'p-model', opencode: 'remote/p', effort: 'providerDefault' },
      secondary: { model: 's-model', opencode: 'local/s', effort: 'medium', local: true, variants: { medium: 'm' } },
      local: { model: 'l-model', opencode: 'local/l', effort: 'high', local: true, variants: { high: 'h' }, available: false, fallbacks: ['backup'] },
      backup: { model: 'b-model', opencode: 'remote/b', effort: 'providerDefault' },
    },
    assignments: { build: 'local', work: 'secondary', review: 'opposite' },
    overrides: { repair: 'local' },
    localCoding: { maxEffort: 'high', maxOutputTokens: 4096 },
  };
  const remote = remoteRoles(cfg, undefined);
  assert.ok(remote.has('primary'), 'opposite reaches primary');
  assert.ok(remote.has('backup'), 'fallback role reached');
  assert.equal(remote.has('secondary'), false);
  assert.equal(remote.has('local'), false);
});

test('the real reviewer launch excludes the writer model and chooses the distinct fallback', async (t) => {
  const p = makeProject(t, { reviewRole: 'coder', coderFallback: ['flash'] });
  const root = mkdtempSync(join(tmpdir(), 'kit-fake-reviewer-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const trace = join(root, 'args.txt');
  const script = join(root, 'fake-review.mjs');
  writeFileSync(script, `import { writeFileSync } from 'node:fs';
process.stdin.resume();
process.stdin.on('end', () => {
  writeFileSync(${JSON.stringify(trace)}, process.argv.slice(2).join('\\n'));
  process.stdout.write(JSON.stringify({ requirements: 'ok', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'ok', decisionAssessment: [], findings: [] }));
});
`);
  if (process.platform === 'win32') writeFileSync(join(root, 'opencode.cmd'), `@echo off\r\n"${process.execPath}" "${script}" %*\r\n`);
  else { writeFileSync(join(root, 'opencode'), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`); chmodSync(join(root, 'opencode'), 0o755); }
  const oldPath = process.env.PATH ?? '';
  // Shadow any real opencode.exe so the fake CLI is resolved for this test only.
  const rest = oldPath.split(delimiter).filter((d) => !existsSync(join(d, 'opencode.exe')));
  process.env.PATH = [root, ...rest].join(delimiter);
  t.after(() => { process.env.PATH = oldPath; });
  const { host } = scriptedHost([({ request }) => { writeCalc(p, 'return a + b; /* built */'); return okResult(request); }]);
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps: { host } });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  const args = readFileSync(trace, 'utf8').split(/\r?\n/);
  assert.equal(args[0], 'run');
  assert.equal(args[args.indexOf('--model') + 1], 'vendor/flash');
  assert.equal(args.includes('local/coder#high-8k'), false);
  assert.equal(report.reviewHistory[0].model, 'flash-model');
  assert.equal(report.reviewHistory[0].host, 'opencode');
});

test('Finding 5: stops automated writers on pending departure across --resume until resolved, and blocks cached pass when a new departure arrives', async (t) => {
  const { captureBoardPlanSave } = await import('../payload/workflow/tools/lib/history-capture.mjs');
  const { captureSessionStart } = await import('../payload/workflow/tools/lib/history-session.mjs');
  const { proposeDecision, resolveDecision } = await import('../payload/workflow/tools/lib/history-decisions.mjs');
  const p = makeProject(t);
  const home = mkdtempSync(join(tmpdir(), 'kit-bl-f5-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  const prevHome = process.env.CAIRVIO_HOME;
  process.env.CAIRVIO_HOME = home;
  t.after(() => { if (prevHome === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = prevHome; });

  // Bind card 12 in local history (set board.repo in both main and worktree)
  for (const targetDir of [p.main, p.dir]) {
    const cfg = JSON.parse(readFileSync(join(targetDir, 'workflow/config.json'), 'utf8'));
    cfg.board = { repo: 'someone/app', owner: 'someone', project: 1 };
    writeFileSync(join(targetDir, 'workflow/config.json'), JSON.stringify(cfg));
    execFileSync('git', ['add', 'workflow/config.json'], { cwd: targetDir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-q', '-m', 'add board repo'], { cwd: targetDir, stdio: 'ignore' });
  }

  captureBoardPlanSave(p.main, {
    home, boardRepo: 'someone/app', cardNumber: 12,
    text: 'Update calc.\n\n## Decisions\n- Keep integer addition', touches: ['src/calc.ts'], approvedOn: '2026-12-21', commentId: 'c-12',
  });
  const sess = captureSessionStart(p.main, { home, mainDir: p.main, worktreeDir: p.dir, topic: 'topic', cards: [12] });

  let writerCalls = 0;
  const host = async ({ request }) => {
    writerCalls++;
    writeCalc(p, 'return a + b; /* built */');
    return {
      ...okResult(request),
      decisionReport: {
        proposals: [{ statement: 'Round sum to 2 decimals', reason: 'Currency display', location: 'src/calc.ts:1', kind: 'departure' }],
      },
    };
  };
  const review = async () => ({
    verdict: { requirements: 'ok', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'low', decisionAssessment: [], findings: [] },
    ctx: null,
    seconds: 1,
  });

  // First run: builder proposes departure -> stops with ownerDecision, 1 writer call
  const r1 = await runBuildLoop({ dir: p.dir, card: '12', deps: { host, review } });
  assert.equal(r1.status, 'stopped');
  assert.equal(r1.reason, 'ownerDecision');
  assert.equal(writerCalls, 1);
  assert.ok(r1.recordedProposals?.length === 1);

  // Resume twice with NO resolution -> writerCalls MUST remain 1!
  const r2 = await runBuildLoop({ dir: p.dir, card: '12', resume: true, deps: { host, review } });
  assert.equal(r2.status, 'stopped');
  assert.equal(r2.reason, 'ownerDecision');
  assert.equal(writerCalls, 1, 'first resume without resolution must not dispatch writer');

  const r3 = await runBuildLoop({ dir: p.dir, card: '12', resume: true, deps: { host, review } });
  assert.equal(r3.status, 'stopped');
  assert.equal(r3.reason, 'ownerDecision');
  assert.equal(writerCalls, 1, 'second resume without resolution must not dispatch writer');

  // Resolve the exact proposal -> now resume may proceed and pass
  resolveDecision(p.main, {
    home, boardRepo: 'someone/app', cardNumber: 12, decisionId: r1.recordedProposals[0],
    sessionId: sess.sessionId, status: 'approved', reason: 'Owner agreed',
  });
  const hostClean = async ({ request }) => {
    writerCalls++;
    writeCalc(p, 'return Math.round((a + b) * 100) / 100;');
    return { ...okResult(request), decisionReport: { status: 'none' } };
  };
  const r4 = await runBuildLoop({ dir: p.dir, card: '12', resume: true, deps: { host: hostClean, review } });
  assert.equal(r4.status, 'passed', JSON.stringify(r4));

  // Add a NEW pending departure AFTER the cached pass -> cached pass MUST NOT be returned as passed!
  proposeDecision(p.main, {
    home, mainDir: p.main, worktreeDir: p.dir, boardRepo: 'someone/app', cardNumber: 12,
    sessionId: sess.sessionId, statement: 'Throw on negative inputs', reason: 'Safety', kind: 'departure',
  });
  const r5 = await runBuildLoop({ dir: p.dir, card: '12', deps: { host: hostClean, review } });
  assert.equal(r5.status, 'stopped', 'pending departure after cached pass must block cached pass');
  assert.equal(r5.reason, 'ownerDecision');
});

test('Finding 5 (6.2.1): keeps proposal-write-failed blocked on --resume until explicitly acknowledged, and preserves dirty reviewer findings via live review key', async (t) => {
  const { captureBoardPlanSave } = await import('../payload/workflow/tools/lib/history-capture.mjs');
  const { captureSessionStart } = await import('../payload/workflow/tools/lib/history-session.mjs');
  const { reviewContext } = await import('../payload/workflow/tools/lib/reviewcontext.mjs');
  const { finalizeReviewPass } = await import('../payload/workflow/tools/lib/reviewstate.mjs');
  const { PLAN_MARK } = await import('../payload/workflow/tools/lib/board.mjs');
  const p = makeProject(t);
  const home = mkdtempSync(join(tmpdir(), 'kit-bl-f5-621-'));
  t.after(() => rmSync(home, { recursive: true, force: true, maxRetries: 5 }));
  const prevHome = process.env.CAIRVIO_HOME;
  process.env.CAIRVIO_HOME = home;
  t.after(() => { if (prevHome === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = prevHome; });
  const fakeGh = join(home, 'fake-gh.mjs');
  mkdirSync(home, { recursive: true });
  const planBody = `${PLAN_MARK}\n**Approved plan** (2026-12-21)\n\nUpdate calc.\n\n## Decisions\n- Keep integer addition\n\n**Touches:** \`src/calc.js\``;
  writeFileSync(fakeGh, `process.stdout.write(${JSON.stringify(JSON.stringify({ labels: [{ name: 'effort: small' }], comments: [{ id: 'c-12', body: planBody }] }))});`);
  const prevGh = process.env.WORKFLOW_GH;
  process.env.WORKFLOW_GH = fakeGh;
  t.after(() => { if (prevGh === undefined) delete process.env.WORKFLOW_GH; else process.env.WORKFLOW_GH = prevGh; });

  for (const targetDir of [p.main, p.dir]) {
    const cfg = JSON.parse(readFileSync(join(targetDir, 'workflow/config.json'), 'utf8'));
    cfg.board = { repo: 'someone/app', owner: 'someone', project: 1 };
    writeFileSync(join(targetDir, 'workflow/config.json'), JSON.stringify(cfg));
    execFileSync('git', ['add', 'workflow/config.json'], { cwd: targetDir, stdio: 'ignore' });
    execFileSync('git', ['commit', '-q', '-m', 'add board repo'], { cwd: targetDir, stdio: 'ignore' });
  }
  captureBoardPlanSave(p.main, {
    home, boardRepo: 'someone/app', cardNumber: 12,
    text: 'Update calc.\n\n## Decisions\n- Keep integer addition', touches: ['src/calc.js'], approvedOn: '2026-12-21', commentId: 'c-12',
  });
  captureSessionStart(p.main, { home, mainDir: p.main, worktreeDir: p.dir, topic: 'topic', cards: [12] });

  let writerCalls = 0;
  const hostBadSup = async ({ request }) => {
    writerCalls++;
    writeCalc(p, 'return a + b; /* built */');
    return {
      ...okResult(request),
      decisionReport: {
        proposals: [{ statement: 'Change rule', supersedesDecisionId: 'nonexistent-uuid', kind: 'departure' }],
      },
    };
  };
  const reviewPass = async () => ({
    verdict: { requirements: 'ok', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'low', decisionAssessment: [], findings: [] },
    ctx: null,
    seconds: 1,
  });

  // 1. Builder emits departure referencing unknown supersedesDecisionId -> stops with proposalErrors and holdId
  const r1 = await runBuildLoop({ dir: p.dir, card: '12', deps: { host: hostBadSup, review: reviewPass } });
  assert.equal(r1.status, 'stopped');
  assert.equal(r1.reason, 'ownerDecision');
  assert.ok(r1.proposalErrors?.length > 0, 'must report proposal recording error');
  assert.ok(r1.holdId, 'must return stable holdId');
  assert.equal(writerCalls, 1);

  // 2. Plain --resume WITHOUT acknowledging holdId MUST stay blocked and keep writerCalls === 1!
  const r2 = await runBuildLoop({ dir: p.dir, card: '12', resume: true, deps: { host: hostBadSup, review: reviewPass } });
  assert.equal(r2.status, 'stopped');
  assert.equal(r2.reason, 'ownerDecision');
  assert.equal(writerCalls, 1, 'plain --resume must not clear proposal-write-failed hold');

  // 3. Adversarial: wrong holdId MUST stay blocked
  const r3 = await runBuildLoop({ dir: p.dir, card: '12', resume: true, ackHold: 'wrong-hold-id', deps: { host: hostBadSup, review: reviewPass } });
  assert.equal(r3.status, 'stopped');
  assert.equal(writerCalls, 1, 'wrong ackHold must not clear hold');

  // 4. Explicit ackHold with exact holdId + dirty reviewer contradiction -> live review key keeps loop blocked with reviewer finding visible
  const ctxDirty = reviewContext(p.dir, { home });
  finalizeReviewPass(p.dir, {
    ctx: ctxDirty,
    state: { history: [], repairs: 0 },
    verdict: {
      requirements: 'checked', architecture: 'ok', maintainability: 'ok', edgeCases: 'rule changed', tests: 'ok', uncertainty: 'low',
      findings: [{ kind: 'requirements', action: 'owner', location: 'src/calc.js:1', evidence: 'Changed addition rule.', decisionRef: 'D1' }],
      decisionAssessment: [{ card: 12, ref: 'D1', assessment: 'contradicted', effect: 'Changed addition rule.', location: 'src/calc.js:1', unavailableReason: null }],
    },
    seconds: 1,
    home,
  });
  const r4 = await runBuildLoop({ dir: p.dir, card: '12', resume: true, ackHold: r1.holdId, deps: { host: hostBadSup, review: reviewPass } });
  assert.equal(r4.status, 'stopped', 'dirty reviewer contradiction must remain blocking after ackHold');
  assert.equal(r4.reason, 'ownerDecision');
  assert.match(r4.decisionSummary ?? '', /Changed addition rule/);
  assert.equal(writerCalls, 1);
});

test('Finding 2 (6.2.2): buildrunner sanitizes returned review entry so legacy linkedProposalStatement never leaks in report JSON', async (t) => {
  const p = makeProject(t);
  const host = async ({ request }) => {
    writeCalc(p, 'return a + b; /* built */');
    return okResult(request);
  };
  const review = async () => ({
    verdict: {
      requirements: 'ok', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'low',
      findings: [],
      decisionAssessment: [{
        card: 12, ref: 'D1', assessment: 'supported', effect: 'Rule kept', location: 'src/calc.js:1',
        linkedProposalId: 'prop-123',
        linkedProposalStatement: 'PRIVATE_621_MARKER',
      }],
    },
    ctx: null,
    seconds: 1,
  });
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps: { host, review } });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes('PRIVATE_621_MARKER'), false, 'returned build-loop report must strip linkedProposalStatement');
  assert.equal(report.review?.decisionAssessment?.[0]?.linkedProposalId, 'prop-123');
});

test('build:loop aggregates token usage and promptChars across initial, repair, and review; repair strips unrelated file bullets', async (t) => {
  const spec = [
    '# Spec: loop',
    '',
    'Owner approval: approved on 2026-12-21',
    'End state: keep addition accurate.',
    '',
    '## Files that change',
    '- `src/shared.js` and `src/calc.js`: add numbers accurately',
    '- `src/other.js`: UNRELATED_OTHER_FILE_BULLET_SHOULD_NOT_BE_IN_REPAIR',
  ].join('\n');
  const p = makeProject(t, { spec });
  const prompts = [];
  let calls = 0;
  const host = async ({ request, prompt }) => {
    calls++;
    prompts.push(prompt);
    if (calls === 1) {
      writeCalc(p, 'return a - b; /* intentional bug for repair */');
      return { ...okResult(request), usage: [{ input: 1000, output: 200, reasoning: 50 }] };
    }
    writeCalc(p, 'return a + b; /* fixed */');
    return { ...okResult(request), usage: [{ input_tokens: 600, output_tokens: 150, cache_read_input_tokens: 400 }] };
  };
  const review = async () => ({
    verdict: {
      requirements: 'ok', architecture: 'ok', maintainability: 'ok', edgeCases: 'ok', tests: 'ok', uncertainty: 'low',
      findings: [],
      promptChars: 1234,
      usage: { input: 500, output: 100, cacheRead: 200, cacheWrite: 0 },
    },
    ctx: null,
    seconds: 1,
  });
  const report = await runBuildLoop({ dir: p.dir, card: '12', deps: { host, review } });
  assert.equal(report.status, 'passed', JSON.stringify(report));
  assert.equal(calls, 2);
  // Targeted repair prompt should keep shared requirement AND multi-file target bullet while stripping unrelated bullet
  assert.ok(prompts[1].includes('keep addition accurate'));
  assert.ok(prompts[1].includes('add numbers accurately'), 'multi-file bullet mentioning target second must survive');
  assert.equal(prompts[1].includes('UNRELATED_OTHER_FILE_BULLET_SHOULD_NOT_BE_IN_REPAIR'), false);
  // Aggregated token usage across initial + repair + review
  assert.equal(report.usage?.input, 2100);
  assert.equal(report.usage?.output, 450);
  assert.equal(report.usage?.cacheRead, 600);
  assert.equal(report.usage?.reasoning, 50);
  assert.equal(report.usage?.total, 3200);
  assert.equal(report.usage?.byKind?.initial?.calls, 1);
  assert.equal(report.usage?.byKind?.initial?.promptChars, prompts[0].length);
  assert.equal(report.usage?.byKind?.repair?.calls, 1);
  assert.equal(report.usage?.byKind?.repair?.promptChars, prompts[1].length);
  assert.equal(report.usage?.byKind?.review?.calls, 1);
  assert.equal(report.usage?.byKind?.review?.promptChars, 1234);
  assert.equal(report.usage?.promptChars, prompts[0].length + prompts[1].length + 1234);
  // Pure normalizeUsage handles empty/invalid inputs cleanly
  assert.equal(normalizeUsage([]), null);
  assert.deepEqual(normalizeUsage({ input: 10, output: 5, totalTokens: 20 }), { input: 10, output: 5, cacheRead: 0, cacheWrite: 0, reasoning: 0, total: 20 });
});
