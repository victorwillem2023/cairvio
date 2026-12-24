// The shared base of workflow/scripts/session.mjs: git and the folders, the ports, the main folder against origin (and catching up),
// the board, the packages, rebasing and the checks. session-extras.mjs and session.mjs build on it; it runs nothing by itself.
import '../tools/lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkPackages, checkShortcuts, describeMissing } from './packages.mjs';
import { dataCopyOf, stopMessage, stopSessionServer } from './session-stop.mjs'; import { SIGNOFFS } from '../tools/lib/signoff.mjs'; import { folderEnv } from '../tools/lib/folderenv.mjs'; import { MAIN, ORIGIN_MAIN } from '../tools/lib/branch.mjs';
import { ghRun } from '../tools/lib/gh.mjs'; import { changedSince, shipPassOf } from '../tools/lib/shippass.mjs';
import { readConfig } from '../tools/lib/config.mjs'; import { standalone, inMode } from '../tools/lib/standalone.mjs';

export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export const gitQuiet = (cwd, ...args) => { try { return git(cwd, ...args); } catch { return ''; } };

// Context is created at invocation (never at import time) so importing session-core never runs git in the distribution folder.
export let here, main, sessionCfg, PREFIX, FIRST_PORT, MAIN_PORT, SESSION_ENV, FLOW;
let activeCtx = null;

/** Creates a session context from an explicit Cairvio/standalone context or legacy script location. */
export function createSessionContext(ctx = standalone) {
  // fileURLToPath, not URL.pathname: the pathname keeps "~" and spaces encoded (C:\Users\RUNNER~1 became RUNNER%7E1)
  const worktree = ctx?.worktreeRoot ?? resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const mainDir = ctx?.mainWorktreeRoot ?? resolve(git(worktree, 'worktree', 'list', '--porcelain').split('\n')[0].replace(/^worktree /, '').trim());
  const projectRoot = ctx?.projectRoot ?? mainDir;
  let cfg = {};
  try { cfg = readConfig(projectRoot).session ?? {}; } catch { cfg = {}; }
  return {
    here: worktree, main: mainDir, projectRoot, sessionCfg: cfg,
    PREFIX: cfg.prefix ?? basename(mainDir), FIRST_PORT: cfg.firstPort ?? 8788, MAIN_PORT: cfg.mainPort ?? 8787,
    SESSION_ENV: cfg.env ?? {}, FLOW: cfg.flow === 'pr' ? 'pr' : 'direct',
    specDir: ctx?.specDir ?? 'workflow/specs', runtimeRoot: ctx?.runtimeRoot ?? null,
  };
}

/** Binds the active session context and updates live bindings for legacy session-*.mjs callers. */
export function setSessionContext(ctx) {
  activeCtx = ctx;
  ({ here, main, sessionCfg, PREFIX, FIRST_PORT, MAIN_PORT, SESSION_ENV, FLOW } = ctx);
  return ctx;
}

/** Returns the active session context, creating it lazily on first invocation. */
export function getSessionContext() {
  return activeCtx ?? setSessionContext(createSessionContext());
}

export const sameDir = (x, y) => resolve(x).toLowerCase() === resolve(y).toLowerCase();

/** The worktrees git lists, the main folder first: { dir, branch } (the porcelain form, one field per line: a path with a space stays whole). */
export const worktrees = (ctx = getSessionContext()) => git(ctx.main, 'worktree', 'list', '--porcelain').split(/\r?\n\r?\n/).filter((b) => b.trim()).map((block) => ({
  // (resolve: git prints a path with forward slashes on Windows too; every path the kit says or hands on is the system's own form)
  dir: resolve(/^worktree (.+)$/m.exec(block)?.[1]?.trim() ?? ''), branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1]?.trim(),
}));

/**
 * A session's folder: where git has its branch checked out, wherever that is (an orchestrator keeps its worktrees in a folder of
 * its own), else the place the kit makes one: ../<prefix>-<topic>, next to the main folder.
 */
export const folderOf = (topic, ctx = getSessionContext()) => worktrees(ctx).find((w) => w.branch === topic && !sameDir(w.dir, ctx.main))?.dir ?? join(dirname(ctx.main), `${ctx.PREFIX}-${topic}`);

