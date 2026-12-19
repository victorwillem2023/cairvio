import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { version, readProject } from '../src/project.mjs';

const bin = join(import.meta.dirname, '..', 'bin', 'cairvio.mjs');
const full = JSON.parse(readFileSync(new URL('./fixtures/legacy/install.json', import.meta.url))).full;
const doc = { schemaVersion: 1, version, profile: 'solo', language: 'typescript', modules: [] };
const write = (dir, data) => writeFileSync(join(dir, 'cairvio.json'), JSON.stringify(data));
function scratch(t) {
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio checks ')));
  t.after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 5 }));
  const main = join(temp, 'main app');
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(temp, 'no-global'), CAIRVIO_HOME: join(temp, 'home') };
  for (const key of ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY']) delete env[key];
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, windowsHide: true, encoding: 'utf8' });
  git(temp, 'init', '-q', '-b', 'main', main);
  git(main, 'config', 'core.autocrlf', 'false');
  const invoke = (cwd, args, input) => spawnSync(process.execPath, [bin, ...args], { cwd, env, input, windowsHide: true, encoding: 'utf8' });
  const cli = (cwd, ...args) => invoke(cwd, args, '');
  const hook = (cwd, mode, event) => invoke(cwd, ['stop-points', mode], JSON.stringify(event));
  function ok(cwd, ...args) {
    const result = cli(cwd, ...args);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return result.stdout.trim().replaceAll('\r\n', '\n');
  }
  const commit = () => {
    git(main, 'add', '-A');
    git(main, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'fixture');
  };
  return { temp, main, git, cli, ok, commit, hook, env };
}

test('external CLI finds the selected worktree and nearest project without inheriting parent settings', t => {
  const { temp, main, cli, git, ok, commit } = scratch(t);
  assert.equal(ok(temp, '--version'), version);
  assert.match(ok(temp, 'help'), /gate --list/);
  write(temp, doc);
  assert.notEqual(cli(main, 'status').status, 0);
  write(main, doc);
  commit();
  const linked = join(temp, 'linked app');
  git(main, 'worktree', 'add', '-q', '-b', 'topic', linked);
  const nested = join(linked, 'nested');
  mkdirSync(nested);
  const status = ok(nested, 'status');
  assert.ok(status.includes('Main      ' + main), status);
  assert.ok(status.includes('Project   ' + linked), status);
  assert.match(status, /Branch +topic/);
  assert.equal(ok(temp, '--project', linked, 'status'), status);
  write(nested, { ...doc, profile: 'minimal', language: 'python' });
  assert.match(ok(nested, 'status'), /minimal/);
  assert.equal(existsSync(join(nested, 'package.json')), false);
  assert.equal(existsSync(join(nested, 'workflow')), false);
  assert.equal(existsSync(join(temp, 'home')), false);
});

test('local labels match installed full output and the preview follows a changed import', t => {
  const { main, cli, ok, commit, git } = scratch(t);
  write(main, doc);
  mkdirSync(join(main, 'src'));
  mkdirSync(join(main, 'tests'));
  const src = join(main, 'src', 'value.ts');
  writeFileSync(src, 'export const value = 1;\n');
  writeFileSync(join(main, 'tests', 'value.test.ts'), "import { value } from '../src/value';\n");
  commit();
  assert.equal(ok(main, 'board', '--labels'), full.labels);
  assert.equal(ok(main, 'gate', '--list'), 'no tests reached');
  writeFileSync(src, 'export const value = 2;\n');
  const changes = () => git(main, 'status', '--porcelain', '-uall');
  const before = changes();
  assert.equal(ok(main, 'gate', '--list'), 'tests/value.test.ts');
  for (const args of [['gate'], ['gate', '--list', '--ship'], ['board', '--init']]) {
    assert.notEqual(cli(main, ...args).status, 0);
  }
  assert.equal(changes(), before);
});

test('the prototype rejects unavailable pins, mixed layouts and unsupported project settings', t => {
  const { main } = scratch(t);
  for (const fields of [{ version: 'latest' }, { version: '99.0.0' }, { schemaVersion: 2 },
    { modules: ['nonexistent-module'] }, { phase: 'pilot' }, { commands: { test: false } }]) {
    write(main, { ...doc, ...fields });
    assert.throws(() => readProject(main), /cairvio.json|requires Cairvio/);
  }
  write(main, doc);
  mkdirSync(join(main, '.cairvio'));
  const levels = join(main, '.cairvio', 'levels.json');
  writeFileSync(levels, '{"checks":{"tests":"off"}}');
  assert.throws(() => readProject(main), /safety stop/);
  writeFileSync(levels, '{"phase":"pilot"}');
  assert.equal(readProject(main).levels.phase, 'pilot');
  mkdirSync(join(main, 'workflow'));
  writeFileSync(join(main, 'workflow', 'record'), '');
  assert.throws(() => readProject(main), /Mixed/);
});

