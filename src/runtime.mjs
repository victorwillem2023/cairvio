// Bind the project before importing any 5.x command with module-level Git or config reads.
export { needsApproval } from '../payload/workflow/tools/lib/protect.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boardFor } from '../payload/workflow/tools/lib/boarduse.mjs';
export { boardFor, chooseBoard, keepChoice } from '../payload/workflow/tools/lib/boarduse.mjs';
import { DEFAULTS, withDefaults } from '../payload/workflow/tools/lib/config.mjs';
import { DEFAULT_TESTS, parsePackage, readJsProject, readPackage, typecheckCommand, typesIn } from '../payload/workflow/tools/lib/jsproject.mjs';
import { rewriteJson } from '../payload/workflow/tools/lib/jsonlayout.mjs';
import { QUALITY, SAFETY } from '../payload/workflow/tools/lib/levels.mjs';
import { bindProject, sayWith } from '../payload/workflow/tools/lib/standalone.mjs';
import { mergeModuleRuntimeConfig } from './modules.mjs';
import { ENGINE_NAMES, engineIn, engineTitle } from './engines.mjs';
import { onlyFiles, otherConfig } from './other.mjs';
import { readProject } from './project.mjs';
import { renderSkillText } from './skills.mjs';
import { PROJECT_DIRECT_VALUE_KEYS, PROJECT_OBJECT_KEYS, PROJECT_VALUE_KEYS } from './project-settings.mjs';

let moduleHooksInstalled = false;
function installModuleResolveHooks(runtimeRoot) {
  if (moduleHooksInstalled) return;
  moduleHooksInstalled = true;
  const modPrefix = resolve(runtimeRoot, 'modules').replaceAll('\\', '/').toLowerCase() + '/';
  const payloadWorkflow = resolve(runtimeRoot, 'payload', 'workflow');
  registerHooks({
    resolve(specifier, context, nextResolve) {
      if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
        const parentFile = fileURLToPath(context.parentURL);
        const norm = parentFile.replaceAll('\\', '/').toLowerCase();
        if (norm.startsWith(modPrefix)) {
          const direct = resolve(dirname(parentFile), specifier);
          if (!existsSync(direct)) {
            const idx = norm.indexOf('/payload/workflow/');
            if (idx >= 0) {
              const relFromWorkflow = parentFile.slice(idx + '/payload/workflow/'.length);
              const fallback = resolve(payloadWorkflow, dirname(relFromWorkflow), specifier);
              if (existsSync(fallback)) return nextResolve(pathToFileURL(fallback).href, context);
            }
          }
        }
      }
      return nextResolve(specifier, context);
    },
  });
}

/** Changes that reach no test, for the gate and its --list preview alike: each legacy settings path where standalone keeps it. */
const MOVED = { 'workflow/specs/**': '.cairvio/specs/**', 'workflow/config/**': 'cairvio.json', 'workflow/levels.json': '.cairvio/levels.json',
  'workflow/tools/*baseline.json': '.cairvio/*baseline.json', 'workflow/names.json': '.cairvio/names.json' };
export const IGNORE_CHANGED = [...DEFAULTS.ignoreChanged.map(p => MOVED[p] ?? p).filter(p => !p.startsWith('workflow/')),
  '.cairvio/loosened-ok.json'];

