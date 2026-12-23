import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { packRelease, stageRelease } from '../scripts/pack-cairvio.mjs';
import { canonicalRulesFile, diffBlock, mergeMarkedBlock, SUPPORT_MATRIX, thinSkillStub } from '../src/integrations/index.mjs';
import { expectedHooks as antigravityHooks } from '../src/integrations/antigravity.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeTemp(t, prefix = 'cairvio-step7-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return dir;
}

function makeEnv(home, gitCfg) {
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: gitCfg };
  for (const k of Object.keys(env)) {
    if ((k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') || ['CI', 'NODE_TEST_CONTEXT'].includes(k)) delete env[k];
  }
  return env;
}

function initProject(dir, env, doc) {
  mkdirSync(dir, { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: dir, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(join(dir, 'cairvio.json'), JSON.stringify(doc, null, 2) + '\n');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');
}

test('two projects pinned to different versions resolve their own skill text from the pinned runtime without copying skills', t => {
  const tmp = makeTemp(t);
  const distDir = join(tmp, 'dist');
  const home = join(tmp, 'home');
  const env = makeEnv(home, join(tmp, 'empty.gitconfig'));

  // Pack 6.0.0 and 6.0.1 (where 6.0.1 changes the /review skill body)
  packRelease({ outDir: distDir, versionOverride: '6.0.0' });
  const stage601 = join(tmp, 'stage-601');
  stageRelease({ stageDir: stage601, versionOverride: '6.0.1' });
  const review601 = join(stage601, 'payload/.claude/skills/review/SKILL.md');
  writeFileSync(review601, readFileSync(review601, 'utf8') + '\n<!-- cairvio-6.0.1-skill-marker -->\n');
  const win = process.platform === 'win32';
  const pack601 = win
    ? spawnSync('npm.cmd pack', { cwd: stage601, encoding: 'utf8', shell: true, windowsHide: true })
    : spawnSync('npm', ['pack'], { cwd: stage601, encoding: 'utf8', windowsHide: true });
  assert.equal(pack601.status, 0, pack601.stderr + pack601.stdout);
  copyFileSync(join(stage601, 'cairvio-6.0.1.tgz'), join(distDir, 'cairvio-6.0.1.tgz'));

  for (const v of ['6.0.0', '6.0.1']) {
    const s = spawnSync(process.execPath, [bin, 'setup', '--version', v, '--from', distDir, '--quiet'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
    assert.equal(s.status, 0, s.stderr);
  }

  const repoA = join(tmp, 'app-600');
  const repoB = join(tmp, 'app-601');
  const baseDoc = { schemaVersion: 1, profile: 'solo', language: 'typescript', modules: [], commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' } };
  initProject(repoA, env, { ...baseDoc, version: '6.0.0' });
  initProject(repoB, env, { ...baseDoc, version: '6.0.1' });

  // Neither project has copied .claude/skills/ files
  assert.equal(existsSync(join(repoA, '.claude/skills')), false);
  assert.equal(existsSync(join(repoB, '.claude/skills')), false);

  const skillA = spawnSync(process.execPath, [bin, '--project', repoA, 'skill', 'show', 'review'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  const skillB = spawnSync(process.execPath, [bin, '--project', repoB, 'skill', 'show', 'review'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(skillA.status, 0, skillA.stderr);
  assert.equal(skillB.status, 0, skillB.stderr);
  assert.doesNotMatch(skillA.stdout, /cairvio-6\.0\.1-skill-marker/);
  assert.match(skillB.stdout, /cairvio-6\.0\.1-skill-marker/);

  // Guide resolution and path-traversal rejection
  const guide = spawnSync(process.execPath, [bin, '--project', repoA, 'skill', 'guide', 'WORKFLOW'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(guide.status, 0, guide.stderr);
  assert.ok(guide.stdout.length > 100);
  const bad = spawnSync(process.execPath, [bin, '--project', repoA, 'skill', 'show', '../secret'], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });
  assert.equal(bad.status, 1);
});

test('all five agent adapters sync, preserve unrelated JSON keys, check fail-closed, and publish support matrix', t => {
  const tmp = makeTemp(t);
  const home = join(tmp, 'home');
  const env = makeEnv(home, join(tmp, 'empty.gitconfig'));
  const repo = join(tmp, 'multi-agent');
  initProject(repo, env, {
    schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [],
    agents: ['claude', 'codex', 'opencode', 'antigravity', 'pi'],
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  });

  // Pre-seed unrelated user settings in .claude/settings.json — harness --sync must preserve them
  mkdirSync(join(repo, '.claude'), { recursive: true });
  writeFileSync(join(repo, '.claude/settings.json'), JSON.stringify({ permissions: { allow: ['Read'] } }, null, 2) + '\n');

  const cli = (...args) => spawnSync(process.execPath, [bin, '--project', repo, ...args], { cwd: tmp, env, encoding: 'utf8', windowsHide: true });

  // Support matrix lists all 5 adapters
  const mx = cli('harness', '--matrix', '--json');
  assert.equal(mx.status, 0, mx.stderr);
  const matrix = JSON.parse(mx.stdout);
  assert.deepEqual(matrix.map(m => m.agent), ['claude', 'codex', 'opencode', 'antigravity', 'pi']);
  assert.equal(SUPPORT_MATRIX.length, 5);

  // Sync generates all 5 integrations and preserves existing JSON keys
  const synced = cli('harness', '--sync');
  assert.equal(synced.status, 0, synced.stderr + synced.stdout);
  assert.deepEqual(JSON.parse(readFileSync(join(repo, '.claude/settings.json'), 'utf8')).permissions, { allow: ['Read'] });
  assert.equal(cli('harness', '--check').status, 0);

  // Removing or tampering with any adapter's hook fails harness --check and blocks gate
  writeFileSync(join(repo, '.codex/hooks.json'), JSON.stringify({ hooks: {} }, null, 2));
  assert.equal(cli('harness', '--check').status, 1);
  assert.equal(cli('gate').status, 1);
  assert.equal(cli('harness', '--sync', '--agent', 'codex').status, 0);
  assert.equal(cli('harness', '--check').status, 0);

  // Disabling Claude hooks fails closed
  const claudeCfg = JSON.parse(readFileSync(join(repo, '.claude/settings.json'), 'utf8'));
  writeFileSync(join(repo, '.claude/settings.json'), JSON.stringify({ ...claudeCfg, disableAllHooks: true }, null, 2));
  assert.equal(cli('harness', '--check').status, 1);
});

test('marked Markdown blocks, diff preview, canonical rules file and adapter stop-point protections work', t => {
  const tmp = makeTemp(t);
  const home = join(tmp, 'home');
  const env = makeEnv(home, join(tmp, 'empty.gitconfig'));
  const repo = join(tmp, 'guarded');
  initProject(repo, env, {
    schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [],
    agents: ['claude', 'codex', 'antigravity'],
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  });

  // Canonical rules preservation (CLAUDE.md default, AGENTS.md when non-shim)
  assert.equal(canonicalRulesFile(repo), 'CLAUDE.md');
  writeFileSync(join(repo, 'AGENTS.md'), '# Project Rules\nKeep modules small.\n');
  assert.equal(canonicalRulesFile(repo), 'AGENTS.md');

  // Marked Markdown block preserves surrounding prose and detects edits with diff
  const first = mergeMarkedBlock('# My Rules\n\nKeep tests fast.\n', 'agents', 'Run `cairvio gate`.');
  assert.match(first.text, /Keep tests fast\./);
  assert.match(first.text, /<!-- cairvio:agents -->/);
  const edited = first.text.replace('Run `cairvio gate`.', 'Run `npm test`.');
  const second = mergeMarkedBlock(edited, 'agents', 'Run `cairvio gate`.');
  assert.equal(second.hadBlock, true);
  assert.equal(second.changed, true);
  assert.match(diffBlock(second.previous, second.nextBlock), /- Run `npm test`\./);
  assert.match(thinSkillStub('review', 'AGENTS.md'), /cairvio skill show review/);

  // Stop-point protections across Antigravity (--agy-tool / --agy-edit) and Codex (--codex)
  const runHook = (mode, payload) => spawnSync(process.execPath, [bin, '--project', repo, 'stop-points', mode], {
    cwd: tmp, env, input: JSON.stringify(payload), encoding: 'utf8', windowsHide: true,
  });
  const agyCommit = runHook('--agy-tool', { conversationId: 'c1', toolCall: { args: { CommandLine: 'git commit -m "sneaky"' } } });
  assert.equal(agyCommit.status, 0);
  assert.equal(JSON.parse(agyCommit.stdout).decision, 'deny');

  const agyLevels = runHook('--agy-edit', { conversationId: 'c1', toolCall: { args: { Path: join(repo, '.cairvio/levels.json') } } });
  assert.equal(agyLevels.status, 0);
  assert.equal(JSON.parse(agyLevels.stdout).decision, 'deny');

  // Antigravity lets a step through on any exit but 0, so a payload that can't be read is answered with a "deny"
  const agyBad = runHook('--agy-edit', { conversationId: 'c1', wrongKey: {} });
  assert.equal(agyBad.status, 0);
  assert.equal(JSON.parse(agyBad.stdout).decision, 'deny');

  // The hook's own command line says "deny" when cairvio isn't there at all
  const [held] = antigravityHooks()['stop-points'].PreToolUse[0].hooks;
  const gone = spawnSync(held.command.replace('cairvio ', 'cairvio-that-is-not-there '), { cwd: tmp, env, shell: true, input: '{}', encoding: 'utf8', windowsHide: true });
  assert.equal(gone.status, 0, gone.stderr);
  assert.equal(JSON.parse(gone.stdout).decision, 'deny');

  // Typing into a command that runs already is a command too; looking at one is not
  const task = args => JSON.parse(runHook('--agy-tool', { conversationId: 'c1', toolCall: { name: 'manage_task', args } }).stdout).decision;
  assert.equal(task({ Action: 'send_input', TaskId: '1', Input: 'git commit -m "sneaky"' }), 'deny');
  assert.equal(task({ Action: 'status', TaskId: '1' }), 'allow');

  // What an agent tells its helper is not the person's word, and the person's word reaches the helper
  const commit = ids => JSON.parse(runHook('--agy-tool', { ...ids, toolCall: { name: 'run_command', args: { CommandLine: 'git commit -m x' } } }).stdout).decision;
  const helper = { conversationId: 'child', rootConversationId: 'root' };
  runHook('--agy-prompt', { ...helper, invocationNum: 0, lastUserInput: 'done' });
  assert.equal(commit(helper), 'deny');
  assert.equal(commit({ conversationId: 'root', rootConversationId: 'root' }), 'deny');
  runHook('--agy-prompt', { conversationId: 'root', rootConversationId: 'root', invocationNum: 0, lastUserInput: 'done' });
  assert.equal(commit(helper), 'allow');

  const codexLevels = runHook('--codex', {
    session_id: 's1', cwd: repo,
    tool_name: 'apply_patch',
    tool_input: { command: '*** Begin Patch\n*** Update File: .cairvio/levels.json\n@@\n+{"phase":"prototype"}\n*** End Patch' },
  });
  assert.equal(codexLevels.status, 2);
  assert.match(codexLevels.stderr, /levels\.json/);
});
