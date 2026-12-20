// Durable local SQLite store for Cairvio plan history (built-in node:sqlite, zero external dependencies).
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolveHistoryTarget } from './history-id.mjs';
import { canonicalizePlan } from './history-plan.mjs';

export const HISTORY_SCHEMA_VERSION = 1;
const DEFAULT_BUSY_TIMEOUT_MS = 5000;

export class HistorySchemaError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HistorySchemaError';
  }
}

export class HistoryConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HistoryConflictError';
  }
}

const SCHEMA_V1_SQL = `
  CREATE TABLE events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL,
    origin TEXT NOT NULL,
    created_at TEXT NOT NULL,
    session_id TEXT,
    board_repo TEXT,
    card_number INTEGER,
    payload_json TEXT NOT NULL
  );
  CREATE INDEX idx_events_card ON events(board_repo, card_number, seq);
  CREATE INDEX idx_events_session ON events(session_id, seq);

  CREATE TABLE plan_revisions (
    revision_id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    board_repo TEXT,
    card_number INTEGER,
    session_id TEXT,
    parent_revision_id TEXT REFERENCES plan_revisions(revision_id),
    kind TEXT NOT NULL,
    provenance TEXT NOT NULL,
    text TEXT NOT NULL,
    paths_json TEXT NOT NULL,
    digest TEXT NOT NULL,
    upstream_comment_id TEXT,
    created_at TEXT NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX idx_plan_card ON plan_revisions(board_repo, card_number, seq);
  CREATE INDEX idx_plan_session ON plan_revisions(session_id, seq);

  CREATE TABLE approvals (
    approval_id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    revision_id TEXT NOT NULL REFERENCES plan_revisions(revision_id),
    digest TEXT NOT NULL,
    authority TEXT NOT NULL,
    origin TEXT NOT NULL,
    approved_at TEXT NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX idx_approvals_revision ON approvals(revision_id, seq);

  CREATE TABLE sessions (
    session_id TEXT PRIMARY KEY,
    topic TEXT NOT NULL,
    start_commit TEXT NOT NULL,
    stacked_on_session_id TEXT,
    stacked_on_topic TEXT,
    status TEXT NOT NULL,
    pr_url TEXT,
    candidate_commit TEXT,
    landed_commit TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE session_cards (
    session_id TEXT NOT NULL REFERENCES sessions(session_id),
    board_repo TEXT NOT NULL,
    card_number INTEGER NOT NULL,
    pinned_revision_id TEXT REFERENCES plan_revisions(revision_id),
    PRIMARY KEY (session_id, board_repo, card_number)
  );
  CREATE INDEX idx_session_cards_card ON session_cards(board_repo, card_number);

  CREATE TABLE check_evidence (
    evidence_id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id),
    kind TEXT NOT NULL,
    plan_revision_id TEXT REFERENCES plan_revisions(revision_id),
    candidate_tree TEXT,
    candidate_commit TEXT,
    review_key TEXT,
    status TEXT NOT NULL,
    summary_json TEXT NOT NULL,
    recorded_at TEXT NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX idx_checks_session ON check_evidence(session_id, seq);

  CREATE TABLE deliveries (
    delivery_id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    session_id TEXT NOT NULL REFERENCES sessions(session_id),
    status TEXT NOT NULL,
    candidate_commit TEXT,
    landed_commit TEXT,
    pr_url TEXT,
    note TEXT,
    recorded_at TEXT NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX idx_deliveries_session ON deliveries(session_id, seq);
`;

const nowIso = () => new Date().toISOString();

function mapRevision(r) {
  return {
    revisionId: r.revision_id,
    eventId: r.event_id,
    boardRepo: r.board_repo,
    cardNumber: r.card_number,
    sessionId: r.session_id,
    parentRevisionId: r.parent_revision_id,
    kind: r.kind,
    provenance: r.provenance,
    text: r.text,
    paths: JSON.parse(r.paths_json),
    digest: r.digest,
    upstreamCommentId: r.upstream_comment_id,
    createdAt: r.created_at,
    seq: r.seq,
  };
}

