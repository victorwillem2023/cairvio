import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { FILES, DEFAULTS } from '../payload/workflow/tools/lib/config.mjs';
import { PROJECT_ALLOWED_KEYS, readProject, runtimeRoot, version } from '../src/project.mjs';
import { PROJECT_KEYS } from '../src/config.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeProject(t, extraConfig = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-settings-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  delete env.CI;
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  mkdirSync(join(app, 'tests'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd: app, env, windowsHide: true, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'core.autocrlf', 'false');
  const cfg = {
    schemaVersion: 1,
    version,
    profile: 'solo',
    language: 'typescript',
    modules: [],
    commands: { test: 'node --version', typecheck: 'node --version' },
    ...extraConfig,
  };
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(cfg, null, 2) + '\n');
  writeFileSync(join(app, 'src/index.ts'), 'export const ok = 1;\n');
  writeFileSync(join(app, 'tests/index.test.ts'), "import { ok } from '../src/index.ts';\nvoid ok;\n");
  const commit = (msg = 'commit') => {
    git('add', '-A');
    git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', msg);
  };
  commit('init');
  const cli = (args, opts = {}) => spawnSync(process.execPath, [bin, '--project', app, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, ...opts,
  });
  return { dir, app, env, git, commit, cli };
}

test('shared project settings list matches src/config.mjs, project.schema.json, and accounts for all lib/config.mjs keys', async () => {
  const schema = JSON.parse(readFileSync(join(runtimeRoot, 'schemas/project.schema.json'), 'utf8'));
  assert.deepEqual([...PROJECT_ALLOWED_KEYS].sort(), [...PROJECT_KEYS].sort());
  assert.deepEqual([...PROJECT_ALLOWED_KEYS].sort(), Object.keys(schema.properties).sort());

  const { PROJECT_OMITTED_KEYS } = await import('../src/project-settings.mjs');
  const allKitKeys = new Set([
    ...Object.values(FILES).flatMap(f => f.keys),
    ...Object.keys(DEFAULTS),
  ]);
  for (const k of allKitKeys) {
    const allowed = PROJECT_ALLOWED_KEYS.includes(k);
    const omitted = typeof PROJECT_OMITTED_KEYS[k] === 'string' && PROJECT_OMITTED_KEYS[k].trim().length > 0;
    assert.ok(allowed || omitted, `lib/config.mjs key "${k}" is neither allowed nor documented in PROJECT_OMITTED_KEYS`);
  }
  // Kit-internal settings stay excluded
  assert.equal(PROJECT_ALLOWED_KEYS.includes('kitTests'), false);
  assert.equal(PROJECT_ALLOWED_KEYS.includes('kitMachinery'), false);
});

