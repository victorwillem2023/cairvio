#!/usr/bin/env node
// The gate: one command that checks a change with scripts, no AI. Quiet when it passes (one line per
// check), and on a failure it prints only what failed, with file and line, so reading it costs few tokens.
//   node workflow/tools/gate.mjs            layer rules, file size, typecheck, tests the change can reach
//   node workflow/tools/gate.mjs --all      the same, with the whole test suite
//   node workflow/tools/gate.mjs --ship     what /ship runs: the whole suite in the pilot and production phases, the tests the
//                                           change reaches in a prototype (workflow/levels.json; npm run phase)
//   --kit                     also the kit's own tests (workflow/tests/**), which otherwise run only when the machinery changed
//   node workflow/tools/gate.mjs --list     only print which tests the change reaches
//   --fresh       run the picked tests even when they passed before with the same code (lib/testcache.mjs: skipped otherwise)
//   node workflow/tools/gate.mjs --update-baseline   accept today's exceptions (rules and sizes) as the baseline
//   --allow-growth "<reason>"   with --update-baseline: accept a bigger number (a pure refactor); the reason is printed
//   --take <part,part>          with --update-baseline: record only these parts (a card's own exceptions; lib/baselineparts.mjs)
//   --unrecorded                list what the baseline does not record yet, and write nothing (npm run health)
//   (project steps from the config: `checks`, `together`, `copies`; a secret in the change fails too. See README.md, *What it checks*)
//   (the gate also fails when docs/MAP.md is out of date: run npm run map; when an OpenCode command is missing or stale: npm run harness;
//   or when a doc names a missing file or npm script)
//   --advice      only print the advice lines (security-review, hostile-input test, SQL built from a value, a route with no refusal test, a missing push guard) (a full run prints them at the end; they never fail the gate)
//   --ok-loosened the owner, in their own terminal: accept what this change loosens in the code rules (lib/loosened.mjs)
//   --base <ref>  compare with this commit instead of where the branch left main (lib/branch.mjs changeBase)
//   --stops       what each check stopped and how long it took, over the runs kept on this computer (lib/gatelog.mjs)
//   --said [check]  all that a check said when it last failed here: a failure prints only what failed (lib/said.mjs, lib/onlyfailed.mjs)
//   --only <files> one builder of several: the type errors in these files only, and the tests that reach them (lib/only.mjs)
//   --ship        what /ship runs (the phase says how much); a pass is recorded, and a second --ship on the same files stops at once
// Project settings live in workflow/config/; nothing here knows about the project.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import './lib/frommain.mjs'; // a session folder with an older kit than the main folder's: the main folder's copy runs instead (lib/frommain.mjs)
import { checkPackages, describeMissing, packagesFix } from '../../workflow/scripts/packages.mjs';
import { gateOnlySettings, KIT_TESTS, testPlan } from './lib/testplan.mjs'; import { sourceRoots, testAdvice } from './lib/testadvice.mjs';
import { errorRuleFindings, notRead } from './lib/errorrules.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { affectedTests, keepsTypeBraces, projectAliases } from './lib/graph.mjs';
import { buildGraphFromCache, cleanBlobShas, copiedFunctionsFromCache, deepFunctionsFromCache, longFunctionsFromCache, openAnalysisCache, sizeSetupFromCache } from './lib/gatecache.mjs';
import { bare } from './lib/docblocks.mjs'; import { flakyNow, recordPaths, runTests, testTimeLines } from './lib/testrun.mjs'; import { inTurn } from './lib/turns.mjs'; import { addedLineNumbers, fixedWaits } from './lib/waits.mjs';
import { findViolations, newViolations, violationLine } from './lib/boundaries.mjs';
import { mapProblems, moduleLine, moduleViolations, ownsRatchets, shapeLine, shapeProblems, staleNotes } from './lib/modules.mjs';
import { byKind, isPlumbing, plumbingIn, limitOf, namedTextFiles, lineCount, measureOf, oversize, sizeSetup, switchToWork, sizeVerdict, takeAllowance, updateSizes, sizeNote, workLineCount } from './lib/size.mjs';
import { globToRegExp, matchesAny } from './lib/glob.mjs';
import { securityAdvice, addedLines } from './lib/securityscan.mjs';
import { hostileAdvice } from './lib/hostilecheck.mjs';
import { addedRanges, reuseFails, reuseFindings, withoutOwnHome } from './lib/likeness.mjs';
import { codeFiles } from './lib/flows.mjs';
import { commentRefs, findStaleRefs, placesOf, newStaleRefs, staleKey } from './lib/docrefs.mjs';
import { diagramProblems, diagramsIn } from './lib/diagram.mjs';
import { codeTest } from './lib/lang.mjs';
import { copiedTests } from './lib/funclen.mjs';
import { folderCycles, groupKey, importCycles, untestedDiagnostic, untestedFiles } from './lib/structure.mjs'; import { appSteps } from './lib/apps.mjs';
import { clashAdvice, clashes, claimOf, stackOf } from './lib/claims.mjs'; import { changedIn, mainOf, neverIn, sessionClaims, specOf } from './lib/sessionclaims.mjs'; import { settleAhead } from './lib/ahead.mjs'; import { gatePassAdvice, gatePassOf, isTreeish, recordGatePass, recordShipPass, recordShipTime, shipPassAdvice, shipPassOf, takePasses, treeOf, unchanged, untrackedInputs } from './lib/shippass.mjs'; import { onlyCheck, onlyFiles } from './lib/only.mjs'; import { longRowLine, longRuleRows, newLongRuleRows, ruleTestProblems } from './lib/rulerows.mjs';
import { parseScore, qualityVerdict } from './lib/quality.mjs'; import { unreadIn } from './lib/unread.mjs'; import { codeBefore, HELD, heldBaseline } from './lib/newcode.mjs'; import { onlyFailed } from './lib/onlyfailed.mjs'; import { allSaid, sayFailed } from './lib/said.mjs';
import { countPatterns, risen } from './lib/ratchet.mjs';
import { doorRules, seamRatchets, sharedNames } from './lib/seams.mjs';
import { contractProblems, contractsOf } from './lib/contracts.mjs';
import { grownShapes, newShapes, optionalCounts, shapeEntries } from './lib/typeshapes.mjs';
import { wideFolders, widened } from './lib/width.mjs';
import { addedDependencies, removedDependencies, unnamedDependencies } from './lib/deps.mjs';
import { changeSize, outgrewLine, reviewLine } from './lib/reviewdue.mjs'; import { parseNumstat } from './lib/shipped.mjs'; import { reviewContext } from './lib/reviewcontext.mjs';
import { captureCheckEvidence } from './lib/history-session.mjs';
import { unlisted } from './lib/envcheck.mjs';
import { nodeOutOfStep, tofuUnpinned, unpinnedTools } from './lib/versions.mjs';
import { namingProblems } from './lib/naming.mjs';
import { policySteps, dataAdvice, unacceptedLoosenings } from './lib/policy.mjs';
import { dueChecks, missingPartners, touchesApp } from './lib/checks.mjs'; import { FILE as RUNS_FILE, readRuns, recordRun, stopLines } from './lib/gatelog.mjs';
import { secretsIn, envFiles } from './lib/secrets.mjs'; import { changeBase, MAIN } from './lib/branch.mjs';
import { FILE as LEGACY_LEVELS, levelOf, loosenedLine, PRESETS, readLevels } from './lib/levels.mjs';
import { appsOf, surfacesOf } from './lib/surfaces.mjs'; import { viewsCheck } from './lib/views.mjs'; import { lines } from './lib/text.mjs'; import { useFolderEnv } from './lib/folderenv.mjs'; import { localLinkDeps, localLinkLock } from './lib/workspace.mjs';
import { configFrom, DEFAULTS, FILES as CONFIG_FILES, isConfigFile, readConfig } from './lib/config.mjs'; import { cmd, standalone, inMode } from './lib/standalone.mjs';
import { OK_FILE as LEGACY_OK, acceptText, loosenedSince, notAccepted } from './lib/loosened.mjs';
import { cantPick, parsePackage } from './lib/jsproject.mjs';
import { takeParts, unrecorded, withParts } from './lib/baselineparts.mjs';

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
process.chdir(root);
// the folder's .env decides, never a PORT or data folder left set in the shell: the tests and checks started below go by it (lib/folderenv.mjs)
if (!process.env.CI) useFolderEnv(root);
const config = readConfig();
const LEVELS_FILE = standalone ? '.cairvio/levels.json' : LEGACY_LEVELS;
const OK_FILE = standalone ? '.cairvio/loosened-ok.json' : LEGACY_OK;
// the owner's accepted loosenings are a setting, like workflow/levels.json: no test is picked for them, also in an older config
if (Array.isArray(config.ignoreChanged) && !config.ignoreChanged.includes(OK_FILE)) config.ignoreChanged = [...config.ignoreChanged, OK_FILE];
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
// (a --base git does not have, such as the commit before a forced push on GitHub, is left out and said: the usual base is used)
const baseAsked = args.includes('--base') ? args[args.indexOf('--base') + 1] : null;
// a commit, or a tree: --finish passes the tree gate:ship passed on (lib/shippass.mjs), so only what differs from it is checked
const baseKnown = !baseAsked || isTreeish('.', baseAsked);
if (!baseKnown) console.log(`note: --base ${baseAsked} is not a commit or tree here, so the change is compared with where the branch left main`);
const baseArg = baseKnown ? baseAsked : null;
// the levels in force (workflow/levels.json); --ship is /ship's run: the whole suite in pilot and production, the tests the change
// reaches in a prototype (lib/levels.mjs, the phase's `ship`)
// standalone: the same names cairvio.json was checked against, before the runtime left out checks the project cannot run
const knownChecks = standalone
  ? [...new Set([...(DEFAULTS.checks ?? []).map((c) => c.name), ...(config.checks ?? []).map((c) => c.name)])]
  : (config.checks ?? []).map((c) => c.name);
const levels = readLevels(existsSync(LEVELS_FILE) ? readFileSync(LEVELS_FILE, 'utf8') : null, knownChecks);
const wholeSuite = flag('--all') || (flag('--ship') && levels.ship === 'all');

