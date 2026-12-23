import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Changes } from '../shared/types';
import { git } from './changes';
import { HOOK } from './inside';

/** Whether what is only for building got into what people will use. Reads what the last build left in the session's own folder. */
const OUT = /^(?:dist|build|out|\.output|\.next|\.svelte-kit)$/;
const SKIP = /^(?:node_modules|\.git|cache|server|dev|coverage)$/;
const READ = /\.(?:[mc]?js|html)$/;
const MOST = { files: 1500, bytes: 8 << 20, deep: 6 };

/** `more`: there was more than fits a look. */
async function built(folder: string, since: number): Promise<{ found: string[]; more: boolean }> {
  const found: string[] = [];
  let more = false;
  const walk = async (dir: string, inside: boolean, deep: number): Promise<void> => {
    if (deep > MOST.deep) { more ||= inside; return; }
    for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (found.length >= MOST.files) { more = true; return; }
      const at = join(dir, e.name);
      if (e.isDirectory() && !SKIP.test(e.name) && (inside || OUT.test(e.name) || (deep < 2 && !e.name.startsWith('.')))) {
        // the server for development writes in these two as well: only a release leaves this mark, or this folder
        if (e.name === '.next' && ((await stat(join(at, 'BUILD_ID')).catch(() => null))?.mtimeMs ?? -1) < since) continue;
        await walk(e.name === '.svelte-kit' ? join(at, 'output') : at, inside || OUT.test(e.name), deep + 1);
      } else if (inside && e.isFile() && READ.test(e.name)) found.push(at);
    }
  };
  await walk(folder, false, 0);
  return { found, more };
}

/** `in`: it is in the build; `unknown`: this change is about it, and there is no build of this code that could be read whole. Undefined when there is nothing to say. */
export async function leftIn(project: string, c: Pick<Changes, 'tree' | 'areas'>, folder: string | null): Promise<'in' | 'unknown' | undefined> {
  const holds = (await git(project, ['grep', '-l', '-z', '-F', HOOK, c.tree]).catch(() => '')).split('\0').filter(Boolean).map((f) => f.slice(f.indexOf(':') + 1));
  if (!holds.length || !folder) return undefined;
  const changed = c.areas.flatMap((a) => a.files).map((f) => f.path);
  const times = await Promise.all(changed.map((f) => stat(join(folder, f)).then((s) => s.mtimeMs, () => 0)));
  const since = Math.max(0, ...times);
  const { found, more } = await built(folder, since);
  let fresh = false, missed = more;
  for (const f of found) {
    const s = await stat(f).catch(() => null);
    // a build of older code says nothing about this one
    if (!s || s.mtimeMs < since) continue;
    const text = s.size <= MOST.bytes ? await readFile(f, 'utf8').catch(() => null) : null;
    if (text === null) { missed = true; continue; }
    fresh = true;
    if (text.includes(HOOK)) return 'in';
  }
  return (!fresh || missed) && changed.some((f) => holds.includes(f)) ? 'unknown' : undefined;
}
