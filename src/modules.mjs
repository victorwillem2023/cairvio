// Module catalog, every-file classifier, dependency/conflict validator, and `cairvio module` CLI.
// Keeps runtime tools, checks, skills and guides inside the Cairvio package; copies starter assets
// only on explicit `--scaffold` and preserves user code, docs and edited files on removal.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyPlan, backupsDirFor, buildPlan, formatPlan, restoreLatest } from './engine.mjs';
import { computeManagedState } from './glue.mjs';

const LANG_STARTER_DIR = {
  typescript: 'starter-ts',
  python: 'starter-python',
  go: 'starter-go',
  rust: 'starter-rust',
};

const ALL_LANG_STARTERS = new Set(Object.values(LANG_STARTER_DIR));

function walkRelativeFiles(dir, base = dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkRelativeFiles(abs, base));
    else if (entry.isFile()) out.push(relative(base, abs).replaceAll('\\', '/'));
  }
  return out.sort();
}

/**
 * Classifies every file inside `modules/<name>/` into an explicit ownership role.
 * Throws if any file cannot be classified so no module asset slips through unmapped.
 */
export function classifyModuleFile(relPath) {
  const norm = relPath.replaceAll('\\', '/');
  if (norm === 'module.json') return { role: 'manifest', runtimeOnly: true };
  if (norm === 'config.json') return { role: 'config', runtimeOnly: true };
  if (norm === 'package-scripts.json') return { role: 'scripts', runtimeOnly: true };
  if (/^claude-section(?:-[a-z0-9-]+)?\.md$/i.test(norm)) return { role: 'claude-fragment', runtimeOnly: true };
  if (norm.startsWith('payload/.claude/skills/')) return { role: 'runtime-skill', runtimeOnly: true };
  if (norm.startsWith('payload/docs/run/')) return { role: 'runtime-guide', runtimeOnly: true };
  if (norm.startsWith('payload/workflow/') || norm.startsWith('payload/docs/flow/')) {
    return { role: 'runtime-tool', runtimeOnly: true };
  }
  if (norm.startsWith('payload/.github/workflows/')) {
    return { role: 'ci-template', runtimeOnly: false, dest: norm.slice('payload/'.length) };
  }
  if (norm.startsWith('starter/')) {
    return { role: 'starter-asset', runtimeOnly: false, lang: 'common', dest: norm.slice('starter/'.length) };
  }
  const first = norm.split('/')[0];
  if (ALL_LANG_STARTERS.has(first)) {
    const lang = Object.entries(LANG_STARTER_DIR).find(([, dir]) => dir === first)?.[0] ?? 'common';
    return { role: 'starter-asset', runtimeOnly: false, lang, dest: norm.slice(first.length + 1) };
  }
  throw Error(`Unclassified module file: ${norm}`);
}

/** Translates a module's package-scripts.json into standalone Cairvio commands vs direct app scripts. */
function mapModuleScripts(moduleName, rawScripts) {
  const mapped = {};
  const runtimeTargets = Object.create(null);
  for (const [scriptName, cmd] of Object.entries(rawScripts ?? {})) {
    const m = /^node\s+(?:(.+?)\s+)?(workflow\/[a-z0-9/_-]+\.mjs)(?:\s+(.*))?$/i.exec(cmd.trim());
    if (m) {
      const nodeFlags = m[1] ? m[1].trim().split(/\s+/).filter(Boolean) : [];
      const targetRel = 'payload/' + m[2];
      const extraArgs = m[3] ? m[3].trim().split(/\s+/).filter(Boolean) : [];
      runtimeTargets[scriptName] = { nodeFlags, targetRel, extraArgs };
      mapped[scriptName] = `cairvio module run ${moduleName} ${scriptName}`;
    } else {
      mapped[scriptName] = cmd;
    }
  }
  return { mapped, runtimeTargets };
}

