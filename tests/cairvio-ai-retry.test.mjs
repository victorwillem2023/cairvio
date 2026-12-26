import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { runtimeRoot } from '../src/project.mjs';

test('AI module wrapper passes all tests against the real @anthropic-ai/sdk with fake fetch', t => {
  const cache = process.env.CAIRVIO_AI_SDK_CACHE?.trim() || join(tmpdir(), 'cairvio-ai-sdk-test-cache');
  const ready = join(cache, 'ready');
  if (!existsSync(ready)) {
    mkdirSync(cache, { recursive: true });
    writeFileSync(join(cache, 'package.json'), '{ "private": true }\n');
    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const inst = spawnSync(npmCmd, ['install', '--silent', '--no-audit', '--no-fund', '@anthropic-ai/sdk', 'zod'], {
      cwd: cache, encoding: 'utf8', windowsHide: true, shell: process.platform === 'win32',
    });
    assert.equal(inst.status, 0, inst.stdout + inst.stderr);
    writeFileSync(ready, 'ok\n');
  }

  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio-ai-run-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  mkdirSync(join(tmp, 'src/server'), { recursive: true });
  mkdirSync(join(tmp, 'tests'), { recursive: true });
  writeFileSync(join(tmp, 'package.json'), '{ "private": true, "type": "module" }\n');
  copyFileSync(join(runtimeRoot, 'modules/ai/starter/src/server/ai.ts'), join(tmp, 'src/server/ai.ts'));
  const testSrc = join(runtimeRoot, 'modules/ai/starter/tests/ai.test.ts');
  copyFileSync(testSrc, join(tmp, 'tests/ai.test.ts'));
  symlinkSync(join(cache, 'node_modules'), join(tmp, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');

  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ['--test', 'tests/ai.test.ts'], {
    cwd: tmp, env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(run.status, 0, run.stdout + run.stderr);
});
