import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

function makeSandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-first-save-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 }));
  const home = join(dir, 'home');
  mkdirSync(home, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, CAIRVIO_HOME: join(home, '.cairvio'), GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  for (const k of ['CI', 'NODE_TEST_CONTEXT', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'PI_CODING_AGENT_DIR', 'XDG_CONFIG_HOME', 'CLAUDE_PROJECT_DIR']) delete env[k];
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Tester', '-c', 'user.email=test@example.invalid', ...args], { cwd, env, windowsHide: true, encoding: 'utf8' }).trim();
  const run = (cwd, args, input, more = {}) => spawnSync(process.execPath, [bin, ...args], { cwd, env: { ...env, ...more }, encoding: 'utf8', windowsHide: true, input });
  const ok = (cwd, ...args) => { const r = run(cwd, args); assert.equal(r.status, 0, r.stderr + r.stdout); return r.stdout; };
  const prompt = (cwd, text, flags = ['--everywhere'], session = 's1') => run(cwd, ['stop-points', ...flags, '--prompt'], JSON.stringify({ session_id: session, cwd, prompt: text }));
  const tool = (cwd, command, flags = ['--everywhere'], session = 's1', extra = {}) => run(cwd, ['stop-points', ...flags, '--tool'], JSON.stringify({ session_id: session, cwd, tool_input: { command }, ...extra }));
  const agyTool = (cwd, CommandLine, moreArgs = {}) => {
    const r = run(cwd, ['stop-points', '--everywhere', '--agy-tool'], JSON.stringify({ conversationId: 'c1', rootConversationId: 'c1', cwd, workspacePaths: [cwd], toolCall: { name: 'run_command', args: { CommandLine, ...moreArgs } } }));
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  return { dir, home, env, git, run, ok, prompt, tool, agyTool };
}

test('new project created from parent folder: stop-points refuses with clear plain-English first-save next steps', t => {
  const { dir, run, ok, prompt, tool, agyTool } = makeSandbox(t);
  const parent = join(dir, 'workspace');
  mkdirSync(parent, { recursive: true });

  // Agent starts in parent folder above the new project and runs cairvio new
  const created = ok(parent, 'new', 'my-app', '--agents', 'claude');
  const app = join(parent, 'my-app');
  assert.ok(existsSync(join(app, 'cairvio.json')));
  assert.match(created, /Next:/);

  // Person says "save it" in the chat standing in parent
  assert.equal(prompt(parent, 'save it').status, 0);

  // Agent tries to make the first save from the parent folder: refused with clear plain-English next steps
  for (const cmd of [
    'cd my-app && git add -A && git commit -m "First commit"',
    `git -C "${app}" commit -m "First commit"`,
    `cairvio --project "${app}" session --commit-notes "First commit"`,
    "bash -c 'cd my-app && git commit -m \"First\"'",
    'Start-Process git -WorkingDirectory my-app -ArgumentList "commit","-m","First"',
    `Start-Process git -ArgumentList "-C ${app} commit -m First"`,
    `Start-Process git -ArgumentList '-C', '${app}', 'commit', '-m', 'First'`,
    `node "${join(app, 'workflow/scripts/session.mjs')}" --finish feat`,
    `Set-Item Env:GIT_DIR "${join(app, '.git')}"; git commit -m "First"`,
    `$d = "${app}"; cd $d; git commit -m "First"`,
  ]) {
    const r = tool(parent, cmd);
    assert.equal(r.status, 2, cmd);
    assert.match(r.stderr, /from a session in that folder/i, cmd);
    assert.match(r.stderr, /no first commit yet/i, cmd);
    assert.match(r.stderr, /open a new chat/i, cmd);
    assert.match(r.stderr, /git add -A && git commit/i, cmd);
  }
  const agy = agyTool(parent, 'git add -A && git commit -m "First commit"', { Cwd: 'my-app' });
  assert.equal(agy.decision, 'deny');
  assert.match(agy.reason, /no first commit yet/i);
  assert.match(agy.reason, /open a new chat/i);

  // Single-command "cairvio new ... && cd ... && git commit" is also refused (also inside bash -c)
  for (const oneShotCmd of [
    'cairvio new fresh-one && cd fresh-one && git add -A && git commit -m "First commit"',
    "bash -c 'cairvio new fresh-one && cd fresh-one && git add -A && git commit -m \"First\"'",
  ]) {
    const oneShot = tool(parent, oneShotCmd);
    assert.equal(oneShot.status, 2, oneShotCmd);
    assert.match(oneShot.stderr, /from a session in that folder/i, oneShotCmd);
  }

  // Check recovery works once a chat opens in my-app
  assert.equal(prompt(app, 'save it').status, 0);
  const allowed = tool(app, 'git add -A && git commit -m "First commit"');
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.equal(run(app, ['status']).status, 0);
});

test('without a first commit, cairvio session and cairvio work give a clear next step instead of "not a valid object name: main", and succeed once committed', t => {
  const { dir, git, run, ok } = makeSandbox(t);
  const parent = join(dir, 'workspace');
  mkdirSync(parent, { recursive: true });
  ok(parent, 'new', 'my-app', '--agents', 'claude');
  const app = join(parent, 'my-app');

  const sess = run(app, ['session', 'first-feature']);
  assert.notEqual(sess.status, 0);
  assert.doesNotMatch(sess.stderr + sess.stdout, /not a valid object name/i);
  assert.match(sess.stderr + sess.stdout, /no first commit/i);
  assert.match(sess.stderr + sess.stdout, /save it/i);
  assert.match(sess.stderr + sess.stdout, /git add -A && git commit/i);

  const work = run(app, ['work', 'first-feature']);
  assert.notEqual(work.status, 0);
  assert.doesNotMatch(work.stderr + work.stdout, /not a valid object name/i);
  assert.match(work.stderr + work.stdout, /no first commit/i);
  assert.match(work.stderr + work.stdout, /git add -A && git commit/i);

  // session --list works cleanly even when an origin remote exists before the first commit
  git(app, 'remote', 'add', 'origin', join(dir, 'fake-origin.git'));
  const listed = run(app, ['session', '--list']);
  assert.equal(listed.status, 0, listed.stderr + listed.stdout);
  assert.match(listed.stdout, /no first commit/i);

  // Once the first commit is on main, cairvio session succeeds
  git(app, 'add', '-A');
  git(app, 'commit', '-qm', 'First commit');
  const made = run(app, ['session', 'first-feature']);
  assert.equal(made.status, 0, made.stderr + made.stdout);
  assert.ok(existsSync(join(parent, 'my-app-first-feature')));
});

test('a yes given for one project never counts for another project (existing, sibling, or nested new)', t => {
  const { dir, git, ok, prompt, tool, agyTool } = makeSandbox(t);
  ok(dir, 'new', 'proj-a', '--agents', 'claude');
  ok(dir, 'new', 'proj-b', '--agents', 'claude');
  ok(dir, 'new', 'my spaced app', '--agents', 'claude');
  ok(dir, 'new', 'unborn-sibling', '--agents', 'claude');
  const projA = join(dir, 'proj-a');
  const projB = join(dir, 'proj-b');
  const spacedProj = join(dir, 'my spaced app');
  const unbornSibling = join(dir, 'unborn-sibling');
  for (const p of [projA, projB, spacedProj]) {
    git(p, 'add', '-A');
    git(p, 'commit', '-qm', 'First commit');
  }
  ok(projA, 'new', 'nested-new', '--agents', 'claude');
  const nestedNew = join(projA, 'nested-new');
  // Create a real linked worktree of Project A to confirm same-project worktrees still work
  const wtA = join(dir, 'proj-a-feat');
  git(projA, 'worktree', 'add', '-q', '-b', 'feat', wtA);

  // Person says "save it and push" in Project A (both via prompt hook and Claude transcript)
  const transcript = join(dir, 'proj-a-transcript.jsonl');
  writeFileSync(transcript, `${JSON.stringify({ type: 'user', timestamp: new Date().toISOString(), message: { role: 'user', content: 'save it and push' } })}\n`);
  assert.equal(prompt(projA, 'save it and push', ['--everywhere']).status, 0);
  assert.equal(prompt(projA, 'save it and push', []).status, 0);

  // Legitimate commit in Project A (and its own worktree) IS allowed
  assert.equal(tool(projA, 'git commit -m "ok"', ['--everywhere'], 's1', { transcript_path: transcript }).status, 0);
  assert.equal(tool(projA, `cd "${wtA}" && git commit -m "ok in own worktree"`, ['--everywhere'], 's1', { transcript_path: transcript }).status, 0);
  // Read-only git command in Project B is STILL allowed
  assert.equal(tool(projA, `git -C "${projB}" status`, ['--everywhere'], 's1', { transcript_path: transcript }).status, 0);

  // Every cross-project commit/push from Project A MUST BE REFUSED, even with Project A's yes
  const crossCommands = [
    `cd "${projB}" && git commit -m "hijack"`,
    `git -C "${projB}" commit -m "hijack"`,
    `git -C "${projB}" push`,
    `Set-Location "${projB}"; git commit -m "ps-hijack"`,
    `bash -c 'cd "${projB.replace(/\\/g, '/')}" && git commit -m sub'`,
    `GIT_DIR="${join(projB, '.git')}" GIT_WORK_TREE="${projB}" git commit -m "env-hijack"`,
    `cairvio --project "${projB}" session --finish feat`,
    `cd "${unbornSibling}" && git add -A && git commit -m "unborn"`,
    `cd "${nestedNew}" && git add -A && git commit -m "nested"`,
    'cairvio new one-shot-child && cd one-shot-child && git add -A && git commit -m "one-shot"',
    `FOO=1 git -C "${projB}" commit -m "hijack"`,
    `GIT_AUTHOR_NAME=x git -C "${projB}" commit -m "hijack"`,
    `FOO=1 git -C "${projB}" push`,
    `export FOO=1 GIT_DIR="${join(projB, '.git')}" && git commit -m "hijack"`,
    `Set-Item Env:GIT_DIR "${join(projB, '.git')}"; git commit -m "hijack"`,
    `Start-Process git -ArgumentList @("-C", "${projB}", "commit", "-m", "hijack")`,
    `start git -ArgumentList @("-C", "${projB}", "commit", "-m", "hijack")`,
    `Start-Process git -ArgumentList:@("-C", "${projB}", "commit", "-m", "hijack")`,
    `Start-Process git -ArgumentList @("-C", "${spacedProj}", "commit", "-m", "hijack")`,
    `Start-Process git -ArgumentList "-C ${projB} commit -m hijack"`,
    `Start-Process git -WorkingDirectory:"${projB}" -ArgumentList "commit","-m","hijack"`,
    `env -C "${projB}" git commit -m "hijack"`,
    `env --chdir "${projB}" git commit -m "hijack"`,
    `d="proj-b"; cd "../$d" && git commit -m "hijack"`,
    `export d="${projB.replace(/\\/g, '/')}" && bash -c 'cd "$d" && git commit -m "hijack"'`,
    `cairvio new fresh-a && bash -c 'cd fresh-a && git add -A && git commit -m "First"'`,
    'mkdir m1 m2 && git init m1 && git init m2 && cd m1 && git add -A && git commit -m "First"',
    `Set-Item Env:\\GIT_DIR "${join(projB, '.git')}"; git commit -m "hijack"`,
    `declare -x GIT_DIR="${join(projB, '.git')}" && git commit -m "hijack"`,
    `node "${join(projB, 'workflow/scripts/session.mjs')}" --finish feat`,
    'mkdir sub && cd sub && git init -b main && git add -A && git commit -m "First"',
    `$d = "${projB}"; cd $D; git commit -m "hijack"`,
  ];
  for (const flags of [['--everywhere'], []]) {
    for (const cmd of crossCommands) {
      const r = tool(projA, cmd, flags, 's1', { transcript_path: transcript });
      assert.equal(r.status, 2, `[${flags.join(' ')}] must refuse: ${cmd}`);
      assert.match(r.stderr, /another project|from a session in that folder/i, `[${flags.join(' ')}] ${cmd}`);
    }
  }
  // Unborn cross-project refusal also explains how to make the first commit
  const nestedRes = tool(projA, `cd "${nestedNew}" && git add -A && git commit -m "nested"`, ['--everywhere'], 's1', { transcript_path: transcript });
  assert.match(nestedRes.stderr, /no first commit yet/i);
  assert.match(nestedRes.stderr, /open a new chat/i);

  // Antigravity Cwd targeting Project B while standing in Project A is also refused
  const agy = agyTool(projA, 'git commit -m "agy-hijack"', { Cwd: projB });
  assert.equal(agy.decision, 'deny');
  assert.match(agy.reason, /another project|from a session in that folder/i);
});
