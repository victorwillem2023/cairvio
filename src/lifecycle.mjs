// `cairvio init`, `cairvio new`, and `cairvio eject` — all mutations routed through src/engine.mjs.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { checkComputer } from './computer.mjs';
import { applyPlan, buildPlan, formatPlan } from './engine.mjs';
import { computeManagedState, extractGitignoreBlock, extractMarkdownBlock, stripGitignoreBlock, stripMarkdownBlock } from './glue.mjs';
import { SUPPORTED_AGENTS } from './integrations/index.mjs';
import { createContext, defaultRoots, js, LANGUAGES, version as bundledVersion } from './project.mjs';
import { isAgentEnvironment } from './config.mjs';
import { godotStarter } from './starter-godot.mjs';
import { withStarterStack } from './starter-stack.mjs';
import { askAtTerminal, findUses, formatUses } from './uses.mjs';
import { listStarts, madeInOn, startWith } from './start-with.mjs';
import { whatIsHere } from './what-is-here.mjs';
import { ensureLocalBranchGuard, guardNote } from './protect-local.mjs';

const sha256 = text => createHash('sha256').update(String(text).replace(/\r\n/g, '\n'), 'utf8').digest('hex');

function detectCommands(app, language) {
  if (language === 'python') return { test: 'uv run pytest', typecheck: 'uv run mypy src' };
  if (language === 'go') return { test: 'go test ./...', typecheck: 'go vet ./...' };
  if (language === 'rust') return { test: 'cargo test', typecheck: 'cargo check' };
  const typed = js.typesIn(app) !== null;
  if (!app.hasPackage) return { test: 'npm test', ...(typed ? { typecheck: 'npm run typecheck' } : {}) };
  const { scripts } = app;
  const out = {};
  if (js.runsTests(scripts.test)) {
    out.test = 'npm test';
    const run = js.nodeRun(scripts.test);
    if (run) out.testFiles = run.command;
  }
  const typecheck = typed && js.typecheckCommand(app);
  if (typecheck) out.typecheck = typecheck;
  if (scripts.build) out.build = 'npm run build';
  return out;
}

/** What the gate still misses, and what it leaves out: for --json, and for checksSaid. */
const checksOpen = (commands, types) => ({
  missing: [...(commands.test ? [] : ['tests']), ...(!commands.typecheck && types ? ['typecheck'] : [])],
  off: commands.typecheck || types ? [] : ['typecheck'],
});

/** The same in words, said at once instead of halfway through the work. */
function checksSaid({ missing, off }, types, game) {
  return [
    ...(!missing.includes('tests') ? [] : ['  Tests: none to run yet. The gate needs a "test" script in package.json that runs them, and commands.test in cairvio.json.']),
    ...(!missing.includes('typecheck') ? [] : [`  Type check: there are types here (${types}), and it isn't plain which command checks all of them. Set commands.typecheck in cairvio.json.`]),
    ...(off.includes('typecheck') ? [game ? `  Type check: ${game.title === 'Unity' ? "only Unity can say whether the code compiles. The gate asks Unity, with its tests, on a computer that has Unity's command line." : `off, because only ${game.title} can say whether the code compiles.`}\n  Other computers that work on this game need Cairvio ${bundledVersion} or newer too.` : '  Type check: off, because this project has no types.'] : []),
  ];
}

