import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Changes } from '../shared/types';
import { git, inTurn } from './changes';

const WHO = { GIT_AUTHOR_NAME: 'Cairvio', GIT_AUTHOR_EMAIL: 'cairvio@localhost', GIT_COMMITTER_NAME: 'Cairvio', GIT_COMMITTER_EMAIL: 'cairvio@localhost', GIT_AUTHOR_DATE: '2000-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2000-01-01T00:00:00Z' };

const filesOf = (c: Changes) => c.areas.flatMap((a) => a.files);

/** Written by a program, so git's trouble with them says nothing: they are simply made again. */
const MADE = /(?:^|\/)(?:package-lock\.json|[^/]+\.lock|MAP\.md|baseline\.json)$/;

/**
 * The files two sessions change in the same place, by their names. Git tries the merge itself, on commits nothing points at,
 * so no folder and no branch changes. Two changes in one file that fit together are no clash.
 */
export async function clashing(project: string, a: Changes, b: Changes): Promise<string[]> {
  const theirs = new Set(filesOf(b).map((f) => f.path));
  const both = filesOf(a).filter((f) => theirs.has(f.path) && !MADE.test(f.path));
  if (!both.length) return [];
  const out = await inTurn(project, async () => {
    const commit = async (c: Changes) => (await git(project, ['commit-tree', c.tree, '-p', c.base, '-m', c.topic], WHO)).trim();
    const mine = await commit(a), other = await commit(b);
    return git(project, ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', mine, other])
      .catch((e: { code?: number; out?: string }) => { if (e.code === 1) return e.out ?? ''; if (e.code === 129) return null; throw e; });
  });
  if (out === null) return fileByFile(project, a, b, both);
  const hit = new Set(out.split('\0').slice(1).filter(Boolean));
  return both.filter((f) => hit.has(f.path)).map((f) => f.name);
}

/** Git before 2.38 can't try a whole merge without a folder, so there each file is tried by itself. */
async function fileByFile(project: string, a: Changes, b: Changes, both: ReturnType<typeof filesOf>): Promise<string[]> {
  const base = (await git(project, ['merge-base', a.base, b.base])).trim();
  const dir = await mkdtemp(join(tmpdir(), 'cairvio-'));
  try {
    const hit = await Promise.all(both.map(async (f, i) => {
      const [mine, was, other] = await Promise.all([a.tree, base, b.tree].map((t) => git(project, ['show', `${t}:${f.path}`]).catch(() => null)));
      if (mine === other || mine === was || other === was) return false;
      if (mine == null || other == null) return true;
      const files = await Promise.all([mine, was ?? '', other].map(async (text, side) => { const at = join(dir, `${i}-${side}`); await writeFile(at, text); return at; }));
      // it ends with the number of places that clash
      return git(project, ['merge-file', '-p', '-q', ...files]).then(() => false, () => true);
    }));
    return both.filter((_, i) => hit[i]).map((f) => f.name);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
