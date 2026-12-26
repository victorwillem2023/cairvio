import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkReleaseDocVersions } from '../scripts/pack-cairvio.mjs';
import { extractReleaseNotes, readReleaseNotes } from '../scripts/release-notes.mjs';

const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scriptPath = join(kitRoot, 'scripts/release-notes.mjs');

test('extracts current 6.11.0 release notes from real CHANGELOG.md', () => {
  const { version, notes } = readReleaseNotes(kitRoot, '6.11.0');
  assert.equal(version, '6.11.0');
  assert.match(notes, /### Highlights/);
  assert.match(notes, /Draw on the wall and the map/);
  assert.match(notes, /### Updating/);
  assert.doesNotMatch(notes, /^## \[6\.10\.0\]/m);
});

test('extracts an older 6.x release from real CHANGELOG.md', () => {
  const { notes } = readReleaseNotes(kitRoot, '6.0.0');
  assert.match(notes, /Cairvio standalone CLI/);
  assert.match(notes, /### Highlights/);
  assert.doesNotMatch(notes, /^## \[6\.1\.0\]/m);
});

test('rejects missing, empty, or invalid release versions', () => {
  const changelog = readFileSync(join(kitRoot, 'CHANGELOG.md'), 'utf8');
  assert.throws(() => extractReleaseNotes(changelog, '9.9.9'), /no section for version 9\.9\.9/);
  assert.throws(() => extractReleaseNotes('## [6.99.0] - 2026-12-26\n\n## [6.98.0] - 2026-12-25\nNotes\n', '6.99.0'), /is empty/);
  assert.throws(() => extractReleaseNotes(changelog, 'v6.11.0'), /Invalid release version/);
  assert.throws(() => extractReleaseNotes(changelog, ''), /Invalid release version/);
});

test('CLI prints release notes for current VERSION and exits non-zero when missing', () => {
  const ver = readFileSync(join(kitRoot, 'VERSION'), 'utf8').trim();
  const ok = spawnSync(process.execPath, [scriptPath], { cwd: kitRoot, encoding: 'utf8', windowsHide: true });
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(ok.stdout.trim().length > 0);
  const explicit = spawnSync(process.execPath, [scriptPath, ver], { cwd: kitRoot, encoding: 'utf8', windowsHide: true });
  assert.equal(explicit.status, 0, explicit.stderr);
  assert.equal(explicit.stdout, ok.stdout);

  const missing = spawnSync(process.execPath, [scriptPath, '9.9.9'], { cwd: kitRoot, encoding: 'utf8', windowsHide: true });
  assert.notEqual(missing.status, 0);
  assert.match(missing.stderr, /no section for version 9\.9\.9/);
});

test('app/package.json version matches VERSION and checkReleaseDocVersions enforces sync', t => {
  const ver = readFileSync(join(kitRoot, 'VERSION'), 'utf8').trim();
  const appPkg = JSON.parse(readFileSync(join(kitRoot, 'app/package.json'), 'utf8'));
  assert.equal(appPkg.version, ver);
  assert.doesNotThrow(() => checkReleaseDocVersions(kitRoot, ver));

  const dir = mkdtempSync(join(tmpdir(), 'cairvio-release-check-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(join(kitRoot, 'CHANGELOG.md'), join(dir, 'CHANGELOG.md'));
  cpSync(join(kitRoot, 'app/package.json'), join(dir, 'app/package.json'));

  // Mismatched app/package.json version fails
  writeFileSync(join(dir, 'app/package.json'), JSON.stringify({ ...appPkg, version: '0.1.0' }, null, 2));
  assert.throws(() => checkReleaseDocVersions(dir, ver), /app\/package\.json has version 0\.1\.0/);

  // Missing CHANGELOG.md entry fails
  writeFileSync(join(dir, 'app/package.json'), JSON.stringify({ ...appPkg, version: '6.99.0' }, null, 2));
  assert.throws(() => checkReleaseDocVersions(dir, '6.99.0'), /no section for version 6\.99\.0/);
});
