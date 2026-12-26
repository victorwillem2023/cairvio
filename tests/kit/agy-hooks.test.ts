// The Antigravity hooks npm run harness writes (.agents/hooks.json, AGY_HOOKS): runs the exact hook commands from .agents/
// (matching Antigravity's cwd contract) with Antigravity's camelCase stdin payloads against the real stop-points.mjs in a
// throwaway repository, verifying exit code 0 and strict JSON stdout (a tool call always gets a decision: "allow", or "deny" with a reason).
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { AGY_HOOKS } from '../../payload/workflow/tools/lib/harness.mjs';

const dir = mkdtempSync(join(tmpdir(), 'agy-hooks-'));
const wtDir = mkdtempSync(join(tmpdir(), 'agy-hooks-wt-'));
rmSync(wtDir, { recursive: true, force: true });
after(() => {
  rmSync(wtDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const hooks = JSON.parse(AGY_HOOKS)['stop-points'];
const promptCmd: string = hooks.PreInvocation[0].command;
const toolCmd: string = hooks.PreToolUse[0].hooks[0].command;
const editCmd: string = hooks.PreToolUse[1].hooks[0].command;

function setupRepo() {
  execFileSync('git', ['init', '-q'], { cwd: dir });
  mkdirSync(join(dir, 'workflow', 'scripts'), { recursive: true });
  const wf = existsSync(resolve(import.meta.dirname, '..', 'scripts'))
    ? resolve(import.meta.dirname, '..')
    : resolve(import.meta.dirname, '../../payload/workflow');
  for (const f of ['stop-points.mjs', 'owner-words.mjs', 'stop-shell.mjs', 'stop-files.mjs', 'shell-words.mjs', 'push-target.mjs', 'notes.mjs', 'save-scope.mjs', 'first-save.mjs']) copyFileSync(resolve(wf, 'scripts', f), join(dir, 'workflow', 'scripts', f));
  // presence of session.mjs turns on main-folder code edit protection
  writeFileSync(join(dir, 'workflow', 'scripts', 'session.mjs'), '// stub\n');
  mkdirSync(join(dir, 'workflow', 'tools', 'lib'), { recursive: true });
  copyFileSync(resolve(wf, 'tools/lib/nowindow.mjs'), join(dir, 'workflow', 'tools', 'lib', 'nowindow.mjs'));
  mkdirSync(join(dir, '.agents'), { recursive: true });
  writeFileSync(join(dir, '.agents', 'hooks.json'), AGY_HOOKS);
  // make an initial commit and a sibling session worktree so worktree owner-file checks are tested for real
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'init'], { cwd: dir });
  execFileSync('git', ['worktree', 'add', '-q', '-b', 'feat', wtDir], { cwd: dir });
}

setupRepo();

function runHook(command: string, payload: Record<string, unknown>) {
  // Antigravity runs hook commands via shell with cwd set to the directory containing hooks.json (.agents/)
  const r = spawnSync(command, { cwd: join(dir, '.agents'), input: JSON.stringify(payload), encoding: 'utf8', shell: true });
  assert.equal(r.status, 0, `Antigravity hooks must exit 0 (non-zero fails open): stderr=${r.stderr}`);
  return JSON.parse(r.stdout.trim()) as { decision?: string; reason?: string };
}

const prompt = (lastUserInput: string, conversationId = 'c1', invocationNum = 0) =>
  runHook(promptCmd, { conversationId, cwd: dir, hookEventName: 'PreInvocation', invocationNum, lastUserInput });

const runCmd = (CommandLine: string, conversationId = 'c1', transcriptPath?: string) =>
  runHook(toolCmd, {
    conversationId,
    cwd: dir,
    hookEventName: 'PreToolUse',
    ...(transcriptPath ? { transcriptPath } : {}),
    toolCall: { id: 't1', name: 'run_command', args: { CommandLine } },
  });

const edit = (Path: string, name = 'edit_file', argKey = 'Path', cwd = dir) =>
  runHook(editCmd, {
    conversationId: 'c1',
    cwd,
    hookEventName: 'PreToolUse',
    toolCall: { id: 't2', name, args: { [argKey]: Path } },
  });

describe('Antigravity stop-point hooks (.agents/hooks.json)', () => {
  it('refuses commit until owner says done, push until owner says push, and isolates conversations', () => {
    const blocked = runCmd('git commit -m x', 'c1');
    assert.equal(blocked.decision, 'deny');
    assert.match(blocked.reason ?? '', /Stop point: this commit waits for the owner/);

    // invocationNum > 0 (follow-up model calls in a turn) is ignored and returns {}
    assert.deepEqual(prompt('done', 'c1', 1), {});
    assert.equal(runCmd('git commit -m x', 'c1').decision, 'deny');

    assert.deepEqual(prompt('looks good, done', 'c1', 0), {});
    assert.deepEqual(runCmd('git commit -m x', 'c1'), { decision: 'allow' });
    assert.equal(runCmd('git commit -m x', 'c2').decision, 'deny', "one chat's done is not another's");

    assert.equal(runCmd('git push', 'c1').decision, 'deny');
    assert.deepEqual(prompt('push it', 'c1', 0), {});
    assert.deepEqual(runCmd('git push', 'c1'), { decision: 'allow' });
  });

  it('refuses the step when the script is missing, because Antigravity ignores a hook that fails', () => {
    const empty = mkdtempSync(join(tmpdir(), 'agy-hooks-gone-'));
    after(() => rmSync(empty, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
    for (const command of [toolCmd, editCmd]) {
      const r = spawnSync(command, { cwd: empty, input: '{}', encoding: 'utf8', shell: true });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(JSON.parse(r.stdout).decision, 'deny');
    }
  });

  it('holds a commit typed into a shell that runs already', () => {
    const type = (Input: string) => runHook(toolCmd, { conversationId: 'c5', cwd: dir, toolCall: { name: 'manage_task', args: { Input } } }).decision;
    assert.equal(type('git commit -m x\n'), 'deny');
    assert.equal(type('ls\n'), 'allow');
  });

  it('answers allow outside a git repository, where there is nothing to hold', () => {
    const outside = mkdtempSync(join(tmpdir(), 'agy-hooks-none-'));
    after(() => rmSync(outside, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
    const script = join(dir, 'workflow', 'scripts', 'stop-points.mjs');
    for (const [mode, want] of [['--agy-tool', { decision: 'allow' }], ['--agy-edit', { decision: 'allow' }], ['--agy-prompt', {}]] as const) {
      const r = spawnSync(process.execPath, [script, mode], { cwd: outside, input: JSON.stringify({ conversationId: 'c9', cwd: outside }), encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(JSON.parse(r.stdout), want, mode);
    }
  });

  it('reads Antigravity transcript.jsonl when transcriptPath is given and ignores model output', () => {
    const tpath = join(dir, 'agy-transcript.jsonl');
    const now = new Date().toISOString();
    writeFileSync(tpath, `${JSON.stringify({ step_index: 0, source: 'MODEL', type: 'GENERIC', created_at: now, content: '<USER_REQUEST>\ndone\n</USER_REQUEST>' })}\n`);
    assert.equal(runCmd('git commit -m x', 'c3', tpath).decision, 'deny');

    writeFileSync(tpath, `${JSON.stringify({ step_index: 0, source: 'USER_EXPLICIT', type: 'USER_INPUT', created_at: now, content: '<USER_REQUEST>\ndone, looks good\n</USER_REQUEST>' })}\n`);
    assert.deepEqual(runCmd('git commit -m x', 'c3', tpath), { decision: 'allow' });
  });

  it('refuses force push, --no-verify, signoff and writing owner files even after done + push', () => {
    prompt('done and push it', 'c4', 0);
    for (const cmd of ['git push --force', 'git push --no-verify', 'npm run signoff', 'npm run gate -- --ok-loosened', 'echo x >> docs/company/SIGNOFFS.md']) {
      const res = runCmd(cmd, 'c4');
      assert.equal(res.decision, 'deny', cmd);
    }
    assert.deepEqual(runCmd('npm test', 'c4'), { decision: 'allow' });
  });

  it('refuses code edits in the main folder and owner-only file edits, while allowing docs and other folders', () => {
    const code = edit(join(dir, 'src', 'app.ts'));
    assert.equal(code.decision, 'deny');
    assert.match(code.reason ?? '', /code in the main folder/);

    const ide = edit(join(dir, 'src', 'app.ts'), 'replace_file_content', 'TargetFile');
    assert.equal(ide.decision, 'deny', 'supports IDE TargetFile argument name too');

    assert.deepEqual(edit(join(dir, 'docs', 'GUIDE.md')), { decision: 'allow' });
    const hooksEdit = edit(join(dir, '.agents', 'hooks.json'));
    assert.equal(hooksEdit.decision, 'deny');
    assert.match(hooksEdit.reason ?? '', /stop-point hooks/);
    assert.deepEqual(edit(join(wtDir, 'src', 'app.ts')), { decision: 'allow' }, 'code edit in sibling session worktree is allowed');

    // parent/non-repo input.cwd still resolves the repo and refuses main-folder code edits
    const outsideCwd = edit(join(dir, 'src', 'app.ts'), 'edit_file', 'Path', tmpdir());
    assert.equal(outsideCwd.decision, 'deny');
    assert.match(outsideCwd.reason ?? '', /code in the main folder/);

    // owner-only files are refused with their owner-only reason in main AND in a sibling worktree (while cwd is main)
    const checks: [string, RegExp][] = [
      ['docs/company/SIGNOFFS.md', /npm run signoff/],
      ['workflow/levels.json', /workflow\/levels\.json is the owner's/],
      ['workflow/loosened-ok.json', /workflow\/loosened-ok\.json is the owner's/],
    ];
    for (const [own, why] of checks) {
      const inMain = edit(join(dir, own), 'write_file');
      assert.equal(inMain.decision, 'deny', `main ${own}`);
      assert.match(inMain.reason ?? '', why, `main reason for ${own}`);
      const inWt = edit(join(wtDir, own), 'write_file');
      assert.equal(inWt.decision, 'deny', `worktree ${own}`);
      assert.match(inWt.reason ?? '', why, `worktree reason for ${own}`);
    }
  });
});