export function usedPorts(ctx = getSessionContext()) {
  const ports = new Set();
  for (const line of git(ctx.main, 'worktree', 'list', '--porcelain').split('\n')) {
    if (!line.startsWith('worktree ')) continue;
    const env = join(line.slice(9), '.env');
    if (!existsSync(env)) continue;
    const m = /^PORT=(\d+)\s*$/m.exec(readFileSync(env, 'utf8'));
    if (m) ports.add(Number(m[1]));
  }
  return ports;
}

export const free = (port) => new Promise((ok) => {
  const s = createServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)));
  s.listen(port);
});

/** Whether the project has an address to push to. Without one it is on this computer only, and nothing waits to be pushed. */
export const hasOrigin = (ctx = getSessionContext()) => Boolean(gitQuiet(ctx.main, 'remote', 'get-url', 'origin'));

/** Fetch origin, then the main folder against origin/main: commits only it has (ahead), commits only origin has (behind), loose files.
 *  On an address nothing was pushed to yet, every commit is ahead. */
export function mainState(strict, ctx = getSessionContext()) {
  const m = ctx.main, online = hasOrigin(ctx);
  if (online) try { git(m, 'fetch', 'origin'); } catch (e) { if (strict) throw new Error(`Could not reach origin: ${e.stderr?.toString().trim() || e.message}`); }
  // a repo whose remote was added after git init has no origin/HEAD (a clone does), and tools that compare with the default
  // branch (Claude Code's security-review) stop without it: point it at origin/main, a local ref only
  if (!gitQuiet(m, 'rev-parse', '--verify', '--quiet', 'refs/remotes/origin/HEAD') && gitQuiet(m, 'rev-parse', '--verify', '--quiet', `refs/remotes/${ORIGIN_MAIN}`)) {
    gitQuiet(m, 'remote', 'set-head', 'origin', MAIN);
  }
  const log = (range) => git(m, 'log', '--format=%h %s', range).split('\n').filter(Boolean);
  const onMain = git(m, 'branch', '--show-current') === MAIN;
  const pushed = online && gitQuiet(m, 'rev-parse', '--verify', '--quiet', `refs/remotes/${ORIGIN_MAIN}`);
  // an online project that began with files of its own (a README made on the site): nothing of it can be brought in or replayed on
  const apart = Boolean(pushed) && !gitQuiet(m, 'merge-base', MAIN, ORIGIN_MAIN);
  return {
    online,
    apart,
    ahead: apart ? log(MAIN) : pushed ? log(`${ORIGIN_MAIN}..${MAIN}`) : online ? log(MAIN) : [],
    behind: pushed && !apart ? Number(git(m, 'rev-list', '--count', `${MAIN}..${ORIGIN_MAIN}`)) : 0,
    loose: !onMain ? [] : git(m, 'status', '--porcelain').split('\n').filter((l) => l && !/^\?\? node_modules\/?$/.test(l)),
  };
}

export const waiting = (n) => `${n} finished feature${n === 1 ? '' : 's'}`;

export const looseMessage = (loose) => `The main folder has uncommitted files:\n${loose.join('\n')}\nCommit them, move them to a session or ask the owner first.`;

/**
 * With pull requests nothing is pushed to main, so a setting or a doc that was saved on the local main waits there until the next pull
 * request takes it along. Until then it is put on top of what others landed. `taken`: the last commit of a pull request that
 * was merged just now, so what it had in it isn't put on top once more.
 */
