// A shelf for a whole studio: a folder everyone on the team can reach, such as a network drive, a synced folder or a git repository.
//   <folder>/cairvio-studio.json   says that this is it: a drive that isn't there can look like an empty folder. Its rules: src/studio-rules.mjs
//   <folder>/<part>/part.json      a part, as on anyone's own shelf (src/parts.mjs)
// Every computer keeps a copy in ~/.cairvio/studio, so a drive that is slow or gone never stops anybody. The copy follows the folder
// each time the parts are looked at. What stands in it is somebody else's, so readPart judges the copy, and nothing in it runs by itself.
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { renamed } from './renamed.mjs';

export const MARK = 'cairvio-studio.json';
const NAME = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/, FILE = /^(?:[\w-][\w.-]*\/){0,6}[\w-][\w.-]*\.[a-z0-9]+$/i;
const PICTURES = ['picture.png', 'picture.jpg', 'example.html'];
const MOST = { parts: 1000, files: 200, file: 10_000_000, page: 200_000 };

const recordOf = (home) => join(home, 'studio.json');
/** Where the copies stand. */
export const studioParts = (home) => join(home, 'studio', 'parts');
/** The folder of the studio, or null when this computer has none. */
export function studioOf(home) {
  try { const { folder } = JSON.parse(readFileSync(recordOf(home), 'utf8')); return typeof folder === 'string' && isAbsolute(folder) ? folder : null; } catch { return null; }
}

/** Uses a folder as the shelf of the studio, or none anymore with null. */
export async function setStudio(home, folder) {
  if (folder === null) { await rm(recordOf(home), { force: true }); await rm(join(home, 'studio'), { recursive: true, force: true }); return null; }
  const at = resolve(folder);
  if (!(await lstat(at).catch(() => null))?.isDirectory()) throw Error(`There is no folder ${at}. Make it first, in a place your whole team can reach.`);
  const out = relative(resolve(home), at);
  if (!out.startsWith('..') && !isAbsolute(out)) throw Error("That is Cairvio's own folder on this computer. Choose one your whole team can reach.");
  if (!existsSync(join(at, MARK))) {
    if ((await readdir(at)).some((n) => !n.startsWith('.') && !/^(?:readme|licen[cs]e)/i.test(n))) throw Error(`${at} holds other things. Choose an empty folder for the parts of your studio.`);
    await writeFile(join(at, MARK), `${JSON.stringify({ schemaVersion: 1, is: 'The parts of a studio, for everyone who works with Cairvio. Put one here with: cairvio parts share NAME' }, null, 2)}\n`);
  }
  const next = `${recordOf(home)}.${randomUUID().slice(0, 8)}`;
  await mkdir(home, { recursive: true });
  await writeFile(next, `${JSON.stringify({ schemaVersion: 1, folder: at }, null, 2)}\n`);
  // the rules of the studio it had before are not those of this one
  if (studioOf(home) !== at) await rm(join(home, 'studio'), { recursive: true, force: true });
  renamed(next, recordOf(home));
  return at;
}

/** The files a part names, as far as they are real files of a fair size, with what tells that one changed. */
async function filesOf(folder) {
  const page = join(folder, 'part.json'), s = await lstat(page);
  if (!s.isFile() || s.size > MOST.page) throw Error('no part');
  const text = await readFile(page, 'utf8'), named = (JSON.parse(text.replace(/^\uFEFF/, '')).files ?? []).map((f) => (typeof f === 'string' ? f : f?.path));
  if (named.length > MOST.files || !named.every((f) => typeof f === 'string' && FILE.test(f))) throw Error('no part');
  const files = [], stamp = [text];
  for (const f of ['part.json', ...named, ...PICTURES]) {
    // a folder that is a link could lead anywhere
    let real = true;
    for (let d = dirname(f); d !== '.'; d = dirname(d)) real &&= (await lstat(join(folder, d)).catch(() => null))?.isDirectory() ?? false;
    const is = real ? await lstat(join(folder, f)).catch(() => null) : null;
    if (!is?.isFile() || is.size > MOST.file) continue;
    files.push(f);
    stamp.push(`${f} ${is.size} ${is.mtimeMs}`);
  }
  return { files, stamp: stamp.join('\n') };
}

/**
 * Brings the copy on this computer up to date. Says false when the folder can't be reached: then the copy stays as it was. Everything
 * here waits without holding up the window.
 */
export async function followStudio(home) {
  const from = studioOf(home), to = studioParts(home);
  if (!from) return null;
  let names;
  try { await lstat(join(from, MARK)); names = (await readdir(from, { withFileTypes: true })).filter((d) => d.isDirectory() && NAME.test(d.name)).map((d) => d.name).slice(0, MOST.parts); } catch { return false; }
  await mkdir(to, { recursive: true });
  for (const name of names) {
    const now = await filesOf(join(from, name)).catch(() => null), stamp = join(to, name, '.stamp');
    if (!now || (await readFile(stamp, 'utf8').catch(() => null)) === now.stamp) continue;
    const making = join(to, `.${randomUUID().slice(0, 8)}`);
    try {
      for (const f of now.files) { await mkdir(dirname(join(making, f)), { recursive: true }); await copyFile(join(from, name, f), join(making, f)); }
      await writeFile(join(making, '.stamp'), now.stamp);
      await rm(join(to, name), { recursive: true, force: true });
      await rename(making, join(to, name));
    } catch { /* somebody writes it at this moment, or the drive went away: the next look brings it */ } finally { await rm(making, { recursive: true, force: true }); }
  }
  // one that starts with a dot is being written, maybe by another command, or was left by one that was stopped
  for (const d of await readdir(to)) if (d.startsWith('.') ? Date.now() - ((await lstat(join(to, d)).catch(() => null))?.mtimeMs ?? Infinity) > 3_600_000 : !names.includes(d)) await rm(join(to, d), { recursive: true, force: true });
  return true;
}

/** Puts a part that was read and found right in the studio's folder. What stood there is kept aside, unless git keeps it already. */
export async function giveStudio(home, part, folder) {
  const root = studioOf(home);
  if (!root || !existsSync(join(root, MARK))) throw Error(root ? `The folder of your studio can't be reached now: ${root}` : 'This computer has no folder of a studio yet. Set it with: cairvio parts studio FOLDER');
  const to = join(root, part.name), making = join(root, `.making-${randomUUID().slice(0, 8)}`), inGit = existsSync(join(root, '.git'));
  try {
    for (const f of ['part.json', ...part.files, ...(part.picture ? [part.picture] : [])]) { await mkdir(dirname(join(making, f)), { recursive: true }); await copyFile(join(folder, f), join(making, f)); }
    let before = null;
    if (existsSync(to)) {
      if (!inGit) await mkdir(join(root, '.before'), { recursive: true });
      before = join(root, inGit ? `.old-${randomUUID().slice(0, 8)}` : join('.before', `${part.name}~${randomUUID().slice(0, 8)}`));
      renamed(to, before);
    }
    try { renamed(making, to); } catch (e) { if (before) renamed(before, to); throw e; }
    if (before && inGit) await rm(before, { recursive: true, force: true });
  } finally { await rm(making, { recursive: true, force: true }); }
  return { folder: to, git: inGit };
}
