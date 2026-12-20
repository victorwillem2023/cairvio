import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { COMMANDS } from '../src/commands.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');
const baseDoc = {
  schemaVersion: 1,
  version,
  profile: 'solo',
  language: 'typescript',
  modules: [],
  repo: 'example/fixture',
  board: { project: 1, owner: 'example', repo: 'example/fixture' },
  commands: { test: 'node -e "process.exit(0)"', typecheck: 'node -e "process.exit(0)"' },
};

function makeScratch(t, docOverrides = {}) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-tools-')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(temp, 'empty.gitconfig'), CAIRVIO_HOME: join(temp, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  const cli = (cwd, ...args) => spawnSync(process.execPath, [bin, ...args], { cwd, env, windowsHide: true, encoding: 'utf8' });
  const ok = (cwd, ...args) => {
    const r = cli(cwd, ...args);
    assert.equal(r.status, 0, `cairvio ${args.join(' ')} failed (${r.status}):\nSTDOUT:\n${r.stdout}\nSTDERR:\n${r.stderr}`);
    return r.stdout;
  };
  const repo = join(temp, 'app');
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, 'tests'), { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'core.autocrlf', 'false');
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify({ ...baseDoc, ...docOverrides }, null, 2));
  writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', type: 'module' }, null, 2));
  writeFileSync(join(repo, 'src/value.ts'), 'export const value = 1;\n');
  writeFileSync(join(repo, 'tests/value.test.ts'), "import { value } from '../src/value';\nconsole.log(value);\n");
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'init');
  return { temp, repo, env, git, cli, ok };
}

test('all commands in src/commands.mjs are ready (no step 5 planned stubs remain)', () => {
  const planned = [...COMMANDS.entries()].filter(([, spec]) => spec.status !== 'ready').map(([name]) => name);
  assert.deepEqual(planned, [], 'Commands still marked planned: ' + planned.join(', '));
});