// (git's warnings stay out of the output: on Windows "LF will be replaced by CRLF" came once per file and hid the failure; an error still carries what git said)
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const runsFile = () => `${git('rev-parse', '--path-format=absolute', '--git-common-dir')}/${RUNS_FILE}`;
// a git call that may fail (no origin yet, say): no output on stderr, null instead
const gitOk = (...a) => { try { return execFileSync('git', a, { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };

// --stops: what each check stopped so far and the time it took, nothing run
if (flag('--said')) { console.log(allSaid(root, args[args.indexOf('--said') + 1])); process.exit(0); }
if (flag('--stops')) { console.log(stopLines(readRuns(runsFile())).join('\n')); process.exit(0); }

// what the change is compared with: --base, or where this branch left main (no commit yet: git's empty tree, all new)
// gate:ship on exactly the files it passed on before (lib/shippass.mjs) tells nothing new: said, and not run again
const shipTree = !standalone && flag('--ship') && !process.env.CI ? (() => { try { return treeOf('.'); } catch { return null; } })() : null;
// (a pass recorded before the review: line was kept with it runs again, so /ship gets that line)
if (shipTree && !flag('--fresh') && shipPassOf('.') === shipTree && shipPassAdvice('.').some((l) => l.startsWith('review:'))) {
  for (const l of shipPassAdvice('.')) console.log(l.startsWith('review:') ? reviewAdvice() : l);
  console.log('gate:ship passed on exactly these files already: not run again (a change, or --fresh, runs it)');
  process.exit(0);
}
// a session folder from where it left the local main, main itself from where it left GitHub's copy (lib/branch.mjs changeBase)
const base = baseArg ?? changeBase(gitOk) ?? (gitOk('rev-parse', '--verify', 'HEAD') ? 'HEAD' : '4b825dc642cb6eb9a060e54bf8d69288fbee4904');
process.env.CAIRVIO_GATE_BASE = base; // what the tools it starts compare with too (lint.mjs)
// Check the tracked report before Knip can mistake a deletion for a first run.
if (standalone) {
  const file = '.cairvio/unused-baseline.json';
  const previous = gitOk('show', `${base}:${file}`);
  if (previous != null) {
    if (!existsSync(file)) throw Error(file + ' was deleted. Restore the tracked baseline.');
    const known = new Set(JSON.parse(previous).unused);
    const added = JSON.parse(readFileSync(file, 'utf8')).unused.filter(item => !known.has(item));
    if (added.length) throw Error(file + ' newly accepts ' + added.slice(0, 3).join(', '));
  }
}
// --ok-loosened: the owner accepts what this change loosens in the code rules (lib/loosened.mjs), typed in their own terminal
if (flag('--ok-loosened')) await okLoosened();
async function okLoosened() {
  const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
  const open = unacceptedLoosenings({ config, gitOk, base, readText: read, write: (p, t) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); } });
  if (!open.length) { console.log('nothing loosened that you have not accepted'); process.exit(0); }
  console.log(`This change loosens the code rules:\n${open.map((l) => `  ${l}`).join('\n')}`);
  if (!process.stdin.isTTY || process.env.CI) { console.log('Only the owner accepts this, typing in their own terminal (no pipe, no agent).'); process.exit(1); }
  const { createInterface } = await import('node:readline/promises');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = (await rl.question('Accept these? Type yes: ')).trim().toLowerCase();
  rl.close();
  if (answer !== 'yes') { console.log('not accepted'); process.exit(1); }
  mkdirSync(dirname(OK_FILE), { recursive: true });
  writeFileSync(OK_FILE, acceptText(open, read(OK_FILE), new Date().toISOString().slice(0, 10)));
  console.log(`accepted: ${OK_FILE} records it; commit it with the change`);
  process.exit(0);
}
// the plain gate on exactly the files, base, flags and .env it passed on before tells nothing new either; nor after gate:ship passed
// on those files (it runs more). Said, and not run again: a session ran it six times, the same files four of them
const resolvedBase = gitOk('rev-parse', '--verify', `${base}^{commit}`) || base;
const quickFlags = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--fresh') continue;
  if (args[i] === '--base' && i + 1 < args.length) { quickFlags.push('--base', resolvedBase); i++; continue; }
  quickFlags.push(args[i]);
}
const quickKey = (!flag('--ship') || standalone) && !process.env.CI && !standalone?.noRecordPass && (!standalone || standalone.passKey) ? (() => {
  try { return [treeOf('.'), resolvedBase, quickFlags.join(' '), untrackedInputs('.'), ...(standalone?.passKey ? [standalone.passKey] : [])].join(' '); } catch { return null; }
})() : null;
// (a final check that runs ahead on these files is waited for, and one on other files stops: lib/ahead.mjs)
if (standalone && flag('--ship') && quickKey) settleAhead('.', quickKey, { fresh: flag('--fresh') });
if (!process.env.CI && quickKey && !flag('--fresh')) {
  if (gatePassOf('.') === quickKey) { for (const l of gatePassAdvice('.')) console.log(l); console.log('gate passed on exactly these files already: not run again (a change, or --fresh, runs it)'); process.exit(0); }
  if (!standalone && !args.length && shipPassOf('.') === quickKey.split(' ')[0]) { console.log('gate:ship passed on exactly these files already: not run again (a change, or --fresh, runs it)'); process.exit(0); }
}
const said = []; // the advice this run says, kept with its pass so a skipped run says it again
function listFiles() {
  const all = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(Boolean);
  return all.filter((f) => config.roots.some((r) => f.startsWith(r + '/')) && !matchesAny(f, config.skipFiles) && existsSync(f));
}

function changedFiles() {
  const diff = git('diff', '--name-only', '--diff-filter=d', base).split('\n');
  const fresh = git('ls-files', '--others', '--exclude-standard').split('\n');
  return [...new Set([...diff, ...fresh])].filter(Boolean);
}

const isCode = codeTest(config);
const files = new Map();
const others = [];
for (const f of listFiles()) {
  if (isCode(f)) files.set(f, readFileSync(f, 'utf8'));
  else others.push(f);
}
const readIf = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
const keepBraces = keepsTypeBraces(config.apps, readIf), commonDir = gitOk('rev-parse', '--path-format=absolute', '--git-common-dir');
const analysisCache = openAnalysisCache(commonDir ? `${commonDir}/cairvio-analysis-cache.json` : null, { keepBraces }), blobShas = cleanBlobShas(root, config.roots);
const getAnalysis = (f) => analysisCache.get(f, blobShas.get(f), () => files.get(f));
const graph = buildGraphFromCache([...files.keys()], others, { aliases: projectAliases(config.apps, readIf), keepBraces, getAnalysis, readText: (f) => files.get(f), files }); // @/ imports followed too
const isTest = (f) => globToRegExp(config.tests).test(f);
// a test the settings don't know would never be picked: then the project's own command runs them all
const allTests = standalone?.language === 'typescript' && config.testPicking ? cantPick('.', config.commands.testAll, (f) => graph.files.has(f) && isTest(f)) : null;
if (allTests) { config.testPicking = false; standalone.testPickingReason = `all of them: ${allTests}`; }

const baselineFile = config.baseline;
const emptyBaseline = { boundaries: [], sizes: {}, docs: [] };
const recorded = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : emptyBaseline;
let baseline = standalone ? { ...emptyBaseline, ...recorded } : recorded;
// the stylesheets and pages a size or ratchet glob names by their ending, read beside the code (lib/size.mjs)
const textFiles = new Map([...files, ...namedTextFiles(others, [...(config.size?.include ?? []), ...(config.ratchets ?? []).flatMap((r) => r.include ?? [])], matchesAny)
  .filter((f) => statSync(f).size < 1_000_000).map((f) => [f, readFileSync(f, 'utf8')])]);
const { sizeFiles, sizes, limit: SIZE_LIMIT, allow: ALLOW } = sizeSetupFromCache(textFiles, config.size, baseline, matchesAny, getAnalysis, isCode); // work lines and the allowance (lib/size.mjs)
// long functions (only when `functions` is set in the config): name -> lines, kept by the same ratchet as the file sizes
const funcs = config.functions ? longFunctionsFromCache([...files.keys()].filter((f) => matchesAny(f, config.functions.include)), config.functions.maxLines, getAnalysis) : null;
const counts = countPatterns(textFiles, config.ratchets, isCode);
if (standalone) baseline.ratchets = { ...Object.fromEntries(Object.keys(counts).map(name => [name, 0])), ...baseline.ratchets };
// each seam's asks ("which kind is this?") outside its own files (lib/seams.mjs): name -> count, a ratchet in every phase
const seamCounts = config.seams?.length ? countPatterns(files, seamRatchets(config.seams, { within: config.size?.include, tests: config.tests })) : null;
// shared types and their optional fields (`shapes`, and each seam's interface; lib/typeshapes.mjs), and folders over `width.max` files (lib/width.mjs)
const shapeList = shapeEntries(config.shapes, (config.seams ?? []).filter((s) => files.has(s.interface))); // a seam's interface not written yet is not read
const shapes = shapeList.length ? optionalCounts(files, shapeList) : null;
const wide = config.width ? wideFolders([...files.keys()], { max: config.width.max ?? 25, include: config.width.include ?? config.size?.include }) : null;
const only = (globs) => new Map([...files].filter(([f]) => matchesAny(f, globs)));
// `if`s and loops nested too deep (only when `functions.maxDepth` is set): name -> depth, the same ratchet as the long functions
const depths = config.functions?.maxDepth ? deepFunctionsFromCache([...files.keys()].filter((f) => matchesAny(f, config.functions.include)), config.functions.maxDepth, getAnalysis) : null;
// files that import each other in a circle: one line per circle
const cycles = importCycles(graph.imports).map((g) => g.join(' <-> '));
// folders side by side that import each other in a circle through their files, with no file circle to show it
// (only in the source the size check reads, tests left out: the kit's own workflow/ folders are not the project's)
const inSource = (f) => matchesAny(f, config.width?.include ?? config.size?.include ?? ['src/**']) && !isTest(f); // a test beside the code links no folders
const folderLoops = folderCycles(new Map([...graph.imports].filter(([f]) => inSource(f)).map(([f, tos]) => [f, tos.filter(inSource)])));
const known = (list, k) => (list ?? []).some((b) => groupKey(b) === groupKey(k)); // a baseline line in another order, after a move, is the same
// source files no test reaches (only when `untested` is set, and only where the gate can follow imports into the tests)
const untested = config.untested && (config.testPicking !== false || standalone?.langSupportsPicking) ? untestedFiles(graph, (f) => matchesAny(f, config.untested.include) && !matchesAny(f, config.untested.ignore ?? []), isTest) : null;
// functions with the same body in two places (only when `copies` is set): one line per group, a new line fails
const copies = config.copies ? copiedFunctionsFromCache([...files.keys()].filter((f) => matchesAny(f, config.copies.include ?? config.functions?.include ?? config.size.include)), config.copies.minLines ?? 6, getAnalysis).map((g) => [...g].sort().join(' = '))
  .concat(config.copies.tests ? copiedTests(only(config.copies.tests), config.copies.minLines ?? 6).map((g) => g.join(' ~ ')) : []).sort() : null;
