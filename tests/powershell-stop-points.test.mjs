// Claude Code on Windows runs commands through a tool of its own, PowerShell, which a hook for Bash never sees: a commit there
// passed the stop points unasked. Both tools have the same hook, in a project and on the computer.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gitBashAdvice, installOnComputer } from '../src/computer.mjs';
import { planFiles } from '../src/integrations/claude.mjs';
import { runtimeRoot } from '../src/project.mjs';
import { deniedShell, needsWord, ownersOnly } from '../payload/workflow/scripts/stop-shell.mjs';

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
    'Select-String "a\\" b; git push', 'grep x a | git push', 'GH pr create --fill']) assert.equal(needsWord(c), 'push', c);
  assert.equal(needsWord('GH pr merge 3'), 'merge');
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
  for (const long of [`git ${'-c '.repeat(5000)}x`, `git ${'-c a="b" '.repeat(5000)}x`, `rg ${'a '.repeat(5000)}(`, `rg x${' | cat'.repeat(2000)}`, `${'start /'.repeat(3000)}`]) { needsWord(long); deniedShell(long); }
  assert.ok(Date.now() - start < 3000);
});

test('a commit or push behind a search is seen: on the next line, or run from what the search found', () => {
  for (const c of ['rg TODO src\\\ngit push', 'sls foo .\\src\\\r\ngit push origin main', 'rg "git commit" src\\\ngit push', 'grep x `\ngit push\n`', 'grep -h "git push" deploy.sh | sh', 'findstr "git push" d.cmd | cmd',
    'rg "git push" -N -I a | iex', 'rg "git push" a | cat | bash', 'grep "git push" a\n| sh', 'rg "git push" a |& bash', 'grep -h "git push" a | tee run.sh; sh run.sh', 'grep -h "git push" a | cat > run.sh; sh run.sh', 'rg --pre "git push" x',
    '{ echo a; grep -h "git push" a; } | sh', 'if true; then\ngrep -h "git push" a\nfi | sh', 'iex (\nsls "git push" a\n)']) assert.equal(needsWord(c), 'push', c);
  assert.equal(needsWord('Select-String "x" C:\\app\\\ngit commit -m "fix"'), 'commit');
  assert.match(deniedShell('ls src\\\ngit push --force') ?? '', /force-pushing/);
  for (const c of ['grep -rn "git commit" . 2>/dev/null | sort | head -5', 'sls "git push" a 2>$null | Select-Object -First 3', 'rg "git push" docs\\\nrg "git commit" src', 'grep "git push" a; npm test']) assert.equal(needsWord(c), null, c);
});

test('a message that names a push needs only the word for a commit', () => {
  for (const c of ['git commit -m "Git push later"', 'git commit -m "Explain how GH PR merge works"']) assert.equal(needsWord(c), 'commit', c);
});

test('options with spaces, a list for Start-Process and a repository name hide nothing', () => {
  assert.equal(needsWord('git.exe -c user.name="A B" commit -m x'), 'commit');
  for (const c of ['Start-Process git -ArgumentList @("-C","C:\\app","push")', 'git --git-dir .git --work-tree . push', '& "C:\\Program Files\\Git\\cmd\\GIT.EXE" push', 'cmd /c GIT push']) assert.equal(needsWord(c), 'push', c);
  assert.equal(needsWord('gh -R a/b pr merge 3'), 'merge');
});

test('a Windows computer without Git Bash hears that the stop points may not work', (t) => {
  const dir = temp(t);
  for (const d of ['Git/cmd', 'Git/bin']) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, 'Git/cmd/git.exe'), '');
  const env = { PATH: join(dir, 'Git/cmd') };
  assert.match(gitBashAdvice(['claude'], env, 'win32'), /Git Bash was not found/);
  assert.equal(gitBashAdvice(['codex'], env, 'win32'), null);
  assert.equal(gitBashAdvice(['claude'], env, 'linux'), null);
  writeFileSync(join(dir, 'Git/bin/bash.exe'), '');
  assert.equal(gitBashAdvice(['claude'], env, 'win32'), null);
  assert.equal(gitBashAdvice(['claude'], { CLAUDE_CODE_GIT_BASH_PATH: join(dir, 'Git/bin/bash.exe') }, 'win32'), null);
});

