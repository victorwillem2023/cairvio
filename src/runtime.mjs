// Bind the project before importing any 5.x command with module-level Git or config reads.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULTS } from '../payload/workflow/tools/lib/config.mjs';
import { bindProject } from '../payload/workflow/tools/lib/standalone.mjs';
import { mergeModuleRuntimeConfig } from './modules.mjs';

/** Changes that reach no test, for the gate and its --list preview alike: each legacy settings path where standalone keeps it. */
const MOVED = { 'workflow/specs/**': '.cairvio/specs/**', 'workflow/config/**': 'cairvio.json', 'workflow/levels.json': '.cairvio/levels.json',
  'workflow/tools/*baseline.json': '.cairvio/*baseline.json', 'workflow/names.json': '.cairvio/names.json' };
export const IGNORE_CHANGED = [...DEFAULTS.ignoreChanged.map(p => MOVED[p] ?? p).filter(p => !p.startsWith('workflow/')),
  '.cairvio/loosened-ok.json'];

export function bind(context, project) {
  const pkg = existsSync('package.json') ? JSON.parse(readFileSync('package.json', 'utf8')) : {};
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  const mods = new Set(project.modules ?? []);
  const enabled = {
    lint: !!deps['@biomejs/biome'] || existsSync('biome.json'),
    unused: !!deps.knip || existsSync('knip.json'),
    audit: existsSync('package-lock.json'),
    // Browser checks belong to the UI module.
    starts: false,
    'page weight': mods.has('ui') && existsSync('src/web'),
    speed: false,
    'style drift': false,
    infra: (mods.has('deploy') || mods.has('cluster') || existsSync('infra')) && (existsSync('infra') || existsSync('deploy/helm')),
  };
  const languages = JSON.parse(readFileSync(join(context.runtimeRoot, 'starter/lang.json'), 'utf8'));
  const language = languages[project.language === 'typescript' ? 'ts' : project.language]?.config;
  // Each key the language sets replaces the default whole, as in a 5.x install with --lang (its naming has no sorted rule).
  const merged = mergeModuleRuntimeConfig(
    context.runtimeRoot,
    project.modules,
    { ...DEFAULTS, ...structuredClone(language ?? {}) }
  );
  const commands = { testAll: project.commands?.test, typecheck: project.commands?.typecheck };
  if (project.commands?.build) commands.build = project.commands.build;
  // Until file-specific runners are configured, always request the application's complete suite.
  const config = {
    ...merged, roots: language?.roots ?? DEFAULTS.roots.filter(r => r !== 'workflow'),
    baseline: '.cairvio/baseline.json', tests: language?.tests ?? 'tests/**/*.test.ts',
    testPicking: false, commands,
    checks: language?.checks ?? DEFAULTS.checks.filter(c => enabled[c.name] !== false),
    ignoreChanged: IGNORE_CHANGED,
  };
  function tool(name, ...args) {
    const r = spawnSync(process.execPath, [join(context.runtimeRoot, 'src/tool.mjs'), name, ...args],
      { cwd: context.projectRoot, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
    return { ok: r.status === 0, out: r.error?.message ?? (r.stdout ?? '') + (r.stderr ?? '') };
  }
  function computePassKey() {
    const h = createHash('sha256');
    h.update(`ver:${project.version}\0`);
    for (const f of ['VERSION', 'src/runtime.mjs', 'payload/workflow/tools/gate.mjs']) {
      const p = join(context.runtimeRoot, f);
      if (existsSync(p)) h.update(`rt:${f}\0`).update(readFileSync(p));
    }
    h.update(`policy:${JSON.stringify({ config, levels: project.levels, modules: project.modules, profile: project.profile, language: project.language })}\0`);
    for (const dep of ['package.json', 'package-lock.json', 'pyproject.toml', 'uv.lock', 'go.mod', 'Cargo.toml']) {
      const p = join(context.projectRoot, dep);
      if (existsSync(p)) h.update(`dep:${dep}\0`).update(readFileSync(p));
    }
    return h.digest('hex').slice(0, 24);
  }
  bindProject({ ...context, config, tool, specDir: '.cairvio/specs', passKey: computePassKey() });
}

export async function gate(context, project, flags) {
  if (!project.commands?.test || !project.commands.typecheck) throw Error('Set commands.test and commands.typecheck in cairvio.json before running the gate.');
  if (existsSync(join(context.worktreeRoot, '.cairvio/glue.json'))) {
    (await import('./glue.mjs')).checkSync(context, project);
  } else if (project.agents?.length) {
    (await import('./hooks.mjs')).harness('--check', context, project);
  }
  bind(context, project);
  process.argv.splice(2, Infinity, ...new Set([...flags, '--all']));
  await import('../payload/workflow/tools/gate.mjs');
}

// Rehearse a local fast-forward. Neither a review approval nor a reusable pass.
export async function checkShip(context, project) {
  const { mainWorktreeRoot: main, worktreeRoot: work } = context;
  const git = (cwd, ...args) => execFileSync('git', args, {
    cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  function snapshot() {
    const topic = git(work, 'branch', '--show-current');
    if (work === main || !topic || topic === 'main') throw Error('Run ship --check in a linked session branch.');
    if (git(main, 'branch', '--show-current') !== 'main') throw Error('The main worktree must be on main.');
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
  await gate(context, project, ['--ship']);
  if (process.exitCode) return;
  if (JSON.stringify(snapshot()) !== JSON.stringify(before)) throw Error('Branch changed during the gate. Run ship --check again.');
  console.log(`Local fast-forward possible: main -> ${before.topic} (${before.to.slice(0, 10)}). No merge or push performed.`);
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
  console.log('  Node      ' + process.versions.node + (nodeMajor >= 26 ? ' (ok)' : ' (requires >=26)'));
  console.log('  Git       ' + gitVer);
  console.log('  Project   ' + context.projectRoot);
  console.log('  Worktree  ' + context.worktreeRoot);
  console.log('  Main      ' + context.mainWorktreeRoot);
  console.log('  Home      ' + context.home);
  console.log('  Profile   ' + project.profile + ' / ' + project.language + ' / ' + project.levels.phase);
  console.log('  Modules   ' + (project.modules?.length ? project.modules.join(', ') : '(none)'));
  if (staleLegacy.length) console.log('  Legacy    stale paths found: ' + staleLegacy.join(', '));
  if (runtimeStatus.startsWith('MISSING')) throw Error(runtimeStatus);
  if (nodeMajor < 26) throw Error('Node 26 or newer is required.');
  if (gitVer === 'MISSING') throw Error('Git is required on PATH.');
  loadLayeredConfig(context);
  const missing = ['test', 'typecheck'].filter(k => !project.commands?.[k]);
  if (missing.length) throw Error('cairvio.json is missing commands.' + missing.join(', commands.'));
  if (existsSync(join(context.worktreeRoot, '.cairvio/glue.json'))) {
    (await import('./glue.mjs')).checkSync(context, project);
  } else if (project.agents?.length) {
    (await import('./hooks.mjs')).harness('--check', context, project);
  }
  if (staleLegacy.length) throw Error('Stale legacy workflow paths found: ' + staleLegacy.join(', '));
  console.log('Doctor checks passed.');
}

export async function session(context, project, topic) {
  bind(context, project);
  const { createSessionContext, setSessionContext, worktrees, git, folderOf } = await import('../payload/workflow/scripts/session-core.mjs');
  const ctx = setSessionContext(createSessionContext({ ...context, specDir: '.cairvio/specs' }));
  if (!topic) {
    for (const w of worktrees(ctx)) console.log((w.branch || '(detached)') + '  ' + w.dir);
    return;
  }
  if (ctx.main !== context.worktreeRoot) throw Error('Start a session from the main worktree.');
  if (git(ctx.main, 'branch', '--show-current') !== 'main') throw Error('Start a session on the main branch.');
  const settings = ['cairvio.json'];
  if (existsSync('.cairvio/levels.json')) settings.push('.cairvio/levels.json');
  if (project.agents?.length) {
    (await import('./hooks.mjs')).harness('--check', context, project);
    const { ADAPTERS } = await import('./integrations/index.mjs');
    for (const agent of project.agents) {
      for (const f of ADAPTERS.get(agent)?.HOOK_FILES ?? []) settings.push(f);
    }
  }
  if (git(ctx.main, 'status', '--porcelain', '--', ...settings, '.cairvio/levels.json') ||
      settings.some(path => !git(ctx.main, 'ls-files', '--', path))) throw Error('Commit Cairvio settings before starting a session.');
  const dir = folderOf(topic, ctx);
  if (existsSync(dir)) throw Error('Session folder already exists: ' + dir);
  // Only create a local worktree. No fetch, .env copying, package installation or agent launch.
  git(ctx.main, 'worktree', 'add', '-b', topic, dir, 'HEAD');
  console.log('Session ' + topic + ' is ready.\n  folder: ' + dir);
}