analysisCache.save();
const violations = findViolations(graph, [...(config.boundaries ?? []), ...doorRules(config.seams, { tests: config.tests })]); // a seam's door is a layer rule
// the module map the owner chose (`modules`, /arch design; lib/modules.mjs): imports outside a module's `uses`, past a door, or of a package it may not load
const moduleMap = config.modules?.list?.length ? config.modules : null;
const moduleBreaks = moduleMap ? moduleViolations(graph, moduleMap, { isTest }) : [];
// a rule a module owns, written again outside it: each `owns` entry with patterns, counted like a ratchet (baseline `owns`)
const ownsList = moduleMap ? ownsRatchets(moduleMap, { within: config.size?.include, tests: config.tests, files: files.keys() }) : [];
const ownsCounts = ownsList.length ? countPatterns(files, ownsList) : null;
// the folders follow the map: a module is one folder, and a code file beside the modules is in one (baseline `moduleShape`)
const shape = moduleMap ? shapeProblems(moduleMap, files.keys(), { isTest }) : [];
const newShape = moduleMap && 'moduleShape' in baseline ? shape.filter((k) => !baseline.moduleShape.includes(k)) : [];
// the contract tests (tests/contracts/): each reaches every kind of its seam, or says why it skips one (lib/contracts.mjs)
const contracts = config.seams?.length && config.tests ? contractsOf(graph, config.seams, isTest) : null;
// names that break the project's conventions (only when `naming` is set): one key per name, a new one fails
const readText = (f) => (existsSync(f) && ((standalone && f === baselineFile) || statSync(f).size < 2_000_000) ? readFileSync(f, 'utf8') : null);
const naming = config.naming ? namingProblems(config.naming, git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter((f) => f && !matchesAny(f, config.skipFiles) && existsSync(f)), files, matchesAny, readText) : null;

// (on disk: a file deleted but not committed yet is gone for the short paths too)
const repoFiles = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter((f) => f && existsSync(f));
const docFiles = repoFiles
  .filter((f) => matchesAny(f, config.docs.include) && !matchesAny(f, config.docs.exclude) && existsSync(f));
const docTexts = new Map(docFiles.map((f) => [f, readFileSync(f, 'utf8')]));
const npmScripts = existsSync('package.json') ? Object.keys(parsePackage(readFileSync('package.json', 'utf8')).scripts ?? {}) : [];
// a path from the roots, or a short one (`core/geo.ts`) no file of the repo ends with
// the kit's own guides (workflow/) name example paths (`src/core`) a project may not have: their size is held, their paths are not
const staleRefs = findStaleRefs(new Map([...docTexts].filter(([f]) => !f.startsWith('workflow/'))), (p) => existsSync(p), npmScripts, { roots: config.roots ?? [], tracked: repoFiles });
// comments in the code that name a path that is gone (the kit's own workflow/ files left out): kept by the same docs baseline;
// a path is looked for from the repository's root and, in a monorepo, from the root of the app the file is in
const appRoots = (config.apps ?? []).map((a) => a.root).filter(Boolean);
// the rules table's rows past docs.ruleCellMax (lib/rulerows.mjs): a ratchet, the baseline keeps the long rows from before
const ruleText = existsSync('docs/ARCHITECTURE.md') ? readFileSync('docs/ARCHITECTURE.md', 'utf8') : null;
const ruleMax = config.docs?.ruleCellMax ?? 200;
const ruleRows = ruleText ? longRuleRows(ruleText, ruleMax) : [];
const newRuleRows = 'ruleRows' in baseline ? newLongRuleRows(ruleRows, baseline.ruleRows) : [];
const staleComments = commentRefs(new Map([...files].filter(([f]) => !f.startsWith('workflow/'))), (p) => existsSync(p), appRoots);
// a new one fails in a file this change touches, or when this change removed or moved that path; one elsewhere from before is
// counted (an update never fails on it)
const freshComments = () => {
  const touched = new Set(changedFiles());
  const gone = gitOk('diff', '--name-only', '--no-renames', '--diff-filter=D', base)?.split('\n').filter(Boolean) ?? [];
  const removed = (s) => placesOf(s.ref, s.doc, appRoots).some((p) => gone.some((g) => g === p || g.startsWith(p.endsWith('/') ? p : `${p}/`)));
  return newStaleRefs(staleComments, baseline.docs ?? []).filter((s) => touched.has(s.doc) || removed(s));
};

// rules files over their size budget (`budget`: path or glob -> bytes): [file, budget, size]
// (the size as committed: \r\n counts as \n, so a Windows checkout with core.autocrlf=true measures the same as Linux and CI;
// the generated lines are left out: facts the kit writes, which a project cannot shorten)
const overBudget = config.budget ? docFiles.map((f) => [f, Object.entries(config.budget).find(([g]) => matchesAny(f, [g]))?.[1], Buffer.byteLength(bare(readFileSync(f, 'utf8').replace(/\r\n/g, '\n')))]).filter(([, max, size]) => max && size > max) : [];

const listing = flag('--unrecorded'); // the count --update-baseline would write, compared with the baseline: nothing refused, nothing written
if (flag('--update-baseline') || listing) {
  let reason = listing ? 'listing' : null;
  if (flag('--allow-growth') && !listing) {
    reason = (args[args.indexOf('--allow-growth') + 1] ?? '').trim();
    if (!reason || reason.startsWith('--')) { console.log('--allow-growth needs a reason: --allow-growth "<reason>"'); process.exit(1); }
  }
  // --take: only these parts are checked and written, the rest of the baseline stays as it was (lib/baselineparts.mjs)
  const taken = flag('--take') && !listing ? takeParts(args[args.indexOf('--take') + 1]) : null;
  if (taken?.error) { console.log(taken.error); process.exit(1); }
  if (taken && !('cycles' in baseline)) { console.log(`--take: the first baseline takes every part at once: ${cmd('gate --update-baseline')}`); process.exit(1); }
  const want = (part) => !taken || taken.parts.has(part);
  const reasonFor = (part) => (want(part) ? reason : reason ?? 'not taken'); // a part not taken is still counted, never refused
  // the very first baseline of a project takes what is there (a framework starter's long demo function, say); after that only shrinking is free
  // (not CLAUDE.md's budget: a rules file every agent reads in every chat starts within it, or with a reason the owner gives)
  const owned = reason;
  if (!reason && !('cycles' in baseline)) reason = 'the first baseline';
  // counted as work lines from now on: the switch needs no reason, also for a file under the old line limit that joins the list
  const upd = switchToWork(oversize(sizeFiles, limitOf(config.size), byKind(workLineCount, isCode)), baseline, new Map([...sizeFiles].map(([f, t]) => [f, lineCount(t)])), config.size.maxLines, reasonFor('sizes'));
  if (!upd.ok) {
    console.log('baseline not written: these would grow (put the new code in its own file, or --allow-growth "<reason>" for a pure refactor):');
    for (const x of upd.raised) console.log(`  ${x.file} ${x.was ?? 'new'} -> ${x.now}`);
    process.exit(1);
  }
  if (upd.message && !listing && want('sizes')) console.log(upd.message);
  // a new broken import rule or a doc naming a file that does not exist is fixed, not accepted (after the first baseline)
  const newRules = [...(want('boundaries') ? newViolations(violations, baseline.boundaries ?? []) : []), ...(want('modules') && 'modules' in baseline ? newViolations(moduleBreaks, baseline.modules) : [])];
  const newRefs = want('docs') ? [...newStaleRefs(staleRefs, baseline.docs ?? []), ...freshComments()] : [];
  const newNames = want('naming') && naming && 'naming' in baseline ? naming.filter((n) => !baseline.naming.includes(n.key)) : [];
  if ((newRules.length || newRefs.length || newNames.length || (want('ruleRows') && newRuleRows.length)) && !reason) {
    console.log('baseline not written: fix these instead of accepting them (or --allow-growth "<reason>"):');
    for (const v of newRules) console.log(`  ${violationLine(v)}`);
    for (const s of newRefs) console.log(`  ${s.doc}:${s.line} names ${s.ref}, which does not exist: write it, or take the name out`);
    for (const n of newNames) console.log(`  ${n.line}`);
    for (const r of newRuleRows) console.log(`  ${longRowLine('docs/ARCHITECTURE.md', r, ruleMax)}`);
    process.exit(1);
  }
  const next = { boundaries: violations.map((v) => v.key).sort(), sizeMeasure: 'work', sizes: upd.next, ...(baseline.allowed ? { allowed: Object.fromEntries(Object.entries(baseline.allowed).filter(([f]) => f in upd.next)) } : {}), docs: [...new Set([...staleRefs, ...staleComments].map(staleKey))].sort() };
  if (naming) next.naming = naming.map((n) => n.key).sort();
  if (moduleMap) {
    // the first count after a map is approved takes the code's departures once, and only with a reason (`--allow-growth "proposal <n>"`)
    if (want('modules') && !('modules' in baseline) && 'cycles' in baseline && moduleBreaks.length && !owned) {
      console.log(`baseline not written: ${moduleBreaks.length} imports depart from the module map, with no count of them yet. Take them once with --allow-growth "proposal <n>" (the one that set the map), after reading them: ${cmd('gate')}`);
      process.exit(1);
    }
    next.modules = moduleBreaks.map((v) => v.key).sort();
    if (ownsCounts) {
      const up = 'owns' in baseline ? risen(ownsCounts, baseline.owns) : [];
      if (up.length && !reason && want('owns')) { console.log('baseline not written: a rule a module owns was written again outside it (call it from its module, or --allow-growth "<reason>"): ' + up.map((x) => `${x.name} ${x.was} -> ${x.now}`).join('; ')); process.exit(1); }
      next.owns = ownsCounts;
    }
    if (newShape.length && !reason && want('moduleShape')) { console.log('baseline not written: the folders no longer follow the module map (or --allow-growth "<reason>"):\n' + newShape.map((k) => `  ${shapeLine(k, moduleMap)}`).join('\n')); process.exit(1); }
    next.moduleShape = shape;
  }
  if (ruleText) next.ruleRows = ruleRows.reduce((o, r) => ({ ...o, [r.key]: Math.max(o[r.key] ?? 0, r.length) }), {});
  updateStructureCounts();
  function updateStructureCounts() {
    if (funcs) {
      const fu = updateSizes(funcs, baseline.functions ?? {}, reasonFor('functions'));
      if (!fu.ok) {
        console.log('baseline not written: these functions are new or grew (split them into named steps, or --allow-growth "<reason>"):');
        for (const x of fu.raised) console.log(`  ${x.file} ${x.was ?? 'new'} -> ${x.now} lines`);
        process.exit(1);
      }
      next.functions = fu.next;
    }
    if (config.ratchets?.length) {
      const up = risen(counts, baseline.ratchets);
      if (up.length && !reason && want('ratchets')) { console.log('baseline not written: these counts rose (put the rule in the kind\'s own file, or --allow-growth "<reason>"): ' + up.map((x) => `${x.name} ${x.was} -> ${x.now}`).join('; ')); process.exit(1); }
      next.ratchets = counts;
    }
    if (shapes) {
      if (shapes.missing.length && want('shapes') && !listing) { console.log(inMode`baseline not written: these shapes entries name no file or type the gate reads (fix them in workflow/config/rules.json): ` + shapes.missing.join(', ')); process.exit(1); }
      const up = grownShapes(shapes.counts, baseline.shapes);
      if (up.length && !reason && want('shapes')) { console.log('baseline not written: these shared types gained optional fields (give the kind its own type, or --allow-growth "<reason>"): ' + up.map((x) => `${x.name} ${x.was} -> ${x.now}`).join('; ')); process.exit(1); }
      next.shapes = shapes.counts;
    }
    if (wide) {
      const up = 'width' in baseline ? widened(wide, baseline.width) : [];
      if (up.length && !reason && want('width')) { console.log('baseline not written: these folders got wider (group files by job in a sub-folder, or --allow-growth "<reason>"): ' + up.map((x) => `${x.folder} ${x.was ?? 'new'} -> ${x.now}`).join('; ')); process.exit(1); }
      next.width = wide;
    }
    if (seamCounts) {
      const up = risen(seamCounts, baseline.seams);
      if (up.length && !reason && want('seams')) { console.log('baseline not written: these seams are asked about more outside their kinds (put what differs in the kind\'s own file, or --allow-growth "<reason>"): ' + up.map((x) => `${x.name} ${x.was} -> ${x.now}`).join('; ')); process.exit(1); }
      next.seams = seamCounts;
    }
  }
  if (copies) next.copies = copies;
  next.cycles = cycles;
  next.folderCycles = folderLoops.map((l) => l.folders.join(' <-> '));
  // a rules file over its budget is only taken as it is the first time; one that grew past what was recorded is refused
  const fatter = overBudget.filter(([f, , size]) => size > (baseline.budget?.[f] ?? 0));
  if (fatter.length && !owned && want('budget')) {
    console.log('baseline not written: these rules files are over their budget and grew (every agent reads them in every chat: turn a rule into a check, move what only some work needs into a doc they point to, or --allow-growth "<reason>"):');
    for (const [f, max, size] of fatter) console.log(`  ${f} is ${size} bytes, the budget is ${max}${baseline.budget?.[f] ? `, it was ${baseline.budget[f]}` : ''}`);
    process.exit(1);
  }
  if (overBudget.length) next.budget = Object.fromEntries(overBudget.map(([f, , size]) => [f, size]));
  if (untested) next.untested = untested;
  if (depths) {
    const d = updateSizes(depths, baseline.depths ?? {}, reasonFor('depths'));
    if (!d.ok) { console.log('baseline not written: these functions are nested deeper than before (return early, or move the inner part into a function of its own; or --allow-growth "<reason>"): ' + d.raised.map((x) => `${x.file} ${x.was ?? 'new'} -> ${x.now}`).join('; ')); process.exit(1); }
    next.depths = d.next;
  }
  if (config.quality?.command && want('quality') && !listing) {
    // the score now becomes the number that may not drop; a lower one needs a reason, like a file that grew
    // the command comes from workflow/config/, the project's own file, never from outside input
    // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
    const score = parseScore(spawnSync(config.quality.command, { shell: true, encoding: 'utf8', maxBuffer: 256 << 20 }).stdout ?? '', config.quality.pattern);
    if (score && baseline.quality?.pass != null && score.pass < baseline.quality.pass && !reason) { console.log(`baseline not written: the quality score dropped ${baseline.quality.pass} -> ${score.pass} (fix the cases, or --allow-growth "<reason>")`); process.exit(1); }
    next.quality = score ?? baseline.quality;
  }
  if (Object.keys(upd.nextReasons).length) next.reasons = upd.nextReasons;
  if (listing) {
    const open = unrecorded(baseline, next, groupKey);
    console.log(open.length ? `unrecorded: ${open.length} exceptions the baseline does not record yet (each change passed, as it did not touch them)\n${open.map((x) => `  ${x.part}: ${x.line}`).join('\n')}` : 'unrecorded: none, the baseline records every exception today');
    process.exit(0);
  }
  const written = taken ? withParts(baseline, next, taken.parts) : next;
  mkdirSync(dirname(baselineFile), { recursive: true });
  writeFileSync(baselineFile, JSON.stringify(written, null, 2) + '\n');
  const left = taken ? unrecorded(written, next, groupKey).length : 0; // what --take left out
  console.log(taken ? `baseline written, only ${[...taken.parts].join(', ')}${left ? `; ${left} other exceptions stay unrecorded (${cmd('health')} lists them)` : ''}`
    : `baseline written: ${written.boundaries.length} layer exceptions, ${Object.keys(written.sizes).length} big files, ${written.docs.length} stale doc references`);
  process.exit(0);
}