function replayOwn(s, ctx, taken) {
  const m = ctx.main, tmp = join(dirname(m), `${ctx.PREFIX}-main-on-top`), not = taken ? [`^${taken}`] : [];
  if (existsSync(tmp)) throw new Error(`${tmp} is left from an attempt that was interrupted. Remove it (git worktree remove --force "${tmp}") and try again.`);
  const old = git(m, 'rev-parse', MAIN);
  // what someone settled in a merge of their own is in no other commit, and a replay would drop it
  const settled = git(m, 'rev-list', '--merges', `${ORIGIN_MAIN}..${MAIN}`, ...not).split('\n').find((c) => c && git(m, 'show', '--cc', '--format=', c));
  if (settled) throw new Error(`The local ${MAIN} has a merge with changes of its own (${git(m, 'log', '-1', '--format=%h %s', settled)}), and GitHub has newer work, so ${MAIN} was left as it is. In ${m}, run: git merge ${ORIGIN_MAIN}, settle what clashes, and try again.`);
  // main was put on top of others' work since: the same commits have other numbers in the pull request
  const had = new Set(taken ? git(m, 'cherry', taken, MAIN).split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2)) : []);
  // only what nobody has yet: others' commits, the ones the merged pull request had, and the same change under another number stay out
  const mine = git(m, 'rev-list', '--reverse', '--no-merges', '--right-only', '--cherry-pick', `${ORIGIN_MAIN}...${MAIN}`, ...not).split('\n').filter((c) => c && !had.has(c));
  git(m, 'worktree', 'add', '--detach', tmp, ORIGIN_MAIN);
  try {
    for (const c of mine) try { git(tmp, 'cherry-pick', c); } catch {
      // all of it is there already, by way of other commits
      if (!git(tmp, 'status', '--porcelain')) { gitQuiet(tmp, 'cherry-pick', '--skip'); continue; }
      gitQuiet(tmp, 'cherry-pick', '--abort');
      throw new Error(`What was saved on the local ${MAIN} (${mine.map((x) => git(m, 'log', '-1', '--format=%s', x)).join('; ')}) and what landed on GitHub change the same lines, so ${MAIN} was left as it is. If one of your pull requests was merged on GitHub, finish that session first (--merge <topic>). Otherwise ask the owner which one counts.`);
    }
    const now = git(tmp, 'rev-parse', 'HEAD');
    if (git(m, 'branch', '--show-current') === MAIN) git(m, 'reset', '--keep', now);
    else git(m, 'update-ref', `refs/heads/${MAIN}`, now, old);
  } finally {
    gitQuiet(m, 'worktree', 'remove', '--force', tmp);
    rmSync(tmp, { recursive: true, force: true });
    gitQuiet(m, 'worktree', 'prune');
  }
  const left = Number(git(m, 'rev-list', '--count', `${ORIGIN_MAIN}..${MAIN}`));
  console.log(`main is up to date with GitHub.${left ? ` ${left} commit${left === 1 ? '' : 's'} saved here go${left === 1 ? 'es' : ''} along with the next pull request.` : ''}`);
}

/** A main that is only behind origin is moved forward; one with unpushed features of its own AND new origin commits needs --push (which replays them). */
export function catchUp(s, ctx = getSessionContext(), taken = null) {
  const m = ctx.main;
  if (s.behind && s.ahead.length) {
    if (ctx.FLOW === 'pr') return replayOwn(s, ctx, taken);
    const cmd = ctx.runtimeRoot ? 'cairvio session --push' : 'node workflow/scripts/session.mjs --push';
    throw new Error(`main has ${waiting(s.ahead.length)} that ${s.ahead.length === 1 ? 'is' : 'are'} not pushed (${s.ahead.map((c) => c.slice(c.indexOf(' ') + 1)).join('; ')}) and origin/main has ${s.behind} new commit${s.behind === 1 ? '' : 's'}. Run: ${cmd} (it replays yours on top).`);
  }
  if (!s.behind) return;
  if (git(m, 'branch', '--show-current') === MAIN) git(m, 'merge', '--ff-only', ORIGIN_MAIN);
  else git(m, 'fetch', 'origin', `${MAIN}:${MAIN}`);
  console.log(`main was ${s.behind} commit${s.behind === 1 ? '' : 's'} behind origin/main and is up to date now.`);
}

/** gh with an argument list and no shell, for the board library (the kit's one runner: workflow/tools/lib/gh.mjs). */
export { ghRun };

/** Runs fn(lib, boardConfig, ghRun); any failure is one warning line, because the board never blocks a start or a finish. */
export async function onBoard(what, fn, ctx = getSessionContext()) {
  try {
    const lib = await import('../tools/lib/board.mjs');
    const board = readConfig(ctx.projectRoot).board;
    if (!board) throw new Error(inMode`workflow/config/board.json has no "board" block.`);
    fn(lib, board, ghRun);
  } catch (e) {
    console.log(`Board warning: ${(e.message ?? String(e)).split('\n')[0]} ${what} by hand on the board.`);
  }
}

