// Configurable profiles, routing policy and preview CLI: offline, model-agnostic tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  validate, resolve, resolveRoute, resolveProfile, effectiveConfig, retryPolicy, localCodingPolicy,
  hostModelRef, preflightDispatch, fieldPath, readModels,
} from '../payload/workflow/tools/models.mjs';
import { applyProfileSwitch, initialState, remaining } from '../payload/workflow/tools/lib/buildpolicy.mjs';
import { commandFile, modelsFromRouting, geminiMd } from '../payload/workflow/tools/lib/harness.mjs';

function exampleConfig() {
  return {
    models: {
      sub: { model: 'sub-model', effort: 'providerDefault', available: false, local: false, timeoutSeconds: 420 },
      flash: { model: 'flash-model', opencode: 'vendor/flash-model', effort: 'providerDefault', local: false, timeoutSeconds: 420 },
      coder: { model: 'coder-model', opencode: 'local/coder-model', effort: 'high', local: true, timeoutSeconds: 180, variants: { high: { base: 'high-8k', raised: 'high-16k' } }, contextTokens: 32768 },
    },
    assignments: { next: 'flash' },
    overrides: {},
    defaultProfile: 'budget',
    profiles: {
      premium: {
        assignments: { work: 'sub', spec: 'sub', arch: 'sub', build: 'sub', debug: 'sub', review: 'flash' },
        overrides: { complexBuild: 'sub', repair: 'sub', escalation: 'sub', independentReview: 'flash' },
      },
      hybrid: {
        assignments: { work: 'sub', spec: 'sub', arch: 'sub', build: 'coder', debug: 'coder', review: 'sub' },
        overrides: { complexBuild: 'coder', repair: 'coder', escalation: 'sub', independentReview: 'sub' },
      },
      budget: {
        assignments: { work: 'flash', spec: 'flash', arch: 'flash', build: 'coder', debug: 'coder', review: 'flash' },
        overrides: { complexBuild: 'coder', repair: 'coder', escalation: 'flash', independentReview: 'flash' },
      },
    },
    retry: {
      enabled: true, maxRetries: 2, maxMinutes: 8, stopOnRepeatedFailure: true, stopOnRegression: true,
      targeted: { enabled: true, allowGeneratedTestRepair: true, maxFiles: 1, maxFeedbackChars: 4000, maxCompilerCorrections: 1 },
      maxContinuations: 0,
    },
    localCoding: {
      maxEffort: 'high', maxOutputTokens: 8192,
      difficultRetry: { maxOutputTokens: 16384, maxUses: 1, on: ['outputTruncated', 'reasoningLimitWithFailure', 'progressWithFailures'] },
    },
  };
}

test('reference-shaped profiles validate with arbitrary IDs and names and keep legacy files valid', () => {
  validate(exampleConfig());
  const cloned = effectiveConfig(exampleConfig(), 'budget');
  cloned.models.coder.model = 'renamed';
  assert.equal(readModels('starter').models.primary.model, 'gemini-4-neon', 'starter stays legacy and neutral');
  const custom = exampleConfig();
  custom.defaultProfile = 'frugal';
  custom.assignments.work = 'flash';
  custom.profiles = { frugal: { assignments: { build: 'coder', debug: 'coder', review: 'flash' }, overrides: { complexBuild: 'coder', repair: 'coder' } }, premium: custom.profiles.premium };
  custom.models.coder.opencode = 'elsewhere/other-coder';
  custom.models.flash.opencode = 'other/flash';
  validate(custom);
  assert.equal(resolveRoute(custom, { task: 'build', profile: 'frugal' }).role, 'coder');
  assert.equal(resolveRoute(custom, { task: 'work', profile: 'frugal' }).role, 'flash', 'base assignments survive profile overlay');
});