function parseInitFlags(args) {
  const opts = { profile: 'solo', language: null, agents: [], agentFiles: 'project', ci: false, cards: null, checks: null, found: false, yes: false, testCmd: null, typecheckCmd: null, madeWith: null, code: null, with: null, as: null, dryRun: false, json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--ci') opts.ci = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--found') opts.found = true;
    else if (a === '--yes') opts.yes = true;
    else if (a === '--cards' || a === '--checks') { opts[a.slice(2)] = args[++i]; if (!/^[a-z]+$/.test(args[i] ?? '')) throw Error(`${a} needs one answer. The choices: cairvio init --found`); }
    else if (a === '--profile') { opts.profile = args[++i]; if (!['solo', 'product', 'team', 'minimal'].includes(opts.profile)) throw Error('Invalid --profile: ' + opts.profile); }
    else if (a === '--lang') { opts.language = args[++i]; if (!LANGUAGES.includes(opts.language)) throw Error('Invalid --lang: ' + opts.language); }
    else if (a === '--with' || a === '--as') { opts[a.slice(2)] = args[++i]; if (!/^[a-z0-9][a-z0-9.-]*$/.test(args[i] ?? '')) throw Error(a === '--with' ? '--with needs the name of a plugin' : '--as needs what the owner was shown'); }
    else if (a === '--made-with') { opts.madeWith = args[++i]?.trim(); if (!opts.madeWith || opts.madeWith.startsWith('-')) throw Error('--made-with needs a name, such as "GameMaker"'); }
    else if (a === '--code') opts.code = (args[++i] ?? '').split(',').map(s => s.trim()).filter(Boolean);
    else if (a === '--agents') {
      const raw = args[++i];
      if (!raw || raw.startsWith('-')) throw Error('--agents needs a comma-separated list');
      opts.agents = [...new Set(raw.split(',').map(s => s.trim()).filter(Boolean))];
      if (!opts.agents.length) throw Error('--agents needs at least one agent name');
      for (const ag of opts.agents) if (!SUPPORTED_AGENTS.includes(ag)) throw Error(`Unknown agent "${ag}". Supported: ${SUPPORTED_AGENTS.join(', ')}`);
    } else if (a === '--agent-files') { opts.agentFiles = args[++i]; if (!['project', 'computer'].includes(opts.agentFiles)) throw Error('Invalid --agent-files: use project or computer'); }
    else if (a === '--test') { opts.testCmd = args[++i]; if (!opts.testCmd || opts.testCmd.startsWith('-') || !opts.testCmd.trim()) throw Error('--test needs a non-empty command'); }
    else if (a === '--typecheck') { opts.typecheckCmd = args[++i]; if (!opts.typecheckCmd || opts.typecheckCmd.startsWith('-') || !opts.typecheckCmd.trim()) throw Error('--typecheck needs a non-empty command'); }
    else throw Error('Unsupported init option: ' + a);
  }
  return opts;
}

/**
 * The answers to "what do you use today?" (src/uses.mjs), in `opts`: as given with the command, else the suggestions with --yes,
 * else asked when a person types `cairvio init` at a terminal. Without any of these nothing is assumed. Gives what goes in cairvio.json.
 */
async function answerUses(opts, root, asking) {
  const given = opts.agents.length || opts.cards || opts.checks || opts.ci;
  const ask = asking && !given && !opts.yes && !opts.json && !opts.dryRun;
  if (!ask && !opts.yes && !opts.cards && !opts.checks) return {};
  const uses = findUses(root);
  const said = ask ? await askAtTerminal(uses) : opts.yes ? { cards: uses.cards.suggested, agents: uses.agents.suggested, checks: uses.checks.suggested } : {};
  const pick = part => {
    const value = opts[part] ?? said[part];
    const { choices } = uses[part];
    if (value && !choices.some(c => c.value === value)) throw Error(`--${part} ${value} cannot be used here. Choose from: ${choices.map(c => c.value).join(', ')}.`);
    return value;
  };
  const [cards, checks] = [pick('cards'), pick('checks')];
  if (!opts.agents.length) opts.agents = said.agents ?? [];
  // a suggestion never takes back the --ci that was typed
  if (opts.checks || (checks && !opts.ci)) opts.ci = checks !== 'here';
  // the repo is named when the project is on GitHub, wherever its cards are: releases, updates and access read it
  const repo = uses.cards.choices.find(c => c.value !== 'cairvio') ? uses.code.repo : null;
  return cards ? { ...(repo ? { repo } : {}), board: { use: cards } } : {};
}

const atTerminal = () => Boolean(process.stdin.isTTY && process.stdout.isTTY && !process.env.CI && !isAgentEnvironment());

