// Protecting main (workflow/tools/protect.mjs): the rule sent to GitHub, what its answer means, and the push guard tried with real git.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checksOf, needsApproval, repoName, reviewsOf, ruleset, verdict, watchesPulls } from '../../payload/workflow/tools/lib/protect.mjs';

const script = fileURLToPath(new URL('../../payload/workflow/tools/protect.mjs', import.meta.url));

describe('the GitHub rule', () => {
  it('forbids deleting the default branch and pushes that rewrite it, and nothing else', () => {
    const r = ruleset();
    assert.deepEqual(r.rules.map((x) => x.type), ['deletion', 'non_fast_forward']);
    assert.deepEqual((r.conditions as { ref_name: { include: string[] } }).ref_name.include, ['~DEFAULT_BRANCH']);
  });
  it('knows which workflows look at a pull request', () => {
    for (const w of ['on: pull_request', 'on: [push, workflow_dispatch]', 'on:\n  push:\n  workflow_dispatch:', '"on":\n  push:\n    branches: ["**"]', "on:\n  push:\n    branches: [main]\n  pull_request:\n", 'name: x\non:\n  - push\n  - pull_request']) assert.equal(watchesPulls(w), true, w);
    for (const w of ['on:\n  push:\n    branches: [main]\njobs:\n  a: { runs-on: x }', 'on:\r\n  push:\r\n    tags:\r\n      - v1\r\n', 'on: workflow_dispatch', 'on:\n  schedule:\n    - cron: "0 0 * * *"\njobs:\n  push:\n    x: 1', 'on: # not pull_request\n  release:']) assert.equal(watchesPulls(w), false, w);
    const files: Record<string, string> = { '.github/workflows/deploy.yml': 'on:\n  push:\n    branches: [main]', '.github/workflows/readme.md': 'x' };
    const git = (...a: string[]) => (a[0] === 'ls-tree' ? Object.keys(files).join('\n') : files[a[1]!.slice(a[1]!.indexOf(':') + 1)]!);
    assert.deepEqual(checksOf(git, 'HEAD'), { any: false, gate: false });
    files['.github/workflows/cairvio-gate.yml'] = 'on: [pull_request]';
    assert.deepEqual(checksOf(git, 'HEAD'), { any: true, gate: true });
  });
  it('counts the last word of each person of the project, about this very commit', () => {
    const r = (login: string, state: string, oid = 'new', authorAssociation = 'MEMBER') => ({ author: { login }, state, authorAssociation, commit: { oid } });
    const ok = (reviews: ReturnType<typeof r>[], reviewDecision = '') => reviewsOf({ reviewDecision, reviews, headRefOid: 'new' }).ok;
    assert.equal(ok([r('a', 'APPROVED')]), true);
    assert.equal(ok([r('a', 'APPROVED', 'old')]), false);
    assert.equal(ok([r('a', 'APPROVED', 'new', 'NONE')]), false);
    assert.equal(ok([r('a', 'APPROVED'), r('b', 'CHANGES_REQUESTED')]), false);
    assert.equal(ok([r('a', 'CHANGES_REQUESTED'), r('a', 'COMMENTED'), r('a', 'APPROVED')]), true);
    assert.equal(ok([r('a', 'APPROVED')], 'REVIEW_REQUIRED'), false, 'a rule on GitHub counts more');
    assert.deepEqual([needsApproval({ project: { audience: 'team' } }), needsApproval({ project: { audience: 'team' }, session: { approval: false } }), needsApproval({ session: { approval: true } }), needsApproval({})], [true, false, true, false]);
  });
  it('requires a fresh approval for team pull requests only', () => {
    const review = (flow: string, team: boolean) => ruleset(flow, team).rules.find(r => r.type === 'pull_request');
    assert.equal((review('pr', false) as { parameters?: { required_approving_review_count?: number } }).parameters?.required_approving_review_count, 0, 'main takes only pull requests, also from one person');
    assert.equal(review('direct', true), undefined);
    assert.deepEqual(review('pr', true), { type: 'pull_request', parameters: {
      required_approving_review_count: 1, dismiss_stale_reviews_on_push: true, require_code_owner_review: false,
      require_last_push_approval: false, required_review_thread_resolution: false,
    } });
    assert.notEqual(ruleset('pr', true).name, ruleset('pr').name);
  });
  it('asks GitHub about the repository by its full name, never with the owner twice', () => {
    assert.equal(repoName({ owner: 'me', repo: 'me/app' }), 'me/app', 'the installer writes board.repo as owner/name');
    assert.equal(repoName({ owner: 'me', repo: 'app' }), 'me/app', 'a bare name gets the owner in front');
  });
  it('a refusal for a private repository on the free plan is said in plain words, and is not a crash', () => {
    const v = verdict(1, '{"message":"Upgrade to GitHub Pro or make this repository public to enable this feature.","status":"403"}');
    assert.equal(v.ok, false);
    assert.match(v.line, /paid plan .* or a public repository; the guard on this computer still works/);
    assert.equal(verdict(0, '{}').ok, true);
    assert.doesNotMatch(verdict(1, 'gh: Resource not accessible by integration (HTTP 403)').line, /paid plan/, 'another refusal is passed on as it is');
  });
});

