import { execFileSync } from 'node:child_process';
import { keptPort } from './session-adopt.mjs';
import { specOf } from '../tools/lib/sessionclaims.mjs';
import { isApproved } from '../tools/lib/endstate.mjs';
import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { git, gitQuiet, cardOf, eachCard, main, PREFIX, sameDir } from './session-core.mjs';
import { MAIN } from '../tools/lib/branch.mjs';
import { standalone } from '../tools/lib/standalone.mjs';
import { captureWorkingSpec } from '../tools/lib/history-session.mjs';

/**
 * What a session's folder holds: 'uncommitted' (loose files), 'merged' (its branch is on main, the very thing --remove accepts)
 * or '' (still work in progress). A branch with no commit of its own yet (one reflog entry: just created) is not "merged", though
 * git calls it an ancestor of main; a branch whose history cannot be read stays '' too, so --clean never guesses.
 */
function sessionState(branch, dir, changes) {
  if (!branch || !existsSync(dir)) return '';
  if (changes.length) return 'uncommitted';
  try { git(main, 'merge-base', '--is-ancestor', branch, MAIN); } catch { return ''; }
  return gitQuiet(main, 'reflog', 'show', '--format=%H', `refs/heads/${branch}`).split('\n').filter(Boolean).length > 1 ? 'merged' : '';
}

/** The worktrees git lists besides the main folder, with the branch and state of each. */
// the porcelain form, one field per line: a folder with a space in its path (C:\Users\John Smith) stays whole
const sessions = ({ resumeOnly = false, topic, card } = {}) => git(main, 'worktree', 'list', '--porcelain').split(/\r?\n\r?\n/).filter((b) => b.trim()).map((block) => {
  const dir = /^worktree (.+)$/m.exec(block)?.[1]?.trim();
  const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1]?.trim();
  const isMain = sameDir(dir, main);
  const locked = /^locked(?: |$)/m.test(block);
  const managed = !isMain && branch && branch !== MAIN && existsSync(dir) && (Boolean(keptPort(dir)) || (Boolean(standalone) && existsSync(join(dir, 'cairvio.json'))));
  if (resumeOnly && (!managed || (topic && topic !== branch))) return null;
  const cards = managed ? eachCard(cardOf(branch)) : [];
  if (card && !cards.includes(card)) return null;
  const changes = !isMain && branch && existsSync(dir) ? changedFiles(dir) : [];
  let state = managed ? sessionState(branch, dir, changes) : changes.length ? 'uncommitted' : '';
  // Git status ignores draft specs. Bulk cleanup must leave those worktrees alone.
  const specDir = standalone?.specDir ?? 'workflow/specs';
  if (state === 'merged' && existsSync(join(dir, specDir, branch + '.md'))) state = 'spec saved';
  return { row: `${dir}  ${branch ? `[${branch}]` : '(detached)'}`, branch, dir, isMain, cards, changes, state: locked ? 'locked' : state };
}).filter(Boolean);

// Keep discovery local. Never run the fetch used by --list or update a worktree's index.
function changedFiles(dir) {
  const raw = execFileSync('git', ['--no-optional-locks', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all'],
    { cwd: dir, encoding: 'utf8', windowsHide: true, maxBuffer: 32 << 20 });
  return raw.split('\0').filter(l => l && !/^\?\? node_modules\/?$/.test(l));
}

function lastActivity(dir, branch, changes) {
  // A branch made from an old commit can be brand new. Use the local checkout's reflog.
  const ref = gitQuiet(dir, 'reflog', 'show', '-1', '--date=unix', '--format=%gd', 'HEAD');
  const at = Number(/@\{(\d+)\}/.exec(ref)?.[1]) * 1000;
  if (!at) return null;
  let latest = at;
  try {
    const specDir = standalone?.specDir ?? 'workflow/specs';
    for (const root of [main, dir]) {
      const file = join(root, specDir, branch + '.md');
      if (existsSync(file)) latest = Math.max(latest, lstatSync(file).mtimeMs);
    }
    for (const f of ['.env', ...changes.map(l => l.slice(3))]) {
      const p = join(dir, f);
      if (existsSync(p)) latest = Math.max(latest, lstatSync(p).mtimeMs);
    }
  } catch { return null; } // Deleted or unreadable file: timing is uncertain.
  return Math.max(0, Math.floor((Date.now() - latest) / 86400000));
}

function resumeLine({ dir, branch, changes, cards, state }, details) {
  const conflict = changes.some(l => /^(AA|DD|U.|.U) /.test(l));
  const approved = gitQuiet(main, 'config', '--get', 'branch.' + branch + '.kitApproved');
  const spec = specOf(main, branch, dir);
  const pending = !approved && spec && !isApproved(spec);
  const open = /^- Open:[ \t]*(.+)$/mi.exec(spec)?.[1]?.trim();
  const pr = gitQuiet(main, 'config', '--get', 'branch.' + branch + '.kitPR');
  const days = lastActivity(dir, branch, changes);
  const flags = [state === 'locked' && 'locked', state === 'spec saved' && 'merged with a local spec', cards.map(n => '#' + n).join(', '), conflict && 'conflict', changes.length && 'uncommitted work',
    pending && 'approval pending', approved && 'plan approved', days >= 14 && 'no observed edits for ' + days + ' days'].filter(Boolean);
  const next = state === 'locked' ? 'Check why this worktree is locked before continuing.' : conflict ? 'Resolve conflicts first.' : pending ? 'Review the plan before building.'
    : pr && !changes.length ? 'Check pull request: ' + pr
    : open && !/^(none|nothing|n\/a)\.?$/i.test(open) ? 'Open: ' + open.slice(0, 160)
    : changes.length ? 'Review local changes before continuing.' : (approved || spec) ? 'Check the approved plan and progress.' : 'Check the branch before continuing.';
  return branch + (flags.length ? ' (' + flags.join(', ') + ')' : '') + ' — ' + next + (details ? '\n  Folder: ' + dir : '');
}

export function resume(topic, card) {
  if (card !== undefined && !/^[1-9]\d*$/.test(card)) throw new Error('--resume --card needs one card number.');
  const all = sessions({ resumeOnly: true, topic, card });
  const active = all.filter(s => s.state !== 'merged');
  for (const s of active) {
    try { captureWorkingSpec(main, { mainDir: main, worktreeDir: s.dir, topic: s.branch, origin: 'session:resume' }); } catch { /* best-effort */ }
    console.log(resumeLine(s, Boolean(topic || card || active.length === 1)));
  }
  const finished = all.length - active.length;
  if (finished) console.log(finished + (finished === 1 ? ' merged session' : ' merged sessions') + ': preview cleanup with node workflow/scripts/session.mjs --clean');
  if (!all.length) console.log('No matching kit session.');
}

/** `<prefix>-*` folders next to the main folder that git does not list as a worktree: named, never deleted (they may hold work). */
function strangers(known) {
  return readdirSync(dirname(main), { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith(`${PREFIX}-`) && !known.some((s) => sameDir(s.dir, join(dirname(main), e.name))))
    .map((e) => join(dirname(main), e.name));
}

const strangerNote = (dirs) => (dirs.length ? `\nFolders next to ${basename(main)} that git does not know as sessions (not touched; check them by hand):\n${dirs.map((d) => `  ${d}`).join('\n')}` : '');

export { sessions, strangers, strangerNote };
