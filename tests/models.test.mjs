// Verify editable workflow preferences without contacting a model provider.
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readModels, resolve, validate, agentOf } from '../payload/workflow/tools/models.mjs';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { codexFiles } from '../payload/workflow/tools/lib/codex.mjs';
import { commandFile } from '../payload/workflow/tools/lib/harness.mjs';

function multiModelConfig() {
  return validate({
    models: {
      primary: { model: 'gpt-6.3-astra', effort: 'medium' },
      secondary: { model: 'gemini-4-neon', effort: 'medium' },
      deep: { model: 'gpt-6.3-astra', effort: 'high' },
    },
    assignments: { build: 'secondary', review: 'opposite', spec: 'primary', next: 'secondary', ui: 'primary' },
    overrides: { complexBuild: 'primary', designBoard: 'deep', browserIteration: 'secondary', independentReview: 'opposite' },
  });
}

test('starter models.json uses gemini-4-neon with low, medium and high efforts', () => {
  const c = readModels('starter');
  for (const entry of Object.values(c.models)) {
    assert.equal(entry.model, 'gemini-4-neon');
    assert.ok(['low', 'medium', 'high'].includes(entry.effort));
  }
  assert.equal(resolve(c, 'next').effort, 'low');
  assert.equal(resolve(c, 'work').effort, 'medium');
  assert.equal(resolve(c, 'build').effort, 'medium');
  assert.equal(resolve(c, 'build', 'complexBuild').effort, 'high');
  assert.equal(resolve(c, 'arch').effort, 'high');
  assert.equal(resolve(c, 'review').effort, 'high');
  assert.equal(resolve(c, 'ui', 'designBoard').effort, 'high');
  assert.equal(resolve(c, 'ui', 'browserIteration').effort, 'medium');
});

test('stage choices and actual builder take precedence over defaults', () => {
  const c = multiModelConfig();
  assert.equal(resolve(c, 'build').role, 'secondary');
  assert.equal(resolve(c, 'build', 'complexBuild').role, 'primary');
  assert.equal(resolve(c, 'ui', 'designBoard').effort, 'high');
  assert.equal(resolve(c, 'ui', 'browserIteration').role, 'secondary');
  assert.match(resolve(c, 'review').reason, /assumed/);
  assert.equal(resolve(c, 'review', 'independentReview', 'deep').role, 'secondary');
  assert.equal(resolve(c, 'review', undefined, c.models.secondary.model).role, 'primary');
  c.assignments.build = 'deep';
  assert.equal(resolve(c, 'review').role, 'secondary');
  assert.throws(() => resolve(c, 'review', undefined, 'unknown'));
  assert.throws(() => resolve(c, 'ui', 'complexBuild'));
});

test('independent review checks the actual model even for fixed reviewer roles', () => {
  const c = multiModelConfig();
  const builder = resolve(c, 'build', 'complexBuild');
  const review = source => resolve(c, 'review', 'independentReview', source);
  assert.throws(() => review(), /requires builder/);
  assert.notEqual(review(builder.model).model, builder.model);
  c.overrides.independentReview = 'deep';
  assert.throws(() => review(builder.role), /must differ/);
  assert.throws(() => review('missing'), /Unknown builder/);
  assert.equal(review('secondary').role, 'deep');
});

test('listing shows configured models and independentReview syntax when enabled', () => {
  const run = (cwd, ...args) => spawnSync(process.execPath, [join(process.cwd(), 'payload/workflow/tools/models.mjs'), ...args], { cwd, encoding: 'utf8' });
  const list = run('starter');
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /\/work gemini-4-neon medium/);
  assert.match(list.stdout, /\/build gemini-4-neon high \(deep, complexBuild\)/);

  const dir = mkdtempSync(join(tmpdir(), 'kit-models-list-'));
  try {
    const cfgDir = join(dir, 'workflow/config');
    mkdirSync(cfgDir, { recursive: true });
    writeFileSync(join(cfgDir, 'models.json'), JSON.stringify(multiModelConfig(), null, 2));
    const multiList = run(dir);
    assert.equal(multiList.status, 0, multiList.stderr);
    assert.match(multiList.stdout, /independentReview builder=/);
    assert.equal(run(dir, 'review', 'independentReview').status, 1);
    assert.match(run(dir, 'review', 'independentReview', 'builder=primary').stdout, /secondary/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('reject invalid routing before generating commands', () => {
  for (const change of [
    c => c.assignments.build = 'missing',
    c => delete c.assignments.review,
    c => c.models.primary.effort = 'typo',
    c => c.models.primary.opencode = 'no-provider',
    c => c.overrides.complexBuild = 'opposite',
    c => c.models.primary.model = c.models.secondary.model,
  ]) {
    const c = multiModelConfig();
    change(c);
    assert.throws(() => validate(c));
  }
});

test('provider model pins are opt-in', () => {
  const c = readModels('starter');
  const plan = () => codexFiles([], () => '', c).get('.codex/agents/workflow-plan.toml');
  assert.doesNotMatch(plan(), /^model =/m);
  c.models.primary.codex = true;
  assert.ok(plan().includes(c.models.primary.model));
  assert.match(plan(), /effort = "medium"/);
  assert.match(commandFile('build', '', { commandModel: 'vendor/name#medium' }), /model: vendor\/name#medium/);
});

test('agentOf resolves explicit agent or infers from model name, and rejects invalid agent', () => {
  const c = multiModelConfig();
  assert.equal(resolve(c, 'review', 'independentReview', 'gemini-4-neon').agent, 'codex');
  assert.equal(resolve(c, 'build').agent, 'antigravity');
  assert.equal(agentOf({ model: 'claude-4-sonnet' }), 'claude');
  assert.equal(agentOf({ model: 'custom-model', agent: 'opencode' }), 'opencode');
  c.models.primary.agent = 'opencode';
  assert.equal(validate(c).models.primary.agent, 'opencode');
  c.models.primary.agent = 'bad agent!';
  assert.throws(() => validate(c), /Invalid agent/);
});
