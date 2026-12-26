#!/usr/bin/env node
// The numbers that say whether the code is staying healthy, in one screen: npm run health. Reads the same settings as the
// gate (workflow/config/) and changes nothing. A number going the wrong way between two runs is a card.
import { qualityLines } from './lib/qualitytrends.mjs';
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { matchesAny } from './lib/glob.mjs';
import { codeTest } from './lib/lang.mjs';
import { allowanceUsed, limitOf, lineCount, measureOf, namedTextFiles, oversize } from './lib/size.mjs';
import { longFunctions, copiedFunctions } from './lib/funclen.mjs';
import { countPatterns } from './lib/ratchet.mjs';
import { seamRatchets, seamTrend, workPerCard } from './lib/seams.mjs';
import { optionalCounts, shapeEntries } from './lib/typeshapes.mjs';
import { wideFolders } from './lib/width.mjs';
import { shippedRecords } from './lib/codestate.mjs';
import { readSkips, recentSkips } from './lib/stepskip.mjs';
import { hookProblem } from './lib/hookcheck.mjs';
import { codeHotspots } from './lib/codestate.mjs';
import { hotspotLines } from './lib/hotspots.mjs';
import { readConfig } from './lib/config.mjs';
import { cmd, standalone, inMode } from './lib/standalone.mjs';
import { archHealth, listProposals } from './lib/proposals.mjs';
import { readdirSync } from 'node:fs';
import { namePathsInOutput } from './lib/names.mjs';
import { sourceReaders, sourceRoots, testAndSource, testsAdded } from './lib/testadvice.mjs';


process.chdir(execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim());
// each path it prints said by the project's name for it first, so the agent can say it that way (workflow/names.json)
const snapshot = process.argv.includes('--snapshot');
if (!snapshot) namePathsInOutput();
const config = readConfig();
const baseline = existsSync(config.baseline) ? JSON.parse(readFileSync(config.baseline, 'utf8')) : {};
const isCode = codeTest(config);
const inSize = (f) => matchesAny(f, config.size.include) && !matchesAny(f, ['tools/**']);
const files = new Map(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 << 20 })
  .split('\n').filter((f) => f && isCode(f) && inSize(f) && existsSync(f) && !matchesAny(f, config.skipFiles ?? [])).map((f) => [f, readFileSync(f, 'utf8')]));

const metrics = { seams: 0, optional: 0, cycles: 0, boundaries: 0 };
const max = config.functions?.maxLines ?? 60;
const long = Object.values(longFunctions(files, max));
const copies = copiedFunctions(files);
const row = (label, value) => !snapshot && console.log(`${label.padEnd(34)} ${value}`);
// first, how much one card has to touch: the number that rises when the code tangles, whatever the file sizes say (lib/seams.mjs)
const isSource = (f) => isCode(f) && inSize(f) && !matchesAny(f, [config.tests]);
const work = workPerCard(shippedRecords(process.cwd()), isSource);
if (work) row(`work per card (last ${work.cards} shipped)`, `median ${work.median} source files touched${work.added != null ? `, ${work.added.toFixed(1)} new files a card${work.addedOf < work.cards ? ` (counted on the last ${work.addedOf})` : ''}` : ''}`);
// over the files the gate counts (every code file under config.roots), so the seam, shape and width numbers are the gate's own
const gateFiles = config.seams?.length || config.shapes?.length || config.width ? new Map(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n')
  .filter((f) => f && config.roots.some((r) => f.startsWith(r + '/')) && isCode(f) && !matchesAny(f, config.skipFiles ?? []) && existsSync(f)).map((f) => [f, readFileSync(f, 'utf8')])) : null;