/** A size failure in words: the file, what its new lines are (work or plumbing), and the next step. */
function sizeProblem(x) {
  if (x.was == null) return `${x.file} is ${x.lines} lines (limit ${SIZE_LIMIT}${SIZE_LIMIT === config.size.maxLines ? '' : ' that hold work'}): split it along what changes together (one responsibility per file), not only to get under the number`;
  const added = (gitOk('diff', '-U0', base, '--', x.file) ?? '').split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1));
  const plumbing = added.filter(isCode(x.file) ? isPlumbing : plumbingIn(x.file)).length;
  const why = x.capped ? `it has used its allowance (${ALLOW.used[x.file] ?? 0} of ${ALLOW.total} lines over its cards): it needs its split card now`
    : ALLOW.allowance ? `more than its allowance of ${ALLOW.allowance} a card` : 'a big file may not grow';
  const name = x.file.split('/').pop();
  return [`${x.file} grew ${x.was} -> ${x.lines} lines that hold work: ${why}. Of the lines this change adds, ${added.length - plumbing} hold work and ${plumbing} are plumbing (imports, fields, one-line pass-throughs; not counted).`,
    `  next: its split card, if there is one (${cmd(`board --search "${name}"`)}); none: make it (/idea split ${x.file} along what changes together) and do it first, or move the new work into a file of its own. A pure refactor: ${cmd('gate --update-baseline --allow-growth "<reason>"')}.`].join('\n');
}

