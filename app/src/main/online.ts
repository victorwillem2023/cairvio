import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { shell } from 'electron';
import { addToPath, onPath, winget } from '../engine/computer';
import { bring, keyOfAddress, keysOf, listOnline, makeKeys, signedIn, signInAt } from '../engine/online';
import type { PrivatePlace } from '../engine/private-place';
import { gh } from '../engine/pulls';
import { freshPackages, runOnce } from '../engine/fresh-packages';
import type { Doing, Online } from '../shared/everywhere';
import type { Project } from '../shared/types';

export type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  env: () => NodeJS.ProcessEnv; newIn: () => string; known: (path: string) => string; open: (path: string) => Promise<Project>;
  /** The projects here that are online too. */ placed: () => Promise<{ key: string }[]>;
  place: PrivatePlace; doing: (d: Doing | null) => void;
}

/** Signing in at GitHub, what is there, and bringing one here. */
export function handleOnline(handle: Handle, { env, newIn, known, open, placed, place, doing }: Needs): void {
  let list: Online | null = null, signing: ReturnType<typeof signInAt> | null = null, bringing: AbortController | null = null;
  const online = async (): Promise<Online> => {
    list = await listOnline(gh);
    const here = new Set((await placed()).map((p) => p.key));
    return { ...list, list: list.list.filter((p) => !here.has(keyOfAddress(p.address)!)) };
  };
  handle('online', online);
  handle('online-connect', async () => {
    signing?.stop();
    const mine = signing = signInAt((code, page) => { doing({ say: 'Fill in this code on GitHub’s page', code }); void shell.openExternal(page); });
    const ok = await mine.done;
    if (signing === mine) { signing = null; doing(null); }
    if (!ok && signing === null) { const seen = await online(); if (seen.state !== 'in') throw Error('You aren’t signed in at GitHub yet. Try it again.'); return seen; }
    return online();
  });
  handle('online-get', async () => {
    doing({ say: 'Getting the program that asks GitHub' });
    try {
      if (process.platform === 'win32') { await winget('GitHub.cli'); addToPath(process.env, [join(process.env.ProgramFiles ?? 'C:\\Program Files', 'GitHub CLI')]); }
      else if (onPath('brew', process.env)) await runOnce(homedir(), 'brew install gh', env());
    } finally { doing(null); }
    if (!onPath('gh', process.env)) { void shell.openExternal('https://cli.github.com'); throw Error('Get it from the page that opens now. Then come back here.'); }
    return online();
  });
  handle('online-stop', () => { signing?.stop(); bringing?.abort(); });
  handle('online-bring', async (address: string) => {
    if (bringing) throw Error('Another project is on its way. Let that one finish first.');
    const stop = bringing = new AbortController();
    try {
      const into = newIn();
      mkdirSync(into, { recursive: true });
      const own = Boolean(list?.list.some((p) => keyOfAddress(p.address) === keyOfAddress(String(address))));
      const came = await signedIn(gh, into, () => bring(String(address), { into, own, stop: stop.signal, say: (say) => doing({ say }), packages: (at) => freshPackages(at, env()) }));
      await open(came.path);
      if (place.now.on) { doing({ say: 'Getting your boards and drawings' }); await place.sync(); }
      return { ...came, boards: place.now.on && !place.now.why };
    } finally { bringing = null; doing(null); }
  });
  handle('online-keys', async (path: string) => { if (await keysOf(known(path)) || existsSync(join(path, '.env'))) { const at = await makeKeys(path); if (await shell.openPath(at)) shell.showItemInFolder(at); } }); // no program for it: then at least where it stands
}