describe('the guard on this computer', () => {
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const push = (cwd: string, ...a: string[]) => spawnSync('git', ['push', ...a], { cwd, encoding: 'utf8' });
  it('refuses a force push and a delete of main, and lets a normal push and another branch through', () => {
    const dir = mkdtempSync(join(tmpdir(), 'protect-'));
    try {
      git(dir, 'init', '--bare', '-b', 'main', 'origin.git');
      git(dir, 'clone', 'origin.git', 'work');
      const work = join(dir, 'work');
      for (const [k, v] of [['user.name', 't'], ['user.email', 't@example.com'], ['commit.gpgsign', 'false']]) git(work, 'config', k, v);
      const commit = (name: string) => { writeFileSync(join(work, name), name); git(work, 'add', '.'); git(work, 'commit', '-m', name); };
      git(work, 'checkout', '-b', 'main');
      commit('one'); commit('two');
      // gh stands in as a script that answers like GitHub does for a private repository on the free plan, and like GitHub
      // does for an address that does not exist when it is asked about any other repository
      mkdirSync(join(work, 'workflow'), { recursive: true }); writeFileSync(join(work, 'workflow/config.json'), JSON.stringify({ board: { owner: 'me', repo: 'me/app' } }));
      const fakeGh = join(dir, 'gh.mjs');
      writeFileSync(fakeGh, [
        'if (!process.argv.includes("repos/me/app/rulesets")) { console.log("gh: Not Found (HTTP 404)"); process.exit(1); }',
        'console.log(JSON.stringify({ message: "Upgrade to GitHub Pro or make this repository public to enable this feature.", status: "403" })); process.exit(1);',
      ].join('\n'));
      const out = execFileSync(process.execPath, [script], { cwd: work, encoding: 'utf8', env: { ...process.env, WORKFLOW_GH: fakeGh } });
      assert.match(out, /refused \(git hook pre-push\)/);
      assert.match(out, /GitHub: not set\. Rules for a private repository need a paid plan/);
      assert.equal(push(work, 'origin', 'main').status, 0, 'a normal push goes through');
      git(work, 'reset', '--hard', 'HEAD~1');
      commit('other');
      const forced = push(work, '--force', 'origin', 'main');
      assert.notEqual(forced.status, 0);
      assert.match(forced.stderr + forced.stdout, /refused: this push would rewrite main/);
      const deleted = push(work, 'origin', ':main');
      assert.match(deleted.stderr + deleted.stdout, /refused: this push would delete main/);
      assert.equal(push(work, '--force', 'origin', 'main:scratch').status, 0, 'another branch is not guarded');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
