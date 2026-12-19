// Step 10: Safe migration from 5.x installed workflow kits to Cairvio (`cairvio adopt`).
// Builds on `workflow/record`, `migrations/index.mjs` and the Step 6 `src/engine.mjs` pipeline.
// Never recursively deletes `workflow/`; removes only hash-verified unchanged machinery.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CONFIG_PATHS, DEFAULTS, readConfig } from '../payload/workflow/tools/lib/config.mjs';
import { loadLayeredConfig, OWNER_KEYS, USER_KEYS } from './config.mjs';
import { applyPlan, backupsDirFor, buildPlan, formatPlan, restoreLatest, validateDestination } from './engine.mjs';
import { checkSync, computeManagedState } from './glue.mjs';
import { SUPPORTED_AGENTS } from './integrations/index.mjs';
import { loadModuleCatalog } from './modules.mjs';
import { LEGACY_MARKERS, readProject, version as bundledVersion } from './project.mjs';

const sha1_16 = text => createHash('sha1').update(String(text).replace(/\r\n/g, '\n'), 'utf8').digest('hex').slice(0, 16);
const sha256Buf = buf => createHash('sha256').update(buf).digest('hex');

const LANG_MAP = { ts: 'typescript', typescript: 'typescript', python: 'python', go: 'go', rust: 'rust' };
const RECORD_VERSION_RE = /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/;

const MACHINERY_PREFIXES = [
  'workflow/tools/',
  'workflow/scripts/',
  'workflow/tests/',
  'workflow/guides/',
  'workflow/config/',
  '.claude/skills/',
  '.opencode/commands/',
  '.opencode/plugins/',
  '.agents/skills/',
];
const MACHINERY_FILES = new Set([
  'workflow/record',
  'workflow/config.json',
  'workflow/levels.json',
]);

const DATA_MOVES = [
  { from: 'workflow/tools/baseline.json', to: '.cairvio/baseline.json' },
  { from: 'workflow/tools/perf-baseline.json', to: '.cairvio/perf-baseline.json' },
  { from: 'workflow/names.json', to: '.cairvio/names.json' },
  { from: 'workflow/loosened-ok.json', to: '.cairvio/loosened-ok.json' },
];

const CORE_SCRIPT_TRANSLATIONS = {
  test: 'node --disable-warning=ExperimentalWarning --import tsx --test "tests/**/*.test.ts"',
  'test:full': 'node --disable-warning=ExperimentalWarning --import tsx --test "tests/**/*.test.ts"',
  'test:one': 'node --disable-warning=ExperimentalWarning --import tsx --test',
  gate: 'cairvio gate',
  'gate:all': 'cairvio gate --all',
  'gate:ship': 'cairvio gate --ship',
  status: 'cairvio status',
  doctor: 'cairvio doctor',
  levels: 'cairvio levels',
  config: 'cairvio config show',
  models: 'cairvio models',
  board: 'cairvio board --labels',
  work: 'cairvio work',
  ship: 'cairvio ship --check',
  session: 'cairvio session --list',
};

const KNOWN_LEGACY_CONFIG_FILES = new Set([...CONFIG_PATHS, 'workflow/config/models.json']);
const LEGACY_STOP_POINTS_RE = /\bworkflow[/\\]scripts[/\\]stop-points\.mjs\b/i;

function isMachineryPath(rel) {
  return MACHINERY_FILES.has(rel) || MACHINERY_PREFIXES.some(p => rel.startsWith(p));
}

function walkFiles(dir, base = dir) {
  const rootSt = lstatSync(dir, { throwIfNoEntry: false });
  if (!rootSt) return [];
  if (rootSt.isSymbolicLink()) throw Error(`Refusing to migrate symbolic link: ${relative(base, dir).replaceAll('\\', '/')}`);
  if (!rootSt.isDirectory()) throw Error(`Expected directory at ${relative(base, dir).replaceAll('\\', '/')}`);
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) throw Error(`Refusing to migrate symbolic link: ${relative(base, abs).replaceAll('\\', '/')}`);
    if (st.isDirectory()) out.push(...walkFiles(abs, base));
    else if (st.isFile()) out.push(relative(base, abs).replaceAll('\\', '/'));
  }
  return out.sort();
}

function gitOut(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
}

