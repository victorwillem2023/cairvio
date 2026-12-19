// Step 10 verification: `cairvio adopt` across full, lean, minimal, team variants,
// dirty trees, active sessions, missing hashes, edited scripts, custom hooks, ignored specs,
// baseline moves, conflicting home config, interrupted writes, post-apply verification rollback,
// restore conflict detection, and second-adoption no-op.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runtimeRoot } from '../src/project.mjs';
import { applyAdoptPlan, buildAdoptPlan, inventoryLegacy } from '../src/adopt.mjs';

const BIN = join(runtimeRoot, 'bin/cairvio.mjs');
const INSTALLER = join(runtimeRoot, 'install.mjs');

function makeScratch(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-s10-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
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

function installLegacyRepo(dir, env, extraArgs = []) {
  mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, env, windowsHide: true });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, env, windowsHide: true });
  const r = spawnSync(process.execPath, [INSTALLER, dir, '--repo', 'owner/demo', ...extraArgs], {
    cwd: runtimeRoot, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(r.status, 0, `install.mjs failed: ${r.stdout}\n${r.stderr}`);
  execFileSync('git', ['add', '-A'], { cwd: dir, env, windowsHide: true });
  execFileSync('git', ['commit', '-q', '-m', '5.x install'], { cwd: dir, env, windowsHide: true });
}

test('step 10: adopts real 5.x full, lean, minimal and team installs cleanly and second adopt is a no-op', t => {
  const { temp, env } = makeScratch(t);
  const cases = [
    { name: 'full', args: ['--profile', 'product', '--with', 'ai'], expectProfile: 'product' },
    { name: 'lean', args: ['--lean'], expectProfile: 'solo' },
    { name: 'minimal', args: ['--profile', 'minimal'], expectProfile: 'minimal' },
    { name: 'team', args: ['--profile', 'team'], expectProfile: 'team' },
  ];

  for (const c of cases) {
    const repo = join(temp, c.name);
    installLegacyRepo(repo, env, c.args);

    // Dry-run is read-only
    const dry = runCli(['adopt', '--dry-run', '--json'], { cwd: repo, env });
    assert.equal(dry.status, 0, `${c.name} dry-run: ${dry.stderr}`);
    const dryJson = JSON.parse(dry.stdout);
    assert.equal(dryJson.dryRun, true);
    assert.equal(dryJson.profile, c.expectProfile);
    assert.equal(existsSync(join(repo, 'cairvio.json')), false, 'dry-run must not write cairvio.json');
    assert.equal(existsSync(join(repo, 'workflow/record')), true);

    // Apply migrates cleanly
    const app = runCli(['adopt', '--apply', '--json'], { cwd: repo, env });
    assert.equal(app.status, 0, `${c.name} apply: ${app.stderr}`);
    const appJson = JSON.parse(app.stdout);
    assert.equal(appJson.dryRun, false);
    assert.equal(appJson.alreadyAdopted, false);
    assert.equal(existsSync(join(repo, 'cairvio.json')), true);
    assert.equal(existsSync(join(repo, 'workflow/record')), false);
    assert.equal(existsSync(join(repo, '.cairvio/glue.json')), true);

    const cfg = JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8'));
    assert.equal(cfg.profile, c.expectProfile);
    if (cfg.tests) assert.doesNotMatch(cfg.tests, /workflow\/tests/);
    if (c.name === 'full') assert.ok(cfg.modules.includes('ai'));
    if (c.name === 'minimal') assert.deepEqual(cfg.modules, []);

    // package.json keeps app `test` script (translated off workflow/tools) and removes `test:kit`
    const pkgAfter = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
    assert.ok(pkgAfter.scripts.test, `${c.name}: package.json must keep test script`);
    assert.doesNotMatch(pkgAfter.scripts.test, /workflow\/tools/);
    assert.equal(pkgAfter.scripts['test:kit'], undefined);

    // workflow.kit git config unset
    const kitCfg = spawnSync('git', ['config', '--local', '--get', 'workflow.kit'], { cwd: repo, env, encoding: 'utf8', windowsHide: true });
    assert.notEqual(kitCfg.status, 0);

    // Adopted project passes doctor, sync --check, and board --labels
    assert.equal(runCli(['doctor'], { cwd: repo, env }).status, 0);
    assert.equal(runCli(['sync', '--check'], { cwd: repo, env }).status, 0);
    assert.equal(runCli(['board', '--labels'], { cwd: repo, env }).status, 0);

    // Second adoption is a clean no-op
    const second = runCli(['adopt', '--apply', '--json'], { cwd: repo, env });
    assert.equal(second.status, 0, second.stderr);
    const secondJson = JSON.parse(second.stdout);
    assert.equal(secondJson.alreadyAdopted, true);
    assert.equal(secondJson.changed, 0);
  }
});

test('step 10: blocks --apply on dirty tree, active sessions and unsupported record versions; dry-run works on dirty tree', t => {
  const { temp, env } = makeScratch(t);
  const repo = join(temp, 'guards');
  installLegacyRepo(repo, env, ['--lean']);

  // Dirty untracked file: dry-run succeeds, apply blocks
  writeFileSync(join(repo, 'untracked.txt'), 'wip\n');
  const dryDirty = runCli(['adopt', '--dry-run', '--json'], { cwd: repo, env });
  assert.equal(dryDirty.status, 0, dryDirty.stderr);
  assert.equal(JSON.parse(dryDirty.stdout).dirty, true);
  const appDirty = runCli(['adopt', '--apply'], { cwd: repo, env });
  assert.notEqual(appDirty.status, 0);
  assert.match(appDirty.stderr, /clean Git worktree/i);
  rmSync(join(repo, 'untracked.txt'));

  // Active linked worktree blocks --apply
  const sessionDir = join(temp, 'guards-feat');
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'feat', sessionDir, 'HEAD'], { cwd: repo, env, windowsHide: true });
  const appSession = runCli(['adopt', '--apply'], { cwd: repo, env });
  assert.notEqual(appSession.status, 0);
  assert.match(appSession.stderr, /linked session worktrees are active/i);
  execFileSync('git', ['worktree', 'remove', '--force', sessionDir], { cwd: repo, env, windowsHide: true });

  // Unsupported record version rejected before mutation
  const recPath = join(repo, 'workflow/record');
  const origRec = readFileSync(recPath, 'utf8');
  writeFileSync(recPath, origRec.replace(/^version=.*/m, 'version=1.0.0'));
  const badVer = runCli(['adopt', '--dry-run'], { cwd: repo, env });
  assert.notEqual(badVer.status, 0);
  assert.match(badVer.stderr, /Unsupported workflow\/record version/i);
});

