import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { editVerdict, verdict } from '../payload/workflow/scripts/stop-points.mjs';
import { runtimeRoot } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

const GUARD_FILES = [
  '.claude/settings.json',
  '.codex/hooks.json',
  '.agents/hooks.json',
  '.opencode/plugins/stop-points.js',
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
