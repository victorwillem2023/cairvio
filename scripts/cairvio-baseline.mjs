// Compare real 5.x installs with the checked-in behaviour. Use --record only when reviewing a new baseline.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { deepStrictEqual } from 'node:assert';
import { readConfig } from '../payload/workflow/tools/lib/config.mjs';

const root = new URL('../', import.meta.url);
const fixture = new URL('tests/fixtures/legacy/', root);
const variants = {
  full: ['--with', 'ai,map', '--stage', 'run', '--agent', 'opencode'],
  lean: ['--lean'], minimal: ['--profile', 'minimal'], team: ['--profile', 'team'],
  python: ['--lang', 'python'], edited: ['--lean'],
  ...Object.fromEntries(readdirSync(new URL('modules/', root), { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => ['module-' + d.name, ['--modules', d.name]])),
};
const digest = value => createHash('sha256').update(value.replaceAll('\r\n', '\n')).digest('hex');
const read = file => readFileSync(file, 'utf8');
function capture(name, args) {
  const temp = mkdtempSync(join(tmpdir(), 'cairvio-fixture-'));
  const cwd = join(temp, 'project');
  mkdirSync(cwd);
  const env = { ...process.env, HOME: temp, USERPROFILE: temp, CAIRVIO_HOME: join(temp, 'home'), GIT_CONFIG_GLOBAL: join(temp, 'gitconfig') };
  // Never reuse a calling hook's worktree or stage the fixture in its index.
  for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) delete env[key];
  const run = (binary, argv, input = '', expected = 0) => {
    const r = spawnSync(binary, argv, { cwd, env, input, encoding: 'utf8', windowsHide: true });
    if (r.status !== expected) throw Error([name, argv, r.error, r.stderr, r.stdout].join('\n'));
    return r.stdout.replaceAll('\r\n', '\n').trim();
  };
  const node = (...argv) => run(process.execPath, argv);
  const git = (...argv) => run('git', argv);
  try {
    git('init', '-q', '-b', 'main');
    node(join(import.meta.dirname, '..', 'install.mjs'), cwd, '--project', 'Fixture', '--repo', 'example/fixture', '--prefix', 'fixture', ...args);
    if (name === 'edited') {
      const file = join(cwd, 'workflow/config/project.json');
      writeFileSync(file, JSON.stringify({ ...JSON.parse(read(file)), name: 'Owner edit' }));
    }
    const config = readConfig(cwd);
    git('add', '-A');
    const paths = git('ls-files', '-z').split('\0').filter(Boolean);
    const result = {
      args, files: paths.length, config: digest(JSON.stringify(config)),
      checks: config.checks?.map(c => c.name) ?? [], commands: config.commands,
      gateList: node('workflow/tools/gate.mjs', '--list'),
    };
    if (name === 'edited') {
      writeFileSync(join(cwd, 'fail.cjs'), 'console.log("src/fault.ts(1,1): error TS1234: planted failure"); process.exitCode = 1;');
      const gate = join(cwd, 'workflow/config/gate.json');
      const own = JSON.parse(read(gate));
      writeFileSync(gate, JSON.stringify({ ...own, commands: { ...own.commands, typecheck: 'node fail.cjs' } }));
      const reason = run(process.execPath, ['workflow/tools/gate.mjs', '--only', 'src/fault.ts'], '', 1);
      if (!reason.includes('planted failure')) throw Error(reason);
    }
    if (name === 'full') {
      result.labels = node('workflow/tools/board.mjs', '--labels');
      result.harness = node('workflow/tools/harness.mjs', '--check');
      result.generated = Object.fromEntries(paths.filter(p => p.startsWith('.opencode/') || p === 'opencode.jsonc')
        .map(p => [p, digest(read(join(cwd, p)))]));
      for (const [command, code] of [['git status', 0], ['git push', 2]]) {
        run(process.execPath, ['workflow/scripts/stop-points.mjs', '--tool'], JSON.stringify({ cwd, tool_input: { command } }), code);
      }
    }
    return result;
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
  }
}

const selected = process.argv.slice(2).filter(a => a !== '--record');
if (selected.length && process.argv.includes('--record')) throw Error('Record all variants together.');
const results = {};
for (const name of selected.length ? selected : Object.keys(variants)) {
  if (!Object.hasOwn(variants, name)) throw Error('Unknown variant ' + name);
  results[name] = capture(name, variants[name]);
  console.log('Captured ' + name);
}
const file = new URL('install.json', fixture);
if (process.argv.includes('--record')) {
  mkdirSync(fixture, { recursive: true });
  writeFileSync(file, JSON.stringify(results, null, 2) + '\n');
} else {
  const expected = JSON.parse(read(file));
  if (selected.length) for (const name of selected) deepStrictEqual(results[name], expected[name]);
  else deepStrictEqual(results, expected);
  console.log('Legacy behaviour matches.');
}