function adviceLines() {
  const codeDir = (config.security?.code ?? 'src/').replace(/\/$/, '');
  const diff = gitOk('diff', '-U0', '--diff-filter=d', base, '--', codeDir, 'tests') ?? '';
  const fresh = new Map();
  // new files that git does not know yet count as added: the code, and the tests that say what it refuses
  const fresh0 = git('ls-files', '--others', '--exclude-standard', '--', codeDir, 'tests').split('\n').map((x) => x.trim());
  for (const f of fresh0.filter((x) => x && existsSync(x))) fresh.set(f, lines(readFileSync(f, 'utf8')));
  return [...securityAdvice(diff, fresh, config.security), ...hostileAdvice(diff, fresh, config.security), ...dataAdvice(diff, fresh, config), ...notRead(changedFiles().filter((f) => existsSync(f))).advice, ...testLines()];
}
// the tests the change adds (lib/testadvice.mjs): one that reads the source as text, a small new file beside its feature's, and
// in a prototype an assert on a whole sentence. The project's own tests only: the kit's are the kit's
function testLines() {
  const own = (f) => isTest(f) && !matchesAny(f, config.kitTests ?? KIT_TESTS) && existsSync(f);
  const added = new Map([...addedRanges(gitOk('diff', '-U0', '--diff-filter=d', '--src-prefix=a/', '--dst-prefix=b/', '--no-color', base) ?? '')].filter(([f]) => own(f)));
  const fresh = [...git('diff', '--name-only', '--diff-filter=A', base).split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')].map((x) => x.trim()).filter(own);
  for (const f of fresh) added.set(f, new Set(lines(readFileSync(f, 'utf8')).map((_, i) => i + 1)));
  if (!added.size) return [];
  const roots = sourceRoots(config);
  const tests = new Map([...files].filter(([f]) => own(f)));
  return testAdvice({ tests, added, fresh, imports: graph.imports, isSource: (f) => !isTest(f) && roots.some((r) => f.startsWith(`${r}/`)), roots, prototype: levels.phase === 'prototype' });
}
// reuse before new (lib/likeness.mjs): a function the change adds that looks like one already there, a named number written
// again; every code file is read once (about half a second on 800 files), and only when code changed
function reuseFound() {
  // its own diff: every code file the change adds lines to, wherever it lives (not only security.code)
  // the prefixes set, so a git config with other ones (diff.mnemonicPrefix, diff.noprefix) still names the files
  const added = addedRanges(gitOk('diff', '-U0', '--diff-filter=d', '--src-prefix=a/', '--dst-prefix=b/', '--no-color', base) ?? '');
  for (const f of git('ls-files', '--others', '--exclude-standard').split('\n').map((x) => x.trim()).filter((x) => x && isCode(x) && existsSync(x))) added.set(f, new Set(lines(readFileSync(f, 'utf8')).map((_, i) => i + 1)));
  if (![...added.keys()].some((f) => isCode(f))) return [];
  try { return reuseFindings(new Map(codeFiles('.', config).map((f) => [f, readFileSync(f, 'utf8')])), added, { keep: (x) => withoutOwnHome([x], readText).length }); } catch { return []; }
}
// a library a change adds that docs/STACK.md does not name (only when the project has a STACK.md)
function depsLines() {
  if (!existsSync('docs/STACK.md')) return [];
  const stack = readFileSync('docs/STACK.md', 'utf8');
  return ['package.json', 'Cargo.toml', 'pyproject.toml', 'go.mod'].filter((f) => existsSync(f)).flatMap((f) =>
    unnamedDependencies(addedDependencies(f, gitOk('show', `${base}:${f}`) ?? '', readFileSync(f, 'utf8')), stack)
      .map((n) => `advice: ${f} adds ${n}, which docs/STACK.md does not name: add it there with why (the owner's decision), or take it out`));
}
// the push guard (npm run protect) lives in this clone's git hooks: a clone on another computer, or a cloud session, has none.
// On GitHub's runners (CI) there is nothing to guard. The session folders share the main folder's hooks.
function guardLines() {
  if (process.env.CI || !existsSync('workflow/tools/protect.mjs')) return [];
  const common = gitOk('rev-parse', '--git-common-dir');
  const hook = common ? `${common}/hooks/pre-push` : null;
  if (hook && existsSync(hook) && readFileSync(hook, 'utf8').includes('workflow/tools/protect.mjs')) return [];
  return [`advice: the push guard is not on this computer, so a push here may rewrite or delete main: ${cmd('protect --local')}`];
}
/** --advice: only the advice lines, and what is loosened (workflow/levels.json), so the short run never looks cleaner. */
function adviceOnly() {
  console.log([...adviceLines(), ...depsLines(), ...guardLines(), ...besideLines(), ...(levels.loosened.length ? [loosenedLine(levels, LEVELS_FILE)] : [])].join('\n'));
  process.exit(0);
}
if (flag('--advice')) adviceOnly();

const changed = changedFiles();
// the settings (workflow/config/, lib/config.mjs) changed only in the gate's own (lib/testplan.mjs GATE_SETTINGS): the checks read
// the new values, and no test is picked for it (neither the kit's tests nor, for a file no test names, the whole suite)
const settingsBefore = () => { try { const was = configFrom((p) => gitOk('show', `${base}:${p}`)); return Object.keys(was).length ? JSON.stringify(was) : null; } catch { return null; } };
const gateSettings = changed.some(isConfigFile) ? gateOnlySettings(settingsBefore(), JSON.stringify(config)) : null;
// what the app does can only change with one of its own files, a deleted one too (`changed` has none of those)
const deleted = gitOk('-c', 'core.quotePath=false', 'diff', '--name-only', '--no-renames', '--diff-filter=D', base);
const gone = (deleted ?? '').split('\n').filter(Boolean);
const appChanged = deleted == null || touchesApp([...changed, ...gone], isTest, graph.importedBy);
const forTests = gateSettings ? changed.filter((f) => !isConfigFile(f)) : changed;
// "reach": "direct" in workflow/levels.json: only the tests that import a changed file themselves (never for the whole suite)
// a file that went away reaches the tests through who still names it: a rename that forgot one is found there
const gonePath = (f) => { const at = f.replace(/\.\w+$/, '').split('/'); return at.length > 1 && at.at(-1) === 'index' ? at.at(-2) : at.at(-1); };
const stillNamed = gone.filter((f) => !matchesAny(f, config.ignoreChanged)).map((f) => new RegExp(`(?:^|[/'"\`.\\s])${gonePath(f).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'm'));
const namesGone = stillNamed.length ? [...graph.files].filter(([f, text]) => !forTests.includes(f) && stillNamed.some((re) => re.test(text))).map(([f]) => f) : [];
const reach = affectedTests(graph, [...forTests, ...namesGone], { isTest, ignore: config.ignoreChanged, isCode, naming: config.testsNaming, depth: levels.reach === 'direct' && !wholeSuite ? 1 : Infinity });
// a language whose tests the gate cannot pick by file (`testPicking: false`): the whole suite, unless only docs changed (a file that went away counts)
if (config.testPicking === false && (allTests || !flag('--list') || !standalone?.langSupportsPicking)) { reach.all = deleted == null || [...forTests, ...gone].some((f) => !matchesAny(f, config.ignoreChanged)); reach.tests = []; }
// only files went away: which tests used one can't be read from files that are gone, so all of them
else if (gone.some((f) => !matchesAny(f, config.ignoreChanged)) && forTests.every((f) => matchesAny(f, config.ignoreChanged))) { reach.all = true; reach.tests = []; }
// which tests run (lib/testplan.mjs): the kit's own only when the machinery changed (on GitHub too), with --kit or WORKFLOW_KIT_TESTS
const plan = testPlan({ whole: wholeSuite, unknown: reach.all, reached: reach.tests, allTests: [...graph.files.keys()].filter(isTest), changed: forTests,
  forced: Boolean(process.env.WORKFLOW_KIT_TESTS && process.env.WORKFLOW_KIT_TESTS !== '0') || flag('--kit'), matches: matchesAny,
  kitTests: config.kitTests, kitMachinery: config.kitMachinery, skipKit: !!standalone || process.env.WORKFLOW_KIT_TESTS === '0', suite: config.testPicking === false });

const specAdvice = []; // a passing check's own "advice:" lines (starts: a slow critical walk, policy advice)
// --only <files>: one builder of several, its own files' type errors and the tests reaching them (lib/only.mjs)
const ownFiles = onlyFiles(args);
if (ownFiles) {
  const reached = affectedTests(graph, ownFiles, { isTest, ignore: config.ignoreChanged, isCode, naming: config.testsNaming, depth: Infinity });
  const r = onlyCheck({ files: ownFiles, typecheck: config.commands.typecheck, testFiles: config.commands.testFiles, tests: reached.tests, run });
  console.log(r.lines.join('\n'));
  process.exit(r.ok ? 0 : 1);
}
if (flag('--list')) {
  console.log(reach.all ? `everything (${allTests ?? 'a changed file is not understood'})` : reach.tests.join('\n') || 'no tests reached');
  process.exit(0);
}

let suiteSeconds = 0; // the project's own suite, the kit's tests left out (lib/testrun.mjs)
let suiteCrowded = 0; // other gates that ran tests at the same time: then the time is not the suite's own
/** What uses the whole processor waits for the other heavy work on this computer, five minutes at most (lib/turns.mjs). */
const heavy = (what, fn) => (process.env.CI ? fn() : inTurn({ lanes: ['work'], what, waitMs: 300_000 }, fn));
const testPaths = recordPaths(gitOk); // what passed here, the flaky list, the gates running tests now (lib/testrun.mjs)
const tail = (text) => onlyFailed(text, { root, most: config.failTailLines }).text;
function run(cmd, cwd, env) {
  // the commands come from workflow/config/, the project's own file, never from outside input
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
  const r = spawnSync(cmd, { shell: true, encoding: 'utf8', maxBuffer: 256 << 20, ...(cwd ? { cwd } : {}), ...(env ? { env: { ...process.env, ...env } } : {}) });
  return { ok: r.status === 0, out: (r.stdout ?? '') + (r.stderr ?? '') };
}

const steps = [
  ['layers', () => {
    const fresh = newViolations(violations, baseline.boundaries);
    if (fresh.length) return { ok: false, out: fresh.map(violationLine).join('\n') };
    return { ok: true, note: `${violations.length} known exceptions` };
  }],
  moduleMap && ['modules', () => {
    const bad = mapProblems(moduleMap);
    if (bad.length) return { ok: false, out: bad.map((l) => inMode`module map (workflow/config/rules.json, modules): ${l}`).join('\n') };
    if (!('modules' in baseline)) return { ok: true, note: `${moduleBreaks.length} imports depart from the map, no baseline yet: ${cmd('gate --update-baseline')}` };
    const fresh = newViolations(moduleBreaks, baseline.modules);
    const again = ownsCounts ? risen(ownsCounts, baseline.owns) : [];
    // each module folder's CLAUDE.md says what the map says (an agent reads it with every file there)
    const notes = staleNotes(moduleMap, (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null));
    if (notes.length) return { ok: false, out: `${notes.map((x) => x.file).join(', ')}: ${notes.length === 1 ? 'does' : 'do'} not say what the module map says: ${cmd('arch --notes')}` };
    if (fresh.length || again.length || newShape.length) return { ok: false, out: [...fresh.map((v) => moduleLine(v, moduleMap)), ...again.map((x) => `${x.name}: written again outside the module that owns it (${x.now} copies, the baseline is ${x.was}). Call it from its module instead`), ...newShape.map((k) => shapeLine(k, moduleMap))].join('\n') };
    const shapeNote = !('moduleShape' in baseline) ? `; ${shape.length} places where the folders differ from the map, not counted yet: ${cmd('gate --update-baseline')}` : shape.length ? `; ${shape.length} known places where the folders differ from the map (${cmd('arch')} lists them)` : '';
    return { ok: true, note: `${moduleMap.list.length} modules, ${moduleBreaks.length} known departures${shapeNote}` };
  }],
  ['size', () => {
    const v = ALLOW.verdict = sizeVerdict(sizes, baseline.sizes, baseline.reasons ?? {}, ALLOW);
    if (v.failing.length) return { ok: false, out: v.failing.map(sizeProblem).join('\n') };
    if (v.stale.length) return { ok: false, out: v.stale.map((f) => `${f} has a reason in baseline.json but is not in the size list (stale reason): remove it`).join('\n') };
    return { ok: true, note: sizeNote(sizes, v, baseline.reasons ?? {}) };
  }],
  funcs && ['functions', () => {
    const v = sizeVerdict(funcs, baseline.functions ?? {});
    if (v.failing.length) return { ok: false, out: v.failing.map((x) => `${x.file} is ${x.lines} lines${x.was ? ` (was ${x.was})` : ''}, the limit is ${config.functions.maxLines}: split it into named steps`).join('\n') };
    return { ok: true, note: `${Object.keys(funcs).length} long functions, none new or grown` };
  }],
  config.ratchets?.length && ['ratchets', () => {
    const up = risen(counts, baseline.ratchets);
    const say = (name) => config.ratchets.find((r) => r.name === name)?.say ?? "One more check on what kind a thing is: put what differs in the kind's own file";
    if (up.length) return { ok: false, out: up.map((x) => `${x.name}: ${x.now}, the baseline is ${x.was}. ${say(x.name)}`).join('\n') };
    return { ok: true, note: Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(', ') };
  }],
  seamCounts && ['seams', () => {
    const twice = sharedNames(config.seams);
    if (twice.length) return { ok: false, out: twice.map((n) => inMode`two seams are named "${n}" in workflow/config/code.json: one seam per kind of thing, so put their files and values in one`).join('\n') };
    const up = risen(seamCounts, baseline.seams);
    if (up.length) return { ok: false, out: up.map((x) => `${x.name}: asked about ${x.now} times outside its kinds' own files, the baseline is ${x.was}. Put what differs in the kind's own file`).join('\n') };
    const fresh = Object.keys(seamCounts).filter((n) => !(n in (baseline.seams ?? {})));
    return { ok: true, note: Object.entries(seamCounts).map(([k, n]) => `${k} ${n}`).join(', ') + (fresh.length ? ` (no baseline yet for ${fresh.join(', ')}: ${cmd('gate --update-baseline')})` : '') };
  }],
  shapes && ['shapes', () => {
    if (shapes.missing.length) return { ok: false, out: shapes.missing.map((e) => `shapes: ${e} names no file or type the gate reads: fix the entry in ${standalone ? 'cairvio.json' : 'workflow/config/rules.json'}`).join('\n') };
    if (!baseline.shapes) return { ok: true, note: `${Object.keys(shapes.counts).length} types, no baseline yet: ${cmd('gate --update-baseline')}` };
    const up = grownShapes(shapes.counts, baseline.shapes);
    if (up.length) return { ok: false, out: up.map((x) => `${x.name} has ${x.now} optional fields, the baseline is ${x.was}. A field only one kind fills belongs to that kind's type`).join('\n') };
    const fresh = newShapes(shapes.counts, baseline.shapes);
    return { ok: true, note: `${Object.keys(shapes.counts).length} types, no optional field added${fresh.length ? `; new since the baseline: ${fresh.map((x) => `${x.name} (${x.now} optional)`).join(', ')}, held from the next --update-baseline` : ''}` };
  }],
  wide && ['width', () => {
    if (!('width' in baseline)) return { ok: true, note: `${Object.keys(wide).length} folders over ${config.width.max ?? 25} files, no baseline yet: ${cmd('gate --update-baseline')}` };
    const up = widened(wide, baseline.width);
    if (up.length) return { ok: false, out: up.map((x) => `${x.folder} holds ${x.now} files directly${x.was ? ` (was ${x.was})` : `, the limit is ${config.width.max ?? 25}`}. Group them by job in a sub-folder with a front door (${cmd('move <files> <folder> --door <folder> --job "<what it does>"')})`).join('\n') };
    return { ok: true, note: `${Object.keys(wide).length} wide folders, none wider` };
  }],
  contracts && (contracts.results.length || contracts.loose.length || contracts.uncovered.length || contracts.lumped.length) && ['contracts', () => {
    const bad = contractProblems(contracts);
    if (bad.length) return { ok: false, out: bad.join('\n') };
    const later = contracts.uncovered.length ? `; no contract yet for ${contracts.uncovered.join(', ')} (a rule every kind keeps: one test in tests/contracts/ over every kind)` : '';
    const lumped = contracts.lumped.length ? `; ${contracts.lumped.join(', ')}: its implementations read as one kind (a * in an entry makes a kind per file or folder: src/sports/*.ts)` : '';
    const loose = contracts.loose.length ? `; ${contracts.loose.length} in tests/contracts/ reach no seam's kinds, so are not read as one (${contracts.loose[0]}${contracts.loose.length > 1 ? ', ...' : ''}; "// contract: <seam>" makes one)` : '';
    return { ok: true, note: `${contracts.results.length} contract tests, every kind checked or skipped with a reason${later}${lumped}${loose}` };
  }],
  depths && ['nesting', () => {
    const v = sizeVerdict(depths, baseline.depths ?? {});
    if (v.failing.length) return { ok: false, out: v.failing.map((x) => `${x.file} is nested ${x.lines} deep${x.was ? ` (was ${x.was})` : ''}, the limit is ${config.functions.maxDepth}: return early, or move the inner part into a function of its own`).join('\n') };
    return { ok: true, note: `${Object.keys(depths).length} known` };
  }],
  ['circles', () => {
    const fresh = cycles.filter((k) => !known(baseline.cycles, k));
    const loops = 'folderCycles' in baseline ? folderLoops.filter((l) => !known(baseline.folderCycles, l.folders.join(' <-> '))) : [];
    const say = (l) => `${l.folders.join(' <-> ')} import each other in a circle through their files (${l.through.slice(0, 4).join('; ')}${l.through.length > 4 ? '; ...' : ''}): move what both need into a folder both import, or make them one folder`;
    if (fresh.length || loops.length) return { ok: false, out: [...fresh.map((k) => `${k} import each other in a circle: move what they share into a file both import`), ...loops.map(say)].join('\n') };
    const folders = 'folderCycles' in baseline ? `, ${folderLoops.length} between folders` : folderLoops.length ? `; ${folderLoops.length} between folders, no baseline yet: ${cmd('gate --update-baseline')}` : '';
    return { ok: true, note: `${cycles.length} known${folders}` };
  }],
  untested && ['untested', () => {
    const fresh = untested.filter((f) => !(baseline.untested ?? []).includes(f));
    const projectTests = [...files.keys()].filter((f) => isTest(f) && !matchesAny(f, KIT_TESTS));
    if (fresh.length) return { ok: false, out: fresh.map((f) => untestedDiagnostic(f, projectTests)).join('\n') };
    return { ok: true, note: `${untested.length} known` };
  }],
  config.ui?.boards === 'components' && config.ui.variants && ['variants', () => {
    // /ui's variants A, B, C are real components while the owner picks; once the pick is built they go (their pictures are the record)
    if (!wholeSuite) return { ok: true, note: 'only with --all' };
    const left = git('ls-files', '--cached', '--others', '--exclude-standard', '--', config.ui.variants).split('\n').filter(Boolean);
    if (left.length) return { ok: false, out: `${config.ui.variants} still holds ${left.length} file${left.length === 1 ? '' : 's'} (${left.slice(0, 5).join(', ')}): the pick is built, so delete the variants. Their pictures in docs/design/png are the record` };
    return { ok: true };
  }],
  config.budget && ['budget', () => {
    const grown = overBudget.filter(([f, , size]) => size > (baseline.budget?.[f] ?? 0));
    if (grown.length) return { ok: false, out: grown.map(([f, max, size]) => `${f} is ${size} bytes, its budget is ${max}${baseline.budget?.[f] ? ` (it was ${baseline.budget[f]})` : ''}: every agent reads it in every chat. Turn a rule into a check, or move what only some work needs into a doc it points to`).join('\n') };
    return { ok: true, note: overBudget.length ? `${overBudget.length} over budget, none grown` : '' };
  }],
  naming && ['naming', () => {
    const fresh = naming.filter((n) => !(baseline.naming ?? []).includes(n.key));
    if (fresh.length) return { ok: false, out: inMode`${fresh.map((n) => n.line).join('\n')}\nRename it to fit${existsSync('docs/CONVENTIONS.md') ? ' docs/CONVENTIONS.md' : ''} (the rules are "naming" in workflow/config/rules.json).` };
    return { ok: true, note: `${naming.length} known` };
  }],
  // reuse before new: what the change adds that looks like code already there is a second home for one job (lib/likeness.mjs)
  ['reuse', () => {
    const found = reuseFound();
    return found.length ? { ok: false, out: `${reuseFails(found).join('\n')}\nOne job, one home: use the home named, or keep the new one apart with a comment above it saying why ("// own home: <why>"). CLAUDE.md rules 13 and 15.` }
      : { ok: true, note: 'nothing added that looks like code already there' };
  }],
  copies && ['copies', () => {
    const fresh = copies.filter((k) => !known(baseline.copies, k));
    const say = (k) => (k.includes(' ~ ') ? `${k.replaceAll(' ~ ', ' and ')} are the same test with other values: make it one test over a list of cases` : `${k.replaceAll(' = ', ' and ')} have the same body: keep one and call it from both places`);
    if (fresh.length) return { ok: false, out: fresh.map(say).join('\n') };
    return { ok: true, note: `${copies.length} known` };
  }],
  ['secrets', () => {
    const added = addedLines(gitOk('diff', '-U0', '--diff-filter=d', base) ?? '');
    for (const f of git('ls-files', '--others', '--exclude-standard').split('\n').filter((x) => x && existsSync(x) && statSync(x).isFile() && statSync(x).size < 300_000)) added.set(f, readFileSync(f, 'utf8').split('\n'));
    const found = [...secretsIn(added).map((x) => `${x.file} holds ${x.kind}`), ...envFiles(git('ls-files').split('\n')).map((f) => `${f} is in git: env files with real values stay out of it`)];
    if (found.length) return { ok: false, out: found.join('\n') + '\nTake it out, read it from the environment (.env, never committed), and change the key if it was ever pushed. A made-up value: put "not a secret" in a comment on that line.' };
    return { ok: true };
  }],
  existsSync('.env.example') && ['settings', () => {
    // every setting the code reads is in .env.example, so a new server or a new person knows every name it needs
    const include = config.settings?.include ?? ['src/**'];
    const files = new Map(git('ls-files', '--cached', '--others', '--exclude-standard').split('\n')
      .filter((f) => f && isCode(f) && matchesAny(f, include) && existsSync(f) && statSync(f).size < 1_000_000).map((f) => [f, readFileSync(f, 'utf8')]));
    const missing = unlisted(files, readFileSync('.env.example', 'utf8'), config.settings?.ignore ?? []);
    if (missing.length) return { ok: false, out: missing.map((m) => `${m.file} reads ${m.name}, which .env.example does not list: add it there with a comment (what it is, an example value, never a real secret)`).join('\n') };
    return { ok: true };
  }],
  ['versions', () => {
    // every tool pinned in .tool-versions, Node one version everywhere, OpenTofu stacks pinned with their lock file in git
    const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : undefined);
    let pkg = null;
    try { pkg = parsePackage(read('package.json') ?? 'null'); } catch { pkg = null; }
    const tracked = new Set(git('ls-files').split('\n').filter(Boolean));
    const tf = new Map([...tracked, ...git('ls-files', '--others', '--exclude-standard').split('\n')].filter((f) => f && /\.tf$/.test(f) && existsSync(f)).map((f) => [f, readFileSync(f, 'utf8')]));
    const problems = [...unpinnedTools(read('.tool-versions')), ...nodeOutOfStep({ toolVersions: read('.tool-versions'), dockerfile: read('Dockerfile'), pkg }), ...tofuUnpinned(tf, tracked)];
    if (problems.length) return { ok: false, out: problems.join('\n') };
    return { ok: true, note: existsSync('.tool-versions') ? '' : 'no .tool-versions yet' };
  }],
  // the policy checks (spikes, image, network, licences, signoff, covers): lib/policy.mjs
  ...policySteps({ config, git, gitOk, base, files, isTest, matchesAny, readText, docTexts, phase: levels.phase, advise: (l) => specAdvice.push(l) }),
  config.together?.length && ['together', () => {
    const m = missingPartners(config.together, changed);
    if (m.length) return { ok: false, out: m.map((r) => `${r.name}: ${r.changed.join(', ')} changed and nothing under ${r.needs.join(', ')} did. These change together`).join('\n') };
    return { ok: true };
  }],
  (!standalone || config.map.out === false || existsSync(config.map.out)) && ['map', () => standalone ? standalone.tool('map', '--check') : run('node workflow/tools/map.mjs --check')],
  // (only a builder that knows --check: an older one would rewrite the file instead of checking it)
  existsSync('docs/flow/build-requests.mjs') && readFileSync('docs/flow/build-requests.mjs', 'utf8').includes("'--check'") && ['requests', () => run('node docs/flow/build-requests.mjs --check')],
  // the stop points: every project with configured agents (or hook files) is checked here too, standalone through the CLI
  ['harness', () => standalone
    ? (() => {
        const hasHooks = (standalone.agents?.length > 0)
          || ['.claude/settings.json', '.codex/hooks.json', '.agents/hooks.json', '.opencode/plugins/stop-points.js'].some((p) => existsSync(p));
        if (!hasHooks) return { ok: true, note: 'no agents configured' };
        const r = spawnSync(process.execPath, [standalone.cliBin, '--project', root, 'harness', '--check'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
        return { ok: r.status === 0, out: (r.stdout ?? '') + (r.stderr ?? '') };
      })()
    : existsSync('workflow/tools/harness.mjs') ? run('node workflow/tools/harness.mjs --check')
      : { ok: true }],
  ['surfaces', () => {
    // what the product is used on (project.surfaces): a list that makes sense, and a phone or desktop app as an app of its own
    const { names, problems } = surfacesOf(config);
    const roots = (config.apps ?? []).map((a) => String(a.root ?? '').replace(/\/$/, ''));
    const missing = appsOf(names).filter((a) => !roots.includes(a) && !existsSync(a));
    const out = [...problems, ...missing.map((a) => `project.surfaces names an app that is not there yet: ${a} (an entry in "apps" in the config, made when its first card is built)`)];
    return problems.length ? { ok: false, out: out.join('\n') } : { ok: true, note: `${names.join(', ')}${missing.length ? `; ${missing.join(', ')} not made yet` : ''}` };
  }],
  // one state, every view (lib/views.mjs): each field of a state the computer and the phone both draw is read by both, or listed as one's
  config.views?.length && ['views', () => {
    const all = [...new Set([...git('ls-files').split('\n'), ...git('ls-files', '--others', '--exclude-standard').split('\n')])].filter((f) => f && isCode(f) && !isTest(f));
    const out = viewsCheck(config.views, { files: all, read: readText, matches: matchesAny });
    return out.length ? { ok: false, out: out.join('\n') } : { ok: true, note: `${config.views.length} shared state${config.views.length === 1 ? '' : 's'}: every view reads every field` };
  }],
  // the rules table (lib/rulerows.mjs): a new or grown long row fails; with docs.ruleTests every rule names its test or why none
  ruleText && ['rules', () => {
    const column = typeof config.docs?.ruleTests === 'string' ? config.docs.ruleTests : 'Its test';
    const bad = [...newRuleRows.map((r) => longRowLine('docs/ARCHITECTURE.md', r, ruleMax)),
      ...(config.docs?.ruleTests ? ruleTestProblems('docs/ARCHITECTURE.md', ruleText, (p) => existsSync(p), column) : [])];
    return bad.length ? { ok: false, out: bad.join('\n') } : { ok: true, note: `${ruleRows.length ? `${ruleRows.length} long rows from before, none grew` : 'every row short'}${config.docs?.ruleTests ? '; every rule names its test or why none' : ''}` };
  }],
  ['docs', () => {
    const fresh = newStaleRefs(staleRefs, baseline.docs ?? []);
    // a picture in a doc stays readable (lib/diagram.mjs): one idea, a few boxes, short labels
    // only the pictures this change adds or changes: one already there does not fail an update, nor an edit beside it
    const touched = new Set(changedFiles());
    const was = new Set([...touched].filter((f) => docTexts.has(f)).flatMap((f) => diagramsIn(gitOk('show', `${base}:${f}`) ?? '').map((d) => d.text.trim())));
    const pictures = diagramProblems([...docTexts].filter(([f]) => touched.has(f)), { known: was });
    const comments = freshComments();
    if (fresh.length || pictures.length || comments.length) return { ok: false, out: [...fresh.map((s) => `${s.doc}:${s.line} names ${s.ref}, which does not exist`), ...comments.map((s) => `${s.doc}:${s.line}: a comment names ${s.ref}, which does not exist: name where it is now, or take it out`), ...pictures].join('\n') };
    return { ok: true, note: `${docTexts.size} docs, ${staleRefs.length} known stale${staleComments.length ? `; ${staleComments.length} comment${staleComments.length === 1 ? '' : 's'} naming a gone path` : ''}` };
  }],
  // the changed code keeps problems findable: no empty catch, no console in the server; another language's: "not checked" (lib/errorrules.mjs)
  ['errors', () => {
    const found = changed.filter((f) => existsSync(f)).flatMap((f) => errorRuleFindings(f, readFileSync(f, 'utf8')).map((x) => `${f}:${x.line}: ${x.rule}: ${x.say}`));
    return found.length ? { ok: false, out: found.join('\n') } : { ok: true, note: notRead(changed.filter((f) => existsSync(f))).note };
  }],
  // a package the lock lists and node_modules lacks: said plainly here, instead of as a typecheck or test error further down
  // local file:/link: overrides are for session testing only and must never ship to main or CI
  (flag('--ship') || process.env.CI) && (existsSync('package.json') || existsSync('package-lock.json')) && ['local links', () => {
    const out = [];
    if (existsSync('package.json')) {
      try {
        for (const l of localLinkDeps(parsePackage(readFileSync('package.json', 'utf8')))) {
          out.push(inMode`package.json: "${l.dep}": "${l.spec}" is a local link: unlink with node workflow/scripts/session.mjs --unlink <topic> <alias> and release the package first`);
        }
      } catch { /* invalid JSON handled elsewhere */ }
    }
    if (existsSync('package-lock.json')) {
      try {
        for (const l of localLinkLock(JSON.parse(readFileSync('package-lock.json', 'utf8')))) {
          out.push(`package-lock.json: "${l.dep}" (${l.spec}) is a local link: unlink and run npm install before shipping`);
        }
      } catch { /* invalid JSON handled elsewhere */ }
    }
    return out.length ? { ok: false, out: out.join('\n') } : { ok: true };
  }],
  existsSync('package-lock.json') && ['packages', () => {
    const missing = checkPackages('.');
    return missing.length ? { ok: false, out: `${describeMissing(missing)}: ${packagesFix('.', missing)}` } : { ok: true };
  }],
  ['typecheck', () => {
    // standalone starts without the command only where there are no types at all (src/runtime.mjs): off and said, never passed
    if (standalone && !config.commands.typecheck) return { off: standalone.engine ? `(only in ${standalone.engine}) - whether the code compiles is seen in ${standalone.engine} itself` : '(no types) - this project has no types, so there is nothing to check' };
    // a change of only docs and settings (`ignoreChanged`, the files no test is picked for either) cannot break a type: not run
    // again for it (the notes commit, a doc edit). With --all, at /ship in a pilot or in production, and on GitHub it always runs.
    if (!wholeSuite && !process.env.CI && [...forTests, ...gone].every((f) => matchesAny(f, config.ignoreChanged))) return { ok: true, note: changed.length ? `only docs and settings changed${gateSettings ? ` (the gate's own: ${gateSettings.join(', ')})` : ''}: nothing it reads` : gone.length ? 'only docs removed' : 'nothing changed' };
    return heavy('Type check', () => run(config.commands.typecheck));
  }],
  ['tests', () => {
    if (plan.mode === 'none') return { ok: true, note: plan.note };
    const exec = () => runTests({ config, plan, graph, changed, levels, isTest, run, readIf, paths: testPaths, fresh: !!standalone || flag('--fresh') });
    const { r, seconds, crowded } = heavy('Tests', exec);
    if (seconds) { suiteSeconds = seconds; suiteCrowded = crowded; }
    if (r.ok && !wholeSuite && config.testPicking === false && standalone?.testPickingReason) {
      r.note = `${r.note ? r.note + '; ' : ''}${standalone.testPickingReason}`;
    }
    return r;
  }],
  // a test line this change adds that waits a fixed time holds on an idle computer and fails on a busy one (lib/waits.mjs); the
  // old waits of a touched test are not this change's (they are a card of their own), a new test file is all new; the kit's own
  // tests (a fresh install adds them all) are the kit's to fix, not the project's
  ['waits', () => {
    const tests = changed.filter((f) => isTest(f) && !matchesAny(f, config.kitTests ?? KIT_TESTS) && existsSync(f));
    if (!tests.length) return { ok: true };
    const added = addedLineNumbers(gitOk('diff', '-U0', '--diff-filter=d', base, '--', ...tests) ?? '');
    const fresh = new Set(git('ls-files', '--others', '--exclude-standard', '--', ...tests).split('\n').filter(Boolean));
    const found = tests.flatMap((f) => fixedWaits(f, readFileSync(f, 'utf8'))
      .filter((x) => fresh.has(f) || added.get(f)?.has(x.line)).map((x) => `${f}:${x.line}: ${x.say}`));
    return found.length ? { ok: false, out: found.join('\n') } : { ok: true };
  }],
  ...appSteps({ config, changed, all: wholeSuite, run, matches: matchesAny }), // several apps: each one's own (lib/apps.mjs)
  ...dueChecks(config.checks, changed, wholeSuite, flag('--ship'), appChanged || !!process.env.CI).map(({ check, due, why }) => [check.name, () => {
    if (!due) return { ok: true, note: why, skipped: true };
    const kitTool = /^node\s+(workflow\/tools\/[\w./-]+\.mjs)\b/.exec(check.command)?.[1];
    if (kitTool && !standalone && !existsSync(kitTool)) return { ok: true, note: 'not installed for this profile/surface' };
    // `setup` (installing a browser, say) runs on GitHub only; on your own computer it is installed once by hand
    if (!standalone && check.setup && process.env.CI) { const s = run(check.setup); if (!s.ok) return s; }
    const go = () => (kitTool && standalone ? standalone.tool(kitTool.slice('workflow/tools/'.length, -4)) : run(check.command));
    // it opens the app both ways at once, so it uses the whole processor (lib/abreast.mjs)
    const r = kitTool?.endsWith('/starts.mjs') ? heavy('Opening the app', go) : go();
    if (r.ok) {
      specAdvice.push(...(r.out ?? '').split(/\r?\n/).filter((l) => l.startsWith('advice: ')));
      if (!r.note) {
        const opened = /^starts:\s*(the app opens on .+)$/m.exec(r.out ?? '')?.[1];
        if (opened) r.note = opened;
      }
    }
    return r;
  }]),
  config.quality?.command && ['quality', () => {
    const q = config.quality;
    if (!wholeSuite && !changed.some((f) => matchesAny(f, q.when ?? ['src/**']))) return { ok: true, note: 'not reached by this change' };
    const r = run(q.command);
    // a command that cannot run here says why ("quality skipped: no ANTHROPIC_API_KEY"): shown as skipped, never as a pass
    const skipped = /^quality skipped: (.+)$/m.exec(r.out)?.[1];
    if (skipped) return { ok: true, note: `skipped: ${skipped}` };
    return qualityVerdict(parseScore(r.out, q.pattern), baseline.quality);
  }],
].filter(Boolean);

// the project's whole suite over its time budget (`testSeconds`): advice only (lib/testrun.mjs testTimeLines)
const slowLines = () => testTimeLines(suiteSeconds, config.testSeconds, suiteCrowded);
/**
 * Runs the steps at the levels the owner set (workflow/levels.json: lib/levels.mjs): `off` is skipped and said, `advise` says what
 * it found and goes on, `fail` stops the gate. A levels file with a problem fails before anything runs. Ends with what is loosened.
 */
// what this change itself adds stops where the phase only advises, once the project is built on (lib/newcode.mjs)
const holds = (name) => HELD.includes(name) && !levels.own.includes(name);
let beforeThis; // read once, and only when one of those checks has something to say
/** The same check with everything from before this change let through: its failure when something new breaks it, else null. */
function newlyBroken(name, fn) {
  if (!holds(name) || levelOf(levels, name) !== 'advise') return null;
  const inside = (f) => config.roots.some((r) => f.startsWith(`${r}/`)) && !matchesAny(f, config.skipFiles);
  beforeThis ??= codeBefore({ base, tree: gateStartTree ?? treeOf('.'), keep: (f) => inside(f) && (isCode(f) || textFiles.has(f)), counts: (f) => isCode(f) && !isTest(f) }) ?? 'first version';
  if (beforeThis === 'first version') return null;
  const recordedNow = baseline;
  const found = { size: sizes, functions: funcs, nesting: depths, naming, copies, circles: { files: cycles, folders: folderLoops.map((l) => l.folders.join(' <-> ')) } }[name];
  baseline = heldBaseline(name, { baseline, before: beforeThis, found, config, matches: matchesAny, count: byKind(measureOf(recordedNow), isCode), limit: SIZE_LIMIT, aliases: projectAliases(config.apps, readIf), isCode });
  try {
    const again = fn();
    return again.ok ? null : { ...again, out: `${again.out}\nThis change adds it. What was there before may stay, new code keeps the rules.` };
  } finally { baseline = recordedNow; }
}
function runSteps(steps) {
  if (levels.problems.length) { console.log(`FAIL levels\n${levels.problems.join('\n')}`); process.exit(1); }
  const advised = [], adviseOf = [], ran = {};
  let notMine = 0; // advice about files this change did not touch, left out while prototyping
  for (const [name, fn] of steps) {
    const level = levelOf(levels, name);
    if (level === 'off') { console.log(`off  ${name} (${LEVELS_FILE})`); continue; }
    const t = Date.now();
    let r = fn();
    const added = r.ok ? null : newlyBroken(name, fn);
    if (added) r = added;
    const secs = ((Date.now() - t) / 1000).toFixed(1);
    stepSeconds[name] = Number(secs);
    if (!r.skipped && !r.off) ran[name] = Number(secs);
    if (r.ok && !r.off) r.off = unreadIn(name, config, standalone?.engine); // a game's code nobody read is not a pass (lib/unread.mjs)
    if (r.off) { console.log(`off  ${name} ${r.off}`); continue; }
    if (!r.ok && !added && level === 'advise') {
      adviseOf.push(name);
      // whose it is: the changed files its output names, or none (then it was there before this change)
      const touched = changed.filter((f) => (r.out ?? '').includes(f));
      const whose = touched.length ? `in this change: ${touched.slice(0, 3).join(', ')}${touched.length > 3 ? ', ...' : ''}` : 'not your change (none of its files)';
      console.log(`adv  ${name} (${secs}s) - would fail, ${whose}; advise in ${LEVELS_FILE}`);
      if (!touched.length && levels.phase === 'prototype') { notMine++; continue; }
      advised.push(`advice: ${name} (set to advise): ${tail(r.out ?? '').split('\n').filter(Boolean).slice(0, 3).join(' | ')}`);
      continue;
    }
    if (!r.ok) { console.log(`FAIL ${name} (${secs}s)`); console.log(sayFailed(root, name, r.out ?? '', config.failTailLines)); recordStops(name, adviseOf, ran); if (standalone && !process.env.CAIRVIO_AHEAD) settleAhead('.', '', { fresh: true }); process.exit(1); }
    console.log(`ok   ${name} (${secs}s)${r.note ? ' - ' + r.note : ''}`);
  }
  recordStops(null, adviseOf, ran);
  if (notMine) advised.push(`(${notMine} advice line${notMine === 1 ? '' : 's'} about files this change did not touch left out while prototyping: ${cmd('gate:all')} says ${notMine === 1 ? 'it' : 'them'})`);
  for (const line of advised) { console.log(line); said.push(line); }
  console.log(loosenedLine(levels, LEVELS_FILE));
  if (flag('--ship')) console.log(`ship: phase ${levels.phase}, so ${wholeSuite ? 'the whole suite ran' : 'the tests this change reaches ran (the whole suite runs on GitHub after the push)'}`);
}
/** This run in the project's record of what each check stops (lib/gatelog.mjs); a record that can't be written is never a reason to fail. */
function recordStops(stopped, advised, took) {
  if (process.env.CI || standalone?.noRecordPass) return;
  try { recordRun(runsFile(), { at: new Date().toISOString(), branch: gitOk('branch', '--show-current') ?? '', ship: flag('--ship'), took, stopped, advised, ...(gateStartTree ? { tree: gateStartTree } : {}) }); } catch { /* not recorded */ }
}
const started = Date.now();
const gateStartTree = (() => { try { return treeOf('.'); } catch { return null; } })();
const stepSeconds = {}; // each step's seconds, kept with the gate:ship pass (lib/shippass.mjs recordShipTime)
// a pass from before on these files holds again only when this run passes too
const giveBack = gateStartTree && !process.env.CI ? takePasses('.', gateStartTree) : () => {};
runSteps(steps);
giveBack();
// green: --finish and the next gate:ship know these files passed (a write that fails only costs a run)
if (!standalone && flag('--ship') && !process.env.CI && ALLOW.verdict?.allowed.length) recordAllowance();
/** gate:ship passed with a big file inside its allowance: the baseline takes the new size, with the card that used it (lib/size.mjs). */
function recordAllowance() {
  const card = gitOk('config', '--get', `branch.${gitOk('branch', '--show-current')}.card`) || null;
  writeFileSync(baselineFile, JSON.stringify(takeAllowance(baseline, ALLOW.verdict.allowed, card), null, 2) + '\n');
  ALLOW.wrote = true;
  for (const a of ALLOW.verdict.allowed) console.log(`size: ${a.file} took ${a.by} line${a.by === 1 ? '' : 's'} of its allowance${card ? ` for #${card}` : ''} (${a.used + a.by} of ${ALLOW.total} used); ${baselineFile} records it, in this commit`);
}
// the app map (map module): code the map names changed while the map did not (lib/worksheet.mjs)
const mapLines = existsSync('docs/flow/map.js') && existsSync('workflow/tools/lib/worksheet.mjs') ? await import('./lib/worksheet.mjs').then((w) => w.staleMapAdvice(w.loadFlow('.'), changed)).catch(() => []) : [];
// in a session folder: the files this change shares with another running session (lib/claims.mjs), said while both can still settle it
function besideLines() {
  const topic = gitOk('branch', '--show-current') ?? '';
  // (only where the session script is: a project without it has no sessions to settle with)
  if (process.env.CI || !topic || topic === MAIN || !existsSync('workflow/scripts/session.mjs')) return [];
  try {
    const all = sessionClaims(mainOf('.'));
    const self = all.find((s) => s.topic === topic);
    if (!self) return [];
    // against the local main, as the other sessions' claims are (the gate's own base may be origin's: unpushed features are not this change)
    const mine = claimOf({ changed: changedIn('.', self.on) }, neverIn(mainOf('.')));
    return clashAdvice(clashes(mine, all.filter((s) => s.topic !== topic), { skip: stackOf(topic, all) }));
  } catch { return []; }
}
// the size of the change (lib/reviewdue.mjs): in a session with no spec, the outgrew: line when it is no light fix any more; on
// Recompute on a cached gate too: a board plan can change without changing the tree.
function reviewAdvice() {
  const r = reviewContext(root, { tree: shipTree, base: baseArg ?? undefined });
  return reviewLine(r, r);
}
// --ship, the review: line that /ship obeys (the size, the label, a file that keeps coming back, the security triggers, a sensitive file)
function sizeLines() {
  try { return sizeLinesNow(); } catch { return []; /* never a reason for a green gate to fail */ }
}
function sizeLinesNow() {
  const topic = gitOk('branch', '--show-current') ?? '';
  if (process.env.CI) return [];
  const rows = parseNumstat(gitOk('diff', '--numstat', '--no-renames', base) ?? '');
  for (const f of git('ls-files', '--others', '--exclude-standard').split('\n').map((x) => x.trim()).filter(Boolean)) {
    const t = readText(f);
    // a binary file counts no lines, as git's numstat says of it
    if (t != null && !t.slice(0, 8000).includes('\0')) rows.push(...parseNumstat(`${(t.match(/\n/g)?.length ?? 0) + (t && !t.endsWith('\n') ? 1 : 0)}\t0\t${f}`));
  }
  const size = changeSize(rows);
  // approved plan recorded on the branch (or legacy local spec file in worktree or main)
  const legacySpec = topic ? specOf(mainOf('.'), topic, '.') : '';
  const planned = Boolean(gitOk('config', '--get', `branch.${topic}.kitApproved`)) || Boolean(legacySpec);
  const out = [];
  if (topic && topic !== MAIN) {
    // (renames found: a moved file is no deleted one)
    const deleted = (gitOk('diff', '--name-only', '--diff-filter=D', '-M', base) ?? '').split('\n').filter((f) => f && isCode(f) && !isTest(f));
    const removed = ['package.json', 'Cargo.toml', 'pyproject.toml', 'go.mod'].filter((f) => existsSync(f)).flatMap((f) => removedDependencies(f, gitOk('show', `${base}:${f}`) ?? '', readFileSync(f, 'utf8')));
    // the review's threshold, the prototype's where the phase has none (pilot, production); the owner's "never" turns it off
    const at = levels.reviewAtSet ? levels.reviewAt : levels.reviewAt ?? PRESETS.prototype.reviewAt;
    out.push(outgrewLine({ size, at, spec: planned, deleted, removed }));
  }
  return out.filter(Boolean);
}
// a long rule row from before (lib/rulerows.mjs): said when the change touches the doc
const ruleLines = changed.includes('docs/ARCHITECTURE.md') ? ruleRows.filter((r) => !newRuleRows.includes(r)).map((r) => `advice: ${longRowLine('docs/ARCHITECTURE.md', r, ruleMax)}`) : [];
// a baseline from before 4.80 has no rule rows yet: the ratchet starts once --update-baseline writes them
if (ruleText && !('ruleRows' in baseline)) ruleLines.push(`advice: the rules table has no baseline yet, so a long row does not fail: run ${cmd('gate --update-baseline')} to start it (--allow-growth "<why>" if it refuses over doc paths found today)`);
for (const line of [...flakyNow(testPaths), ...specAdvice, ...ruleLines, ...adviceLines(), ...depsLines(), ...guardLines(), ...slowLines(), ...mapLines, ...besideLines(), ...sizeLines(), ...(shipTree ? [reviewAdvice()] : [])]) { console.log(line); said.push(line); }
// recorded after every line is said, so a run that is skipped says them all again (the review: and outgrew: lines too)
// (after the allowance is written: the pass is on the files as they are now, so --finish does not check them again)
if (shipTree) {
  try {
    const tree = ALLOW.wrote ? treeOf('.') : unchanged('.', shipTree);
    recordShipPass('.', tree, said);
    const files = plan.mode === 'suite' ? [...graph.files.keys()].filter(isTest).length : plan.files.length;
    recordShipTime('.', tree, { seconds: Math.round((Date.now() - started) / 100) / 10, tests: Object.entries(stepSeconds).filter(([n]) => n === 'tests' || n.startsWith('tests ')).reduce((t, [, s]) => t + s, 0), files, whole: plan.whole || plan.mode === 'suite' });
  } catch { /* not recorded */ }
}
if (quickKey) { try { unchanged('.', quickKey.split(' ')[0]); recordGatePass('.', quickKey, said); } catch { /* not recorded */ } }
try {
  const topic = gitOk('branch', '--show-current') ?? '';
  // (a copy that runs ahead is no session: ahead.mjs keeps this for the real one)
  if (topic && topic !== MAIN && !process.env.CAIRVIO_AHEAD) {
    captureCheckEvidence(root, {
      mainDir: mainOf('.'),
      worktreeDir: process.cwd(),
      topic,
      kind: 'gate',
      candidateTree: gateStartTree ?? treeOf('.'),
      candidateCommit: gitOk('rev-parse', 'HEAD') || null,
      status: 'passed',
      summary: { base: resolvedBase, ship: flag('--ship') },
      origin: 'gate',
    });
  }
} catch { /* best-effort */ }
console.log(`gate passed in ${((Date.now() - started) / 1000).toFixed(1)}s, ${changed.length} changed files${gone.length ? `, ${gone.length} removed` : ''}`);