test('all three profiles route the expected task and stage matrices from data', () => {
  const c = exampleConfig();
  c.models.sub.available = true;
  const route = (profile, task, stage) => resolveRoute(c, { task, stage, profile });
  for (const [task, role] of [['work', 'sub'], ['spec', 'sub'], ['arch', 'sub'], ['build', 'sub'], ['debug', 'sub'], ['review', 'flash']]) assert.equal(route('premium', task).role, role);
  for (const [stage, task, role] of [['complexBuild', 'build', 'sub'], ['repair', 'build', 'sub'], ['escalation', 'debug', 'sub']]) assert.equal(route('premium', task, stage).role, role);
  for (const [task, role] of [['work', 'sub'], ['spec', 'sub'], ['arch', 'sub'], ['build', 'coder'], ['debug', 'coder'], ['review', 'sub']]) assert.equal(route('hybrid', task).role, role);
  for (const [task, role] of [['work', 'flash'], ['spec', 'flash'], ['arch', 'flash'], ['build', 'coder'], ['debug', 'coder'], ['review', 'flash']]) assert.equal(route('budget', task).role, role);
  assert.equal(route('hybrid', 'build', 'repair').role, 'coder');
  assert.equal(route('budget', 'debug', 'escalation').role, 'flash');
  assert.equal(route('budget', 'build').local, true);
  assert.equal(route('budget', 'work').local, false);
  assert.equal(route('budget', 'build').outputCap, 8192);
  assert.equal(route('budget', 'build').effortCeiling, 'high');
});

test('explicit profile wins, defaultProfile is used otherwise, unknown profiles fail, disabled placeholder reports field path', () => {
  const c = exampleConfig();
  assert.equal(resolveProfile(c).name, 'budget');
  assert.equal(resolveRoute(c, { task: 'build', profile: 'hybrid' }).role, 'coder');
  assert.throws(() => resolveRoute(c, { task: 'build', profile: 'missing' }), /Unknown profile missing/);
  const budget = resolveRoute(c, { task: 'build' });
  assert.equal(budget.role, 'coder', 'disabled subscription must not prevent budget');
  assert.throws(() => resolveRoute(c, { task: 'build', profile: 'premium' }), /profiles\.premium\.assignments\.build -> sub; models\.sub\.available is false/);
  assert.throws(() => resolveRoute(c, { task: 'spec', profile: 'premium' }), /profiles\.premium\.assignments\.spec/);
  const legacy = { models: { a: { model: 'a', effort: 'medium' } }, assignments: { build: 'a' } };
  assert.equal(resolve(legacy, 'build').profile, undefined);
  assert.equal(resolve(legacy, 'build').role, 'a');
});

test('merges recursively, replaces arrays/scalars, preserves explicit false and zero, and has no cross-profile inheritance', () => {
  const c = exampleConfig();
  c.retry.stopOnRegression = false;
  c.retry.maxRetries = 0;
  c.profiles.hybrid.retry = { maxRetries: 3, targeted: { maxCompilerCorrections: 0 } };
  c.profiles.hybrid.localCoding = { difficultRetry: { on: ['progressWithFailures'], maxUses: 2 } };
  validate(c);
  const hybrid = effectiveConfig(c, 'hybrid');
  assert.equal(hybrid.retry.stopOnRegression, false, 'base false preserved');
  assert.equal(hybrid.retry.maxRetries, 3);
  assert.equal(hybrid.retry.targeted.maxFiles, 1, 'untouched base key retained');
  assert.equal(hybrid.retry.targeted.maxCompilerCorrections, 0, 'explicit zero kept');
  assert.deepEqual(hybrid.localCoding.difficultRetry.on, ['progressWithFailures'], 'array replaced');
  assert.equal(hybrid.localCoding.maxOutputTokens, 8192, 'base local policy retained');
  const budget = effectiveConfig(c, 'budget');
  assert.equal(budget.retry.maxRetries, 0, 'hybrid override does not leak into budget');
  assert.equal(budget.retry.stopOnRegression, false);
});

