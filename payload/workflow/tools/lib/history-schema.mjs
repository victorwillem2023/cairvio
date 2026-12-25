// Schema definitions, error types, validation, and migrations for the SQLite history store.

export const HISTORY_SCHEMA_VERSION = 3;
export const VALID_DECISION_STATUSES = new Set(['proposed', 'approved', 'rejected', 'superseded']);
export const VALID_DECISION_AUTHORITIES = new Set(['agent_suggestion', 'workflow_recorded', 'imported_board_marker']);
export const VALID_LINK_RELATIONS = new Set(['assumes', 'depends_on', 'related']);
export const nowIso = () => new Date().toISOString();

export class HistorySchemaError extends Error {
  constructor(message) { super(message); this.name = 'HistorySchemaError'; }
}

export class HistoryConflictError extends Error {
  constructor(message) { super(message); this.name = 'HistoryConflictError'; }
}

export function assertValidDecisionAuthority(status, authority) {
  if (!VALID_DECISION_STATUSES.has(status)) throw new HistoryConflictError(`Unsupported decision status: ${status}`);
  if (!VALID_DECISION_AUTHORITIES.has(authority)) throw new HistoryConflictError(`Unsupported decision authority: ${authority}`);
  if (authority === 'agent_suggestion' && status !== 'proposed') {
    throw new HistoryConflictError('Agent suggestions must remain proposed and cannot self-approve, reject, or supersede decisions.');
  }
}

const SCHEMA_V1_SQL = `
  CREATE TABLE events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, origin TEXT NOT NULL,
    created_at TEXT NOT NULL, session_id TEXT, board_repo TEXT, card_number INTEGER, payload_json TEXT NOT NULL
  );
  CREATE INDEX idx_events_card ON events(board_repo, card_number, seq);
  CREATE INDEX idx_events_session ON events(session_id, seq);

  CREATE TABLE plan_revisions (
    revision_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, board_repo TEXT, card_number INTEGER, session_id TEXT,
    parent_revision_id TEXT REFERENCES plan_revisions(revision_id), kind TEXT NOT NULL, provenance TEXT NOT NULL,
    text TEXT NOT NULL, paths_json TEXT NOT NULL, digest TEXT NOT NULL, upstream_comment_id TEXT, created_at TEXT NOT NULL, seq INTEGER NOT NULL
  );
  CREATE INDEX idx_plan_card ON plan_revisions(board_repo, card_number, seq);
  CREATE INDEX idx_plan_session ON plan_revisions(session_id, seq);

  CREATE TABLE approvals (
    approval_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, revision_id TEXT NOT NULL REFERENCES plan_revisions(revision_id),
    digest TEXT NOT NULL, authority TEXT NOT NULL, origin TEXT NOT NULL, approved_at TEXT NOT NULL, seq INTEGER NOT NULL
  );
  CREATE INDEX idx_approvals_revision ON approvals(revision_id, seq);

  CREATE TABLE sessions (
    session_id TEXT PRIMARY KEY, topic TEXT NOT NULL, start_commit TEXT NOT NULL, stacked_on_session_id TEXT,
    stacked_on_topic TEXT, status TEXT NOT NULL, pr_url TEXT, candidate_commit TEXT, landed_commit TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );

  CREATE TABLE session_cards (
    session_id TEXT NOT NULL REFERENCES sessions(session_id), board_repo TEXT NOT NULL, card_number INTEGER NOT NULL,
    pinned_revision_id TEXT REFERENCES plan_revisions(revision_id), PRIMARY KEY (session_id, board_repo, card_number)
  );
  CREATE INDEX idx_session_cards_card ON session_cards(board_repo, card_number);

  CREATE TABLE check_evidence (
    evidence_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, session_id TEXT NOT NULL REFERENCES sessions(session_id),
    kind TEXT NOT NULL, plan_revision_id TEXT REFERENCES plan_revisions(revision_id), candidate_tree TEXT,
    candidate_commit TEXT, review_key TEXT, status TEXT NOT NULL, summary_json TEXT NOT NULL, recorded_at TEXT NOT NULL, seq INTEGER NOT NULL
  );
  CREATE INDEX idx_checks_session ON check_evidence(session_id, seq);

  CREATE TABLE deliveries (
    delivery_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, session_id TEXT NOT NULL REFERENCES sessions(session_id),
    status TEXT NOT NULL, candidate_commit TEXT, landed_commit TEXT, pr_url TEXT, note TEXT, recorded_at TEXT NOT NULL, seq INTEGER NOT NULL
  );
  CREATE INDEX idx_deliveries_session ON deliveries(session_id, seq);
`;

