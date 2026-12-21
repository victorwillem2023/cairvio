// Durable local SQLite store for Cairvio plan history (built-in node:sqlite, zero external dependencies).
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolveHistoryTarget } from './history-id.mjs';
import { assertSafePlanText, canonicalizePlan } from './history-plan.mjs';

export const HISTORY_SCHEMA_VERSION = 3;
const DEFAULT_BUSY_TIMEOUT_MS = 5000;
const VALID_DECISION_STATUSES = new Set(['proposed', 'approved', 'rejected', 'superseded']);
const VALID_DECISION_AUTHORITIES = new Set(['agent_suggestion', 'workflow_recorded', 'imported_board_marker']);
const VALID_LINK_RELATIONS = new Set(['assumes', 'depends_on', 'related']);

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

const SCHEMA_V2_SQL = `
  CREATE TABLE decisions (
    decision_id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    board_repo TEXT,
    card_number INTEGER,
    session_id TEXT REFERENCES sessions(session_id),
    plan_revision_id TEXT REFERENCES plan_revisions(revision_id),
    statement TEXT NOT NULL,
    status TEXT NOT NULL,
    authority TEXT NOT NULL,
    reason TEXT,
    evidence_json TEXT NOT NULL,
    supersedes_decision_id TEXT REFERENCES decisions(decision_id),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX idx_decisions_card ON decisions(board_repo, card_number, seq);
  CREATE INDEX idx_decisions_session ON decisions(session_id, seq);
  CREATE INDEX idx_decisions_rev ON decisions(plan_revision_id, seq);
`;

