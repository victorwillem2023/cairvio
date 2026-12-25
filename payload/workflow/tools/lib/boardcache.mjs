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

/** When this computer last changed a card. A list that was asked for before that is an old one, whoever writes it and whenever. */
const changedAt = (cacheDir, repo) => Math.max(0, ...targetsFor(cacheDir, repo).map((file) => {
  try { return Number(readFileSync(`${file}.changed`, 'utf8')) || 0; } catch { return 0; }
}));

/** Writes to the first place that takes it, or to every one that does. */
function put(files, text, every = false) {
  for (const file of files) {
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(tmp, text);
      renameSync(tmp, file);
      if (!every) return;
    } catch {
      try { rmSync(tmp, { force: true }); } catch { /* ignore cleanup error */ }
    }
  }
}

/** Reads cached raw GitHub cards if fresh within `ttlMs`; prefers the newest fresh target so a fallback write is never shadowed by an older primary. */
export function readBoardCache(cacheDir, repo, ttlMs = DEFAULT_TTL_MS, now = Date.now()) {
  let best = null;
  const changed = changedAt(cacheDir, repo);
  for (const file of targetsFor(cacheDir, repo)) {
    if (!existsSync(file)) continue;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      if (parsed?.version !== VERSION || parsed.repo !== repo || !Array.isArray(parsed.cards)) continue;
      if (typeof parsed.fetchedAt === 'number' && parsed.fetchedAt > changed && parsed.fetchedAt <= now && now - parsed.fetchedAt <= ttlMs) {
        if (!best || parsed.fetchedAt > best.fetchedAt) best = parsed;
      }
    } catch { /* ignore corrupt cache */ }
  }
  return best ? best.cards : null;
}

/** Keeps raw GitHub cards (in the temporary folder when the project's own can't be written). `asked`: when GitHub was asked for them. */
export const writeBoardCache = (cacheDir, repo, cards, asked = Date.now()) =>
  put(targetsFor(cacheDir, repo), JSON.stringify({ version: VERSION, repo, fetchedAt: asked, cards }));

/** After every change to the board: no list from before it counts any more, also one that is still on its way. */
export function clearBoardCache(cacheDir, repo, now = Date.now()) {
  const files = targetsFor(cacheDir, repo);
  put(files.map((file) => `${file}.changed`), String(now), true);
  // gone as well: a clock that is set back would make the old list look newer than the change
  for (const file of files) try { rmSync(file, { force: true }); } catch { /* then the time of the change holds it off */ }
}

/** Serves cached GitHub cards when fresh, else runs `fetch()` and populates the cache. */
export function cachedListCards(board, fresh, fetch) {
  const bypass = fresh || board?.cacheFresh === true;
  const cached = !bypass ? readBoardCache(board?.cacheDir, board?.repo) : null;
  if (cached) return cached;
  const asked = Date.now();
  const rows = fetch();
  writeBoardCache(board?.cacheDir, board?.repo, rows, asked);
  return rows;
}
