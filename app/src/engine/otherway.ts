import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { git, mainOf } from './changes';
import { isWorktreeFolder, unlinkWorktreeModules } from './discard';
import { saveVersion } from './quick';
import type { MadeWith, QuickVersion } from '../shared/types';

/** What each kind of start brings that the other has no use for. It stays in the project's history. */
const OWN: Record<Exclude<MadeWith, 'plugin'>, string[]> = { code: ['src/index.ts', 'tests/index.test.ts', 'tsconfig.json', 'package-lock.json'], godot: ['game', 'tools/preview.mjs', 'tests/game.test.mjs'] };
type Json = Record<string, unknown>;
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8')) as Json;
const save = (file: string, what: Json) => writeFileSync(file, `${JSON.stringify(what, null, 2)}\n`);
const part = (o: Json, key: string) => (o[key] ?? {}) as Json;

/**
 * Gives the folder of one version the start of the other way: an empty Godot game, or an empty project for code. The project itself stays
 * as it is. The person's own Cairvio makes that start, in a folder that goes away again, so it is the same as for a new project.
 */
export async function startOther(folder: string, to: MadeWith, name: string, cairvio: (cwd: string, args: string[]) => Promise<unknown>, by: Record<string, string> = {}): Promise<void> {
  // what a plugin started stays in that (shared/ways.ts, canCompare)
  if (to === 'plugin') throw Error('A version can’t be made once more with a plugin yet.');
  const gone = OWN[to === 'godot' ? 'code' : 'godot'];
  // in the project itself the person can have made something there, and only what is saved can be found back
  const loose = (await git(folder, ['status', '--porcelain', '--', ...gone])).trim();
  if (loose) throw Error(`There is work in ${loose.split('\n')[0]!.trim().replace(/^\S+\s+/, '')} that isn’t saved in the history of your project yet, and this would take it away. Save it first. Nothing was changed.`);
  const aside = mkdtempSync(join(tmpdir(), 'cairvio-way-'));
  try {
    await cairvio(aside, ['new', name, '--lang', to === 'godot' ? 'godot' : 'typescript']);
    const from = join(aside, name);
    for (const old of gone) rmSync(join(folder, old), { recursive: true, force: true });
    for (const own of OWN[to]) if (existsSync(join(from, own))) await cp(join(from, own), join(folder, own), { recursive: true });
    const was = read(join(folder, 'package.json')), pack = read(join(from, 'package.json')), scripts = { ...part(was, 'scripts') };
    for (const old of ['dev', 'test', 'typecheck']) delete scripts[old];
    save(join(folder, 'package.json'), { ...was, scripts: { ...scripts, ...part(pack, 'scripts') }, ...(pack.devDependencies ? { devDependencies: { ...part(was, 'devDependencies'), ...part(pack, 'devDependencies') } } : {}) });
    // what the person decided in it stays; only what follows from how it is made changes
    const { roots: _roots, ...rules } = read(join(folder, 'cairvio.json')), next = read(join(from, 'cairvio.json')), { test: _test, testFiles: _files, typecheck: _types, ...commands } = part(rules, 'commands');
    save(join(folder, 'cairvio.json'), { ...rules, language: next.language, commands: { ...commands, ...part(next, 'commands') }, ...(next.roots ? { roots: next.roots } : {}) });
    const ignored = (at: string) => (existsSync(at) ? readFileSync(at, 'utf8').split(/\r?\n/).filter(Boolean) : []);
    writeFileSync(join(folder, '.gitignore'), `${[...new Set([...ignored(join(folder, '.gitignore')), ...ignored(join(from, '.gitignore'))])].join('\n')}\n`);
    // saved at once, so what the agent makes stands apart from it
    await saveVersion(folder, `Start it ${to === 'godot' ? 'in Godot' : 'from code'}`, by);
  } finally { rmSync(aside, { recursive: true, force: true }); }
}
/** Removes a quick-version worktree and its branch safely without touching the main project or its node_modules. */
export async function dropVersion(project: string, { folder, topic }: { folder: string; topic: string }): Promise<void> {
  if (isWorktreeFolder(project, folder)) {
    unlinkWorktreeModules(folder);
    await git(project, ['worktree', 'remove', '--force', folder]).catch(() => undefined);
    if (existsSync(folder) && isWorktreeFolder(project, folder)) {
      unlinkWorktreeModules(folder);
      if (!lstatSync(join(folder, 'node_modules'), { throwIfNoEntry: false })?.isSymbolicLink()) {
        rmSync(folder, { recursive: true, force: true });
      }
    }
    await git(project, ['worktree', 'prune']).catch(() => undefined);
  }
  if (topic) {
    const main = (await mainOf(project).catch(() => 'main')).replace(/^refs\/(?:heads|remotes\/origin)\//, '');
    if (topic !== main && topic !== 'main' && topic !== 'master') {
      await git(project, ['branch', '-D', topic]).catch(() => undefined);
    }
  }
}

/** Cleans up every rejected quick-version worktree and branch after the owner picks a winning first version. */
export async function dropRejectedVersions(project: string, versions: QuickVersion[], winnerSession: string): Promise<void> {
  for (const v of versions) {
    if (v.session !== winnerSession) await dropVersion(project, v).catch(() => undefined);
  }
}
