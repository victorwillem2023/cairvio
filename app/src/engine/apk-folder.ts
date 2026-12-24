import { execFile } from 'node:child_process';
import { lstat, mkdir, readdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { powershell, scripted, system } from './apk-family';

// The folder with the copies can stand on the drive itself, where every account of this computer may write. What is built there ends up on the
// person's phone, so that folder is theirs alone, and nothing in it is touched before it is sure that Cairvio made it.

const windows = process.platform === 'win32';
/** Says that this folder is Cairvio's. */
const MARK = '.cairvio';
export class NotOurs extends Error {}

/** Windows itself, and who runs this computer: they can reach everything anyway. */
const SYSTEM = 'S-1-5-18', ADMINS = 'S-1-5-32-544';
interface Rights { me: string; owner: string; /** Who may do something there. */ who: string[] }
const run = (program: string, args: string[], env = process.env) => new Promise<string | null>((ok) => { execFile(program, args, { windowsHide: true, timeout: 30_000, encoding: 'utf8', env }, (e, out) => ok(e ? null : out)); });
const RIGHTS = scripted(`
$sid = [Security.Principal.SecurityIdentifier]; $acl = Get-Acl -LiteralPath $env:CAIRVIO_FOLDER -ErrorAction Stop
@{ me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value; owner = $acl.GetOwner($sid).Value; who = @($acl.GetAccessRules($true, $true, $sid) | Where-Object { $_.AccessControlType -eq 'Allow' } | ForEach-Object { $_.IdentityReference.Value }) } | ConvertTo-Json -Compress`);
export async function rightsOf(folder: string): Promise<Rights | null> {
  // a newer PowerShell above Cairvio leaves its own modules in here, and with those this one can't look at rights
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath'));
  try { return JSON.parse((await run(powershell, RIGHTS, { ...env, CAIRVIO_FOLDER: folder }))!) as Rights; } catch { return null; }
}

const sure = new Set<string>();
const outside = (folder: string) => { const r = relative(homedir(), folder); return r.startsWith('..') || isAbsolute(r); };
/** Makes the folder, or sees that it is the one from before. `shared`: others can reach the place it stands in. */
export async function claim(folder: string, shared = outside(folder)): Promise<void> {
  await mkdir(dirname(folder), { recursive: true });
  await mkdir(folder, { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
  const s = await lstat(folder, { bigint: true });
  const no = (why: string) => new NotOurs(`Cairvio makes app files in the folder ${folder}, and ${why}. Give that folder another name or take it away, then try again.`);
  if (s.isSymbolicLink() || !s.isDirectory()) throw no('that leads somewhere else now');
  const empty = async () => !(await readdir(folder)).length, fresh = await empty();
  if (!fresh && !(await lstat(join(folder, MARK)).catch(() => null))?.isFile()) throw no('there is one with things in it that Cairvio didn’t make');
  const known = `${folder}\n${s.ino}\n${s.birthtimeNs}`;
  if (fresh || !sure.has(known)) {
    if (windows) {
      let r = await rightsOf(folder);
      const theirs = () => {
        if (!r && shared) throw no('Windows didn’t tell whose it is');
        if (r && r.owner !== r.me && r.owner !== ADMINS) throw no('it belongs to someone else on this computer');
      };
      // an empty one can have been there already, so this comes before anything about it changes
      theirs();
      if (shared && fresh && r) {
        await run(system('icacls.exe'), [folder, '/inheritance:r', '/grant:r', `*${r.me}:(OI)(CI)F`, `*${SYSTEM}:(OI)(CI)F`]);
        r = await rightsOf(folder);
      }
      theirs();
      if (shared && !(r!.who.includes(r!.me) && r!.who.every((w) => [r!.me, SYSTEM, ADMINS].includes(w)))) throw no('others on this computer can change what is in it');
    } else if (Number(s.uid) !== process.getuid!()) throw no('it belongs to someone else on this computer');
    else if (shared && Number(s.mode) & 0o077) throw no('others on this computer can change what is in it');
    // between making it and closing it someone can have put something in
    if (fresh && !await empty()) throw no('someone else put something in it');
    sure.add(known);
  }
  if (fresh) await writeFile(join(folder, MARK), 'Cairvio makes app files for Android here. This folder can go: only time is lost.\n', { flag: 'wx' });
}
