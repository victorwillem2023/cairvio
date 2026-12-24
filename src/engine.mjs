// Shared file-planning, validation, worktree locking, pre-write recovery backup, apply and restore engine.
// Used by update, init, new, sync, eject, module changes and adopt.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync,
  renameSync, rmSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { atomicWriteFile } from './config.mjs';
import { isHeld } from './locked.mjs';

const OWNERS = new Set(['distribution', 'machine', 'project', 'owner', 'integration']);
const win = process.platform === 'win32';

function sleepMs(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function repoIdOf(worktreeRoot) {
  const norm = resolve(worktreeRoot).replaceAll('\\', '/');
  return createHash('sha256').update(win ? norm.toLowerCase() : norm).digest('hex').slice(0, 16);
}

export function backupsDirFor(home, worktreeRoot) {
  return join(home, 'backups', repoIdOf(worktreeRoot));
}

function lockPathFor(home, worktreeRoot) {
  return join(home, 'locks', `${repoIdOf(worktreeRoot)}.lock`);
}

/** Acquires an exclusive lock for a worktree so concurrent mutating operations cannot interleave. */
export function acquireWorktreeLock(home, worktreeRoot, { timeoutMs = 10000 } = {}) {
  const lockFile = lockPathFor(home, worktreeRoot);
  mkdirSync(dirname(lockFile), { recursive: true });
  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      const fd = openSync(lockFile, 'wx', 0o600);
      writeFileSync(fd, JSON.stringify({ pid: process.pid, worktreeRoot, at: Date.now() }) + '\n');
      closeSync(fd);
      return () => { try { unlinkSync(lockFile); } catch { /* already released */ } };
    } catch (err) {
      if (!isHeld(err)) throw err;
      try {
        if (Date.now() - statSync(lockFile).mtimeMs > 5 * 60 * 1000) { unlinkSync(lockFile); continue; }
      } catch { /* raced */ }
      if (Date.now() >= deadline) {
        if (err.code !== 'EEXIST') throw err;
        throw Error(`Worktree is locked by another Cairvio operation (${lockFile}). Wait for it to finish or remove the stale lock.`);
      }
      sleepMs(40);
    }
  }
}

/** Validates a destination path against `root`, rejecting escapes, .git internals, and any symlink component. */
export function validateDestination(root, relPath, { scope = 'project' } = {}) {
  if (typeof relPath !== 'string' || !relPath.trim()) throw Error('Destination path must be a non-empty string.');
  if (isAbsolute(relPath)) throw Error('Destination path must be relative: ' + relPath);
  const abs = resolve(root, relPath);
  const rel = relative(root, abs);
  if (!rel || isAbsolute(rel)) throw Error('Invalid destination path: ' + relPath);
  const parts = rel.split(sep);
  if (parts.some(p => p === '..' || (scope === 'project' && p.toLowerCase() === '.git'))) {
    throw Error('Unsafe destination path: ' + relPath);
  }
  let cur = root;
  for (const part of parts) {
    cur = join(cur, part);
    const st = lstatSync(cur, { throwIfNoEntry: false });
    if (st?.isSymbolicLink()) throw Error('Refusing to operate through symbolic link: ' + relPath);
  }
  return { abs, rel: parts.join('/') };
}

/** Reads current file state { existed, data, mode, hash } or { existed: false, data: null, mode: null, hash: null }. */
export function snapshotFile(abs) {
  const st = lstatSync(abs, { throwIfNoEntry: false });
  if (!st) return { existed: false, data: null, mode: null, hash: null };
  if (st.isSymbolicLink()) throw Error('Refusing to read symbolic link: ' + abs);
  if (!st.isFile()) throw Error('Expected a regular file at: ' + abs);
  const data = readFileSync(abs);
  const mode = st.mode & 0o777;
  const hash = createHash('sha256').update(data).digest('hex');
  return { existed: true, data, mode, hash };
}

function readGitConfig(cwd, key) {
  const r = spawnSync('git', ['config', '--local', '--get', key], { cwd, encoding: 'utf8', windowsHide: true });
  if (r.status === 1) return null;
  if (r.error || r.status !== 0) throw r.error ?? Error((r.stderr || r.stdout || 'git config failed').trim());
  return r.stdout.trim();
}

