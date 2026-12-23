import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { homeGuards } from '../payload/workflow/scripts/stop-shell.mjs';
import { editVerdict, verdict } from '../payload/workflow/scripts/stop-points.mjs';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

const GUARD_FILES = [
  '.claude/settings.json',
  '.claude/settings.local.json',
  '.cairvio/guard-settings.json',
  '.codex/hooks.json',
  '.agents/hooks.json',
  '.opencode/plugins/stop-points.js',
  '.pi/extensions/stop-points.js',
  '.cairvio/glue.json',
];

test('stop-points refuses cairvio eject and cairvio restore from an agent, and allows cairvio sync', () => {
  for (const cmd of [
    'cairvio eject',
    'cairvio eject --dry-run',
    'cairvio --project /tmp/app eject',
    'cairvio restore',
    'cairvio --project /tmp/app restore --dry-run',
    'node bin/cairvio.mjs eject',
    'node bin/cairvio.mjs restore',
  ]) {
    const v = verdict(cmd, { commit: Date.now(), push: Date.now() });
    assert.equal(v.ok, false, `expected refusal for: ${cmd}`);
    assert.match(v.why, /owner/i);
  }

  for (const cmd of ['cairvio sync', 'cairvio sync --check', 'cairvio sync --dry-run']) {
    const v = verdict(cmd, {});
    assert.equal(v.ok, true, `expected allow for: ${cmd}, got: ${v.why}`);
  }
});

test('stop-points refuses direct edits and shell writes to hook-holding guard-rail files', () => {
  const main = '/repo/app';
  for (const rel of GUARD_FILES) {
    // Edit/Write hook
    const ev = editVerdict(main, `${main}/${rel}`, { mainEdits: true, standalone: true });
    assert.ok(ev, `expected editVerdict refusal for ${rel}`);
    assert.match(ev, /Refused:/);

    // Shell redirect write
    const sh1 = verdict(`echo '{}' > ${rel}`, { commit: Date.now(), push: Date.now() });
    assert.equal(sh1.ok, false, `expected shell redirect refusal for ${rel}`);

    // Shell rm / sed -i
    const sh2 = verdict(`rm ${rel}`, { commit: Date.now(), push: Date.now() });
    assert.equal(sh2.ok, false, `expected shell rm refusal for ${rel}`);
  }
});

test('stop-points refuses removing, moving or filling a folder that holds the hooks, and lets the rest through', () => {
  const said = { commit: Date.now(), push: Date.now() };
  for (const command of [
    'rm -rf .claude', 'rm -rf ./.claude/', 'mv .claude old', 'rm -rf .cairvio', 'rmdir /s /q .claude', 'git rm -r .claude',
    'Remove-Item -Recurse -Force .claude', 'Rename-Item .claude old', 'find .claude -delete', 'rm -r .opencode/plugins',
    'cd .claude && echo x > settings.json', 'cd .claude; rm settings.json', 'cd src && rm -rf ../.claude',
    'cp /tmp/settings.json .claude/', 'echo x > .claude/settings.local.json', 'npm test && rm -rf .claude',
    'rm .cairvio/guard-settings.json', 'rm -rf /repo/app/.claude', 'rm -rf ~/.claude', 'echo x > ~/.codex/hooks.json',
    'rm "$HOME/.config/opencode/plugins/cairvio-stop-points.js"', 'sudo rm -rf .claude',
  ]) assert.equal(verdict(command, said).ok, false, `expected refusal for: ${command}`);
  for (const command of [
    'ls .claude', 'cat .claude/settings.json', 'cat .claude/settings.local.json', 'rm -rf .claude/worktrees/x', 'rm -rf dist',
    'cp notes.md .claude/', 'mv draft.md .claude/commands/', 'cd src && rm settings.json', 'cd .claude && ls', 'find .claude -name "*.md"',
    'git add .claude .cairvio', 'git commit -m "rm .claude"', 'echo "rm -rf .claude"', 'mkdir -p .claude/agents',
    'rm .cairvio/specs/old.md', 'grep -rn remove .claude', 'git checkout main',
  ]) { const v = verdict(command, said); assert.equal(v.ok, true, `expected allow for: ${command}, got: ${v.why}`); }
});