function parseRecord(root) {
  const file = join(root, 'workflow/record');
  if (!existsSync(file)) return { exists: false, version: null, fields: {}, hashes: new Map() };
  const text = readFileSync(file, 'utf8');
  const fields = {};
  const hashes = new Map();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const shaMatch = /^sha\s+([0-9a-f]{16})\s+(.+)$/i.exec(trimmed);
    if (shaMatch) {
      const rel = shaMatch[2].replaceAll('\\', '/');
      validateDestination(root, rel);
      hashes.set(rel, shaMatch[1].toLowerCase());
      continue;
    }
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      fields[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  }
  const ver = fields.version ?? null;
  if (ver !== null) {
    if (!RECORD_VERSION_RE.test(ver)) throw Error(`Unsupported workflow/record version: "${ver}"`);
    const major = Number(ver.split('.')[0]);
    const maxMajor = Number(bundledVersion.split('.')[0]);
    if (major < 2 || major > maxMajor) throw Error(`Unsupported workflow/record version: ${ver} (adopt supports 2.x–${maxMajor}.x)`);
  }
  return { exists: true, version: ver, fields, hashes };
}

function detectDirtyState(root) {
  const porcelain = gitOut(root, 'status', '--porcelain');
  const lines = porcelain ? porcelain.split(/\r?\n/).filter(Boolean) : [];
  return { clean: lines.length === 0, entries: lines };
}

function detectActiveSessions(root) {
  const raw = gitOut(root, 'worktree', 'list', '--porcelain');
  const worktrees = raw.split(/\r?\n/).filter(l => l.startsWith('worktree ')).map(l => l.slice('worktree '.length));
  return worktrees.length > 1 ? worktrees.slice(1) : [];
}

function loadKnownScripts(runtimeRoot) {
  const known = {};
  const corePath = join(runtimeRoot, 'starter/package-scripts.json');
  if (existsSync(corePath)) {
    Object.assign(known, JSON.parse(readFileSync(corePath, 'utf8')));
  }
  const catalog = loadModuleCatalog(runtimeRoot);
  for (const mod of catalog.values()) {
    const p = join(mod.dir, 'package-scripts.json');
    if (existsSync(p)) {
      const raw = JSON.parse(readFileSync(p, 'utf8'));
      for (const [k, v] of Object.entries(raw)) known[k] = v;
    }
  }
  return known;
}

function readLegacyLevels(root) {
  const p = join(root, 'workflow/levels.json');
  if (!existsSync(p)) return null;
  const raw = JSON.parse(readFileSync(p, 'utf8'));
  const out = {};
  for (const k of OWNER_KEYS) {
    if (raw[k] !== undefined) out[k] = raw[k];
  }
  return Object.keys(out).length ? out : null;
}

function readHomeConfig(home) {
  const p = join(home, 'config.json');
  if (!existsSync(p)) return {};
  return JSON.parse(readFileSync(p, 'utf8'));
}

function splitHomeSettings(legacyCfg, existingHome) {
  const additions = {};
  const conflicts = [];
  for (const key of USER_KEYS) {
    if (key === 'schemaVersion') continue;
    const val = legacyCfg[key];
    if (val === undefined) continue;
    if (existingHome[key] === undefined) {
      additions[key] = structuredClone(val);
    } else if (JSON.stringify(existingHome[key]) !== JSON.stringify(val)) {
      conflicts.push({ key, existing: existingHome[key], legacy: val });
    }
  }
  return { additions, conflicts };
}

