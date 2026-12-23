// What a JavaScript or TypeScript project has to check: whether there are types in it, the command that checks them, and which
// files are its tests. `cairvio init` fills the settings in from this, and the gate runs without a type check only where it finds no types.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { matchesAny } from './glob.mjs';
import { parseJsonc } from './graph.mjs';

/** The tests of a project that says nothing about them. */
export const DEFAULT_TESTS = 'tests/**/*.test.ts';

const EXTS = '{js,mjs,cjs,jsx,ts,mts,cts,tsx}';
const CODE = /(?<!\.d)\.[cm]?[jt]sx?$/;
const NAMED = /\.(test|spec)\.[cm]?[jt]sx?$/;
const FOLDER = /(?:^|\/)(?:tests?|__tests__)\//;
// what stands beside tests and is none: the data and helpers they share
const BESIDE = /(?:^|\/)(?:fixtures?|helpers?|support|__mocks__|mocks?)\//;
// a browser walks these, with a runner of its own
const WALKS = /(?:^|\/)(?:e2e|playwright|cypress)\//;

/** A test by the usual names: `*.test.*`, `*.spec.*`, or a file in test/, tests/ or __tests__/. */
export const isUsualTest = (path) => CODE.test(path) && !/(?:^|\/)node_modules\//.test(path) && (NAMED.test(path) || (FOLDER.test(path) && !BESIDE.test(path)));

// what `node --test` takes by itself, when its script names no files
const NODE_TAKES = /(?:^|\/)(?:test\/.+|test-[^/]+|test|[^/]+[._-]test)(?<!\.d)\.[cm]?[jt]s$/;

/** A package.json's text, parsed. A mark some editors put in front (a BOM) is no fault: npm reads past it too. */
export const parsePackage = (text) => JSON.parse(text.replace(/^\uFEFF/, '')) ?? {};

/** The project's package.json, null when there is none. One that can't be read stops here: nothing may be concluded from it. */
export function readPackage(dir) {
  const at = join(dir, 'package.json');
  if (!existsSync(at)) return null;
  try { return parsePackage(readFileSync(at, 'utf8')); } catch (e) { throw new Error(`package.json can't be read, so Cairvio can't tell what to check. Repair it first: ${e.message}`); }
}

