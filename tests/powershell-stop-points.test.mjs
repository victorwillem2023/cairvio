// Claude Code on Windows runs commands through a tool of its own, PowerShell, which a hook for Bash never sees: a commit there
// passed the stop points unasked. Both tools have the same hook, in a project and on the computer.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { installOnComputer } from '../src/computer.mjs';
import { planFiles } from '../src/integrations/claude.mjs';
import { runtimeRoot } from '../src/project.mjs';
import { deniedShell, needsWord } from '../payload/workflow/scripts/stop-shell.mjs';

const hookFor = (settings, tool) => settings.hooks.PreToolUse.find((g) => new RegExp(`^(?:${g.matcher})$`).test(tool))?.hooks[0].command;
const temp = (t) => { const dir = mkdtempSync(join(tmpdir(), 'cairvio-ps-')); t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); return dir; };

test('a project with the hooks of an older version gets the one for PowerShell, and keeps its own', (t) => {
  const dir = temp(t);
  mkdirSync(join(dir, '.claude'));
  const older = { hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'cairvio stop-points --tool || exit 2' }] }, { matcher: 'PowerShell', hooks: [{ type: 'command', command: 'my-own' }] }] } };
  writeFileSync(join(dir, '.claude/settings.json'), JSON.stringify(older));
  const now = JSON.parse(planFiles({ runtimeRoot, worktreeRoot: dir })[0].content).hooks.PreToolUse;
  assert.deepEqual(now.slice(0, 2), older.hooks.PreToolUse);
  assert.deepEqual(now.filter((g) => g.hooks[0].command.includes('--tool')).map((g) => g.matcher), ['Bash', 'PowerShell']);
});

test('the stop points on the computer hold PowerShell as they hold Bash', (t) => {
  const dir = temp(t);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: join(dir, 'claude') };
  installOnComputer({ agents: ['claude'], runtimeRoot, home: dir, skills: false, env });
  const settings = JSON.parse(readFileSync(join(dir, 'claude/settings.json'), 'utf8'));
  assert.match(hookFor(settings, 'PowerShell'), /stop-points --everywhere --tool/);
  assert.equal(hookFor(settings, 'PowerShell'), hookFor(settings, 'Bash'));
});

test('a commit or push written for PowerShell waits for the owner', (t) => {
  const dir = temp(t);
  writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ schemaVersion: 1, version: readFileSync(join(runtimeRoot, 'VERSION'), 'utf8').trim(), profile: 'solo', language: 'typescript', modules: [] }));
  spawnSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
  const says = (command) => spawnSync(process.execPath, [join(runtimeRoot, 'bin/cairvio.mjs'), 'stop-points', '--tool'], { cwd: dir, encoding: 'utf8', windowsHide: true,
    env: { ...process.env, CAIRVIO_HOME: join(dir, 'home') }, input: JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's', cwd: dir, tool_name: 'PowerShell', tool_input: { command } }) });
  for (const c of ['git commit -m @"\nhello\n"@', '& "C:\\Program Files\\Git\\cmd\\git.exe" push origin main', 'if ($?) { git push }', "Invoke-Expression 'git push'"]) {
    const r = says(c);
    assert.equal(r.status, 2, c); assert.match(r.stderr, /waits for the owner/, c);
  }
  assert.equal(says('git status').status, 0);
});

test('the ways PowerShell writes a commit or a push are all seen', () => {
  for (const c of ['if ($?) {git push}', 'git `\n  push', 'git `\r\n  push origin main', 'Git push', 'GIT.EXE PUSH', "& git 'push'", '& "git.exe" "push"', 'Start-Process git -ArgumentList "push"',
    "Start-Process -FilePath git.exe -WorkingDirectory C:\\app -Wait -ArgumentList 'push','origin'", 'saps git -Args:@("push")', 'Select-String "x" a.txt; git push', 'Select-String (git push) a.txt', 'rg "$(git push)"', "grep it\\'s a; git push",
    'Select-String "a\\" b; git push', 'grep x a | git push', 'GH pr merge 3']) assert.equal(needsWord(c), 'push', c);
  for (const c of ['if ($?) {git commit -m x}', 'GIT.EXE commit -m x', "& git 'commit' -m x", 'Start-Process git -ArgumentList "commit","-m","x"', 'git -C C:\\app `\n commit -m x']) assert.equal(needsWord(c), 'commit', c);
});

test('a search for the words, a look and a stopped merge wait for nobody', () => {
  for (const c of ['Select-String "git commit" *.md', "sls -Pattern 'git push' -Path docs\\a.md", 'rg -n "git push" src', 'grep -rn "git commit" . | head', 'git log --grep "commit"', 'git status', 'if ($?) {git status}',
    'Start-Process git -ArgumentList "status"', "git 'merge' --abort", 'git merge --abort', 'git commit-graph write', 'cd digit; ls push']) assert.equal(needsWord(c), null, c);
});

test('a forced push in a PowerShell block is refused, also after the owner said push', () => {
  for (const c of ['if ($?) {git push --force}', 'if ($LASTEXITCODE -eq 0) { git add .; git push -f }', 'try { git push --no-verify } catch {}', 'if ($a) {1} else {git push --force}', 'if ($a) {git push --force} else {1}']) assert.match(deniedShell(c) ?? '', /force-pushing/, c);
  for (const c of ['if ($?) {git push}', 'git commit -m "never { git push --force }"']) assert.equal(deniedShell(c), null, c);
});

test('a long row of flags is read at once', () => {
  const start = Date.now();
  needsWord(`git ${'-c '.repeat(5000)}x`);
  assert.ok(Date.now() - start < 1000);
});