test('rejects unknown keys, unsafe keys, invalid references, cycles, bad effort and invalid policy bounds', () => {
  const bad = [
    c => { c.unknown = true; },
    c => { delete c.models.coder.model; },
    c => { c.models.coder.extra = 1; },
    c => { c.models.coder.effort = 'typo'; },
    c => { c.models.coder.available = 'yes'; },
    c => { c.models.coder.local = 'yes'; },
    c => { c.models.coder.timeoutSeconds = 0; },
    c => { c.models.coder.contextTokens = 1.5; },
    c => { c.models.coder.variants = { bogus: 'x' }; },
    c => { c.models.coder.fallbacks = ['coder']; },
    c => { c.models.coder.fallbacks = ['flash']; c.models.flash.fallbacks = ['coder']; },
    c => { c.profiles.budget.models = {}; },
    c => { c.profiles.budget.unknown = {}; },
    c => { c.defaultProfile = 'missing'; },
    c => { delete c.defaultProfile; },
    c => { c.profiles.budget.assignments = { work: 'missing' }; },
    c => { c.profiles.budget.assignments = {}; c.profiles.budget.overrides = { complexBuild: 'coder' }; c.assignments = {}; c.profiles.budget.assignments = { work: 'flash' }; },
    c => { c.retry.maxRetries = 4; },
    c => { c.retry.maxRetries = -1; },
    c => { c.retry.maxMinutes = 31; },
    c => { c.retry.enabled = 'yes'; },
    c => { c.retry.targeted.maxFiles = 0; },
    c => { c.retry.targeted.maxCompilerCorrections = -1; },
    c => { c.retry.maxContinuations = -1; },
    c => { c.localCoding.maxEffort = 'ultra'; },
    c => { c.localCoding.maxOutputTokens = 0; },
    c => { c.localCoding.difficultRetry.maxOutputTokens = 8192; },
    c => { c.localCoding.difficultRetry.maxUses = 0; },
    c => { c.localCoding.difficultRetry.on = []; },
    c => { c.localCoding.difficultRetry.on = ['outputTruncated', 'outputTruncated']; },
    c => { c.localCoding.difficultRetry.on = ['madeUp']; },
    c => { c.models.coder.effort = 'xhigh'; },
    c => { c.models.coder.effort = 'max'; },
    c => { c.models.coder.effort = 'providerDefault'; },
    c => { c.models.flash.effort = 'high'; }, // ok? flash isn't local: this row is replaced below
  ];
  bad.pop();
  for (const change of bad) {
    const c = exampleConfig();
    change(c);
    assert.throws(() => validate(c), 'expected rejection for ' + change.toString().slice(0, 80));
  }
  const nonLocalDefault = exampleConfig();
  nonLocalDefault.models.flash.effort = 'providerDefault';
  assert.doesNotThrow(() => validate(nonLocalDefault), 'Flash/subscription keep independent effort settings');
  const legacyBadCycle = { models: { a: { model: 'a', effort: 'medium', fallbacks: ['b'] }, b: { model: 'b', effort: 'medium', fallbacks: ['a'] } }, assignments: { build: 'a' } };
  assert.throws(() => validate(legacyBadCycle), /Fallback cycle/);
  const poisoned = JSON.parse('{"models":{"a":{"model":"a","effort":"medium"}},"assignments":{"build":"a"},"__proto__":{"polluted":true}}');
  assert.throws(() => validate(poisoned), /Unsafe key/);
});

test('normalizes retry and local policies with safe defaults', () => {
  const c = exampleConfig();
  c.retry.stopOnRepeatedFailure = undefined;
  const p = resolveProfile(c);
  assert.equal(p.retry.stopOnRepeatedFailure, true);
  assert.equal(p.retry.maxContinuations, 0);
  assert.deepEqual(p.localCoding.difficultRetry, { maxOutputTokens: 16384, maxUses: 1, on: ['outputTruncated', 'reasoningLimitWithFailure', 'progressWithFailures'] });
  const noRetry = { models: { a: { model: 'a', effort: 'medium' } }, assignments: { build: 'a' } };
  assert.equal(retryPolicy(noRetry), null);
  assert.equal(localCodingPolicy(noRetry), null);
});

