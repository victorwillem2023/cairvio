#!/usr/bin/env node
// Cairvio's own check on Cairvio's own code: a file or function that is too big may not grow, and parts may not get tangled
// further. The gate it gives to projects does the counting, on a copy of the code here, so nothing of a project ends up in
// this repository. What is too big or tangled today is recorded in scripts/shape-baseline.json; smaller is always fine.
//   node scripts/shape.mjs                  what grew or got tangled since it was recorded; fails when something did (about 2 seconds)
//   node scripts/shape.mjs --accept "<why>" record it as it is now, with the reason
//   node scripts/shape.mjs --update         record what got smaller, so it can't grow back
// npm run test:quick checks it (tests/shape.test.mjs), here and on GitHub.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'scripts/shape-baseline.json';
/** What is looked at. The rest of the gate is for projects: it asks for tests, docs and services this repository has in its own way. */
const PARTS = ['sizes', 'functions', 'boundaries', 'cycles', 'folderCycles'];
const CODE = ['app/src/**/*.ts', 'app/src/**/*.tsx', 'src/**/*.mjs', 'payload/workflow/tools/**/*.mjs', 'payload/workflow/scripts/**/*.mjs', 'modules/**/*.mjs'];
const COPIED = ['app/src', 'app/tsconfig.json', 'app/package.json', 'src', 'payload/workflow', 'modules', 'package.json'];
/** So many lines may come beside what is recorded, as in the gate: a small repair in a big file is no reason to split it. */
export const SLACK = 5;

const config = () => ({
  schemaVersion: 1, version: readFileSync(join(kit, 'VERSION'), 'utf8').trim(), profile: 'solo', language: 'typescript', modules: [],
  commands: { test: 'npm test', typecheck: 'npm run typecheck' },
  roots: ['app/src', 'src', 'payload/workflow/tools', 'payload/workflow/scripts', 'modules'],
  size: { include: CODE }, functions: { include: CODE }, untested: null, naming: null, budget: null,
  boundaries: [
    { name: 'the engine works without a window', why: 'What Cairvio does with a project can be tested without opening a window', from: 'app/src/engine/**', forbid: ['app/src/main/**', 'app/src/renderer/**'] },
    { name: 'the window asks, and does nothing itself', why: 'It reaches the computer only through the main process', from: 'app/src/renderer/**', forbid: ['app/src/engine/**', 'app/src/main/**'] },
    { name: 'what both sides share stands alone', why: 'Both sides read it', from: 'app/src/shared/**', forbid: ['app/src/engine/**', 'app/src/main/**', 'app/src/renderer/**'] },
  ],
});

/**
 * Git without what a hook or a person's own settings say. In a hook GIT_DIR and GIT_INDEX_FILE name the real repository, and
 * the copy would be written into its index; a person's own ignore file or line endings would change what is counted.
 */
const own = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_')));
const clean = (home) => ({ ...own(), GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(home, 'gitconfig'), CAIRVIO_HOME: home });

/** Runs the gate on a copy of the code as it is now, also what isn't committed yet. */
function onCopy(work, root = kit) {
  const dir = mkdtempSync(join(tmpdir(), 'cairvio-shape-')), copy = join(dir, 'code'), home = join(dir, 'home'), env = clean(home);
  try {
    mkdirSync(home);
    writeFileSync(join(home, 'gitconfig'), '');
    // here the person's settings do count: they can say that this folder may be read
    const files = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', ...COPIED], { cwd: root, env: own(), encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0');
    for (const f of new Set(files)) if (f && existsSync(join(root, f))) cpSync(join(root, f), join(copy, f));
    mkdirSync(join(copy, '.cairvio'), { recursive: true });
    writeFileSync(join(copy, 'cairvio.json'), JSON.stringify(config()));
    const baseline = join(copy, '.cairvio/baseline.json');
    if (existsSync(join(root, FILE))) cpSync(join(root, FILE), baseline);
    // the gate reads which files there are from git
    for (const a of [['init', '-q'], ['add', '-A', '-f']]) execFileSync('git', a, { cwd: copy, env, stdio: ['ignore', 'ignore', 'pipe'] });
    const gate = (...args) => {
      const r = spawnSync(process.execPath, [join(kit, 'bin/cairvio.mjs'), 'gate', ...args], { cwd: copy, encoding: 'utf8', env });
      return { ok: r.status === 0, out: `${r.stdout}${r.stderr}` };
    };
    return work(gate, baseline, existsSync(baseline) ? JSON.parse(readFileSync(baseline, 'utf8')) : null);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
}

/**
 * The lines of the gate's list that count here: only these parts, not a few lines more in what was recorded already, and not a
 * circle that lost some of its files, which the gate sees as another one.
 */
export function worse(out, was = null) {
  if (!/^unrecorded: /m.test(out)) throw Error(`The gate gave no list:\n${out.slice(0, 2000)}`);
  const files = (circle) => circle.split(' <-> ');
  const smaller = (part, circle) => (was?.[part] ?? []).some((old) => files(circle).every((f) => files(old).includes(f)));
  return [...out.matchAll(/^  (\w+): (.+)$/gm)].filter(([, part, line]) => {
    const grew = /(\d+) -> (\d+)$/.exec(line);
    return PARTS.includes(part) && !(grew && Number(grew[2]) - Number(grew[1]) <= SLACK) && !(/cycles$/i.test(part) && smaller(part, line));
  }).map(([, part, line]) => `${part}: ${line}`);
}

/** What grew or got tangled since it was recorded. */
export const check = (root = kit) => onCopy((gate, _baseline, was) => worse(gate('--unrecorded').out, was), root);

/** The new record. Without a reason nothing goes up: also the few lines that pass may not add up. */
export function merged(was, now, why) {
  const lower = (part) => (Array.isArray(now[part]) || !was ? now[part] : Object.fromEntries(Object.entries(now[part]).map(([k, n]) => [k, Math.min(n, was[part][k] ?? n)])));
  const kept = Object.fromEntries(PARTS.filter((p) => p in now).map((p) => [p, why ? now[p] : lower(p)]));
  return { sizeMeasure: now.sizeMeasure, ...kept, why: [...(was?.why ?? []), ...(why ? [why] : [])] };
}

/** Records the code as it is now, only the parts looked at here. */
function record(why) {
  onCopy((gate, baseline, was) => {
    const r = gate('--update-baseline', ...(was ? ['--take', PARTS.join(',')] : []), '--allow-growth', why ?? 'smaller');
    if (!r.ok) throw Error(r.out);
    writeFileSync(join(kit, FILE), `${JSON.stringify(merged(was, JSON.parse(readFileSync(baseline, 'utf8')), why), null, 2)}\n`);
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [how, why] = process.argv.slice(2);
  if (how === '--accept' && !why?.trim()) { console.log('Say why it may grow: node scripts/shape.mjs --accept "<why>"'); process.exit(1); }
  const found = how === '--accept' ? [] : check();
  if (found.length) {
    console.log(`${found.length === 1 ? 'One thing' : `${found.length} things`} in Cairvio's own code got bigger or more tangled:`);
    for (const f of found) console.log(`  ${f}`);
    console.log('Put the new code in a file of its own, by what it is about. Or keep it, with why: node scripts/shape.mjs --accept "<why>"');
    process.exit(1);
  }
  if (how === '--accept' || how === '--update') { record(how === '--accept' ? why.trim() : null); console.log(`Recorded in ${FILE}.`); } else console.log('Nothing in Cairvio\'s own code got bigger or more tangled.');
}