/** `answered`: { opts, uses } when `cairvio new` asked already, before it made anything. */
export async function runInitCli(args, context, answered = null) {
  if (!context.worktreeRoot) {
    throw Error('Initialize a Git repository first (git init), or use "cairvio new <dir>" to scaffold a new repository.');
  }
  if (context.mode === 'legacy') {
    throw Error(`Detected an existing 5.x workflow installation at ${context.worktreeRoot}. Keep using the 5.x commands. Automatic migration is unavailable.`);
  }
  if (context.mode === 'standalone') {
    throw Error(`Cairvio is already initialized at ${context.projectRoot} (cairvio.json exists). Use "cairvio sync" or "cairvio config".`);
  }
  const opts = answered?.opts ?? parseInitFlags(args);
  const root = context.worktreeRoot;
  if (opts.found) {
    const uses = findUses(root);
    console.log(opts.json ? JSON.stringify(uses, null, 2) : formatUses(uses));
    return;
  }
  const uses = answered?.uses ?? await answerUses(opts, root, atTerminal());
  if (opts.agentFiles === 'computer') {
    // the project would be made without any stop points otherwise
    if (opts.agents.length && !opts.dryRun) checkComputer(opts.agents, context.runtimeRoot);
  }
  const { language, setup } = whatIsHere(root, opts, { start: answered?.start, known: answered?.start ? [] : madeInOn(context) });
  const app = language === 'typescript' ? js.readJsProject(root) : null;
  const commands = setup ? setup.commands : detectCommands(app, language);
  if (opts.testCmd) {
    commands.test = opts.testCmd;
    const run = js.nodeRun(opts.testCmd);
    if (run && !setup) commands.testFiles = run.command;
    else delete commands.testFiles;
  }
  if (opts.typecheckCmd) commands.typecheck = opts.typecheckCmd;
  const { all = false, ...where } = app ? js.testSettings(app, js.nodeRun(opts.testCmd ?? app.scripts.test), defaultRoots) : setup ? { ...(setup.roots ? { roots: setup.roots } : {}), ...(setup.skipFiles ? { skipFiles: setup.skipFiles } : {}) } : {};
  if (all) delete commands.testFiles;
  const types = app && js.typesIn(app);
  const open = checksOpen(commands, types);
  const made = setup?.files ?? [];

  const projectDoc = {
    schemaVersion: 1,
    version: bundledVersion,
    profile: opts.profile,
    language,
    ...(setup?.madeWith ? { madeWith: setup.madeWith } : {}),
    modules: [],
    ...(opts.agents.length ? { agents: opts.agents } : {}),
    ...(opts.agents.length && opts.agentFiles === 'computer' ? { agentFiles: 'computer' } : {}),
    ...(Object.keys(commands).length ? { commands } : {}),
    ...uses,
    ...where,
  };

  const { operations: managedOps, glue } = computeManagedState(context, projectDoc, { includeCi: opts.ci });
  const operations = [
    { kind: 'write', path: 'cairvio.json', owner: 'project', content: JSON.stringify(projectDoc, null, 2) + '\n' },
    ...made,
    ...managedOps,
  ];
  const plan = buildPlan({
    command: 'init',
    projectRoot: root,
    worktreeRoot: root,
    home: context.home,
    operations,
  });

  const active = plan.entries.filter(e => e.action !== 'noop');
  const corePaths = active.filter(e => ['cairvio.json', '.gitignore', '.cairvio/glue.json', ...made.map(f => f.path)].includes(e.path)).map(e => e.path);
  const optInPaths = active.filter(e => !corePaths.includes(e.path)).map(e => e.path);

  if (opts.dryRun) {
    if (opts.json) console.log(JSON.stringify({ dryRun: true, corePaths, optInPaths, total: active.length, ...open }, null, 2));
    else console.log(formatPlan(plan));
    return;
  }

  const applied = applyPlan(plan);
  const guard = ensureLocalBranchGuard(root, projectDoc);
  if (opts.json) {
    console.log(JSON.stringify({ dryRun: false, version: bundledVersion, language, profile: opts.profile, corePaths, optInPaths, total: applied.changed, managed: glue.managed.length, ...open }, null, 2));
    return;
  }
  console.log(`Initialized Cairvio ${bundledVersion} (${setup?.madeWith?.title ?? language}, ${opts.profile}).`);
  console.log('  Phase: production (change in .cairvio/levels.json, e.g. {"phase": "prototype"} or {"phase": "pilot"}; run cairvio phase to check).');
  for (const line of checksSaid(open, types, setup)) console.log(line);
  console.log(`  Core paths (${corePaths.length}): ${corePaths.join(', ')}`);
  if (optInPaths.length) console.log(`  Opt-in integrations (${optInPaths.length}): ${optInPaths.join(', ')}`);
  if (uses.board) console.log(uses.board.use === 'cairvio' ? '  Cards: on this computer. The first one: cairvio board --add "<title>" --label feature' : `  Cards: on GitHub (${uses.repo}). To make the board there: cairvio board --init`);
  const note = guardNote(guard);
  if (note) console.log(note);
}

