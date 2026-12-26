// A release line beside the main line (cairvio line): what is out there keeps getting small repairs while main goes on with the next
// version. A line is a branch with a folder of its own next to the project. In that folder `git.main` in cairvio.json names the
// branch, so sessions, checks, pushes and pull requests all work on the line, and nobody has to say which of the two they mean.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { boardFor, chooseBoard } from '../payload/workflow/tools/lib/boarduse.mjs';
import { guardAgain } from './work.mjs';

export const LINE_USAGE = 'cairvio line [--json] | line --new VERSION [--from COMMIT] | line --open VERSION | line --bring COMMIT...';
const HEAD = 'release-';
const run = (dir, ...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }).trim();
const quiet = (dir, ...a) => { try { return run(dir, ...a); } catch { return null; } };
const same = (a, b) => { try { return realpathSync.native(a) === realpathSync.native(b); } catch { return false; } };
const mainOf = text => { try { return JSON.parse(text)?.git?.main ?? null; } catch { return null; } };

/** The project's own folder, also from a session folder. */
const home = dir => run(dir, 'worktree', 'list', '--porcelain').split(/\r?\n/)[0].replace(/^worktree /, '');

/** Every line this folder knows, and the project it belongs to: { name, folder, ref }. `ref` is null when it can't be read here. */
function others(top) {
  const kept = (quiet(top, 'config', '--get-regexp', '^cairvio-line\\..*\\.folder$') ?? '').split(/\r?\n/).filter(Boolean).map(l => /^cairvio-line\.(.+)\.folder (.+)$/.exec(l)).filter(Boolean).map(m => ({ name: m[1], folder: m[2] }));
  for (const l of (quiet(top, 'for-each-ref', '--format=%(refname:lstrip=3)', `refs/remotes/origin/${HEAD}*`) ?? '').split('\n')) if (l && !kept.some(k => k.name === l) && mainOf(quiet(top, 'show', `origin/${l}:cairvio.json`)) === l) kept.push({ name: l, folder: null });
  return kept.filter(k => k.name !== quiet(top, 'branch', '--show-current')).map(k => {
    const mine = `refs/cairvio/lines/${k.name}`;
    // the folder on this computer has the newest work; what others pushed is read from origin as it was last fetched
    if (k.folder && existsSync(k.folder) && !same(k.folder, top)) quiet(top, 'fetch', '-q', '--no-tags', k.folder, `+refs/heads/${k.name}:${mine}`);
    const refs = [mine, `refs/remotes/origin/${k.name}`].filter(r => quiet(top, 'rev-parse', '--verify', '-q', r));
    return { ...k, folder: k.folder && existsSync(k.folder) ? k.folder : null, refs };
  });
}

const opens = subject => /^Open the line release-\S+$/.test(subject);
/** What is in `refs` and not in `here`: not the same commit, not the same change, and not one that says it was brought over. */
function lacking(top, refs, here) {
  if (!refs.length) return [];
  const brought = new Set([...(quiet(top, 'log', '--format=%B', here, '--not', ...refs) ?? '').matchAll(/\(cherry picked from commit ([0-9a-f]{40})\)/g)].map(m => m[1]));
  const rows = refs.flatMap(ref => (quiet(top, 'log', '--cherry-pick', '--right-only', '--no-merges', '--format=%H%x09%an%x09%s%x09%(trailers:key=x,valueonly)%x00%B%x01', `${here}...${ref}`) ?? '').split('\x01').map(x => x.trim()).filter(Boolean));
  const out = new Map();
  for (const row of rows) {
    const [head, body] = row.split('\0'), [hash, by, title] = head.split('\t');
    // one that came from here in the first place is no news either
    const from = [...body.matchAll(/\(cherry picked from commit ([0-9a-f]{40})\)/g)].map(m => m[1]);
    if (opens(title) || brought.has(hash) || from.some(h => quiet(top, 'merge-base', '--is-ancestor', h, here) !== null)) continue;
    out.set(hash, { hash, by, title });
  }
  return [...out.values()];
}

/** { on, line, others }: `line` when this folder is one, and for each other what it has that isn't here. */
export function linesOf(dir) {
  const top = home(dir), doc = existsSync(join(top, 'cairvio.json')) ? readFileSync(join(top, 'cairvio.json'), 'utf8') : '{}';
  const on = mainOf(doc) ?? (quiet(top, 'branch', '--show-current') || 'main'), line = on.startsWith(HEAD) && Boolean(mainOf(doc));
  return { on, line, others: others(top).map(o => ({ name: o.name, folder: o.folder, read: o.refs.length > 0, lacks: lacking(top, o.refs, on) })) };
}

