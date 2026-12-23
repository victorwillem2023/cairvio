#!/usr/bin/env node
// Cairvio self-test: runs all unit & integration tests (tests/*.test.mjs), the relocated kit & module
// test suite (tests/kit + tests/modules), script size & top-level stretch checks, aged-fact checks,
// typecheck across all 9 modules + runtime declarations, packed tarball dry-run, and slow skill tests.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lines } from '../payload/workflow/tools/lib/text.mjs';
import { runKitSuite } from './selftest-kit.mjs';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** What a failed check said: from the test runner's list of failures on, so that every failed test shows, else its last lines. */
function failureText(out) {
  const all = out.trim().split('\n');
  const from = all.findIndex(l => l.includes('failing tests:'));
  return (from < 0 ? all.slice(-40) : all.slice(from, from + 300)).join('\n');
}

function runCheck(label, args) {
  const r = spawnSync(process.execPath, args, { cwd: kit, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
  const ok = r.status === 0;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${ok ? '' : `\n${failureText(`${r.stdout ?? ''}${r.stderr ?? ''}`)}`}`);
  if (!ok) process.exit(1);
}

async function main() {
  // Windows can give the temp folder by its short name (GitHub's runner: C:\Users\RUNNER~1), while git answers with the long
  // one; a test comparing the two would fail on the name alone, so every check gets the long name.
  if (process.platform === 'win32') process.env.TEMP = process.env.TMP = realpathSync.native(tmpdir());
  runCheck('Cairvio & tooling tests (tests/)', ['--test', 'tests/*.test.mjs']);
  runCheck('slow skill tests (tests/slow/)', ['--test', 'tests/slow/*.test.mjs']);
  const suite = runKitSuite(kit);
  console.log(`${suite.ok ? 'ok  ' : 'FAIL'} the kit and module tests (${suite.passed} passed)${suite.ok ? '' : `\n${suite.tail}`}`);
  if (!suite.ok) process.exit(1);

  const kitScripts = [
    ...readdirSync(join(kit, 'scripts')).map(f => `scripts/${f}`),
    ...readdirSync(join(kit, 'payload', 'workflow', 'scripts')).map(f => `payload/workflow/scripts/${f}`),
  ].filter(f => f.endsWith('.mjs'));
  const tooBig = kitScripts.map(f => [f, lines(readFileSync(join(kit, f), 'utf8')).length]).filter(([, n]) => n > 400);
  console.log(`${tooBig.length ? 'FAIL' : 'ok  '} scripts are at most 400 lines${tooBig.length ? `: ${tooBig.map(([f, n]) => `${f} ${n}`).join(', ')}` : ''}`);
  if (tooBig.length) process.exit(1);

  const { longTopLevel, agedFacts } = await import(pathToFileURL(join(kit, 'scripts', 'selftest-kit.mjs')).href);
  const long = await longTopLevel(kit, kitScripts);
  console.log(`${long.length ? 'FAIL' : 'ok  '} top-level code keeps to 60 lines at a stretch${long.length ? `: ${long.join(', ')}` : ''}`);
  if (long.length) process.exit(1);

  const { stale } = agedFacts(kit);
  console.log(`${stale.length ? 'FAIL' : 'ok  '} prices and free tiers checked within 6 months${stale.length ? `: ${stale.join(', ')}` : ''}`);
  if (stale.length) process.exit(1);

  runCheck('typecheck (cairvio new + all 9 modules + runtime declarations)', [join(kit, 'scripts/typecheck.mjs')]);
  runCheck('packed Cairvio tarball dry-run', [join(kit, 'scripts/pack-cairvio.mjs'), '--dry-run']);
  runCheck('text sizes', [join(kit, 'scripts/text-sizes.mjs')]);
  console.log('selftest: all Cairvio checks passed');
}

await main();
