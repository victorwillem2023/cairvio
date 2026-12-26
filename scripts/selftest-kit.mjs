// Checks of Cairvio's own files that need no installed project (scripts/selftest.mjs runs them first):
//   longTopLevel   the 60-line rule Cairvio holds a project's functions to, for Cairvio's own top-level code too (a script run top
//                  to bottom has no function the function check could see): the longest stretch of code outside any function.
//                  Today's longer ones are named with their size and may shrink, never grow; a table of data at the left edge is not counted.
//   agedFacts      a guide with prices or free tiers says when they were last checked ("Facts checked: 2026-11" or "Reviewed:
//                  2026-11"); older than six months fails, so a release looks again; one with no date is listed
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const KNOWN = { 'payload/workflow/tools/gate.mjs': 96, 'scripts/selftest.mjs': 71, 'payload/workflow/tools/signoff.mjs': 66, 'payload/workflow/tools/infracheck.mjs': 61 };

/** Cairvio scripts whose top-level code runs longer than the rule allows: ['<file> <lines> (at most <n>: ...)']. */
export async function longTopLevel(kit, kitScripts) {
  const { functionsIn } = await import(pathToFileURL(join(kit, 'payload', 'workflow', 'tools', 'lib', 'funclen.mjs')).href);
  const tools = readdirSync(join(kit, 'payload', 'workflow', 'tools')).filter((f) => f.endsWith('.mjs')).map((f) => `payload/workflow/tools/${f}`);
  const stretch = (f) => {
    const text = readFileSync(join(kit, f), 'utf8').replace(/\r\n/g, '\n');
    const inFn = new Set(functionsIn(f, text).flatMap((fn) => Array.from({ length: fn.to - fn.from + 1 }, (_, i) => fn.from + i)));
    // a table of data (`const SCENARIOS = {` ... `};` at the left edge) is a declaration, not steps: it does not count
    let run = 0, longest = 0, inTable = false;
    text.split('\n').forEach((l, i) => {
      if (inTable) { if (/^[}\]];?\s*$/.test(l)) inTable = false; return; }
      if (!inFn.has(i) && /^(?:export\s+)?const\s+[\w$]+\s*=\s*[{[]\s*$/.test(l)) { inTable = true; return; }
      if (inFn.has(i)) run = 0;
      else if (l.trim() && !/^\s*(?:\/\/|\*|\/\*|import\b)/.test(l)) longest = Math.max(longest, ++run);
    });
    return longest;
  };
  return [...kitScripts, ...tools].map((f) => [f, stretch(f)]).filter(([f, n]) => n > (KNOWN[f] ?? 60))
    .map(([f, n]) => `${f} ${n} (at most ${KNOWN[f] ?? 60}: move steps into named functions)`);
}

/** The guides whose prices are older than six months, and the ones with prices but no date: { stale, undated }. */
export function agedFacts(kit, now = new Date()) {
  const roots = [join(kit, 'payload', 'docs'), join(kit, 'payload', 'workflow', 'guides'),
    ...readdirSync(join(kit, 'modules')).flatMap((m) => [join(kit, 'modules', m, 'payload', 'docs'), join(kit, 'modules', m, 'payload', 'workflow', 'guides')])];
  const guides = roots.filter((d) => existsSync(d)).flatMap((d) => readdirSync(d, { recursive: true }).map((f) => join(d, String(f)))).filter((f) => f.endsWith('.md'));
  const months = (y, m) => (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m);
  const rel = (f) => f.slice(kit.length + 1).replace(/\\/g, '/');
  const stale = [], undated = [];
  for (const f of guides.filter((g) => /[€$] ?\d|free tier/i.test(readFileSync(g, 'utf8')))) {
    const m = /(?:Facts checked|Reviewed): (\d{4})-(\d{2})/.exec(readFileSync(f, 'utf8'));
    if (!m) undated.push(rel(f));
    else if (months(Number(m[1]), Number(m[2])) > 6) stale.push(`${rel(f)} (checked ${m[1]}-${m[2]})`);
  }
  return { stale, undated };
}