function writeGitConfig(cwd, key, value) {
  if (value === null || value === undefined) {
    const r = spawnSync('git', ['config', '--local', '--unset', key], { cwd, encoding: 'utf8', windowsHide: true });
    if (r.status !== 0 && r.status !== 5) throw r.error ?? Error((r.stderr || r.stdout || 'git config --unset failed').trim());
  } else {
    execFileSync('git', ['config', '--local', key, String(value)], { cwd, encoding: 'utf8', windowsHide: true });
  }
}

function pruneEmptyParents(fileAbs, rootDir) {
  const normRoot = resolve(rootDir);
  const prefix = normRoot.endsWith(sep) ? normRoot : normRoot + sep;
  for (let d = dirname(fileAbs); d !== normRoot && d.startsWith(prefix); d = dirname(d)) {
    const parent = dirname(d);
    if (parent === d) break;
    if (existsSync(d) && readdirSync(d).length === 0) rmSync(d, { recursive: true });
    else break;
  }
}

function renameWithRetry(from, to) {
  for (let i = 0; i < 6; i++) {
    try { renameSync(from, to); return; }
    catch (err) {
      if (i === 5 || !['EPERM', 'EBUSY', 'EACCES'].includes(err?.code)) throw err;
      sleepMs(80 * (i + 1));
    }
  }
}

/**
 * Validates desired operations, checks destination safety and collisions, classifies ownership,
 * and returns an immutable plan object without modifying any files.
 */
export function buildPlan({ command, projectRoot, worktreeRoot, home, operations, allowHome = false }) {
  const seen = new Set();
  const entries = [];
  for (const op of operations) {
    if (op.kind === 'git-config') {
      if (!op.key || typeof op.key !== 'string') throw Error('git-config operation needs a key');
      const dedupeKey = 'git:' + op.key.toLowerCase();
      if (seen.has(dedupeKey)) throw Error('Duplicate git-config target in plan: ' + op.key);
      seen.add(dedupeKey);
      const oldValue = readGitConfig(worktreeRoot, op.key);
      const newValue = op.value === undefined ? null : op.value;
      entries.push({
        kind: 'git-config',
        owner: op.owner ?? 'integration',
        key: op.key,
        oldValue,
        newValue,
        action: oldValue === newValue ? 'noop' : (newValue === null ? 'unset' : 'set'),
      });
      continue;
    }
    if (!['write', 'delete'].includes(op.kind)) throw Error('Unsupported plan operation: ' + op.kind);
    const scope = op.scope ?? 'project';
    if (!['project', 'home'].includes(scope)) throw Error('Unsupported operation scope: ' + scope);
    if (scope === 'home' && !allowHome) throw Error('Home directory mutation requires explicit authorization: ' + op.path);
    const owner = op.owner ?? (scope === 'home' ? 'machine' : 'integration');
    if (!OWNERS.has(owner)) throw Error('Unknown ownership class: ' + owner);
    const root = scope === 'home' ? home : projectRoot;
    const { abs, rel } = validateDestination(root, op.path, { scope });
    const dedupeKey = `${scope}:${win ? rel.toLowerCase() : rel}`;
    if (seen.has(dedupeKey)) throw Error('Colliding destination in plan: ' + rel);
    seen.add(dedupeKey);

    const snap = snapshotFile(abs);
    if (op.expectedBeforeHash !== undefined && snap.hash !== op.expectedBeforeHash) {
      throw Error(`Hash mismatch for ${rel} before planning (file was modified externally).`);
    }
    if (op.kind === 'write') {
      const buf = Buffer.isBuffer(op.content) ? op.content : Buffer.from(String(op.content), 'utf8');
      const nextHash = createHash('sha256').update(buf).digest('hex');
      const nextMode = op.mode ?? snap.mode ?? 0o644;
      const action = !snap.existed ? 'create' : (snap.hash === nextHash && (win || snap.mode === nextMode) ? 'noop' : 'modify');
      entries.push({
        kind: 'write', scope, owner, path: rel, abs, action,
        existed: snap.existed, beforeData: snap.data, beforeMode: snap.mode, beforeHash: snap.hash,
        nextData: buf, nextMode, nextHash,
      });
    } else {
      const action = snap.existed ? 'delete' : 'noop';
      entries.push({
        kind: 'delete', scope, owner, path: rel, abs, action,
        existed: snap.existed, beforeData: snap.data, beforeMode: snap.mode, beforeHash: snap.hash,
        nextData: null, nextMode: null, nextHash: null,
      });
    }
  }
  return { command, projectRoot, worktreeRoot, home, entries };
}