// What the runtime binds for a project, read in a fresh process (a project binds once per process).
function bound(cwd, env, body) {
  const src = pathToFileURL(join(import.meta.dirname, '..', 'src')).href;
  const code = `import { discover, readProject } from '${src}/project.mjs'; import { bind } from '${src}/runtime.mjs';
    const c = discover(process.cwd()); bind(c, readProject(c.projectRoot));
    const { readConfig } = await import('${src}/../payload/workflow/tools/lib/config.mjs'); ${body}`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd, env, windowsHide: true, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}

test('the runtime keeps the language rules, the build command and the levels a project may set', t => {
  const { main, cli, commit, env } = scratch(t);
  const lang = JSON.parse(readFileSync(new URL('../starter/lang.json', import.meta.url))).python.config;
  write(main, { ...doc, language: 'python', commands: { test: 'node --version', typecheck: 'node --version', build: 'node build.cjs' } });
  writeFileSync(join(main, 'build.cjs'), "require('fs').writeFileSync('built.txt', 'ok');");
  const config = JSON.parse(bound(main, env, 'console.log(JSON.stringify(readConfig()));'));
  assert.deepEqual(config.checks, lang.checks);
  // each key the language sets replaces the default whole, as the effective config of `install.mjs --lang python` has it
  for (const key of ['size', 'functions', 'naming', 'boundaries']) assert.deepEqual(config[key], lang[key], key);
  assert.equal(config.naming.sorted, undefined);
  assert.equal(config.commands.build, 'node build.cjs');
  bound(main, env, "const { buildApp } = await import('" + pathToFileURL(join(import.meta.dirname, '..', 'payload/workflow/tools/lib/buildapp.mjs')).href + "'); if (!buildApp().ok) process.exit(1);");
  assert.equal(readFileSync(join(main, 'built.txt'), 'utf8'), 'ok');
  // a check the project cannot run here (no browser module) can still be set to off, as readProject accepts it
  write(main, { ...doc, commands: { test: 'node --version', typecheck: 'node --version' } });
  mkdirSync(join(main, '.cairvio'));
  writeFileSync(join(main, '.cairvio', 'levels.json'), '{"checks":{"speed":"off"}}');
  commit();
  const gate = cli(main, 'gate', '--all');
  assert.doesNotMatch(gate.stdout, /FAIL levels|not known|workflow\/levels/, gate.stdout);
  assert.match(gate.stdout, /levels \(\.cairvio\/levels\.json, phase \w+\): loosened speed off/);
  // a change the gate ignores reaches no test in the preview either, also the owner's levels under .cairvio/
  writeFileSync(join(main, '.gitignore'), 'node_modules\n');
  assert.equal(cli(main, 'gate', '--list').stdout.trim(), 'no tests reached');
  writeFileSync(join(main, '.cairvio', 'levels.json'), '{"checks":{"speed":"advise"}}');
  writeFileSync(join(main, '.cairvio', 'baseline.json'), '{}');
  assert.equal(cli(main, 'gate', '--list').stdout.trim(), 'no tests reached');
  writeFileSync(join(main, '.cairvio', 'loosened-ok.json'), '{}');
  assert.equal(cli(main, 'gate', '--list').stdout.trim(), 'no tests reached');
  if (process.platform === 'win32') {
    const status = cli(main.toLowerCase(), 'status');
    assert.equal(status.status, 0, status.stderr);
  }
});

