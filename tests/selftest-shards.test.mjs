import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ALL_SELFTEST_PHASES, kitMinTests, parseSelftestArgs, SELFTEST_GROUPS } from '../scripts/selftest-kit.mjs';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const selftest = join(kit, 'scripts', 'selftest.mjs');

describe('selftest phase groups and shard parsing', () => {
  it('checks + root + kit partition all selftest phases with no gaps or duplicates', () => {
    const combined = [...SELFTEST_GROUPS.checks, ...SELFTEST_GROUPS.root, ...SELFTEST_GROUPS.kit];
    assert.equal(new Set(combined).size, combined.length, 'no phase appears in two groups');
    assert.deepEqual([...combined].sort(), [...ALL_SELFTEST_PHASES].sort(), 'groups cover 100% of default phases');
    assert.deepEqual(parseSelftestArgs([]), { only: null, shard: null, phases: ALL_SELFTEST_PHASES });
  });

  it('parses valid --only and --shard combinations in both space and equals forms', () => {
    assert.deepEqual(parseSelftestArgs(['--only', 'checks']), { only: 'checks', shard: null, phases: SELFTEST_GROUPS.checks });
    assert.deepEqual(parseSelftestArgs(['--only=root', '--shard=1/2']), { only: 'root', shard: '1/2', phases: ['root'] });
    assert.deepEqual(parseSelftestArgs(['--only', 'kit', '--shard', '2/2']), { only: 'kit', shard: '2/2', phases: ['kit'] });
    assert.deepEqual(parseSelftestArgs(['--only', 'root', '--shard', '1/1']), { only: 'root', shard: '1/1', phases: ['root'] });
  });

  it('rejects invalid --only, --shard, and unknown arguments', () => {
    for (const bad of [
      ['--only', 'unknown'],
      ['--only'],
      ['--only=checks', '--shard=1/2'],
      ['--shard', '1/2'],
      ['--only', 'root', '--shard', '0/2'],
      ['--only', 'root', '--shard', '3/2'],
      ['--only', 'root', '--shard', '1/0'],
      ['--only', 'root', '--shard', 'abc'],
      ['--only', 'root', '--shard', '01/2'],
      ['--only', 'root', '--only', 'kit'],
      ['--only', 'root', '--shard', '1/2', '--shard', '2/2'],
      ['--bogus'],
    ]) {
      assert.throws(() => parseSelftestArgs(bad), `expected error for: ${bad.join(' ')}`);
    }
  });

  it('preserves the combined kit minimum test floor across shards (expectedMin * totalShards >= minTests)', () => {
    assert.equal(kitMinTests(500, null), 500);
    assert.equal(kitMinTests(500, '1/1'), 500);
    assert.equal(kitMinTests(500, '1/2'), 250);
    for (const total of [1, 2, 3, 4, 8, 16]) {
      const expectedMin = kitMinTests(500, `1/${total}`);
      assert.ok(expectedMin >= 1, `total=${total}: expectedMin >= 1`);
      assert.ok(expectedMin * total >= 500, `total=${total}: ${expectedMin} * ${total} must be >= 500`);
    }
  });

  it('CLI exits non-zero cleanly on invalid --only or --shard flags', () => {
    for (const args of [
      ['--only', 'nope'],
      ['--only', 'root', '--shard', '3/2'],
      ['--only', 'checks', '--shard', '1/2'],
    ]) {
      const r = spawnSync(process.execPath, [selftest, ...args], { cwd: kit, encoding: 'utf8', windowsHide: true });
      assert.notEqual(r.status, 0, `expected non-zero exit for: ${args.join(' ')}`);
      assert.match(r.stderr, /selftest:/);
    }
  });

  it('CI workflows pin all actions to 40-char SHAs and require all sharded selftest and app jobs in ready', () => {
    for (const rel of ['.github/workflows/selftest.yml', '.github/workflows/mac-app.yml', '.github/workflows/release.yml']) {
      const text = readFileSync(join(kit, rel), 'utf8').replace(/\r\n/g, '\n');
      const uses = [...text.matchAll(/^\s*(?:-\s+)?uses:\s+(\S+)/gm)].map(m => m[1]);
      assert.ok(uses.length > 0, `${rel} should declare actions`);
      for (const action of uses) {
        assert.match(action, /^[a-z0-9_.-]+\/[a-z0-9_.-]+@[0-9a-f]{40}$/i, `${rel} unpinned action: ${action}`);
      }
      // GitHub Actions rejects ${{ runner.* }} inside job-level env: blocks (must be in step-level env:/with:)
      const jobEnv = [...text.matchAll(/^    env:\n((?:      .*\n)*)/gm)];
      for (const m of jobEnv) {
        assert.doesNotMatch(m[1], /\$\{\{\s*runner\./, `${rel} must not use runner.* in job-level env`);
      }
    }
    const wf = readFileSync(join(kit, '.github/workflows/selftest.yml'), 'utf8').replace(/\r\n/g, '\n');
    for (const group of Object.keys(SELFTEST_GROUPS)) {
      assert.match(wf, new RegExp(`scripts/selftest\\.mjs --only ${group}\\b`), `selftest.yml must run --only ${group}`);
    }
    assert.match(wf, /^\s*name:\s*ready for main$/m);
    assert.match(wf, /^\s*needs:\s*\[selftest-checks,\s*selftest-root,\s*selftest-kit,\s*app-build,\s*app-tests\]$/m);
    // Every sharded job matrix must cover 1/N..N/N without gaps per OS
    for (const job of ['selftest-root', 'selftest-kit', 'app-tests']) {
      const m = new RegExp(`^  ${job}:\\n([\\s\\S]*?)(?=\\n  [a-z-]+:|$(?![\\s\\S]))`, 'm').exec(wf);
      assert.ok(m, `missing job ${job}`);
      const byOs = new Map();
      for (const row of m[1].matchAll(/\{\s*os:\s*([\w-]+),\s*shard:\s*'(\d+\/\d+)'\s*\}/g)) {
        const list = byOs.get(row[1]) ?? [];
        list.push(row[2]);
        byOs.set(row[1], list);
      }
      assert.deepEqual([...byOs.keys()].sort(), ['ubuntu-latest', 'windows-latest'], `${job} covers Linux and Windows`);
      for (const [os, shards] of byOs) {
        const totals = new Set(shards.map(s => Number(s.split('/')[1])));
        assert.equal(totals.size, 1, `${job} ${os} shards must share one total`);
        const total = [...totals][0];
        const expected = Array.from({ length: total }, (_, i) => `${i + 1}/${total}`);
        assert.deepEqual(shards, expected, `${job} ${os} shards must cover 1/${total}..${total}/${total}`);
      }
    }
  });
});
