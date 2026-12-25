import { codeMapOf } from '../engine/code-map';
import { codeAt } from '../engine/ideas';
import type { Linked } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const LINES = 160;

/** The map of the code. `family`: the project with the repos it is built on. */
export function handleCodeMap(handle: Handle, family: (project: string) => Promise<Pick<Linked, 'name' | 'path' | 'at' | 'root'>[]>) {
  handle('code-map', async (project: string) => codeMapOf(await family(project)));
  handle('code-map-file', async (project: string, folder: string, path: string) => {
    // only what stands on this map
    const { repos, places } = await codeMapOf(await family(project)), repo = repos.findIndex((r) => r.folder === folder);
    if (repo < 0 || !places.some((p) => p.file && p.repo === repo && p.path === path)) throw Error('This code isn’t on the map anymore.');
    return codeAt(folder, path, ['--cached', '--others', '--exclude-standard'], LINES);
  });
}