/** Human-readable preview of a plan (used by --dry-run). */
export function formatPlan(plan) {
  const active = plan.entries.filter(e => e.action !== 'noop');
  if (!active.length) return `${plan.command}: no changes needed.`;
  const lines = [`${plan.command}: ${active.length} planned change${active.length === 1 ? '' : 's'}:`];
  for (const e of active) {
    if (e.kind === 'git-config') lines.push(`  [${e.owner}] git-config ${e.action} ${e.key}`);
    else lines.push(`  [${e.owner}] ${e.action.padEnd(6)} ${e.scope === 'home' ? '~/' : ''}${e.path}`);
  }
  return lines.join('\n');
}

/** Reads the latest recovery manifest for a worktree, or null if none exists. */
export function readLatestManifest(home, worktreeRoot) {
  const dir = backupsDirFor(home, worktreeRoot);
  const pointer = join(dir, 'latest.json');
  if (!existsSync(pointer)) return null;
  const { file } = JSON.parse(readFileSync(pointer, 'utf8'));
  const full = join(dir, file);
  if (!existsSync(full)) return null;
  return { path: full, pointer, manifest: JSON.parse(readFileSync(full, 'utf8')) };
}

function persistManifest(path, manifest) {
  const text = JSON.stringify(manifest, null, 2) + '\n';
  atomicWriteFile(path, text);
  // Verify persisted bytes parse back cleanly before proceeding
  const check = JSON.parse(readFileSync(path, 'utf8'));
  if (check.id !== manifest.id) throw Error('Recovery manifest verification failed.');
}

/** Merges two consecutive manifests into the second so one `cairvio restore` undoes both operations. */
export function combineManifests({ home, worktreeRoot, firstManifestPath, secondManifestPath, command }) {
  const release = acquireWorktreeLock(home, worktreeRoot);
  try {
    const first = JSON.parse(readFileSync(firstManifestPath, 'utf8'));
    const second = JSON.parse(readFileSync(secondManifestPath, 'utf8'));
    const keyOf = e => (e.kind === 'git-config' ? `git:${e.key.toLowerCase()}` : `${e.scope}:${win ? e.path.toLowerCase() : e.path}`);
    const byKey = new Map();
    const entries = [];
    for (const e of first.entries) {
      const copy = structuredClone(e);
      byKey.set(keyOf(copy), copy);
      entries.push(copy);
    }
    for (const e of second.entries) {
      const k = keyOf(e);
      if (byKey.has(k)) {
        const prev = byKey.get(k);
        if (e.kind === 'git-config') { prev.newValue = e.newValue; prev.applied = e.applied; }
        else { prev.afterHash = e.afterHash; prev.afterMode = e.afterMode; prev.kind = e.kind; prev.applied = e.applied; }
      } else {
        const copy = structuredClone(e);
        byKey.set(k, copy);
        entries.push(copy);
      }
    }
    const merged = { ...second, command: command ?? first.command, entries };
    persistManifest(secondManifestPath, merged);
    return merged;
  } finally {
    release();
  }
}

/**
 * Applies a validated plan with worktree locking, pre-write durable recovery manifest,
 * apply-time hash verification, per-step progress durability and post-apply verification.
 */
