import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');
const json = file => JSON.parse(readFileSync(file, 'utf8'));

/** A computer with its own home folder, a Cairvio project and a folder that has nothing to do with Cairvio. */
function computer(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-computer-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const home = join(dir, 'me');
  const env = { ...process.env, HOME: home, USERPROFILE: home, CAIRVIO_HOME: join(home, '.cairvio'), GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  for (const k of ['CI', 'NODE_TEST_CONTEXT', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'PI_CODING_AGENT_DIR', 'XDG_CONFIG_HOME']) delete env[k];
  // a Cairvio that is installed on this machine has no say here
  const path = Object.keys(env).find(k => k.toUpperCase() === 'PATH');
  env[path] = env[path].split(delimiter).filter(d => !existsSync(join(d, 'cairvio')) && !existsSync(join(d, 'cairvio.cmd'))).join(delimiter);
  const app = join(dir, 'app');
  const other = join(dir, 'other');
  for (const d of [home, join(app, 'src'), other]) mkdirSync(d, { recursive: true });
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=test@example.com', ...args], { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  for (const d of [app, other]) git(d, 'init', '-q', '-b', 'main');
  writeFileSync(join(app, 'package.json'), '{"name":"demo","private":true,"scripts":{"test":"node --version","typecheck":"node --version"}}\n');
  writeFileSync(join(app, 'src/index.ts'), 'export const x = 1;\n');
  const run = (cwd, args, input, more = {}) => spawnSync(process.execPath, [bin, ...args], { cwd, env: { ...env, ...more }, encoding: 'utf8', windowsHide: true, input });
  const ok = (cwd, ...args) => { const r = run(cwd, args); assert.equal(r.status, 0, r.stderr + r.stdout); return r.stdout; };
  const commit = (cwd = app) => { git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'x'); };
  const tool = (cwd, command, at = cwd) => run(at, ['stop-points', '--everywhere', '--tool'], JSON.stringify({ session_id: 's', cwd, tool_input: { command } }));
  const edit = (cwd, file) => run(cwd, ['stop-points', '--everywhere', '--edit'], JSON.stringify({ session_id: 's', cwd, tool_input: { file_path: file } }));
  const claude = join(home, '.claude/settings.json');
  return { dir, home, env, app, other, git, run, ok, commit, tool, edit, claude };
}

test('what you took off this computer is remembered, and what the program takes along when it goes is not', t => {
  const { home, dir, run, ok } = computer(t);
  const off = join(home, '.cairvio/stop-points-off.json');
  ok(dir, 'computer', '--agents', 'claude,codex');
  ok(dir, 'computer', '--agents', 'claude', '--remove', '--dry-run');
  ok(dir, 'computer', '--agents', 'codex', '--remove', '--leaving');
  assert.equal(existsSync(off), false);
  assert.notEqual(run(dir, ['computer', '--agents', 'claude', '--leaving']).status, 0, 'it never stands for --remove, which only the owner may run');
  ok(dir, 'computer', '--agents', 'claude,codex', '--remove');
  assert.deepEqual(json(off), ['claude', 'codex']);
  ok(dir, 'computer', '--agents', 'codex', '--remove', '--leaving');
  ok(dir, 'computer', '--agents', 'claude');
  assert.deepEqual(json(off), ['codex'], 'putting them back is the way to have them again');
  ok(dir, 'computer', '--agents', 'codex');
  assert.equal(existsSync(off), false);
});