function inferAgents(root, record) {
  const found = new Set();
  const recAgents = String(record.fields.agent ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  for (const a of recAgents) {
    if (SUPPORTED_AGENTS.includes(a)) found.add(a);
  }
  if (existsSync(join(root, '.claude/settings.json'))) found.add('claude');
  if (existsSync(join(root, '.opencode/plugins/stop-points.js')) || existsSync(join(root, 'opencode.jsonc'))) found.add('opencode');
  if (existsSync(join(root, '.agents/hooks/stop-points.json'))) found.add('antigravity');
  if (existsSync(join(root, '.codex/hooks.json'))) found.add('codex');
  return [...found].sort();
}

function buildProjectDoc(root, record, legacyCfg, catalog) {
  const rawProfile = record.fields.profile ?? (record.fields.lean === '1' ? 'solo' : 'product');
  const profile = ['solo', 'product', 'team', 'minimal'].includes(rawProfile) ? rawProfile : 'product';
  const language = LANG_MAP[record.fields.lang ?? 'ts'] ?? 'typescript';
  const rawMods = String(record.fields.modules ?? '').split(',').map(s => s.trim()).filter(m => catalog.has(m));
  const modSet = new Set(rawMods);
  // Ensure dependencies are satisfied (e.g. cluster -> deploy)
  for (const m of [...modSet]) {
    for (const req of catalog.get(m)?.requires ?? []) modSet.add(req);
  }
  const modules = [...catalog.keys()].filter(m => modSet.has(m));
  const agents = inferAgents(root, record);

  const commands = {};
  const legCmds = legacyCfg.commands ?? {};
  if (typeof legCmds.testAll === 'string' && legCmds.testAll.trim()) commands.test = legCmds.testAll.trim();
  if (typeof legCmds.typecheck === 'string' && legCmds.typecheck.trim()) commands.typecheck = legCmds.typecheck.trim();
  if (typeof legCmds.build === 'string' && legCmds.build.trim()) commands.build = legCmds.build.trim();
  if (!commands.test) commands.test = language === 'python' ? 'uv run pytest' : language === 'go' ? 'go test ./...' : language === 'rust' ? 'cargo test' : 'npm test';
  if (!commands.typecheck) commands.typecheck = language === 'python' ? 'uv run mypy src' : language === 'go' ? 'go vet ./...' : language === 'rust' ? 'cargo check' : 'npm run typecheck';

  const doc = {
    schemaVersion: 1,
    version: bundledVersion,
    profile,
    language,
    modules,
    ...(agents.length ? { agents } : {}),
    ...(record.fields.repo && /^[a-z0-9][a-z0-9-]*\/[a-z0-9_][a-z0-9._-]*$/i.test(record.fields.repo) ? { repo: record.fields.repo } : {}),
    commands,
  };
  if (Array.isArray(legacyCfg.roots)) {
    const cleaned = legacyCfg.roots.filter(r => typeof r === 'string' && r !== 'workflow');
    if (cleaned.length) doc.roots = cleaned;
  }
  if (Array.isArray(legacyCfg.skipFiles) && legacyCfg.skipFiles.length) doc.skipFiles = legacyCfg.skipFiles;
  if (typeof legacyCfg.tests === 'string' && legacyCfg.tests.trim()) {
    const cleanedTests = legacyCfg.tests.trim() === '{tests,workflow/tests}/**/*.test.ts'
      ? 'tests/**/*.test.ts'
      : legacyCfg.tests.trim();
    doc.tests = cleanedTests;
  }
  if (Array.isArray(legacyCfg.ignoreChanged)) {
    const cleanedIgnore = legacyCfg.ignoreChanged.filter(p => typeof p === 'string' && !p.startsWith('workflow/'));
    if (cleanedIgnore.length) doc.ignoreChanged = cleanedIgnore;
  }
  if (Array.isArray(legacyCfg.checks)) {
    const defaultCheckNames = new Set((DEFAULTS.checks ?? []).map(c => c.name));
    const customChecks = legacyCfg.checks.filter(c => c && typeof c === 'object' && c.name && !defaultCheckNames.has(c.name));
    if (customChecks.length) doc.checks = structuredClone(customChecks);
  }
  if (Array.isArray(legacyCfg.boundaries) && legacyCfg.boundaries.length) doc.boundaries = legacyCfg.boundaries;
  if (Array.isArray(legacyCfg.licences) && legacyCfg.licences.length) doc.licences = legacyCfg.licences;
  for (const objKey of ['size', 'budget', 'deploy', 'board', 'docs', 'map', 'security']) {
    if (legacyCfg[objKey] && typeof legacyCfg[objKey] === 'object' && !Array.isArray(legacyCfg[objKey]) && Object.keys(legacyCfg[objKey]).length) {
      doc[objKey] = structuredClone(legacyCfg[objKey]);
    }
  }
  return doc;
}

/**
 * Inventories a 5.x legacy repository without modifying anything on disk.
 * Returns all discovered settings, data moves, script translations, cleanups, retained files, and home diffs.
 */
export function inventoryLegacy(context) {
  const root = context.worktreeRoot;
  const record = parseRecord(root);
  const catalog = loadModuleCatalog(context.runtimeRoot);
  const dirty = detectDirtyState(root);
  const activeSessions = detectActiveSessions(root);

  const hasLegacyCfg = existsSync(join(root, 'workflow/config')) || existsSync(join(root, 'workflow/config.json'));
  const legacyCfg = hasLegacyCfg ? readConfig(root) : {};

  const projectDoc = buildProjectDoc(root, record, legacyCfg, catalog);
  const ownerDoc = readLegacyLevels(root);
  const existingHome = readHomeConfig(context.home);
  const homeSplit = splitHomeSettings(legacyCfg, existingHome);

  // 1) Collect data moves (baselines, specs, names, loosened-ok)
  const dataMoves = [];
  const moveSources = new Set();
  for (const m of DATA_MOVES) {
    if (!existsSync(join(root, m.from))) continue;
    validateDestination(root, m.from);
    validateDestination(root, m.to);
    if (existsSync(join(root, m.to))) {
      throw Error(`Destination collision during adopt: ${m.to} already exists`);
    }
    dataMoves.push({ from: m.from, to: m.to });
    moveSources.add(m.from);
  }
  const specsDir = join(root, 'workflow/specs');
  if (existsSync(specsDir)) {
    for (const rel of walkFiles(specsDir, root)) {
      const dest = '.cairvio/specs/' + rel.slice('workflow/specs/'.length);
      validateDestination(root, rel);
      validateDestination(root, dest);
      if (existsSync(join(root, dest))) {
        throw Error(`Destination collision during adopt: ${dest} already exists`);
      }
      dataMoves.push({ from: rel, to: dest });
      moveSources.add(rel);
    }
  }

  // 2) Analyse package.json scripts
  const knownScripts = loadKnownScripts(context.runtimeRoot);
  const moduleScriptMap = {};
  for (const name of projectDoc.modules) {
    Object.assign(moduleScriptMap, catalog.get(name)?.scripts ?? {});
  }
  const scriptPlan = { content: null, translated: [], removed: [], flagged: [], liveRefs: new Set() };
  const pkgPath = join(root, 'package.json');
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const nextScripts = { ...(pkg.scripts ?? {}) };
    let changed = false;
    for (const [k, v] of Object.entries(pkg.scripts ?? {})) {
      if (typeof v !== 'string') continue;
      if (k === 'test:kit' && (/workflow\/tests|workflow\/tools/.test(v) || v.trim() === 'echo the minimal profile has no kit tests')) {
        delete nextScripts[k];
        scriptPlan.removed.push(k);
        changed = true;
        continue;
      }
      if (knownScripts[k] && v.trim() === knownScripts[k].trim()) {
        if (CORE_SCRIPT_TRANSLATIONS[k]) {
          nextScripts[k] = CORE_SCRIPT_TRANSLATIONS[k];
          scriptPlan.translated.push({ name: k, to: CORE_SCRIPT_TRANSLATIONS[k] });
          changed = true;
        } else if (moduleScriptMap[k]) {
          nextScripts[k] = moduleScriptMap[k];
          scriptPlan.translated.push({ name: k, to: moduleScriptMap[k] });
          changed = true;
        } else if (/workflow\/(?:tools|scripts)\//.test(v)) {
          delete nextScripts[k];
          scriptPlan.removed.push(k);
          changed = true;
        }
        continue;
      }
      // Flag any custom script that still references workflow/tools or workflow/scripts (POSIX or Windows paths)
      const refMatch = v.match(/workflow[/\\](?:tools|scripts)[/\\][a-z0-9/_\\.-]+/gi);
      if (refMatch) {
        const normalized = refMatch.map(r => r.replaceAll('\\', '/'));
        scriptPlan.flagged.push({ name: k, command: v, refs: normalized });
        for (const r of normalized) scriptPlan.liveRefs.add(r);
      }
    }
    if (changed) {
      scriptPlan.content = JSON.stringify({ ...pkg, scripts: nextScripts }, null, 2) + '\n';
    }
  }

  // 3) Classify every file under workflow/ and recorded machinery (NEVER rm -rf workflow/)
  const toDelete = [];
  const retained = [];
  const candidates = new Set([...record.hashes.keys()]);
  if (existsSync(join(root, 'workflow'))) {
    for (const rel of walkFiles(join(root, 'workflow'), root)) candidates.add(rel);
  }
  for (const rel of [...candidates].sort()) {
    const abs = join(root, rel);
    if (!existsSync(abs)) continue;
    if (moveSources.has(rel)) continue;
    const st = lstatSync(abs);
    if (st.isSymbolicLink()) throw Error(`Refusing to migrate symbolic link: ${rel}`);
    if (!st.isFile()) continue;

    // Never delete a file referenced by a flagged custom script
    if (scriptPlan.liveRefs.has(rel)) {
      retained.push({ path: rel, reason: 'referenced by custom package.json script' });
      continue;
    }
    if (!isMachineryPath(rel)) {
      retained.push({ path: rel, reason: 'non-machinery or custom file' });
      continue;
    }
    // Always remove workflow/record, workflow/config.json, workflow/levels.json & workflow/config/* once migrated
    // ONLY if unchanged (when hash exists) OR for workflow/record itself (which is the 5.x marker).
    if (rel === 'workflow/record') {
      toDelete.push({ path: rel, hash: sha256Buf(readFileSync(abs)) });
      continue;
    }
    if (rel === 'workflow/config.json' || rel === 'workflow/levels.json' || KNOWN_LEGACY_CONFIG_FILES.has(rel)) {
      toDelete.push({ path: rel, hash: sha256Buf(readFileSync(abs)) });
      continue;
    }
    if (rel.startsWith('workflow/config/')) {
      retained.push({ path: rel, reason: 'unrecognized file in workflow/config/' });
      continue;
    }
    const recordedHash = record.hashes.get(rel);
    if (!recordedHash) {
      retained.push({ path: rel, reason: 'no recorded hash in workflow/record' });
      continue;
    }
    const currentText = readFileSync(abs, 'utf8');
    if (sha1_16(currentText) === recordedHash) {
      toDelete.push({ path: rel, hash: sha256Buf(readFileSync(abs)) });
    } else {
      retained.push({ path: rel, reason: 'modified by user (hash differs from workflow/record)' });
    }
  }

  return {
    record,
    dirty,
    activeSessions,
    projectDoc,
    ownerDoc,
    homeSplit,
    existingHome,
    dataMoves,
    scriptPlan,
    toDelete,
    retained,
  };
}

