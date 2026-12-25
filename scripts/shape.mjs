#!/usr/bin/env node
// Cairvio's own check on Cairvio's own code: a file or function that is too big may not grow, and parts may not get tangled
// further. It runs the gate's own counting modules directly on the repo, with no temp copy or throwaway git repo, so it stays
// fast even as the codebase grows. What is too big or tangled today is recorded in scripts/shape-baseline.json; smaller is always fine.
//   node scripts/shape.mjs                  what grew or got tangled since it was recorded; fails when something did (< 1 second)
//   node scripts/shape.mjs --accept "<why>" record it as it is now, with the reason
//   node scripts/shape.mjs --update         record what got smaller, so it can't grow back
// npm run test:quick checks it (tests/shape.test.mjs), here and on GitHub.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unrecorded } from '../payload/workflow/tools/lib/baselineparts.mjs';
import { findViolations } from '../payload/workflow/tools/lib/boundaries.mjs';
import { DEFAULTS, withDefaults } from '../payload/workflow/tools/lib/config.mjs';
import { buildGraphFromCache, cleanBlobShas, longFunctionsFromCache, openAnalysisCache, oversizeFromCache } from '../payload/workflow/tools/lib/gatecache.mjs';
import { globToRegExp, matchesAny } from '../payload/workflow/tools/lib/glob.mjs';
import { keepsTypeBraces, projectAliases } from '../payload/workflow/tools/lib/graph.mjs';
import { codeTest } from '../payload/workflow/tools/lib/lang.mjs';
import { limitOf, measureOf } from '../payload/workflow/tools/lib/size.mjs';
import { folderCycles, groupKey, importCycles } from '../payload/workflow/tools/lib/structure.mjs';

const kit = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'scripts/shape-baseline.json';
/** What is looked at. The rest of the gate is for projects: it asks for tests, docs and services this repository has in its own way. */
const PARTS = ['sizes', 'functions', 'boundaries', 'cycles', 'folderCycles'];
const CODE = ['app/src/**/*.ts', 'app/src/**/*.tsx', 'src/**/*.mjs', 'payload/workflow/tools/**/*.mjs', 'payload/workflow/scripts/**/*.mjs', 'modules/**/*.mjs'];
const ROOTS = ['app/src', 'src', 'payload/workflow/tools', 'payload/workflow/scripts', 'modules'];
/** So many lines may come beside what is recorded, as in the gate: a small repair in a big file is no reason to split it. */
export const SLACK = 5;

const config = () => withDefaults({
  roots: ROOTS,
  size: { include: CODE }, functions: { include: CODE }, untested: null, naming: null, budget: null,
  boundaries: [
    { name: 'the engine works without a window', why: 'What Cairvio does with a project can be tested without opening a window', from: 'app/src/engine/**', forbid: ['app/src/main/**', 'app/src/renderer/**'] },
    { name: 'the window asks, and does nothing itself', why: 'It reaches the computer only through the main process', from: 'app/src/renderer/**', forbid: ['app/src/engine/**', 'app/src/main/**'] },
    { name: 'what both sides share stands alone', why: 'Both sides read it', from: 'app/src/shared/**', forbid: ['app/src/engine/**', 'app/src/main/**', 'app/src/renderer/**'] },
  ],
}, DEFAULTS);

/**
 * Git without what a hook or a person's own settings say. Stripping GIT_* keeps GIT_DIR/GIT_INDEX_FILE/GIT_CONFIG_GLOBAL
 * out of the read-only ls-files call, and GIT_CONFIG_NOSYSTEM avoids system-wide ignore rules.
 */
const cleanEnv = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.toUpperCase().startsWith('GIT_'))), GIT_CONFIG_NOSYSTEM: '1' });