test('step 10: preserves edited files/scripts/hooks, moves baseline & ignored specs, and handles conflicting home config', t => {
  const { temp, home, env } = makeScratch(t);
  const repo = join(temp, 'messy');
  installLegacyRepo(repo, env, ['--lean']);

  // 1) User edits a kit tool file (hash differs from workflow/record)
  const gatePath = join(repo, 'workflow/tools/gate.mjs');
  writeFileSync(gatePath, readFileSync(gatePath, 'utf8') + '\n// user customization\n');

  // 2) User adds a custom package.json script referencing a workflow/tools file
  const customTool = join(repo, 'workflow/tools/custom-check.mjs');
  writeFileSync(customTool, 'console.log("custom");\n');
  const pkg = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8'));
  pkg.scripts['my:check'] = 'node workflow/tools/custom-check.mjs';
  writeFileSync(join(repo, 'package.json'), JSON.stringify(pkg, null, 2) + '\n');

  // 3) User has a custom hook in .claude/settings.json
  const claudeSettings = join(repo, '.claude/settings.json');
  const cs = JSON.parse(readFileSync(claudeSettings, 'utf8'));
  cs.hooks = cs.hooks ?? {};
  cs.hooks.PreToolUse = [...(cs.hooks.PreToolUse ?? []), { matcher: 'Bash', hooks: [{ type: 'command', command: 'echo user-hook' }] }];
  writeFileSync(claudeSettings, JSON.stringify(cs, null, 2) + '\n');

  // 4) Baseline file + gitignored waiting spec
  writeFileSync(join(repo, 'workflow/tools/baseline.json'), '{"counts":{"size":2}}\n');
  mkdirSync(join(repo, 'workflow/specs'), { recursive: true });
  writeFileSync(join(repo, 'workflow/specs/waiting-card.md'), '# Waiting Spec\n');

  // 5) Legacy config has personal keys (editor + ports); home already has a conflicting editor
  const cfgFile = join(repo, 'workflow/config/project.json');
  const cfgPath = existsSync(cfgFile) ? cfgFile : join(repo, 'workflow/config.json');
  const leg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  leg.editor = 'vim';
  leg.ports = { main: 4100, first: 4101 };
  writeFileSync(cfgPath, JSON.stringify(leg, null, 2) + '\n');
  writeFileSync(join(home, 'config.json'), JSON.stringify({ schemaVersion: 1, editor: 'code' }, null, 2) + '\n');

  // Commit all tracked changes (leaving ignored specs as ignored)
  execFileSync('git', ['add', '-A'], { cwd: repo, env, windowsHide: true });
  execFileSync('git', ['commit', '-q', '-m', 'user edits'], { cwd: repo, env, windowsHide: true });

  // Without --update-home, home config is untouched
  const dry = runCli(['adopt', '--dry-run', '--json'], { cwd: repo, env });
  assert.equal(dry.status, 0, dry.stderr);
  const dryJson = JSON.parse(dry.stdout);
  assert.ok(dryJson.homeAdditions.includes('ports'));
  assert.ok(dryJson.homeConflicts.includes('editor'));
  assert.equal(dryJson.homeUpdated, false);

  // Apply with --update-home
  const app = runCli(['adopt', '--apply', '--update-home', '--json'], { cwd: repo, env });
  assert.equal(app.status, 0, app.stderr);
  const appJson = JSON.parse(app.stdout);

  // Edited gate.mjs and custom-check.mjs retained!
  assert.equal(existsSync(gatePath), true, 'modified kit file must be retained');
  assert.equal(existsSync(customTool), true, 'file referenced by custom script must be retained');
  assert.ok(appJson.retained.some(r => r.path === 'workflow/tools/gate.mjs'));
  assert.ok(appJson.flaggedScripts.some(s => s.name === 'my:check'));

  // Baseline and ignored spec moved to .cairvio/
  assert.equal(existsSync(join(repo, '.cairvio/baseline.json')), true);
  assert.equal(existsSync(join(repo, 'workflow/tools/baseline.json')), false);
  assert.equal(existsSync(join(repo, '.cairvio/specs/waiting-card.md')), true);
  assert.equal(existsSync(join(repo, 'workflow/specs/waiting-card.md')), false);

  // Custom Claude hook preserved and legacy 5.x stop-points.mjs hooks stripped
  const csAfter = readFileSync(claudeSettings, 'utf8');
  assert.match(csAfter, /echo user-hook/);
  assert.match(csAfter, /cairvio stop-points/);
  assert.doesNotMatch(csAfter, /workflow\/scripts\/stop-points\.mjs/);

  // Home config received non-conflicting `ports`, preserved conflicting `editor: "code"`
  const homeAfter = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.equal(homeAfter.editor, 'code');
  assert.deepEqual(homeAfter.ports, { main: 4100, first: 4101 });
});

