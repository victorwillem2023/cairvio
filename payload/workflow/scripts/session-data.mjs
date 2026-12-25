// What the owner typed in the app while it was being built stands in the session's own data folder, and git leaves that out. It comes
// along before the folder goes. Used by session.mjs and session-pr.mjs.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const FOLDER = 'data';
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 });
const isFile = (path) => Boolean(lstatSync(path, { throwIfNoEntry: false })?.isFile());

/**
 * Copies what the session's data folder holds and git doesn't: into the project where the project has no data yet, else to a folder among
 * what git keeps, because two sets of data are never mixed. Says so, and returns those words: '' when there was nothing.
 */
export function keepData(main, dir) {
  // a data folder that is a link belongs to something else, and stays there
  if (!lstatSync(join(dir, FOLDER), { throwIfNoEntry: false })?.isDirectory()) return '';
  const files = git(dir, 'ls-files', '--others', '-z', '--', FOLDER).split('\0').filter((f) => f && isFile(join(dir, f)));
  const fresh = files.filter((f) => !isFile(join(main, f)) || !readFileSync(join(main, f)).equals(readFileSync(join(dir, f))));
  if (!fresh.length) return '';
  const inUse = existsSync(join(main, FOLDER)) && git(main, 'ls-files', '--others', '-z', '--', FOLDER).length > 0;
  const to = inUse ? join(resolve(main, git(main, 'rev-parse', '--git-common-dir').trim()), 'cairvio-data', `${basename(dir)}-${Date.now()}`) : main;
  for (const f of fresh) { mkdirSync(dirname(join(to, f)), { recursive: true }); copyFileSync(join(dir, f), join(to, f)); }
  const said = inUse ? `The project has data of its own, so what was filled in during this session was not mixed with it. It is kept in ${to}: tell the owner.`
    : `What was filled in while this was built came along to ${join(main, FOLDER)}.`;
  console.log(said);
  return said;
}
