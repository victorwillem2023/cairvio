import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createContext, runtimeRoot, version } from '../src/project.mjs';
import { loadLayeredConfig, redactConfig, setScopedValue } from '../src/config.mjs';
import { deniedShell } from '../payload/workflow/scripts/stop-shell.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeProject(t) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-step5-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const repo = join(tmp, 'app');
  const home = join(tmp, 'home');
  mkdirSync(repo, { recursive: true });
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(tmp, 'empty.gitconfig') };
  for (const k of Object.keys(env)) {
    if ((k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') || ['CLAUDECODE', 'CODEX_SANDBOX', 'OPENCODE', 'ANTIGRAVITY_AGENT', 'PI_SESSION_ID', 'CAIRVIO_AGENT', 'CI', 'NODE_TEST_CONTEXT'].includes(k)) {
      delete env[k];
    }
  }
  const git = (...args) => execFileSync('git', args, { cwd: repo, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const doc = {
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: [],
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  };
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify(doc, null, 2) + '\n');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');
  const cli = (extraEnv, ...args) => spawnSync(process.execPath, [bin, '--project', repo, ...args], {
    cwd: tmp, env: { ...env, ...extraEnv }, encoding: 'utf8', windowsHide: true,
  });
  return { tmp, repo, home, env, git, cli, doc };
}

test('gate decisions match with and without personal home; invalid/cross-scope keys fail with file, key and line', t => {
  const { repo, home, cli } = makeProject(t);

  const gWithout = cli({}, 'gate', '--fresh');
  assert.equal(gWithout.status, 0, gWithout.stderr + gWithout.stdout);
  assert.match(gWithout.stdout, /gate passed/);

  // Add personal preferences (including explicit false, 0, and "")
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'config.json'), JSON.stringify({
    schemaVersion: 1,
    ports: { main: 9000, first: 9001 },
    budgets: { maxMinutes: 0 },
    retry: { targeted: false },
    reviewAgent: '',
    models: { fast: { provider: 'local', apiKey: 'sk-super-secret-value' } },
  }, null, 2) + '\n');

  const gWith = cli({}, 'gate', '--fresh');
  assert.equal(gWith.status, 0, gWith.stderr + gWith.stdout);
  assert.match(gWith.stdout, /gate passed/);

  // Explicit 0, false and "" are preserved over defaults
  const ctx = { ...createContext(repo), home };
  const loaded = loadLayeredConfig(ctx);
  assert.equal(loaded.effective.user.budgets.maxMinutes, 0);
  assert.equal(loaded.effective.user.retry.targeted, false);
  assert.equal(loaded.effective.user.reviewAgent, '');
  assert.equal(loaded.effective.user.ports.main, 9000);
  assert.equal(loaded.provenance.get('user.ports.main').scope, 'user');

  // Personal config cannot disable shared checks or set owner phase — error names file, key and line
  writeFileSync(join(home, 'config.json'), '{\n  "schemaVersion": 1,\n  "checks": []\n}\n');
  const badPersonal = cli({}, 'config', 'show');
  assert.equal(badPersonal.status, 1);
  assert.match(badPersonal.stderr, /config\.json:3 \(key "checks"\).*personal settings cannot override/);

  // Malformed JSON reports file and line:col
  writeFileSync(join(home, 'config.json'), '{\n  "schemaVersion": 1,\n  bad\n}\n');
  const badJson = cli({}, 'config', 'show');
  assert.equal(badJson.status, 1);
  assert.match(badJson.stderr, /config\.json:\d+:\d+: invalid JSON/);
});

