// The files of two commits put together by git, without a folder and without a branch that changes. Null when they clash.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** `from`: the commit both came from, `mine`: a commit on top of it, `other`: a later one. */
export function mergedTree(dir, from, mine, other) {
  const r = spawnSync('git', ['merge-tree', '--write-tree', '--no-messages', mine, other], { cwd: dir, encoding: 'utf8', windowsHide: true });
  // it ends with 1 on a clash: somebody settles that by hand, and nobody looked at how
  if (r.status === 0 || r.status === 1) return r.status === 0 ? /^[0-9a-f]{40,64}/.exec(r.stdout)?.[0] ?? null : null;
  return byHand(dir, from, mine, other);
}

/** The same for a git from before 2.38, in an index of its own. It follows no renames: a file that moved and changed counts as a clash. */
export function byHand(dir, from, mine, other) {
  const own = mkdtempSync(join(tmpdir(), 'cairvio-merge-'));
  const git = (args, more = {}) => execFileSync('git', args, { cwd: dir, windowsHide: true, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, GIT_INDEX_FILE: join(own, 'index') }, ...more });
  try {
    git(['read-tree', '-i', '-m', '--aggressive', from, mine, other]);
    const files = new Map();
    for (const line of git(['ls-files', '-u', '-z']).toString().split('\0').filter(Boolean)) {
      const [, mode, id, stage, path] = /^(\d+) (\w+) (\d)\t([^]*)$/.exec(line);
      files.set(path, { ...files.get(path), [stage]: { mode, id } });
    }
    for (const [path, { 1: was, 2: ours, 3: theirs }] of files) {
      // gone on one side, a link, another kind of file, or a project that says itself how this file is put together
      if (!was || !ours || !theirs || !/^100/.test(was.mode) || ours.mode !== was.mode || theirs.mode !== was.mode) return null;
      if (!git(['check-attr', '-z', 'merge', '--', path]).toString().endsWith('\0unspecified\0')) return null;
      const three = [ours, was, theirs].map(({ id }, i) => { const at = join(own, String(i)); writeFileSync(at, git(['cat-file', 'blob', id])); return at; });
      const together = spawnSync('git', ['merge-file', '-p', '-q', ...three], { cwd: dir, windowsHide: true, maxBuffer: 1 << 28 });
      if (together.status !== 0) return null;
      const id = git(['hash-object', '-w', '--stdin'], { input: together.stdout }).toString().trim();
      git(['update-index', '-z', '--index-info'], { input: `${was.mode} ${id}\t${path}\0` });
    }
    return git(['write-tree']).toString().trim();
  } catch { return null; } finally { rmSync(own, { recursive: true, force: true, maxRetries: 5 }); }
}