test('step 10: rolls back on interrupted write or failed post-apply check, and supports cairvio restore with conflict guard', t => {
  const { temp, home, env } = makeScratch(t);
  const repo = join(temp, 'rollback');
  installLegacyRepo(repo, env, ['--lean']);
  const origRecord = readFileSync(join(repo, 'workflow/record'), 'utf8');

  const ctx = { runtimeRoot, projectRoot: repo, worktreeRoot: repo, mainWorktreeRoot: repo, home, mode: 'legacy' };
  const inv = inventoryLegacy(ctx);

  // 1) Interrupted mid-apply restores cleanly
  const plan1 = buildAdoptPlan(ctx, inv);
  assert.throws(
    () => applyAdoptPlan(ctx, plan1, { onAfterStep: i => { if (i === 1) throw Error('Simulated crash'); } }),
    /Simulated crash/
  );
  assert.equal(existsSync(join(repo, 'cairvio.json')), false);
  assert.equal(readFileSync(join(repo, 'workflow/record'), 'utf8'), origRecord);

  // 2) Failed post-apply verification restores cleanly
  const plan2 = buildAdoptPlan(ctx, inventoryLegacy(ctx));
  assert.throws(
    () => applyAdoptPlan(ctx, plan2, { onAfterApply: () => { throw Error('Simulated parity failure'); } }),
    /Simulated parity failure/
  );
  assert.equal(existsSync(join(repo, 'cairvio.json')), false);
  assert.equal(readFileSync(join(repo, 'workflow/record'), 'utf8'), origRecord);

  // 3) Successful apply -> later edit blocks restore -> reverting edit allows full restore
  const app = runCli(['adopt', '--apply'], { cwd: repo, env });
  assert.equal(app.status, 0, app.stderr);
  assert.equal(existsSync(join(repo, 'cairvio.json')), true);

  const savedCfg = readFileSync(join(repo, 'cairvio.json'), 'utf8');
  writeFileSync(join(repo, 'cairvio.json'), savedCfg + '\n');
  const blockedRestore = runCli(['restore'], { cwd: repo, env });
  assert.notEqual(blockedRestore.status, 0);
  assert.match(blockedRestore.stderr, /changed since the operation/i);

  writeFileSync(join(repo, 'cairvio.json'), savedCfg);
  const okRestore = runCli(['restore'], { cwd: repo, env });
  assert.equal(okRestore.status, 0, okRestore.stderr);
  assert.equal(existsSync(join(repo, 'cairvio.json')), false);
  assert.equal(readFileSync(join(repo, 'workflow/record'), 'utf8'), origRecord);
});