/** Builds a single Step-6 engine plan from a legacy inventory. */
export function buildAdoptPlan(context, inv, { updateHome = false } = {}) {
  const root = context.worktreeRoot;
  const operations = [];

  // 1) Write cairvio.json
  operations.push({
    kind: 'write',
    path: 'cairvio.json',
    owner: 'project',
    content: JSON.stringify(inv.projectDoc, null, 2) + '\n',
  });

  // 2) Write .cairvio/levels.json if legacy levels existed
  if (inv.ownerDoc) {
    operations.push({
      kind: 'write',
      path: '.cairvio/levels.json',
      owner: 'owner',
      content: JSON.stringify(inv.ownerDoc, null, 2) + '\n',
    });
  }

  // 3) Move project data (baselines, waiting specs, names, loosened-ok)
  for (const m of inv.dataMoves) {
    const srcAbs = join(root, m.from);
    const data = readFileSync(srcAbs);
    operations.push({
      kind: 'write',
      path: m.to,
      owner: 'project',
      content: data,
    });
    operations.push({
      kind: 'delete',
      path: m.from,
      owner: 'project',
      expectedBeforeHash: sha256Buf(data),
    });
  }

  // 4) Update package.json scripts if translated/cleaned
  if (inv.scriptPlan.content !== null) {
    const pkgData = readFileSync(join(root, 'package.json'));
    operations.push({
      kind: 'write',
      path: 'package.json',
      owner: 'project',
      content: inv.scriptPlan.content,
      expectedBeforeHash: sha256Buf(pkgData),
    });
  }

  // 5) Optional home config update (only on explicit --update-home, never overwriting conflicts)
  if (updateHome && Object.keys(inv.homeSplit.additions).length) {
    const nextHome = {
      schemaVersion: 1,
      ...inv.existingHome,
      ...inv.homeSplit.additions,
    };
    operations.push({
      kind: 'write',
      scope: 'home',
      path: 'config.json',
      owner: 'machine',
      content: JSON.stringify(nextHome, null, 2) + '\n',
    });
  }

  // 6) Generate managed integrations (.gitignore, agent hooks, .cairvio/glue.json)
  //    Strip legacy 5.x `workflow/scripts/stop-points.mjs` hooks from .claude/settings.json while preserving user hooks.
  const { operations: managedOps } = computeManagedState(context, inv.projectDoc);
  for (const op of managedOps) {
    if (op.kind === 'write' && op.path === '.claude/settings.json' && typeof op.content === 'string') {
      try {
        const parsed = JSON.parse(op.content);
        if (parsed.hooks && typeof parsed.hooks === 'object') {
          for (const [ev, groups] of Object.entries(parsed.hooks)) {
            if (!Array.isArray(groups)) continue;
            const cleaned = groups
              .map(g => ({ ...g, hooks: (g.hooks ?? []).filter(h => !LEGACY_STOP_POINTS_RE.test(String(h?.command ?? ''))) }))
              .filter(g => g.hooks.length > 0);
            if (cleaned.length) parsed.hooks[ev] = cleaned;
            else delete parsed.hooks[ev];
          }
          op.content = JSON.stringify(parsed, null, 2) + '\n';
        }
      } catch { /* keep computed content */ }
    }
    operations.push(op);
  }

  // 7) Delete verified unchanged legacy machinery (rechecking source hash at apply time)
  const writtenPaths = new Set(operations.filter(o => o.kind === 'write' && (o.scope ?? 'project') === 'project').map(o => o.path));
  for (const item of inv.toDelete) {
    if (writtenPaths.has(item.path)) continue;
    operations.push({
      kind: 'delete',
      path: item.path,
      owner: 'integration',
      expectedBeforeHash: item.hash,
    });
  }

  // 8) Unset local git config workflow.kit
  operations.push({
    kind: 'git-config',
    key: 'workflow.kit',
    value: null,
    owner: 'integration',
  });

  return buildPlan({
    command: 'adopt',
    projectRoot: root,
    worktreeRoot: root,
    home: context.home,
    operations,
    allowHome: updateHome,
  });
}

