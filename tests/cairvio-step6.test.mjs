import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { packRelease } from '../scripts/pack-cairvio.mjs';
import { applyPlan, backupsDirFor, buildPlan, readLatestManifest, restoreLatest } from '../src/engine.mjs';
import { runtimeRoot, version } from '../src/project.mjs';
import { isInstalledVersion } from '../src/versions.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeRepo(t) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-step6-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const repo = join(tmp, 'app');
  const home = join(tmp, 'home');
  mkdirSync(repo, { recursive: true });
  const env = { ...process.env, CAIRVIO_HOME: home, GIT_CONFIG_GLOBAL: join(tmp, 'empty.gitconfig') };
  for (const k of Object.keys(env)) {
    if ((k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') || ['CI', 'NODE_TEST_CONTEXT'].includes(k)) delete env[k];
  }
  const git = (...args) => execFileSync('git', args, { cwd: repo, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  writeFileSync(join(repo, 'a.txt'), 'original-a\n');
  writeFileSync(join(repo, 'b.txt'), 'original-b\n');
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({
    schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [],
    commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
  }, null, 2) + '\n');
  git('add', '-A');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');
  const cli = (...args) => spawnSync(process.execPath, [bin, '--project', repo, ...args], {
    cwd: tmp, env, encoding: 'utf8', windowsHide: true,
  });
  return { tmp, repo, home, env, git, cli };
}

test('dry-run leaves state unchanged; validation rejects symlinks, path escapes, collisions and unauthorized home writes', t => {
  const { tmp, repo, home } = makeRepo(t);
  const plan = buildPlan({
    command: 'test-op', projectRoot: repo, worktreeRoot: repo, home,
    operations: [
      { kind: 'write', path: 'a.txt', owner: 'project', content: 'changed-a\n' },
      { kind: 'write', path: 'new/dir/c.txt', owner: 'integration', content: 'new-c\n' },
    ],
  });
  const dry = applyPlan(plan, { dryRun: true });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.changed, 2);
  assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8'), 'original-a\n');
  assert.equal(existsSync(join(repo, 'new/dir/c.txt')), false);
  assert.equal(existsSync(backupsDirFor(home, repo)), false);

  // Path escape & .git & collision & unauthorized home
  assert.throws(() => buildPlan({ command: 'x', projectRoot: repo, worktreeRoot: repo, home, operations: [{ kind: 'write', path: '../escape.txt', owner: 'project', content: 'x' }] }), /Unsafe destination/);
  assert.throws(() => buildPlan({ command: 'x', projectRoot: repo, worktreeRoot: repo, home, operations: [{ kind: 'write', path: '.git/HEAD', owner: 'project', content: 'x' }] }), /Unsafe destination/);
  assert.throws(() => buildPlan({ command: 'x', projectRoot: repo, worktreeRoot: repo, home, operations: [{ kind: 'write', path: 'a.txt', owner: 'project', content: '1' }, { kind: 'write', path: 'a.txt', owner: 'project', content: '2' }] }), /Colliding destination/);
  assert.throws(() => buildPlan({ command: 'x', projectRoot: repo, worktreeRoot: repo, home, operations: [{ kind: 'write', scope: 'home', path: 'config.json', owner: 'machine', content: '{}' }] }), /explicit authorization/);

  // Symlink component rejection
  const outside = join(tmp, 'outside-dir');
  mkdirSync(outside, { recursive: true });
  const link = join(repo, 'linked');
  symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => buildPlan({ command: 'x', projectRoot: repo, worktreeRoot: repo, home, operations: [{ kind: 'write', path: 'linked/evil.txt', owner: 'project', content: 'x' }] }), /symbolic link/);
});

test('interruption after each write and during restore recovers files, Git config, and works even with broken cairvio.json', t => {
  const { repo, home, git, cli } = makeRepo(t);
  git('config', '--local', 'workflow.kit', '/old/kit');

  const ops = () => [
    { kind: 'write', path: 'a.txt', owner: 'project', content: 'new-a\n' },
    { kind: 'write', path: 'nested/created.txt', owner: 'integration', content: 'created\n' },
    { kind: 'write', path: 'cairvio.json', owner: 'project', content: '{ BROKEN JSON' },
    { kind: 'git-config', key: 'workflow.kit', value: '/new/kit' },
  ];

  // Interrupt after step 0, 1, 2 and verify restore recovers every time
  for (const crashAt of [0, 1, 2]) {
    const plan = buildPlan({ command: `crash-${crashAt}`, projectRoot: repo, worktreeRoot: repo, home, operations: ops() });
    assert.throws(() => applyPlan(plan, {
      onAfterStep: i => { if (i === crashAt) throw Error('Simulated crash after step ' + i); },
    }), /Simulated crash/);

    // Unfinished operation blocks any new applyPlan until restored
    const another = buildPlan({ command: 'blocked', projectRoot: repo, worktreeRoot: repo, home, operations: [{ kind: 'write', path: 'b.txt', owner: 'project', content: 'x' }] });
    assert.throws(() => applyPlan(another), /unfinished Cairvio/);

    // Simulate a crash midway through restore as well, then run cairvio restore via CLI (even when cairvio.json is broken!)
    if (crashAt === 2) {
      assert.throws(() => restoreLatest({
        worktreeRoot: repo, home,
        onAfterStep: () => { throw Error('Crash during restore'); },
      }), /Crash during restore/);
      const cliRestore = cli('restore');
      assert.equal(cliRestore.status, 0, cliRestore.stderr + cliRestore.stdout);
    } else {
      restoreLatest({ worktreeRoot: repo, home });
    }

    assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8'), 'original-a\n');
    assert.equal(existsSync(join(repo, 'nested/created.txt')), false);
    assert.equal(existsSync(join(repo, 'nested')), false);
    assert.equal(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).version, version);
    assert.equal(git('config', '--local', '--get', 'workflow.kit'), '/old/kit');
    assert.equal(readLatestManifest(home, repo), null);
  }
});

