import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { FreeTool } from '../shared/types';
import { addToPath, onPath, winget } from './computer';

// A program that a free tool needs, fetched after the person's press. Only names that come with Cairvio itself are ever fetched: a plugin
// of somebody else can't bring one in.

/** Where Windows' installer keeps programs that are one file: a link to each, and the files themselves. */
const kept = (env: NodeJS.ProcessEnv) => join(env.LOCALAPPDATA ?? '', 'Microsoft', 'WinGet');

/** Beside the second name: which file it was made from. A Godot.exe without this is the person's own, and stays as it is. */
const NOTE = 'made-by-cairvio.txt';

/**
 * Windows leaves a file with the version in its name, and a link `godot` only where it may make links. A program that was already open doesn't
 * see that link, and many tools don't look for it. So the file also gets the name where all of them look, `Godot\Godot.exe` in the person's folder.
 */
export function nameGodot(env = process.env): boolean {
  const had = onPath('godot', env), links = join(kept(env), 'Links'), packages = join(kept(env), 'Packages');
  if (existsSync(join(links, 'godot.exe'))) addToPath(env, [links]);
  if (had || !env.USERPROFILE) return Boolean(onPath('godot', env));
  const to = join(env.USERPROFILE, 'Godot', 'Godot.exe'), note = join(dirname(to), NOTE);
  const files = (existsSync(packages) ? readdirSync(packages) : []).filter((d) => d.startsWith('GodotEngine.GodotEngine_')).flatMap((d) => readdirSync(join(packages, d)).filter((f) => /^Godot_v[\w.-]+_(?:win64|win32|windows_arm64)\.exe$/i.test(f)).map((f) => join(packages, d, f)));
  const from = files.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
  const made = existsSync(note) ? readFileSync(note, 'utf8') : null;
  if (from && (existsSync(to) ? made !== null && made !== from : true)) try {
    mkdirSync(dirname(to), { recursive: true });
    rmSync(to, { force: true });
    // the same file under two names takes no room; on another disk it has to be a copy
    try { linkSync(from, to); } catch { copyFileSync(from, to); }
    writeFileSync(note, from);
  } catch { /* it is open now: then the next start does it */ }
  return existsSync(to) || Boolean(onPath('godot', env));
}

const going = new Map<string, Promise<boolean>>();
interface With { list: () => Promise<FreeTool[]>; get?: (id: string) => Promise<void>; /** Gets what Godot itself needs to show a game in a page. */ parts: () => Promise<void> }
/** Fetches one program of a free tool. Says whether it is there afterwards. Pressed twice, it is fetched once. */
export function getNeed(tool: string, name: string, { list, get = winget, parts }: With): Promise<boolean> {
  const find = async () => (await list()).find((t) => t.name === tool)?.needs.find((n) => n.name === name);
  const run = async () => {
    const need = await find();
    if (!need?.winget) throw Error('Cairvio can’t get that one for you.');
    if (!need.here) await get(need.winget);
    if (tool === 'godot' && name === 'Godot' && nameGodot()) await parts().catch(() => undefined);
    return Boolean((await find())?.here);
  };
  const id = `${tool} ${name}`, now = going.get(id) ?? run().finally(() => going.delete(id));
  going.set(id, now);
  return now;
}