export function applyPlan(plan, { dryRun = false, onBeforeStep = null, onAfterStep = null } = {}) {
  const active = plan.entries.filter(e => e.action !== 'noop');
  if (dryRun) return { dryRun: true, changed: active.length, manifestPath: null, preview: formatPlan(plan) };
  if (!active.length) return { dryRun: false, changed: 0, manifestPath: null, preview: formatPlan(plan) };

  const release = acquireWorktreeLock(plan.home, plan.worktreeRoot);
  try {
    const existing = readLatestManifest(plan.home, plan.worktreeRoot);
    if (existing?.manifest.status === 'in_progress') {
      throw Error(`An unfinished Cairvio "${existing.manifest.command}" operation was detected. Run "cairvio restore" before making further changes.`);
    }

    // 1) Build and durably persist + verify recovery manifest BEFORE the very first write
    const backupDir = backupsDirFor(plan.home, plan.worktreeRoot);
    mkdirSync(backupDir, { recursive: true });
    const id = `${Date.now()}-${randomBytes(4).toString('hex')}`;
    const manifestFile = `${id}.json`;
    const manifestPath = join(backupDir, manifestFile);
    const manifest = {
      schemaVersion: 1,
      id,
      command: plan.command,
      projectRoot: plan.projectRoot,
      worktreeRoot: plan.worktreeRoot,
      status: 'in_progress',
      startedAt: new Date().toISOString(),
      completedAt: null,
      entries: active.map(e => e.kind === 'git-config'
        ? { kind: 'git-config', owner: e.owner, key: e.key, oldValue: e.oldValue, newValue: e.newValue, applied: false }
        : {
            kind: e.kind, scope: e.scope, owner: e.owner, path: e.path,
            existed: e.existed,
            beforeData: e.beforeData ? e.beforeData.toString('base64') : null,
            beforeMode: e.beforeMode,
            beforeHash: e.beforeHash,
            afterHash: e.nextHash,
            afterMode: e.nextMode,
            applied: false,
          }),
    };
    persistManifest(manifestPath, manifest);
    atomicWriteFile(join(backupDir, 'latest.json'), JSON.stringify({ id, file: manifestFile }) + '\n');

    // 2) Apply each step, re-checking beforeHash immediately before mutation and recording progress durably
    for (let i = 0; i < active.length; i++) {
      const op = active[i];
      const rec = manifest.entries[i];
      if (onBeforeStep) onBeforeStep(i, op);

      if (op.kind === 'git-config') {
        if (readGitConfig(plan.worktreeRoot, op.key) !== op.oldValue) {
          throw Error(`Git config "${op.key}" changed before apply.`);
        }
        writeGitConfig(plan.worktreeRoot, op.key, op.newValue);
        rec.applied = true;
        persistManifest(manifestPath, manifest);
      } else {
        const root = op.scope === 'home' ? plan.home : plan.projectRoot;
        const { abs } = validateDestination(root, op.path, { scope: op.scope });
        const now = snapshotFile(abs);
        if (now.hash !== op.beforeHash) {
          throw Error(`File "${op.path}" changed concurrently before apply.`);
        }
        if (op.kind === 'write') {
          mkdirSync(dirname(abs), { recursive: true });
          const tmp = `${abs}.cairvio-tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
          try {
            writeFileSync(tmp, op.nextData, { mode: op.nextMode });
            if (!win && op.nextMode) chmodSync(tmp, op.nextMode);
            renameWithRetry(tmp, abs);
          } catch (err) {
            try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
            throw err;
          }
          const verified = snapshotFile(abs);
          if (verified.hash !== op.nextHash) throw Error(`Post-write verification failed for ${op.path}`);
          rec.afterHash = verified.hash;
          rec.afterMode = verified.mode;
          rec.applied = true;
          persistManifest(manifestPath, manifest);
        } else {
          if (existsSync(abs)) {
            unlinkSync(abs);
            pruneEmptyParents(abs, root);
          }
          rec.afterHash = null;
          rec.applied = true;
          persistManifest(manifestPath, manifest);
        }
      }
      if (onAfterStep) onAfterStep(i, op);
    }

    manifest.status = 'completed';
    manifest.completedAt = new Date().toISOString();
    persistManifest(manifestPath, manifest);
    return { dryRun: false, changed: active.length, manifestPath, id };
  } finally {
    release();
  }
}

/**
 * Restores the latest operation for `worktreeRoot` (completed or interrupted).
 * Works even without a valid cairvio.json. Refuses to overwrite later edits.
 */
export function restoreLatest({ worktreeRoot, home, dryRun = false, onAfterStep = null }) {
  const release = acquireWorktreeLock(home, worktreeRoot);
  try {
    const found = readLatestManifest(home, worktreeRoot);
    if (!found) throw Error('No Cairvio recovery backup found for this worktree.');
    const { path: manifestPath, pointer, manifest } = found;
    if (manifest.status === 'restored') throw Error('The latest recovery backup was already restored.');

    // 1) Check for later user edits before touching any file
    const inProgress = manifest.status === 'in_progress';
    const conflicts = [];
    for (const entry of manifest.entries) {
      if (entry.kind === 'git-config') {
        const cur = readGitConfig(worktreeRoot, entry.key);
        const ok = (entry.applied || inProgress)
          ? (cur === entry.newValue || cur === entry.oldValue)
          : (cur === entry.oldValue);
        if (!ok) conflicts.push(`git config ${entry.key}`);
        continue;
      }
      const root = entry.scope === 'home' ? home : manifest.projectRoot;
      const { abs } = validateDestination(root, entry.path, { scope: entry.scope });
      const now = snapshotFile(abs);
      const ok = (entry.applied || inProgress)
        ? (now.hash === entry.afterHash || now.hash === entry.beforeHash)
        : (now.hash === entry.beforeHash);
      if (!ok) conflicts.push(entry.path);
    }
    if (conflicts.length) {
      throw Error('Restore stopped before writing. Files changed since the operation: ' + conflicts.join(', '));
    }

    const needsUndo = entry => {
      if (entry.applied) return true;
      if (!inProgress) return false;
      if (entry.kind === 'git-config') return readGitConfig(worktreeRoot, entry.key) === entry.newValue && entry.newValue !== entry.oldValue;
      const root = entry.scope === 'home' ? home : manifest.projectRoot;
      const { abs } = validateDestination(root, entry.path, { scope: entry.scope });
      const now = snapshotFile(abs);
      return now.hash === entry.afterHash && now.hash !== entry.beforeHash;
    };
    const toUndo = manifest.entries.filter(needsUndo);
    if (dryRun) {
      return { dryRun: true, count: toUndo.length, status: manifest.status, command: manifest.command, entries: toUndo };
    }

    // 2) Replay undo in reverse order, persisting progress after each step so interrupted restores can resume cleanly
    for (let i = manifest.entries.length - 1; i >= 0; i--) {
      const entry = manifest.entries[i];
      if (!needsUndo(entry)) continue;
      if (entry.kind === 'git-config') {
        writeGitConfig(worktreeRoot, entry.key, entry.oldValue);
      } else {
        const root = entry.scope === 'home' ? home : manifest.projectRoot;
        const { abs } = validateDestination(root, entry.path, { scope: entry.scope });
        if (!entry.existed) {
          if (existsSync(abs)) unlinkSync(abs);
          pruneEmptyParents(abs, root);
        } else {
          mkdirSync(dirname(abs), { recursive: true });
          const data = Buffer.from(entry.beforeData, 'base64');
          const tmp = `${abs}.cairvio-restore-${process.pid}-${randomBytes(4).toString('hex')}`;
          try {
            writeFileSync(tmp, data, { mode: entry.beforeMode ?? 0o644 });
            if (!win && entry.beforeMode) chmodSync(tmp, entry.beforeMode);
            renameWithRetry(tmp, abs);
          } catch (err) {
            try { rmSync(tmp, { force: true }); } catch { /* ignore */ }
            throw err;
          }
        }
      }
      entry.applied = false;
      persistManifest(manifestPath, manifest);
      if (onAfterStep) onAfterStep(i, entry);
    }

    manifest.status = 'restored';
    manifest.restoredAt = new Date().toISOString();
    persistManifest(manifestPath, manifest);
    rmSync(pointer, { force: true });
    return { dryRun: false, count: toUndo.length, command: manifest.command };
  } finally {
    release();
  }
}