test('restore refuses to overwrite later user edits and concurrent operations cannot interleave', async t => {
  const { tmp, repo, home } = makeRepo(t);
  const plan = buildPlan({
    command: 'edit-check', projectRoot: repo, worktreeRoot: repo, home,
    operations: [{ kind: 'write', path: 'a.txt', owner: 'project', content: 'updated-a\n' }],
  });
  applyPlan(plan);
  // User edits a.txt AFTER the operation
  writeFileSync(join(repo, 'a.txt'), 'user-later-edit\n');
  assert.throws(() => restoreLatest({ worktreeRoot: repo, home }), /Files changed since the operation: a\.txt/);
  assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8'), 'user-later-edit\n');

  // Restore backup cleanly once user reverts their edit
  writeFileSync(join(repo, 'a.txt'), 'updated-a\n');
  restoreLatest({ worktreeRoot: repo, home });
  assert.equal(readFileSync(join(repo, 'a.txt'), 'utf8'), 'original-a\n');

  // Concurrency test: two processes trying to hold the same worktree lock serialize cleanly
  const script = join(tmp, 'lock-probe.mjs');
  const engineUrl = new URL('../src/engine.mjs', import.meta.url).href;
  writeFileSync(script, `
    import { appendFileSync } from 'node:fs';
    import { acquireWorktreeLock } from ${JSON.stringify(engineUrl)};
    const [home, repo, log, tag] = process.argv.slice(2);
    const release = acquireWorktreeLock(home, repo, { timeoutMs: 10000 });
    appendFileSync(log, tag + ':in\\n');
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 150);
    appendFileSync(log, tag + ':out\\n');
    release();
  `);
  const log = join(tmp, 'lock.log');
  const runChild = tag => new Promise(res => {
    const p = spawn(process.execPath, [script, home, repo, log, tag], { windowsHide: true });
    p.on('close', code => res(code));
  });
  const [c1, c2] = await Promise.all([runChild('A'), runChild('B')]);
  assert.equal(c1, 0);
  assert.equal(c2, 0);
  const lines = readFileSync(log, 'utf8').trim().split(/\r?\n/);
  assert.equal(lines.length, 4);
  // Must be strictly non-interleaved: A:in, A:out, B:in, B:out (or B first, then A)
  assert.equal(lines[0][0], lines[1][0]);
  assert.equal(lines[2][0], lines[3][0]);
});

test('cairvio update --to prepares target runtime first, switches pin, keeps prior runtime, and rolls back via restore', t => {
  const { tmp, repo, home, cli } = makeRepo(t);
  const distDir = join(tmp, 'dist');
  packRelease({ outDir: distDir, versionOverride: '9.0.0' });
  packRelease({ outDir: distDir, versionOverride: '9.0.1' });

  // Dry-run leaves cairvio.json and cache untouched
  const dry = cli('update', '--to', '9.0.0', '--from', distDir, '--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /modify\s+cairvio\.json/);
  assert.equal(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).version, version);
  assert.equal(isInstalledVersion(home, '9.0.0'), false);

  // Update to 9.0.0, then to 9.0.1
  const u1 = cli('update', '--to', '9.0.0', '--from', distDir);
  assert.equal(u1.status, 0, u1.stderr + u1.stdout);
  assert.equal(isInstalledVersion(home, '9.0.0'), true);
  assert.equal(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).version, '9.0.0');

  const u2 = cli('update', '--to', '9.0.1', '--from', distDir);
  assert.equal(u2.status, 0, u2.stderr + u2.stdout);
  assert.equal(isInstalledVersion(home, '9.0.1'), true);
  assert.equal(isInstalledVersion(home, '9.0.0'), true, 'prior runtime 9.0.0 must remain cached for rollback');
  assert.equal(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).version, '9.0.1');

  // Restore rolls pin cleanly back to 9.0.0
  const rb = cli('restore');
  assert.equal(rb.status, 0, rb.stderr + rb.stdout);
  assert.equal(JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8')).version, '9.0.0');
  assert.equal(cli('status').status, 0);
});
