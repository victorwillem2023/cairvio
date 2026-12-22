// Build-loop worktree state: git paths, clean checks, immutable snapshots, atomic state and locking. Private to the git dir.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { matchesAny } from './glob.mjs';

export function git(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
export function gitOk(dir, ...args) {
  try { return git(dir, ...args); } catch { return null; }
}
export function gitBytes(dir, ...args) {
  return execFileSync('git', args, { cwd: dir, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
}
export function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}
export function fileBytes(dir, rel) {
  try { return readFileSync(join(dir, rel)); } catch { return null; }
}
export function fileHash(dir, rel) {
  const b = fileBytes(dir, rel);
  return b == null ? null : sha256(b);
}

export function loopPaths(dir) {
  const base = resolve(dir, git(dir, 'rev-parse', '--git-path', 'workflow-build-loop'));
  return { base, state: join(base, 'state.json'), lock: join(base, 'lock'), snapshots: join(base, 'snapshots'), events: join(base, 'events.jsonl') };
}
export function ensureLoopDir(dir) {
  const p = loopPaths(dir);
  mkdirSync(p.snapshots, { recursive: true });
  return p;
}

/** Refuses a second runner on the same worktree; stale locks whose pid is gone are cleared. */
export function acquireLoopLock(dir) {
  const p = ensureLoopDir(dir);
  const claim = () => {
    mkdirSync(p.lock);
    writeFileSync(join(p.lock, 'pid'), String(process.pid));
  };
  try { claim(); }
  catch (e) {
    if (e.code !== 'EEXIST') throw e;
    const pid = Number((() => { try { return readFileSync(join(p.lock, 'pid'), 'utf8').trim(); } catch { return ''; } })());
    let alive = false;
    if (Number.isInteger(pid) && pid > 0) { try { process.kill(pid, 0); alive = true; } catch (err) { alive = err.code === 'EPERM'; } }
    if (alive) throw new Error('Another build loop is running on this worktree (' + pid + ').');
    rmSync(p.lock, { recursive: true, force: true });
    claim();
  }
  return () => rmSync(p.lock, { recursive: true, force: true });
}

export function loadState(dir) {
  const p = loopPaths(dir);
  if (!existsSync(p.state)) return null;
  try { return JSON.parse(readFileSync(p.state, 'utf8')); }
  catch (e) { throw new Error('The build-loop state is not valid JSON: ' + e.message); }
}
export function saveState(dir, state) {
  const p = ensureLoopDir(dir);
  const tmp = p.state + '.' + process.pid + '.tmp';
  writeFileSync(tmp, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(tmp, p.state);
}
export function appendEvent(dir, event) {
  const p = ensureLoopDir(dir);
  const isUsageEvent = Boolean(event?.usage && ['dispatch-end', 'escalation-end', 'review-end'].includes(event.type));
  const session = isUsageEvent ? (event.session ?? (gitOk(dir, 'branch', '--show-current') || 'main')) : undefined;
  const record = isUsageEvent ? { ...event, session } : event;
  writeFileSync(p.events, JSON.stringify(record) + '\n', { flag: 'a', mode: 0o600 });
  if (isUsageEvent) {
    try {
      const common = resolve(dir, git(dir, 'rev-parse', '--git-common-dir'));
      writeFileSync(join(common, 'workflow-build-loop-usage.jsonl'), JSON.stringify(record) + '\n', { flag: 'a', mode: 0o600 });
    } catch { /* best effort mirror into shared git dir */ }
  }
}

/** A relative path is safe when it stays inside the worktree and no component is a symlink escape. */
export function assertSafePath(dir, rel) {
  if (typeof rel !== 'string' || !rel || isAbsolute(rel) || /^[a-zA-Z]:/.test(rel)) throw new Error('Unsafe path ' + rel);
  const norm = rel.replace(/\\/g, '/');
  if (norm.split('/').includes('..') || norm.startsWith('/')) throw new Error('Unsafe path ' + rel);
  const root = existsSync(dir) ? realpathSync(dir) : resolve(dir);
  const full = resolve(root, norm);
  const inside = relative(root, full);
  if (inside.startsWith('..') || isAbsolute(inside)) throw new Error('Path escapes the worktree: ' + rel);
  // every existing component must stay inside and must not be a symlink or junction
  let cur = root;
  for (const part of norm.split('/')) {
    cur = join(cur, part);
    if (!existsSync(cur)) break;
    const st = lstatSync(cur);
    if (st.isSymbolicLink()) throw new Error('Symlink escapes are not allowed: ' + rel);
    const rp = realpathSync(cur);
    const relReal = relative(root, rp);
    if (relReal.startsWith('..') || isAbsolute(relReal)) throw new Error('Path escapes the worktree: ' + rel);
  }
  return full;
}

/** Paths changed in the worktree against baseSha (staged, unstaged, deleted, untracked; node_modules ignored). */
export function workspacePaths(dir, baseSha) {
  const tracked = gitBytes(dir, 'diff', '--name-only', '-z', '--no-renames', baseSha)
    .toString('utf8').split('\0').filter(Boolean);
  const fresh = gitBytes(dir, 'ls-files', '--others', '--exclude-standard', '-z')
    .toString('utf8').split('\0').filter((f) => f && !/^node_modules\/?$/.test(f));
  return [...new Set([...tracked, ...fresh].map((p) => p.replace(/\\/g, '/')))].sort();
}

function contentOf(dir, rel) {
  assertSafePath(dir, rel);
  const at = join(dir, rel);
  if (!existsSync(at)) return { exists: false };
  const st = statSync(at);
  if (!st.isFile()) throw new Error('Only regular files may change: ' + rel);
  return { exists: true, content: readFileSync(at).toString('base64') };
}
/** Snapshot of every workspace change against baseSha. */
export function snapshotWorkspace(dir, baseSha) {
  const files = {};
  for (const rel of workspacePaths(dir, baseSha)) files[rel] = contentOf(dir, rel);
  return { baseSha, files };
}
export function snapshotDigest(snapshot) {
  const keys = Object.keys(snapshot.files ?? {}).sort();
  return sha256(JSON.stringify(keys.map((k) => [k, snapshot.files[k].exists ? sha256(Buffer.from(snapshot.files[k].content, 'base64')) : null])));
}
export function writeSnapshot(dir, id, snapshot) {
  const p = ensureLoopDir(dir);
  const file = join(p.snapshots, id + '.json');
  writeFileSync(file, JSON.stringify(snapshot), { mode: 0o600 });
  return id;
}
export function readSnapshot(dir, id) {
  return JSON.parse(readFileSync(join(loopPaths(dir).snapshots, id + '.json'), 'utf8'));
}
function baseFile(dir, baseSha, rel) {
  try { return gitBytes(dir, 'show', `${baseSha}:${rel}`); } catch { return null; }
}
/** Verifies the live worktree still matches a recorded snapshot (no concurrent owner edit). */
export function verifyWorkspace(dir, baseSha, expected) {
  if (gitOk(dir, 'rev-parse', 'HEAD') !== baseSha) return { ok: false, reason: 'head-changed' };
  let current;
  try { current = snapshotWorkspace(dir, baseSha); } catch (e) { return { ok: false, reason: e.message }; }
  if (snapshotDigest(current) !== snapshotDigest(expected)) return { ok: false, reason: 'workspace-changed', current };
  return { ok: true, current };
}

function restoreEntry(dir, baseSha, target, rel) {
  const full = assertSafePath(dir, rel);
  const recorded = Boolean(target.files && Object.hasOwn(target.files, rel));
  const want = recorded ? target.files[rel] : null;
  if (want?.exists) {
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, Buffer.from(want.content, 'base64'));
    return;
  }
  // An explicit { exists: false } entry means the target snapshot has the file deleted; only an unrecorded path falls back to base.
  if (!recorded) {
    const base = baseFile(dir, baseSha, rel);
    if (base != null) { mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, base); return; }
  }
  if (existsSync(full)) rmSync(full, { force: true });
}
/** Reverts only the named paths to a snapshot (or their base content), leaving every unrelated file untouched. */
export function restorePaths(dir, baseSha, target, paths = []) {
  for (const rel of paths) restoreEntry(dir, baseSha, target, rel);
  return snapshotWorkspace(dir, baseSha);
}
/** Restores changed files to target snapshot after confirming the live tree is expected; preserves unrelated files. */
export function restoreSnapshot(dir, baseSha, target, expected = null) {
  if (expected) {
    const v = verifyWorkspace(dir, baseSha, expected);
    if (!v.ok) throw new Error('Workspace changed outside the runner (' + v.reason + '); nothing was reset.');
  }
  const current = snapshotWorkspace(dir, baseSha);
  const paths = [...new Set([...Object.keys(current.files), ...Object.keys(target.files)])].sort();
  for (const rel of paths) restoreEntry(dir, baseSha, target, rel);
  const after = snapshotWorkspace(dir, baseSha);
  if (snapshotDigest(after) !== snapshotDigest(target)) throw new Error('Restore did not match the target snapshot.');
  return after;
}
export function removeIfEmpty(dir, rel) {
  const full = join(dir, rel);
  try { if (existsSync(full) && readdirSync(full).length === 0) rmSync(full, { recursive: true }); } catch { /* a folder with files stays */ }
}

/** Hashes of protected baseline files: config, gate tools, permissions, baselines, existing tests and the approved spec. */
export function protectedHashes(dir, baseSha, testGlobs, extra = []) {
  const globs = [
    'workflow/config.json', 'workflow/config/**', 'workflow/levels.json', 'workflow/tools/**', 'workflow/loosened-ok.json',
    'workflow/record', 'cairvio.json', '.cairvio/**', '.claude/settings*.json', '.github/workflows/**', ...testGlobs, ...extra,
  ];
  const tracked = gitBytes(dir, 'ls-files', '-z').toString('utf8').split('\0').filter(Boolean);
  const files = {};
  for (const rel of tracked) {
    if (!matchesAny(rel, globs)) continue;
    files[rel] = fileHash(dir, rel);
  }
  return files;
}
export function changedPathsSince(dir, baseSha, paths = null) {
  const now = workspacePaths(dir, baseSha);
  return paths ? now.filter((p) => paths.includes(p)) : now;
}
export function headSha(dir) { return git(dir, 'rev-parse', 'HEAD'); }
export function isSessionWorktree(dir) {
  const list = gitOk(dir, 'worktree', 'list', '--porcelain') ?? '';
  const main = resolve((list.split(/\r?\n/)[0] ?? '').replace(/^worktree /, '').trim() || dir);
  const real = (p) => { try { return realpathSync.native(p); } catch { return resolve(p); } };
  const same = real(main).toLowerCase() === real(dir).toLowerCase();
  const branch = gitOk(dir, 'branch', '--show-current');
  return { main, branch: branch || '', isSession: !same && Boolean(branch) };
}