const SCHEMA_V2_SQL = `
  CREATE TABLE decisions (
    decision_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE, board_repo TEXT, card_number INTEGER,
    session_id TEXT REFERENCES sessions(session_id), plan_revision_id TEXT REFERENCES plan_revisions(revision_id),
    statement TEXT NOT NULL, status TEXT NOT NULL, authority TEXT NOT NULL, reason TEXT, evidence_json TEXT NOT NULL,
    supersedes_decision_id TEXT REFERENCES decisions(decision_id), created_at TEXT NOT NULL, updated_at TEXT NOT NULL, seq INTEGER NOT NULL
  );
  CREATE INDEX idx_decisions_card ON decisions(board_repo, card_number, seq);
  CREATE INDEX idx_decisions_session ON decisions(session_id, seq);
  CREATE INDEX idx_decisions_rev ON decisions(plan_revision_id, seq);
`;

const SCHEMA_V3_SQL = `
  CREATE TABLE decision_links (
    link_id TEXT PRIMARY KEY, event_id TEXT NOT NULL UNIQUE,
    from_decision_id TEXT NOT NULL REFERENCES decisions(decision_id), to_decision_id TEXT NOT NULL REFERENCES decisions(decision_id),
    relation TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL, seq INTEGER NOT NULL
  );
  CREATE INDEX idx_decision_links_from ON decision_links(from_decision_id, seq);
  CREATE INDEX idx_decision_links_to ON decision_links(to_decision_id, seq);
`;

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

export function createEmptyStore(target) {
  const readonlyErr = () => { throw new Error('History store is read-only.'); };
  return {
    exists: false, readonly: true, projectId: target.projectId, dbPath: target.dbPath,
    recordPlanRevision: readonlyErr, recordApproval: readonlyErr, bindSession: readonlyErr,
    recordCheckEvidence: readonlyErr, recordDelivery: readonlyErr, recordCustomEvent: readonlyErr,
    recordDecision: readonlyErr, transitionDecision: readonlyErr, listDecisions: () => [],
    linkDecisions: readonlyErr, listDecisionLinks: () => [], listSessions: () => [],
    exportAllRecords: () => ({ events: [], planRevisions: [], approvals: [], sessions: [], sessionCards: [], checkEvidence: [], deliveries: [], decisions: [], decisionLinks: [] }),
    importAllRecords: readonlyErr, findRevisionByComment: () => null,
    getCardHistory: () => ({ revisions: [], approvals: [], sessions: [], events: [] }),
    getSession: () => null, close: () => {},
  };
}

function verifyRequiredTables(db, schema) {
  const existing = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name));
  for (const [name, cols] of Object.entries(schema)) {
    if (!existing.has(name)) throw new HistorySchemaError(`History database is missing required table "${name}".`);
    const foundCols = new Set(db.prepare(`PRAGMA table_info(${name})`).all().map((r) => r.name));
    for (const col of cols) if (!foundCols.has(col)) throw new HistorySchemaError(`History database table "${name}" is missing required column "${col}".`);
  }
}

function verifyReadonlySchema(db, existedBefore) {
  const ver = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
  if (ver > HISTORY_SCHEMA_VERSION) throw new HistorySchemaError(`History database schema v${ver} is newer than supported v${HISTORY_SCHEMA_VERSION}.`);
  if (ver === 1) { verifyRequiredTables(db, REQUIRED_SCHEMA_V1); return 1; }
  if (ver === 2) { verifyRequiredTables(db, REQUIRED_SCHEMA_V2); return 2; }
  if (ver === HISTORY_SCHEMA_VERSION) { verifyRequiredTables(db, REQUIRED_SCHEMA_V3); return HISTORY_SCHEMA_VERSION; }
  throw new HistorySchemaError(existedBefore ? 'History database has an unversioned or damaged schema.' : `Unsupported history database schema version: ${ver}.`);
}

function migrateWritableSchema(db, existedBefore) {
  const ver = Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0);
  if (ver > HISTORY_SCHEMA_VERSION) throw new HistorySchemaError(`History database schema v${ver} is newer than supported v${HISTORY_SCHEMA_VERSION}.`);
  if (ver === 0) {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
    if (tables.length > 0 || existedBefore) throw new HistorySchemaError('History database has an unversioned, empty, or damaged schema.');
    db.exec(SCHEMA_V1_SQL); db.exec(SCHEMA_V2_SQL); db.exec(SCHEMA_V3_SQL);
    db.exec(`PRAGMA user_version = ${HISTORY_SCHEMA_VERSION}`);
  } else if (ver === 1) {
    verifyRequiredTables(db, REQUIRED_SCHEMA_V1);
    db.exec(SCHEMA_V2_SQL); db.exec(SCHEMA_V3_SQL);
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
}

export function verifyAndInitSchema(db, readonly, existedBefore) {
  try {
    const check = db.prepare('PRAGMA quick_check').get();
    if (!check || Object.values(check)[0] !== 'ok') throw new HistorySchemaError('History database failed integrity check.');
    if (readonly) return verifyReadonlySchema(db, existedBefore);
    db.exec('BEGIN IMMEDIATE');
    try {
      migrateWritableSchema(db, existedBefore);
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
