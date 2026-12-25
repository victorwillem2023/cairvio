// Short-TTL local disk cache for GitHub board issue lists so repeated board queries (--next, --room, --triage, --focus)
// do not re-fetch the entire GitHub issue history on every CLI invocation.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const VERSION = 1;
export const DEFAULT_TTL_MS = 30_000;

const slugOf = (repo) => createHash('sha1').update(String(repo ?? '').toLowerCase()).digest('hex').slice(0, 16);

function targetsFor(cacheDir, repo) {
  if (!cacheDir || !repo) return [];
  const name = `${slugOf(repo)}.json`;
  const primary = join(cacheDir, name);
  const fallback = join(tmpdir(), 'cairvio-board-cache', `${slugOf(cacheDir)}-${name}`);
  return [primary, fallback];
}

/** Reads cached raw GitHub cards if fresh within `ttlMs`; prefers the newest fresh target so a fallback write is never shadowed by an older primary. */
export function readBoardCache(cacheDir, repo, ttlMs = DEFAULT_TTL_MS, now = Date.now()) {
  let best = null;
  for (const file of targetsFor(cacheDir, repo)) {
    if (!existsSync(file)) continue;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      if (parsed?.version !== VERSION || parsed.repo !== repo || !Array.isArray(parsed.cards)) continue;
      if (typeof parsed.fetchedAt === 'number' && now - parsed.fetchedAt <= ttlMs) {
        if (!best || parsed.fetchedAt > best.fetchedAt) best = parsed;
      }
    } catch { /* ignore corrupt cache */ }
  }
  return best ? best.cards : null;
}

/** Persists raw GitHub cards to the cache directory (falling back to tmpdir when primary dir is read-only). */
export function writeBoardCache(cacheDir, repo, cards, now = Date.now()) {
  const targets = targetsFor(cacheDir, repo);
  if (!targets.length) return;
  const payload = JSON.stringify({ version: VERSION, repo, fetchedAt: now, cards });
  for (const file of targets) {
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(tmp, payload);
      renameSync(tmp, file);
      return;
    } catch {
      try { rmSync(tmp, { force: true }); } catch { /* ignore cleanup error */ }
    }
  }
}

/** Invalidates the cached card list for `repo` (called after any mutating board operation). */
export function clearBoardCache(cacheDir, repo) {
  for (const file of targetsFor(cacheDir, repo)) {
    try { if (existsSync(file)) rmSync(file, { force: true }); } catch { /* best-effort */ }
  }
}

/** Serves cached GitHub cards when fresh, else runs `fetch()` and populates the cache. */
export function cachedListCards(board, fresh, fetch) {
  const bypass = fresh || board?.cacheFresh === true;
  const cached = !bypass ? readBoardCache(board?.cacheDir, board?.repo) : null;
  if (cached) return cached;
  const rows = fetch();
  writeBoardCache(board?.cacheDir, board?.repo, rows);
  return rows;
}
