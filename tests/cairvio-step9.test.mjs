// Step 9 verification: module file classification, `cairvio module list|add|remove|run`,
// dependency/conflict validation, explicit `--scaffold`, idempotency, edit preservation,
// runtime/skill/guide activation, rollback, and packed tarball inclusion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runtimeRoot } from '../src/project.mjs';
import {
  applyModulePlan,
  buildModulePlan,
  loadModuleCatalog,
  mergeModuleRuntimeConfig,
  validateModuleChange,
} from '../src/modules.mjs';
import { packRelease } from '../scripts/pack-cairvio.mjs';

const BIN = join(runtimeRoot, 'bin/cairvio.mjs');

function makeScratch(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-s9-')));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const home = join(temp, 'home');
  mkdirSync(home, { recursive: true });
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig') };
  delete env.NODE_TEST_CONTEXT;
  return { temp, home, env };
}

function runCli(args, { cwd, env }) {
  return spawnSync(process.execPath, [BIN, ...args], {
    cwd, env, encoding: 'utf8', windowsHide: true,
  });
}

function initProject(dir, env, { withPackageJson = true, lang = 'typescript' } = {}) {
  mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, env, windowsHide: true });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, env, windowsHide: true });
  if (withPackageJson) {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({
      name: 'mod-demo',
      version: '0.1.0',
      type: 'module',
      scripts: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
    }, null, 2) + '\n');
  }
  const r = runCli(['init', '--lang', lang, ...(lang === 'typescript' ? ['--typecheck', 'npm run typecheck'] : [])], { cwd: dir, env });
  assert.equal(r.status, 0, r.stderr);
}

test('step 9: every file across all 9 modules is explicitly classified and runtime code stays runtimeOnly', () => {
  const catalog = loadModuleCatalog(runtimeRoot);
  const expected = ['ui', 'security', 'testing', 'dev', 'map', 'deploy', 'production', 'ai', 'cluster'];
  assert.deepEqual([...catalog.keys()], expected);

  for (const mod of catalog.values()) {
    assert.ok(mod.files.length > 0, `module ${mod.name} has files`);
    for (const f of mod.files) {
      assert.ok(f.role, `${mod.name}/${f.rel} has role`);
      if (f.rel.startsWith('payload/workflow/') || f.rel.startsWith('payload/.claude/skills/') || f.rel.startsWith('payload/docs/run/')) {
        assert.equal(f.runtimeOnly, true, `${mod.name}/${f.rel} must be runtimeOnly`);
      }
    }
  }

  // Verify specific module mappings
  assert.deepEqual(catalog.get('cluster').requires, ['deploy']);
  assert.ok(catalog.get('ui').skills.includes('ui'));
  assert.ok(catalog.get('cluster').guides.includes('CLUSTER'));
  assert.equal(catalog.get('ai').scripts.cases, 'cairvio module run ai cases');
  assert.equal(catalog.get('deploy').scripts.deploy, 'cairvio module run deploy deploy');
  assert.equal(catalog.get('production').scripts.start, 'node --import tsx src/server/server.ts');
  assert.ok(catalog.get('ai').config?.ai?.wrapper);
});

test('step 9: dependency, conflict, and unknown-module validation blocks invalid changes before mutation', t => {
  const { temp, env } = makeScratch(t);
  const repo = join(temp, 'deps');
  initProject(repo, env);

  // Unknown module rejected
  const bad = runCli(['module', 'add', 'nonexistent'], { cwd: repo, env });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /Unknown module/i);
  assert.deepEqual(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).modules, []);

  // Dependency rejected (cluster requires deploy)
  const depFail = runCli(['module', 'add', 'cluster'], { cwd: repo, env });
  assert.notEqual(depFail.status, 0);
  assert.match(depFail.stderr, /requires "deploy"/i);
  assert.deepEqual(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).modules, []);

  // Adding both together succeeds in canonical catalog order
  const both = runCli(['module', 'add', 'cluster', 'deploy'], { cwd: repo, env });
  assert.equal(both.status, 0, both.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).modules, ['deploy', 'cluster']);

  // Removing deploy while cluster is still enabled is blocked
  const remFail = runCli(['module', 'remove', 'deploy'], { cwd: repo, env });
  assert.notEqual(remFail.status, 0);
  assert.match(remFail.stderr, /while "cluster" is enabled/i);
  assert.deepEqual(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).modules, ['deploy', 'cluster']);

  // Removing both succeeds
  const remBoth = runCli(['module', 'remove', 'deploy', 'cluster'], { cwd: repo, env });
  assert.equal(remBoth.status, 0, remBoth.stderr);
  assert.deepEqual(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).modules, []);

  // Synthetic conflict check in validator
  const synthetic = new Map([
    ['a', { name: 'a', requires: [], conflicts: ['b'] }],
    ['b', { name: 'b', requires: [], conflicts: ['a'] }],
  ]);
  assert.throws(() => validateModuleChange(synthetic, [], { toAdd: ['a', 'b'] }), /conflicts with/i);
});