/** One line for `cairvio status`, or null. On a line it says so; on main it names what a line has that main doesn't. */
export function lineSaid(dir) {
  const l = linesOf(dir);
  if (l.line) return `the line ${l.on}: only repairs of what is out there belong here`;
  const open = l.others.filter(o => o.lacks.length);
  return open.length ? `${open.map(o => `${o.lacks.length} ${o.lacks.length === 1 ? 'repair' : 'repairs'} of ${o.name}`).join(', ')} not on ${l.on} yet (cairvio line)` : null;
}

function show(l) {
  if (l.line) console.log(`This folder is the line ${l.on}. Only repairs of what is out there belong here.`);
  if (!l.others.length) return console.log(l.line ? 'The project it belongs to isn’t known on this computer.' : `No release line beside ${l.on}. Make one when a version is out and needs repairs: cairvio line --new 1.0`);
  for (const o of l.others) {
    console.log(`${o.name}${o.folder ? `: ${o.folder}` : `: no folder on this computer (cairvio line --open ${o.name.replace(HEAD, '')})`}`);
    if (!o.read) { console.log('  can’t be read from here'); continue; }
    if (!o.lacks.length) { console.log(`  everything in it is on ${l.on} too`); continue; }
    console.log(`  ${o.lacks.length} not on ${l.on}${l.line ? ' (that is usual: only bring what the version out there needs)' : ''}:`);
    for (const c of o.lacks.slice(0, 12)) console.log(`    ${c.hash.slice(0, 10)}  ${c.title}`);
    if (o.lacks.length > 12) console.log(`    and ${o.lacks.length - 12} more`);
  }
  if (l.others.some(o => o.lacks.length)) console.log('Bring one over, in a session folder: cairvio line --bring COMMIT');
}

const named = v => { const name = String(v ?? '').replace(/^release-/, ''); if (!/^\w[\w.-]{0,40}$/.test(name) || /\.\.|\.$|\.lock$/.test(name)) throw Error(`A line is named after its version, such as 1.0.\n${LINE_USAGE}`); return `${HEAD}${name}`; };

