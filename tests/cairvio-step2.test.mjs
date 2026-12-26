import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { ALIASES, COMMANDS, resolveCommand } from '../src/commands.mjs';
import { createContext, runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');
const baseDoc = {
  schemaVersion: 1,
  version,
  profile: 'solo',
  language: 'typescript',
  modules: [],
  commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
};

function makeScratch(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio step2 ')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig'), CAIRVIO_HOME: join(temp, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  const cli = (cwd, ...args) => spawnSync(process.execPath, [bin, ...args], { cwd, env, windowsHide: true, encoding: 'utf8' });
  const initRepo = dir => {
    mkdirSync(dir, { recursive: true });
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'core.autocrlf', 'false');
    return dir;
  };
  const commit = (dir, msg = 'fixture') => {
    git(dir, 'add', '-A');
    git(dir, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', msg);
  };
  return { temp, env, git, cli, initRepo, commit };
}

test('outside Git allows help/version and rejects project commands with a recovery message', t => {
  const { temp, cli, initRepo, commit } = makeScratch(t);
  const outside = join(temp, 'outside');
  mkdirSync(outside);
  assert.equal(cli(outside, '--version').stdout.trim(), version);
  assert.equal(cli(outside, '-v').stdout.trim(), version);
  assert.match(cli(outside, 'help').stdout, /Outside Git: help, --version, setup, new/);
  const fail = cli(outside, 'status');
  assert.equal(fail.status, 1);
  assert.match(fail.stderr, /Select a Git worktree with --project/);
  assert.match(fail.stderr, /Outside Git, only setup, new, help and --version/);

  // From the same outside-Git cwd, --project selects a target repo and runs status, doctor and gate:all alias.
  const repo = initRepo(join(temp, 'target app'));
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify(baseDoc, null, 2));
  commit(repo);
  const st = cli(outside, '--project', repo, 'status');
  assert.equal(st.status, 0, st.stderr);
  assert.match(st.stdout, new RegExp(`Cairvio ${version} / solo / production`));
  const dr = cli(outside, '--project', repo, 'doctor');
  assert.equal(dr.status, 0, dr.stderr);
  assert.match(dr.stdout, /Doctor checks passed\./);
  const ga = cli(outside, '--project', repo, 'gate:all');
  assert.equal(ga.status, 0, ga.stderr);
  assert.match(ga.stdout, /gate passed/);
});