test('restored project settings are accepted and actively enforced by cairvio gate', t => {
  const { app, commit, cli } = makeProject(t, {
    ratchets: [{ name: 'no console log', include: ['src/**/*.ts'], patterns: ['console\\.log'], say: 'remove console.log' }],
    functions: { maxLines: 5, include: ['src/**/*.ts'] },
    width: { max: 2, include: ['src/**'] },
    copies: { minLines: 4, include: ['src/**/*.ts'] },
    naming: { files: [{ glob: 'src/**/*.ts', style: 'kebab' }] },
    seams: [],
    shapes: [],
    untested: { include: ['src/**/*.ts'], ignore: [] },
    quality: { command: 'node -e "console.log(\'5/5 passed\')"', pattern: '(\\d+)/(\\d+) passed' },
    starts: { url: 'http://127.0.0.1:4173' },
    performance: { maxKb: 250 },
    testSeconds: 60,
    testsNaming: { 'src/index.ts': ['tests/index.test.ts'] },
    ui: { paths: ['src/web/**'] },
    scope: 'advice',
    data: { migrations: ['migrations/**/*.sql'] },
  });

  // Doctor accepts all of these settings
  const docRes = cli(['doctor']);
  assert.equal(docRes.status, 0, docRes.stdout + docRes.stderr);

  // Clean project passes gate (quality runs too)
  const okGate = cli(['gate']);
  assert.equal(okGate.status, 0, okGate.stdout + okGate.stderr);
  assert.match(okGate.stdout, /ok\s+quality/);

  // Violating the custom ratchet fails the gate
  writeFileSync(join(app, 'src/index.ts'), 'export const ok = 1;\nconsole.log(ok);\n');
  const failRatchet = cli(['gate']);
  assert.notEqual(failRatchet.status, 0, failRatchet.stdout + failRatchet.stderr);
  assert.match(failRatchet.stdout, /FAIL ratchets/);
  assert.match(failRatchet.stdout, /no console log/);

  // Fixing ratchet, violating functions.maxLines fails the gate
  writeFileSync(join(app, 'src/index.ts'), 'export function longFn() {\n  const a = 1;\n  const b = 2;\n  const c = 3;\n  const d = 4;\n  const e = 5;\n  return a + b + c + d + e;\n}\n');
  const failFn = cli(['gate']);
  assert.notEqual(failFn.status, 0, failFn.stdout + failFn.stderr);
  assert.match(failFn.stdout, /FAIL functions/);

  // Fixing function, violating naming fails the gate
  writeFileSync(join(app, 'src/BadName.ts'), 'export const bad = 1;\n');
  writeFileSync(join(app, 'src/index.ts'), "import { bad } from './BadName.ts';\nexport const ok = bad;\n");
  const failName = cli(['gate']);
  assert.notEqual(failName.status, 0, failName.stdout + failName.stderr);
  assert.match(failName.stdout, /FAIL naming/);

  // Clean up BadName.ts, test data.migrations protection
  writeFileSync(join(app, 'src/index.ts'), 'export const ok = 1;\n');
  rmSync(join(app, 'src/BadName.ts'));
  mkdirSync(join(app, 'migrations'), { recursive: true });
  writeFileSync(join(app, 'migrations/001.sql'), 'CREATE TABLE t (id INT);\n');
  commit('add migration');
  writeFileSync(join(app, 'migrations/001.sql'), 'CREATE TABLE t (id BIGINT);\n');
  const failMig = cli(['gate']);
  assert.notEqual(failMig.status, 0, failMig.stdout + failMig.stderr);
  assert.match(failMig.stdout, /FAIL migrations/);
});

test('deleting a counted rule recorded in baseline fails gate and doctor until accepted via --ok-loosened', t => {
  const { dir, app, env, commit, cli } = makeProject(t, {
    ratchets: [{ name: 'no console log', include: ['src/**/*.ts'], patterns: ['console\\.log'], say: 'no console.log' }],
  });

  // Take baseline and commit it
  const upd = cli(['gate', '--update-baseline']);
  assert.equal(upd.status, 0, upd.stdout + upd.stderr);
  commit('take baseline');

  // Remove the ratchet rule from cairvio.json AND commit it (simulating a migration that dropped rules)
  const cfg = JSON.parse(readFileSync(join(app, 'cairvio.json'), 'utf8'));
  cfg.ratchets = [];
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify(cfg, null, 2) + '\n');
  commit('drop ratchet');

  // Both gate and doctor must fail and name the missing rule
  const failGate = cli(['gate']);
  assert.notEqual(failGate.status, 0, failGate.stdout + failGate.stderr);
  assert.match(failGate.stdout, /FAIL loosened/);
  assert.match(failGate.stdout, /no console log/);

  const failDoctor = cli(['doctor']);
  assert.notEqual(failDoctor.status, 0, failDoctor.stdout + failDoctor.stderr);
  assert.match(failDoctor.stderr + failDoctor.stdout, /no console log/);

  // Accept via --ok-loosened in simulated TTY
  const preload = join(dir, 'tty.mjs');
  writeFileSync(preload, 'Object.defineProperty(process.stdin, "isTTY", { value: true, configurable: true });\n');
  const okTty = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, bin, '--project', app, 'gate', '--ok-loosened'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, input: 'yes\n',
  });
  assert.equal(okTty.status, 0, okTty.stdout + okTty.stderr);

  // Now both gate and doctor pass
  const passGate = cli(['gate']);
  assert.equal(passGate.status, 0, passGate.stdout + passGate.stderr);
  const passDoctor = cli(['doctor']);
  assert.equal(passDoctor.status, 0, passDoctor.stdout + passDoctor.stderr);
});