test('a reviewer that also wrote is told by its canonical model, across aliases, providers, effort and fallback writers', () => {
  const c = exampleConfig();
  c.models.writer = { model: 'same-model', opencode: 'local/coder-a', effort: 'high', local: true };
  c.models.alias = { model: 'same-model', opencode: 'other/coder-b', effort: 'low' };
  c.models.reviewer = { model: 'review-model', opencode: 'vendor/review', effort: 'medium', variants: { medium: 'medium' } };
  c.assignments = { build: 'writer', review: 'reviewer' };
  c.overrides = { complexBuild: 'writer', repair: 'writer' };
  c.profiles = { budget: { assignments: c.assignments, overrides: { ...c.overrides, independentReview: 'reviewer' } } };
  c.defaultProfile = 'budget';
  c.localCoding = { maxEffort: 'high', maxOutputTokens: 4096 };
  c.models.alias.available = false;
  validate(c);
  const same = (req) => resolveRoute(c, { task: 'review', stage: 'independentReview', ...req }).sameAsBuilder;
  assert.equal(same({ builder: 'writer' }), undefined);
  // the owner's choice counts, and says so when it is an alias of the writer
  c.models.reviewer = { model: 'same-model', opencode: 'vendor/alias-of-writer', effort: 'medium' };
  assert.equal(same({ builder: 'writer' }), true);
  // same model via a different provider alias is still the writer
  c.models.reviewer = { model: 'same-model', opencode: 'another/provider', effort: 'high' };
  assert.equal(same({ builder: 'writer' }), true);
  // a test-only/fallback writer counts too
  c.models.reviewer = { model: 'review-model', opencode: 'vendor/review', effort: 'medium' };
  assert.equal(same({ writers: [{ role: 'writer', model: 'same-model', opencode: 'local/coder-a' }, { role: 'repairer', model: 'review-model', opencode: 'vendor/review' }] }), true);
  // someone else named beside it goes first, and a reviewer that can't be used never does
  c.models.reviewer.fallbacks = ['writer'];
  assert.equal(resolveRoute(c, { task: 'review', stage: 'independentReview', builder: 'review-model' }).role, 'writer');
  c.models.reviewer = { ...c.models.reviewer, fallbacks: undefined, available: false };
  assert.throws(() => same({ builder: 'review-model' }), /No available alternative/);
  const other = exampleConfig();
  assert.throws(() => resolveRoute(other, { task: 'review', stage: 'independentReview', builder: undefined }), /requires builder/);
  const fallback = exampleConfig();
  fallback.models.coder.fallbacks = ['flash'];
  fallback.models.coder.available = false;
  assert.throws(() => resolveRoute(fallback, { task: 'build', profile: 'budget' }), /No available model/, 'never silently fall back from local to remote');
  const sameReviewer = exampleConfig();
  sameReviewer.models.flash.model = 'coder-model';
  assert.equal(resolveRoute(sameReviewer, { task: 'review', stage: 'independentReview', builder: 'coder', profile: 'budget' }).sameAsBuilder, true);
});

