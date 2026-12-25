// Durable local SQLite store for Cairvio plan history (built-in node:sqlite, zero external dependencies).
import { existsSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createDecisionOps } from './history-decisions-store.mjs';
import { resolveHistoryTarget } from './history-id.mjs';
import { createPlanOps } from './history-plans-store.mjs';
import { createEmptyStore, HISTORY_SCHEMA_VERSION, HistoryConflictError, HistorySchemaError, verifyAndInitSchema } from './history-schema.mjs';
import { createSessionOps } from './history-sessions-store.mjs';

export { HISTORY_SCHEMA_VERSION, HistoryConflictError, HistorySchemaError };
const DEFAULT_BUSY_TIMEOUT_MS = 5000;

/**
 * Opens the local SQLite history store for `projectRoot`.
 * Read-only calls return an empty handle without allocating files when no database exists.
 */
export function openHistoryStore(projectRoot, { home, readonly = false, busyTimeoutMs = DEFAULT_BUSY_TIMEOUT_MS } = {}) {
  const target = resolveHistoryTarget(projectRoot, { home, create: !readonly });
  if (readonly && !target.exists) return createEmptyStore(target);

  const existedBefore = Boolean(target.dbPath && existsSync(target.dbPath));
  if (!readonly) mkdirSync(target.projectDir, { recursive: true, mode: 0o700 });

  let db;
  let activeSchemaVersion = HISTORY_SCHEMA_VERSION;
  try {
    db = new DatabaseSync(target.dbPath, { readOnly: readonly });
    db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.trunc(busyTimeoutMs))};`);
    db.exec('PRAGMA foreign_keys = ON;');
    activeSchemaVersion = verifyAndInitSchema(db, readonly, existedBefore);
    if (!readonly) db.exec('PRAGMA journal_mode = WAL;');
  } catch (err) {
    try { db?.close(); } catch { /* ignore */ }
    if (err instanceof HistorySchemaError) throw err;
    throw new HistorySchemaError(`Failed to open history database: ${err.message}`);
  }

  const inWriteTx = (fn) => {
    if (readonly) throw new Error('History store is read-only.');
    db.exec('BEGIN IMMEDIATE');
    try { const result = fn(); db.exec('COMMIT'); return result; }
    catch (err) { try { db.exec('ROLLBACK'); } catch { /* ignore */ } throw err; }
  };
  const appendEvent = ({ eventId, kind, origin, createdAt, sessionId = null, boardRepo = null, cardNumber = null, payload }) => {
    const info = db.prepare('INSERT INTO events (event_id, kind, origin, created_at, session_id, board_repo, card_number, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(eventId, kind, origin, createdAt, sessionId, boardRepo, cardNumber, JSON.stringify(payload));
    return Number(info.lastInsertRowid);
  };

  const ctx = { db, readonly, activeSchemaVersion, inWriteTx, appendEvent };
  const sessionOps = createSessionOps(ctx);
  const planOps = createPlanOps(ctx, sessionOps.getSession);
  const decisionOps = createDecisionOps(ctx);

  return {
    exists: true, readonly, projectId: target.projectId, dbPath: target.dbPath,
    ...planOps, ...sessionOps, ...decisionOps,
    close: () => db.close(),
  };
}