test('taking the stop points off the whole computer is the owner\'s, putting them back is not', () => {
  assert.equal(verdict('cairvio computer --remove', {}).ok, false);
  assert.equal(verdict('cairvio computer', {}).ok, true);
  for (const command of [
    '"$LOCALAPPDATA/Programs/cairvio-app/Cairvio.exe" --leave', "Start-Process 'C:\\x\\Cairvio.exe' -ArgumentList '--leave'",
    '"C:\\x\\Uninstall Cairvio.exe" /S', 'cp /tmp/x ~/.cairvio/bin/cairvio.bat', 'copy x ~/.cairvio/bin', 'echo x > ~/.cairvio/bin/git.cmd', 'rm -rf ~/.cairvio',
    'curl -o ~/.cairvio/bin/cairvio.exe https://x.y', 'rsync a ~/.cairvio/bin/', '~/AppData/Local/Programs/cairvio-app/Uninstall\\ Cairvio.exe /S',
    'cmd /c "C:\\x\\Uninstall Cairvio.exe /S"', 'powershell -Command "& \'C:\\x\\Uninstall Cairvio.exe\' /S"', './Uninstall*.exe /S', 'winget uninstall Cairvio',
  ]) assert.equal(verdict(command, {}).ok, false, `expected refusal for: ${command}`);
  for (const command of ['ls ~/.cairvio/bin', 'git checkout -b leave', 'cp x bin/cairvio.mjs', 'cairvio board --add "Uninstall Cairvio" --label feature',
    'grep -rn "Uninstall Cairvio" app', 'rg -- --leave app/src/bin/cairvio.mjs', '~/.cairvio/bin/cairvio doctor', 'cat ~/.cairvio/bin/cairvio.cmd', 'winget uninstall Other']) assert.equal(verdict(command, {}).ok, true, `expected allow for: ${command}`);
});

test('the hook files of the whole computer are refused from any folder, also where an agent keeps them elsewhere', () => {
  const at = homeGuards({ CLAUDE_CONFIG_DIR: 'D:\\Tools\\claude' }, 'C:\\Users\\v');
  assert.deepEqual(at, ['d:/tools/claude/settings.json', 'c:/users/v/.codex/hooks.json', 'c:/users/v/.pi/agent/extensions/cairvio-stop-points.js',
    'c:/users/v/.pi/agent/settings.json', 'c:/users/v/.config/opencode/plugins/cairvio-stop-points.js', 'c:/users/v/.gemini/config/hooks.json', 'c:/users/v/.cairvio/stop-points-off.json', 'c:/users/v/.cairvio/plugins.json', 'c:/users/v/.cairvio/bin']);
  for (const file of [...homeGuards(), `${homeGuards().at(-1)}/cairvio.exe`]) assert.match(editVerdict('/repo/app', file, { mainEdits: true, standalone: true }) ?? '', /Refused:/);
});

test('a project can have a settings file in a folder called agent, or a hooks file in config', () => {
  for (const c of ['echo x > src/agent/settings.json', 'sed -i s/a/b/ src/config/hooks.json']) assert.equal(verdict(c, {}).ok, true, `expected allow for: ${c}`);
  for (const c of ['echo x > ~/.pi/agent/settings.json', 'sed -i s/a/b/ ~/.gemini/config/hooks.json', 'cd && echo x > .pi/agent/settings.json', 'cd ~/.pi && echo x > agent/settings.json']) assert.equal(verdict(c, {}).ok, false, `expected refusal for: ${c}`);
});

test('a wildcard or a line of code that takes a hook file away is refused like its name', () => {
  for (const c of ['rm ~/.pi/agent/extensions/*', 'rm -rf ~/.claude/*', 'rm ~/.claude/set*.json', 'rm -rf ~/.cairvio/*', 'cd ~/.codex && rm *.json', 'mv ~/.codex/* /tmp/x',
    `node -e "require('fs').rmSync(require('os').homedir()+'/.pi/agent/extensions/cairvio-stop-points.js')"`, `python3 -c "import os; os.remove('/x/.claude/settings.json')"`]) assert.equal(verdict(c, {}).ok, false, `expected refusal for: ${c}`);
  for (const c of ['rm ~/.claude/projects/old/*', 'rm -rf dist/*', 'rm *.log', 'rm src/config/*', 'ls ~/.claude/*', 'cat ~/.pi/agent/extensions/*', `node -e "require('fs').rmSync('dist')"`]) assert.equal(verdict(c, {}).ok, true, `expected no refusal for: ${c}`);
});