test('profile switching retains counters and writers and only tightens limits and deadline', () => {
  const c = exampleConfig();
  const budget = resolveProfile(c, 'budget');
  const now = 1_000_000;
  let s = initialState({ card: '12', topic: 't', profile: 'budget', digest: budget.digest, specHash: 'spec', baseSha: 'abc', policy: budget, now });
  s.counters = { dispatches: 2, repairs: 1, raised: 1, compilerCorrections: 0 };
  s.writerHistory.push({ role: 'coder', model: 'coder-model', opencode: 'local/coder-model', local: true, attempt: 1 });
  const hybrid = resolveProfile(c, 'hybrid');
  const switched = applyProfileSwitch(s, hybrid, { now: now + 60_000, profile: 'hybrid', digest: hybrid.digest });
  assert.equal(switched.counters.repairs, 1, 'spent counters retained');
  assert.equal(switched.counters.raised, 1);
  assert.deepEqual(switched.writerHistory, s.writerHistory, 'writer history retained');
  assert.ok(switched.limits.deadlineAt <= s.limits.deadlineAt, 'deadline cannot extend');
  assert.ok(switched.limits.maxRetries <= s.limits.maxRetries);
  const looser = { ...hybrid, retry: { ...hybrid.retry, maxRetries: 3 }, localCoding: { ...hybrid.localCoding, difficultRetry: { ...hybrid.localCoding.difficultRetry, maxUses: 3 } } };
  const tight = applyProfileSwitch(switched, looser, { now: now + 120_000, profile: 'hybrid', digest: 'new' });
  assert.ok(tight.limits.maxRetries <= switched.limits.maxRetries, 'switch never grants new repair slots');
  assert.ok(tight.limits.maxUses <= switched.limits.maxUses, 'switch never grants new raised uses');
  assert.equal(remaining(tight, now + 120_000).repairs, remaining(switched, now + 120_000).repairs);
  assert.ok(remaining(tight, now + 120_000).repairs <= 1);
});

test('host serialization omits providerDefault variants, uses configured variants only, and preflight fails closed', () => {
  const c = exampleConfig();
  const flash = resolveRoute(c, { task: 'work' });
  assert.deepEqual(hostModelRef(flash), { ok: true, host: 'opencode', modelId: 'vendor/flash-model', variant: null, ref: 'vendor/flash-model' });
  const coder = resolveRoute(c, { task: 'build' });
  assert.equal(hostModelRef(coder).ref, 'local/coder-model#high-8k');
  assert.equal(hostModelRef(coder, { difficult: true }).ref, 'local/coder-model#high-16k');
  const noVariants = exampleConfig();
  delete noVariants.models.coder.variants;
  const missing = resolveRoute(noVariants, { task: 'build' });
  assert.equal(hostModelRef(missing).ok, false);
  assert.match(hostModelRef(missing).reason, /no configured host variant/);
  const pre = preflightDispatch(coder, { retry: resolveProfile(c).retry, localCoding: resolveProfile(c).localCoding }, { inputText: 'x'.repeat(4000), difficultRetry: false });
  assert.equal(pre.ok, true);
  assert.equal(pre.request.outputCap, 8192);
  assert.equal(pre.request.modelRef, 'local/coder-model#high-8k');
  const raised = preflightDispatch(coder, { localCoding: resolveProfile(c).localCoding }, { inputText: 'x'.repeat(4000), difficultRetry: true });
  assert.equal(raised.request.outputCap, 16384);
  assert.equal(raised.request.modelRef, 'local/coder-model#high-16k');
  assert.equal(raised.request.outputCapReason, 'difficultRetry');
  const tooBig = preflightDispatch(coder, { localCoding: resolveProfile(c).localCoding }, { inputTokens: 30000, difficultRetry: true });
  assert.equal(tooBig.ok, false);
  assert.equal(tooBig.unsupported[0].field, 'context');
  const remote = resolveRoute(c, { task: 'work' });
  assert.equal(preflightDispatch(remote, resolveProfile(c).retry ? { localCoding: resolveProfile(c).localCoding } : {}).request.variant, null);
  // a plain string variant maps only the base request; raised budgets need an explicit raised variant
  const plain = exampleConfig();
  plain.models.coder.variants = { high: 'high-8k' };
  const plainPick = resolveRoute(plain, { task: 'build' });
  assert.equal(hostModelRef(plainPick).ok, true);
  assert.equal(hostModelRef(plainPick, { difficult: true }).ok, false);
  assert.equal(preflightDispatch(plainPick, { localCoding: resolveProfile(plain).localCoding }, { inputText: 'x', difficultRetry: true }).unsupported[0].field, 'outputCap');
});