/** Loads and classifies all modules from `runtimeRoot/modules/`. Returns an ordered Map. */
export function loadModuleCatalog(runtimeRoot) {
  const dir = join(runtimeRoot, 'modules');
  if (!existsSync(dir)) return new Map();
  const entries = [];
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const modDir = join(dir, d.name);
    const manifestPath = join(modDir, 'module.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const configPath = join(modDir, 'config.json');
    const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : null;
    const scriptsPath = join(modDir, 'package-scripts.json');
    const rawScripts = existsSync(scriptsPath) ? JSON.parse(readFileSync(scriptsPath, 'utf8')) : {};
    const { mapped: scripts, runtimeTargets } = mapModuleScripts(d.name, rawScripts);
    const files = walkRelativeFiles(modDir).map(rel => ({ rel, ...classifyModuleFile(rel) }));
    const claudeFragments = files
      .filter(f => f.role === 'claude-fragment')
      .map(f => ({ file: f.rel, content: readFileSync(join(modDir, f.rel), 'utf8').trim() }));
    const skills = [...new Set(
      files
        .filter(f => f.role === 'runtime-skill' && f.rel.endsWith('/SKILL.md'))
        .map(f => f.rel.slice('payload/.claude/skills/'.length).split('/')[0])
    )].sort();
    const guides = files
      .filter(f => f.role === 'runtime-guide' && f.rel.endsWith('.md'))
      .map(f => f.rel.slice('payload/docs/run/'.length, -3))
      .sort();
    entries.push({
      name: d.name,
      order: manifest.order ?? 99,
      default: Boolean(manifest.default),
      what: manifest.what ?? '',
      requires: Array.isArray(manifest.requires) ? [...manifest.requires] : [],
      conflicts: Array.isArray(manifest.conflicts) ? [...manifest.conflicts] : [],
      npm: Array.isArray(manifest.npm) ? [...manifest.npm] : [],
      npmDev: manifest.npmDev ?? null,
      dependabot: Array.isArray(manifest.dependabot) ? [...manifest.dependabot] : [],
      claudeTip: manifest.claudeTip ?? '',
      claudeFragments,
      config,
      scripts,
      runtimeTargets,
      skills,
      guides,
      files,
      dir: modDir,
    });
  }
  entries.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  return new Map(entries.map(e => [e.name, e]));
}

/** Returns all known module names in catalog order. */
export function knownModuleNames(runtimeRoot) {
  return [...loadModuleCatalog(runtimeRoot).keys()];
}

/**
 * Validates a proposed module set change (`toAdd`, `toRemove`) against `catalog`.
 * Checks unknown names, dependency requirements (`requires`), reverse dependencies on removal,
 * and mutual `conflicts`. Returns canonically ordered `{ next, added, removed }`.
 */
export function validateModuleChange(catalog, currentModules, { toAdd = [], toRemove = [] } = {}) {
  const known = [...catalog.keys()];
  const unknown = [...toAdd, ...toRemove].filter(m => !catalog.has(m));
  if (unknown.length) {
    throw Error(`Unknown module(s): ${unknown.join(', ')}. Available: ${known.join(', ')}`);
  }
  const overlap = toAdd.filter(m => toRemove.includes(m));
  if (overlap.length) {
    throw Error(`Cannot both add and remove module(s): ${overlap.join(', ')}`);
  }
  const currentSet = new Set(currentModules ?? []);
  const nextSet = new Set(currentSet);
  for (const m of toAdd) nextSet.add(m);
  for (const m of toRemove) nextSet.delete(m);

  // Check dependencies and conflicts for every module in the resulting set.
  for (const name of nextSet) {
    const mod = catalog.get(name);
    for (const req of mod.requires) {
      if (!nextSet.has(req)) {
        if (toRemove.includes(req)) {
          throw Error(`Cannot remove module "${req}" while "${name}" is enabled (remove "${name}" too).`);
        }
        throw Error(`Module "${name}" requires "${req}". Enable "${req}" first or add both together.`);
      }
    }
    for (const conflict of mod.conflicts) {
      if (nextSet.has(conflict)) {
        throw Error(`Module "${name}" conflicts with "${conflict}".`);
      }
    }
  }

  const next = known.filter(m => nextSet.has(m));
  const added = known.filter(m => !currentSet.has(m) && nextSet.has(m));
  const removed = known.filter(m => currentSet.has(m) && !nextSet.has(m));
  return { next, added, removed };
}

/** Returns the write-once starter/CI asset files for `moduleName` matching `language`. */
export function moduleScaffoldFiles(catalog, moduleName, language) {
  const mod = catalog.get(moduleName);
  if (!mod) throw Error(`Unknown module: ${moduleName}`);
  const out = [];
  const seen = new Set();
  const want = f => (f.role === 'starter-asset' && (f.lang === 'common' || f.lang === language)) || f.role === 'ci-template';
  for (const f of mod.files) {
    if (!want(f) || !f.dest) continue;
    if (seen.has(f.dest)) continue;
    seen.add(f.dest);
    out.push({ src: join(mod.dir, f.rel), dest: f.dest, role: f.role });
  }
  return out;
}

