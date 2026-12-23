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
interface Begun { at: number; made: string; branch: string; files: { path: string; tracked: boolean; mode: number; /** Null: the person shows only a part of the project in the folder, and not this. */ was: string | null; now: string | null }[] }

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
async function unlock(project: string, { at, branch }: Begun) {
  for (const name of ['index', 'HEAD', 'ORIG_HEAD', ...(branch ? [branch] : [])]) {
    const lock = await gitPath(project, `${name}.lock`), s = statSync(lock, { throwIfNoEntry: false });
    if (!s) continue;
    if (Date.now() - s.mtimeMs < 60_000) throw Error('Git was cut off in this project a moment ago, or is still busy there. Try again in a minute, and don’t commit anything in it before that.');
    if ((name === 'index' && s.size) || s.mtimeMs < at - 2000) throw Error(`Git was cut off in this project, or another program still uses it there. If nothing does, delete ${lock} and try again. Don’t commit anything in it before that.`);
    await rm(lock, { force: true });
  }
}

/** Whether the project stands on that commit, or on one after it. */
const isOn = (project: string, made: string) => git(project, ['merge-base', '--is-ancestor', made, 'HEAD']).then(() => true, (e: { code?: unknown }) => { if (typeof e.code === 'number') return false; throw e; });

/**
 * Puts a project right after a try that was cut off, also by the computer. Git takes over file by file, so what it did by then goes back.
 * When it was done, what it couldn't delete goes too. What the person wrote meanwhile stays.
 */
export async function repair(project: string): Promise<void> {
  const file = stateOf(project);
  if (!existsSync(file)) return;
  if (!await isOwn(project)) throw Error('Git doesn’t know this folder as a project of its own anymore, so Cairvio couldn’t put it right.');
  const begun = JSON.parse(readFileSync(file, 'utf8')) as Begun;
  await unlock(project, begun);
  // git can write another line ending than was in the file
  const plain = (b: Buffer) => b.toString('latin1').replace(/\r/g, ''), same = (a: Buffer | null, b: Buffer | null) => a === b || Boolean(a && b && plain(a) === plain(b));
  const all = begun.files.map((f) => ({ ...f, full: join(project, f.path), was: f.was === null ? null : Buffer.from(f.was, 'base64'), now: f.now === null ? null : Buffer.from(f.now, 'base64') }));
  const inHead = new Set(lines(await git(project, ['ls-tree', '-r', '--name-only', '-z', 'HEAD'])));
  // the person can have committed since, or made that commit again on top of newer work: then its own number says nothing
  const done = !begun.made ? all.every((f) => same(reads(f.full), f.now)) : all.some((f) => f.tracked && f.path === PIN) ? !inHead.has(PIN) : await isOn(project, begun.made);
  const stuck: string[] = [], back: string[] = [];
  for (const { path, full, tracked, mode, was, now } of all) {
    const here = reads(full);
    try {
      if (done) {
        const lost = here && !plain(here).replace(/\0+$/, '');
        if (!now) { if (here && !inHead.has(path) && (lost || same(here, was))) await rm(full, { force: true, maxRetries: 5 }); }
        else if (here && (same(here, was) || (lost && now.length))) put(full, now, mode);
        else if (here) settle(full);
        continue;
      }
      // the person took it out of git themselves
      if (tracked && !inHead.has(path)) continue;
      if (was && (!here || !here.length || (now && plain(now).startsWith(plain(here).replace(/\0+$/, ''))))) { mkdirSync(dirname(full), { recursive: true }); put(full, was, mode); } else if (was && !same(here, was)) continue;
      if (tracked) back.push(path);
    } catch { stuck.push(path); }
  }
  if (stuck.length) throw Error(done ? `Cairvio is out of it, but your computer didn’t let go of ${stuck.join(', ')} yet. Something can still be open there: close that and try again.`
    : `Cairvio was cut off while it took its files out, and couldn’t put these back yet: ${stuck.join(', ')}. Something can still be open there: close that and try again. Don’t commit anything in it before that.`);
  if (back.length) await git(project, ['reset', '-q', 'HEAD', ...literal(back)]);
  const hidden = all.filter((f) => f.was === null && back.includes(f.path)).map((f) => f.path);
  if (hidden.length) await git(project, ['update-index', '--skip-worktree', '--', ...hidden]);
  await rm(file, { force: true });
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
  const branch = () => git(project, ['symbolic-ref', '-q', 'HEAD']).then((s) => s.trim(), () => '');
  const here = await branch();
  if (!here || (main !== 'HEAD' && here !== `refs/heads/${main}`)) throw Error(`Its folder doesn’t stand on ${main === 'HEAD' ? 'a branch' : `“${main}”`} now, so Cairvio’s files are still in it. Switch to ${main === 'HEAD' ? 'one' : `“${main}”`} and it goes on.`);
  const behind = Number(await git(project, ['rev-list', '--count', 'HEAD..@{upstream}']).catch(() => '0'));
  if (behind) throw Error('There is newer work online that this folder doesn’t have yet, so Cairvio’s files are still in it. Pull that first and it goes on.');
  const settings = (await tracked(['.cairvio/'])).filter((f) => SETTINGS.test(f) && f !== GLUE);
  const glue = await git(project, ['show', `HEAD:${GLUE}`]).catch(() => (existsSync(join(project, GLUE)) ? readFileSync(join(project, GLUE), 'utf8') : ''));
  const all = [...new Set([...managed(glue), ...settings, GLUE, PIN])];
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
    const files: Begun['files'] = [];
    for (const path of [...inCommit, ...loose.map((l) => l.path)]) {
      const full = join(project, path), was = reads(full), now = reads(join(at, path)), read = loose.find((l) => l.path === path)?.was;
      // another text than was read: the person's
      if (read && (now?.equals(read) || !was?.equals(read))) continue;
      files.push({ path, tracked: !read, mode: was ? statSync(full).mode : 0, was: was?.toString('base64') ?? null, now: now?.toString('base64') ?? null });
    }
    if (await branch() !== here) throw Error('the folder went to another branch meanwhile');
    const begun: Begun = { at: Date.now(), made, branch: here, files };
    put(stateOf(project), JSON.stringify(begun));
    for (const { path, tracked, mode, now } of files) if (!tracked) { if (now === null) await rm(join(project, path), { force: true, maxRetries: 5 }); else put(join(project, path), Buffer.from(now, 'base64'), mode); }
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
