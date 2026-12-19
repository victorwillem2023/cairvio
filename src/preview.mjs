// Read-only entry points for the first external-runtime experiment. Do not record gate passes.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { BoardError, labelGroups, searchCards } from '../payload/workflow/tools/lib/board.mjs';
import { ghRun } from '../payload/workflow/tools/lib/gh.mjs';
import { DEFAULTS } from '../payload/workflow/tools/lib/config.mjs';
import { changeBase } from '../payload/workflow/tools/lib/branch.mjs';
import { affectedTests, buildGraph, keepsTypeBraces, projectAliases } from '../payload/workflow/tools/lib/graph.mjs';
import { codeTest } from '../payload/workflow/tools/lib/lang.mjs';
import { globToRegExp } from '../payload/workflow/tools/lib/glob.mjs';
import { IGNORE_CHANGED } from './runtime.mjs';

const git = (...args) => execFileSync('git', ['--no-optional-locks', ...args], {
  windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 << 20,
});
const paths = (...args) => git(...args).split('\0').filter(Boolean);

function status(context, project) {
  const branch = git('branch', '--show-current').trim() || 'detached';
  const changes = paths('status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', '.');
  console.log('Cairvio ' + project.version + ' / ' + project.profile + ' / ' + project.levels.phase);
  console.log('Project   ' + context.projectRoot);
  console.log('Worktree  ' + context.worktreeRoot);
  console.log('Main      ' + context.mainWorktreeRoot);
  console.log('Branch    ' + branch);
  console.log('Changes   ' + changes.length);
  console.log('Guided setup: ask your agent to run cairvio skill show setup and follow it with you.');
}

function listTests(project) {
  const optional = (...args) => { try { return git(...args).trim(); } catch { return null; } };
  const base = changeBase(optional) || optional('rev-parse', '--verify', 'HEAD');
  const tracked = paths('ls-files', '-z', '--cached');
  const fresh = paths('ls-files', '-z', '--others', '--exclude-standard');
  const changed = [...fresh, ...(base ? paths('diff', '--relative', '--name-only', '-z', base, '--', '.') : tracked)];
  if (!changed.length) return console.log('no tests reached');
  const all = () => console.log('everything (a changed file is not understood)');
  if (project.language !== 'typescript') return all();
  const files = new Map(), others = [];
  const isCode = codeTest(DEFAULTS);
  for (const path of new Set([...tracked, ...fresh])) {
    if (!DEFAULTS.roots.some(dir => path.startsWith(dir + '/'))) continue;
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    if (isCode(path)) files.set(path, readFileSync(path, 'utf8'));
    else others.push(path);
  }
  const test = globToRegExp('tests/**/*.test.ts');
  const read = path => lstatSync(path, { throwIfNoEntry: false })?.isFile() ? readFileSync(path, 'utf8') : null;
  const graph = buildGraph(files, others, {
    aliases: projectAliases(DEFAULTS.apps, read), keepBraces: keepsTypeBraces(DEFAULTS.apps, read),
  });
  const reach = affectedTests(graph, changed, {
    isCode, isTest: file => test.test(file), ignore: IGNORE_CHANGED,
    depth: project.levels.reach === 'direct' ? 1 : Infinity,
  });
  if (reach.all) return all();
  console.log(reach.tests.join('\n') || 'no tests reached');
}

export function search(project, words) {
  if (!project.repo) throw Error('Set repo to owner/name in cairvio.json before searching GitHub.');
  try {
    const cards = searchCards({ repo: project.repo }, ghRun, words);
    if (!cards.length) console.log('board: no card matches those words');
    for (const card of cards) console.log(`#${card.number} ${card.title} | ${card.column ?? 'not on the board'} | ${card.state}`);
  } catch (error) {
    if (!(error instanceof BoardError && error.gh)) throw error;
    console.log(`board (warning): ${error.message} Carrying on without the board.`);
  }
}

export function run(command, context, project) {
  if (command === 'status') return status(context, project);
  if (command === 'gate --list') return listTests(project);
  if (command === 'board --labels') {
    for (const [group, names] of Object.entries(labelGroups(DEFAULTS.board))) {
      console.log(group + ': ' + (names.join(' | ') || '(none in the config)'));
    }
  }
}