/**
 * Computes the next `package.json` text (or null if unchanged/absent) when adding/removing modules.
 * - Never overwrites an existing user-edited script.
 * - On remove, deletes a script only if its current value still equals the module's managed script.
 */
function planPackageScripts(root, catalog, { added = [], removed = [] } = {}) {
  const pkgPath = join(root, 'package.json');
  if (!existsSync(pkgPath)) return { content: null, addedScripts: [], removedScripts: [], retainedScripts: [] };
  let pkg;
  try { pkg = JSON.parse(readFileSync(pkgPath, 'utf8')); }
  catch { return { content: null, addedScripts: [], removedScripts: [], retainedScripts: [] }; }
  const scripts = { ...(pkg.scripts ?? {}) };
  let changed = false;
  const addedScripts = [];
  const removedScripts = [];
  const retainedScripts = [];

  for (const name of added) {
    const mod = catalog.get(name);
    for (const [k, v] of Object.entries(mod?.scripts ?? {})) {
      if (!(k in scripts)) {
        scripts[k] = v;
        addedScripts.push(k);
        changed = true;
      }
    }
  }
  for (const name of removed) {
    const mod = catalog.get(name);
    for (const [k, v] of Object.entries(mod?.scripts ?? {})) {
      if (!(k in scripts)) continue;
      if (scripts[k] === v) {
        delete scripts[k];
        removedScripts.push(k);
        changed = true;
      } else {
        retainedScripts.push(k);
      }
    }
  }
  if (!changed) return { content: null, addedScripts, removedScripts, retainedScripts };
  const nextPkg = { ...pkg, scripts };
  return {
    content: JSON.stringify(nextPkg, null, 2) + '\n',
    addedScripts,
    removedScripts,
    retainedScripts,
  };
}