export function bind(context, project, { noRecordPass = false } = {}) {
  const enabledFor = (mods, has, readPkg) => {
    const pkg = readPkg();
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    return {
      lint: !!deps['@biomejs/biome'] || has('biome.json'),
      unused: !!deps.knip || has('knip.json'),
      audit: has('package-lock.json'),
      // Browser checks belong to the UI module.
      starts: mods.has('ui'),
      'page weight': mods.has('ui') && has('src/web'),
      speed: mods.has('ui'),
      'style drift': mods.has('ui'),
      infra: (mods.has('deploy') || mods.has('cluster') || has('infra')) && (has('infra') || has('deploy/helm')),
    };
  };
  const rootHas = (p) => existsSync(join(context.projectRoot, p));
  const rootPkg = () => readPackage(context.projectRoot) ?? {};
  const enabled = enabledFor(new Set(project.modules ?? []), rootHas, rootPkg);
  const languages = JSON.parse(readFileSync(join(context.runtimeRoot, 'starter/lang.json'), 'utf8'));
  const settingsOf = (doc) => (doc?.language === 'other' ? otherConfig(doc.madeWith) : languages[doc?.language === 'typescript' ? 'ts' : doc?.language]?.config);
  const language = settingsOf(project);
  // Each key the language sets replaces the default whole, as in a 5.x install with --lang (its naming has no sorted rule).
  const merged = mergeModuleRuntimeConfig(
    context.runtimeRoot,
    project.modules,
    { ...DEFAULTS, ...structuredClone(language ?? {}) }
  );
  const baseChecks = language?.checks ?? DEFAULTS.checks.filter(c => enabled[c.name] !== false);
  const builtInNames = new Set([...QUALITY, ...SAFETY, ...DEFAULTS.checks.map(c => c.name), ...baseChecks.map(c => c.name)]);
  const resolveCommands = (doc) => {
    const out = { testAll: doc?.commands?.test, typecheck: doc?.commands?.typecheck };
    if (doc?.commands?.build) out.build = doc.commands.build;
    if (doc?.commands?.testFiles) out.testFiles = doc.commands.testFiles;
    return out;
  };
  const resolveChecks = (doc, docBaseChecks = baseChecks) => {
    const names = docBaseChecks === baseChecks
      ? builtInNames
      : new Set([...QUALITY, ...SAFETY, ...DEFAULTS.checks.map(c => c.name), ...docBaseChecks.map(c => c.name)]);
    if (!Array.isArray(doc?.checks) || !doc.checks.length) return docBaseChecks;
    const custom = [];
    for (const c of doc.checks) {
      if (names.has(c?.name)) throw Error(`cairvio.json: checks entry "${c.name}" cannot override a built-in check.`);
      custom.push(structuredClone(c));
    }
    return [...docBaseChecks, ...custom];
  };
  // Validate main project checks eagerly on bind().
  resolveChecks(project, baseChecks);
  const sameLanguage = (doc) => doc?.language === project.language && JSON.stringify(doc?.madeWith) === JSON.stringify(project.madeWith);
  const buildEffectiveConfig = (doc, archModules, docEnabled = enabled) => {
    const docLang = settingsOf(doc);
    const docBaseChecks = docEnabled === enabled && sameLanguage(doc)
      ? baseChecks
      : (docLang?.checks ?? DEFAULTS.checks.filter(c => docEnabled[c.name] !== false));
    const docMerged = sameLanguage(doc) && JSON.stringify(doc?.modules ?? []) === JSON.stringify(project.modules ?? [])
      ? merged
      : mergeModuleRuntimeConfig(context.runtimeRoot, doc?.modules ?? project.modules, { ...DEFAULTS, ...structuredClone(docLang ?? {}) });
    const ic = Array.isArray(doc?.ignoreChanged)
      ? [...new Set([...IGNORE_CHANGED, ...doc.ignoreChanged])]
      : IGNORE_CHANGED;
    const langSupportsPicking = docLang?.testPicking !== false;
    const cfg = {
      ...docMerged,
      roots: doc?.roots ? structuredClone(doc.roots) : (docLang?.roots ?? DEFAULTS.roots.filter(r => r !== 'workflow')),
      baseline: '.cairvio/baseline.json',
      tests: doc?.tests ?? docLang?.tests ?? DEFAULT_TESTS,
      testPicking: langSupportsPicking && Boolean(doc?.commands?.testFiles),
      commands: resolveCommands(doc),
      checks: resolveChecks(doc, docBaseChecks),
      ignoreChanged: ic,
    };
    for (const k of PROJECT_DIRECT_VALUE_KEYS) {
      if (doc?.[k] !== undefined) {
        if (doc[k] === null) delete cfg[k];
        else cfg[k] = structuredClone(doc[k]);
      }
    }
    for (const k of PROJECT_OBJECT_KEYS) {
      if (doc?.[k] !== undefined) {
        if (doc[k] === null) delete cfg[k];
        else cfg[k] = withDefaults(doc[k], cfg[k] ?? {});
      }
    }
    if (cfg.security?.sensitive) {
      cfg.sensitive = withDefaults(cfg.security.sensitive, cfg.sensitive ?? {});
    }
    // which board this project uses, and the name its cards go by (payload/workflow/tools/lib/boarduse.mjs)
    if (cfg.board) {
      const { use, repo, github, unsure } = boardFor(doc, context.projectRoot);
      cfg.board = { ...cfg.board, use, ...(repo ? { repo } : {}), ...(github && github !== repo ? { github } : {}), ...(unsure ? { unsure } : {}) };
    }
    if (cfg.board?.repo?.includes('/') && !cfg.board.owner) {
      cfg.board = { ...cfg.board, owner: cfg.board.repo.split('/')[0] };
    }
    if (archModules !== undefined) cfg.modules = structuredClone(archModules);
    return cfg;
  };
  const archModulesPath = join(context.projectRoot, '.cairvio', 'arch-modules.json');
  const archModules = existsSync(archModulesPath) ? JSON.parse(readFileSync(archModulesPath, 'utf8')) : undefined;
  const config = buildEffectiveConfig(project, archModules);
  const configAt = (read, dir = null) => {
    const raw = read('cairvio.json');
    if (!raw) return {};
    const doc = JSON.parse(raw);
    const rawMod = read('.cairvio/arch-modules.json');
    const mod = rawMod ? JSON.parse(rawMod) : undefined;
    const has = (p) => (dir ? existsSync(join(dir, p)) : read(p) != null);
    const readPkg = () => { const t = read('package.json'); try { return t ? parsePackage(t) : {}; } catch { return {}; } };
    const docEnabled = enabledFor(new Set(doc?.modules ?? []), has, readPkg);
    return buildEffectiveConfig(doc, mod, docEnabled);
  };
  const OBJ_KEYS = PROJECT_OBJECT_KEYS;
  const VAL_KEYS = PROJECT_VALUE_KEYS;
  function diffObj(before, after) {
    const out = {};
    for (const [k, v] of Object.entries(after ?? {})) {
      if (JSON.stringify(v) !== JSON.stringify(before?.[k])) out[k] = structuredClone(v);
    }
    return out;
  }
  function writeProjectConfig(next) {
    const cfgPath = join(context.projectRoot, 'cairvio.json');
    const raw = readFileSync(cfgPath, 'utf8');
    const doc = JSON.parse(raw);
    const written = [];
    let changed = false;
    if (next?.modules !== undefined && JSON.stringify(next.modules) !== JSON.stringify(config.modules)) {
      mkdirSync(dirname(archModulesPath), { recursive: true });
      writeFileSync(archModulesPath, `${JSON.stringify(next.modules, null, 2)}\n`);
      config.modules = structuredClone(next.modules);
      written.push('.cairvio/arch-modules.json');
    }
    for (const k of OBJ_KEYS) {
      const delta = diffObj(config[k], next?.[k]);
      if (Object.keys(delta).length) {
        doc[k] = { ...(doc[k] ?? {}), ...delta };
        config[k] = withDefaults(delta, config[k] ?? {});
        changed = true;
      }
    }
    for (const k of VAL_KEYS) {
      if (next?.[k] !== undefined && JSON.stringify(next[k]) !== JSON.stringify(config[k])) {
        if (k === 'checks') {
          const custom = Array.isArray(next.checks) ? next.checks.filter(c => !builtInNames.has(c?.name)) : [];
          doc.checks = structuredClone(custom);
          config.checks = [...baseChecks, ...structuredClone(custom)];
        } else {
          doc[k] = structuredClone(next[k]);
          config[k] = structuredClone(next[k]);
        }
        changed = true;
      }
    }
    if (changed) {
      const updated = rewriteJson(raw, doc);
      if (updated !== raw) {
        writeFileSync(cfgPath, updated);
        written.push('cairvio.json');
      }
    }
    return written;
  }
  installModuleResolveHooks(context.runtimeRoot);
  function tool(name, ...args) {
    const r = spawnSync(process.execPath, [join(context.runtimeRoot, 'src/tool.mjs'), name, ...args],
      { cwd: context.projectRoot, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
    return { ok: r.status === 0, out: r.error?.message ?? (r.stdout ?? '') + (r.stderr ?? '') };
  }
  function computePassKeyFor(dir, targetProject = project, targetConfig = config) {
    const h = createHash('sha256');
    h.update(`ver:${targetProject.version}\0`);
    for (const f of ['VERSION', 'src/runtime.mjs', 'payload/workflow/tools/gate.mjs']) {
      const p = join(context.runtimeRoot, f);
      if (existsSync(p)) h.update(`rt:${f}\0`).update(readFileSync(p));
    }
    h.update(`policy:${JSON.stringify({ config: targetConfig, levels: targetProject.levels, modules: targetProject.modules, profile: targetProject.profile, language: targetProject.language })}\0`);
    for (const dep of ['package.json', 'package-lock.json', 'pyproject.toml', 'uv.lock', 'go.mod', 'Cargo.toml']) {
      const p = join(dir, dep);
      if (existsSync(p)) h.update(`dep:${dep}\0`).update(readFileSync(p));
    }
    return h.digest('hex').slice(0, 24);
  }
  const passKey = computePassKeyFor(context.projectRoot);
  function passKeyFor(dir) {
    if (!dir || resolve(dir) === context.projectRoot) return passKey;
    const read = (p) => { const at = join(dir, p); return existsSync(at) ? readFileSync(at, 'utf8') : null; };
    if (read('cairvio.json') == null) return passKey;
    try {
      const targetProject = readProject(dir, { checkVersion: false });
      const targetConfig = configAt(read, dir);
      return computePassKeyFor(dir, targetProject, targetConfig);
    } catch { return passKey; }
  }
  const langSupportsPicking = language?.testPicking !== false;
  const testPickingReason = config.testPicking
    ? null
    : (langSupportsPicking ? 'commands.testFiles not set in cairvio.json' : `${project.madeWith?.title ?? project.language} runs the full suite`);
  sayWith(renderSkillText);
  bindProject({
    ...context,
    version: project.version,
    config,
    configAt,
    writeProjectConfig,
    tool,
    specDir: '.cairvio/specs',
    levelsFile: '.cairvio/levels.json',
    levels: project.levels,
    namesFile: '.cairvio/names.json',
    baselineFile: '.cairvio/baseline.json',
    modules: project.modules ?? [],
    agents: project.agents ?? [],
    profile: project.profile,
    language: project.language,
    engine: engineTitle(project.language) ?? project.madeWith?.title,
    noGame: project.madeWith ? project.madeWith.kind !== 'game' : false,
    ownCode: project.language === 'godot' ? ['.gd'] : project.madeWith?.code ?? [],
    onlyFiles: Boolean(project.madeWith) && onlyFiles(project.commands?.test),
    engineFolder: (ENGINE_NAMES.includes(project.language) && engineIn(context.projectRoot, project.language)?.folder) || '.',
    langSupportsPicking,
    testPickingReason,
    cliBin: join(context.runtimeRoot, 'bin/cairvio.mjs'),
    passKey,
    passKeyFor,
    noRecordPass,
  });
}

export async function runTool(name, context, project, args = []) {
  bind(context, project);
  const file = join(context.runtimeRoot, 'payload/workflow/tools', name + '.mjs');
  process.argv.splice(1, Infinity, file, ...args);
  await import(pathToFileURL(file).href);
}

export async function runScript(name, context, project, args = []) {
  bind(context, project);
  const { createSessionContext, setSessionContext } = await import('../payload/workflow/scripts/session-core.mjs');
  setSessionContext(createSessionContext({ ...context, specDir: '.cairvio/specs' }));
  const file = join(context.runtimeRoot, 'payload/workflow/scripts', name + '.mjs');
  process.argv.splice(1, Infinity, file, ...args);
  await import(pathToFileURL(file).href);
}

export async function gateList(context, project) {
  bind(context, project, { noRecordPass: true });
  process.argv.splice(2, Infinity, '--list');
  await import('../payload/workflow/tools/gate.mjs');
}

/** What the gate can't do without, and how to fill it in. A project with no types at all needs no type check: the gate says it is off. */
function missingCommands(context, project) {
  const out = [];
  if (!project.commands?.test) {
    out.push('This project has no tests that Cairvio can run yet. Write the first one, let the "test" script in package.json run it, then: cairvio config set project.commands.test "npm test"');
  }
  if (!project.commands?.typecheck) {
    const js = project.language === 'typescript' ? readJsProject(context.projectRoot) : null;
    // whether a game's code compiles, only its engine can say
    const types = js ? typesIn(js) : project.madeWith || ENGINE_NAMES.includes(project.language) ? null : project.language;
    if (types) out.push(`This project has types (${types}), and Cairvio can't tell which command checks all of them. Fill it in: cairvio config set project.commands.typecheck "${(js && typecheckCommand(js)) ?? (js?.scripts?.typecheck ? 'npm run typecheck' : '<the command>')}"`);
  }
  return out;
}

export async function gate(context, project, flags, opts = {}) {
  const missing = missingCommands(context, project);
  if (missing.length) throw Error(missing.join('\n'));
  if (existsSync(join(context.worktreeRoot, '.cairvio/glue.json'))) {
    (await import('./glue.mjs')).checkSync(context, project);
  } else if (project.agents?.length) {
    (await import('./hooks.mjs')).harness('--check', context, project);
  }
  bind(context, project, opts);
  process.argv.splice(2, Infinity, ...flags);
  await import('../payload/workflow/tools/gate.mjs');
}

// Rehearse a local fast-forward. Neither a review approval nor a reusable pass.
export async function checkShip(context, project) {
  const { mainWorktreeRoot: main, worktreeRoot: work } = context;
  const git = (cwd, ...args) => execFileSync('git', args, {
    cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  // the gate binds the project later on, so the settings are asked for the name first
  const MAIN = project.git?.main ?? (await import('../payload/workflow/tools/lib/branch.mjs')).MAIN;
  function snapshot() {
    const topic = git(work, 'branch', '--show-current');
    if (work === main || !topic || topic === MAIN) throw Error('Run ship --check in a linked session branch.');
    if (git(main, 'branch', '--show-current') !== MAIN) throw Error(`The main worktree must be on ${MAIN}.`);
    for (const dir of [main, work]) {
      if (git(dir, 'status', '--porcelain')) throw Error('Commit or set aside changes in ' + dir + ' first.');
    }
    const from = git(main, 'rev-parse', 'HEAD');
    const to = git(work, 'rev-parse', 'HEAD');
    if (from === to) throw Error('This session has no new commits.');
    if (git(work, 'merge-base', from, to) !== from) throw Error('Bring main into the session before checking again.');
    return { topic, from, to };
  }
  const before = snapshot();
  await gate(context, project, ['--ship'], { noRecordPass: true });
  if (process.exitCode) return;
  if (JSON.stringify(snapshot()) !== JSON.stringify(before)) throw Error('Branch changed during the gate. Run ship --check again.');
  console.log(`Local fast-forward possible: ${git(main, 'branch', '--show-current') || 'main'} -> ${before.topic} (${before.to.slice(0, 10)}). No merge or push performed.`);
}

export async function levels(context, project, args) {
  const { fromWords, levelOf, loosenedLine, needs, QUALITY, SAFETY } = await import('../payload/workflow/tools/lib/levels.mjs');
  const own = (project.checks ?? []).map(c => c.name);
  const lv = project.levels;
  if (args[0] === '--replies') return console.log(lv.replies);
  if (args[0] === '--needs') {
    const [what, effort] = args.slice(1);
    if (!(what in lv.process)) throw Error(`levels: --needs <${Object.keys(lv.process).join('|')}> <small|medium|large>`);
    return console.log(needs(lv.process[what], effort) ? 'yes' : 'no');
  }
  console.log(loosenedLine(lv).replaceAll('workflow/levels.json', '.cairvio/levels.json'));
  console.log(`checks: ${[...QUALITY, ...own].map(n => `${n} ${levelOf(lv, n)}`).join(', ')}`);
  console.log(`safety stops (no level): ${SAFETY.join(', ')}`);
  const p = lv.process;
  console.log(`process: a spec for ${fromWords(p.spec)}, a pitch (/shape) for ${fromWords(p.pitch)}, a UI board for ${fromWords(p.uiBoard)}, a fresh review for ${fromWords(p.review)}, the guide and app map kept up in the card for ${fromWords(p.upkeep)}`);
  console.log(`replies: ${lv.replies}`);
}

export async function phase(context, project, args) {
  if (args.some(a => a !== '--json')) return runTool('phase', context, project, args);
  const { loadLayeredConfig } = await import('./config.mjs');
  const loaded = loadLayeredConfig(context);
  const active = project.levels.phase;
  const src = loaded.provenance.get('owner.phase')?.file ?? loaded.provenance.get('owner.preset')?.file ?? 'defaults/config.json';
  if (args.includes('--json')) return console.log(JSON.stringify({ phase: active, profile: project.profile, source: src }, null, 2));
  console.log(`phase: ${active} (${project.profile})`);
}

export async function models(context, project, args) {
  const { loadLayeredConfig, redactConfig } = await import('./config.mjs');
  const loaded = loadLayeredConfig(context);
  const userFile = join(context.home, 'config.json');
  const userDoc = existsSync(userFile) ? JSON.parse(readFileSync(userFile, 'utf8')) : {};
  const hasModels = Boolean(userDoc.models && Object.keys(userDoc.models).length);
  const hasRouting = hasModels && Boolean(
    (userDoc.assignments && Object.keys(userDoc.assignments).length) ||
    (userDoc.profiles && Object.keys(userDoc.profiles).length),
  );
  const hasSubcommand = args.some(a => a !== '--json');
  if (hasRouting || hasSubcommand) {
    if (!hasModels) {
      throw Error('No models configured in ~/.cairvio/config.json (set models and assignments or profiles via cairvio config set, or run /models).');
    }
    const { validate, runModelsCli } = await import('../payload/workflow/tools/models.mjs');
    const raw = {
      models: userDoc.models,
      assignments: userDoc.assignments ?? {},
      overrides: userDoc.overrides ?? {},
      ...(userDoc.defaultProfile ? { defaultProfile: userDoc.defaultProfile } : {}),
      ...(userDoc.profiles && Object.keys(userDoc.profiles).length ? { profiles: userDoc.profiles } : {}),
      ...(userDoc.retry ? { retry: userDoc.retry } : {}),
      ...(userDoc.localCoding ? { localCoding: userDoc.localCoding } : {}),
    };
    const validated = validate(raw);
    return runModelsCli(validated, args, { levels: project.levels });
  }
  const data = redactConfig({
    models: loaded.effective.user.models,
    profiles: loaded.effective.user.profiles,
    hosts: loaded.effective.user.hosts,
    reviewAgent: loaded.effective.user.reviewAgent,
  });
  if (args.includes('--json')) return console.log(JSON.stringify(data, null, 2));
  const names = Object.keys(data.models ?? {});
  console.log(names.length ? `models: ${names.join(', ')}` : 'models: none configured (set in ~/.cairvio/config.json via cairvio config set)');
  if (data.reviewAgent) console.log(`reviewAgent: ${data.reviewAgent}`);
}

export async function doctor(context, project) {
  const { resolveRuntime } = await import('./versions.mjs');
  const { version: bundledVersion } = await import('./project.mjs');
  const { loadLayeredConfig } = await import('./config.mjs');
  let runtimeStatus = 'missing';
  try {
    const r = resolveRuntime({ pinnedVersion: project.version, bundledVersion, bundledRoot: context.runtimeRoot, home: context.home });
    runtimeStatus = `${r.source} (${r.root})`;
  } catch (err) {
    runtimeStatus = 'MISSING — ' + err.message;
  }
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  const gitVer = (() => { try { return execFileSync('git', ['--version'], { encoding: 'utf8', windowsHide: true }).trim(); } catch { return 'MISSING'; } })();
  const staleLegacy = ['workflow/tools', 'workflow/scripts', 'workflow/tests', 'workflow/config', 'workflow/record']
    .filter(p => existsSync(join(context.worktreeRoot, p)));

  console.log('Cairvio doctor (' + project.version + ')');
  console.log('  Runtime   ' + runtimeStatus);
  console.log('  Node      ' + process.versions.node + (nodeMajor >= 24 ? ' (ok)' : ' (requires >=24)'));
  console.log('  Git       ' + gitVer);
  console.log('  Project   ' + context.projectRoot);
  console.log('  Worktree  ' + context.worktreeRoot);
  console.log('  Main      ' + context.mainWorktreeRoot);
  console.log('  Home      ' + context.home);
  console.log('  Profile   ' + project.profile + ' / ' + (project.madeWith?.title ?? project.language) + ' / ' + project.levels.phase);
  console.log('  Modules   ' + (project.modules?.length ? project.modules.join(', ') : '(none)'));
  if (staleLegacy.length) console.log('  Legacy    stale paths found: ' + staleLegacy.join(', '));
  if (runtimeStatus.startsWith('MISSING')) throw Error(runtimeStatus);
  if (nodeMajor < 24) throw Error('Node 24 or newer is required.');
  if (gitVer === 'MISSING') throw Error('Git is required on PATH.');
  loadLayeredConfig(context);
  const missing = missingCommands(context, project);
  if (missing.length) throw Error(missing.join('\n'));
  if (existsSync(join(context.worktreeRoot, '.cairvio/glue.json'))) {
    (await import('./glue.mjs')).checkSync(context, project);
  } else if (project.agents?.length) {
    (await import('./hooks.mjs')).harness('--check', context, project);
  }
  if (staleLegacy.length) throw Error('Stale legacy workflow paths found: ' + staleLegacy.join(', '));
  const baselinePath = join(context.projectRoot, '.cairvio/baseline.json');
  if (existsSync(baselinePath)) {
    const { orphanedBaselineRules, notAccepted } = await import('../payload/workflow/tools/lib/loosened.mjs');
    const okPath = join(context.projectRoot, '.cairvio/loosened-ok.json');
    const okText = existsSync(okPath) ? readFileSync(okPath, 'utf8') : null;
    const baseData = JSON.parse(readFileSync(baselinePath, 'utf8'));
    bind(context, project);
    const { readConfig } = await import('../payload/workflow/tools/lib/config.mjs');
    const orphaned = notAccepted(orphanedBaselineRules(baseData, readConfig(context.projectRoot)), okText);
    if (orphaned.length) {
      throw Error(`Baseline records rules no longer in settings:\n  ${orphaned.join('\n  ')}\nRestore them in cairvio.json / .cairvio/arch-modules.json, or accept the removal with cairvio gate --ok-loosened in your own terminal.`);
    }
  }
  {
    // the sign-off list and the naming rules, once set, are the owner's: a removal in the settings is said here too
    const guard = await import('../payload/workflow/tools/lib/guardsettings.mjs');
    const { notAccepted } = await import('../payload/workflow/tools/lib/loosened.mjs');
    const okPath = join(context.projectRoot, '.cairvio/loosened-ok.json');
    const okText = existsSync(okPath) ? readFileSync(okPath, 'utf8') : null;
    const read = (p) => { const at = join(context.projectRoot, p); return existsSync(at) ? readFileSync(at, 'utf8') : null; };
    const gone = notAccepted(guard.guardRemovals(guard.guardState(read), null, guard.guardRecord(guard.readGuardRecord(context.projectRoot))), okText);
    if (gone.length) throw Error(`The guard settings were taken out:\n  ${gone.join('\n  ')}\nRestore them in cairvio.json, or accept the removal with cairvio gate --ok-loosened in your own terminal.`);
  }
  console.log('Doctor checks passed.');
}

export async function session(context, project, topic) {
  bind(context, project);
  const { createSessionContext, setSessionContext, worktrees, git, folderOf } = await import('../payload/workflow/scripts/session-core.mjs');
  const { MAIN } = await import('../payload/workflow/tools/lib/branch.mjs');
  const ctx = setSessionContext(createSessionContext({ ...context, specDir: '.cairvio/specs' }));
  const { hasFirstCommit, unbornMainMessage } = await import('../payload/workflow/scripts/first-save.mjs');
  if (!topic) {
    for (const w of worktrees(ctx)) console.log((w.branch || '(detached)') + '  ' + w.dir);
    if (!hasFirstCommit(ctx.main, MAIN)) console.log('\n' + unbornMainMessage(ctx.main, MAIN));
    return;
  }
  if (ctx.main !== context.worktreeRoot) throw Error('Start a session from the main worktree.');
  if (git(ctx.main, 'branch', '--show-current') !== MAIN) throw Error(`Start a session on the main branch${MAIN === 'main' ? '' : `, ${MAIN}`}.`);
  if (!hasFirstCommit(ctx.main, MAIN)) throw Error(unbornMainMessage(ctx.main, MAIN));
  const settings = ['cairvio.json'];
  if (existsSync('.cairvio/levels.json')) settings.push('.cairvio/levels.json');
  if (project.agents?.length) {
    (await import('./hooks.mjs')).harness('--check', context, project);
    const { ADAPTERS } = await import('./integrations/index.mjs');
    for (const agent of project.agents) {
      for (const f of project.agentFiles === 'computer' ? [] : ADAPTERS.get(agent)?.HOOK_FILES ?? []) settings.push(f);
    }
  }
  if (git(ctx.main, 'status', '--porcelain', '--', ...settings, '.cairvio/levels.json') ||
      settings.some(path => !git(ctx.main, 'ls-files', '--', path))) throw Error('Commit Cairvio settings before starting a session.');
  const dir = folderOf(topic, ctx);
  if (existsSync(dir)) throw Error('Session folder already exists: ' + dir);
  // Only create a local worktree. No fetch, .env copying, package installation or agent launch.
  git(ctx.main, 'worktree', 'add', '-b', topic, dir, 'HEAD');
  try {
    const { captureSessionStart } = await import('../payload/workflow/tools/lib/history-session.mjs');
    captureSessionStart(context.projectRoot, { mainDir: ctx.main, worktreeDir: dir, topic, cards: [], origin: 'cairvio:work' });
  } catch { /* best-effort */ }
  console.log('Session ' + topic + ' is ready.\n  folder: ' + dir);
}

/** `cairvio turn`: always this runtime's own, because the queue belongs to the computer and not to a project's version. */
export async function runTurn(args) {
  const file = fileURLToPath(new URL('../payload/workflow/tools/turn.mjs', import.meta.url));
  process.argv.splice(1, Infinity, file, ...args);
  await import(pathToFileURL(file).href);
}