function latestManifestInfo(home, worktreeRoot) {
  const ptr = join(backupsDirFor(home, worktreeRoot), 'latest.json');
  if (!existsSync(ptr)) return null;
  try {
    const { id } = JSON.parse(readFileSync(ptr, 'utf8'));
    const mPath = join(backupsDirFor(home, worktreeRoot), `${id}.json`);
    const m = existsSync(mPath) ? JSON.parse(readFileSync(mPath, 'utf8')) : null;
    return { id, status: m?.status ?? null };
  } catch {
    return null;
  }
}

/** Verifies the adopted project after apply; throws if any parity or integrity check fails. */
export function verifyAdoptedProject(context) {
  const nextContext = { ...context, mode: 'standalone', projectRoot: context.worktreeRoot };
  const project = readProject(context.worktreeRoot);
  loadLayeredConfig(nextContext);
  checkSync(nextContext, project);
  return { ok: true, project };
}

/**
 * Applies an adopt plan and verifies the migrated project.
 * If apply OR post-apply verification fails, rolls back to the pre-apply state automatically.
 */
export function applyAdoptPlan(context, plan, opts = {}) {
  const before = latestManifestInfo(plan.home, plan.worktreeRoot);
  try {
    const applied = applyPlan(plan, opts);
    if (opts.onAfterApply) opts.onAfterApply();
    verifyAdoptedProject(context);
    return applied;
  } catch (err) {
    const after = latestManifestInfo(plan.home, plan.worktreeRoot);
    if (after && after.id !== before?.id && (after.status === 'in_progress' || after.status === 'completed')) {
      try {
        restoreLatest({ worktreeRoot: plan.worktreeRoot, home: plan.home });
      } catch { /* keep original error */ }
    }
    throw err;
  }
}

