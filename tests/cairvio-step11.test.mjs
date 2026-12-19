// Step 11 verification: clean-machine packed-tarball installation, offline setup,
// full standalone lifecycle (new -> doctor -> sync -> module -> skill -> gate -> eject),
// and end-to-end 5.x adopt + restore executed strictly from the packed distribution.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runtimeRoot, version as bundledVersion } from '../src/project.mjs';
import { packRelease } from '../scripts/pack-cairvio.mjs';

const SOURCE_BIN = join(runtimeRoot, 'bin/cairvio.mjs');
const INSTALLER = join(runtimeRoot, 'install.mjs');

function makeScratch(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-s11-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }));
  const home = join(temp, 'home');
  mkdirSync(home, { recursive: true });
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig') };
  delete env.NODE_TEST_CONTEXT;
  return { temp, home, env };
}

function runBin(binPath, args, { cwd, env }) {
  return spawnSync(process.execPath, [binPath, ...args], {
    cwd, env, encoding: 'utf8', windowsHide: true,
  });
}

test('step 11: packed tarball installs offline into a clean home and runs full standalone lifecycle', t => {
  const { temp, home, env } = makeScratch(t);
  const outDir = join(temp, 'dist');
  const packed = packRelease({ root: runtimeRoot, outDir });
  assert.ok(existsSync(packed.tarball), 'tarball created');
  assert.ok(existsSync(packed.tarball + '.sha256'), 'sha256 sidecar created');

  // Verify distribution exclusions
  const dry = packRelease({ root: runtimeRoot, dryRun: true });
  assert.match(dry.output, /bin\/cairvio\.mjs/);
  assert.match(dry.output, /src\/adopt\.mjs/);
  assert.match(dry.output, /src\/modules\.mjs/);
  assert.match(dry.output, /modules\/ui\/module\.json/);
  assert.doesNotMatch(dry.output, /npm notice \S+\s+tests\//);
  assert.doesNotMatch(dry.output, /npm notice \S+\s+install\.mjs/);
  assert.doesNotMatch(dry.output, /npm notice \S+\s+migrations\//);

  // Offline setup from tarball into clean isolated home
  const setup = runBin(SOURCE_BIN, ['setup', '--from', packed.tarball], { cwd: temp, env });
  assert.equal(setup.status, 0, setup.stderr);
  const installedBin = join(home, 'versions', bundledVersion, 'bin/cairvio.mjs');
  assert.equal(existsSync(installedBin), true, 'installed packed binary exists');

  // Run every lifecycle command from the installed packed binary (no source repo needed)
  const app = join(temp, 'clean-app');
  const nw = runBin(installedBin, ['new', app, '--lang', 'typescript', '--agents', 'claude', '--ci'], { cwd: temp, env });
  assert.equal(nw.status, 0, nw.stderr);

  // Use zero-dep node commands for gate smoke test on clean machine without npm install
  const cfgPath = join(app, 'cairvio.json');
  const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
  cfg.commands = { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' };
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n');

  assert.equal(runBin(installedBin, ['doctor'], { cwd: app, env }).status, 0);
  assert.equal(runBin(installedBin, ['sync', '--check'], { cwd: app, env }).status, 0);
  const gateRun = runBin(installedBin, ['gate', '--all'], { cwd: app, env });
  assert.equal(gateRun.status, 0, gateRun.stdout + '\n' + gateRun.stderr);

  // Enable ui module from packed distribution and read its skill from pinned runtime
  const modAdd = runBin(installedBin, ['module', 'add', 'ui'], { cwd: app, env });
  assert.equal(modAdd.status, 0, modAdd.stderr);
  const skills = JSON.parse(runBin(installedBin, ['skill', 'list', '--json'], { cwd: app, env }).stdout);
  assert.ok(skills.includes('ui'));
  assert.equal(runBin(installedBin, ['skill', 'show', 'ui'], { cwd: app, env }).status, 0);
  assert.equal(existsSync(join(app, 'workflow')), false, 'no workflow/ machinery copied');

  // Eject cleanly from packed binary
  const ej = runBin(installedBin, ['eject', '--json'], { cwd: app, env });
  assert.equal(ej.status, 0, ej.stderr);
  assert.equal(existsSync(join(app, '.cairvio/glue.json')), false);
});

test('step 11: packed binary adopts a real 5.x install and restores cleanly without source repo', t => {
  const { temp, home, env } = makeScratch(t);
  const outDir = join(temp, 'dist');
  const packed = packRelease({ root: runtimeRoot, outDir });

  const setup = runBin(SOURCE_BIN, ['setup', '--from', packed.tarball], { cwd: temp, env });
  assert.equal(setup.status, 0, setup.stderr);
  const installedBin = join(home, 'versions', bundledVersion, 'bin/cairvio.mjs');

  // Create a real 5.x lean repo
  const legacy = join(temp, 'legacy-app');
  mkdirSync(legacy, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: legacy, env, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: legacy, env, windowsHide: true });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: legacy, env, windowsHide: true });
  const inst = spawnSync(process.execPath, [INSTALLER, legacy, '--repo', 'owner/demo', '--lean'], {
    cwd: runtimeRoot, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(inst.status, 0, inst.stderr);
  execFileSync('git', ['add', '-A'], { cwd: legacy, env, windowsHide: true });
  execFileSync('git', ['commit', '-q', '-m', '5.x install'], { cwd: legacy, env, windowsHide: true });

  // Adopt using the installed packed binary
  const dry = runBin(installedBin, ['adopt', '--dry-run', '--json'], { cwd: legacy, env });
  assert.equal(dry.status, 0, dry.stderr);
  assert.equal(JSON.parse(dry.stdout).dryRun, true);

  const app = runBin(installedBin, ['adopt', '--apply', '--json'], { cwd: legacy, env });
  assert.equal(app.status, 0, app.stderr);
  assert.equal(existsSync(join(legacy, 'cairvio.json')), true);
  assert.equal(existsSync(join(legacy, 'workflow/record')), false);
  const docCheck = runBin(installedBin, ['doctor'], { cwd: legacy, env });
  assert.equal(docCheck.status, 0, docCheck.stdout + '\n' + docCheck.stderr);
  const syncCheck = runBin(installedBin, ['sync', '--check'], { cwd: legacy, env });
  assert.equal(syncCheck.status, 0, syncCheck.stdout + '\n' + syncCheck.stderr);

  // Restore cleanly using the installed packed binary
  const res = runBin(installedBin, ['restore'], { cwd: legacy, env });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(existsSync(join(legacy, 'cairvio.json')), false);
  assert.equal(existsSync(join(legacy, 'workflow/record')), true);
});

test('step 11: managed CLAUDE.md rules block syncs, catches tampering, preserves user prose on eject, and skill install creates thin pointers', t => {
  const { temp, env } = makeScratch(t);
  const repo = join(temp, 'agent-aware-app');
  mkdirSync(repo, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo, env, windowsHide: true });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo, env, windowsHide: true });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo, env, windowsHide: true });
  writeFileSync(join(repo, 'CLAUDE.md'), '# Trailsmith Rules\n\nKeep routes pure.\n');

  // Init with claude injects <!-- cairvio:rules --> while keeping user prose intact
  const init = runBin(SOURCE_BIN, ['init', '--agents', 'claude'], { cwd: repo, env });
  assert.equal(init.status, 0, init.stderr);
  const claudeText = readFileSync(join(repo, 'CLAUDE.md'), 'utf8');
  assert.match(claudeText, /# Trailsmith Rules/);
  assert.match(claudeText, /Keep routes pure\./);
  assert.match(claudeText, /<!-- cairvio:rules -->/);
  assert.match(claudeText, /cairvio skill show <name>/);
  assert.equal(runBin(SOURCE_BIN, ['sync', '--check'], { cwd: repo, env }).status, 0);

  // Tampering with the managed rules block fails sync --check
  writeFileSync(join(repo, 'CLAUDE.md'), claudeText.replace('cairvio status', 'tampered'));
  const tampered = runBin(SOURCE_BIN, ['sync', '--check'], { cwd: repo, env });
  assert.notEqual(tampered.status, 0);
  assert.match(tampered.stderr, /tampered managed markdown block/i);

  // Re-sync repairs the block while keeping user prose
  assert.equal(runBin(SOURCE_BIN, ['sync'], { cwd: repo, env }).status, 0);
  assert.equal(runBin(SOURCE_BIN, ['sync', '--check'], { cwd: repo, env }).status, 0);

  // Eject strips ONLY the managed rules block and preserves Trailsmith's own CLAUDE.md
  assert.equal(runBin(SOURCE_BIN, ['eject'], { cwd: repo, env }).status, 0);
  const afterEject = readFileSync(join(repo, 'CLAUDE.md'), 'utf8');
  assert.match(afterEject, /# Trailsmith Rules/);
  assert.match(afterEject, /Keep routes pure\./);
  assert.doesNotMatch(afterEject, /<!-- cairvio:rules -->/);

  // `cairvio skill install` works outside Git, writes thin pointers for all 4 agents, and preserves non-Cairvio skills
  const skillDir = join(temp, 'user-skills');
  mkdirSync(join(skillDir, 'claude/skills/next'), { recursive: true });
  writeFileSync(join(skillDir, 'claude/skills/next/SKILL.md'), '# My custom non-Cairvio next skill\n');

  const inst = runBin(SOURCE_BIN, ['skill', 'install', '--agents', 'claude,codex,opencode,antigravity', '--dir', skillDir, '--json'], { cwd: temp, env });
  assert.equal(inst.status, 0, inst.stderr);
  const instJson = JSON.parse(inst.stdout);
  assert.ok(instJson.skillCount >= 20);
  assert.equal(instJson.skipped.length, 1, 'non-Cairvio skill preserved');
  assert.equal(readFileSync(join(skillDir, 'claude/skills/next/SKILL.md'), 'utf8'), '# My custom non-Cairvio next skill\n');

  const workStub = readFileSync(join(skillDir, 'claude/skills/work/SKILL.md'), 'utf8');
  assert.match(workStub, /^---\r?\nname: work\r?\ndescription: .+/);
  assert.match(workStub, /cairvio skill show work/);
  assert.equal(existsSync(join(skillDir, 'opencode/commands/work.md')), true);
  assert.equal(existsSync(join(skillDir, 'codex/skills/work/SKILL.md')), true);
  assert.equal(existsSync(join(skillDir, 'antigravity/skills/work/SKILL.md')), true);

  // Second run is idempotent (0 written)
  const inst2 = runBin(SOURCE_BIN, ['skill', 'install', '--agents', 'claude,codex,opencode,antigravity', '--dir', skillDir, '--json'], { cwd: temp, env });
  assert.equal(inst2.status, 0, inst2.stderr);
  assert.equal(JSON.parse(inst2.stdout).written.length, 0);
});