test('the computer gets stop points and shortcuts for each agent, keeps what is yours, and gives it all back', t => {
  const { home, dir, run, ok, claude } = computer(t);
  mkdirSync(join(home, '.claude'), { recursive: true });
  const mine = { model: 'opus', hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'my-own-check' }] }] } };
  writeFileSync(claude, JSON.stringify(mine, null, 2));
  mkdirSync(join(home, '.agents/skills/work'), { recursive: true });
  writeFileSync(join(home, '.agents/skills/work/SKILL.md'), 'my own work skill\n');

  assert.equal(run(dir, ['computer', '--check', '--agents', 'claude']).status, 1);
  ok(dir, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi', '--dry-run');
  assert.deepEqual(json(claude), mine, 'a preview writes nothing');

  ok(dir, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi');
  ok(dir, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi', '--check');
  const now = json(claude);
  assert.equal(now.model, 'opus');
  assert.equal(now.hooks.PreToolUse[0].hooks[0].command, 'my-own-check');
  assert.ok(now.hooks.PreToolUse.some(g => g.hooks[0].command === 'cairvio stop-points --everywhere --tool || exit 2'));
  assert.match(readFileSync(join(home, '.config/opencode/plugins/cairvio-stop-points.js'), 'utf8'), /'--everywhere', flag/);
  assert.match(readFileSync(join(home, '.pi/agent/extensions/cairvio-stop-points.js'), 'utf8'), /'--everywhere', flag/);
  assert.equal(readFileSync(join(home, '.agents/skills/work/SKILL.md'), 'utf8'), 'my own work skill\n');
  assert.ok(existsSync(join(home, '.agents/skills/build/SKILL.md')));
  const again = JSON.parse(ok(dir, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi', '--json'));
  assert.deepEqual([again.changed, again.skills], [[], 0], 'a second time changes nothing');

  ok(dir, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi', '--remove');
  assert.deepEqual(json(claude), mine);
  assert.equal(existsSync(join(home, '.codex/hooks.json')), false);
  assert.equal(existsSync(join(home, '.config/opencode/plugins/cairvio-stop-points.js')), false);
  assert.equal(existsSync(join(home, '.gemini/config/hooks.json')), false);
  assert.equal(existsSync(join(home, '.pi/agent/extensions/cairvio-stop-points.js')), false);
  assert.equal(existsSync(join(home, '.claude/skills/build')), false);
  assert.equal(readFileSync(join(home, '.agents/skills/work/SKILL.md'), 'utf8'), 'my own work skill\n');
});

test('a settings file that cannot be read stops it before anything is written', t => {
  const { home, dir, run, claude } = computer(t);
  mkdirSync(join(home, '.claude'), { recursive: true });
  writeFileSync(claude, '{ "model": ');
  const r = run(dir, ['computer', '--agents', 'codex,claude']);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not valid JSON/);
  assert.equal(existsSync(join(home, '.codex/hooks.json')), false);
  assert.equal(readFileSync(claude, 'utf8'), '{ "model": ');
});

test('hooks on the computer hold a Cairvio project and leave every other folder alone', t => {
  const { dir, app, other, ok, commit, tool, edit, run } = computer(t);
  ok(app, 'init', '--agents', 'claude');
  commit();
  assert.equal(tool(app, 'git commit -m x').status, 2);
  assert.match(tool(app, 'git commit -m x').stderr, /waits for the owner/);
  assert.equal(tool(app, 'git status').status, 0);
  assert.equal(edit(app, join(app, 'src/index.ts')).status, 2, 'code in the main folder');
  for (const folder of [other, dir]) {
    const r = tool(folder, 'git commit -m x');
    assert.deepEqual([r.status, r.stdout, r.stderr], [0, '', '']);
  }
  assert.equal(edit(other, join(other, 'a.ts')).status, 0);
  assert.equal(edit(other, join(app, '.cairvio/levels.json')).status, 2, 'written from outside the project');
  assert.equal(edit(other, '../app/src/index.ts').status, 2);
  assert.equal(run(other, ['stop-points', '--everywhere', '--tool'], 'not json').status, 2);
});

test('taking cairvio.json away does not open the project', t => {
  const { app, ok, commit, tool } = computer(t);
  ok(app, 'init', '--agents', 'claude');
  commit();
  rmSync(join(app, 'cairvio.json'));
  const r = tool(app, 'git commit -m x');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /cairvio\.json was removed/);
});

test('a project that keeps its stop points on the computer loses its own copies, and checks the computer instead', t => {
  const { home, app, run, ok, commit, claude } = computer(t);
  ok(app, 'init', '--agents', 'claude,codex,opencode,antigravity,pi', '--typecheck', 'npm run typecheck');
  const own = json(join(app, '.claude/settings.json'));
  writeFileSync(join(app, '.claude/settings.json'), JSON.stringify({ ...own, permissions: { deny: ['Bash(rm:*)'] } }));
  const doc = json(join(app, 'cairvio.json'));
  writeFileSync(join(app, 'cairvio.json'), JSON.stringify({ ...doc, agentFiles: 'computer' }, null, 2));
  const early = run(app, ['sync']);
  assert.equal(early.status, 1);
  assert.match(early.stderr, /claude has no stop points on this computer/);
  assert.ok(existsSync(join(app, '.codex/hooks.json')), 'nothing is taken out while the computer has none');
  ok(app, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi', '--no-skills');
  ok(app, 'sync');
  assert.deepEqual(json(join(app, '.claude/settings.json')), { permissions: { deny: ['Bash(rm:*)'] } });
  assert.equal(existsSync(join(app, '.codex')), false);
  assert.equal(existsSync(join(app, '.opencode')), false);
  assert.equal(existsSync(join(app, '.pi')), false);
  assert.match(readFileSync(join(app, 'AGENTS.md'), 'utf8'), /cairvio:rules/);
  commit();
  ok(app, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi', '--remove');

  const without = run(app, ['sync', '--check']);
  assert.equal(without.status, 1);
  assert.match(without.stderr, /claude has no stop points on this computer/);
  assert.equal(run(app, ['harness', '--check']).status, 1);
  assert.equal(run(app, ['sync', '--check'], undefined, { CI: 'true' }).status, 0, 'GitHub has no agents to look at');

  ok(app, 'computer', '--agents', 'claude,codex,opencode,antigravity,pi', '--no-skills');
  ok(app, 'sync', '--check');
  ok(app, 'harness', '--check');
  ok(app, 'doctor');
  ok(app, 'work', 'first-thing');

  writeFileSync(claude, JSON.stringify({ ...json(claude), disableAllHooks: true }));
  assert.match(run(app, ['sync', '--check']).stderr, /switched off/);
  assert.equal(run(app, ['computer', '--agents', 'claude', '--no-skills']).status, 1, 'it says so instead of calling it done');
  assert.ok(existsSync(join(home, '.codex/hooks.json')));
});

test('a new project can start without agent files, once the computer has the stop points', t => {
  const { app, run, ok } = computer(t);
  const early = run(app, ['init', '--agents', 'claude', '--agent-files', 'computer']);
  assert.equal(early.status, 1);
  assert.equal(existsSync(join(app, 'cairvio.json')), false);
  ok(app, 'computer', '--agents', 'claude', '--no-skills');
  ok(app, 'init', '--agents', 'claude', '--agent-files', 'computer');
  assert.equal(json(join(app, 'cairvio.json')).agentFiles, 'computer');
  assert.equal(existsSync(join(app, '.claude')), false);
  ok(app, 'sync', '--check');
  assert.equal(run(app, ['config', 'show', '--scope', 'project']).status, 0);
});

test('no corner of a project lets an agent past its stop points', t => {
  const { dir, app, other, ok, commit, tool, edit, run } = computer(t);
  ok(app, 'init', '--agents', 'claude,codex');
  commit();
  const demo = join(app, 'examples/demo');
  mkdirSync(demo, { recursive: true });
  writeFileSync(join(demo, 'cairvio.json'), '{}');
  assert.equal(tool(demo, 'git commit -m x').status, 2, 'a cairvio.json of its own in a subfolder');
  assert.equal(edit(demo, 'a.ts').status, 2);
  assert.equal(edit(join(app, '.git'), 'workflow-said.json').status, 2);
  assert.equal(edit(other, join(app, '.git/workflow-said.json')).status, 2);
  assert.equal(tool(join(app, '.git'), 'git --work-tree=.. commit -m x').status, 2);
  for (const command of [`git -C ${app} commit -m x`, `cd ${app} && git commit -m x`, `cd "${app}"; git push`, `cd ${dir} && cd app && git commit -m x`, `Set-Location ${app}; git commit -m x`, `Set-Location -LiteralPath "${app}"; git push`, `if ($true) {sl ${app}; git push}`, `Push-Location ${app}; git push`, `Set-Location -Path:${app}; git push`, `Set-Location -PassThru -Path "${app}"; git push`, `Push-Location -StackName s ${app}; git push`, `Set-Location \`\n ${app}; git push`]) {
    const r = tool(other, command);
    assert.equal(r.status, 2, command);
    assert.match(r.stderr, /from a session in that folder/);
  }
  assert.equal(tool(other, `git -C ${app} status`).status, 0);
  const patch = file => run(other, ['stop-points', '--everywhere', '--codex'], JSON.stringify({ session_id: 's', cwd: other, tool_name: 'apply_patch', tool_input: { command: `*** Begin Patch\n*** Update File: ${file}\n*** End Patch` } })).status;
  assert.equal(patch('../app/src/index.ts'), 2);
  assert.equal(patch('mine.ts'), 0);
});

test('an agent whose shell stands outside git for a moment is heard and judged as in its project', t => {
  const { app, dir, run, ok, commit } = computer(t);
  ok(app, 'init');
  commit();
  const away = join(dir, 'notes', 'have-1');
  mkdirSync(away, { recursive: true });
  const asks = (mode, more, env = { CLAUDE_PROJECT_DIR: app }, at = away) => run(at, ['stop-points', mode], JSON.stringify({ session_id: 's', cwd: at, ...more }), env);
  const tool = (command, ...rest) => asks('--tool', { tool_input: { command } }, ...rest);
  assert.equal(tool('ls -la').status, 0, tool('ls -la').stderr);
  assert.equal(asks('--edit', { tool_input: { file_path: join(app, 'src/index.ts') } }).status, asks('--edit', { tool_input: { file_path: join(app, 'src/index.ts') } }, undefined, app).status);
  for (const command of ['git commit -m x', `cd "${app}" && git push`, `cd "${app}" && rm .claude/settings.json`, `rm "${app}/.claude/settings.json"`, '../../app/.claude; cairvio eject']) assert.equal(tool(command).status, 2, command);
  assert.equal(tool('rm ../../app/.claude/settings.json').status, 2);
  assert.equal(asks('--edit', { tool_input: { file_path: '../../app/.claude/settings.json' } }).status, 2);
  // a name that would end the quotes hides nothing: C:\ on Windows, any folder with such a sign elsewhere
  if (process.platform !== 'win32') for (const name of ['odd\\', 'odd"', 'odd$x']) {
    const odd = join(dir, 'notes', name);
    mkdirSync(odd, { recursive: true });
    for (const command of ['rm -rf ../../app/.claude', 'cd ../../app/.claude && rm settings.json', 'cairvio signoff', `rm ${app}/.claude/settings.json`]) assert.equal(tool(command, undefined, odd).status, 2, `${name}: ${command}`);
    assert.equal(tool('ls', undefined, odd).status, name === 'odd\\' ? 2 : 0, name);
    // a sign like that and a single quote together can't be written safely
    const both = join(odd, "it's");
    mkdirSync(both);
    assert.equal(tool('ls', undefined, both).status, 2, both);
  }
  // a file of another project stays refused, and so does the folder of another session
  const next = join(dir, 'next');
  mkdirSync(join(next, '.claude'), { recursive: true });
  assert.equal(spawnSync('git', ['init', '-q', '-b', 'main', next]).status, 0);
  writeFileSync(join(next, 'cairvio.json'), readFileSync(join(app, 'cairvio.json'), 'utf8'));
  for (const file of ['.claude/settings.json', '.cairvio/levels.json']) assert.equal(asks('--edit', { tool_input: { file_path: join(next, file) } }).status, 2, file);
  const [one, two] = ['one', 'two'].map(n => { const at = join(dir, `app-${n}`); assert.equal(spawnSync('git', ['-C', app, 'worktree', 'add', '-q', '-b', n, at]).status, 0); return at; });
  const inOne = file => asks('--edit', { tool_input: { file_path: file } }, { CLAUDE_PROJECT_DIR: one }).status;
  assert.deepEqual([inOne(join(one, 'src/index.ts')), inOne(join(two, 'src/index.ts')), inOne(join(two, '.claude/settings.json'))], [0, 2, 2]);
  const root = process.platform === 'win32' ? dir.slice(0, 3) : '/';
  assert.equal(tool('cairvio signoff', undefined, root).status, 2);
  assert.equal(tool(`rm -rf "${app}/.claude"`, undefined, root).status, 2);
  assert.equal(tool('ls', undefined, root).status, 0);
  // what the owner says there counts in the project
  const commits = () => run(app, ['stop-points', '--tool'], JSON.stringify({ session_id: 's', cwd: app, tool_input: { command: 'git commit -m x' } }));
  assert.equal(commits().status, 2);
  assert.equal(asks('--prompt', { prompt: 'done' }).status, 0);
  assert.equal(commits().status, 0, commits().stderr);
  assert.match(tool('git commit -m x').stderr, /Go there first/);
  // the hooks of the computer hear it there too
  assert.equal(run(away, ['stop-points', '--everywhere', '--prompt'], JSON.stringify({ session_id: 'e', cwd: away, prompt: 'done' }), { CLAUDE_PROJECT_DIR: app }).status, 0);
  assert.equal(run(app, ['stop-points', '--tool'], JSON.stringify({ session_id: 'e', cwd: app, tool_input: { command: 'git commit -m x' } })).status, 0);
  // without a project to judge it in, it is refused as before
  for (const env of [{ CLAUDE_PROJECT_DIR: '' }, { CLAUDE_PROJECT_DIR: dir }, { CLAUDE_PROJECT_DIR: join(dir, 'gone') }]) assert.notEqual(tool('ls', env).status, 0);
});

test('a linked settings file stays a link and stays private', { skip: process.platform === 'win32' }, t => {
  const { home, dir, ok, claude } = computer(t);
  mkdirSync(join(home, '.claude'), { recursive: true });
  const real = join(dir, 'dotfiles.json');
  writeFileSync(real, '{"env":{"KEY":"secret"}}', { mode: 0o600 });
  symlinkSync(real, claude);
  ok(dir, 'computer', '--agents', 'claude', '--no-skills');
  assert.ok(lstatSync(claude).isSymbolicLink());
  assert.equal(statSync(real).mode & 0o777, 0o600);
  assert.ok(json(real).hooks);
});

test('shortcuts go where the agent was told to keep its settings, and --no-skills leaves them there', t => {
  const { dir, run } = computer(t);
  const env = { CLAUDE_CONFIG_DIR: join(dir, 'cc'), XDG_CONFIG_HOME: join(dir, 'xdg') };
  const go = (...more) => assert.equal(run(dir, ['computer', '--agents', 'claude,opencode', ...more], undefined, env).status, 0);
  go();
  const shortcuts = [join(dir, 'cc/skills/build/SKILL.md'), join(dir, 'xdg/opencode/commands/build.md')];
  assert.ok(shortcuts.every(f => existsSync(f)));
  go('--remove', '--no-skills');
  assert.ok(shortcuts.every(f => existsSync(f)));
  assert.equal(existsSync(join(dir, 'cc/settings.json')), false, 'the file held nothing but the stop points');
});

test('taking one agent away keeps the shortcuts another one reads from the same folder', t => {
  const { home, dir, ok } = computer(t);
  const shortcut = join(home, '.agents/skills/build/SKILL.md');
  ok(dir, 'computer', '--agents', 'codex,pi');
  ok(dir, 'computer', '--agents', 'pi', '--remove');
  assert.ok(existsSync(shortcut));
  ok(dir, 'computer', '--agents', 'codex', '--remove');
  assert.equal(existsSync(shortcut), false);
});

test('the check sees that Pi is told to leave its stop points out', t => {
  const { home, dir, ok, run } = computer(t);
  const agents = ['--agents', 'pi', '--no-skills'];
  ok(dir, 'computer', ...agents);
  const file = join(home, '.pi/agent/settings.json');
  writeFileSync(file, '{"extensions":["my-own.js","!extensions/old-*.js","!**/*.ts"]}');
  ok(dir, 'computer', '--check', ...agents);
  writeFileSync(file, '{"extensions":["-extensions/cairvio-stop-points.js"]}');
  const r = run(dir, ['computer', '--check', ...agents]);
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /told to leave/);
  for (const glob of ['!**/*.js', '-extensions/cairvio-*', '!**']) {
    writeFileSync(file, JSON.stringify({ extensions: [glob] }));
    assert.equal(run(dir, ['computer', '--check', ...agents]).status, 1, glob);
  }
});

test('a stop point asks git the same thing only once, because it runs before every step of an agent', t => {
  const { dir, app, other, ok, commit, run } = computer(t);
  ok(app, 'init', '--agents', 'claude');
  commit();
  const asked = (cwd, mode, tool_input) => {
    const trace = join(dir, 'git-trace');
    rmSync(trace, { force: true });
    run(cwd, ['stop-points', '--everywhere', mode], JSON.stringify({ session_id: 's', cwd, tool_input }), { GIT_TRACE2_EVENT: trace });
    const calls = existsSync(trace) ? readFileSync(trace, 'utf8').split('\n').filter(l => l.includes('"event":"start"')).map(l => JSON.parse(l).argv.join(' ')) : [];
    // by question, because a git wrapper on the computer can start git a few times more by itself
    return ['rev-parse --show-toplevel', '--git-common-dir', 'worktree list'].map(q => calls.filter(c => c.includes(q)).length);
  };
  assert.deepEqual(asked(app, '--tool', { command: 'git status' }), [1, 1, 1]);
  assert.deepEqual(asked(app, '--edit', { file_path: join(app, 'README.md') }), [1, 1, 1]);
  assert.deepEqual(asked(other, '--tool', { command: 'npm test' }), [0, 0, 0]);
});

test('Antigravity keeps its stop points on the computer beside your own hooks', t => {
  const { home, dir, app, run, ok, commit } = computer(t);
  const file = join(home, '.gemini/config/hooks.json');
  mkdirSync(join(home, '.gemini/config'), { recursive: true });
  const own = { type: 'command', command: 'my-own-check' };
  const mine = { lint: { PostToolUse: [{ matcher: 'edit_file', hooks: [own] }] }, 'stop-points': { PreInvocation: [{ command: 'my-own-prompt' }], PreToolUse: [{ matcher: 'run_command', hooks: [own] }] } };
  writeFileSync(file, JSON.stringify(mine));
  const agents = ['--agents', 'antigravity', '--no-skills'];
  assert.equal(run(dir, ['computer', '--check', ...agents]).status, 1);
  ok(dir, 'computer', ...agents);
  ok(dir, 'computer', '--check', ...agents);
  const text = readFileSync(file, 'utf8');
  ok(dir, 'computer', ...agents);
  assert.equal(readFileSync(file, 'utf8'), text, 'a second time changes nothing');

  ok(app, 'init', '--agents', 'antigravity', '--agent-files', 'computer', '--typecheck', 'npm run typecheck');
  assert.equal(existsSync(join(app, '.agents/hooks.json')), false);
  commit();
  ok(app, 'sync', '--check');
  ok(app, 'doctor');

  const off = json(file);
  off['stop-points'].enabled = false;
  writeFileSync(file, JSON.stringify(off));
  const r = run(dir, ['computer', ...agents]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /switched off/);
  delete off['stop-points'].enabled;
  writeFileSync(file, JSON.stringify(off));

  ok(dir, 'computer', '--remove', ...agents);
  assert.deepEqual(json(file), mine);
});

test('Antigravity always gets an answer: allow outside a project, and the same stop points as the others in one', t => {
  const { home, dir, app, other, run, ok, commit } = computer(t);
  ok(app, 'init', '--agents', 'antigravity');
  commit();
  const ask = (mode, event, at = home) => {
    const r = run(at, ['stop-points', '--everywhere', mode], JSON.stringify({ conversationId: 'c', rootConversationId: 'c', ...event }));
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const shell = (event, CommandLine, more) => ask('--agy-tool', { ...event, toolCall: { name: 'run_command', args: { CommandLine, ...more } } });
  const edit = (event, args) => ask('--agy-edit', { ...event, toolCall: { name: 'edit_file', args } });
  const outside = { cwd: other, workspacePaths: [other] }, inside = { cwd: app, workspacePaths: [app] };

  assert.deepEqual(shell(outside, 'git commit -m x'), { decision: 'allow' });
  assert.deepEqual(edit(outside, { Path: 'mine.ts' }), { decision: 'allow' });
  assert.deepEqual(ask('--agy-prompt', { ...outside, invocationNum: 0, lastUserInput: 'done' }), {});
  assert.deepEqual(shell({ cwd: '', workspacePaths: [] }, 'git commit -m x'), { decision: 'allow' });

  // it reaches into the project from outside
  for (const [command, more] of [[`git -C ${app} commit -m x`], [`cd ${app} && git push`], ['git commit -m x', { Cwd: app }], ['git commit -m x', { Cwd: '../app' }]]) {
    const r = shell(outside, command, more);
    assert.equal(r.decision, 'deny', command);
    assert.match(r.reason, /from a session in that folder/);
  }
  for (const key of ['Path', 'TargetFile', 'file_path', 'path']) assert.match(edit(outside, { [key]: '../app/src/index.ts' }).reason ?? '', /main folder/, key);

  // in the project, also when only the workspace names it
  for (const at of [inside, { cwd: '', workspacePaths: [app] }]) {
    assert.match(shell(at, 'git commit -m x').reason, /waits for the owner/);
    assert.match(edit(at, { Path: 'src/index.ts' }).reason, /main folder/);
    assert.deepEqual(edit(at, { Path: 'notes.md' }), { decision: 'allow' });
  }
  assert.equal(shell(inside, 'rm hooks.json', { Cwd: '.agents' }).decision, 'deny', 'the folder it runs in counts');
  assert.deepEqual(ask('--agy-prompt', { ...inside, invocationNum: 0, lastUserInput: 'done' }), {});
  assert.deepEqual(shell(inside, 'git commit -m x', { Cwd: 'src' }), { decision: 'allow' });
  assert.match(shell(inside, 'git push').reason, /push waits/);
});

test('the command Antigravity runs for the whole computer refuses a step when cairvio fails or is gone', t => {
  const { home, dir, other, ok } = computer(t);
  ok(dir, 'computer', '--agents', 'antigravity', '--no-skills');
  const groups = json(join(home, '.gemini/config/hooks.json'))['stop-points'].PreToolUse;
  assert.equal(groups.length, 2);
  for (const { hooks: [{ command }] } of groups) {
    assert.match(command, /^cairvio stop-points --everywhere --agy-/);
    for (const call of ['no-such-cairvio', `"${process.execPath}" "${bin}"`]) {
      const r = spawnSync(command.replace(/^cairvio/, call), { cwd: other, input: 'not json', encoding: 'utf8', shell: true });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(JSON.parse(r.stdout).decision, 'deny');
    }
  }
});

test('a commit message that looks like a patch does not hide which project it goes to', t => {
  const { app, other, ok, commit, tool } = computer(t);
  ok(app, 'init', '--agents', 'claude');
  commit();
  assert.equal(tool(other, `git -C ${app} commit -m 'x\n*** Update File: mine.ts\n'`).status, 2);
});

test("in a project whose version isn't installed, what you say is noted and reaches the agent, which hears why its steps are refused", t => {
  const { app, ok, commit, run } = computer(t);
  ok(app, 'init', '--agents', 'claude,codex');
  commit();
  const config = join(app, 'cairvio.json');
  const good = readFileSync(config, 'utf8');
  const missing = JSON.stringify({ ...JSON.parse(good), version: '9.9.9' });
  for (const flags of [['--everywhere'], []]) {
    const hook = (mode, more) => run(app, ['stop-points', ...flags, mode], JSON.stringify({ session_id: 's', cwd: app, ...more }));
    const ways = {
      claude: [prompt => hook('--prompt', { prompt }), command => hook('--tool', { tool_input: { command } })],
      codex: [prompt => hook('--codex', { hook_event_name: 'UserPromptSubmit', prompt }), command => hook('--codex', { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } })],
    };
    for (const [say, step] of Object.values(ways)) {
      writeFileSync(config, good);
      assert.deepEqual([say('done').status, say('done').stdout], [0, '']);
      assert.equal(step('git commit -m x').status, 0);
      writeFileSync(config, missing);
      const r = say('wait');
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /refuses your steps.*9\.9\.9/);
      assert.equal(step('git status').status, 2);
      assert.equal(hook('--edit', { tool_input: { file_path: 'a.ts' } }).status, 2);
      writeFileSync(config, good);
      assert.equal(step('git commit -m x').status, 2, 'the "wait" took back the "done"');
    }
  }
});

test('a Cairvio on the path that does not know the hooks keeps them off when it stands first, and is named when it stands later', t => {
  const { home, dir, env, run, claude } = computer(t);
  const noProgram = join(dir, 'code'), old = join(dir, 'npm'), now = join(dir, 'now'), early = join(dir, 'early');
  // a folder of that name is no program, and what stands behind a relative path differs from place to place
  for (const name of ['cairvio', 'cairvio.cmd']) mkdirSync(join(noProgram, name), { recursive: true });
  const put = (folder, script) => {
    mkdirSync(folder);
    writeFileSync(join(folder, 'cairvio'), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
    writeFileSync(join(folder, 'cairvio.cmd'), `@"${process.execPath}" "${script}" %*\r\n`);
  };
  const script = (name, code) => { writeFileSync(join(dir, name), code); return join(dir, name); };
  put(now, bin);
  put(old, script('old.cjs', "if (process.argv.includes('--everywhere')) { console.error('Unsupported prototype arguments'); process.exit(2); }"));
  put(early, script('early.cjs', '')); // knows the hooks, but gives Antigravity no answer
  const key = Object.keys(env).find(k => k.toUpperCase() === 'PATH');
  const go = (folders, agents, ...more) => run(dir, ['computer', '--agents', agents, '--no-skills', ...more], undefined, { [key]: [noProgram, './npm', ...folders, env[key]].join(delimiter) });

  const r = go([old, now], 'claude,codex');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Another Cairvio stands first/);
  assert.ok(r.stderr.includes(old));
  assert.equal(go([old, now], 'claude', '--dry-run').status, 1);
  assert.equal(go([early], 'antigravity').status, 1);
  assert.equal(existsSync(claude) || existsSync(join(home, '.codex/hooks.json')) || existsSync(join(home, '.gemini/config/hooks.json')), false);

  const quiet = go([now], 'claude,antigravity');
  assert.deepEqual([quiet.status, quiet.stderr], [0, '']);
  const later = go([now, old], 'claude,antigravity');
  assert.equal(later.status, 0);
  assert.ok(later.stderr.startsWith('Note: ') && later.stderr.includes(old));
  assert.equal(go([now, old], 'claude', '--check').status, 0);
  assert.equal(go([old, now], 'claude', '--check').status, 1);
  assert.equal(go([old, now], 'claude,antigravity', '--remove').status, 0, 'taking them off always works');
});
