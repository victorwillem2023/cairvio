import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { redactConfig } from '../src/config.mjs';
import { checkReleaseDocVersions } from '../scripts/pack-cairvio.mjs';
import { runtimeRoot, version } from '../src/project.mjs';

const bin = join(runtimeRoot, 'bin/cairvio.mjs');

test('redactConfig keeps maxOutputTokens visible while redacting real tokens and keys', () => {
  const out = redactConfig({
    maxOutputTokens: 4096,
    inputTokens: 1200,
    apiKey: 'secret-key-123',
    accessToken: 'tok-xyz',
    token: 'plain-token',
    secret: 'shh',
    bearer: 'Bearer abcdef',
    rawKey: 'sk-ant-123456',
  });
  assert.equal(out.maxOutputTokens, 4096);
  assert.equal(out.inputTokens, 1200);
  assert.equal(out.apiKey, '[REDACTED]');
  assert.equal(out.accessToken, '[REDACTED]');
  assert.equal(out.token, '[REDACTED]');
  assert.equal(out.secret, '[REDACTED]');
  assert.equal(out.bearer, '[REDACTED]');
  assert.equal(out.rawKey, '[REDACTED]');
});

test('cairvio usage works on standalone project without workflow/record and init prints starting phase', t => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-small-')));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(dir, 'empty.gitconfig'), CAIRVIO_HOME: join(dir, 'home') };
  for (const k of Object.keys(env)) if (k.startsWith('GIT_') && k !== 'GIT_CONFIG_GLOBAL') delete env[k];
  const app = join(dir, 'app');
  mkdirSync(join(app, 'src'), { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: app, env, windowsHide: true });

  const init = spawnSync(process.execPath, [bin, '--project', app, 'init'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(init.status, 0, init.stdout + init.stderr);
  assert.match(init.stdout, /phase/i);
  assert.match(init.stdout, /\.cairvio\/levels\.json/);

  const usage = spawnSync(process.execPath, [bin, '--project', app, 'usage'], {
    cwd: dir, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(usage.status, 0, usage.stdout + usage.stderr);
  assert.match(usage.stdout, /Local agent activity/);
});

test('pack version check fails when README or CAIRVIO-GUIDE names another version, and .gitignore ignores node_modules and dist-cairvio', t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-vercheck-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  mkdirSync(join(tmp, 'docs'), { recursive: true });
  writeFileSync(join(tmp, 'README.md'), 'Install cairvio-6.2.4.tgz\n');
  writeFileSync(join(tmp, 'docs/CAIRVIO-GUIDE.md'), 'Cairvio 6.2.6\n');
  assert.throws(() => checkReleaseDocVersions(tmp, '6.2.6'), /README\.md.*6\.2\.4/);

  writeFileSync(join(tmp, 'README.md'), 'Install cairvio-6.2.6.tgz\n');
  assert.doesNotThrow(() => checkReleaseDocVersions(tmp, '6.2.6'));

  // Repo itself passes version check and has .gitignore
  assert.doesNotThrow(() => checkReleaseDocVersions(runtimeRoot, version));
  const gi = join(runtimeRoot, '.gitignore');
  assert.equal(existsSync(gi), true);
  const giText = readFileSync(gi, 'utf8');
  assert.match(giText, /node_modules/);
  assert.match(giText, /dist-cairvio/);
});