test('two linked worktrees on different configs and pins use their own settings', t => {
  const { temp, cli, git, initRepo, commit } = makeScratch(t);
  const outside = join(temp, 'unrelated');
  mkdirSync(outside);
  const main = initRepo(join(temp, 'multi'));
  writeFileSync(join(main, 'cairvio.json'), JSON.stringify(baseDoc, null, 2));
  commit(main);

  const teamDir = join(temp, 'multi-team');
  git(main, 'worktree', 'add', '-b', 'team-branch', teamDir, 'HEAD');
  writeFileSync(join(teamDir, 'cairvio.json'), JSON.stringify({ ...baseDoc, profile: 'team' }, null, 2));

  const pinnedDir = join(temp, 'multi-pin');
  git(main, 'worktree', 'add', '-b', 'pin-branch', pinnedDir, 'HEAD');
  writeFileSync(join(pinnedDir, 'cairvio.json'), JSON.stringify({ ...baseDoc, version: '6.99.0' }, null, 2));

  assert.match(cli(outside, '--project', main, 'status').stdout, /\/ solo \//);
  assert.match(cli(outside, '--project', teamDir, 'status').stdout, /\/ team \//);
  const badPin = cli(outside, '--project', pinnedDir, 'status');
  assert.equal(badPin.status, 1);
  assert.match(badPin.stderr, /Project requires Cairvio 6\.99\.0/);
});

test('createContext handles nested packages, never inherits parent repos, and detects legacy layouts', t => {
  const { temp, initRepo } = makeScratch(t);
  const parent = initRepo(join(temp, 'parent'));
  writeFileSync(join(parent, 'cairvio.json'), JSON.stringify(baseDoc, null, 2));
  const pkg = join(parent, 'packages/api');
  mkdirSync(join(pkg, 'src'), { recursive: true });
  writeFileSync(join(pkg, 'cairvio.json'), JSON.stringify({ ...baseDoc, profile: 'minimal' }, null, 2));

  const nested = createContext(join(pkg, 'src'));
  assert.equal(nested.projectRoot, pkg);
  assert.equal(nested.worktreeRoot, parent);
  assert.equal(nested.mode, 'standalone');

  // A child Git repo inside a parent repo must not inherit parent/cairvio.json.
  const childRepo = initRepo(join(parent, 'subrepo'));
  assert.throws(() => createContext(childRepo), /No cairvio\.json in this worktree/);
  const uninit = createContext(childRepo, { allowUninitialized: true });
  assert.equal(uninit.mode, 'none');
  assert.equal(uninit.projectRoot, childRepo);

  // Legacy 5.x layout at Git root is detected distinctly.
  mkdirSync(join(childRepo, 'workflow'), { recursive: true });
  writeFileSync(join(childRepo, 'workflow/record'), '5.6.0\n');
  assert.throws(() => createContext(childRepo), /5\.x legacy workflow layout/);
  const legacy = createContext(childRepo, { allowUninitialized: true });
  assert.equal(legacy.mode, 'legacy');
  assert.equal(legacy.projectRoot, childRepo);
});

test('importing session-core.mjs runs no Git commands at import time', t => {
  const { temp, env } = makeScratch(t);
  const outside = join(temp, 'no-git');
  mkdirSync(outside);
  const modUrl = pathToFileURL(join(runtimeRoot, 'payload/workflow/scripts/session-core.mjs')).href;
  const r = spawnSync(process.execPath, [
    '--input-type=module', '-e',
    `import * as sc from ${JSON.stringify(modUrl)}; console.log(typeof sc.createSessionContext, sc.main === undefined);`,
  ], { cwd: outside, env, windowsHide: true, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'function true');
});

test('command table covers every non-test starter package script', () => {
  const scripts = JSON.parse(readFileSync(join(runtimeRoot, 'starter/package-scripts.json'), 'utf8'));
  for (const name of Object.keys(scripts)) {
    if (name === 'typecheck' || name === 'test' || name.startsWith('test:')) continue;
    const { spec } = resolveCommand([name]);
    assert.ok(spec, `Missing command table entry or alias for starter script "${name}"`);
  }
  assert.deepEqual(resolveCommand(['gate:all']).args, ['--all']);
  assert.deepEqual(resolveCommand(['gate:ship']).args, ['--ship']);
  assert.ok(COMMANDS.has('status') && ALIASES.has('gate:all'));
});

test('legacy workflow/ paths in bin/ and src/ stay inside the migration allowlist', () => {
  // Temporary 5.x bridges only. Remove each entry as its step completes; never add new unallowlisted files.
  const ALLOWLIST = new Set([
    'src/project.mjs',
    'src/everywhere.mjs',
    'src/hook-event.mjs',
    'src/integrations/claude.mjs',
    'src/line.mjs', // which board a project uses (lib/boarduse.mjs)
    'src/preview.mjs',
    'src/runtime.mjs',
    'src/module-loader.mjs',
    'src/skills.mjs',
    'src/tool.mjs',
  ]);
  const LEGACY_PATH = /workflow\/(?:tools|scripts|config|tests|guides|specs|record|levels|names|loosened-ok)/;
  const found = [];
  for (const dir of ['bin', 'src']) {
    for (const entry of readdirSync(join(runtimeRoot, dir), { withFileTypes: true, recursive: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.mjs')) continue;
      const rel = relative(runtimeRoot, join(entry.parentPath, entry.name)).replaceAll('\\', '/');
      const text = readFileSync(join(runtimeRoot, rel), 'utf8');
      if (LEGACY_PATH.test(text) && !ALLOWLIST.has(rel)) found.push(rel);
    }
  }
  assert.deepEqual(found, [], 'Unallowlisted legacy workflow/ path references in: ' + found.join(', '));
});