export const SELFTEST_GROUPS = {
  checks: ['script-size', 'top-level', 'aged-facts', 'typecheck', 'pack', 'text-sizes', 'slow'],
  root: ['root'],
  kit: ['kit'],
};

export const ALL_SELFTEST_PHASES = [
  'root', 'slow', 'kit', 'script-size', 'top-level', 'aged-facts', 'typecheck', 'pack', 'text-sizes',
];

/** Parses `--only <checks|root|kit>` and `--shard <X/Y>` flags for `scripts/selftest.mjs`. */
export function parseSelftestArgs(argv) {
  let only = null;
  let shard = null;
  const nextVal = (flag, i) => {
    if (i + 1 >= argv.length) throw new Error(`Missing value for ${flag}`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--only' || arg.startsWith('--only=')) {
      const val = arg === '--only' ? nextVal('--only', i++) : arg.slice('--only='.length);
      if (!(val in SELFTEST_GROUPS)) throw new Error(`Invalid --only value "${val}" (expected: ${Object.keys(SELFTEST_GROUPS).join(', ')})`);
      if (only !== null && only !== val) throw new Error(`Conflicting --only values: "${only}" and "${val}"`);
      only = val;
    } else if (arg === '--shard' || arg.startsWith('--shard=')) {
      const val = arg === '--shard' ? nextVal('--shard', i++) : arg.slice('--shard='.length);
      if (!/^[1-9]\d*\/[1-9]\d*$/.test(val)) throw new Error(`Invalid --shard value "${val}" (expected X/Y with 1 <= X <= Y)`);
      const [x, y] = val.split('/').map(Number);
      if (x > y) throw new Error(`Invalid --shard value "${val}" (shard index ${x} exceeds total ${y})`);
      if (shard !== null && shard !== val) throw new Error(`Conflicting --shard values: "${shard}" and "${val}"`);
      shard = val;
    } else {
      throw new Error(`Unknown argument "${arg}" (supported: --only <checks|root|kit>, --shard <X/Y>)`);
    }
  }
  if (shard && only !== 'root' && only !== 'kit') {
    throw new Error('--shard requires --only root or --only kit');
  }
  return { only, shard, phases: only ? [...SELFTEST_GROUPS[only]] : [...ALL_SELFTEST_PHASES] };
}

/** Minimum passing tests required for a kit suite run (preserves `expectedMin * totalShards >= minTests`). */
export function kitMinTests(minTests = 500, shard = null) {
  const totalShards = shard ? Number(shard.split('/')[1]) : 1;
  return totalShards > 1 ? Math.max(1, Math.ceil(minTests / totalShards)) : minTests;
}

/** Runs the distribution's own kit + module test suites directly and asserts a nonzero expected test count. */
export function runKitSuite(kit, opts = {}) {
  const { minTests = 500, shard = null } = typeof opts === 'number' ? { minTests: opts } : opts;
  const expectedMin = kitMinTests(minTests, shard);
  const args = ['--import', './scripts/kit-test-loader.mjs', '--test'];
  if (shard) args.push(`--test-shard=${shard}`);
  args.push('tests/kit/*.test.ts', 'tests/modules/*/*.test.ts');
  const r = spawnSync(process.execPath, args, {
    cwd: kit, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' }, encoding: 'utf8', maxBuffer: 64 << 20,
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.replace(/\x1b\[[0-9;]*m/g, '');
  const passed = Number(/^ℹ pass (\d+)$/m.exec(out)?.[1] ?? 0);
  const failed = Number(/^ℹ fail (\d+)$/m.exec(out)?.[1] ?? 0);
  const ok = r.status === 0 && failed === 0 && passed >= expectedMin;
  return { ok, passed, failed, tail: out.trim().split('\n').slice(-40).join('\n') };
}
