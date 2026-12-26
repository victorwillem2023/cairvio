// Local diagnostics (payload/workflow/tools/doctor.mjs).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

const doctorPath = join(import.meta.dirname, '..', 'payload', 'workflow', 'tools', 'doctor.mjs');

test('doctor detects missing @biomejs/biome when lint uses node workflow/tools/lint.mjs', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-doctor-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const put = (rel, text) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), text); };
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, windowsHide: true });
  put('package.json', JSON.stringify({ name: 'demo', scripts: { gate: 'node workflow/tools/gate.mjs' } }));
  put('workflow/record', 'version=5.0.0\nprofile=minimal\nlang=ts\npackages=typescript,tsx,knip\n');
  put('workflow/config/project.json', JSON.stringify({ name: 'demo' }));
  put('workflow/levels.json', JSON.stringify({ phase: 'production' }));
  put('workflow/tools/gate.mjs', '// stub\n');
  for (const pkg of ['typescript', 'tsx', 'knip']) put(`node_modules/${pkg}/package.json`, `{"name":"${pkg}"}`);
  const suf = process.platform === 'win32' ? '.cmd' : '';
  for (const cmd of ['tsx', 'tsc', 'knip']) put(`node_modules/.bin/${cmd}${suf}`, '');

  const missing = spawnSync(process.execPath, [doctorPath], { cwd: dir, encoding: 'utf8', windowsHide: true });
  assert.match(missing.stdout + missing.stderr, /FIX\s+Dependencies.*@biomejs\/biome/);

  put('node_modules/@biomejs/biome/package.json', '{"name":"@biomejs/biome"}');
  put(`node_modules/.bin/biome${suf}`, '');
  const ok = spawnSync(process.execPath, [doctorPath], { cwd: dir, encoding: 'utf8', windowsHide: true });
  assert.match(ok.stdout + ok.stderr, /OK\s+Dependencies\s+4 packages/);
});