export async function runNewCli(args, context) {
  if (args[0] === '--starts') return console.log(args.includes('--json') ? JSON.stringify(listStarts(context), null, 2) : listStarts(context).map(s => `${s.name}: ${s.title}. ${s.does}`).join('\n'));
  const targetArg = args[0];
  if (!targetArg || targetArg.startsWith('-')) {
    throw Error('Usage: cairvio new <dir> [--lang typescript|python|godot | --with PLUGIN] [--profile ...] [--agents ...] [--cards cairvio] [--ci] [--yes] [--dry-run] [--json]');
  }
  const initArgs = args.slice(1);
  const opts = parseInitFlags(initArgs);
  const brought = opts.with ? startWith(opts.with, context, opts.as) : null;
  const language = brought?.start.title ?? opts.language ?? 'typescript', godot = language === 'godot';
  if (!brought && !['typescript', 'python', 'godot'].includes(language)) {
    throw Error('cairvio new makes typescript, python or godot projects. For another engine or language, use a plugin that can start one: --with NAME.');
  }
  const dest = resolve(context.startDir, targetArg);
  const destStat = lstatSync(dest, { throwIfNoEntry: false });
  if (destStat) {
    if (destStat.isSymbolicLink()) throw Error('Refusing to scaffold into symbolic link: ' + dest);
    if (!destStat.isDirectory()) throw Error('Destination exists and is not a directory: ' + dest);
    if (readdirSync(dest).length > 0) throw Error('Destination directory is not empty: ' + dest);
  }
  if (opts.found) throw Error('--found looks at a project you have: cairvio init --found.');
  const uses = await answerUses(opts, null, atTerminal());
  const name = basename(dest).toLowerCase().replace(/[^a-z0-9-]+/g, '-') || 'app';

  const blockNet = readFileSync(join(context.runtimeRoot, 'templates/block-network.mjs'), 'utf8');
  const standaloneTsconfig = JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      types: ['node'],
      strict: true,
      skipLibCheck: true,
      isolatedModules: true,
      allowImportingTsExtensions: true,
      noEmit: true,
      erasableSyntaxOnly: true,
    },
    include: ['src', 'tests'],
  }, null, 2).replace(/\[\s+([^\]]*?)\s+\]/g, (_, all) => `[${all.replace(/\s+/g, ' ')}]`) + '\n'; // short lists on one line, as Biome writes them
  const starterOps = withStarterStack(brought ? brought.files(name) : godot ? godotStarter(name, context.runtimeRoot, blockNet) : language === 'typescript' ? [
    {
      kind: 'write', path: 'package.json', owner: 'project',
      content: JSON.stringify({
        name, private: true, type: 'module',
        scripts: {
          test: 'node --import ./tests/block-network.mjs --test "tests/**/*.test.ts"',
          typecheck: 'tsc --noEmit',
        },
        devDependencies: {
          '@biomejs/biome': '^2.6.0',
          '@types/node': '^26.0.0',
          knip: '^6.58.0',
          typescript: '^5.8.0',
        },
      }, null, 2) + '\n',
    },
    { kind: 'write', path: '.gitignore', owner: 'project', content: 'node_modules\ndist/\n.env\n' },
    { kind: 'write', path: 'tsconfig.json', owner: 'project', content: standaloneTsconfig },
    ...['biome.json', 'knip.json'].map((path) => ({ kind: 'write', path, owner: 'project', content: readFileSync(join(context.runtimeRoot, 'templates/checks', path), 'utf8') })),
    { kind: 'write', path: 'README.md', owner: 'project', content: `# ${name}\n\nScaffolded with Cairvio.\n` },
    { kind: 'write', path: 'src/index.ts', owner: 'project', content: 'export function greet(name: string): string {\n  return `Hello, ${name}!`;\n}\n' },
    { kind: 'write', path: 'tests/block-network.mjs', owner: 'project', content: blockNet },
    {
      kind: 'write', path: 'tests/index.test.ts', owner: 'project',
      content: [
        "import assert from 'node:assert/strict';",
        "import test from 'node:test';",
        "import { greet } from '../src/index.ts';",
        '',
        "test('greets by name', () => assert.equal(greet('Cairvio'), 'Hello, Cairvio!'));",
        '',
      ].join('\n'),
    },
  ] : [
    {
      kind: 'write', path: 'pyproject.toml', owner: 'project',
      content: [
        '[project]',
        `name = "${name}"`,
        'version = "0.1.0"',
        'requires-python = ">=3.12"',
        'dependencies = []',
        '',
        '[dependency-groups]',
        'dev = ["pytest", "mypy", "ruff", "deptry", "vulture", "pip-audit"]',
        '',
        '[tool.pytest.ini_options]',
        'pythonpath = ["."]',
        '',
        '[tool.mypy]',
        'mypy_path = "src"',
        '',
      ].join('\n'),
    },
    { kind: 'write', path: '.gitignore', owner: 'project', content: '.env\n.venv/\n__pycache__/\n.pytest_cache/\n.mypy_cache/\n.ruff_cache/\n' },
    { kind: 'write', path: 'README.md', owner: 'project', content: `# ${name}\n\nScaffolded with Cairvio.\n` },
    { kind: 'write', path: 'src/__init__.py', owner: 'project', content: 'def greet(name: str) -> str:\n    return f"Hello, {name}!"\n' },
    { kind: 'write', path: 'tests/test_index.py', owner: 'project', content: 'from src import greet\n\n\ndef test_greet() -> None:\n    assert greet("Cairvio") == "Hello, Cairvio!"\n' },
  ], name, language, brought?.start);

  if (opts.dryRun) {
    const preview = starterOps.map(o => `  [project] create ${o.path}`).join('\n');
    if (opts.json) console.log(JSON.stringify({ dryRun: true, destination: dest, language, starterFiles: starterOps.map(o => o.path) }, null, 2));
    else console.log(`new ${dest} (${language}):\n${preview}\n  (followed by cairvio init)`);
    return;
  }

  mkdirSync(dest, { recursive: true });
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dest, windowsHide: true });
  execFileSync('git', ['config', 'core.autocrlf', 'false'], { cwd: dest, windowsHide: true });

  const newCtx = createContext(dest, { allowUninitialized: true });
  const scaffoldPlan = buildPlan({
    command: `new ${name}`,
    projectRoot: newCtx.worktreeRoot,
    worktreeRoot: newCtx.worktreeRoot,
    home: newCtx.home,
    operations: starterOps,
  });
  applyPlan(scaffoldPlan);
  await runInitCli(initArgs, newCtx, { opts, uses, start: brought?.start });
  if (!opts.json) {
    const installCmd = brought ? null : godot ? 'npm run dev' : language === 'python' ? 'uv sync' : 'npm install';
    console.log(`Next: cd ${targetArg}${installCmd ? ` && ${installCmd}` : ''}`);
    console.log(`First save: open your chat in ${dest} and say "save it", or run in your terminal: cd ${targetArg} && git add -A && git commit -m "First commit"`);
  }
}