/** The folder of a line, made from the project's own on this computer. `ref`: where the branch is now. */
function folderFor(top, name, ref) {
  const dir = join(dirname(top), `${basename(top)}-${name}`), online = quiet(top, 'config', '--get', 'remote.origin.url');
  if (existsSync(dir)) throw Error(`There is a folder ${dir} already.`);
  const doc = JSON.parse(readFileSync(join(top, 'cairvio.json'), 'utf8')), board = boardFor(doc, top);
  const cloned = spawnSync('git', ['clone', '-q', '--no-checkout', top, dir], { encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
  if (cloned.status !== 0) throw Error(`Git couldn’t make the folder: ${cloned.stderr.trim().split('\n').at(-1)}`);
  // what is big stays where it is: files kept by LFS are read from the project's own store when the server doesn't have them yet
  if (online) { run(dir, 'remote', 'set-url', 'origin', online); quiet(dir, 'fetch', '-q', top, '+refs/remotes/origin/*:refs/remotes/origin/*'); }
  else run(dir, 'remote', 'remove', 'origin');
  run(dir, 'fetch', '-q', top, ref);
  return { dir, board, into: hash => { run(dir, 'checkout', '-q', '-B', name, hash ?? 'FETCH_HEAD'); } };
}

function settle(top, dir, name, board) {
  for (const key of ['user.name', 'user.email', 'cairvio.gitlab', 'core.autocrlf']) { const v = quiet(top, 'config', '--local', '--get', key); if (v) run(dir, 'config', key, v); }
  run(top, 'config', `cairvio-line.${name}.folder`, dir);
  run(dir, 'config', `cairvio-line.${quiet(top, 'branch', '--show-current') || 'main'}.folder`, top);
  // the cards are of the project, not of one version of it
  if (board.use) chooseBoard(dir, board.use, board.repo);
}

/** Makes a line, or opens one that a teammate made. */
function make(top, name, { from, runtimeRoot }) {
  if (linesOf(top).line) throw Error('This folder is a release line itself. Make a new one from the project’s own folder.');
  const file = join(top, 'cairvio.json');
  if (!existsSync(file)) throw Error('A release line needs a project with a cairvio.json. Run cairvio init first.');
  const online = quiet(top, 'rev-parse', '--verify', '-q', `refs/remotes/origin/${name}`), local = quiet(top, 'rev-parse', '--verify', '-q', `refs/heads/${name}`);
  if (from !== undefined && (online || local)) throw Error(`There is a branch ${name} already.${online ? ` Open it with: cairvio line --open ${name.replace(HEAD, '')}` : ''}`);
  if (from === undefined && !online) throw Error(`There is no line ${name} online, as far as this computer knows. Get the newest first (git fetch), or make it: cairvio line --new ${name.replace(HEAD, '')}`);
  const start = from === undefined ? online : quiet(top, 'rev-parse', '--verify', '-q', `${from}^{commit}`);
  if (!start) throw Error(`There is no commit “${from}”.`);
  if (from !== undefined) {
    const text = quiet(top, 'show', `${start}:cairvio.json`);
    if (!text) throw Error('Cairvio wasn’t in the project yet at that commit, so its checks can’t work there. Start from a later one.');
    if (spawnSync('git', ['var', 'GIT_COMMITTER_IDENT'], { cwd: top, windowsHide: true }).status !== 0) throw Error('Git doesn’t know your name yet. Set it once with “git config --global user.name” and “user.email”, then try again.');
  }
  // a commit is fetched by a name of its own, because git doesn't give out a bare one by default
  const ref = 'refs/cairvio/line-start';
  run(top, 'update-ref', ref, start);
  let made;
  try { made = folderFor(top, name, ref); made.into(); } finally { quiet(top, 'update-ref', '-d', ref); }
  const { dir, board } = made;
  settle(top, dir, name, board);
  if (from !== undefined) {
    const own = join(dir, 'cairvio.json'), doc = JSON.parse(readFileSync(own, 'utf8'));
    writeFileSync(own, `${JSON.stringify({ ...doc, git: { ...doc.git, main: name } }, null, 2)}\n`);
    run(dir, 'commit', '-q', '-m', `Open the line ${name}`, '--', 'cairvio.json');
  } else quiet(dir, 'branch', '-q', '--set-upstream-to', `origin/${name}`);
  const hook = join(resolve(top, run(top, 'rev-parse', '--git-common-dir')), 'hooks', 'pre-push');
  if (existsSync(hook)) {
    // its own guard before a push, written for the line
    writeFileSync(join(dir, '.git', 'hooks', 'pre-push'), readFileSync(hook, 'utf8'), { mode: 0o755 });
    guardAgain(dir, runtimeRoot);
  }
  return dir;
}

function bring(dir, commits) {
  const top = home(dir), on = linesOf(dir);
  const branch = quiet(dir, 'branch', '--show-current');
  if (!branch || branch === on.on || same(dir, top)) throw Error(`Bring it over in a session folder, so it is tried and checked like any work: cairvio work bring-over`);
  if (run(dir, 'status', '--porcelain')) throw Error('There is work here that isn’t saved. Save it first, so nothing gets mixed.');
  const known = new Map(on.others.flatMap(o => o.lacks.map(c => [c.hash, { ...c, of: o.name }])));
  const picked = commits.map(c => {
    const hits = [...known.values()].filter(k => /^[0-9a-f]{7,40}$/i.test(c) && k.hash.startsWith(c.toLowerCase()));
    if (hits.length !== 1) throw Error(`“${c}” is not one that is missing here. See cairvio line.`);
    return hits[0];
  });
  for (const c of picked) {
    const r = spawnSync('git', ['cherry-pick', '-x', c.hash], { cwd: dir, encoding: 'utf8', windowsHide: true, env: { ...process.env, GIT_EDITOR: 'true' } });
    if (r.status === 0) { console.log(`Brought over from ${c.of}: ${c.title}`); continue; }
    const files = (quiet(dir, 'diff', '--name-only', '--diff-filter=U') ?? '').split('\n').filter(Boolean);
    if (!files.length) { quiet(dir, 'cherry-pick', '--abort'); throw Error(`Git didn’t take “${c.title}”: ${(r.stderr || r.stdout).trim().split('\n').at(-1)}`); }
    throw Error(`“${c.title}” doesn’t fit here as it is: ${files.join(', ')} changed on both. Put both together in those files, then git add them and git cherry-pick --continue. Or leave it with git cherry-pick --abort.`);
  }
}

export async function runLine({ args, cwd, runtimeRoot }) {
  const [what, ...rest] = args;
  if (what === undefined || (what === '--json' && !rest.length)) { const l = linesOf(cwd); return what ? console.log(JSON.stringify(l, null, 2)) : show(l); }
  if (what === '--bring' && rest.length && !rest.some(r => r.startsWith('-'))) return bring(cwd, rest);
  if (what === '--open' && rest.length === 1) { const dir = make(home(cwd), named(rest[0]), { runtimeRoot }); return console.log(`The line is in ${dir}. Open that folder as a project of its own.`); }
  if (what === '--new' && (rest.length === 1 || (rest.length === 3 && rest[1] === '--from'))) {
    const name = named(rest[0]), top = home(cwd), dir = make(top, name, { from: rest[2] ?? 'HEAD', runtimeRoot });
    return console.log([`${name} stands beside ${linesOf(top).on} now, in ${dir}.`, 'Open that folder as a project of its own. Work there goes on the line, never on the main one.',
      'Its cards are those of the project. Files that git doesn’t keep, such as .env, are not in it.', 'Nobody else sees the line before it is pushed from that folder.'].join('\n'));
  }
  throw Error(`Usage: ${LINE_USAGE}`);
}
