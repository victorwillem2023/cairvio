#!/usr/bin/env node
// Deterministic, read-only verification planner.
//   npm run verify -- --plan                        plan from the current git diff (or unknown scope if clean)
//   npm run verify -- --plan --files a.ts,b.ts      provisional plan before edits from explicit paths
//   npm run verify -- --plan --plan-file <path>     provisional plan from a spec/plan file (never executes plan text)
//   npm run verify -- --plan --card <n>             provisional plan from a GitHub card plan (read-only)
//   npm run verify -- --plan --json                 emit machine-readable JSON with the same facts
//   npm run verify -- --plan --ship                 include ship-stage requirements
//   npm run verify -- --plan --base <ref>           compare diff against <ref> instead of branch base
import './lib/nowindow.mjs';
import './lib/frommain.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { readConfig } from './lib/config.mjs';
import { FILE as LEVELS_FILE, readLevels } from './lib/levels.mjs';
import { cmd, standalone, inMode } from './lib/standalone.mjs';
import { codeTest } from './lib/lang.mjs';
import { globToRegExp, matchesAny } from './lib/glob.mjs';
import { affectedTests, buildGraph, keepsTypeBraces, projectAliases } from './lib/graph.mjs';
import { KIT_TESTS, testPlan } from './lib/testplan.mjs';
import { changeBase } from './lib/branch.mjs';
import { sensitiveFiles } from './lib/signoff.mjs';
import { dueChecks, touchesApp } from './lib/checks.mjs';
import { isTreeish } from './lib/shippass.mjs';
import { extractPathsFromPlan, formatPlanText, normalizePath, planVerification } from './lib/verify.mjs';

const git = (...a) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const gitOk = (...a) => {
  try { return execFileSync('git', ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
};

const root = gitOk('rev-parse', '--show-toplevel') ?? process.cwd();
process.chdir(root);

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const valueOf = (n) => {
  const i = args.indexOf(n);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : null;
};

if (flag('--help') || flag('-h')) {
  console.log([
    `Usage: ${cmd('verify --plan [--json] [--ship] [--base <ref>] [--files a,b] [--plan-file <path>] [--card <n>]')}`,
    '',
    'Read-only verification planner: inspects scope, project rules, dependency graph and available tools.',
    'Never installs packages, edits settings, or executes commands from plan text.',
  ].join('\n'));
  process.exit(0);
}

const config = readConfig();
const levelsPath = standalone?.levelsFile ?? LEVELS_FILE;
const levels = readLevels(
  existsSync(levelsPath) ? readFileSync(levelsPath, 'utf8') : null,
  (config.checks ?? []).map((c) => c.name),
);
const ship = flag('--ship');
const wholeSuite = flag('--all') || (ship && levels.ship === 'all');
const isCode = codeTest(config);
const isTest = (f) => globToRegExp(config.tests).test(f);
const readIf = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);

function detectLang() {
  if (existsSync('Cargo.toml')) return 'rust';
  if (existsSync('go.mod')) return 'go';
  if (existsSync('pyproject.toml') || existsSync('requirements.txt')) return 'python';
  const exts = Array.isArray(config.code) ? config.code : [];
  if (exts.includes('.rs')) return 'rust';
  if (exts.includes('.go')) return 'go';
  if (exts.includes('.py')) return 'python';
  return 'ts';
}
const lang = detectLang();

function hasCommand(cmd) {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  const r = spawnSync(probe, [cmd], { stdio: 'ignore' });
  return r.status === 0;
}

function findBrowserBinary() {
  const env = process.env.CHROME || process.env.BROWSER_PATH;
  if (env && existsSync(env)) return env;
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ]
      : ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge'];
  for (const c of candidates) {
    if (c.includes('/') || c.includes('\\')) {
      if (existsSync(c)) return c;
    } else if (hasCommand(c)) {
      return c;
    }
  }
  return null;
}