test('step 9: single-module variants, skills/guides/config activation, and zero runtime files copied', t => {
  const { temp, env } = makeScratch(t);
  const repo = join(temp, 'variants');
  initProject(repo, env);

  // Before ui/cluster: module skills & guides are inactive
  const skillsBefore = JSON.parse(runCli(['skill', 'list', '--json'], { cwd: repo, env }).stdout);
  assert.ok(!skillsBefore.includes('ui'), 'ui skill must be inactive before enabling ui module');
  const guidesBefore = JSON.parse(runCli(['skill', 'guides', '--json'], { cwd: repo, env }).stdout);
  assert.ok(!guidesBefore.includes('CLUSTER'), 'CLUSTER guide must be inactive before enabling cluster');

  // Exercise every single module individually
  const singles = ['ui', 'security', 'testing', 'dev', 'map', 'deploy', 'production', 'ai'];
  for (const mod of singles) {
    const add = runCli(['module', 'add', mod], { cwd: repo, env });
    assert.equal(add.status, 0, `add ${mod}: ${add.stderr}`);
    const doc = JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8'));
    assert.deepEqual(doc.modules, [mod]);
    assert.equal(existsSync(join(repo, 'workflow')), false, `no workflow/ runtime code copied for ${mod}`);

    const doctor = runCli(['doctor'], { cwd: repo, env });
    assert.equal(doctor.status, 0, `doctor for ${mod}: ${doctor.stderr}`);
    assert.match(doctor.stdout, new RegExp(`Modules\\s+${mod}`));

    const syncCheck = runCli(['sync', '--check'], { cwd: repo, env });
    assert.equal(syncCheck.status, 0, `sync --check for ${mod}: ${syncCheck.stderr}`);

    if (mod === 'ui') {
      const skills = JSON.parse(runCli(['skill', 'list', '--json'], { cwd: repo, env }).stdout);
      assert.ok(skills.includes('ui'), 'ui skill active when ui module enabled');
      const showUi = runCli(['skill', 'show', 'ui'], { cwd: repo, env });
      assert.equal(showUi.status, 0, showUi.stderr);
      assert.ok(showUi.stdout.length > 20);
    }

    const rem = runCli(['module', 'remove', mod], { cwd: repo, env });
    assert.equal(rem.status, 0, `remove ${mod}: ${rem.stderr}`);
    assert.deepEqual(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).modules, []);
  }

  // Supported combination: deploy + cluster activates CLUSTER guide
  assert.equal(runCli(['module', 'add', 'deploy', 'cluster'], { cwd: repo, env }).status, 0);
  const guidesAfter = JSON.parse(runCli(['skill', 'guides', '--json'], { cwd: repo, env }).stdout);
  assert.ok(guidesAfter.includes('CLUSTER'));
  const showCluster = runCli(['skill', 'guide', 'CLUSTER'], { cwd: repo, env });
  assert.equal(showCluster.status, 0, showCluster.stderr);
  assert.ok(showCluster.stdout.length > 20);

  // Module config merge activates ai config into security.egress without mutating base
  const merged = mergeModuleRuntimeConfig(runtimeRoot, ['ai'], { roots: ['src'], security: { egress: ['example.com'] } });
  assert.equal(merged.ai.wrapper, 'src/server/ai.ts');
  assert.deepEqual(merged.security.egress, ['example.com', 'api.anthropic.com']);
  assert.equal(merged.egress, undefined);

  // config set rejects broken module dependencies (cluster without deploy)
  const badCfg = runCli(['config', 'set', 'modules', '["cluster"]'], { cwd: repo, env });
  assert.notEqual(badCfg.status, 0);
  assert.match(badCfg.stderr, /requires "deploy"/i);

  // `cairvio module run` resolves cross-package relative core imports & rejects prototype keys
  const protoKey = runCli(['module', 'run', 'deploy', 'constructor'], { cwd: repo, env });
  assert.notEqual(protoKey.status, 0);
  assert.match(protoKey.stderr, /has no runtime script "constructor"/i);
  const runDeploy = runCli(['module', 'run', 'deploy', 'deploy', '--help'], { cwd: repo, env });
  assert.doesNotMatch(runDeploy.stderr, /ERR_MODULE_NOT_FOUND/);
  assert.ok(loadModuleCatalog(runtimeRoot).get('ai').runtimeTargets.cases.nodeFlags.includes('--import'));
});