/** Measures the repo directly in-place using the gate's own pure library functions and blob-SHA cache. */
function measure(root = kit) {
  const cfg = config();
  const baselinePath = join(root, FILE);
  const was = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : null;
  const baseline = { boundaries: [], sizes: {}, docs: [], ...(was ?? {}) };
  const env = cleanEnv();
  const shas = cleanBlobShas(root, ROOTS, env);
  const listed = execFileSync('git', ['-c', 'core.excludesFile=', 'ls-files', '-z', '-co', '--exclude-standard', '--', ...ROOTS], { cwd: root, env, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0');
  const isCode = codeTest(cfg);
  const codePaths = [];
  const others = [];
  for (const f of new Set(listed)) {
    if (!f || !ROOTS.some((r) => f.startsWith(`${r}/`))) continue;
    // Clean tracked blobs are guaranteed to exist on disk (deleted files were removed from `shas` by git diff)
    if (!shas.has(f) && !existsSync(join(root, f))) continue;
    if (isCode(f)) codePaths.push(f);
    else others.push(f);
  }
  const readIf = (f) => { const abs = join(root, f); return existsSync(abs) ? readFileSync(abs, 'utf8') : null; };
  const keepBraces = keepsTypeBraces(cfg.apps, readIf);
  const commonDir = (() => { try { return execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } })();
  const cache = openAnalysisCache(commonDir ? join(commonDir, 'cairvio-analysis-cache.json') : null, { keepBraces });
  const textCache = new Map();
  const readText = (f) => { if (!textCache.has(f)) textCache.set(f, readFileSync(join(root, f), 'utf8')); return textCache.get(f); };
  const getAnalysis = (f) => cache.get(f, shas.get(f), () => readText(f));
  const graph = buildGraphFromCache(codePaths, others, { aliases: projectAliases(cfg.apps, readIf), keepBraces, getAnalysis, readText });
  const isTest = (f) => globToRegExp(cfg.tests).test(f);
  const sizeLimit = limitOf(cfg.size, measureOf(baseline));
  const sizes = oversizeFromCache(codePaths.filter((f) => matchesAny(f, cfg.size.include)), sizeLimit, baseline, getAnalysis, readText, isCode);
  const functions = longFunctionsFromCache(codePaths.filter((f) => matchesAny(f, cfg.functions.include)), cfg.functions.maxLines, getAnalysis);
  const boundaries = findViolations(graph, cfg.boundaries).map((v) => v.key).sort();
  const cycles = importCycles(graph.imports).map((g) => g.join(' <-> '));
  const inSource = (f) => matchesAny(f, cfg.size.include) && !isTest(f);
  const loops = folderCycles(new Map([...graph.imports].filter(([f]) => inSource(f)).map(([f, tos]) => [f, tos.filter(inSource)]))).map((l) => l.folders.join(' <-> '));
  cache.save();
  const now = { sizeMeasure: 'work', sizes, functions, boundaries, cycles, folderCycles: loops };
  const items = unrecorded(baseline, now, groupKey);
  const out = items.length ? `unrecorded: ${items.length} exceptions\n${items.map((x) => `  ${x.part}: ${x.line}`).join('\n')}` : 'unrecorded: none, the baseline records every exception today';
  return { was, now, out };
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
export const check = (root = kit) => { const { out, was } = measure(root); return worse(out, was); };

/** The new record. Without a reason nothing goes up: also the few lines that pass may not add up. */
export function merged(was, now, why) {
  const sorted = (obj) => Object.fromEntries(Object.keys(obj).sort().map((k) => [k, obj[k]]));
  const lower = (part) => (Array.isArray(now[part]) || !was ? (Array.isArray(now[part]) ? now[part] : sorted(now[part])) : sorted(Object.fromEntries(Object.entries(now[part]).map(([k, n]) => [k, Math.min(n, was[part][k] ?? n)]))));
  const kept = Object.fromEntries(PARTS.filter((p) => p in now).map((p) => [p, why ? (Array.isArray(now[p]) ? now[p] : sorted(now[p])) : lower(p)]));
  return { sizeMeasure: now.sizeMeasure, ...kept, why: [...(was?.why ?? []), ...(why ? [why] : [])] };
}

/** Records the code as it is now, only the parts looked at here. */
function record(why) {
  const { was, now } = measure(kit);
  writeFileSync(join(kit, FILE), `${JSON.stringify(merged(was, now, why), null, 2)}\n`);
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