function discoverTools() {
  let generator;
  if (lang === 'ts') {
    let pkg = null;
    try { pkg = JSON.parse(readIf('package.json') ?? 'null'); } catch { pkg = null; }
    const declared = Boolean(pkg?.dependencies?.['fast-check'] || pkg?.devDependencies?.['fast-check']);
    const available = existsSync(join('node_modules', 'fast-check', 'package.json'));
    generator = {
      tool: 'fast-check',
      declared,
      available,
      reason: declared && !available
        ? 'fast-check is declared in package.json but not installed in node_modules.'
        : !declared
          ? 'fast-check is not declared in package.json.'
          : undefined,
    };
  } else if (lang === 'python') {
    const py = (readIf('pyproject.toml') ?? '').replace(/#[^\n]*/g, '');
    const declared = /\bhypothesis\b/i.test(py);
    let hasVenvHyp = existsSync(join('.venv', 'Lib', 'site-packages', 'hypothesis'));
    if (!hasVenvHyp && existsSync(join('.venv', 'lib'))) {
      for (const entry of readdirSync(join('.venv', 'lib'))) {
        if (existsSync(join('.venv', 'lib', entry, 'site-packages', 'hypothesis'))) {
          hasVenvHyp = true;
          break;
        }
      }
    }
    const available = declared && hasVenvHyp;
    generator = {
      tool: 'hypothesis',
      declared,
      available,
      reason: declared && !available
        ? 'hypothesis is declared in pyproject.toml but not available in the local environment.'
        : !declared
          ? 'hypothesis is not declared in pyproject.toml.'
          : undefined,
    };
  } else if (lang === 'rust') {
    const cargo = (readIf('Cargo.toml') ?? '').replace(/#[^\n]*/g, '');
    const declared = /^\s*proptest(?:\.[A-Za-z0-9_-]+)?\s*=/m.test(cargo);
    const available = declared && hasCommand('cargo');
    generator = {
      tool: 'proptest',
      declared,
      available,
      reason: declared && !available
        ? 'proptest is declared in Cargo.toml but cargo is not available on PATH.'
        : !declared
          ? 'proptest is not declared in Cargo.toml.'
          : undefined,
    };
  } else {
    const declared = existsSync('go.mod');
    const available = declared && hasCommand('go');
    generator = {
      tool: 'go-fuzz',
      declared,
      available,
      reason: declared && !available
        ? 'go.mod is present but the go binary is not available on PATH.'
        : !declared
          ? 'go.mod is not present.'
          : undefined,
    };
  }

  const browserDeclared = standalone ? standalone.modules?.includes('ui') : existsSync('workflow/scripts/browser.mjs');
  const browserAvailable = browserDeclared && Boolean(findBrowserBinary());

  const smokeWalks = [];
  if (existsSync('tests/smoke')) {
    for (const entry of readdirSync('tests/smoke').filter((f) => f.endsWith('.json')).sort()) {
      const file = `tests/smoke/${entry}`;
      try {
        const parsed = JSON.parse(readFileSync(file, 'utf8'));
        smokeWalks.push({ name: entry.replace(/\.json$/, ''), file, critical: Boolean(parsed?.critical) });
      } catch {
        smokeWalks.push({ name: entry.replace(/\.json$/, ''), file, critical: false });
      }
    }
  }

  return {
    generator,
    browser: {
      declared: browserDeclared,
      available: browserAvailable,
      reason: browserDeclared && !browserAvailable
        ? inMode`workflow/scripts/browser.mjs is installed, but no Chrome/Edge binary was found.`
        : !browserDeclared
          ? inMode`UI browser helper (workflow/scripts/browser.mjs) is not installed.`
          : undefined,
    },
    measure: { available: standalone ? true : existsSync('workflow/tools/measure.mjs') },
    smokeWalks,
  };
}

function toRepoPath(p) {
  const trimmed = String(p ?? '').trim();
  if (!trimmed) return '';
  if (isAbsolute(trimmed)) {
    const rel = relative(root, resolve(trimmed));
    return normalizePath(rel);
  }
  return normalizePath(trimmed);
}

function resolveScope() {
  // Explicit --files or repeatable --file
  const explicit = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--files' && args[i + 1]) {
      for (const p of args[i + 1].split(',')) {
        const n = toRepoPath(p);
        if (n) explicit.push(n);
      }
    } else if (args[i] === '--file' && args[i + 1]) {
      const n = toRepoPath(args[i + 1]);
      if (n) explicit.push(n);
    }
  }
  if (explicit.length) {
    return { source: 'proposed', provisional: true, files: [...new Set(explicit)].sort() };
  }

  const planFile = valueOf('--plan-file');
  if (planFile) {
    if (existsSync(planFile)) {
      const extracted = extractPathsFromPlan(readFileSync(planFile, 'utf8'));
      if (extracted.length) return { source: 'card', provisional: true, files: extracted };
    }
    return { source: 'unknown', provisional: true, files: [] };
  }

  const cardNum = valueOf('--card');
  if (cardNum) {
    const boardCmd = standalone?.cliBin
      ? [standalone.cliBin, 'board', '--show', cardNum]
      : (existsSync('workflow/tools/board.mjs') ? ['workflow/tools/board.mjs', '--show', cardNum] : null);
    if (boardCmd) {
      const r = spawnSync(process.execPath, boardCmd, { encoding: 'utf8' });
      if (r.status === 0 && r.stdout) {
        const extracted = extractPathsFromPlan(r.stdout);
        if (extracted.length) return { source: 'card', provisional: true, files: extracted };
      }
    }
    return { source: 'unknown', provisional: true, files: [] };
  }

  // Default: actual git diff including untracked files
  const baseAsked = valueOf('--base');
  if (baseAsked && !isTreeish('.', baseAsked)) {
    console.error(`Invalid --base ref: ${baseAsked}`);
    process.exit(1);
  }
  const base = baseAsked
    ?? changeBase(gitOk)
    ?? (gitOk('rev-parse', '--verify', 'HEAD') ? 'HEAD' : '4b825dc642cb6eb9a060e54bf8d69288fbee4904');

  const diffOut = gitOk('diff', '--no-renames', '--name-only', base) ?? '';
  const freshOut = gitOk('ls-files', '--others', '--exclude-standard') ?? '';
  const diffFiles = [...new Set([...diffOut.split('\n'), ...freshOut.split('\n')].map(normalizePath).filter(Boolean))].sort();
  if (diffFiles.length) {
    return { source: 'diff', provisional: false, files: diffFiles };
  }

  return { source: 'unknown', provisional: true, files: [] };
}