export function runAdoptCli(args, context) {
  if (!context.worktreeRoot) {
    throw Error('Run cairvio adopt inside a Git repository.');
  }
  if (context.projectRoot && context.projectRoot !== context.worktreeRoot) {
    throw Error('Run cairvio adopt at the Git worktree root.');
  }

  let apply = false;
  let dryRun = false;
  let updateHome = false;
  let allowSessions = false;
  let json = false;
  for (const a of args) {
    if (a === '--apply') apply = true;
    else if (a === '--dry-run') dryRun = true;
    else if (a === '--update-home') updateHome = true;
    else if (a === '--allow-sessions') allowSessions = true;
    else if (a === '--json') json = true;
    else throw Error('Unsupported adopt option: ' + a + '. Usage: cairvio adopt [--dry-run | --apply] [--update-home] [--allow-sessions] [--json]');
  }
  if (apply && dryRun) throw Error('Cannot combine --dry-run and --apply.');
  const isDryRun = !apply;

  const root = context.worktreeRoot;
  const hasCairvio = existsSync(join(root, 'cairvio.json'));
  const hasLegacy = LEGACY_MARKERS.some(m => existsSync(join(root, m)));

  // Second adoption is a clean no-op
  if (hasCairvio && !hasLegacy) {
    const res = { alreadyAdopted: true, dryRun: isDryRun, changed: 0 };
    if (json) console.log(JSON.stringify(res, null, 2));
    else console.log('Project is already adopted by Cairvio (no changes needed).');
    return res;
  }
  if (hasCairvio && hasLegacy) {
    throw Error('Mixed project layouts: cairvio.json already exists alongside 5.x workflow files. Resolve the conflict before running cairvio adopt.');
  }
  if (!hasLegacy) {
    throw Error('No 5.x legacy workflow installation found. Run "cairvio init" to enable Cairvio.');
  }

  const inv = inventoryLegacy(context);
  if (!isDryRun) {
    if (!inv.dirty.clean) {
      throw Error(`Adopt --apply requires a clean Git worktree. Commit or stash changes first:\n  ${inv.dirty.entries.slice(0, 10).join('\n  ')}`);
    }
    if (inv.activeSessions.length && !allowSessions) {
      throw Error(`Cannot apply adopt while linked session worktrees are active: ${inv.activeSessions.join(', ')} (pass --allow-sessions to adopt main while leaving linked worktrees untouched)`);
    }
  }

  const plan = buildAdoptPlan(context, inv, { updateHome });

  const summary = {
    alreadyAdopted: false,
    dryRun: isDryRun,
    fromVersion: inv.record.version,
    toVersion: bundledVersion,
    profile: inv.projectDoc.profile,
    language: inv.projectDoc.language,
    modules: inv.projectDoc.modules,
    agents: inv.projectDoc.agents ?? [],
    dirty: !inv.dirty.clean,
    activeSessions: inv.activeSessions,
    dataMoves: inv.dataMoves,
    translatedScripts: inv.scriptPlan.translated,
    removedScripts: inv.scriptPlan.removed,
    flaggedScripts: inv.scriptPlan.flagged,
    deletedMachinery: inv.toDelete.length,
    retained: inv.retained,
    homeAdditions: Object.keys(inv.homeSplit.additions),
    homeConflicts: inv.homeSplit.conflicts.map(c => c.key),
    homeUpdated: updateHome && Object.keys(inv.homeSplit.additions).length > 0,
    changed: plan.entries.filter(e => e.action !== 'noop').length,
  };

  if (isDryRun) {
    if (json) console.log(JSON.stringify(summary, null, 2));
    else {
      console.log(`Cairvio adopt preview (${inv.record.version ?? '5.x'} -> ${bundledVersion})`);
      console.log(`  Profile: ${summary.profile} | Language: ${summary.language} | Modules: ${summary.modules.join(', ') || '(none)'}`);
      console.log(`  Data moves: ${summary.dataMoves.length} | Machinery deletions: ${summary.deletedMachinery} | Retained files: ${summary.retained.length}`);
      if (summary.flaggedScripts.length) console.log(`  Flagged custom scripts: ${summary.flaggedScripts.map(s => s.name).join(', ')}`);
      if (summary.homeAdditions.length) console.log(`  Personal settings available for ~/.cairvio/config.json (pass --update-home): ${summary.homeAdditions.join(', ')}`);
      if (summary.homeConflicts.length) console.log(`  Personal setting conflicts (preserved): ${summary.homeConflicts.join(', ')}`);
      if (summary.dirty) console.log('  Note: worktree has uncommitted changes; commit or stash before running --apply.');
      console.log('');
      console.log(formatPlan(plan));
    }
    return summary;
  }

  const applied = applyAdoptPlan(context, plan);
  summary.changed = applied.changed;
  if (json) console.log(JSON.stringify(summary, null, 2));
  else {
    console.log(`Adopted project into Cairvio ${bundledVersion} (${applied.changed} operation(s) applied).`);
    if (summary.dataMoves.length) console.log(`  Moved ${summary.dataMoves.length} data file(s) into .cairvio/.`);
    if (summary.retained.length) console.log(`  Retained ${summary.retained.length} modified/unrecorded file(s).`);
    if (summary.flaggedScripts.length) console.log(`  Flagged ${summary.flaggedScripts.length} custom script(s) for manual review.`);
    console.log('  Run "cairvio restore" if you want to undo this adoption.');
  }
  return summary;
}
