import { appendFileSync, closeSync, existsSync, fsyncSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pointsTo, real } from './bin';
import { git, mainOf } from './changes';
import { lastLine } from './starting';

type Cairvio = (cwd: string, args: string[]) => Promise<string>;
const PIN = 'cairvio.json', GLUE = '.cairvio/glue.json';
/** Cairvio's own settings about a project. What the person writes there, like specs, stands in folders and stays. */
const SETTINGS = /^\.cairvio\/[^/]+\.json$/;

const lines = (out: string) => out.split('\0').filter(Boolean);
const literal = (paths: string[]) => ['--', ...paths.map((p) => `:(top,literal)${p}`)];
const managed = (glue: string): string[] => {
  try { return ((JSON.parse(glue) as { managed?: { path?: unknown }[] }).managed ?? []).flatMap((m) => (typeof m.path === 'string' ? [m.path] : [])); } catch { return []; }
};
/** Taking over is a few small files, but a virus scanner or a slow disk can hold each one. Cutting git off is what does the harm. */
const LONG = 600_000;
/** All files that change, as they were and as they will be, kept in .git from before the first one changes. As long as it is there, the project can be halfway. `made`: the commit that git takes over, on `branch`. Empty: nothing in git changes. */
interface Begun { at: number; made: string; branch: string; files: { path: string; /** What git had of it when this began. Null: git doesn't have it. */ blob: string | null; mode: number; /** Null: the person shows only a part of the project in the folder, and not this. */ was: string | null; now: string | null }[] }

const gitPath = async (project: string, name: string) => resolve(project, (await git(project, ['rev-parse', '--git-path', name])).trim());
const reads = (file: string) => (existsSync(file) ? readFileSync(file) : null);
/** Without asking git: a project it can't read must still come out of the bin. */
const stateOf = (project: string) => join(pointsTo(project) ?? join(project, '.git'), 'cairvio-off.json');
/** Whole or not at all, and on the disk itself, so a power cut can't leave the start of it or nothing. */
function put(to: string, what: string | Buffer, mode?: number) {
  // a link stays a link
  const file = existsSync(to) ? realpathSync.native(to) : to;
  const f = openSync(`${file}.cairvio-new`, 'w', mode);
  try { writeFileSync(f, what); fsyncSync(f); } finally { closeSync(f); }
  renameSync(`${file}.cairvio-new`, file);
}
/** What git wrote can still be on its way to the disk. */
function settle(file: string) { try { const f = openSync(file, 'r+'); try { fsyncSync(f); } finally { closeSync(f); } } catch { /* a file that can only be read */ } }
/** Without its own .git, git answers for a project around this one. */
const isOwn = async (project: string) => real((await git(project, ['rev-parse', '--show-toplevel'])).trim()) === real(project);

/** Git leaves its locks behind when it is killed, and then refuses everything. While it takes files over, the one of the index is empty; with something in it, it can be a commit the person is writing the words of. The others are only ever there for a moment. */
async function unlock(project: string, { at, branch }: Pick<Begun, 'at' | 'branch'>) {
  for (const name of ['index', 'HEAD', 'ORIG_HEAD', ...(branch ? [branch] : [])]) {
    const lock = await gitPath(project, `${name}.lock`), s = statSync(lock, { throwIfNoEntry: false });
    if (!s) continue;
    if (Date.now() - s.mtimeMs < 60_000) throw Error('Git was cut off in this project a moment ago, or is still busy there. Try again in a minute, and don’t commit anything in it before that.');
    if ((name === 'index' && s.size) || s.mtimeMs < at - 2000) throw Error(`Git was cut off in this project, or another program still uses it there. If nothing does, delete ${lock} and try again. Don’t commit anything in it before that.`);
    // Windows doesn't delete what a program still has open
    await rm(lock, { force: true }).catch(() => { throw Error('Git is still busy in this project. Try again when it is done.'); });
  }
}

/** Whether the project stands on that commit, or on one after it. */
const isOn = (project: string, made: string) => git(project, ['merge-base', '--is-ancestor', made, 'HEAD']).then(() => true, (e: { code?: unknown }) => { if (typeof e.code === 'number') return false; throw e; });

const headOf = (project: string) => git(project, ['symbolic-ref', '-q', 'HEAD']).then((s) => s.trim(), () => '');
/** What a commit has of each file. */
const blobsOf = async (project: string, commit: string) => new Map(lines(await git(project, ['ls-tree', '-r', '-z', commit])).map((l) => { const [about, path] = l.split('\t', 2) as [string, string]; return [path, about.split(' ')[2]!] as const; }));
const isSparse = async (project: string) => (await git(project, ['config', '--type=bool', 'core.sparseCheckout']).catch(() => '')).trim() === 'true';