// the step backs the owner skipped to fix first, with their reasons (lib/stepskip.mjs): a part skipped twice is the next reshape
const skips = recentSkips(readSkips(process.cwd()));
const twice = [...new Set(skips.map((s) => s.part))].filter((p) => p && new Set(skips.filter((s) => s.part === p).map((s) => s.card)).size >= 2);
if (skips.length) row('step backs skipped (8 weeks)', `${skips.length}: ${skips.slice(0, 3).map((s) => `#${s.card} "${s.reason}"`).join('; ')}${twice.length ? `; skipped twice, the next reshape: ${twice.join(', ')}` : ''}`);
if (config.seams?.length) {
  const trend = seamTrend(countPatterns(gateFiles, seamRatchets(config.seams, { within: config.size.include, tests: config.tests })), baseline.seams);
  metrics.seams = trend.reduce((s,t) => s+t.now,0);
  row('seams: asked about outside kinds', trend.length ? trend.map((t) => `${t.name} ${t.now}${t.was == null ? ' (no baseline yet)' : t.way === 'same' ? '' : ` (baseline ${t.was}, ${t.way})`}`).join(', ') : 'no seam has asks or values to count');
}
const shapeList = gateFiles ? shapeEntries(config.shapes, (config.seams ?? []).filter((s) => gateFiles.has(s.interface))) : [];
if (shapeList.length) {
  const { counts } = optionalCounts(gateFiles, shapeList);
  metrics.optional = Object.values(counts).reduce((s,n) => s+n,0);
  const moved = Object.entries(counts).filter(([k, n]) => baseline.shapes?.[k] != null && n !== baseline.shapes[k]);
  row('optional fields in shared types', `${Object.values(counts).reduce((t, n) => t + n, 0)} in ${Object.keys(counts).length} types${moved.length ? `; changed: ${moved.map(([k, n]) => `${k} ${baseline.shapes[k]} -> ${n}`).join(', ')}` : ''}`);
}
function printSnapshot() {
  for (const key of ['cycles', 'boundaries']) metrics[key] = baseline[key] ? Object.keys(baseline[key]).length : 0;
  console.log(JSON.stringify({ ...metrics, long: long.length, copies: copies.length }));
}
if (snapshot) { printSnapshot(); process.exit(0); }
for (const line of qualityLines(shippedRecords(process.cwd()))) console.log(line);
if (config.width) {
  const wide = Object.entries(wideFolders([...gateFiles.keys()], { max: config.width.max ?? 25, include: config.width.include ?? config.size.include })).sort((a, b) => b[1] - a[1]);
  row(`folders over ${config.width.max ?? 25} files`, wide.length ? `${wide.length}: ${wide.slice(0, 3).map(([f, n]) => `${f} ${n}`).join(', ')}` : 0);
}
row('code files', `${files.size}, ${[...files.values()].reduce((n, t) => n + lineCount(t), 0)} lines`);
const sizeMax = limitOf(config.size, measureOf(baseline));
row(`files over ${sizeMax} lines${baseline.sizeMeasure === 'work' ? ' of work' : ''}`, Object.keys(oversize(files, sizeMax, measureOf(baseline))).length);
// what the big files took of their allowance, card by card (size.allowance; lib/size.mjs): adding up to a split card
const used = Object.entries(allowanceUsed(baseline.allowed)).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
if (used.length) row('allowance used by big files', used.slice(0, 4).map(([f, n]) => `${f} ${n} of ${config.size.allowanceTotal ?? (config.size.allowance ?? 0) * 5} (cards ${baseline.allowed[f].map((r) => (r.card ? `#${r.card}` : '?')).join(', ')})`).join('; '));
row(`functions of ${max} lines or more`, `${long.length} (${long.filter((n) => n >= 100).length} of 100 or more)`);
row('functions copied word for word', copies.length ? `${copies.length}: ${copies.slice(0, 5).map((g) => g.join(' = ')).join('; ')}${copies.length > 5 ? '; ...' : ''}` : 0);
// over the code and the stylesheets and pages a ratchet names, as the gate counts them
const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter((f) => f && existsSync(f));
const ratchetFiles = new Map([...listed.filter((f) => isCode(f) && config.roots.some((r) => f.startsWith(r + '/'))), ...namedTextFiles(listed, (config.ratchets ?? []).flatMap((r) => r.include ?? []), matchesAny)]
  .filter((f) => !matchesAny(f, config.skipFiles ?? [])).map((f) => [f, readFileSync(f, 'utf8')]));
for (const [name, n] of Object.entries(countPatterns(ratchetFiles, config.ratchets, isCode))) row(name, `${n}${baseline.ratchets?.[name] != null ? ` (baseline ${baseline.ratchets[name]})` : ''}`);
const tests = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n')
  .filter((f) => f && matchesAny(f, [config.tests]) && !f.startsWith('workflow/tests/') && existsSync(f)).map((f) => [f, lineCount(readFileSync(f, 'utf8'))]).sort((x, y) => y[1] - x[1]);
const codeLines = [...files.values()].reduce((n, t) => n + lineCount(t), 0);
const testLines = tests.reduce((n, [, l]) => n + l, 0);
row('test files', `${tests.length}, ${testLines} lines (${codeLines ? (testLines / codeLines).toFixed(1) : 0} per line of code)${tests.length ? `; biggest: ${tests.slice(0, 3).map(([f, l]) => `${f} ${l}`).join(', ')}` : ''}`);
// how fast the tests grow (the last 30 days of commits), and the tests that read the source as text: a clean-up's first list
const { isTest } = testAndSource(config);
const gitText = (...args) => { try { return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 512 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return ''; } };
const commits = Number(gitText('rev-list', '--count', '--no-merges', '--since=30.days', 'HEAD').trim()) || 0;
if (commits) {
  // a moved or merged test file is a rename, not a new file; test folders and test-named files of every language the kit installs
  const a = testsAdded(gitText('-c', 'core.quotePath=false', 'log', '--no-merges', '--since=30.days', '--format=commit %H', '-p', '-M', '--unified=0', '--',
    ':(glob)**/*.test.*', ':(glob)**/*.spec.*', ':(glob)**/*_test.*', ':(glob)**/test_*.py', ':(glob)**/tests/**'), isTest);
  row('tests added (last 30 days)', `${commits} commits: ${a.files} new test files (${(a.files / commits).toFixed(1)} a commit), ${a.tests >= 0 ? `${a.tests} tests more` : `${-a.tests} tests fewer`} (${(a.tests / commits).toFixed(1)} a commit)`);
}
const readers = sourceReaders(new Map(tests.map(([f]) => [f, readFileSync(f, 'utf8')])), sourceRoots(config));
row('tests that read the source as text', readers.length ? inMode`${readers.length}: ${readers.slice(0, 8).map((r) => r.file).join(', ')}${readers.length > 8 ? `, and ${readers.length - 8} more` : ''} (a clean-up starts here: workflow/guides/TESTS-CLEANUP.md)` : 0);
row('import circles / untested files', `${(baseline.cycles ?? []).length} / ${(baseline.untested ?? []).length} in the baseline`);
row('layer exceptions in the baseline', (baseline.boundaries ?? []).length);
// what the baseline does not record yet: a change that did not touch them passed, so they pile up unseen until the next
// --update-baseline takes them all as that card's (gate.mjs --unrecorded counts as the gate does)
try {
  const gateCmd = standalone?.cliBin ? [standalone.cliBin, 'gate', '--unrecorded'] : ['workflow/tools/gate.mjs', '--unrecorded'];
  const out = execFileSync(process.execPath, gateCmd, { encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const open = out.split('\n').filter((l) => /^ {2}\S/.test(l));
  row('not recorded in the baseline', open.length ? `${open.length}; look at each now, while it is new, and fix it or record it on its own card:` : 0);
  for (const l of open.slice(0, 12)) console.log(`  ${l.trim()}`);
  if (open.length > 12) console.log(inMode`  and ${open.length - 12} more: node workflow/tools/gate.mjs --unrecorded`);
} catch { row('not recorded in the baseline', inMode`not counted (node workflow/tools/gate.mjs --unrecorded)`); }
row('module map', archHealth({ map: config.modules, proposals: listProposals({ existsSync, readdirSync, readFileSync }), baseline }));
row('stale doc references in the baseline', (baseline.docs ?? []).length);
// the prices in docs/STACK.md (hosts, AI models) go stale: say when they were last looked up
const checked = existsSync('docs/STACK.md') ? /Prices checked:\s*(\d{4}-\d{2}-\d{2})/.exec(readFileSync('docs/STACK.md', 'utf8'))?.[1] : null;
if (checked) { const days = Math.floor((Date.now() - Date.parse(checked)) / 86_400_000); row('prices in docs/STACK.md', `checked ${checked}, ${days} days ago${days > 90 ? ': look them up again (hosts, AI models) and update the page' : ''}`); }
if (baseline.quality) row('quality score in the baseline', `${baseline.quality.pass}${baseline.quality.total != null ? ' of ' + baseline.quality.total : ''}`);
// what Dependabot waits with (security alerts, updates to take, look at or hold): the same line /work starts with
if (!process.argv.includes('--offline')) {
  try {
    const cmd = standalone?.cliBin ? [standalone.cliBin, 'updates', '--short'] : ['workflow/tools/updates.mjs', '--short'];
    const line = execFileSync(process.execPath, cmd, { encoding: 'utf8', timeout: 40_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    row('dependency updates', line.replace(/^updates: /, ''));
  } catch { row('dependency updates', `not checked (${cmd('updates')})`); }
}
// the stop points must start: a hook script that cannot load lets every commit, push and main-folder edit through (lib/hookcheck.mjs)
row('stop points', hookProblem('.') ?? 'start');
// what the state of the code says to work on, each with the principle behind it (lib/hotspots.mjs); the code health goal names the same
console.log(`\n${hotspotLines(codeHotspots(process.cwd(), config))}`);
