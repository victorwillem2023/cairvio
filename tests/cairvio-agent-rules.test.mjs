import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeRepo(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-rules-loc-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, env, windowsHide: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({
    name: 'rules-demo', private: true, type: 'module',
    scripts: { test: 'node --version', typecheck: 'node --version' },
  }, null, 2) + '\n');
  const cli = (args) => spawnSync(process.execPath, [bin, '--project', app, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  return { app, cli };
}

test('Claude only writes rules block to CLAUDE.md and does not create AGENTS.md', t => {
  const { app, cli } = makeRepo(t);
  const res = cli(['init', '--agents', 'claude']);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.equal(existsSync(join(app, 'CLAUDE.md')), true);
  assert.equal(existsSync(join(app, 'AGENTS.md')), false);
  assert.match(readFileSync(join(app, 'CLAUDE.md'), 'utf8'), /<!-- cairvio:rules -->/);
  assert.equal(cli(['sync', '--check']).status, 0);
});

test('Codex only writes rules block to AGENTS.md and does not create CLAUDE.md', t => {
  const { app, cli } = makeRepo(t);
  const res = cli(['init', '--agents', 'codex']);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.equal(existsSync(join(app, 'AGENTS.md')), true);
  assert.equal(existsSync(join(app, 'CLAUDE.md')), false);
  assert.match(readFileSync(join(app, 'AGENTS.md'), 'utf8'), /<!-- cairvio:rules -->/);
  assert.equal(cli(['sync', '--check']).status, 0);
});

test('Both Claude and Codex writes rules block to AGENTS.md and creates CLAUDE.md pointing to AGENTS.md', t => {
  const { app, cli } = makeRepo(t);
  const res = cli(['init', '--agents', 'claude,codex']);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.equal(existsSync(join(app, 'AGENTS.md')), true);
  assert.equal(existsSync(join(app, 'CLAUDE.md')), true);
  assert.match(readFileSync(join(app, 'AGENTS.md'), 'utf8'), /<!-- cairvio:rules -->/);
  const claude = readFileSync(join(app, 'CLAUDE.md'), 'utf8');
  assert.match(claude, /AGENTS\.md/);
  assert.doesNotMatch(claude, /<!-- cairvio:rules -->/);
  assert.equal(cli(['sync', '--check']).status, 0);
});

test('Existing CLAUDE.md is preserved; existing rules block is never silently moved or duplicated', t => {
  const { app, cli } = makeRepo(t);
  writeFileSync(join(app, 'CLAUDE.md'), '# Existing project instructions\n');
  assert.equal(cli(['init', '--agents', 'claude']).status, 0);
  assert.match(readFileSync(join(app, 'CLAUDE.md'), 'utf8'), /<!-- cairvio:rules -->/);

  // Add codex to cairvio.json and check sync --dry-run
  const cfg = JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8'));
  cfg.agents = ['claude', 'codex'];
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(cfg, null, 2) + '\n');

  const dry = cli(['sync', '--dry-run']);
  assert.equal(dry.status, 0, dry.stdout + dry.stderr);
  // Existing rules block stays in CLAUDE.md and is not duplicated into AGENTS.md
  assert.equal(cli(['sync']).status, 0);
  assert.equal(existsSync(join(app, 'AGENTS.md')), false);
  assert.match(readFileSync(join(app, 'CLAUDE.md'), 'utf8'), /<!-- cairvio:rules -->/);
  assert.equal(cli(['sync', '--check']).status, 0);
});

test('Existing AGENTS.md receives rules block even for Claude only', t => {
  const { app, cli } = makeRepo(t);
  writeFileSync(join(app, 'AGENTS.md'), '# Existing agent instructions\n');
  assert.equal(cli(['init', '--agents', 'claude']).status, 0);
  assert.match(readFileSync(join(app, 'AGENTS.md'), 'utf8'), /<!-- cairvio:rules -->/);
  assert.equal(existsSync(join(app, 'CLAUDE.md')), false);
  assert.equal(cli(['sync', '--check']).status, 0);
});