/** Builds a Step-6 engine plan for `cairvio module add` or `cairvio module remove`. */
export function buildModulePlan(context, project, { toAdd = [], toRemove = [], scaffold = false } = {}) {
  const root = context.worktreeRoot;
  const catalog = loadModuleCatalog(context.runtimeRoot);
  const { next, added, removed } = validateModuleChange(catalog, project.modules, { toAdd, toRemove });

  const rawDoc = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8'));
  const nextDoc = { ...rawDoc, modules: next };
  const nextProject = { ...project, modules: next };

  const operations = [];
  const scaffolded = [];
  const skippedExisting = [];

  // 1) Update cairvio.json
  operations.push({
    kind: 'write',
    path: 'cairvio.json',
    owner: 'project',
    content: JSON.stringify(nextDoc, null, 2) + '\n',
  });

  // 2) Update package.json scripts if present and affected
  const pkgPlan = planPackageScripts(root, catalog, { added, removed });
  if (pkgPlan.content !== null) {
    operations.push({
      kind: 'write',
      path: 'package.json',
      owner: 'project',
      content: pkgPlan.content,
    });
  }

  // 3) Optional write-once starter assets ONLY when explicitly requested via `--scaffold`
  if (scaffold && toAdd.length) {
    const queuedDest = new Set();
    for (const name of [...new Set(toAdd)]) {
      for (const asset of moduleScaffoldFiles(catalog, name, project.language)) {
        if (queuedDest.has(asset.dest)) continue;
        const destAbs = join(root, asset.dest);
        if (existsSync(destAbs)) {
          skippedExisting.push(asset.dest);
          continue;
        }
        queuedDest.add(asset.dest);
        operations.push({
          kind: 'write',
          path: asset.dest,
          owner: 'project',
          content: readFileSync(asset.src),
        });
        scaffolded.push(asset.dest);
      }
    }
  }

  // 4) Sync managed integration glue (.cairvio/glue.json, hooks, .gitignore)
  if (existsSync(join(root, '.cairvio/glue.json'))) {
    const { operations: managedOps } = computeManagedState(context, nextProject);
    operations.push(...managedOps);
  }

  const command = toRemove.length ? 'module-remove' : 'module-add';
  const plan = buildPlan({
    command,
    projectRoot: root,
    worktreeRoot: root,
    home: context.home,
    operations,
  });

  return {
    plan,
    next,
    added,
    removed,
    scaffolded,
    skippedExisting,
    addedScripts: pkgPlan.addedScripts,
    removedScripts: pkgPlan.removedScripts,
    retainedScripts: pkgPlan.retainedScripts,
  };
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

/** Applies a module plan and automatically rolls back partial changes only if this run created an in-progress backup. */
export function applyModulePlan(plan, opts = {}) {
  const before = latestManifestInfo(plan.home, plan.worktreeRoot);
  try {
    return applyPlan(plan, opts);
  } catch (err) {
    const after = latestManifestInfo(plan.home, plan.worktreeRoot);
    if (after && after.status === 'in_progress' && after.id !== before?.id) {
      try {
        restoreLatest({ worktreeRoot: plan.worktreeRoot, home: plan.home });
      } catch { /* keep original error */ }
    }
    throw err;
  }
}

/** Merges enabled modules' `config.json` defaults into a runtime config without overriding project keys. */
export function mergeModuleRuntimeConfig(runtimeRoot, projectModules, baseConfig) {
  const catalog = loadModuleCatalog(runtimeRoot);
  const out = structuredClone(baseConfig);
  for (const name of projectModules ?? []) {
    const mod = catalog.get(name);
    if (!mod?.config) continue;
    for (const [k, v] of Object.entries(mod.config)) {
      if (k === 'egress' && Array.isArray(v)) {
        if (!out.security || typeof out.security !== 'object') out.security = {};
        out.security.egress = [...new Set([...(out.security.egress ?? []), ...v])];
        continue;
      }
      if (out[k] === undefined) {
        out[k] = structuredClone(v);
      } else if (Array.isArray(out[k]) && Array.isArray(v)) {
        out[k] = [...new Set([...out[k], ...v])];
      }
    }
  }
  return out;
}

/** Runs a package-owned module runtime script without copying runtime code into the project. */
export function runModuleTool(context, project, moduleName, scriptName, extraArgs = []) {
  const catalog = loadModuleCatalog(context.runtimeRoot);
  const mod = catalog.get(moduleName);
  if (!mod) throw Error(`Unknown module "${moduleName}". Available: ${[...catalog.keys()].join(', ')}`);
  if (!(project.modules ?? []).includes(moduleName)) {
    throw Error(`Module "${moduleName}" is not enabled in cairvio.json. Run "cairvio module add ${moduleName}" first.`);
  }
  if (!Object.hasOwn(mod.runtimeTargets, scriptName)) {
    const avail = Object.keys(mod.runtimeTargets);
    throw Error(`Module "${moduleName}" has no runtime script "${scriptName}".${avail.length ? ' Available: ' + avail.join(', ') : ''}`);
  }
  const target = mod.runtimeTargets[scriptName];
  const absScript = join(mod.dir, target.targetRel);
  if (!existsSync(absScript)) {
    throw Error(`Missing runtime script in Cairvio package: ${target.targetRel}`);
  }
  const loaderUrl = pathToFileURL(join(context.runtimeRoot, 'src/module-loader.mjs')).href;
  const nodeArgs = ['--import', loaderUrl, ...(target.nodeFlags ?? []), absScript, ...target.extraArgs, ...extraArgs];
  const r = spawnSync(process.execPath, nodeArgs, {
    cwd: context.projectRoot,
    stdio: 'inherit',
    windowsHide: true,
    env: {
      ...process.env,
      CAIRVIO_RUNTIME_ROOT: context.runtimeRoot,
      CAIRVIO_PROJECT_ROOT: context.projectRoot,
    },
  });
  process.exitCode = r.status ?? 1;
}

/** CLI entry point for `cairvio module list | add | remove | run`. */
export function runModuleCli(args, context, project) {
  const [sub, ...rest] = args;
  if (!sub || sub === 'list') {
    let json = false;
    for (const a of rest) {
      if (a === '--json') json = true;
      else throw Error('Unsupported module list option: ' + a);
    }
    const catalog = loadModuleCatalog(context.runtimeRoot);
    const enabled = new Set(project.modules ?? []);
    const rows = [...catalog.values()].map(m => ({
      name: m.name,
      enabled: enabled.has(m.name),
      default: m.default,
      what: m.what,
      requires: m.requires,
      conflicts: m.conflicts,
      skills: m.skills,
      guides: m.guides,
      runtimeScripts: Object.keys(m.runtimeTargets),
      appScripts: Object.keys(m.scripts).filter(k => !(k in m.runtimeTargets)),
      starterAssets: m.files.filter(f => f.role === 'starter-asset' || f.role === 'ci-template').length,
      runtimeFiles: m.files.filter(f => f.runtimeOnly).length,
    }));
    if (json) return console.log(JSON.stringify(rows, null, 2));
    for (const r of rows) {
      const mark = r.enabled ? '[enabled]' : '[  off  ]';
      const req = r.requires.length ? ` (requires: ${r.requires.join(', ')})` : '';
      console.log(`  ${mark} ${r.name.padEnd(12)} ${r.what}${req}`);
    }
    return;
  }

  if (sub === 'run') {
    const [modName, scriptName, ...passThrough] = rest;
    if (!modName || !scriptName) throw Error('Usage: cairvio module run <module> <script> [args...]');
    const cleanArgs = passThrough[0] === '--' ? passThrough.slice(1) : passThrough;
    return runModuleTool(context, project, modName, scriptName, cleanArgs);
  }

  if (sub !== 'add' && sub !== 'remove') {
    throw Error('Usage: cairvio module <list | add <name...> [--scaffold] [--dry-run] | remove <name...> [--dry-run] | run <module> <script>>');
  }
  if (context.projectRoot !== context.worktreeRoot) {
    throw Error('cairvio module add/remove requires a project at the Git worktree root.');
  }

  let dryRun = false;
  let json = false;
  let scaffold = false;
  const names = [];
  for (const a of rest) {
    if (a === '--dry-run') dryRun = true;
    else if (a === '--json') json = true;
    else if (a === '--scaffold' && sub === 'add') scaffold = true;
    else if (a.startsWith('-')) throw Error(`Unsupported module ${sub} option: ${a}`);
    else names.push(...a.split(',').map(s => s.trim()).filter(Boolean));
  }
  if (!names.length) throw Error(`Usage: cairvio module ${sub} <name...>${sub === 'add' ? ' [--scaffold]' : ''} [--dry-run]`);

  const built = buildModulePlan(context, project, {
    toAdd: sub === 'add' ? names : [],
    toRemove: sub === 'remove' ? names : [],
    scaffold,
  });

  if (dryRun) {
    if (json) {
      console.log(JSON.stringify({
        dryRun: true,
        modules: built.next,
        added: built.added,
        removed: built.removed,
        scaffolded: built.scaffolded,
        skippedExisting: built.skippedExisting,
        addedScripts: built.addedScripts,
        removedScripts: built.removedScripts,
        retainedScripts: built.retainedScripts,
        changed: built.plan.entries.filter(e => e.action !== 'noop').length,
        files: built.plan.entries.filter(e => e.action !== 'noop').map(e => e.path),
      }, null, 2));
    } else {
      console.log(formatPlan(built.plan));
    }
    return;
  }

  const applied = applyModulePlan(built.plan);
  if (json) {
    console.log(JSON.stringify({
      dryRun: false,
      modules: built.next,
      added: built.added,
      removed: built.removed,
      scaffolded: built.scaffolded,
      skippedExisting: built.skippedExisting,
      addedScripts: built.addedScripts,
      removedScripts: built.removedScripts,
      retainedScripts: built.retainedScripts,
      changed: applied.changed,
    }, null, 2));
    return;
  }

  if (sub === 'add') {
    if (!built.added.length && !built.scaffolded.length) {
      console.log(`Module(s) already enabled: ${names.join(', ')} (no changes).`);
      return;
    }
    console.log(`Enabled module(s): ${built.added.length ? built.added.join(', ') : '(already enabled)'}.`);
    if (built.scaffolded.length) console.log(`  Scaffolded ${built.scaffolded.length} write-once starter file(s).`);
    if (built.skippedExisting.length) console.log(`  Preserved ${built.skippedExisting.length} existing file(s).`);
    if (built.addedScripts.length) console.log(`  Added package.json scripts: ${built.addedScripts.join(', ')}`);
  } else {
    if (!built.removed.length) {
      console.log(`Module(s) not enabled: ${names.join(', ')} (no changes).`);
      return;
    }
    console.log(`Removed module(s): ${built.removed.join(', ')}.`);
    if (built.removedScripts.length) console.log(`  Removed unchanged package.json scripts: ${built.removedScripts.join(', ')}`);
    if (built.retainedScripts.length) console.log(`  Preserved edited package.json scripts: ${built.retainedScripts.join(', ')}`);
    console.log('  User code, docs and starter files were left untouched.');
  }
}
