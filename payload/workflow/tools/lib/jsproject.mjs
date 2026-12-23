// What a JavaScript or TypeScript project has to check: whether there are types in it, the command that checks them, and which
// files are its tests. `cairvio init` fills the settings in from this, and the gate runs without a type check only where it finds no types.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULTS } from './config.mjs';
import { matchesAny } from './glob.mjs';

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

/** The project's files (git's, and new ones it does not ignore) and its package.json. */
export function readJsProject(dir) {
  let pkg = null;
  try { pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')); } catch { /* none, or not readable */ }
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
  const files = listed.split('\0').filter((f) => f && !/(?:^|\/)node_modules\//.test(f) && existsSync(join(dir, f)));
  const text = (path) => { try { return readFileSync(join(dir, path), 'utf8'); } catch { return ''; } };
  return { files, scripts: pkg?.scripts ?? {}, packages: { ...pkg?.dependencies, ...pkg?.devDependencies }, hasPackage: pkg !== null, tsconfig: text('tsconfig.json') };
}

const CHECK_NAME = /^(?:type-?check|check[-:]?types?|types?[-:]check|tsc)$/;
const CHECKER = /\b(?:tsc|vue-tsc|svelte-check)\b/;
// a script that only checks: it writes nothing, does nothing after it, and ends
const ONLY_CHECKS = /^\s*(?:npx\s+)?(?:(?:vue-)?tsc\b(?=.*--noEmit\b)|svelte-check\b)(?!.*(?:[&|;]|--watch\b|\s-w\b))/;

/** What shows that there are types in the project, or null when it has none at all. */
export function typesIn({ files, scripts, packages }) {
  const script = Object.keys(scripts).find((s) => CHECK_NAME.test(s) || CHECKER.test(scripts[s]));
  return files.find((f) => /(?:^|\/)[jt]sconfig[^/]*\.json$/.test(f)) ?? files.find((f) => /\.[cm]?tsx?$/.test(f))
    ?? (packages.typescript ? 'typescript in package.json' : script ? `the script "${script}"` : null);
}

/** The command that checks the types, when it is plain which one that is. */
export function typecheckCommand({ scripts, packages, tsconfig }) {
  const names = Object.keys(scripts);
  const own = names.find((s) => s === 'typecheck') ?? names.find((s) => CHECK_NAME.test(s)) ?? names.find((s) => ONLY_CHECKS.test(scripts[s]));
  if (own) return `npm run ${own}`;
  if (!packages.typescript || !tsconfig) return null;
  // a tsconfig that only points at others checks nothing by itself
  return `npx --no-install ${packages['vue-tsc'] ? 'vue-tsc' : 'tsc'}${/"references"\s*:/.test(tsconfig) ? ' -b' : ''} --noEmit`;
}

/** Whether package.json has a "test" script that runs something: npm's placeholder and a script that only prints or ends do not. */
export const runsTests = (script) => typeof script === 'string' && script.trim() !== '' && !/no test specified/.test(script)
  && !/^\s*(?:(?:echo\b[^&|;]*|true|:|exit\s+\d+)\s*(?:&&|;|$)\s*)+$/.test(script);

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
 * What the settings say about the tests of this project, only where the defaults would miss them: `tests`, and `roots` when they
 * stand in a folder of their own that the gate does not read. `nodeScript`: the test script, when node's own runner takes the tests
 * file by file. `all`: some stand where the gate can't pick them by what they import, so the whole suite has to run.
 */
export function testSettings(project, nodeScript) {
  // node takes only the files its script names, and a .spec beside them is often another runner's
  const files = nodeScript && !/spec/.test(nodeScript) ? project.files.filter((f) => !/\.spec\.\w+$/.test(f)) : project.files;
  const tests = testsGlob({ files, typed: typesIn(project) !== null });
  if (!tests) return {};
  const found = files.filter((f) => matchesAny(f, [tests]));
  const more = ['test', '__tests__'].filter((dir) => found.some((f) => f.startsWith(`${dir}/`)) || (!found.length && dir === 'test'));
  const roots = [...DEFAULTS.roots.filter((r) => r !== 'workflow'), ...more];
  return { ...(more.length ? { roots } : {}), tests, ...(found.every((f) => roots.some((r) => f.startsWith(`${r}/`))) ? {} : { all: true }) };
}