function mapApproval(a) {
  return {
    approvalId: a.approval_id,
    eventId: a.event_id,
    revisionId: a.revision_id,
    digest: a.digest,
    authority: a.authority,
    origin: a.origin,
    approvedAt: a.approved_at,
    seq: a.seq,
  };
}

function mapEvent(e) {
  return {
    seq: e.seq,
    eventId: e.event_id,
    kind: e.kind,
    origin: e.origin,
    createdAt: e.created_at,
    sessionId: e.session_id,
    boardRepo: e.board_repo,
    cardNumber: e.card_number,
    payload: JSON.parse(e.payload_json),
  };
}

function mapCheck(c) {
  return {
    evidenceId: c.evidence_id,
    eventId: c.event_id,
    sessionId: c.session_id,
    kind: c.kind,
    planRevisionId: c.plan_revision_id,
    candidateTree: c.candidate_tree,
    candidateCommit: c.candidate_commit,
    reviewKey: c.review_key,
    status: c.status,
    summary: JSON.parse(c.summary_json),
    recordedAt: c.recorded_at,
    seq: c.seq,
  };
}

function mapDelivery(d) {
  return {
    deliveryId: d.delivery_id,
    eventId: d.event_id,
    sessionId: d.session_id,
    status: d.status,
    candidateCommit: d.candidate_commit,
    landedCommit: d.landed_commit,
    prUrl: d.pr_url,
    note: d.note,
    recordedAt: d.recorded_at,
    seq: d.seq,
  };
}

function createEmptyStore(target) {
  const readonlyErr = () => { throw new Error('History store is read-only.'); };
  return {
    exists: false,
    readonly: true,
    projectId: target.projectId,
    dbPath: target.dbPath,
    recordPlanRevision: readonlyErr,
    recordApproval: readonlyErr,
    bindSession: readonlyErr,
    recordCheckEvidence: readonlyErr,
    recordDelivery: readonlyErr,
    recordCustomEvent: readonlyErr,
    findRevisionByComment: () => null,
    getCardHistory: () => ({ revisions: [], approvals: [], sessions: [], events: [] }),
    getSession: () => null,
    close: () => {},
  };
}

const REQUIRED_SCHEMA = {
  events: ['seq', 'event_id', 'kind', 'origin', 'created_at', 'session_id', 'board_repo', 'card_number', 'payload_json'],
  plan_revisions: ['revision_id', 'event_id', 'board_repo', 'card_number', 'session_id', 'parent_revision_id', 'kind', 'provenance', 'text', 'paths_json', 'digest', 'upstream_comment_id', 'created_at', 'seq'],
  approvals: ['approval_id', 'event_id', 'revision_id', 'digest', 'authority', 'origin', 'approved_at', 'seq'],
  sessions: ['session_id', 'topic', 'start_commit', 'stacked_on_session_id', 'stacked_on_topic', 'status', 'pr_url', 'candidate_commit', 'landed_commit', 'created_at', 'updated_at'],
  session_cards: ['session_id', 'board_repo', 'card_number', 'pinned_revision_id'],
  check_evidence: ['evidence_id', 'event_id', 'session_id', 'kind', 'plan_revision_id', 'candidate_tree', 'candidate_commit', 'review_key', 'status', 'summary_json', 'recorded_at', 'seq'],
  deliveries: ['delivery_id', 'event_id', 'session_id', 'status', 'candidate_commit', 'landed_commit', 'pr_url', 'note', 'recorded_at', 'seq'],
};

function verifyRequiredTables(db) {
  const existing = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name),
  );
  for (const [name, cols] of Object.entries(REQUIRED_SCHEMA)) {
    if (!existing.has(name)) {
      throw new HistorySchemaError(`History database is missing required table "${name}".`);
    }
    const foundCols = new Set(db.prepare(`PRAGMA table_info(${name})`).all().map((r) => r.name));
    for (const col of cols) {
      if (!foundCols.has(col)) {
        throw new HistorySchemaError(`History database table "${name}" is missing required column "${col}".`);
      }
    }
  }
}

