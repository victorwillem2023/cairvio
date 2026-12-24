// Two Cairvio commands in one project at the same moment: each waits for its turn.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { isHeld } from '../src/locked.mjs';

test('a lock that another command throws away at that moment counts as held on Windows only', () => {
  const says = code => Object.assign(Error(code), { code });
  for (const platform of ['win32', 'linux']) assert.equal(isHeld(says('EEXIST'), platform), true);
  for (const code of ['EPERM', 'EACCES']) { assert.equal(isHeld(says(code), 'win32'), true); assert.equal(isHeld(says(code), 'linux'), false); }
  assert.equal(isHeld(says('ENOSPC'), 'win32'), false);
});

test('three commands at once all get their turn, one at a time', async () => {
  const home = mkdtempSync(join(tmpdir(), 'cairvio-lock-')), count = join(home, 'count');
  writeFileSync(count, '0');
  const engine = pathToFileURL(join(import.meta.dirname, '../src/engine.mjs')).href;
  const code = `import { acquireWorktreeLock } from ${JSON.stringify(engine)}; import { readFileSync, writeFileSync } from 'node:fs';
    for (let i = 0; i < 25; i++) { const free = acquireWorktreeLock(process.argv[1], '/a/project'); writeFileSync(process.argv[2], String(Number(readFileSync(process.argv[2], 'utf8')) + 1)); free(); }`;
  try {
    const ends = await Promise.all([1, 2, 3].map(() => new Promise(done => {
      const p = spawn(process.execPath, ['--input-type=module', '-e', code, home, count], { stdio: ['ignore', 'ignore', 'pipe'] });
      let why = '';
      p.stderr.on('data', d => { why += d; });
      p.on('close', status => done({ status, why }));
    })));
    assert.deepEqual(ends, [1, 2, 3].map(() => ({ status: 0, why: '' })));
    assert.equal(readFileSync(count, 'utf8'), '75');
  } finally { rmSync(home, { recursive: true, force: true }); }
});