test('cairvio board supports --next, --today, --labels, --triage, --room, --graph and --map with cairvio.json config', t => {
  const { temp, repo, env, ok } = makeScratch(t, { modules: ['map'] });
  mkdirSync(join(repo, 'docs/flow'), { recursive: true });
  writeFileSync(join(repo, 'docs/flow/map.js'), 'window.FLOW = { groups: [{ name: "Core", stages: [{ name: "Init", src: "src/value.ts", tree: [{ t: "Start", s: "gap" }] }] }] };\n');
  env.WORKFLOW_GH = join(temp, 'mock-gh.mjs');
  writeFileSync(env.WORKFLOW_GH, `
    const args = process.argv.slice(2);
    if (args[0] === 'project' && args[1] === 'item-list') {
      console.log(JSON.stringify({
        items: [
          {
            id: 'PVTI_1',
            status: 'Ready',
            content: { type: 'Issue', number: 12, title: 'Add dark mode', body: 'Touches: src/value.ts', url: 'https://github.com/example/fixture/issues/12' },
            labels: ['feature', 'value: high', 'effort: small'],
          },
          {
            id: 'PVTI_2',
            status: 'Backlog',
            content: { type: 'Issue', number: 15, title: 'Fix typo', body: 'Depends on: #12', url: 'https://github.com/example/fixture/issues/15' },
            labels: ['bug', 'value: medium', 'effort: small'],
          },
        ],
      }));
      process.exit(0);
    }
    if (args[0] === 'issue' && args[1] === 'list') {
      console.log(JSON.stringify([
        { number: 12, title: 'Add dark mode', state: 'OPEN', body: 'Touches: src/value.ts', labels: [{ name: 'feature' }, { name: 'value: high' }, { name: 'effort: small' }], updatedAt: new Date().toISOString(), projectItems: [{ status: { name: 'Ready' } }] },
        { number: 15, title: 'Fix typo', state: 'OPEN', body: 'Depends on: #12', labels: [{ name: 'bug' }, { name: 'value: medium' }, { name: 'effort: small' }], updatedAt: new Date().toISOString(), projectItems: [{ status: { name: 'Backlog' } }] },
      ]));
      process.exit(0);
    }
    console.log('{}');
  `);

  const labelsOut = ok(repo, 'board', '--labels');
  assert.match(labelsOut, /types:/i);

  const nextOut = ok(repo, 'board', '--next', '3');
  assert.match(nextOut, /#12/);
  assert.match(nextOut, /Add dark mode/);

  const todayOut = ok(repo, 'board', '--today');
  assert.match(todayOut, /#12/);

  const roomOut = ok(repo, 'board', '--room');
  assert.match(roomOut, /room|in progress|free/i);

  const graphOut = ok(repo, 'board', '--graph');
  assert.match(graphOut, /#12/);
  assert.match(graphOut, /#15/);

  const triageOut = ok(repo, 'board', '--triage');
  assert.ok(triageOut.trim().length > 0);

  const mapOut = ok(repo, 'board', '--map');
  assert.match(mapOut, /Core|Init|Start|#12/);
});

test('standalone config writers (move), nested changelog, picture .cairvio/specs, and recovery config work without creating workflow/', t => {
  const { repo, git, ok } = makeScratch(t, {
    skipFiles: ['src/value.ts'],
    recovery: { drill: { restore: 'node -e "process.exit(1)"', start: 'node -e "process.exit(0)"' } },
  });

  // move updates cairvio.json instead of creating workflow/config/
  ok(repo, 'move', 'src/value.ts', 'src/renamed.ts');
  assert.equal(existsSync(join(repo, 'workflow')), false, 'must not create legacy workflow/ directory');
  const updatedCfg = JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8'));
  assert.deepEqual(updatedCfg.skipFiles, ['src/renamed.ts']);
  // Subsequent cairvio commands still work (no mixed-layout error)
  assert.match(ok(repo, 'status'), /Cairvio /);

  // picture reads specs from .cairvio/specs/
  mkdirSync(join(repo, '.cairvio/specs'), { recursive: true });
  writeFileSync(join(repo, '.cairvio/specs/login.md'), '# Login\n\n## Files that change\n- `src/renamed.ts`\n');
  const picOut = ok(repo, 'picture', 'login');
  assert.match(picOut, /figure:|line:/);

  // nested standalone project changelog only touches nested package.json/CHANGELOG.md, not parent root
  const nested = join(repo, 'packages/sub');
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(nested, 'cairvio.json'), JSON.stringify(baseDoc, null, 2));
  writeFileSync(join(nested, 'package.json'), JSON.stringify({ name: 'sub', version: '1.0.0' }, null, 2));
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'add nested');
  ok(nested, 'changelog', '--release', 'v2.0.0');
  assert.equal(JSON.parse(readFileSync(join(nested, 'package.json'), 'utf8')).version, '2.0.0');
  assert.equal(JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).version, '1.0.0');
  assert.equal(existsSync(join(nested, 'CHANGELOG.md')), true);
  assert.equal(existsSync(join(repo, 'CHANGELOG.md')), false);

  // drill reads recovery.drill from cairvio.json (runs restore command and fails with restore error, not "Not set up yet")
  const drillRes = spawnSync(process.execPath, [bin, 'drill'], {
    cwd: repo,
    env: { ...process.env, CAIRVIO_HOME: join(repo, '.tmp-home') },
    windowsHide: true,
    encoding: 'utf8',
  });
  assert.notEqual(drillRes.status, 0);
  assert.match(drillRes.stdout + drillRes.stderr, /Restoring the latest backup/);
  assert.match(drillRes.stdout + drillRes.stderr, /restore command failed/);
  assert.doesNotMatch(drillRes.stdout + drillRes.stderr, /Not set up yet/);

  // names reads .cairvio/names.json
  writeFileSync(join(repo, '.cairvio/names.json'), JSON.stringify({ src: { 'renamed.ts': 'The value helper' } }, null, 2));
  const sayOut = ok(repo, 'names', '--say', 'src/renamed.ts');
  assert.match(sayOut, /The value helper/);
});

test('wired 5.x tools run cleanly through cairvio in a standalone repo', t => {
  const { temp, repo, env, ok } = makeScratch(t);
  env.WORKFLOW_GH = join(temp, 'mock-gh-offline.mjs');
  writeFileSync(env.WORKFLOW_GH, 'console.error("offline"); process.exit(1);');

  const cmds = ok(repo, 'status', '--commands');
  assert.match(cmds, /cairvio /);
  assert.doesNotMatch(cmds, /cairvio harness\s{2,}/);

  const phaseNext = ok(repo, 'phase', '--next');
  assert.match(phaseNext, /production|phase/i);

  const verifyOut = ok(repo, 'verify', '--plan', '--files', 'src/value.ts', '--json');
  const plan = JSON.parse(verifyOut);
  assert.equal(plan.scope.source, 'proposed');
  assert.deepEqual(plan.scope.files, ['src/value.ts']);
  assert.ok(plan.required.some((r) => r.command === 'cairvio gate'));

  const healthOut = ok(repo, 'health', '--offline');
  assert.match(healthOut, /size|baseline|stop points/i);

  const updatesOut = ok(repo, 'updates', '--short');
  assert.match(updatesOut, /updates:/);

  assert.ok(ok(repo, 'surfaces').length > 0);
  assert.ok(ok(repo, 'names').length >= 0);
  assert.ok(ok(repo, 'anatomy').length >= 0);
  assert.ok(ok(repo, 'arch').length > 0);
  assert.ok(ok(repo, 'shipped').length >= 0);

  // work creates a standalone session worktree and session --resume discovers it
  ok(repo, 'work', 'demo');
  const resumeOut = ok(repo, 'session', '--resume', 'demo');
  assert.match(resumeOut, /demo/);
});

test('cairvio.json accepts ai.wrapper and gate reports cairvio.json when missing', t => {
  const { repo, git, cli, ok } = makeScratch(t);
  mkdirSync(join(repo, 'src/providers'), { recursive: true });
  writeFileSync(join(repo, 'src/providers/ai.ts'), "import Anthropic from '@anthropic-ai/sdk';\nexport const client = Anthropic;\n");
  git(repo, 'add', '-A');
  git(repo, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'add ai provider');

  const missing = cli(repo, 'gate');
  assert.notEqual(missing.status, 0);
  assert.match(missing.stdout + missing.stderr, /no "ai\.wrapper" is set in cairvio\.json/);
  assert.doesNotMatch(missing.stdout + missing.stderr, /workflow\/config\/security\.json/);

  const doc = JSON.parse(readFileSync(join(repo, 'cairvio.json'), 'utf8'));
  doc.ai = { wrapper: 'src/providers/ai.ts' };
  writeFileSync(join(repo, 'cairvio.json'), JSON.stringify(doc, null, 2) + '\n');

  assert.match(ok(repo, 'config', 'get', 'ai.wrapper'), /src\/providers\/ai\.ts/);
  const passed = cli(repo, 'gate');
  assert.equal(passed.status, 0, `cairvio gate failed:\nSTDOUT:\n${passed.stdout}\nSTDERR:\n${passed.stderr}`);
  assert.match(passed.stdout, /models only through src\/providers\/ai\.ts/);
});