/** The session's cards, kept with its branch: "42", or "12,14" when cards that belong together are built as one. */
export const cardOf = (topic, ctx = getSessionContext()) => gitQuiet(ctx.main, 'config', '--get', `branch.${topic}.card`);

export const eachCard = (cards) => String(cards ?? '').split(',').filter(Boolean);

export const moveAndSay = async (cards, column, text) => {
  for (const card of eachCard(cards)) {
    await onBoard(`Move card #${card} to "${column}"`, (lib, board, run) => {
      lib.moveCard(board, run, Number(card), column);
      lib.commentCard(board, run, Number(card), text);
    });
  }
};

/** A card that is only partly done stays in "In progress" (moved there only when it is somewhere else) and the comment says what is left. */
export const sayPartial = async (cards, text) => {
  for (const card of eachCard(cards)) {
    await onBoard(`Keep card #${card} in "In progress"`, (lib, board, run) => {
      if (lib.readCard(board, run, Number(card)).column !== 'In progress') lib.moveCard(board, run, Number(card), 'In progress');
      lib.commentCard(board, run, Number(card), text);
    });
  }
};

export const isAncestor = (dir, a, b) => { try { git(dir, 'merge-base', '--is-ancestor', a, b); return true; } catch { return false; } };

/** Uncommitted work in a session's folder (the node_modules link is ours: an older project's .gitignore says "node_modules/", which matches a folder, not a link). */
export const looseWork = (dir) => git(dir, 'status', '--porcelain').split('\n').some((l) => l && !/^\?\? node_modules\/?$/.test(l));
/** Those files by name, for git add (untrimmed: the status columns come first; a rename's new name; -z leaves names unquoted). */
const looseRows = (dir) => execFileSync('git', ['status', '--porcelain', '-z'], { cwd: dir, encoding: 'utf8' }).split('\0')
  .filter((l) => l.length > 3 && /^[ MADRCU?!]{2} /.test(l) && !/^node_modules\/?$/.test(l.slice(3)));
export const looseFiles = (dir) => looseRows(dir).map((l) => l.slice(3));
/** Stages the loose work by name; a file taken out with git rm is staged already, and naming it stops git add ("pathspec did not match"). */
export const stageLoose = (dir) => { const f = looseRows(dir).filter((l) => !l.startsWith('D ')).map((l) => l.slice(3)); if (f.length) git(dir, 'add', '-A', '--', ...f); };