/** The project's files: git's, and new ones it does not ignore. */
function projectFiles(dir) {
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
  return [...new Set(listed.split('\0'))].filter((f) => f && !/(?:^|\/)node_modules\//.test(f) && existsSync(join(dir, f)));
}

// a file that asks for a type check in its own text: `// @ts-check` in JavaScript, `<script lang="ts">` in a component
function typedByText(dir) {
  const asks = ['-e', '^[[:space:]]*//[[:space:]]*@ts-check', '-e', '<script[^>]*[[:space:]]lang=["\']?tsx?'];
  try {
    return execFileSync('git', ['grep', '--no-color', '--untracked', '-lzIE', ...asks, '--', '*.js', '*.mjs', '*.cjs', '*.jsx', '*.svelte', '*.vue', '*.astro', ':!*.config.*'], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      .split('\0').find((f) => f && !/(?:^|\/)node_modules\//.test(f)) ?? null;
  } catch (e) { if (e.status === 1) return null; throw e; }
}

/** What the project's files and every package.json in it say about its types and tests. */
export function readJsProject(dir) {
  const pkg = readPackage(dir);
  const files = projectFiles(dir);
  const text = (path) => readFileSync(join(dir, path), 'utf8').replace(/^\uFEFF/, '');
  const parts = (p) => ({ scripts: Object.fromEntries(Object.entries(p?.scripts ?? {}).filter(([, s]) => typeof s === 'string')), packages: { ...p?.dependencies, ...p?.devDependencies } });
  const workspaces = files.filter((f) => f.endsWith('/package.json')).flatMap((path) => { try { return [{ path, ...parts(parsePackage(text(path))) }]; } catch { return []; } });
  // a jsconfig that checks nothing only helps an editor find files
  const configs = files.filter((f) => /(?:^|\/)tsconfig[^/]*\.json$/.test(f) || (/(?:^|\/)jsconfig\.json$/.test(f) && /"extends"|"checkJs"\s*:\s*true/.test(text(f))));
  return { files, ...parts(pkg), hasPackage: pkg !== null, workspaces, configs: Object.fromEntries(configs.map((f) => [f, parseJsonc(text(f))])), typedFile: typedByText(dir) };
}

const TYPE_PACKAGES = ['typescript', 'vue-tsc', 'svelte-check', '@astrojs/check', 'flow-bin'];
const CHECK_NAME = /^(?:type-?check|check[-:]?types?|types?[-:]check|tsc)(?::.*)?$/;
const CHECKER = /\b(?:tsc|svelte-check|(?:astro|flow)\s+check)\b/;

/** What shows that there are types in the project, or null when it has none at all. */
export function typesIn({ files, scripts, packages, workspaces = [], configs = {}, typedFile = null }) {
  const inPackage = (p) => {
    const dep = TYPE_PACKAGES.find((d) => p.packages[d]);
    const script = Object.keys(p.scripts).find((s) => CHECK_NAME.test(s) || CHECKER.test(p.scripts[s]));
    return dep ? `${dep} in ${p.path}` : script ? `the script "${script}" in ${p.path}` : null;
  };
  return files.find((f) => /(?:^|\/)tsconfig[^/]*\.json$/.test(f)) ?? Object.keys(configs)[0] ?? files.find((f) => /\.[cm]?tsx?$|(?:^|\/)\.flowconfig$/.test(f))
    ?? typedFile ?? [{ path: 'package.json', scripts, packages }, ...workspaces].map(inPackage).find(Boolean) ?? null;
}

// whether checking from the root tsconfig reaches every other one, by `references` and `extends`
function reachesAll(configs) {
  const seen = new Set();
  const visit = (path) => {
    if (seen.has(path) || !configs[path]) return;
    seen.add(path);
    for (const to of [...[].concat(configs[path].references ?? []).map((r) => r?.path), ...[].concat(configs[path].extends ?? [])]) {
      if (typeof to !== 'string') continue;
      const at = posix.join(posix.dirname(path), to);
      for (const f of [at, `${at}.json`, posix.join(at, 'tsconfig.json')]) visit(f);
    }
  };
  visit('tsconfig.json');
  // one beside the root that starts from it, like tsconfig.build.json, is about a part of the same code
  const beside = (f) => !f.includes('/') && [].concat(configs[f]?.extends ?? []).some((to) => /^(?:\.\/)?tsconfig(?:\.json)?$/.test(to));
  return Object.keys(configs).every((f) => seen.has(f) || beside(f));
}

const BY_KIND = { svelte: 'svelte-check', vue: 'vue-tsc', astro: 'astro check' };
const RUNS = /^(?:npx\s+(?:--no-install\s+)?)?(tsc|vue-tsc|svelte-check|astro\s+check)(?=\s|$)(.*)$/;
const PLAIN = /^(?:\s+(?:-b|--(?:build|noEmit|pretty|skipLibCheck|fail-on-warnings|tsconfig\s+(?:\.\/)?tsconfig\.json))|\s+(?:-p|--project)\s+(?:\.\/?|(?:\.\/)?tsconfig\.json))*\s*$/;
// a "typecheck" that hands it on to the parts: `pnpm -r typecheck`, `npm run typecheck:app && npm run typecheck:node`
const HANDS_ON = /^(?:(?:npm|pnpm|yarn|bun|turbo|nx|lerna)\s[^&|;]*\b(?:type-?check|check[-:]?types?|types?[-:]check)(?::[\w-]+)?(?:\s+(?:-ws|--workspaces|--if-present|--all))*\s*(?:&&\s*|$))+$/;
// a script's commands as [checker, its options]; the ones left out only make what the checker reads
const checksOf = (script) => script.split('&&').map((c) => c.trim()).filter((c) => !/^(?:svelte-kit sync|next typegen|nuxi? prepare)$/.test(c)).map((c) => RUNS.exec(c)?.slice(1) ?? [null, '']);
const onlyChecks = (script) => checksOf(script).every(([tool, options]) => tool && (!/tsc$/.test(tool) || /--noEmit\b/.test(options)));

/**
 * The command that checks all the types and does nothing else, or null when that is not plain: the person is asked then. Not plain:
 * several scripts that could be it, one that may write files or check a part, a tsconfig the root one does not reach.
 */
export function typecheckCommand({ files, scripts, packages, configs = {} }) {
  const all = Object.keys(scripts).find((s) => /^(?:type-?check|check[-:]?types?|types?[-:]check)$/.test(s) && HANDS_ON.test(scripts[s]));
  if (all) return `npm run ${all}`;
  const root = configs['tsconfig.json'];
  const parts = Boolean(root?.references?.length);
  // tsc -b --noEmit fails on a part that is `composite`
  const composite = parts && Object.values(configs).some((c) => c.compilerOptions?.composite);
  if (!reachesAll(configs)) return null;
  const needed = Object.keys(BY_KIND).filter((kind) => files.some((f) => f.endsWith(`.${kind}`))).map((kind) => BY_KIND[kind]);
  const own = Object.keys(scripts).filter((s) => !/\s(?:-w|--watch)\b/.test(scripts[s]) && (CHECK_NAME.test(s) || onlyChecks(scripts[s])));
  if (own.length > 1) return null;
  if (own.length) {
    const checks = checksOf(scripts[own[0]]);
    // a root that only points at its parts checks nothing without -b
    const whole = ([tool, options]) => tool && PLAIN.test(options) && parts === /\s(?:-b|--build)\b/.test(options) && !(composite && /--noEmit\b/.test(options))
      && (!/tsc$/.test(tool) || /--noEmit\b/.test(options) || (tool === 'vue-tsc' && parts) || (!parts && root?.compilerOptions?.noEmit === true));
    return checks.length && checks.every(whole) && needed.every((n) => checks.some(([tool]) => tool.replace(/\s+/, ' ') === n)) ? `npm run ${own[0]}` : null;
  }
  const tool = packages['vue-tsc'] ? 'vue-tsc' : 'tsc';
  if (!packages.typescript || !root || composite || needed.some((n) => n !== tool)) return null;
  return `npx --no-install ${tool}${parts ? ' -b' : ''} --noEmit`;
}

/** Whether package.json has a "test" script that runs something: npm's placeholder and a script that only prints or ends do not. */
export const runsTests = (script) => typeof script === 'string' && script.trim() !== '' && !/no test specified/.test(script)
  && !/^\s*(?:(?:echo\b[^&|;]*|true|:|exit\s+\d+)\s*(?:&&|;|$)\s*)+$/.test(script.replace(/"[^"]*"|'[^']*'/g, 'text'));

// options of node whose value stands behind them and looks like a file
const TAKES_VALUE = /^(?:-r|--(?:import|require|(?:experimental-)?loader|env-file|test-reporter(?:-destination)?))$/;

/**
 * A script that runs node's own test runner: the `command` without the `files` it names, or null. Null too when it can't be told
 * which files it takes (another command behind it, a pattern with [ or !): then nobody may pick from them.
 */
export function nodeRun(script) {
  const tokens = typeof script === 'string' && /\bnode\b/.test(script) ? script.trim().match(/"[^"]*"|'[^']*'|\S+/g) ?? [] : [];
  const at = tokens.indexOf('--test');
  if (at < 0) return null;
  const bare = (t) => t.replace(/^['"]|['"]$/g, '');
  const rest = tokens.slice(at + 1);
  const firstOption = rest.findIndex((t) => t.startsWith('-'));
  const isFile = (t, i) => !t.startsWith('-') && !TAKES_VALUE.test(rest[i - 1] ?? '') && (firstOption < 0 || i < firstOption || /[*?[\]/\\]|\.[cm]?[jt]s$/i.test(bare(t)));
  const files = rest.filter(isFile).map((t) => bare(t).replace(/^\.\//, '').replace(/\/$/, ''));
  if (rest.some((t) => /^[^"']*[&|;<>]/.test(t)) || files.some((f) => /[[\\$%()!]|^\.*$/.test(f))) return null;
  return { command: [...tokens.slice(0, at + 1), ...rest.filter((t, i) => !isFile(t, i))].join(' '), files };
}
const takes = (run, f) => (run.files.length ? matchesAny(f, run.files) || run.files.some((dir) => f.startsWith(`${dir}/`)) : NODE_TAKES.test(f));

/** The scripts of package.json that `command` runs, also through one another: `npm run check`, which runs `npm run check:web`. */
export function scriptsBehind(command, scripts, seen = new Set()) {
  for (const [, name] of String(command).matchAll(/\b(?:npm|pnpm|yarn|bun)\s+(?:-\S+\s+)*(?:run(?:-script)?\s+(?:-\S+\s+)*)?([\w:.-]+)/g)) {
    const own = name === 't' ? 'test' : name;
    if (typeof scripts[own] !== 'string' || seen.has(own)) continue;
    seen.add(own);
    scriptsBehind(scripts[own], scripts, seen);
  }
  return [...seen];
}

/**
 * Why the tests can't be picked by file, so all of them have to run, or null: the settings know none of the project's tests, or
 * node's own runner takes one they don't know. `command` runs the whole suite; `known(path)`: a test the gate can pick.
 */
export function cantPick(dir, command, known) {
  const files = projectFiles(dir);
  if (!files.some(known)) return 'the settings know no test of this project (tests in cairvio.json)';
  const scripts = readPackage(dir)?.scripts ?? {};
  const runs = [command, ...scriptsBehind(command, scripts).map((s) => scripts[s])].map(nodeRun).filter(Boolean);
  const missed = files.find((f) => runs.some((run) => takes(run, f)) && !known(f));
  return missed ? `${missed} is run as a test, and the settings don't know it (tests in cairvio.json)` : null;
}

/**
 * The `tests` setting that fits the project's own tests, or null when the default does.
 * Without types or tests yet, the first test will be JavaScript, which the default (`.test.ts`) would never see.
 */
export function testsGlob({ files, typed }) {
  const tests = files.filter((f) => isUsualTest(f) && !WALKS.test(f));
  const kinds = [...new Set(tests.flatMap((f) => NAMED.exec(f)?.[1] ?? []))].sort();
  if (tests.length ? tests.every((f) => matchesAny(f, [DEFAULT_TESTS])) : typed) return null;
  if (kinds.length || !tests.length) return `**/*.${kinds.length === 1 ? kinds[0] : '{test,spec}'}.${EXTS}`;
  // no test is named as one, so the folder says it
  return `**/{test,tests,__tests__}/${tests.every((f) => /(?:^|\/)(?:tests?|__tests__)\/[^/]*$/.test(f)) ? '' : '**/'}*.${EXTS}`;
}

/**
 * `defaultRoots`: given, because the app reads this file too and the kit's settings are not beside it there.
 * What the settings say about the tests of this project, only where the defaults would miss them: `tests`, and `roots` when they
 * stand in a folder of their own that the gate does not read. `run` (nodeRun): node's own runner takes the tests file by file.
 * `all`: it takes one the gate can't pick, by its name or by where it stands, so the whole suite has to run.
 */
export function testSettings(project, run, defaultRoots) {
  const files = run ? project.files.filter((f) => takes(run, f)) : project.files;
  const tests = testsGlob({ files, typed: typesIn(project) !== null });
  const found = files.filter((f) => matchesAny(f, [tests ?? DEFAULT_TESTS]));
  const more = tests ? ['test', '__tests__'].filter((dir) => found.some((f) => f.startsWith(`${dir}/`)) || (!found.length && dir === 'test')) : [];
  const roots = [...defaultRoots.filter((r) => r !== 'workflow'), ...more];
  const all = run && files.some((f) => !found.includes(f) || !roots.some((r) => f.startsWith(`${r}/`)));
  return { ...(more.length ? { roots } : {}), ...(tests ? { tests } : {}), ...(all ? { all } : {}) };
}