export function runEjectCli(args, context) {
  let dryRun = false;
  let json = false;
  for (const a of args) {
    if (a === '--dry-run') dryRun = true;
    else if (a === '--json') json = true;
    else throw Error('Unsupported eject option: ' + a + '. Usage: cairvio eject [--dry-run] [--json]');
  }
  const root = context.worktreeRoot;
  const glueFile = join(root, '.cairvio/glue.json');
  let glue = { managed: [] };
  if (existsSync(glueFile)) {
    try { glue = JSON.parse(readFileSync(glueFile, 'utf8')); }
    catch { throw Error('.cairvio/glue.json is not valid JSON. Repair it or run cairvio sync before eject.'); }
  }
  const operations = [];
  const retained = [];

  const isCairvioCommand = cmd => typeof cmd === 'string' && /^cairvio stop-points\b/.test(cmd);
  const stripCairvioHooks = (hooksObj) => {
    if (!hooksObj || typeof hooksObj !== 'object') return hooksObj;
    const next = {};
    for (const [event, groups] of Object.entries(hooksObj)) {
      if (!Array.isArray(groups)) { next[event] = groups; continue; }
      const kept = groups.map(g => {
        if (!Array.isArray(g?.hooks)) return g;
        const remain = g.hooks.filter(h => !isCairvioCommand(h?.command));
        return remain.length ? { ...g, hooks: remain } : null;
      }).filter(Boolean);
      if (kept.length) next[event] = kept;
    }
    return Object.keys(next).length ? next : undefined;
  };

  for (const item of glue.managed ?? []) {
    const abs = join(root, item.path);
    if (!existsSync(abs)) continue;
    const raw = readFileSync(abs, 'utf8');
    if (item.kind === 'file') {
      if (sha256(raw) === item.hash) {
        operations.push({ kind: 'delete', path: item.path, owner: 'integration' });
      } else {
        retained.push(`${item.path} (modified by user)`);
      }
    } else if (item.kind === 'block') {
      const blk = extractGitignoreBlock(raw);
      if (blk && sha256(blk) === item.hash) {
        const stripped = stripGitignoreBlock(raw);
        if (!stripped.trim()) operations.push({ kind: 'delete', path: item.path, owner: 'integration' });
        else operations.push({ kind: 'write', path: item.path, owner: 'integration', content: stripped });
      } else if (blk) {
        retained.push(`${item.path} (managed block edited by user)`);
      }
    } else if (item.kind === 'md-block') {
      const blk = extractMarkdownBlock(raw, item.blockId);
      if (blk && sha256(blk) === item.hash) {
        const stripped = stripMarkdownBlock(raw, item.blockId);
        if (!stripped.trim()) operations.push({ kind: 'delete', path: item.path, owner: 'integration' });
        else operations.push({ kind: 'write', path: item.path, owner: 'integration', content: stripped });
      } else if (blk) {
        retained.push(`${item.path} (managed Cairvio rules block edited by user)`);
      }
    } else if (item.kind === 'json-field') {
      try {
        const parsed = JSON.parse(raw);
        for (const f of item.fields) {
          if (f === 'hooks') {
            const remaining = stripCairvioHooks(parsed.hooks);
            if (remaining) parsed.hooks = remaining;
            else delete parsed.hooks;
          } else {
            delete parsed[f];
          }
        }
        if (Object.keys(parsed).length === 0) {
          operations.push({ kind: 'delete', path: item.path, owner: 'integration' });
        } else {
          operations.push({ kind: 'write', path: item.path, owner: 'integration', content: JSON.stringify(parsed, null, 2) + '\n' });
        }
      } catch {
        retained.push(`${item.path} (invalid JSON)`);
      }
    }
  }

  if (existsSync(glueFile)) operations.push({ kind: 'delete', path: '.cairvio/glue.json', owner: 'integration' });
  if (existsSync(join(root, 'cairvio.json'))) operations.push({ kind: 'delete', path: 'cairvio.json', owner: 'project' });

  const plan = buildPlan({
    command: 'eject',
    projectRoot: root,
    worktreeRoot: root,
    home: context.home,
    operations,
  });

  if (dryRun) {
    if (json) console.log(JSON.stringify({ dryRun: true, changes: plan.entries.filter(e => e.action !== 'noop').length, retained }, null, 2));
    else {
      console.log(formatPlan(plan));
      if (retained.length) console.log('Retained edits:\n  - ' + retained.join('\n  - '));
    }
    return;
  }

  const applied = applyPlan(plan);
  if (json) console.log(JSON.stringify({ dryRun: false, changed: applied.changed, retained }, null, 2));
  else {
    console.log(`Ejected Cairvio integrations (${applied.changed} change${applied.changed === 1 ? '' : 's'} applied; project data and ~/.cairvio/versions left intact).`);
    if (retained.length) console.log('Retained user-edited files:\n  - ' + retained.join('\n  - '));
  }
}