function verifyAndInitSchema(db, readonly, existedBefore) {
  try {
    const check = db.prepare('PRAGMA quick_check').get();
    if (!check || Object.values(check)[0] !== 'ok') {
      throw new HistorySchemaError('History database failed integrity check.');
    }
    if (readonly) {
      const ver = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
      if (ver > HISTORY_SCHEMA_VERSION) {
        throw new HistorySchemaError(`History database schema v${ver} is newer than supported v${HISTORY_SCHEMA_VERSION}.`);
      }
      if (ver !== HISTORY_SCHEMA_VERSION) {
        throw new HistorySchemaError(existedBefore ? 'History database has an unversioned or damaged schema.' : `Unsupported history database schema version: ${ver}.`);
      }
      verifyRequiredTables(db);
      return;
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      const ver = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
      if (ver > HISTORY_SCHEMA_VERSION) {
        throw new HistorySchemaError(`History database schema v${ver} is newer than supported v${HISTORY_SCHEMA_VERSION}.`);
      }
      if (ver === 0) {
        const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
        if (tables.length > 0 || existedBefore) {
          throw new HistorySchemaError('History database has an unversioned, empty, or damaged schema.');
        }
        db.exec(SCHEMA_V1_SQL);
        db.exec(`PRAGMA user_version = ${HISTORY_SCHEMA_VERSION}`);
      } else if (ver !== HISTORY_SCHEMA_VERSION) {
        throw new HistorySchemaError(`Unsupported history database schema version: ${ver}.`);
      } else {
        verifyRequiredTables(db);
      }
      db.exec('COMMIT');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  } catch (err) {
    if (err instanceof HistorySchemaError) throw err;
    throw new HistorySchemaError(`History database is unreadable or corrupt: ${err.message}`);
  }
}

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
  try {
    db = new DatabaseSync(target.dbPath, { readOnly: readonly });
    db.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.trunc(busyTimeoutMs))};`);
    db.exec('PRAGMA foreign_keys = ON;');
    verifyAndInitSchema(db, readonly, existedBefore);
    if (!readonly) db.exec('PRAGMA journal_mode = WAL;');
  } catch (err) {
    try { db?.close(); } catch { /* ignore */ }
    if (err instanceof HistorySchemaError) throw err;
    throw new HistorySchemaError(`Failed to open history database: ${err.message}`);
  }

  function inWriteTx(fn) {
    if (readonly) throw new Error('History store is read-only.');
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  function appendEvent({ eventId, kind, origin, createdAt, sessionId = null, boardRepo = null, cardNumber = null, payload }) {
    const info = db.prepare(`
      INSERT INTO events (event_id, kind, origin, created_at, session_id, board_repo, card_number, payload_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(eventId, kind, origin, createdAt, sessionId, boardRepo, cardNumber, JSON.stringify(payload));
    return Number(info.lastInsertRowid);
  }

  function recordPlanRevision({
    eventId = randomUUID(),
    origin,
    boardRepo = null,
    cardNumber = null,
    sessionId = null,
    parentRevisionId = null,
    expectedHeadRevisionId = undefined,
    allowFork = false,
    kind = 'board_plan',
    provenance = 'local_board_save',
    text,
    paths = [],
    upstreamCommentId = null,
    createdAt = nowIso(),
  }) {
    const canonical = canonicalizePlan({ text, paths });
    return inWriteTx(() => {
      const existingEvent = db.prepare('SELECT kind FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'plan_revision') {
          throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
        }
        const existing = db.prepare('SELECT * FROM plan_revisions WHERE event_id = ?').get(eventId);
        if (!existing
          || existing.digest !== canonical.digest
          || existing.board_repo !== boardRepo
          || existing.card_number !== cardNumber
          || existing.session_id !== sessionId
          || existing.parent_revision_id !== parentRevisionId
          || existing.kind !== kind
          || existing.provenance !== provenance
          || existing.upstream_comment_id !== upstreamCommentId) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with a different plan revision payload.`);
        }
        return mapRevision(existing);
      }

      if (expectedHeadRevisionId !== undefined) {
        const latest = db.prepare(`
          SELECT revision_id FROM plan_revisions
          WHERE board_repo IS ? AND card_number IS ? AND session_id IS ?
          ORDER BY seq DESC LIMIT 1
        `).get(boardRepo, cardNumber, sessionId);
        const currentHead = latest?.revision_id ?? null;
        if (currentHead !== expectedHeadRevisionId) {
          throw new HistoryConflictError(`Stale plan write: expected head ${expectedHeadRevisionId ?? 'none'}, found ${currentHead ?? 'none'}.`);
        }
      }
      if (parentRevisionId && !allowFork) {
        const sibling = db.prepare(`
          SELECT revision_id FROM plan_revisions
          WHERE parent_revision_id = ? AND board_repo IS ? AND card_number IS ? AND session_id IS ?
          LIMIT 1
        `).get(parentRevisionId, boardRepo, cardNumber, sessionId);
        if (sibling) {
          throw new HistoryConflictError(`Competing edit based on revision ${parentRevisionId}. Pass allowFork: true to record a fork.`);
        }
      }

      const revisionId = randomUUID();
      const seq = appendEvent({
        eventId,
        kind: 'plan_revision',
        origin,
        createdAt,
        sessionId,
        boardRepo,
        cardNumber,
        payload: { revisionId, parentRevisionId, kind, provenance, digest: canonical.digest, paths: canonical.paths, upstreamCommentId },
      });
      db.prepare(`
        INSERT INTO plan_revisions (
          revision_id, event_id, board_repo, card_number, session_id, parent_revision_id,
          kind, provenance, text, paths_json, digest, upstream_comment_id, created_at, seq
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        revisionId, eventId, boardRepo, cardNumber, sessionId, parentRevisionId,
        kind, provenance, canonical.text, JSON.stringify(canonical.paths), canonical.digest,
        upstreamCommentId, createdAt, seq,
      );
      return mapRevision(db.prepare('SELECT * FROM plan_revisions WHERE revision_id = ?').get(revisionId));
    });
  }

  function recordApproval({
    eventId = randomUUID(),
    origin,
    revisionId,
    digest,
    authority = 'workflow_recorded',
    approvedAt = nowIso(),
  }) {
    return inWriteTx(() => {
      const existingEvent = db.prepare('SELECT kind FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'plan_approval') {
          throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
        }
        const existing = db.prepare('SELECT * FROM approvals WHERE event_id = ?').get(eventId);
        if (!existing || existing.revision_id !== revisionId || existing.digest !== digest || existing.authority !== authority || existing.origin !== origin) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with a different approval payload.`);
        }
        return mapApproval(existing);
      }

      const rev = db.prepare('SELECT * FROM plan_revisions WHERE revision_id = ?').get(revisionId);
      if (!rev) throw new HistoryConflictError(`Unknown plan revision: ${revisionId}`);
      if (rev.digest !== digest) {
        throw new HistoryConflictError(`Approval digest mismatch for revision ${revisionId}.`);
      }

      const approvalId = randomUUID();
      const seq = appendEvent({
        eventId,
        kind: 'plan_approval',
        origin,
        createdAt: approvedAt,
        sessionId: rev.session_id,
        boardRepo: rev.board_repo,
        cardNumber: rev.card_number,
        payload: { approvalId, revisionId, digest, authority },
      });
      db.prepare(`
        INSERT INTO approvals (approval_id, event_id, revision_id, digest, authority, origin, approved_at, seq)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(approvalId, eventId, revisionId, digest, authority, origin, approvedAt, seq);
      return mapApproval(db.prepare('SELECT * FROM approvals WHERE approval_id = ?').get(approvalId));
    });
  }

  function bindSession({
    eventId = randomUUID(),
    origin,
    sessionId,
    topic,
    startCommit,
    stackedOnSessionId = null,
    stackedOnTopic = null,
    cards = [],
    createdAt = nowIso(),
  }) {
    return inWriteTx(() => {
      const payload = { sessionId, topic, startCommit, stackedOnSessionId, stackedOnTopic, cards };
      const existingEvent = db.prepare('SELECT kind, session_id, payload_json FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'session_bound'
          || existingEvent.session_id !== sessionId
          || existingEvent.payload_json !== JSON.stringify(payload)) {
          throw new HistoryConflictError(`Event ID ${eventId} is already used by a different event.`);
        }
        return getSession(sessionId);
      }

      for (const c of cards) {
        if (c.pinnedRevisionId != null) {
          const rev = db.prepare('SELECT board_repo, card_number FROM plan_revisions WHERE revision_id = ?').get(c.pinnedRevisionId);
          if (!rev) throw new HistoryConflictError(`Unknown pinned revision: ${c.pinnedRevisionId}`);
          if (rev.board_repo !== c.boardRepo || rev.card_number !== c.cardNumber) {
            throw new HistoryConflictError(`Pinned revision ${c.pinnedRevisionId} does not belong to ${c.boardRepo}#${c.cardNumber}.`);
          }
        }
      }

      appendEvent({
        eventId,
        kind: 'session_bound',
        origin,
        createdAt,
        sessionId,
        boardRepo: cards[0]?.boardRepo ?? null,
        cardNumber: cards[0]?.cardNumber ?? null,
        payload: { sessionId, topic, startCommit, stackedOnSessionId, stackedOnTopic, cards },
      });

      const existingSession = db.prepare('SELECT session_id FROM sessions WHERE session_id = ?').get(sessionId);
      if (!existingSession) {
        db.prepare(`
          INSERT INTO sessions (
            session_id, topic, start_commit, stacked_on_session_id, stacked_on_topic,
            status, pr_url, candidate_commit, landed_commit, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'active', NULL, NULL, NULL, ?, ?)
        `).run(sessionId, topic, startCommit, stackedOnSessionId, stackedOnTopic, createdAt, createdAt);
      } else {
        db.prepare(`
          UPDATE sessions SET topic = ?, stacked_on_session_id = COALESCE(?, stacked_on_session_id),
            stacked_on_topic = COALESCE(?, stacked_on_topic), updated_at = ?
          WHERE session_id = ?
        `).run(topic, stackedOnSessionId, stackedOnTopic, createdAt, sessionId);
      }

      const keepKeys = new Set(cards.map((c) => `${c.boardRepo}\0${c.cardNumber}`));
      const existingCards = db.prepare('SELECT board_repo, card_number FROM session_cards WHERE session_id = ?').all(sessionId);
      const delCard = db.prepare('DELETE FROM session_cards WHERE session_id = ? AND board_repo = ? AND card_number = ?');
      for (const ec of existingCards) {
        if (!keepKeys.has(`${ec.board_repo}\0${ec.card_number}`)) {
          delCard.run(sessionId, ec.board_repo, ec.card_number);
        }
      }
      const upsertCard = db.prepare(`
        INSERT INTO session_cards (session_id, board_repo, card_number, pinned_revision_id)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(session_id, board_repo, card_number)
        DO UPDATE SET pinned_revision_id = COALESCE(session_cards.pinned_revision_id, excluded.pinned_revision_id)
      `);
      for (const c of cards) {
        upsertCard.run(sessionId, c.boardRepo, c.cardNumber, c.pinnedRevisionId ?? null);
      }
      return getSession(sessionId);
    });
  }

  function recordCheckEvidence({
    eventId = randomUUID(),
    origin,
    sessionId,
    kind,
    planRevisionId = null,
    candidateTree = null,
    candidateCommit = null,
    reviewKey = null,
    status,
    summary = {},
    recordedAt = nowIso(),
  }) {
    return inWriteTx(() => {
      const existingEvent = db.prepare('SELECT kind, session_id FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'check_evidence' || existingEvent.session_id !== sessionId) {
          throw new HistoryConflictError(`Event ID ${eventId} is already used by a different event.`);
        }
        const existing = db.prepare('SELECT * FROM check_evidence WHERE event_id = ?').get(eventId);
        if (!existing
          || existing.kind !== kind
          || existing.status !== status
          || existing.plan_revision_id !== planRevisionId
          || existing.candidate_tree !== candidateTree
          || existing.candidate_commit !== candidateCommit
          || existing.review_key !== reviewKey
          || existing.summary_json !== JSON.stringify(summary)) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with different check evidence.`);
        }
        return mapCheck(existing);
      }

      const evidenceId = randomUUID();
      const seq = appendEvent({
        eventId,
        kind: 'check_evidence',
        origin,
        createdAt: recordedAt,
        sessionId,
        payload: { evidenceId, kind, planRevisionId, candidateTree, candidateCommit, reviewKey, status, summary },
      });
      db.prepare(`
        INSERT INTO check_evidence (
          evidence_id, event_id, session_id, kind, plan_revision_id,
          candidate_tree, candidate_commit, review_key, status, summary_json, recorded_at, seq
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        evidenceId, eventId, sessionId, kind, planRevisionId,
        candidateTree, candidateCommit, reviewKey, status, JSON.stringify(summary), recordedAt, seq,
      );
      return mapCheck(db.prepare('SELECT * FROM check_evidence WHERE evidence_id = ?').get(evidenceId));
    });
  }

  function recordDelivery({
    eventId = randomUUID(),
    origin,
    sessionId,
    status,
    candidateCommit = null,
    landedCommit = null,
    prUrl = null,
    note = null,
    recordedAt = nowIso(),
  }) {
    return inWriteTx(() => {
      const existingEvent = db.prepare('SELECT kind, session_id FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'delivery' || existingEvent.session_id !== sessionId) {
          throw new HistoryConflictError(`Event ID ${eventId} is already used by a different event.`);
        }
        const existing = db.prepare('SELECT * FROM deliveries WHERE event_id = ?').get(eventId);
        if (!existing || existing.status !== status || existing.candidate_commit !== candidateCommit || existing.landed_commit !== landedCommit || existing.pr_url !== prUrl || existing.note !== note) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with different delivery payload.`);
        }
        return mapDelivery(existing);
      }

      const deliveryId = randomUUID();
      const seq = appendEvent({
        eventId,
        kind: 'delivery',
        origin,
        createdAt: recordedAt,
        sessionId,
        payload: { deliveryId, status, candidateCommit, landedCommit, prUrl, note },
      });
      db.prepare(`
        INSERT INTO deliveries (
          delivery_id, event_id, session_id, status, candidate_commit, landed_commit, pr_url, note, recorded_at, seq
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(deliveryId, eventId, sessionId, status, candidateCommit, landedCommit, prUrl, note, recordedAt, seq);

      db.prepare(`
        UPDATE sessions
        SET status = ?,
            candidate_commit = COALESCE(?, candidate_commit),
            landed_commit = COALESCE(?, landed_commit),
            pr_url = COALESCE(?, pr_url),
            updated_at = ?
        WHERE session_id = ?
      `).run(status, candidateCommit, landedCommit, prUrl, recordedAt, sessionId);

      return mapDelivery(db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId));
    });
  }

  function getSession(sessionId) {
    const s = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId);
    if (!s) return null;
    const cards = db.prepare('SELECT board_repo, card_number, pinned_revision_id FROM session_cards WHERE session_id = ? ORDER BY board_repo, card_number').all(sessionId)
      .map((c) => ({ boardRepo: c.board_repo, cardNumber: c.card_number, pinnedRevisionId: c.pinned_revision_id }));
    const revisions = db.prepare('SELECT * FROM plan_revisions WHERE session_id = ? ORDER BY seq ASC').all(sessionId).map(mapRevision);
    const checks = db.prepare('SELECT * FROM check_evidence WHERE session_id = ? ORDER BY seq ASC').all(sessionId).map(mapCheck);
    const deliveries = db.prepare('SELECT * FROM deliveries WHERE session_id = ? ORDER BY seq ASC').all(sessionId).map(mapDelivery);
    return {
      sessionId: s.session_id,
      topic: s.topic,
      startCommit: s.start_commit,
      stackedOnSessionId: s.stacked_on_session_id,
      stackedOnTopic: s.stacked_on_topic,
      status: s.status,
      prUrl: s.pr_url,
      candidateCommit: s.candidate_commit,
      landedCommit: s.landed_commit,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
      cards,
      revisions,
      checks,
      deliveries,
    };
  }

  function getCardHistory(boardRepo, cardNumber) {
    const revisions = db.prepare('SELECT * FROM plan_revisions WHERE board_repo = ? AND card_number = ? ORDER BY seq ASC')
      .all(boardRepo, cardNumber).map(mapRevision);
    const approvals = db.prepare(`
      SELECT a.* FROM approvals a
      JOIN plan_revisions r ON r.revision_id = a.revision_id
      WHERE r.board_repo = ? AND r.card_number = ?
      ORDER BY a.seq ASC
    `).all(boardRepo, cardNumber).map(mapApproval);
    const sessionRows = db.prepare('SELECT DISTINCT session_id FROM session_cards WHERE board_repo = ? AND card_number = ? ORDER BY session_id ASC')
      .all(boardRepo, cardNumber);
    const sessions = sessionRows.map((r) => getSession(r.session_id)).filter(Boolean);
    const events = db.prepare(`
      SELECT * FROM events
      WHERE (board_repo = ? AND card_number = ?)
         OR session_id IN (SELECT session_id FROM session_cards WHERE board_repo = ? AND card_number = ?)
      ORDER BY seq ASC
    `).all(boardRepo, cardNumber, boardRepo, cardNumber).map(mapEvent);
    return { revisions, approvals, sessions, events };
  }

  function findRevisionByComment(boardRepo, cardNumber, upstreamCommentId) {
    if (!upstreamCommentId) return null;
    const row = db.prepare(`
      SELECT * FROM plan_revisions
      WHERE board_repo = ? AND card_number = ? AND upstream_comment_id = ?
      ORDER BY seq DESC LIMIT 1
    `).get(boardRepo, cardNumber, upstreamCommentId);
    return row ? mapRevision(row) : null;
  }

  function recordCustomEvent({
    eventId = randomUUID(),
    kind,
    origin,
    sessionId = null,
    boardRepo = null,
    cardNumber = null,
    payload = {},
    createdAt = nowIso(),
  }) {
    return inWriteTx(() => {
      const payloadJson = JSON.stringify(payload);
      const existing = db.prepare('SELECT * FROM events WHERE event_id = ?').get(eventId);
      if (existing) {
        if (existing.kind !== kind || existing.origin !== origin || existing.session_id !== sessionId
          || existing.board_repo !== boardRepo || existing.card_number !== cardNumber || existing.payload_json !== payloadJson) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with a different event payload.`);
        }
        return mapEvent(existing);
      }
      const seq = appendEvent({ eventId, kind, origin, createdAt, sessionId, boardRepo, cardNumber, payload });
      return mapEvent(db.prepare('SELECT * FROM events WHERE seq = ?').get(seq));
    });
  }

  return {
    exists: true,
    readonly,
    projectId: target.projectId,
    dbPath: target.dbPath,
    recordPlanRevision,
    recordApproval,
    bindSession,
    recordCheckEvidence,
    recordDelivery,
    recordCustomEvent,
    findRevisionByComment,
    getCardHistory,
    getSession,
    close: () => db.close(),
  };
}
