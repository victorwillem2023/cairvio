// Read-only entry points for status and board previews. Do not record gate passes.
import { execFileSync } from 'node:child_process';
import { BoardError, labelGroups, searchCards } from '../payload/workflow/tools/lib/board.mjs';
import { ghRun } from '../payload/workflow/tools/lib/gh.mjs';
import { DEFAULTS } from '../payload/workflow/tools/lib/config.mjs';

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
  if (context.worktreeRoot === context.mainWorktreeRoot) console.log('Guided setup: ask your agent to run cairvio skill show setup and follow it with you.');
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

/** The second half of `cairvio status`: where the work in this folder stands. What can't be read is said, and never costs the rest. */
export async function whereIs(context, project) {
  if (project.profile === 'minimal') return;
  (await import('./runtime.mjs')).bind(context, project, { noRecordPass: true });
  const { whereLines } = await import('../payload/workflow/tools/lib/whereami.mjs');
  const { lineSaid } = await import('./line.mjs');
  try {
    const beside = lineSaid(context.worktreeRoot);
    if (beside) console.log(`Line      ${beside}`);
    for (const line of whereLines({ dir: context.worktreeRoot, main: context.mainWorktreeRoot })) console.log(line);
  }
  catch (error) { console.log(`Where this work stands couldn't be read: ${error.message.split('\n')[0]}`); }
}

export function run(command, context, project) {
  if (command === 'status') return status(context, project);
  if (command === 'board --labels') {
    for (const [group, names] of Object.entries(labelGroups(DEFAULTS.board))) {
      console.log(group + ': ' + (names.join(' | ') || '(none in the config)'));
    }
  }
}