test('review target honors the selected profile override and doctor accepts valid independent review routes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-review-profile-'));
  try {
    mkdirSync(join(dir, 'workflow/config'), { recursive: true });
    const c = exampleConfig();
    c.models.sub.available = true;
    c.models.altReview = { model: 'alt-review-model', agent: 'claude', effort: 'medium' };
    c.profiles.alt = { assignments: c.profiles.budget.assignments, overrides: { ...c.profiles.budget.overrides, independentReview: 'altReview' } };
    writeFileSync(join(dir, 'workflow/config/models.json'), JSON.stringify(c, null, 2));
    const { reviewTarget, reviewerCommand } = await import('../payload/workflow/tools/lib/reviewer.mjs');
    const pick = reviewTarget(dir, 'coder', { profile: 'alt' });
    assert.equal(pick.role, 'altReview');
    assert.equal(reviewerCommand(pick).bin, 'claude');
    const doc = spawnSync(process.execPath, [join(process.cwd(), 'payload/workflow/tools/doctor.mjs')], { cwd: dir, encoding: 'utf8' });
    assert.match(doc.stdout, /OK +Model routes/);
    assert.doesNotMatch(doc.stdout, /FIX +Model routes/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('profiles CLI works offline with human matrix and versioned JSON; harness rejects invented variants', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-profiles-cli-'));
  try {
    mkdirSync(join(dir, 'workflow/config'), { recursive: true });
    writeFileSync(join(dir, 'workflow/config/models.json'), JSON.stringify(exampleConfig(), null, 2));
    writeFileSync(join(dir, 'workflow/levels.json'), JSON.stringify({ phase: 'prototype' }));
    const cli = (...args) => spawnSync(process.execPath, [join(process.cwd(), 'payload/workflow/tools/models.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
    const human = cli('profiles');
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, /profile budget \(default\)/);
    assert.match(human.stdout, /profile premium/);
    assert.match(human.stdout, /disabled \(profiles\.premium\.assignments\.build\)/);
    assert.match(human.stdout, /build repair -> coder/);
    const json = cli('profiles', '--json');
    assert.equal(json.status, 0, json.stderr);
    const data = JSON.parse(json.stdout);
    assert.equal(data.version, 1);
    assert.equal(data.defaultProfile, 'budget');
    assert.equal(data.profiles.length, 3);
    const build = cli('build', 'complexBuild', '--profile', 'budget', '--json');
    assert.equal(build.status, 0, build.stderr);
    const out = JSON.parse(build.stdout);
    assert.equal(out.profile, 'budget');
    assert.equal(out.profileSource, 'flag');
    assert.equal(out.results[0].role, 'coder');
    assert.equal(out.results[0].local, true);
    assert.equal(out.results[0].outputCap, 8192);
    assert.equal(cli('build', '--profile', 'premium').status, 1);
    // no invented #effort: unconfigured effort gives base id and reports unsupported for dispatch
    const stripped = exampleConfig();
    delete stripped.models.coder.variants;
    writeFileSync(join(dir, 'workflow/config/models.json'), JSON.stringify(stripped, null, 2));
    const p = resolveRoute(stripped, { task: 'build' });
    assert.equal(hostModelRef(p).ok, false);
    assert.match(geminiMd('Demo', 'CLAUDE.md', exampleConfig()), /coder-model \(high\)/);
    assert.equal(modelsFromRouting(exampleConfig()).model, 'local/coder-model', 'default profile assignments drive OpenCode defaults');
    assert.match(commandFile('work', '', { commandModel: 'vendor/model#variant' }), /model: vendor\/model#variant/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