/** Stops the session's dev server (the one --serve recorded, and whatever listens on its port) and takes away the copy of the data --serve --copy-data made for it. */
export const stopServer = (dir, ctx = getSessionContext()) => {
  const said = stopMessage(stopSessionServer(dir, { mainPort: ctx.MAIN_PORT, firstPort: ctx.FIRST_PORT })); if (said) console.log(said);
  try { rmSync(dataCopyOf(dir), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still held: the temp folder is cleared by the system */ }
};

/** The first word of a checkpoint commit's subject: work saved by --on or --catch-up on the session's own branch, never a feature's subject (--finish squashes it away). */
export const CHECKPOINT = 'checkpoint:';

/** The environment a folder's commands start with: the folder's .env decides, never a name left set in the shell (lib/folderenv.mjs). */
export { folderEnv };

/** The file map is written by a script (`map` in package.json); its path comes from the config. */
export const mapScript = (dir) => existsSync(join(dir, 'package.json')) && Boolean(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts?.map);

/** The app map's request rows, written from the request pages by their own script (the map module), when the project has it. */
const REQUESTS = { script: 'docs/flow/build-requests.mjs', out: 'docs/flow/requests.js' };
const hasRequests = (dir) => existsSync(join(dir, REQUESTS.script));

/**
 * Every whole page a script writes: `npm run map`'s file map, docs index and infra map (the generated blocks inside hand-written
 * docs are not whole pages), and the app map's request rows (docs/flow/requests.js, from the request pages).
 */
export function mapPages(dir) {
  let map = {};
  try { map = readConfig(dir).map ?? {}; } catch { /* the defaults */ }
  return [...(map.out === false ? [] : [map.out ?? 'docs/MAP.md']), 'docs/README.md', map.infraOut ?? 'docs/run/INFRA-MAP.md', ...(hasRequests(dir) ? [REQUESTS.out] : [])];
}

/**
 * The main folder's packages as package-lock.json lists them (workflow/scripts/packages.mjs): every session uses them through its link, so a
 * card that added a package and landed on main would leave the others without it. What is missing is installed, or said.
 */
export function ensurePackages(when, ctx = getSessionContext()) {
  const m = ctx.main;
  const missing = checkPackages(m);
  if (!missing.length) return;
  console.log(`${describeMissing(missing)} ${when}: installing them in the main folder (npm install)...`);
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
  const ok = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: m, stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
  const left = checkPackages(m);
  if (!ok || left.length) console.log(`Still not as the lock lists them${left.length ? `: ${describeMissing(left)}` : ''}. Run npm install in ${m} and read what it says.`);
}

/** After a session folder is removed: the main folder's command shortcuts (node_modules/.bin) are all there, or npm rebuild puts them back. */
export function ensureShortcuts(ctx = getSessionContext()) {
  const m = ctx.main;
  const gone = checkShortcuts(m);
  if (!gone.length) return;
  console.log(`The main folder's node_modules/.bin lost ${gone.length} command${gone.length === 1 ? '' : 's'} (${gone.slice(0, 4).map((g) => g.bin).join(', ')}${gone.length > 4 ? ', ...' : ''}): putting them back (npm rebuild)...`);
  // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
  spawnSync('npm', ['rebuild'], { cwd: m, stdio: 'ignore', shell: process.platform === 'win32' });
  const left = checkShortcuts(m);
  console.log(left.length ? `Still missing: ${left.map((g) => g.bin).join(', ')}. Run npm rebuild in ${m} and read what it says.` : 'They are back.');
}

// a shell only on Windows, where npm is a .cmd file; the arguments are fixed script names, never outside input
// nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true
export const npmRun = (dir, step, quiet) => spawnSync('npm', ['run', step], { cwd: dir, env: folderEnv(dir), stdio: quiet ? 'ignore' : 'inherit', shell: process.platform === 'win32' }).status === 0;

/** Files where a clash is never a choice: both sides only added rows (each sign-off is a row of its own), so both are kept. */
const ROWS = [SIGNOFFS];

/** The files git holds in conflict in `dir`, each with git's two letters (UU and AA: both sides changed the text; a D: one side deleted it). */
export const conflictsIn = (dir) => execFileSync('git', ['status', '--porcelain', '-z'], { cwd: dir, encoding: 'utf8' }).split('\0')
  .filter((l) => /^(DD|AU|UD|UA|DU|AA|UU) /.test(l)).map((l) => ({ code: l.slice(0, 2), file: l.slice(3) }));

/** A clash's files by who settles them: `pages` the map writes again, `rows` keep both sides, `rest` is a person's or the builder's choice. */
export function splitConflicts(dir, files, map = true) {
  const pages = map && mapScript(dir) ? mapPages(dir) : [];
  return { pages: files.filter((f) => pages.includes(f)), rows: files.filter((f) => ROWS.includes(f) && !pages.includes(f)), rest: files.filter((f) => !pages.includes(f) && !ROWS.includes(f)) };
}

/** Settles a clash in a file of rows: the lines of both sides, staged (git merge-file --union on the three versions git holds). */
export function keepBoth(dir, f) {
  const tmp = mkdtempSync(join(tmpdir(), 'kit-rows-'));
  try {
    const part = (n) => {
      let text = '';
      try { text = execFileSync('git', ['show', `:${n}:${f}`], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { /* that side has no such file */ }
      writeFileSync(join(tmp, String(n)), text);
      return join(tmp, String(n));
    };
    const [base, ours, theirs] = [1, 2, 3].map(part);
    try { execFileSync('git', ['merge-file', '--union', ours, base, theirs], { cwd: dir, stdio: 'ignore' }); } catch { /* its exit code counts clashes; with --union there are none left */ }
    copyFileSync(ours, join(dir, f));
    git(dir, 'add', '--', f);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/**
 * Rebases the checked-out branch of `dir` on `upstream`. A conflict only in what a script writes is settled here: the pages the
 * map writes (file map, docs index, infra map) are written again, the sign-off rows of both sides are kept. Any other stops it,
 * with the rebase put back; `hint` then says what to do instead of a rebase by hand.
 */
export function rebaseOn(dir, upstream, what, { mapConflicts, from, hint }) {
  const env = { ...process.env, GIT_EDITOR: 'true' };
  const step = (...args) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  // with `from`: only the commits after it move (a stacked session leaves its base's old commits behind)
  const how = from ? ['--onto', upstream, from] : [upstream];
  try { step('rebase', ...how); return; } catch { /* a conflict, or something else: look at it */ }
  for (let i = 0; i < 100; i++) { // bounded: one round per commit that conflicts
    const files = gitQuiet(dir, 'diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
    const clash = splitConflicts(dir, files, mapConflicts);
    if (!files.length || clash.rest.length) {
      const commit = gitQuiet(dir, 'log', '-1', '--format=%s', 'REBASE_HEAD');
      try { step('rebase', '--abort'); } catch { /* nothing to abort */ }
      throw new Error(`${what} hit a conflict${commit ? ` in "${commit}"` : ''}${files.length ? ` (${(clash.rest.length ? clash.rest : files).join(', ')})` : ''}. Nothing was changed. ${hint ?? `Resolve it in ${dir} (git rebase ${how.join(' ')}), then run it again.`}`);
    }
    for (const f of clash.rows) keepBoth(dir, f);
    if (clash.pages.length && stageMap(dir, clash.pages) < 0) {
      try { step('rebase', '--abort'); } catch { /* nothing to abort */ }
      throw new Error(`${what} hit a conflict in ${REQUESTS.out}, and the merged request pages do not read (node ${REQUESTS.script} says why). Nothing was changed. ${hint ?? 'Fix the request pages where they are (in the session, or on main for what is on main) until it runs, then run this again.'}`);
    }
    try { step('rebase', '--continue'); return; } catch { /* the next commit conflicts too */ }
  }
  try { step('rebase', '--abort'); } catch { /* nothing to abort */ }
  throw new Error(`${what} did not come to an end. Nothing was changed.`);
}

/**
 * Writes the map and stages whatever it changed: the file map, and also the docs index, the infra map and the generated blocks
 * in the docs. Only run where everything else is committed or staged (finish refuses loose work), so every change is the map's;
 * one left out would stop a rebase from going on, or the folder from being removed. Returns how many files it staged.
 */
/**
 * Writes the pages a script writes again: `npm run map`, and the request rows from their pages when they are among `clashed`
 * (only then: otherwise the gate's own check keeps them up to date). False when the request rows could not be written (a
 * request page that does not read): their clash is then not settled, never committed.
 */
export function writePages(dir, clashed = []) {
  npmRun(dir, 'map', true);
  return !hasRequests(dir) || !clashed.includes(REQUESTS.out) || spawnSync(process.execPath, [REQUESTS.script], { cwd: dir, stdio: 'ignore' }).status === 0;
}
export const pagesFailed = `${REQUESTS.out} could not be written again from the request pages (node ${REQUESTS.script} says why): settle the request pages, then run it again`;

/** Writes the pages and stages what changed: how many files, or -1 when a clashed page could not be written (nothing staged). */
function stageMap(dir, clashed = []) {
  if (!writePages(dir, clashed)) return -1;
  // (the session's node_modules is a link to the main folder's, which git may list as new: never committed)
  const changed = [...gitQuiet(dir, 'diff', '--name-only').split('\n'), ...gitQuiet(dir, 'ls-files', '--others', '--exclude-standard').split('\n')]
    .filter((f) => f && !/^node_modules\/?$/.test(f));
  if (changed.length) git(dir, 'add', '-A', '--', ...new Set(changed));
  return changed.length;
}

/** After a rebase the map is made again and what it changed goes into the last commit (so the feature stays one commit). */
export function remakeMap(dir) {
  if (mapScript(dir) && stageMap(dir) > 0) git(dir, 'commit', '-q', '--amend', '--no-edit');
}

/**
 * A new session folder gets TypeScript's notes from the main folder's last typecheck (--incremental): its first typecheck starts
 * warm (about 40 s less in a real project); tsc checks them against the files, so a stale one only costs its time.
 */
export function warmTypecheck(dir, ctx = getSessionContext()) {
  const m = ctx.main;
  for (const f of readdirSync(m).filter((n) => n.endsWith('.tsbuildinfo'))) { try { copyFileSync(join(m, f), join(dir, f)); } catch { /* a cold start */ } }
}

/** typecheck and test of the project in `dir`, if it has them. */
export function runChecks(dir, again, since, ctx = getSessionContext()) {
  // after a rebase: /ship's gate:ship ran what the phase asks already, so only what the rebase can have broken runs again, the quick gate
  // on the feature's files and what came in under it (since = where it sat before); GitHub's gate runs the whole suite after the push
  if (since && ctx.runtimeRoot) {
    console.log(`the quick gate on what changed since ${since.slice(0, 7)} (the whole suite ran at /ship) …`);
    const r = spawnSync(process.execPath, [join(ctx.runtimeRoot, 'bin/cairvio.mjs'), '--project', dir, 'gate', '--base', since], { cwd: dir, env: folderEnv(dir), stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`The quick gate fails after the rebase. Fix it in ${dir} and run ${again} again. Nothing was pushed.`);
    return;
  }
  const gate = join(dir, 'workflow', 'tools', 'gate.mjs');
  if (since && existsSync(gate)) {
    console.log(`the quick gate on what changed since ${since.slice(0, 7)} (the whole suite ran at /ship) …`);
    const r = spawnSync(process.execPath, [gate, '--base', since], { cwd: dir, env: folderEnv(dir), stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`The quick gate fails after the rebase. Fix it in ${dir} and run ${again} again. Nothing was pushed.`);
    return;
  }
  const scripts = existsSync(join(dir, 'package.json')) ? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts ?? {} : {};
  for (const step of ['typecheck', 'test']) {
    if (!scripts[step]) continue;
    console.log(`npm run ${step} …`);
    if (!npmRun(dir, step, false)) throw new Error(`npm run ${step} failed. Fix it in ${dir} and run ${again} again. Nothing was pushed.`);
  }
}

/**
 * The checks after the squash, rebase and map: none when gate:ship passed on exactly these files (lib/shippass.mjs), the quick
 * gate on what differs from them when it passed on others (what the rebase brought in), else the quick gate on the feature.
 */
export function finishChecks(dir, base) {
  const passed = shipPassOf(dir);
  if (!passed) return runChecks(dir, '--finish', base);
  const pages = mapPages(dir);
  const differ = changedSince(dir, passed).filter((f) => !pages.includes(f));
  if (!differ.length) return console.log('gate:ship passed on exactly these files: not checked again.');
  console.log(`gate:ship passed; ${differ.length} file${differ.length === 1 ? '' : 's'} changed since (the rebase), so those are checked:`);
  runChecks(dir, '--finish', passed);
}

/** A topic's files in a folder's specs dir (its spec, its try command): ignored by git, so they are moved by hand here. */
const specFilesOf = (dir, topic, specDir) => { const d = join(dir, specDir); return existsSync(d) ? readdirSync(d).filter((f) => f.startsWith(`${topic}.`)).map((f) => join(d, f)) : []; };
/** A new session folder gets the spec waiting in the main folder (git does not carry it: specs dir is ignored). */
export function bringSpec(dir, topic, ctx = getSessionContext()) {
  const spec = join(ctx.main, ctx.specDir, `${topic}.md`);
  if (!existsSync(spec)) return;
  mkdirSync(join(dir, ctx.specDir), { recursive: true });
  copyFileSync(spec, join(dir, ctx.specDir, `${topic}.md`));
}
/** A finished topic's spec and try command go, in each folder given: the feature's commit says what was built. */
export const dropSpecs = (topic, dirs, ctx = getSessionContext()) => { for (const d of dirs) for (const f of specFilesOf(d, topic, ctx.specDir)) rmSync(f, { force: true }); };

/** gh that must work: its output, or an error with the first line it printed. */
export function gh(...args) {
  const r = ghRun(args);
  if (r.error || r.status !== 0) throw new Error(`gh ${args.slice(0, 2).join(' ')} failed: ${(r.stderr || r.stdout || r.error?.message || '').trim().split('\n')[0]}`);
  return r.stdout.trim();
}
