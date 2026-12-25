// A session that moved to a newer Cairvio than the main folder: its checks and its review count at the finish, wherever that is asked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { judgedIn } from '../src/versions.mjs';

test('the folder of the session judges its own finish when its Cairvio is newer', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'kit-version-'))), main = join(root, 'my app'), side = join(root, 'my app-topic');
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  mkdirSync(main);
  const git = (...a) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd: main, stdio: 'pipe' });
  const pin = (dir, version) => writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ version }));
  git('init', '-q', '-b', 'main'); pin(main, '6.7.0'); git('add', '.'); git('commit', '-qm', 'start'); git('worktree', 'add', '-q', '-b', 'topic', side);
  const context = { projectRoot: main, worktreeRoot: main }, asked = (...a) => judgedIn(context, a, '6.7.0');
  assert.equal(asked('--finish', 'topic'), null, 'the same version');
  pin(side, '6.8.0');
  for (const what of ['--finish', '--handover', '--merge']) assert.equal(asked(what, 'topic', '--subject', 'A: b')?.replaceAll('\\', '/'), side.replaceAll('\\', '/'));
  assert.equal(asked('--finish', 'other'), null);
  assert.equal(asked('--finish'), null);
  assert.equal(asked('--list'), null);
  pin(side, '6.6.0');
  assert.equal(asked('--finish', 'topic'), null, 'an older one is brought up to main by the finish itself');
});