function buildRepoGraph() {
  const tracked = (gitOk('ls-files', '--cached', '--others', '--exclude-standard') ?? '').split('\n').filter(Boolean);
  const roots = config.roots ?? ['src', 'tests', 'workflow'];
  const skip = config.skipFiles ?? [];
  const files = new Map();
  const others = [];
  for (const f of tracked) {
    if (!roots.some((r) => f.startsWith(r + '/')) || matchesAny(f, skip) || !existsSync(f)) continue;
    if (isCode(f)) files.set(f, readFileSync(f, 'utf8'));
    else others.push(f);
  }
  const graph = buildGraph(files, others, {
    aliases: projectAliases(config.apps, readIf),
    keepBraces: keepsTypeBraces(config.apps, readIf),
  });
  const allTests = [...files.keys()].filter(isTest).sort();
  return { graph, allTests };
}

const scope = resolveScope();
const { graph, allTests } = buildRepoGraph();
const suiteOnly = config.testPicking === false;
let graphUnknown = suiteOnly || scope.source === 'unknown';
let affected = { tests: [], all: graphUnknown };

if (!graphUnknown && scope.files.length) {
  // For provisional pre-edit plans, skip not-yet-created files so they don't trigger unknown-graph;
  // for actual diffs, pass all changed files (including deleted ones) so broken imports stay conservative.
  const targetFiles = scope.provisional ? scope.files.filter((f) => existsSync(f)) : scope.files;
  if (targetFiles.length) {
    affected = affectedTests(graph, targetFiles, {
      isTest,
      ignore: config.ignoreChanged ?? [],
      matches: matchesAny,
    });
  } else {
    affected = { tests: [], all: false };
  }
  if (affected.all) graphUnknown = true;
}

const selection = testPlan({
  whole: wholeSuite,
  unknown: graphUnknown,
  reached: affected.tests,
  allTests,
  changed: scope.files,
  forced: flag('--kit'),
  matches: matchesAny,
  kitTests: KIT_TESTS,
  suite: suiteOnly,
});

const sensitiveMatched = sensitiveFiles(scope.files, config.sensitive?.paths ?? [], matchesAny);
const dueProjectChecks = dueChecks(config.checks ?? [], scope.files, wholeSuite, ship,
  !!process.env.CI || scope.source === 'unknown' || touchesApp(scope.files, isTest, graph.importedBy))
  .filter((d) => d.due)
  .map((d) => ({ name: d.check.name, command: d.check.command }));

let scripts = null;
try {
  const pkg = JSON.parse(readIf('package.json') ?? 'null');
  if (pkg?.scripts && typeof pkg.scripts === 'object') scripts = pkg.scripts;
} catch { scripts = null; }

const plan = planVerification({
  scope,
  phase: levels.phase,
  lang,
  ship,
  scripts,
  config,
  isCode,
  isTest,
  testSelection: selection,
  graphUnknown,
  sensitiveMatched,
  dueProjectChecks,
  tools: discoverTools(),
});

if (flag('--json')) {
  console.log(JSON.stringify(plan, null, 2));
} else {
  console.log(formatPlanText(plan));
}