test('external gate runs actual project commands in a new local session and propagates failure', t => {
  const { main, cli, ok, commit, temp, git } = scratch(t);
  write(main, { ...doc, commands: { test: 'node check.cjs', typecheck: 'node --check check.cjs' } });
  writeFileSync(join(main, 'check.cjs'), 'process.exitCode = 0;');
  commit();
  assert.match(ok(main, 'work', 'small-fix'), /small-fix/);
  const session = join(temp, 'main app-small-fix');
  assert.ok(ok(session, 'session', '--list').includes(main));
  assert.equal(existsSync(join(session, 'workflow')), false);
  const output = ok(session, 'gate', '--all');
  assert.match(output, /gate passed/);
  assert.match(output, /ok +secrets/);
  writeFileSync(join(session, 'check.cjs'), 'console.log("intentional failure"); process.exitCode = 1;');
  const failed = cli(session, 'gate');
  assert.equal(failed.status, 1, failed.stderr + failed.stdout);
  assert.match(failed.stdout, /FAIL tests/);
  assert.match(failed.stdout, /intentional failure/);
  writeFileSync(join(session, 'check.cjs'), 'const = invalid;');
  assert.match(cli(session, 'gate').stdout, /FAIL typecheck/);
  writeFileSync(join(session, 'check.cjs'), 'process.exitCode = 0;');
  writeFileSync(join(session, '.env'), 'FIXTURE=example\n');
  git(session, 'add', '--force', '.env');
  assert.match(cli(session, 'gate').stdout, /FAIL secrets/);
  assert.equal(existsSync(join(session, 'workflow')), false);
  assert.equal(readFileSync(join(main, 'check.cjs'), 'utf8'), 'process.exitCode = 0;');
});

test('external hooks protect owner levels and main, and scope approvals to one chat', t => {
  const { main, hook, ok, commit, temp } = scratch(t);
  write(main, doc);
  commit();
  ok(main, 'work', 'testing');
  const dir = join(temp, 'main app-testing');
  const edit = (cwd, file_path) => hook(cwd, '--edit', { cwd, tool_input: { file_path } });
  const denied = edit(main, 'src/core.ts');
  assert.equal(denied.status, 2);
  assert.match(denied.stderr, /cairvio work/);
  assert.doesNotMatch(denied.stderr, /workflow\/scripts/);
  assert.equal(edit(dir, 'src/core.ts').status, 0);
  assert.equal(edit(dir, '.cairvio/levels.json').status, 2);
  assert.equal(edit(dir, '.cairvio/loosened-ok.json').status, 2);
  const tool = (command, session_id = 'one') => hook(dir, '--tool', { session_id, tool_input: { command } });
  assert.equal(tool('git status').status, 0);
  assert.equal(tool('git push').status, 2);
  assert.equal(tool('git -C "C:/main app" push').status, 2);
  assert.equal(tool('echo "{}" > "C:/main app/.cairvio/levels.json"').status, 2);
  assert.equal(tool('Remove-Item .cairvio/levels.json').status, 2);
  assert.equal(tool('Get-Content .cairvio/levels.json').status, 0);
  ok(main, 'work', 'sibling');
  assert.equal(tool('git -C "' + join(temp, 'main app-sibling') + '" reset --hard').status, 2);
  assert.equal(tool('rm .cairvio/*').status, 2);
  const refused = tool("echo '{}' > .cairvio/levels.json");
  assert.equal(refused.status, 2);
  assert.match(refused.stderr, /writes \.cairvio\/levels\.json/);
  assert.doesNotMatch(refused.stderr, /workflow\/levels/);
  assert.equal(tool('git commit').status, 2);
  assert.equal(hook(dir, '--prompt', { session_id: 'one', prompt: 'done' }).status, 0);
  assert.equal(tool('git commit').status, 0);
  assert.equal(tool('git commit', 'two').status, 2);
  assert.equal(hook(dir, '--prompt', { prompt: 'done' }).status, 2);
  assert.equal(tool('git status', ' ').status, 2);
  assert.equal(hook(dir, '--codex', { session_id: 'one', tool_name: 'apply_patch',
    tool_input: { command: '*** Update File: .cairvio/levels.json' } }).status, 2);
  assert.equal(hook(dir, '--tool', {}).status, 2);
  write(dir, { ...doc, version: '99.0.0' });
  assert.equal(tool('git status').status, 2);
});

test('the generated Claude command rejects missing runtimes, and a tampered hook blocks the gate', t => {
  const { main, temp, cli, ok } = scratch(t);
  write(main, { ...doc, agents: ['claude'], commands: { test: 'node --version', typecheck: 'node --version' } });
  const settings = JSON.parse(ok(main, 'harness', '--print'));
  const command = settings.hooks.PreToolUse.find(group => group.matcher === 'Bash').hooks[0];
  const file = join(main, '.claude', 'settings.json');
  mkdirSync(join(main, '.claude'));
  writeFileSync(file, JSON.stringify(settings));
  assert.match(ok(main, 'harness', '--check'), /match/);
  const win = process.platform === 'win32';
  const launcher = join(temp, win ? 'cairvio.cmd' : 'cairvio');
  const invoke = cmd => spawnSync(command.command, {
    cwd: main, env: { ...process.env, PATH: temp + delimiter + process.env.PATH },
    shell: true, windowsHide: true, encoding: 'utf8',
    input: JSON.stringify({ cwd: main, session_id: 'test', tool_input: { command: cmd } }),
  });
  writeFileSync(launcher, win ? '@echo off\r\nexit /b 1\r\n' : '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  assert.equal(invoke('git status').status, 2);
  const line = '"' + process.execPath + '" "' + bin + '"';
  writeFileSync(launcher, win ? '@echo off\r\n' + line + ' %*\r\n' : '#!/bin/sh\nexec ' + line + ' "$@"\n');
  const allowed = invoke('git status');
  assert.equal(allowed.status, 0, allowed.stderr);
  const blocked = invoke('git push');
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /waits for the owner/);
  command.async = true;
  writeFileSync(file, JSON.stringify(settings));
  assert.match(cli(main, 'gate').stderr, /Missing or changed PreToolUse/);
});

