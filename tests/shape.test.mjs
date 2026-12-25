// scripts/shape.mjs: a file or function of Cairvio's own that is too big grows only with a reason on record, and its parts
// don't get tangled further. npm run test:quick
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, merged, SLACK, worse } from '../scripts/shape.mjs';

it('names what is new, what grew and what got tangled, and lets a small repair in a big file pass', () => {
  const out = `unrecorded: 6 exceptions
  sizes: src/a.ts 400 -> ${400 + SLACK}
  sizes: src/b.ts 400 -> ${401 + SLACK}
  sizes: src/c.ts new -> 241
  docs: src/a.ts|docs/x.md
  boundaries: the engine works without a window|app/src/engine/a.ts|app/src/main/b.ts
  cycles: src/a.ts <-> src/b.ts`;
  assert.deepEqual(worse(out).map((l) => l.split(/[ |]/)[1]), ['src/b.ts', 'src/c.ts', 'the', 'src/a.ts']);
  assert.deepEqual(worse('unrecorded: none, the baseline records every exception today'), []);
  const circle = 'unrecorded: 1 exceptions\n  cycles: src/a.ts <-> src/b.ts';
  assert.deepEqual(worse(circle, { cycles: ['src/a.ts <-> src/b.ts <-> src/c.ts'] }), []);
  assert.equal(worse(circle, { cycles: ['src/a.ts <-> src/c.ts'] }).length, 1);
  assert.throws(() => worse('Cairvio: something is wrong'));
});

it('records what got smaller, and nothing that grew without a reason', () => {
  const was = { sizes: { a: 400, b: 400, gone: 300 }, cycles: ['x'], why: ['at first'] }, now = { sizeMeasure: 'work', sizes: { a: 403, b: 350 }, cycles: [] };
  assert.deepEqual(merged(was, now, null), { sizeMeasure: 'work', sizes: { a: 400, b: 350 }, cycles: [], why: ['at first'] });
  assert.deepEqual(merged(was, now, 'needed').sizes, { a: 403, b: 350 });
  assert.deepEqual(merged(was, now, 'needed').why, ['at first', 'needed']);
});

it('Cairvio’s own code got no bigger or more tangled (put new code in a file of its own, or node scripts/shape.mjs --accept "<why>")', () => {
  assert.deepEqual(check(), []);
});

it('leaves the index of this repository alone in a git hook, and counts the same whatever a person’s own git settings are', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shape-hook-')), kit = fileURLToPath(new URL('..', import.meta.url));
  try {
    const real = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: kit, encoding: 'utf8' }).trim(), index = join(dir, 'index');
    copyFileSync(join(real, 'index'), index);
    writeFileSync(join(dir, 'ignore'), '*.ts\n');
    writeFileSync(join(dir, 'gitconfig'), `[core]\n\texcludesFile = ${join(dir, 'ignore').replaceAll('\\', '/')}\n`);
    const before = readFileSync(index);
    const r = spawnSync(process.execPath, [join(kit, 'scripts/shape.mjs')], { cwd: kit, encoding: 'utf8', env: { ...process.env, GIT_DIR: real, GIT_INDEX_FILE: index, GIT_CONFIG_GLOBAL: join(dir, 'gitconfig') } });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.ok(before.equals(readFileSync(index)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

it('no two files differ only in a capital: Windows opens the wrong one, and the app can’t be built there', () => {
  const kit = fileURLToPath(new URL('..', import.meta.url)), seen = new Map(), clash = [];
  for (const file of execFileSync('git', ['ls-files', '-z'], { cwd: kit, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 }).split('\0').filter(Boolean)) {
    // an import leaves out these endings, so Film.tsx and film.ts are the same to it
    const name = file.replace(/\.(?:d\.)?[cm]?[jt]sx?$/, ''), had = seen.get(name.toLowerCase());
    if (had && had !== name) clash.push(`${had} and ${name}`);
    seen.set(name.toLowerCase(), name);
  }
  assert.deepEqual(clash, []);
});