const SCHEMA_V3_SQL = `
  CREATE TABLE decision_links (
    link_id TEXT PRIMARY KEY,
    event_id TEXT NOT NULL UNIQUE,
    from_decision_id TEXT NOT NULL REFERENCES decisions(decision_id),
    to_decision_id TEXT NOT NULL REFERENCES decisions(decision_id),
    relation TEXT NOT NULL,
    reason TEXT,
    created_at TEXT NOT NULL,
    seq INTEGER NOT NULL
  );
  CREATE INDEX idx_decision_links_from ON decision_links(from_decision_id, seq);
  CREATE INDEX idx_decision_links_to ON decision_links(to_decision_id, seq);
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

function mapDecision(d) {
  return {
    decisionId: d.decision_id,
    eventId: d.event_id,
    boardRepo: d.board_repo,
    cardNumber: d.card_number,
    sessionId: d.session_id,
    planRevisionId: d.plan_revision_id,
    statement: d.statement,
    status: d.status,
    authority: d.authority,
    reason: d.reason,
    evidence: JSON.parse(d.evidence_json),
    supersedesDecisionId: d.supersedes_decision_id,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    seq: d.seq,
  };
}

function mapDecisionLink(l) {
  return {
    linkId: l.link_id,
    eventId: l.event_id,
    fromDecisionId: l.from_decision_id,
    toDecisionId: l.to_decision_id,
    relation: l.relation,
    reason: l.reason,
    createdAt: l.created_at,
    seq: l.seq,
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
    recordDecision: readonlyErr,
    transitionDecision: readonlyErr,
    listDecisions: () => [],
    linkDecisions: readonlyErr,
    listDecisionLinks: () => [],
    listSessions: () => [],
    exportAllRecords: () => ({
      events: [], planRevisions: [], approvals: [], sessions: [], sessionCards: [],
      checkEvidence: [], deliveries: [], decisions: [], decisionLinks: [],
    }),
    importAllRecords: readonlyErr,
    findRevisionByComment: () => null,
    getCardHistory: () => ({ revisions: [], approvals: [], sessions: [], events: [] }),
    getSession: () => null,
    close: () => {},
  };
}

const REQUIRED_SCHEMA_V1 = {
  events: ['seq', 'event_id', 'kind', 'origin', 'created_at', 'session_id', 'board_repo', 'card_number', 'payload_json'],
  plan_revisions: ['revision_id', 'event_id', 'board_repo', 'card_number', 'session_id', 'parent_revision_id', 'kind', 'provenance', 'text', 'paths_json', 'digest', 'upstream_comment_id', 'created_at', 'seq'],
  approvals: ['approval_id', 'event_id', 'revision_id', 'digest', 'authority', 'origin', 'approved_at', 'seq'],
  sessions: ['session_id', 'topic', 'start_commit', 'stacked_on_session_id', 'stacked_on_topic', 'status', 'pr_url', 'candidate_commit', 'landed_commit', 'created_at', 'updated_at'],
  session_cards: ['session_id', 'board_repo', 'card_number', 'pinned_revision_id'],
  check_evidence: ['evidence_id', 'event_id', 'session_id', 'kind', 'plan_revision_id', 'candidate_tree', 'candidate_commit', 'review_key', 'status', 'summary_json', 'recorded_at', 'seq'],
  deliveries: ['delivery_id', 'event_id', 'session_id', 'status', 'candidate_commit', 'landed_commit', 'pr_url', 'note', 'recorded_at', 'seq'],
};

const REQUIRED_SCHEMA_V2 = {
  ...REQUIRED_SCHEMA_V1,
  decisions: ['decision_id', 'event_id', 'board_repo', 'card_number', 'session_id', 'plan_revision_id', 'statement', 'status', 'authority', 'reason', 'evidence_json', 'supersedes_decision_id', 'created_at', 'updated_at', 'seq'],
};

const REQUIRED_SCHEMA_V3 = {
  ...REQUIRED_SCHEMA_V2,
  decision_links: ['link_id', 'event_id', 'from_decision_id', 'to_decision_id', 'relation', 'reason', 'created_at', 'seq'],
};

function verifyRequiredTables(db, schema) {
  const existing = new Set(
    db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name),
  );
  for (const [name, cols] of Object.entries(schema)) {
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
      if (ver === 1) {
        verifyRequiredTables(db, REQUIRED_SCHEMA_V1);
        return 1;
      }
      if (ver === 2) {
        verifyRequiredTables(db, REQUIRED_SCHEMA_V2);
        return 2;
      }
      if (ver === HISTORY_SCHEMA_VERSION) {
        verifyRequiredTables(db, REQUIRED_SCHEMA_V3);
        return HISTORY_SCHEMA_VERSION;
      }
      throw new HistorySchemaError(existedBefore ? 'History database has an unversioned or damaged schema.' : `Unsupported history database schema version: ${ver}.`);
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
        db.exec(SCHEMA_V2_SQL);
        db.exec(SCHEMA_V3_SQL);
        db.exec(`PRAGMA user_version = ${HISTORY_SCHEMA_VERSION}`);
      } else if (ver === 1) {
        verifyRequiredTables(db, REQUIRED_SCHEMA_V1);
        db.exec(SCHEMA_V2_SQL);
        db.exec(SCHEMA_V3_SQL);
        db.exec(`PRAGMA user_version = ${HISTORY_SCHEMA_VERSION}`);
      } else if (ver === 2) {
        verifyRequiredTables(db, REQUIRED_SCHEMA_V2);
        db.exec(SCHEMA_V3_SQL);
        db.exec(`PRAGMA user_version = ${HISTORY_SCHEMA_VERSION}`);
      } else if (ver === HISTORY_SCHEMA_VERSION) {
        verifyRequiredTables(db, REQUIRED_SCHEMA_V3);
      } else {
        throw new HistorySchemaError(`Unsupported history database schema version: ${ver}.`);
      }
      db.exec('COMMIT');
      return HISTORY_SCHEMA_VERSION;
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

  function assertValidDecisionAuthority(status, authority) {
    if (!VALID_DECISION_STATUSES.has(status)) {
      throw new HistoryConflictError(`Unsupported decision status: ${status}`);
    }
    if (!VALID_DECISION_AUTHORITIES.has(authority)) {
      throw new HistoryConflictError(`Unsupported decision authority: ${authority}`);
    }
    if (authority === 'agent_suggestion' && status !== 'proposed') {
      throw new HistoryConflictError('Agent suggestions must remain proposed and cannot self-approve, reject, or supersede decisions.');
    }
  }

  function recordDecision({
    eventId = randomUUID(),
    origin,
    boardRepo = null,
    cardNumber = null,
    sessionId = null,
    planRevisionId = null,
    statement,
    status = 'proposed',
    authority = 'agent_suggestion',
    reason = null,
    evidence = {},
    supersedesDecisionId = null,
    createdAt = nowIso(),
  }) {
    assertValidDecisionAuthority(status, authority);
    const cleanStatement = String(statement ?? '').trim().toWellFormed();
    if (!cleanStatement) throw new HistoryConflictError('Decision statement cannot be empty.');
    assertSafePlanText(cleanStatement);
    const cleanReason = reason != null ? String(reason).trim().toWellFormed() : null;
    if (cleanReason) assertSafePlanText(cleanReason);
    const evidenceJson = JSON.stringify(evidence ?? {});

    return inWriteTx(() => {
      const creationPayload = {
        statement: cleanStatement,
        status,
        authority,
        reason: cleanReason,
        boardRepo,
        cardNumber,
        sessionId,
        planRevisionId,
        supersedesDecisionId,
        evidence: evidence ?? {},
      };
      const existingEvent = db.prepare('SELECT kind, payload_json FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'decision_recorded') {
          throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
        }
        const saved = JSON.parse(existingEvent.payload_json);
        const { decisionId: _ignored, ...savedComparable } = saved;
        if (JSON.stringify(savedComparable) !== JSON.stringify(creationPayload)) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with a different decision payload.`);
        }
        const existing = db.prepare('SELECT * FROM decisions WHERE event_id = ?').get(eventId);
        if (!existing) throw new HistoryConflictError(`Event ID ${eventId} has no matching decision row.`);
        return mapDecision(existing);
      }

      const activeRevForSessionCard = (sid, repo, cardNum) => {
        if (!sid || !repo || cardNum == null) return null;
        const adopted = db.prepare(
          "SELECT payload_json FROM events WHERE kind = 'plan_adopted' AND session_id = ? AND board_repo = ? AND card_number = ? ORDER BY seq DESC LIMIT 1",
        ).get(sid, repo, Number(cardNum));
        if (adopted) {
          try {
            const p = JSON.parse(adopted.payload_json);
            if (p?.adoptedRevisionId) return p.adoptedRevisionId;
          } catch { /* fall through */ }
        }
        const pin = db.prepare(
          'SELECT pinned_revision_id FROM session_cards WHERE session_id = ? AND board_repo = ? AND card_number = ?',
        ).get(sid, repo, Number(cardNum));
        return pin?.pinned_revision_id ?? null;
      };

      let supersededRow = null;
      const activeRevId = activeRevForSessionCard(sessionId, boardRepo, cardNumber);
      if (supersedesDecisionId) {
        supersededRow = db.prepare('SELECT decision_id, board_repo, card_number, session_id, plan_revision_id, status FROM decisions WHERE decision_id = ?').get(supersedesDecisionId);
        if (!supersededRow) throw new HistoryConflictError(`Unknown superseded decision: ${supersedesDecisionId}`);
        if (supersededRow.status !== 'approved') {
          throw new HistoryConflictError(`Cannot supersede decision ${supersedesDecisionId} because its status is "${supersededRow.status}" (expected "approved").`);
        }
        if (boardRepo && supersededRow.board_repo && supersededRow.board_repo !== boardRepo) {
          throw new HistoryConflictError(`Superseded decision ${supersedesDecisionId} belongs to a different board repository.`);
        }
        if (cardNumber != null && supersededRow.card_number != null && Number(supersededRow.card_number) !== Number(cardNumber)) {
          throw new HistoryConflictError(`Superseded decision ${supersedesDecisionId} belongs to a different card.`);
        }
        if (supersededRow.session_id != null && supersededRow.session_id !== sessionId) {
          throw new HistoryConflictError(`Cannot supersede decision ${supersedesDecisionId} belonging to another session.`);
        }
        if (sessionId != null && activeRevId != null && supersededRow.session_id == null && supersededRow.plan_revision_id != null && supersededRow.plan_revision_id !== activeRevId) {
          throw new HistoryConflictError(`Superseded decision ${supersedesDecisionId} belongs to an obsolete plan revision (${supersededRow.plan_revision_id.slice(0, 8)}); session active revision is ${activeRevId.slice(0, 8)}.`);
        }
        if (status === 'approved' && sessionId != null && supersededRow.session_id == null) {
          const alreadyLocal = db.prepare(
            "SELECT decision_id FROM decisions WHERE session_id = ? AND supersedes_decision_id = ? AND status = 'approved'",
          ).get(sessionId, supersedesDecisionId);
          if (alreadyLocal) {
            throw new HistoryConflictError(`Decision ${supersedesDecisionId} is already superseded in session ${sessionId}.`);
          }
        }
      }

      const decisionId = randomUUID();
      const seq = appendEvent({
        eventId,
        kind: 'decision_recorded',
        origin,
        createdAt,
        sessionId,
        boardRepo,
        cardNumber,
        payload: { decisionId, ...creationPayload },
      });
      db.prepare(`
        INSERT INTO decisions (
          decision_id, event_id, board_repo, card_number, session_id, plan_revision_id,
          statement, status, authority, reason, evidence_json, supersedes_decision_id,
          created_at, updated_at, seq
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        decisionId, eventId, boardRepo, cardNumber, sessionId, planRevisionId,
        cleanStatement, status, authority, cleanReason, evidenceJson, supersedesDecisionId,
        createdAt, createdAt, seq,
      );

      // Only mark the superseded row globally superseded when both are board-level or both belong to the same session.
      // A session-local replacement of a shared board decision stays scoped to its session so sibling sessions keep their baseline.
      if (status === 'approved' && supersedesDecisionId && supersededRow && (sessionId == null || supersededRow.session_id === sessionId)) {
        db.prepare(`
          UPDATE decisions
          SET status = 'superseded',
              authority = CASE WHEN authority = 'agent_suggestion' THEN ? ELSE authority END,
              updated_at = ?
          WHERE decision_id = ?
        `).run(authority, createdAt, supersedesDecisionId);
      }
      return mapDecision(db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId));
    });
  }

  function transitionDecision({
    eventId = randomUUID(),
    origin,
    decisionId,
    status,
    authority,
    reason = null,
    evidence = undefined,
    transitionedAt = nowIso(),
  }) {
    if (authority === 'agent_suggestion') {
      throw new HistoryConflictError('Agent suggestions cannot transition existing decisions.');
    }
    assertValidDecisionAuthority(status, authority);
    const cleanReason = reason != null ? String(reason).trim().toWellFormed() : null;
    if (cleanReason) assertSafePlanText(cleanReason);

    return inWriteTx(() => {
      const payload = { decisionId, status, authority, reason: cleanReason, ...(evidence !== undefined ? { evidence } : {}) };
      const existingEvent = db.prepare('SELECT kind, payload_json FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'decision_transitioned' || existingEvent.payload_json !== JSON.stringify(payload)) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with a different decision transition.`);
        }
        const cur = db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId);
        if (!cur) throw new HistoryConflictError(`Unknown decision: ${decisionId}`);
        return mapDecision(cur);
      }

      const target = db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId);
      if (!target) throw new HistoryConflictError(`Unknown decision: ${decisionId}`);
      if (target.status !== 'proposed') {
        throw new HistoryConflictError(`Decision ${decisionId} is already "${target.status}" and cannot be transitioned to "${status}".`);
      }

      const activeRevForSessionCard = (sid, repo, cardNum) => {
        if (!sid || !repo || cardNum == null) return null;
        const adopted = db.prepare(
          "SELECT payload_json FROM events WHERE kind = 'plan_adopted' AND session_id = ? AND board_repo = ? AND card_number = ? ORDER BY seq DESC LIMIT 1",
        ).get(sid, repo, Number(cardNum));
        if (adopted) {
          try {
            const p = JSON.parse(adopted.payload_json);
            if (p?.adoptedRevisionId) return p.adoptedRevisionId;
          } catch { /* fall through */ }
        }
        const pin = db.prepare(
          'SELECT pinned_revision_id FROM session_cards WHERE session_id = ? AND board_repo = ? AND card_number = ?',
        ).get(sid, repo, Number(cardNum));
        return pin?.pinned_revision_id ?? null;
      };

      let supersededRow = null;
      if (status === 'approved') {
        const activeRevId = activeRevForSessionCard(target.session_id, target.board_repo, target.card_number);
        if (activeRevId != null && target.plan_revision_id != null && target.plan_revision_id !== activeRevId) {
          throw new HistoryConflictError(
            `Cannot approve stale proposal ${decisionId} from plan revision ${target.plan_revision_id.slice(0, 8)} (active revision is ${activeRevId.slice(0, 8)}). Reject the stale proposal or re-propose against the active revision.`,
          );
        }
        if (target.supersedes_decision_id) {
          supersededRow = db.prepare('SELECT decision_id, board_repo, card_number, session_id, plan_revision_id, status FROM decisions WHERE decision_id = ?').get(target.supersedes_decision_id);
          if (!supersededRow) {
            throw new HistoryConflictError(`Unknown superseded decision: ${target.supersedes_decision_id}`);
          }
          if (supersededRow.status !== 'approved') {
            throw new HistoryConflictError(`Superseded decision ${target.supersedes_decision_id} is no longer active (status: "${supersededRow.status}").`);
          }
          if (supersededRow.session_id != null && supersededRow.session_id !== target.session_id) {
            throw new HistoryConflictError(`Cannot supersede decision ${target.supersedes_decision_id} belonging to another session.`);
          }
          if (activeRevId != null && supersededRow.session_id == null && supersededRow.plan_revision_id != null && supersededRow.plan_revision_id !== activeRevId) {
            throw new HistoryConflictError(`Superseded decision ${target.supersedes_decision_id} is no longer part of active plan revision ${activeRevId.slice(0, 8)}.`);
          }
          if (target.session_id != null && supersededRow.session_id == null) {
            const alreadyLocal = db.prepare(
              "SELECT decision_id FROM decisions WHERE session_id = ? AND supersedes_decision_id = ? AND status = 'approved' AND decision_id != ?",
            ).get(target.session_id, target.supersedes_decision_id, decisionId);
            if (alreadyLocal) {
              throw new HistoryConflictError(`Decision ${target.supersedes_decision_id} is already superseded in session ${target.session_id}.`);
            }
          }
        }
      }

      appendEvent({
        eventId,
        kind: 'decision_transitioned',
        origin,
        createdAt: transitionedAt,
        sessionId: target.session_id,
        boardRepo: target.board_repo,
        cardNumber: target.card_number,
        payload,
      });

      const nextEvidenceJson = evidence !== undefined ? JSON.stringify(evidence) : target.evidence_json;
      const nextReason = cleanReason !== null ? cleanReason : target.reason;
      db.prepare(`
        UPDATE decisions
        SET status = ?, authority = ?, reason = ?, evidence_json = ?, updated_at = ?
        WHERE decision_id = ?
      `).run(status, authority, nextReason, nextEvidenceJson, transitionedAt, decisionId);

      if (status === 'approved' && target.supersedes_decision_id && supersededRow && (target.session_id == null || supersededRow.session_id === target.session_id)) {
        db.prepare(`
          UPDATE decisions
          SET status = 'superseded',
              authority = CASE WHEN authority = 'agent_suggestion' THEN ? ELSE authority END,
              updated_at = ?
          WHERE decision_id = ?
        `).run(authority, transitionedAt, target.supersedes_decision_id);
      }
      return mapDecision(db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId));
    });
  }

  function listDecisions({ boardRepo = null, cardNumber = null, sessionId = null } = {}) {
    if (activeSchemaVersion < 2) return [];
    const clauses = [];
    const params = [];
    if (sessionId != null) {
      clauses.push('session_id = ?');
      params.push(sessionId);
    }
    if (boardRepo != null && cardNumber != null) {
      clauses.push('((board_repo = ? AND card_number = ?) OR session_id IN (SELECT session_id FROM session_cards WHERE board_repo = ? AND card_number = ?))');
      params.push(boardRepo, Number(cardNumber), boardRepo, Number(cardNumber));
    } else if (boardRepo != null) {
      clauses.push('board_repo = ?');
      params.push(boardRepo);
    } else if (cardNumber != null) {
      clauses.push('card_number = ?');
      params.push(Number(cardNumber));
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    return db.prepare(`SELECT * FROM decisions ${where} ORDER BY seq ASC`).all(...params).map(mapDecision);
  }

  function linkDecisions({
    eventId = randomUUID(),
    origin,
    fromDecisionId,
    toDecisionId,
    relation = 'assumes',
    reason = null,
    createdAt = nowIso(),
  }) {
    if (!VALID_LINK_RELATIONS.has(relation)) {
      throw new HistoryConflictError(`Unsupported decision link relation: ${relation}`);
    }
    if (!fromDecisionId || !toDecisionId || fromDecisionId === toDecisionId) {
      throw new HistoryConflictError('Decision link requires two distinct decision IDs.');
    }
    const cleanReason = reason != null ? String(reason).trim().toWellFormed() : null;
    if (cleanReason) assertSafePlanText(cleanReason);

    return inWriteTx(() => {
      const payload = { fromDecisionId, toDecisionId, relation, reason: cleanReason };
      const existingEvent = db.prepare('SELECT kind, payload_json FROM events WHERE event_id = ?').get(eventId);
      if (existingEvent) {
        if (existingEvent.kind !== 'decision_linked') {
          throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
        }
        const saved = JSON.parse(existingEvent.payload_json);
        const { linkId: _ignored, ...savedComparable } = saved;
        if (JSON.stringify(savedComparable) !== JSON.stringify(payload)) {
          throw new HistoryConflictError(`Event ID ${eventId} was reused with a different decision link payload.`);
        }
        const existing = db.prepare('SELECT * FROM decision_links WHERE event_id = ?').get(eventId);
        if (!existing) throw new HistoryConflictError(`Event ID ${eventId} has no matching decision link row.`);
        return mapDecisionLink(existing);
      }

      const fromRow = db.prepare('SELECT decision_id, session_id, board_repo, card_number FROM decisions WHERE decision_id = ?').get(fromDecisionId);
      if (!fromRow) throw new HistoryConflictError(`Unknown source decision: ${fromDecisionId}`);
      const toRow = db.prepare('SELECT decision_id FROM decisions WHERE decision_id = ?').get(toDecisionId);
      if (!toRow) throw new HistoryConflictError(`Unknown target decision: ${toDecisionId}`);

      const linkId = randomUUID();
      const seq = appendEvent({
        eventId,
        kind: 'decision_linked',
        origin,
        createdAt,
        sessionId: fromRow.session_id,
        boardRepo: fromRow.board_repo,
        cardNumber: fromRow.card_number,
        payload: { linkId, ...payload },
      });
      db.prepare(`
        INSERT INTO decision_links (link_id, event_id, from_decision_id, to_decision_id, relation, reason, created_at, seq)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(linkId, eventId, fromDecisionId, toDecisionId, relation, cleanReason, createdAt, seq);
      return mapDecisionLink(db.prepare('SELECT * FROM decision_links WHERE link_id = ?').get(linkId));
    });
  }

  function listDecisionLinks({ fromDecisionId = null, toDecisionId = null, decisionId = null } = {}) {
    if (activeSchemaVersion < 3) return [];
    const clauses = [];
    const params = [];
    if (decisionId != null) {
      clauses.push('(from_decision_id = ? OR to_decision_id = ?)');
      params.push(decisionId, decisionId);
    }
    if (fromDecisionId != null) {
      clauses.push('from_decision_id = ?');
      params.push(fromDecisionId);
    }
    if (toDecisionId != null) {
      clauses.push('to_decision_id = ?');
      params.push(toDecisionId);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    return db.prepare(`SELECT * FROM decision_links ${where} ORDER BY seq ASC`).all(...params).map(mapDecisionLink);
  }

  function listSessions({ status = null } = {}) {
    const rows = status
      ? db.prepare('SELECT session_id FROM sessions WHERE status = ? ORDER BY created_at ASC, session_id ASC').all(status)
      : db.prepare('SELECT session_id FROM sessions ORDER BY created_at ASC, session_id ASC').all();
    return rows.map((r) => getSession(r.session_id)).filter(Boolean);
  }

  function exportAllRecords() {
    db.exec('BEGIN DEFERRED');
    try {
      const snapshot = {
        events: db.prepare('SELECT * FROM events ORDER BY seq ASC').all().map(mapEvent),
        planRevisions: db.prepare('SELECT * FROM plan_revisions ORDER BY seq ASC').all().map(mapRevision),
        approvals: db.prepare('SELECT * FROM approvals ORDER BY seq ASC').all().map(mapApproval),
        sessions: db.prepare('SELECT * FROM sessions ORDER BY created_at ASC, session_id ASC').all().map((s) => ({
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
        })),
        sessionCards: db.prepare('SELECT * FROM session_cards ORDER BY session_id, board_repo, card_number').all().map((c) => ({
          sessionId: c.session_id,
          boardRepo: c.board_repo,
          cardNumber: c.card_number,
          pinnedRevisionId: c.pinned_revision_id,
        })),
        checkEvidence: db.prepare('SELECT * FROM check_evidence ORDER BY seq ASC').all().map(mapCheck),
        deliveries: db.prepare('SELECT * FROM deliveries ORDER BY seq ASC').all().map(mapDelivery),
        decisions: activeSchemaVersion >= 2 ? db.prepare('SELECT * FROM decisions ORDER BY seq ASC').all().map(mapDecision) : [],
        decisionLinks: activeSchemaVersion >= 3 ? db.prepare('SELECT * FROM decision_links ORDER BY seq ASC').all().map(mapDecisionLink) : [],
      };
      db.exec('COMMIT');
      return snapshot;
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  function importAllRecords(data, { force = false } = {}) {
    return inWriteTx(() => {
      const existingEvents = Number(db.prepare('SELECT COUNT(*) AS n FROM events').get()?.n ?? 0);
      if (existingEvents > 0 && !force) {
        throw new HistoryConflictError('History database is not empty. Pass force: true to replace existing history.');
      }
      if (existingEvents > 0 && force) {
        db.exec(`
          DELETE FROM decision_links;
          DELETE FROM decisions;
          DELETE FROM deliveries;
          DELETE FROM check_evidence;
          DELETE FROM session_cards;
          DELETE FROM sessions;
          DELETE FROM approvals;
          DELETE FROM plan_revisions;
          DELETE FROM events;
        `);
      }

      const insEvent = db.prepare('INSERT INTO events (seq, event_id, kind, origin, created_at, session_id, board_repo, card_number, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const e of data.events ?? []) {
        insEvent.run(e.seq, e.eventId, e.kind, e.origin, e.createdAt, e.sessionId ?? null, e.boardRepo ?? null, e.cardNumber ?? null, JSON.stringify(e.payload ?? {}));
      }

      const insRev = db.prepare('INSERT INTO plan_revisions (revision_id, event_id, board_repo, card_number, session_id, parent_revision_id, kind, provenance, text, paths_json, digest, upstream_comment_id, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const r of data.planRevisions ?? []) {
        const canonical = canonicalizePlan({ text: r.text, paths: r.paths ?? [] });
        insRev.run(r.revisionId, r.eventId, r.boardRepo ?? null, r.cardNumber ?? null, r.sessionId ?? null, r.parentRevisionId ?? null, r.kind, r.provenance, canonical.text, JSON.stringify(canonical.paths), r.digest ?? canonical.digest, r.upstreamCommentId ?? null, r.createdAt, r.seq);
      }

      const insApp = db.prepare('INSERT INTO approvals (approval_id, event_id, revision_id, digest, authority, origin, approved_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const a of data.approvals ?? []) {
        insApp.run(a.approvalId, a.eventId, a.revisionId, a.digest, a.authority, a.origin, a.approvedAt, a.seq);
      }

      const insSess = db.prepare('INSERT INTO sessions (session_id, topic, start_commit, stacked_on_session_id, stacked_on_topic, status, pr_url, candidate_commit, landed_commit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const s of data.sessions ?? []) {
        insSess.run(s.sessionId, s.topic, s.startCommit, s.stackedOnSessionId ?? null, s.stackedOnTopic ?? null, s.status, s.prUrl ?? null, s.candidateCommit ?? null, s.landedCommit ?? null, s.createdAt, s.updatedAt);
      }

      const insCard = db.prepare('INSERT INTO session_cards (session_id, board_repo, card_number, pinned_revision_id) VALUES (?, ?, ?, ?)');
      for (const c of data.sessionCards ?? []) {
        insCard.run(c.sessionId, c.boardRepo, c.cardNumber, c.pinnedRevisionId ?? null);
      }

      const insCheck = db.prepare('INSERT INTO check_evidence (evidence_id, event_id, session_id, kind, plan_revision_id, candidate_tree, candidate_commit, review_key, status, summary_json, recorded_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const c of data.checkEvidence ?? []) {
        insCheck.run(c.evidenceId, c.eventId, c.sessionId, c.kind, c.planRevisionId ?? null, c.candidateTree ?? null, c.candidateCommit ?? null, c.reviewKey ?? null, c.status, JSON.stringify(c.summary ?? {}), c.recordedAt, c.seq);
      }

      const insDeliv = db.prepare('INSERT INTO deliveries (delivery_id, event_id, session_id, status, candidate_commit, landed_commit, pr_url, note, recorded_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const d of data.deliveries ?? []) {
        insDeliv.run(d.deliveryId, d.eventId, d.sessionId, d.status, d.candidateCommit ?? null, d.landedCommit ?? null, d.prUrl ?? null, d.note ?? null, d.recordedAt, d.seq);
      }

      const insDec = db.prepare('INSERT INTO decisions (decision_id, event_id, board_repo, card_number, session_id, plan_revision_id, statement, status, authority, reason, evidence_json, supersedes_decision_id, created_at, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const d of data.decisions ?? []) {
        assertValidDecisionAuthority(d.status, d.authority);
        assertSafePlanText(d.statement);
        if (d.reason) assertSafePlanText(d.reason);
        insDec.run(d.decisionId, d.eventId, d.boardRepo ?? null, d.cardNumber ?? null, d.sessionId ?? null, d.planRevisionId ?? null, d.statement, d.status, d.authority, d.reason ?? null, JSON.stringify(d.evidence ?? {}), d.supersedesDecisionId ?? null, d.createdAt, d.updatedAt, d.seq);
      }

      const insLink = db.prepare('INSERT INTO decision_links (link_id, event_id, from_decision_id, to_decision_id, relation, reason, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
      for (const l of data.decisionLinks ?? []) {
        if (l.reason) assertSafePlanText(l.reason);
        insLink.run(l.linkId, l.eventId, l.fromDecisionId, l.toDecisionId, l.relation, l.reason ?? null, l.createdAt, l.seq);
      }

      return {
        events: (data.events ?? []).length,
        planRevisions: (data.planRevisions ?? []).length,
        approvals: (data.approvals ?? []).length,
        sessions: (data.sessions ?? []).length,
        decisions: (data.decisions ?? []).length,
        decisionLinks: (data.decisionLinks ?? []).length,
      };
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
    recordDecision,
    transitionDecision,
    listDecisions,
    linkDecisions,
    listDecisionLinks,
    listSessions,
    exportAllRecords,
    importAllRecords,
    findRevisionByComment,
    getCardHistory,
    getSession,
    close: () => db.close(),
  };
}
