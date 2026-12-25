import { join, resolve } from 'node:path';

/**
 * A folder of its own for a Cairvio that is only tried out: `--user-data-dir <folder>`. Its list of projects, its settings and its
 * `cairvio` command then stand in there, and nothing goes on the computer itself: no path for terminals, no stop points in the agents' own
 * folders, no other programs. Null for the Cairvio the person works with.
 */
export function apartIn(argv: string[], from = process.cwd()): string | null {
  const at = argv.findIndex((a) => /^--user-data-dir(?:=|$)/.test(a));
  if (at < 0) return null;
  const said = argv[at]!.includes('=') ? argv[at]!.slice(argv[at]!.indexOf('=') + 1) : argv[at + 1] ?? '';
  const folder = said.replace(/^"|"$/g, '').trim();
  // without a folder it would open the person's own list, which is what they asked not to
  if (!folder || folder.startsWith('--')) throw Error('Say which folder: --user-data-dir <folder>');
  return resolve(from, folder);
}

/** Where such a Cairvio keeps what others have in `~/.cairvio`. Also when CAIRVIO_HOME is set: it can be the person's own. */
export const homeIn = (folder: string) => join(folder, 'home');
