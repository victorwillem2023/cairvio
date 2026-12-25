import { execFile } from 'node:child_process';
import type { Dirent } from 'node:fs';
import { lstat, readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, parse } from 'node:path';
import type { Nearby } from '../shared/types';

/** Folders where programs keep their own things. Nobody works there, and they hold most of the folders of a computer. */
const NEVER = new Set(['node_modules', 'appdata', 'application data', 'venv', '__pycache__', 'site-packages', 'system volume information', 'onedrivetemp']);
/** On a Mac these are the system's, in a person's own folder and at the top of a drive. Deeper down they are names like any other. */
const TOP = new Set(['library', 'applications']);
/** A Mac asks the person before a program may look in these, and that question would come out of nothing. The person picks a project there, and the ones beside it are found from then on. */
const ASKED = new Set(['documents', 'desktop', 'downloads', 'music', 'movies', 'pictures']);
/** At the top of a drive these are Windows itself, or people's own folders, which are looked through from the top of their own. */
const SYSTEM = new Set(['windows', 'windows.old', 'program files', 'program files (x86)', 'programdata', 'users', 'recovery', 'perflogs', 'msocache', 'intel', 'amd', 'nvidia']);
const skipped = (name: string) => /^[.$]/.test(name) || NEVER.has(name.toLowerCase());

export interface Root { path: string; /** Looked through also when it has git itself. */ top?: true; /** The top of a drive. */ drive?: true; /** The person's own folder on a Mac. */ mac?: true }
interface Limits { /** How many folders below a root. */ deep?: number; /** Milliseconds. */ patience?: number; /** Folders read side by side; few, because the rest of the program reads files too. */ wide?: number }

/** When this repo last got a commit or another branch, or null when git doesn't know it as a repo. */
async function workedOn(folder: string): Promise<number | null> {
  const at = (file: string) => stat(join(folder, '.git', file)).then((s) => s.mtimeMs, () => null);
  const head = await at('HEAD');
  return head === null ? null : (await at(join('logs', 'HEAD'))) ?? head;
}

/**
 * The folders with git in them, the one last worked on first. Only names of folders are read, never what is in a file, and git itself
 * isn't started. It looks no further inside a project, and a second copy that git made of one (a worktree) isn't one of its own.
 * `all` is false when the time was up before everything was looked through, or when a folder was left alone that a Mac asks about.
 */
export async function nearby(roots: Root[], { deep = 5, patience = 15_000, wide = 3 }: Limits = {}): Promise<{ found: Nearby[]; all: boolean; folders: number }> {
  const until = Date.now() + patience;
  const found: Nearby[] = [];
  /** A folder beside an opened project usually lies inside the person's own as well. */
  const seen = new Set<string>();
  const once = (path: string) => { const key = samePlace(path); return !seen.has(key) && Boolean(seen.add(key)); };
  // the ones closest to the top first, so what is found before the time is up is the most likely
  let row: Root[] = roots.filter((r) => once(r.path));
  let folders = 0, left = false;
  // a disk that doesn't answer must not hold up what was found on the others
  let bell: NodeJS.Timeout | undefined;
  const late = new Promise<void>((done) => { bell = setTimeout(done, patience); });
  for (let depth = 0; depth <= deep && row.length; depth++) {
    const next: typeof row = [];
    let i = 0;
    const walk = async () => {
      for (let here = row[i++]; here && Date.now() < until; here = row[i++]) {
        const { path, drive, top, mac } = here;
        const inside: Dirent[] = await readdir(path, { withFileTypes: true }).catch(() => []);
        folders++;
        if (!top && inside.some((d) => d.name === '.git' && d.isDirectory())) {
          const at = await workedOn(path);
          if (at !== null) { found.push({ path, name: basename(path), at }); continue; }
        }
        for (const d of inside) {
          const to = join(path, d.name);
          if (mac && ASKED.has(d.name.toLowerCase())) { left = true; continue; }
          if (skipped(d.name) || (top && TOP.has(d.name.toLowerCase())) || (drive && SYSTEM.has(d.name.toLowerCase()))) continue;
          // A link is no folder of its own: it leads to one that is found where it is, or round in a circle. A folder that
          // OneDrive keeps can look like a link in this list, and only a closer look tells them apart.
          if ((d.isDirectory() || (d.isSymbolicLink() && await lstat(to).then((s) => s.isDirectory(), () => false))) && once(to)) next.push({ path: to });
        }
      }
    };
    await Promise.race([Promise.all(Array.from({ length: wide }, walk)), late]);
    if (Date.now() >= until) { clearTimeout(bell); return { found: [...found].sort(latest), all: false, folders }; }
    row = next;
  }
  clearTimeout(bell);
  return { found: found.sort(latest), all: !left, folders };
}
const latest = (a: Nearby, b: Nearby) => b.at - a.at;
/** Windows calls the same folder by small and capital letters. */
export const samePlace = (path: string) => (process.platform === 'win32' ? path.toLowerCase() : path);

/** The drives in this computer, or null when Windows didn't say. Not the ones on a network: one that is away can hold everything up for a minute. */
const drives = () => new Promise<string[] | null>((done) => {
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Fixed' } | ForEach-Object { $_.Name }"],
    { windowsHide: true, timeout: 5000 }, (e, out) => done(e ? null : String(out).split(/\r?\n/).map((l) => l.trim()).filter((l) => /^[A-Z]:\\$/i.test(l))));
});

/** Where a person keeps projects: their own folder, beside the projects they opened before, and on Windows the drives. `all`: every drive is in it. */
export async function rootsHere(known: string[] = []): Promise<{ roots: Root[]; all: boolean }> {
  const home = homedir(), windows = process.platform === 'win32';
  const here = windows ? await drives() : [];
  // an opened project can be on the network too, and its drive can be away
  const near = (path: string) => !windows || [parse(home).root, ...(here ?? [])].some((d) => samePlace(d) === samePlace(parse(path).root));
  const beside = known.map((p) => dirname(p)).filter((p) => dirname(p) !== p && near(p));
  return { roots: [{ path: home, top: true, ...(process.platform === 'darwin' ? { mac: true as const } : {}) }, ...beside.map((path) => ({ path })), ...(here ?? []).map((path) => ({ path, top: true as const, drive: true as const }))], all: here !== null };
}
