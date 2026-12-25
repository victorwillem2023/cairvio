import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { guard, stopGuards } from '../src/engine/guards';

it('starts no next test once the program closes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-close-')), git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' }).trim();
  mkdirSync(join(dir, 'src')); mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'cairvio.json'), JSON.stringify({ commands: { testFiles: 'node --test' } }));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(join(dir, 'src/a.js'), 'export const most = 5;\n');
  // one that never ends, and one behind it
  for (const n of ['one', 'two']) writeFileSync(join(dir, `tests/${n}.test.js`), `import test from 'node:test';\ntest('${n}', async () => { console.log('${n}'); await new Promise((r) => setTimeout(r, 60000)); });\n`);
  git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'x');
  const list = ['one', 'two'].map((n) => ({ promise: n, test: { name: n, at: `tests/${n}.test.js` }, off: { file: 'src/a.js', find: '5', how: 'number' as const, number: 6 } }));
  const began = Date.now(), all = guard(dir, { tree: git('rev-parse', 'HEAD^{tree}') }, dir, list);
  setTimeout(stopGuards, 2500);
  const got = await all;
  expect(got.two).toMatchObject({ state: 'unknown' });
  expect(Date.now() - began).toBeLessThan(20_000);
}, 60_000);