test('the hook files stay safe on the line after a folder that ends in a backslash', () => {
  for (const c of ['cd .claude\\\nrm settings.json', 'Push-Location .claude\\\r\nRemove-Item settings.json', 'ls src\\\nRemove-Item -Recurse .claude', 'rm -rf \\\n .claude']) assert.match(ownersOnly(c, { standalone: true }) ?? '', /\.claude\/settings\.json/, c);
  for (const c of ['ls src\\\ncat .claude/settings.json', 'cd .claude\\\nls', 'ls src\\\nrm dist/a.js']) assert.equal(ownersOnly(c, { standalone: true }), null, c);
});

test('the hook files stay safe from a shell that stands in their folder', () => {
  const at = (cwd) => (c) => ownersOnly(c, { standalone: true, cwd });
  for (const cwd of ['/work/app/.claude', 'C:\\work\\app\\.claude', 'C:\\work\\app\\.claude\\']) {
    for (const c of ['rm settings.json', 'echo {} > settings.json', 'cd .. && rm -rf .claude', 'cp /tmp/x.json ./settings.json']) assert.match(at(cwd)(c) ?? '', /\.claude\/settings\.json/, `${cwd}: ${c}`);
    for (const c of ['ls', 'cat settings.json', 'rm notes.md', 'cd .. && rm -r dist']) assert.equal(at(cwd)(c), null, `${cwd}: ${c}`);
  }
  for (const c of ['rm settings.json', 'echo {} > settings.json']) assert.equal(at('/work/app/src')(c), null, c);
  for (const [cwd, c] of [['/work/app/.claude/skills', 'rm ../settings.json'], ['/work/app/.claude/skills', 'rm -rf ..'], ['/work/app/.claude', 'rm *'], ['/work/app/.claude', 'rm -rf ./*'], ['/work/app/.claude', 'pushd skills; popd; rm settings.json'],
    ['/work/app/.claude', '(cd ..); rm settings.json'], ['/work/app', 'cd .claude && rm *'], ['/work/app', 'rm -rf .c*'], ['/work/app', 'command cd .claude; rm settings.json'], ['/work/app', '\\cd .claude; rm settings.json'], ['/work/app', 'builtin cd .claude && rm settings.json'], ['/work/app', 'Set-Location -Path:.claude; Remove-Item settings.json'], ['/work/app/src', 'rm -rf ../.claude']]) assert.match(at(cwd)(c) ?? '', /\.claude\/settings\.json/, `${cwd}: ${c}`);
  for (const [cwd, c] of [['/work/app', 'rm -rf *'], ['/work/app', 'rm -rf dist/* dist/.*'], ['/work/app', 'mv tmp/* tmp/.* .'], ['/work/app', 'rm -rf node_modules/.*'], ['/work/app', 'rm -rf packages/web/.c*'], ['/work/app', 'Remove-Item -Recurse dist\\.*'], ['/work/app', 'rm -rf dist/* src/*.js'], ['/work/app/.claude/worktrees/one', 'rm -rf dist && rm settings.json'], ['/work/app/.claude/worktrees/one', 'rm -rf *'], ['/work/app/.claude/skills', 'rm *'],
    ['/work/app', 'cd .claude && ls && cd .. && rm notes.md'], ['/work/app', '(cd .claude && ls); rm settings.json']]) assert.equal(at(cwd)(c), null, `${cwd}: ${c}`);
});

test('the hook files stay safe in a block, in PowerShell and in Bash', () => {
  for (const c of ['if ($?) { Remove-Item -Recurse .claude }', 'if ($?) {rm -r .claude}', 'if ($?) { cd .claude; rm settings.json }', 'if (Test-Path "a b") { Remove-Item .claude -Recurse }', 'if ($a) { ls } else { rm -r .claude }',
    'if true; then rm -rf .claude; fi', 'for f in a; do rm -rf .claude; done']) assert.match(ownersOnly(c, { standalone: true }) ?? '', /\.claude\/settings\.json/, c);
  for (const c of ['if ($?) { ls .claude }', 'git commit -m "x { rm -rf .claude }"', 'if ($?) { rm -r dist }', 'rm "${HOME}/x"']) assert.equal(ownersOnly(c, { standalone: true }), null, c);
  assert.match(deniedShell('if true; then git push --force; fi') ?? '', /force-pushing/);
});
