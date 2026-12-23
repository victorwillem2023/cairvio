import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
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
/** Git remembers here which commit is being taken over, so a try that was cut off can be told from work of the person. */
const MARK = 'refs/cairvio/off';

/** Git takes over file by file, and can stop halfway: at a file that is open somewhere, or with the computer. What it did by then goes back. */
async function undo(project: string) {
  const made = (await git(project, ['rev-parse', '--verify', '-q', MARK]).catch(() => '')).trim();
  if (!made) return;
  if (!(await git(project, ['merge-base', '--is-ancestor', made, 'HEAD']).then(() => true, () => false))) {
    for (const path of lines(await git(project, ['diff', '--name-only', '--no-renames', '-z', `${made}^`, made]))) {
      // as that commit has it, or gone: that was git. Anything else is the person's
      const file = join(project, path);
      const ours = !existsSync(file) || (await git(project, ['hash-object', '--', path])).trim() === (await git(project, ['rev-parse', '--verify', '-q', `${made}:${path}`]).catch(() => '')).trim();
      if (ours) await git(project, ['checkout', 'HEAD', ...literal([path])]).catch(() => undefined);
    }
  }
  await git(project, ['update-ref', '-d', MARK]);
}

/** Cairvio's lines in .gitignore kept these out of git. The person's plans are still there, and shouldn't come along with their next commit. */
async function hide(project: string) {
  const mine = ['.cairvio/specs/', '.cairvio/cache/'].filter((f) => existsSync(join(project, f)));
  if (!mine.length) return;
  const file = resolve(project, (await git(project, ['rev-parse', '--git-path', 'info/exclude'])).trim());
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
  const pinned = existsSync(join(project, PIN));
  const begun = await git(project, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, (e: { code?: unknown }) => { if (e.code === 1 || !pinned) return false; throw e; });
  if (!begun) { if (pinned) await cairvio(project, ['eject']); return; }
  await undo(project);
  const tracked = async (paths: string[]) => lines(await git(project, ['ls-tree', '-r', '--name-only', '-z', 'HEAD', '--', ...paths]));
  if (!pinned && !(await tracked([PIN])).length) return;
  const main = (await mainOf(project)).replace(/^refs\/(?:heads|remotes\/origin)\//, '');
  const branch = () => git(project, ['symbolic-ref', '-q', 'HEAD']).then((s) => s.trim(), () => '');
  const here = await branch();
  if (!here || (main !== 'HEAD' && here !== `refs/heads/${main}`)) throw Error(`Its folder doesn’t stand on ${main === 'HEAD' ? 'a branch' : `“${main}”`} now, so Cairvio’s files are still in it. Switch to ${main === 'HEAD' ? 'one' : `“${main}”`} and it goes on.`);
  const settings = (await tracked(['.cairvio/'])).filter((f) => SETTINGS.test(f) && f !== GLUE);
  const glue = await git(project, ['show', `HEAD:${GLUE}`]).catch(() => (existsSync(join(project, GLUE)) ? readFileSync(join(project, GLUE), 'utf8') : ''));
  const all = [...new Set([...managed(glue), ...settings, GLUE, PIN])];
  const inGit = await tracked(all);
  const changed = lines(await git(project, ['status', '--porcelain', '--untracked-files=no', '--no-renames', '-z', ...literal(all)]));
  if (changed.length) throw Error(`Cairvio’s files are still in it, because these have changes that aren’t committed: ${changed.map((l) => l.slice(3)).join(', ')}. Commit them and it goes on.`);
  // git doesn't have these, for example because the project leaves .claude out. cairvio.json is the last: as long as it is there, a next try goes on
  const loose = all.filter((f) => !inGit.includes(f) && existsSync(join(project, f))).map((path) => ({ path, was: readFileSync(join(project, path)) }));

  const apart = mkdtempSync(join(tmpdir(), 'cairvio-unlink-')), at = join(apart, 'work');
  // hooks of the project check its code, and there is none in the folder apart
  const quiet = (cwd: string, args: string[]) => git(cwd, ['-c', `core.hooksPath=${join(apart, 'none')}`, ...args]);
  const inside = (args: string[]) => quiet(at, ['-c', 'core.sparseCheckout=false', ...args]);
  const done: typeof loose = [];
  try {
    await quiet(project, ['-c', 'core.sparseCheckout=false', 'worktree', 'add', '--detach', '--no-checkout', at, 'HEAD']);
    await inside(['read-tree', 'HEAD']);
    if (inGit.length) await inside(['checkout-index', '-f', '--', ...inGit]);
    for (const { path, was } of loose) { mkdirSync(dirname(join(at, path)), { recursive: true }); writeFileSync(join(at, path), was); }
    const { retained = [] } = JSON.parse(await cairvio(at, ['eject', '--json'])) as { retained?: string[] };
    for (const f of settings) await rm(join(at, f), { force: true });
    if (inGit.length) await inside(['add', '-u', ...literal(inGit)]);
    let made = '';
    if ((await inside(['diff', '--cached', '--name-only'])).trim()) {
      // nobody is there to type the password of a signature
      await inside(['commit', '--no-gpg-sign', '-m', 'Switch Cairvio off', ...(retained.length ? ['-m', `Still there, because they were changed by hand:\n${retained.map((k) => `- ${k}`).join('\n')}`] : [])]);
      made = (await git(at, ['rev-parse', 'HEAD'])).trim();
    }
    await hide(project);
    for (const one of loose) {
      const file = join(project, one.path), now = existsSync(join(at, one.path)) ? readFileSync(join(at, one.path)) : null;
      if (now?.equals(one.was) || !existsSync(file) || !readFileSync(file).equals(one.was)) continue;
      done.push(one);
      if (now) writeFileSync(file, now); else await rm(file, { force: true });
    }
    if (made) {
      if (await branch() !== here) throw Error('the folder went to another branch meanwhile');
      await git(project, ['update-ref', MARK, made]);
      // git refuses it whole when the branch moved on, or when a file in it was changed meanwhile
      await quiet(project, ['merge', '--ff-only', '--no-autostash', '--no-verify-signatures', made]);
      await git(project, ['update-ref', '-d', MARK]).catch(() => undefined);
    }
  } catch (e) {
    await undo(project).catch(() => undefined);
    for (const { path, was } of done) try { mkdirSync(dirname(join(project, path)), { recursive: true }); writeFileSync(join(project, path), was); } catch { /* that one is what couldn't be written */ }
    throw Error(`Cairvio’s files are still in it, because this went wrong: ${lastLine(e)}`);
  } finally {
    await git(project, ['worktree', 'remove', '--force', at]).catch(() => undefined);
    await rm(apart, { recursive: true, force: true }).catch(() => undefined);
  }
}