test('standalone gate flags new exceptions with an absent or empty base baseline', t => {
  const { main, cli, commit } = scratch(t);
  write(main, { ...doc, commands: { test: 'node --version', typecheck: 'node --version' } });
  commit();
  mkdirSync(join(main, '.cairvio'));
  const file = join(main, '.cairvio', 'baseline.json');
  const empty = { boundaries: [], sizes: {}, docs: [] };
  for (const prior of [null, {}]) {
    if (prior) {
      writeFileSync(file, JSON.stringify(prior));
      commit();
    }
    writeFileSync(file, JSON.stringify({ ...empty, padding: prior ? ' '.repeat(2_000_000) : '', sizes: { 'src/app.ts': 600 }, untested: ['src/app.ts'] }));
    const result = cli(main, 'gate');
    assert.equal(result.status, 1, result.stderr + result.stdout);
    assert.match(result.stdout, /FAIL loosened/);
    assert.match(result.stdout, /baseline sizes: newly accepted src\/app.ts/);
    assert.match(result.stdout, /baseline untested: newly accepted src\/app.ts/);
  }
});

test('standalone unused check records the first local report and refuses later additions', t => {
  const { main, temp } = scratch(t);
  write(main, doc);
  mkdirSync(join(main, 'node_modules', 'knip'), { recursive: true });
  writeFileSync(join(main, 'node_modules', 'knip', 'package.json'), '{}');
  const win = process.platform === 'win32';
  const npx = join(temp, win ? 'npx.cmd' : 'npx');
  const check = files => {
    const report = JSON.stringify({ files });
    writeFileSync(npx, win ? '@echo ' + report + '\r\n' : "#!/bin/sh\necho '" + report + "'\n", { mode: 0o755 });
    return spawnSync(process.execPath, [join(import.meta.dirname, '..', 'src/tool.mjs'), 'unused'], {
      cwd: main, env: { ...process.env, PATH: temp + delimiter + process.env.PATH }, windowsHide: true, encoding: 'utf8',
    });
  };
  const first = check(['old.ts']);
  assert.equal(first.status, 0, first.stderr + first.stdout);
  const next = check(['old.ts', 'new.ts']);
  assert.equal(next.status, 1);
  assert.match(next.stdout, /file: new.ts/);
  assert.deepEqual(JSON.parse(readFileSync(join(main, '.cairvio/unused-baseline.json'))).unused, ['file: old.ts']);
  assert.equal(existsSync(join(main, 'workflow')), false);
});

test('standalone gate starts ratchets at zero and protects a tracked unused baseline', t => {
  const { main, cli, ok, commit } = scratch(t);
  write(main, { ...doc, commands: { test: 'node --version', typecheck: 'node --version' } });
  mkdirSync(join(main, '.cairvio'));
  const unused = join(main, '.cairvio/unused-baseline.json');
  writeFileSync(unused, '{"unused":[]}');
  writeFileSync(join(main, '.cairvio/baseline.json'), '{}');
  commit();
  assert.match(ok(main, 'gate'), /gate passed/);
  mkdirSync(join(main, 'src'));
  writeFileSync(join(main, 'src/app.ts'), 'export const x: any = 0;');
  const result = cli(main, 'gate');
  assert.match(result.stdout, /FAIL ratchets/);
  assert.match(result.stdout, /escape hatches: 1, the baseline is 0/);
  rmSync(unused);
  assert.match(cli(main, 'gate').stderr, /unused-baseline.json was deleted/);
  assert.equal(existsSync(unused), false);
  writeFileSync(unused, '{"unused":["file: new.ts"]}');
  assert.match(cli(main, 'gate').stderr, /newly accepts file: new.ts/);
});

