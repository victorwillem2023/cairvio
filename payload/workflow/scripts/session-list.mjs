import { execFileSync } from 'node:child_process';
import { keptPort } from './session-adopt.mjs';
import { specOf } from '../tools/lib/sessionclaims.mjs';
import { isApproved } from '../tools/lib/endstate.mjs';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { git, gitQuiet, cardOf, eachCard, main, PREFIX, sameDir, MAIN_PORT, FLOW, usedPorts, mainState, waiting, getSessionContext, searchRootsOf } from './session-core.mjs';
import { removeEmptyStrangers } from './session-stop.mjs';
import { MAIN } from '../tools/lib/branch.mjs';
import { standalone, inMode } from '../tools/lib/standalone.mjs';
import { captureWorkingSpec } from '../tools/lib/history-session.mjs';
import { unbornMainMessage } from './first-save.mjs';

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
  if (finished) console.log(finished + (finished === 1 ? ' merged session' : ' merged sessions') + inMode`: preview cleanup with node workflow/scripts/session.mjs --clean`);
  if (!all.length) console.log('No matching kit session.');
}

/** `<prefix>-*` folders next to the main folder (or in a configured worktreesDir) that git does not list as a worktree: named, never deleted. */
function strangers(known) {
  const found = [];
  for (const root of searchRootsOf(getSessionContext())) {
    if (!existsSync(root)) continue;
    for (const e of readdirSync(root, { withFileTypes: true })) {
      if (!e.isDirectory() || !e.name.startsWith(`${PREFIX}-`)) continue;
      const full = join(root, e.name);
      if (!known.some((s) => sameDir(s.dir, full)) && !found.some((d) => sameDir(d, full))) found.push(full);
    }
  }
  return found;
}

const strangerNote = (dirs) => (dirs.length ? `\nFolders next to ${basename(main)} that git does not know as sessions (not touched; check them by hand):\n${dirs.map((d) => `  ${d}`).join('\n')}` : '');

/** Without --yes: says which sessions it would remove. With --yes: removes them, one by one, through remove() and its checks. */
export function clean(yes, remove) {
  const all = sessions();
  const todo = all.filter((s) => !s.isMain && s.state === 'merged');
  if (!todo.length) console.log('No finished session to remove (a session is removed when its branch is on main and it has no uncommitted work).');
  else if (!yes) {
    console.log(inMode`Would remove ${todo.length} finished session${todo.length === 1 ? '' : 's'}:\n${todo.map((s) => `  ${s.branch}  (${s.dir})`).join('\n')}\nRemoves nothing yet. Run: node workflow/scripts/session.mjs --clean --yes`);
  } else {
    for (const s of todo) {
      try { remove(s.branch); } catch (e) { console.log(`Kept "${s.branch}": ${(e.stderr?.toString().trim() || e.message).split('\n')[0]}`); }
    }
  }
  let odd = strangers(all);
  if (yes) {
    const { removed, kept } = removeEmptyStrangers(odd);
    for (const d of removed) console.log(`Removed the empty leftover folder ${d}.`);
    odd = kept;
  }
  if (!yes && odd.length) console.log('With --yes, empty leftover folders below are removed. Folders with files or links stay.');
  console.log(strangerNote(odd).trimStart());
}

export function list({ onOf, claimLines }) {
  const ports = usedPorts();
  const all = sessions();
  const claimed = claimLines();
  for (const s of all) {
    const env = join(s.dir, '.env');
    const port = s.isMain || !existsSync(env) ? undefined : /^PORT=(\d+)\s*$/m.exec(readFileSync(env, 'utf8'))?.[1];
    const cards = s.cards;
    const on = s.branch && port ? onOf(s.branch) : '';
    const mark = s.isMain ? '' : s.state === 'locked' ? '  locked' : s.state === 'spec saved' ? '  merged with a local spec' : s.state === 'merged' ? '  finished (merged)' : s.state === 'uncommitted' ? '  uncommitted work' : '';
    const shown = cards.length ? `  card${cards.length > 1 ? 's' : ''} ${cards.map((c) => `#${c}`).join(', ')}` : '';
    console.log(`${s.row}${port ? `  port ${port}` : ''}${shown}${on ? `  on ${on}` : ''}${mark}${claimed.get(s.branch) ? `\n${claimed.get(s.branch)}` : ''}`);
  }
  const odd = strangers(all);
  if (odd.length) console.log(strangerNote(odd));
  if (all.some((s) => !s.isMain && s.state === 'merged')) console.log(inMode`\nFinished sessions can be taken away: node workflow/scripts/session.mjs --clean`);
  console.log(`\nPorts in use by sessions: ${[...ports].sort().join(', ') || 'none'} (main uses ${MAIN_PORT}, see ${basename(main)}/.env)`);
  const s = mainState(false);
  if (s.unborn) { console.log(unbornMainMessage(main, MAIN)); return; }
  if (FLOW === 'pr') { console.log('Pull request flow: review and merge each PR separately.'); return; }
  if (!s.online) { console.log('This project is on this computer only, so there is nothing to push.'); return; }
  console.log(s.ahead.length ? inMode`${waiting(s.ahead.length)} not pushed yet: node workflow/scripts/session.mjs --push` : 'No finished feature is waiting to be pushed.');
}

export { sessions, strangers, strangerNote };