test('config show, explain, get, set round-trip, omit redundant defaults, and redact secrets', t => {
  const { home, cli } = makeProject(t);

  // Set personal port & secret model key
  assert.equal(cli({}, 'config', 'set', 'ports.main', '9100').status, 0);
  assert.equal(cli({}, 'config', 'set', 'models.review.apiKey', 'sk-secret-12345').status, 0);
  assert.equal(cli({}, 'config', 'get', 'ports.main').stdout.trim(), '9100');

  // Redaction in show, explain, get and models
  const shown = cli({}, 'config', 'show');
  assert.equal(shown.status, 0, shown.stderr);
  assert.doesNotMatch(shown.stdout, /sk-secret-12345/);
  assert.match(shown.stdout, /\[REDACTED\]/);
  assert.equal(cli({}, 'config', 'get', 'models.review.apiKey').stdout.trim(), '[REDACTED]');
  const explained = cli({}, 'config', 'explain', 'ports.main');
  assert.equal(explained.status, 0, explained.stderr);
  assert.match(explained.stdout, /user\.ports\.main = 9100\s+\[user:/);
  assert.match(explained.stdout, /overrides default/);
  const modelsOut = cli({}, 'models', '--json');
  assert.equal(modelsOut.status, 0, modelsOut.stderr);
  assert.doesNotMatch(modelsOut.stdout, /sk-secret-12345/);

  // Setting ports.main back to default (8787) omits the redundant default from ~/.cairvio/config.json
  assert.equal(cli({}, 'config', 'set', 'ports.main', '8787').status, 0);
  const rawUser = JSON.parse(readFileSync(join(home, 'config.json'), 'utf8'));
  assert.equal(rawUser.ports, undefined);

  // Array replacement (never concatenated across scopes) and readProject stays compatible
  assert.equal(cli({}, 'config', 'set', 'roots', '["packages/app"]').status, 0);
  assert.equal(cli({}, 'config', 'get', 'roots', '--json').stdout.trim(), '[\n  "packages/app"\n]');
  assert.equal(cli({}, 'status').status, 0, 'status must still succeed after config set roots');
  assert.equal(redactConfig({ token: 'ghp_123456', note: 'Bearer abcdef' }).token, '[REDACTED]');
});

test('owner controls block agent bypasses via hooks and CLI, while owner terminal updates survive cleanly', t => {
  const { repo, home, cli } = makeProject(t);

  // Shell stop-point blocks cairvio config bypasses targeting owner scope or owner keys
  for (const cmd of [
    'cairvio config set --scope owner phase prototype',
    'cairvio config set --json phase prototype',
    'cairvio config set "phase" prototype',
    'cairvio config set --scope "owner" checks.size off',
    'cairvio config set owner.phase prototype',
    'cairvio config set phase prototype',
    'cairvio config set replies detailed',
    'cairvio config edit --scope \'owner\'',
  ]) {
    const why = deniedShell(cmd);
    assert.ok(why, `expected shell hook to block: ${cmd}`);
    assert.match(why, /owner-only/);
  }

  // Direct CLI attempt under any agent env is refused
  for (const agentEnv of [{ CLAUDECODE: '1' }, { CAIRVIO_AGENT: '1' }, { CODEX_SANDBOX: 'seatbelt' }]) {
    const blocked = cli(agentEnv, 'config', 'set', 'phase', 'prototype');
    assert.equal(blocked.status, 1);
    assert.match(blocked.stderr, /owner-only/);
  }
  assert.equal(existsSync(join(repo, '.cairvio/levels.json')), false);

  // Owner terminal (no agent env) can set phase and replies; levels & phase commands reflect it
  const okPhase = cli({}, 'config', 'set', 'phase', 'pilot');
  assert.equal(okPhase.status, 0, okPhase.stderr);
  assert.equal(cli({}, 'config', 'set', 'replies', 'detailed').status, 0);

  const lv = cli({}, 'levels');
  assert.equal(lv.status, 0, lv.stderr);
  assert.match(lv.stdout, /phase pilot/);
  assert.match(lv.stdout, /replies: detailed/);
  assert.equal(cli({}, 'levels', '--replies').stdout.trim(), 'detailed');
  assert.equal(cli({}, 'levels', '--needs', 'spec', 'large').stdout.trim(), 'yes');

  const ph = cli({}, 'phase', '--json');
  assert.equal(ph.status, 0, ph.stderr);
  assert.equal(JSON.parse(ph.stdout).phase, 'pilot');

  // Explicit process.spec=medium in prototype phase is NOT pruned against production defaults
  assert.equal(cli({}, 'config', 'set', 'phase', 'prototype').status, 0);
  assert.equal(cli({}, 'config', 'set', 'process.spec', 'medium').status, 0);
  assert.equal(cli({}, 'levels', '--needs', 'spec', 'medium').stdout.trim(), 'yes');

  // Direct API call also rejects setting a safety stop level or unknown check
  const ctx = { ...createContext(repo), home };
  assert.throws(() => setScopedValue(ctx, 'checks.secrets', 'off', { scope: 'owner', env: {} }), /safety stop/);
  assert.throws(() => setScopedValue(ctx, 'checks.nonexistent', 'off', { scope: 'owner', env: {} }), /unknown check/);
});