test('installed and external commands agree on board reads and the same changed import', t => {
  const { temp, main, env, git, cli, ok, commit } = scratch(t);
  const legacy = join(temp, 'installed app');
  git(temp, 'init', '-q', '-b', 'main', legacy);
  git(legacy, 'config', 'core.autocrlf', 'false');
  const installed = (...args) => execFileSync(process.execPath, args, {
    cwd: legacy, env, windowsHide: true, encoding: 'utf8',
  }).trim().replaceAll('\r\n', '\n');
  installed(join(import.meta.dirname, '..', 'install.mjs'), legacy, '--project', 'Fixture',
    '--repo', 'example/fixture', '--prefix', 'fixture', '--lean');
  write(main, doc);
  assert.match(cli(main, 'board', '--search', 'shipping fees').stderr, /owner\/name/);
  write(main, { ...doc, repo: 'example/fixture' });
  env.WORKFLOW_GH = join(temp, 'mock gh.mjs');
  writeFileSync(env.WORKFLOW_GH, `
    import assert from 'node:assert/strict';
    const args = process.argv.slice(2);
    assert.deepEqual(args.slice(0, 9), ['issue','list','--repo','example/fixture','--state','all','--limit','20','--search']);
    if (args[9] === 'offline') { console.error('network timeout'); process.exit(1); }
    assert.equal(args[9], 'shipping fees');
    console.log(JSON.stringify([{number: 7,title:'Shipping fees',state:'OPEN',projectItems:[{status:{name:'Ready'}}]},
      {number: 8,title:'Old shipping fees',state:'CLOSED'}]));
  `);
  for (const query of ['shipping fees', 'offline']) {
    const expected = installed('workflow/tools/board.mjs', '--search', query);
    assert.match(expected, query === 'offline' ? /cannot be reached/ : /#7 Shipping fees \| Ready \| open\n#8 Old shipping fees \| not on the board \| closed/);
    assert.equal(ok(main, 'board', '--search', query), expected);
  }
  for (const dir of [main, legacy]) {
    for (const path of ['src', 'tests']) mkdirSync(join(dir, path), { recursive: true });
    writeFileSync(join(dir, 'src/value.ts'), 'export const value = 1;\n');
    writeFileSync(join(dir, 'tests/value.test.ts'), "import { value } from '../src/value';\n");
    if (dir === main) commit();
    else {
      git(dir, 'add', '-A');
      git(dir, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qm', 'fixture');
    }
    writeFileSync(join(dir, 'src/value.ts'), 'export const value = 2;\n');
  }
  const expected = installed('workflow/tools/gate.mjs', '--list');
  assert.match(expected, /tests\/value.test.ts/);
  assert.equal(ok(join(main, 'src'), 'gate', '--list'), expected);
});

test('ship check runs the committed session suite and leaves main and its local remote untouched', t => {
  const { main, cli, ok, git, commit, temp } = scratch(t);
  write(main, { ...doc, commands: { test: 'node check.cjs', typecheck: 'node --check check.cjs' } });
  writeFileSync(join(main, 'check.cjs'), 'process.exitCode = 0;');
  commit();
  const base = git(main, 'rev-parse', 'HEAD');
  const remote = join(temp, 'remote.git');
  git(main, 'clone', '-q', '--bare', '.', remote);
  git(main, 'remote', 'add', 'origin', remote);
  git(main, 'fetch', '-q', 'origin');
  assert.match(cli(main, 'ship', '--check').stderr, /linked session/);
  ok(main, 'work', 'verify');
  const dir = join(temp, 'main app-verify');
  const file = join(dir, 'check.cjs');
  const save = () => git(dir, '-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', 'commit', '-qam', 'change');
  assert.match(cli(dir, 'ship', '--check').stderr, /no new commits/);
  writeFileSync(file, 'process.exitCode = 1;');
  assert.match(cli(dir, 'ship', '--check').stderr, /set aside changes/);
  save();
  const failed = cli(dir, 'ship', '--check');
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /FAIL tests/);
  assert.doesNotMatch(failed.stdout, /fast-forward possible/);
  writeFileSync(file, 'process.exitCode = 0;\n');
  save();
  mkdirSync(join(dir, 'nested'));
  assert.match(ok(join(dir, 'nested'), 'ship', '--check'), /Local fast-forward possible: main -> verify/);
  assert.equal(git(main, 'rev-parse', 'HEAD'), base);
  assert.equal(git(remote, 'rev-parse', 'main'), base);
  assert.equal(git(dir, 'status', '--porcelain'), '');
  writeFileSync(join(main, 'update.txt'), 'new main change');
  commit();
  assert.match(cli(dir, 'ship', '--check').stderr, /Bring main/);
});