test('step 9: explicit --scaffold, add twice, remove twice, edit preservation, and engine rollback', t => {
  const { temp, home, env } = makeScratch(t);
  const repo = join(temp, 'lifecycle');
  initProject(repo, env);

  // Add ui without --scaffold: no starter assets copied, scripts added
  const add1 = runCli(['module', 'add', 'ui', '--json'], { cwd: repo, env });
  assert.equal(add1.status, 0, add1.stderr);
  const res1 = JSON.parse(add1.stdout);
  assert.deepEqual(res1.added, ['ui']);
  assert.deepEqual(res1.scaffolded, []);
  assert.deepEqual(res1.addedScripts.sort(), ['look', 'memory', 'shots', 'smooth', 'ui:loop', 'weigh']);
  assert.equal(existsSync(join(repo, 'docs/STYLE.md')), false);
  assert.equal(existsSync(join(repo, 'workflow')), false);

  // Add ui a second time: clean no-op, no duplicate scripts
  const add2 = runCli(['module', 'add', 'ui', '--json'], { cwd: repo, env });
  assert.equal(add2.status, 0, add2.stderr);
  const res2 = JSON.parse(add2.stdout);
  assert.deepEqual(res2.added, []);
  assert.equal(res2.changed, 0);

  // Explicit --scaffold with duplicate module name deduplicates cleanly and copies zero runtime code
  const scaf = runCli(['module', 'add', 'ui', 'ui', '--scaffold', '--json'], { cwd: repo, env });
  assert.equal(scaf.status, 0, scaf.stderr);
  const scafRes = JSON.parse(scaf.stdout);
  assert.ok(scafRes.scaffolded.includes('docs/STYLE.md'));
  assert.ok(scafRes.scaffolded.includes('src/web/dom.ts'));
  assert.equal(existsSync(join(repo, 'workflow')), false);

  // User edits a scaffolded doc and customizes one package.json script
  writeFileSync(join(repo, 'docs/STYLE.md'), '# My Custom Style Guide\n');
  const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  pkg.scripts.look = 'node custom-look.mjs';
  writeFileSync(join(repo, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');

  // Re-running --scaffold preserves the edited doc
  const scaf2 = runCli(['module', 'add', 'ui', '--scaffold', '--json'], { cwd: repo, env });
  assert.equal(scaf2.status, 0, scaf2.stderr);
  assert.equal(readFileSync(join(repo, 'docs/STYLE.md'), 'utf8'), '# My Custom Style Guide\n');

  // Remove ui: removes unchanged `ui:loop`, preserves edited `look` and all user/starter files
  const rem1 = runCli(['module', 'remove', 'ui', '--json'], { cwd: repo, env });
  assert.equal(rem1.status, 0, rem1.stderr);
  const rem1Res = JSON.parse(rem1.stdout);
  assert.deepEqual(rem1Res.removed, ['ui']);
  assert.deepEqual(rem1Res.removedScripts.sort(), ['memory', 'shots', 'smooth', 'ui:loop', 'weigh']);
  assert.deepEqual(rem1Res.retainedScripts, ['look']);
  const pkgAfter = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  assert.equal(pkgAfter.scripts.look, 'node custom-look.mjs');
  assert.equal(pkgAfter.scripts['ui:loop'], undefined);
  assert.equal(readFileSync(join(repo, 'docs/STYLE.md'), 'utf8'), '# My Custom Style Guide\n');
  assert.equal(existsSync(join(repo, 'src/web/dom.ts')), true);

  // Remove ui a second time: clean no-op
  const rem2 = runCli(['module', 'remove', 'ui', '--json'], { cwd: repo, env });
  assert.equal(rem2.status, 0, rem2.stderr);
  const rem2Res = JSON.parse(rem2.stdout);
  assert.deepEqual(rem2Res.removed, []);
  assert.equal(rem2Res.changed, 0);

  // Rollback test: inject a failure mid-apply and confirm cairvio.json & package.json roll back automatically
  const beforeCfg = readFileSync(join(repo, 'cairvio.json'), 'utf8');
  const beforePkg = readFileSync(join(repo, 'package.json'), 'utf8');
  const ctx = { runtimeRoot, projectRoot: repo, worktreeRoot: repo, mainWorktreeRoot: repo, home, mode: 'standalone' };
  const proj = JSON.parse(beforeCfg);
  const { plan } = buildModulePlan(ctx, proj, { toAdd: ['ai'], scaffold: false });
  assert.throws(
    () => applyModulePlan(plan, { onAfterStep: i => { if (i === 0) throw Error('Injected failure'); } }),
    /Injected failure/
  );
  assert.equal(readFileSync(join(repo, 'cairvio.json'), 'utf8'), beforeCfg);
  assert.equal(readFileSync(join(repo, 'package.json'), 'utf8'), beforePkg);
});

test('step 9: packed Cairvio tarball includes modules/ without internal tests', () => {
  const dry = packRelease({ root: runtimeRoot, dryRun: true });
  assert.match(dry.output, /modules\/ui\/module\.json/);
  assert.match(dry.output, /modules\/ai\/config\.json/);
  assert.doesNotMatch(dry.output, /tests\/modules\//);
});