/** Every path that is Cairvio's in the last commit. */
async function pathsOf(project: string): Promise<{ all: string[]; settings: string[] }> {
  const settings = lines(await git(project, ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', '.cairvio/'])).filter((f) => SETTINGS.test(f) && f !== GLUE);
  const glue = await git(project, ['show', `HEAD:${GLUE}`]).catch(() => (existsSync(join(project, GLUE)) ? readFileSync(join(project, GLUE), 'utf8') : ''));
  return { all: [...new Set([...managed(glue), ...settings, GLUE, PIN])], settings };
}

function begunIn(file: string): Begun | null {
  try {
    const b = JSON.parse(readFileSync(file, 'utf8')) as Begun, text = (t: unknown) => typeof t === 'string', may = (t: unknown) => t === null || text(t);
    return typeof b.at === 'number' && text(b.made) && text(b.branch) && Array.isArray(b.files) && b.files.every((f) => text(f.path) && typeof f.mode === 'number' && may(f.blob) && may(f.was) && may(f.now)) ? b : null;
  } catch { return null; }
}

/** What was kept can't be read. Only files that are gone and that git still has come back; what is there can be the person's. */
async function guess(project: string, file: string) {
  await unlock(project, { at: statSync(file).mtimeMs, branch: await headOf(project) });
  const inHead = await blobsOf(project, 'HEAD'), hidden = new Set(lines(await git(project, ['ls-files', '-t', '-z'])).filter((l) => l.startsWith('S ')).map((l) => l.slice(2))), stuck: string[] = [];
  if (inHead.has(PIN)) for (const path of (await pathsOf(project)).all) if (inHead.has(path) && !hidden.has(path) && !existsSync(join(project, path))) await git(project, ['checkout', 'HEAD', ...literal([path])], {}, LONG).catch(() => stuck.push(path));
  if (stuck.length) throw Error(notBack(stuck));
  renameSync(file, `${file}.bad`);
}
const notBack = (stuck: string[]) => `Cairvio was cut off while it took its files out, and couldn’t put these back yet: ${stuck.join(', ')}. Something can still be open there: close that and try again. Don’t commit anything in it before that.`;

/**
 * Puts a project right after a try that was cut off, also by the computer. Git takes over file by file, so what it did by then goes back.
 * When it was done, what it couldn't delete goes too. What the person wrote or committed meanwhile stays. Says whether there was something to do.
 */
export async function repair(project: string): Promise<boolean> {
  const file = stateOf(project);
  if (!existsSync(file)) return false;
  if (!await isOwn(project)) throw Error('Git doesn’t know this folder as a project of its own anymore, so Cairvio couldn’t put it right.');
  const begun = begunIn(file);
  if (!begun) { await guess(project, file); return true; }
  // when it was done, or when that branch is gone, there is nothing to go back to
  if (await headOf(project) !== begun.branch && !(begun.made && await isOn(project, begun.made)) && await git(project, ['rev-parse', '--verify', '-q', begun.branch]).then(() => true, () => false)) throw Error(`Cairvio was cut off here while the folder stood on “${begun.branch.replace(/^refs\/heads\//, '')}”. Switch back to that and try again.`);
  await unlock(project, begun);
  // git can write another line ending than was in the file
  const plain = (b: Buffer) => b.toString('latin1').replace(/\r/g, ''), same = (a: Buffer | null, b: Buffer | null) => a === b || Boolean(a && b && plain(a) === plain(b));
  const all = begun.files.map((f) => ({ ...f, full: join(project, f.path), was: f.was === null ? null : Buffer.from(f.was, 'base64'), now: f.now === null ? null : Buffer.from(f.now, 'base64') }));
  const inHead = await blobsOf(project, 'HEAD');
  // the person can have committed since, or made that commit again on top of newer work: then its own number says nothing
  const done = !begun.made ? all.every((f) => same(reads(f.full), f.now)) : all.some((f) => f.blob && f.path === PIN) ? !inHead.has(PIN) : await isOn(project, begun.made);
  const stuck: string[] = [], back: string[] = [];
  for (const { path, full, blob, mode, was, now } of all) {
    const here = reads(full);
    try {
      if (done) {
        const lost = here && !plain(here).replace(/\0+$/, '');
        if (!now) { if (here && !inHead.has(path) && (lost || same(here, was))) await rm(full, { force: true, maxRetries: 5 }); }
        else if (here && (same(here, was) || (lost && now.length))) put(full, now, mode);
        else if (here) settle(full);
        continue;
      }
      // the person committed another one since, or took it out
      if (blob && inHead.get(path) !== blob) continue;
      if (was && (!here || !here.length || (now && plain(now).startsWith(plain(here).replace(/\0+$/, ''))))) { mkdirSync(dirname(full), { recursive: true }); put(full, was, mode); } else if (was && !same(here, was)) continue;
      if (blob) back.push(path);
    } catch { stuck.push(path); }
  }
  if (stuck.length) throw Error(done ? `Cairvio is out of it, but your computer didn’t let go of ${stuck.join(', ')} yet. Something can still be open there: close that and try again.`
    : notBack(stuck));
  if (back.length) await git(project, ['reset', '-q', 'HEAD', ...literal(back)]);
  const hidden = !await isSparse(project) ? [] : all.filter((f) => f.was === null && !existsSync(f.full) && back.includes(f.path)).map((f) => f.path);
  if (hidden.length) await git(project, ['update-index', '--skip-worktree', '--', ...hidden]);
  await rm(file, { force: true });
  return true;
}

/** The folder apart of a try that was cut off. */
async function tidy(project: string) {
  for (const [, at] of (await git(project, ['worktree', 'list', '--porcelain'])).matchAll(/^worktree (.+)$/gm)) {
    if (basename(at!) !== 'work' || !basename(dirname(at!)).startsWith('cairvio-unlink-')) continue;
    await git(project, ['worktree', 'remove', '--force', '--force', at!]).catch(() => undefined);
    await rm(dirname(at!), { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Cairvio's lines in .gitignore kept these out of git. The person's plans are still there, and shouldn't come along with their next commit. */
async function hide(project: string) {
  const mine = ['.cairvio/specs/', '.cairvio/cache/'].filter((f) => existsSync(join(project, f)));
  if (!mine.length) return;
  const file = await gitPath(project, 'info/exclude');
  const was = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const add = mine.filter((f) => !was.split(/\r?\n/).includes(f));
  if (!add.length) return;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${was && !was.endsWith('\n') ? '\n' : ''}${add.join('\n')}\n`);
}

/**
 * Takes Cairvio's own files out of a project, with one commit on the branch its sessions start from, on this computer. Without the commit the
 * stop points would hold every agent there, because a project that lost its cairvio.json looks tampered with. The commit is made in a folder
 * apart, and the project takes it over as the last step. When something goes wrong everything goes back, and a try that was cut off is
 * put right by the next one. What the person changed in Cairvio's part of a file stays, its settings stay in git's history, and nothing is pushed.
 */
export async function unlink(cairvio: Cairvio, project: string): Promise<void> {
  await repair(project);
  const pinned = existsSync(join(project, PIN));
  const begun = await git(project, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, (e: { code?: unknown }) => { if (e.code === 1 || !pinned) return false; throw e; });
  if (!begun) { if (pinned) await cairvio(project, ['eject']); return; }
  if (!await isOwn(project)) {
    if (pinned) throw Error('Its folder has no git of its own anymore and stands in another project, so Cairvio’s files are still in it.');
    return;
  }
  await tidy(project);
  const tracked = async (paths: string[]) => lines(await git(project, ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', ...paths]));
  if (!pinned && !(await tracked([PIN])).length) return;
  const main = (await mainOf(project)).replace(/^refs\/(?:heads|remotes\/origin)\//, '');
  const here = await headOf(project);
  if (!here || (main !== 'HEAD' && here !== `refs/heads/${main}`)) throw Error(`Its folder doesn’t stand on ${main === 'HEAD' ? 'a branch' : `“${main}”`} now, so Cairvio’s files are still in it. Switch to ${main === 'HEAD' ? 'one' : `“${main}”`} and it goes on.`);
  const behind = Number(await git(project, ['rev-list', '--count', 'HEAD..@{upstream}']).catch(() => '0'));
  if (behind) throw Error('There is newer work online that this folder doesn’t have yet, so Cairvio’s files are still in it. Pull that first and it goes on.');
  const { all, settings } = await pathsOf(project);
  if (!existsSync(join(project, GLUE)) && !(await tracked([GLUE])).length) {
    const lost = (await git(project, ['log', '-1', '--format=%H', 'HEAD', '--', GLUE])).trim();
    if (lost) throw Error(`Cairvio’s files are still in it, because its list of them was deleted. This brings that back: git checkout ${lost.slice(0, 12)}^ -- ${GLUE}. Commit it and it goes on.`);
  }
  const inGit = await tracked(all);
  const changed = lines(await git(project, ['status', '--porcelain', '--untracked-files=no', '--no-renames', '-z', ...literal(all)]));
  if (changed.length) throw Error(`Cairvio’s files are still in it, because these have changes that aren’t committed: ${changed.map((l) => l.slice(3)).join(', ')}. Commit them and it goes on.`);
  // git doesn't have these, for example because the project leaves .claude out
  const loose = all.filter((f) => !inGit.includes(f) && existsSync(join(project, f))).map((path) => ({ path, was: readFileSync(join(project, path)) }));

  const apart = mkdtempSync(join(tmpdir(), 'cairvio-unlink-')), at = join(apart, 'work');
  // hooks of the project check its code, and there is none in the folder apart
  const quiet = (cwd: string, args: string[]) => git(cwd, ['-c', `core.hooksPath=${join(apart, 'none')}`, ...args]);
  const inside = (args: string[]) => quiet(at, ['-c', 'core.sparseCheckout=false', ...args]);
  try {
    await quiet(project, ['-c', 'core.sparseCheckout=false', 'worktree', 'add', '--detach', '--no-checkout', at, 'HEAD']);
    await inside(['read-tree', 'HEAD']);
    if (inGit.length) await inside(['checkout-index', '-f', '--', ...inGit]);
    for (const { path, was } of loose) { mkdirSync(dirname(join(at, path)), { recursive: true }); writeFileSync(join(at, path), was); }
    const { retained = [] } = JSON.parse(await cairvio(at, ['eject', '--json'])) as { retained?: string[] };
    for (const f of settings) await rm(join(at, f), { force: true });
    if (inGit.length) await inside(['-c', 'core.fsync=all', 'add', '-u', ...literal(inGit)]);
    let made = '';
    if ((await inside(['diff', '--cached', '--name-only'])).trim()) {
      // nobody is there to type the password of a signature
      await inside(['-c', 'core.fsync=all', 'commit', '--no-gpg-sign', '-m', 'Switch Cairvio off', ...(retained.length ? ['-m', `Still there, because they were changed by hand:\n${retained.map((k) => `- ${k}`).join('\n')}`] : [])]);
      made = (await git(at, ['rev-parse', 'HEAD'])).trim();
    }
    await hide(project);
    if (statSync(await gitPath(project, 'index.lock'), { throwIfNoEntry: false })) throw Error('another program uses git there right now');
    const inCommit = made ? lines(await git(at, ['diff', '--name-only', '--no-renames', '-z', 'HEAD~1', 'HEAD'])) : [];
    const files: Begun['files'] = [], blobs = await blobsOf(at, made ? 'HEAD~1' : 'HEAD');
    for (const path of [...inCommit, ...loose.map((l) => l.path)]) {
      const full = join(project, path), was = reads(full), now = reads(join(at, path)), read = loose.find((l) => l.path === path)?.was;
      // another text than was read: the person's
      if (read && (now?.equals(read) || !was?.equals(read))) continue;
      files.push({ path, blob: read ? null : blobs.get(path) ?? null, mode: was ? statSync(full).mode : 0, was: was?.toString('base64') ?? null, now: now?.toString('base64') ?? null });
    }
    if (await headOf(project) !== here) throw Error('the folder went to another branch meanwhile');
    const begun: Begun = { at: Date.now(), made, branch: here, files };
    put(stateOf(project), JSON.stringify(begun));
    for (const { path, blob, mode, now } of files) if (!blob) { if (now === null) await rm(join(project, path), { force: true, maxRetries: 5 }); else put(join(project, path), Buffer.from(now, 'base64'), mode); }
    // git refuses it whole when the branch moved on, or when a file in it was changed meanwhile
    if (made) await git(project, ['-c', `core.hooksPath=${join(apart, 'none')}`, '-c', 'core.fsync=all', 'merge', '--ff-only', '--no-autostash', '--no-verify-signatures', made], {}, LONG);
  } catch (e) {
    await repair(project);
    throw Error(`Cairvio’s files are still in it, because this went wrong: ${lastLine(e)}`);
  } finally {
    await git(project, ['worktree', 'remove', '--force', at]).catch(() => undefined);
    await rm(apart, { recursive: true, force: true }).catch(() => undefined);
  }
  // takes away what git couldn't
  await repair(project);
}