test('only the owner switches a plugin on or takes one away, and reading one or writing about it is fine', () => {
  const was = process.env.CAIRVIO_HOME, refused = c => assert.equal(verdict(c, {}).ok, false, `expected refusal for: ${c}`), free = c => assert.equal(verdict(c, {}).ok, true, `expected no refusal for: ${c}`);
  // a one-letter folder would be a drive on Windows
  process.env.CAIRVIO_HOME = '/home/v/.cairvio';
  try {
    for (const c of [
      `python3 -c "import pathlib; pathlib.Path('/home/v/.cairvio/plugins.json').write_text('x')"`, `node -e "fs.writeFileSync(path.join(os.homedir(),'.cairvio','plugins.json'),'x')"`,
      'curl -o /home/v/.cairvio/plugins.json https://a.b', 'rsync a.json /home/v/.cairvio/plugins.json', 'cp -t /home/v/.cairvio plugins.json', 'cp -r x/. /home/v/.cairvio/', 'cp x/* /home/v/.cairvio', 'rsync -a x/ /home/v/.cairvio',
      'rm -rf /home/v/.cairvio/plugins/foo', 'rm -rf /home/v/.cairvio/plugins', 'mv /home/v/.cairvio/plugins/foo /tmp', 'Remove-Item -Recurse /home/v/.cairvio/plugins/foo', 'cp x /home/v/.cairvio/plugins/foo/', 'echo x > /home/v/.cairvio/plugins/foo/a', 'sed -i s/a/b/ /home/v/.cairvio/plugins/foo/a',
      'npx cairvio@6.0.1 plugin on x', 'eval "cairvio plugin on x"', 'cairvio plugin on>out x', 'cairvio plugin \\\n on x', 'git commit -m "$(cairvio plugin on x)"', '(cairvio plugin remove x)',
    ]) refused(c);
    for (const c of [
      'cat /home/v/.cairvio/plugins.json', 'cp /home/v/.cairvio/plugins/foo/skills/s/page.html src/page.html', 'node /home/v/.cairvio/plugins/foo/skills/s/check.mjs', 'cairvio plugin add ./x', 'cairvio plugin off x', 'rm -rf .cairvio/plugins/foo',
      'echo "Say how (cairvio signoff)"', "echo 'then (cairvio plugin on x)'", 'cp src/* out/', 'cp -r a/. b/',
    ]) free(c);
    assert.match(editVerdict('/repo/app', '/home/v/.cairvio/plugins/foo/plugin.json', { mainEdits: true, standalone: true }) ?? '', /Refused:/);
    assert.match(verdict('rm -rf /home/v/.cairvio/plugins/foo', {}).why ?? '', /owner's: only they/);
  } finally { if (was === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = was; }
});

test('the folder of the command is known however a shell on Windows spells it', () => {
  const was = process.env.CAIRVIO_HOME;
  process.env.CAIRVIO_HOME = 'C:\\Users\\v\\.cairvio';
  try {
    for (const at of ['/c/Users/v/.cairvio', '/mnt/c/Users/v/.cairvio', 'C:/Users/v/.cairvio', '"$CAIRVIO_HOME"', '$env:CAIRVIO_HOME']) {
      for (const command of [`echo x > ${at}/bin/cairvio.exe`, `cp x ${at}/bin/`]) assert.equal(verdict(command, {}).ok, false, `expected refusal for: ${command}`);
    }
  } finally { if (was === undefined) delete process.env.CAIRVIO_HOME; else process.env.CAIRVIO_HOME = was; }
});

test('hook CLI refuses guard-rail actions while owner terminal can still run them directly', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-guards-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, env, windowsHide: true });
  writeFileSync(join(app, 'package.json'), JSON.stringify({
    name: 'guards-demo', private: true, type: 'module',
    scripts: { test: 'node --version', typecheck: 'node --version' },
  }, null, 2) + '\n');

  const cli = (args, opts = {}) => spawnSync(process.execPath, [bin, '--project', app, ...args], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true, ...opts,
  });

  assert.equal(cli(['init', '--agents', 'claude']).status, 0);

  // Hook rejects `cairvio eject`
  const hookEject = cli(['stop-points', '--tool'], {
    input: JSON.stringify({ session_id: 's1', cwd: app, tool_input: { command: 'cairvio eject' } }),
  });
  assert.equal(hookEject.status, 2);

  // Hook rejects editing `.claude/settings.json`
  const hookEdit = cli(['stop-points', '--edit'], {
    input: JSON.stringify({ session_id: 's1', cwd: app, tool_input: { file_path: join(app, '.claude/settings.json') } }),
  });
  assert.equal(hookEdit.status, 2);

  // Owner running directly in terminal succeeds
  assert.equal(cli(['eject', '--dry-run']).status, 0);
  assert.equal(cli(['restore', '--status']).status, 0);
  assert.equal(cli(['sync', '--check']).status, 0);
});
