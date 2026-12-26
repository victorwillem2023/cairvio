// Automatic local branch protection during cairvio new, cairvio init, cairvio sync, and cairvio setup.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeEnv(dir) {
  const env = { ...process.env, CAIRVIO_HOME: join(dir, 'home'), GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  delete env.NODE_TEST_CONTEXT;
  return env;
}

function makeTemp(t, prefix = 'cairvio-protect-life-') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return dir;
}

test('cairvio new installs the local pre-push guard for main automatically', (t) => {
  const dir = makeTemp(t);
  const env = makeEnv(dir);
  const dest = join(dir, 'demo-app');
  const res = spawnSync(process.execPath, [bin, 'new', dest, '--yes'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const hook = join(dest, '.git', 'hooks', 'pre-push');
  assert.equal(existsSync(hook), true, 'cairvio new should install .git/hooks/pre-push');
  const text = readFileSync(hook, 'utf8');
  assert.match(text, /workflow\/tools\/protect\.mjs/);
  assert.match(text, /'refs\/heads\/main'/);
  assert.match(res.stdout, /Branch protection: main is guarded on this computer/);
});

test('cairvio init protects master automatically and never clobbers a custom hook', (t) => {
  const dir = makeTemp(t);
  const env = makeEnv(dir);

  // 1. Fresh repo on master -> cairvio init installs pre-push guard for master
  const masterRepo = join(dir, 'master-app');
  mkdirSync(masterRepo);
  execFileSync('git', ['init', '-q', '-b', 'master'], { cwd: masterRepo, env, windowsHide: true });
  const r1 = spawnSync(process.execPath, [bin, '--project', masterRepo, 'init', '--yes'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
  assert.equal(r1.status, 0, r1.stdout + r1.stderr);
  const hook1 = readFileSync(join(masterRepo, '.git', 'hooks', 'pre-push'), 'utf8');
  assert.match(hook1, /workflow\/tools\/protect\.mjs/);
  assert.match(hook1, /'refs\/heads\/master'/);

  // 2. Repo with an existing custom pre-push hook -> cairvio init leaves it untouched
  const customRepo = join(dir, 'custom-app');
  mkdirSync(join(customRepo, '.git', 'hooks'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: customRepo, env, windowsHide: true });
  const customHook = '#!/bin/sh\n# user custom hook\necho custom\n';
  writeFileSync(join(customRepo, '.git', 'hooks', 'pre-push'), customHook);
  const r2 = spawnSync(process.execPath, [bin, '--project', customRepo, 'init', '--yes'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
  assert.equal(r2.status, 0, r2.stdout + r2.stderr);
  assert.equal(readFileSync(join(customRepo, '.git', 'hooks', 'pre-push'), 'utf8'), customHook);
  assert.match(r2.stdout, /kept your existing pre-push hook/);
});

test('cairvio sync restores missing local guard, updates for pr flow, respects opt-out, and preserves custom hooks', (t) => {
  const dir = makeTemp(t);
  const env = makeEnv(dir);
  const app = join(dir, 'sync-app');
  mkdirSync(app);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, env, windowsHide: true });
  assert.equal(spawnSync(process.execPath, [bin, '--project', app, 'init', '--yes'], { cwd: dir, env, encoding: 'utf8', windowsHide: true }).status, 0);

  const hookPath = join(app, '.git', 'hooks', 'pre-push');
  // Remove hook and verify cairvio setup warns and cairvio sync restores it
  rmSync(hookPath);
  const setupRes = spawnSync(process.execPath, [bin, '--project', app, 'setup'], { cwd: app, env, encoding: 'utf8', windowsHide: true });
  assert.equal(setupRes.status, 0, setupRes.stdout + setupRes.stderr);
  assert.match(setupRes.stdout, /your main branch isn't protected yet/i);

  const syncRes = spawnSync(process.execPath, [bin, '--project', app, 'sync'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
  assert.equal(syncRes.status, 0, syncRes.stdout + syncRes.stderr);
  assert.equal(existsSync(hookPath), true);
  assert.match(readFileSync(hookPath, 'utf8'), /'refs\/heads\/main'/);

  // Switch to PR flow in cairvio.json -> sync updates Cairvio's own hook
  const doc = JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8'));
  doc.session = { flow: 'pr' };
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(doc, null, 2) + '\n');
  assert.equal(spawnSync(process.execPath, [bin, '--project', app, 'sync'], { cwd: dir, env, encoding: 'utf8', windowsHide: true }).status, 0);
  assert.match(readFileSync(hookPath, 'utf8'), /works with pull requests/);

  // Replace with custom hook that appended --print-hook -> sync must NOT overwrite it
  const appendedHook = `#!/bin/sh\n# custom first\n${readFileSync(hookPath, 'utf8')}`;
  writeFileSync(hookPath, appendedHook);
  const syncAppended = spawnSync(process.execPath, [bin, '--project', app, 'sync'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
  assert.equal(syncAppended.status, 0, syncAppended.stdout + syncAppended.stderr);
  assert.equal(readFileSync(hookPath, 'utf8'), appendedHook);

  // Explicit opt-out session.protect: false -> sync does not recreate a removed hook
  rmSync(hookPath);
  doc.session = { protect: false };
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(doc, null, 2) + '\n');
  assert.equal(spawnSync(process.execPath, [bin, '--project', app, 'sync'], { cwd: dir, env, encoding: 'utf8', windowsHide: true }).status, 0);
  assert.equal(existsSync(hookPath), false);

  // Untrusted git.main with newline/injection in cairvio.json must never be written into the hook
  doc.session = {};
  doc.git = { main: 'main\necho PWNED' };
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(doc, null, 2) + '\n');
  const syncUnsafe = spawnSync(process.execPath, [bin, '--project', app, 'sync'], { cwd: dir, env, encoding: 'utf8', windowsHide: true });
  assert.equal(syncUnsafe.status, 0, syncUnsafe.stdout + syncUnsafe.stderr);
  const safeHook = readFileSync(hookPath, 'utf8');
  assert.doesNotMatch(safeHook, /PWNED/);
  assert.match(safeHook, /'refs\/heads\/main'/);
});

test('importing src/glue.mjs before bindProject does not freeze MAIN before git.main is bound', (t) => {
  const dir = makeTemp(t);
  const env = makeEnv(dir);
  const app = join(dir, 'trunk-app');
  mkdirSync(app);
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, env, windowsHide: true });
  const script = [
    `import { pathToFileURL } from 'node:url';`,
    `await import(pathToFileURL(${JSON.stringify(join(runtimeRoot, 'src/glue.mjs'))}).href);`,
    `const { bindProject } = await import(pathToFileURL(${JSON.stringify(join(runtimeRoot, 'payload/workflow/tools/lib/standalone.mjs'))}).href);`,
    `bindProject({ projectRoot: ${JSON.stringify(app)}, config: { git: { main: 'trunk' } } });`,
    `const { MAIN } = await import(pathToFileURL(${JSON.stringify(join(runtimeRoot, 'payload/workflow/tools/lib/branch.mjs'))}).href);`,
    `process.stdout.write(MAIN);`,
  ].join('\n');
  const res = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: app, env, encoding: 'utf8', windowsHide: true });
  assert.equal(res.status, 0, res.stderr);
  assert.equal(res.stdout, 'trunk');
});
