// Session binding, check evidence, deliveries, and full snapshot export/import for the SQLite history store.
import { randomUUID } from 'node:crypto';
import { mapApproval, mapCheck, mapDecision, mapDecisionLink, mapDelivery, mapEvent, mapRevision } from './history-mappers.mjs';
import { assertSafePlanText, canonicalizePlan } from './history-plan.mjs';
import { assertValidDecisionAuthority, HistoryConflictError, nowIso } from './history-schema.mjs';

function getSessionRow(db, sessionId) {
  const s = db.prepare('SELECT * FROM sessions WHERE session_id = ?').get(sessionId);
  if (!s) return null;
  const cards = db.prepare('SELECT board_repo, card_number, pinned_revision_id FROM session_cards WHERE session_id = ? ORDER BY board_repo, card_number').all(sessionId)
    .map((c) => ({ boardRepo: c.board_repo, cardNumber: c.card_number, pinnedRevisionId: c.pinned_revision_id }));
  const revisions = db.prepare('SELECT * FROM plan_revisions WHERE session_id = ? ORDER BY seq ASC').all(sessionId).map(mapRevision);
  const checks = db.prepare('SELECT * FROM check_evidence WHERE session_id = ? ORDER BY seq ASC').all(sessionId).map(mapCheck);
  const deliveries = db.prepare('SELECT * FROM deliveries WHERE session_id = ? ORDER BY seq ASC').all(sessionId).map(mapDelivery);
  return {
    sessionId: s.session_id, topic: s.topic, startCommit: s.start_commit, stackedOnSessionId: s.stacked_on_session_id,
    stackedOnTopic: s.stacked_on_topic, status: s.status, prUrl: s.pr_url, candidateCommit: s.candidate_commit,
    landedCommit: s.landed_commit, createdAt: s.created_at, updatedAt: s.updated_at, cards, revisions, checks, deliveries,
  };
}

function syncSessionCards(db, sessionId, cards) {
  for (const c of cards) {
    if (c.pinnedRevisionId == null) continue;
    const rev = db.prepare('SELECT board_repo, card_number FROM plan_revisions WHERE revision_id = ?').get(c.pinnedRevisionId);
    if (!rev) throw new HistoryConflictError(`Unknown pinned revision: ${c.pinnedRevisionId}`);
    if (rev.board_repo !== c.boardRepo || rev.card_number !== c.cardNumber) {
      throw new HistoryConflictError(`Pinned revision ${c.pinnedRevisionId} does not belong to ${c.boardRepo}#${c.cardNumber}.`);
    }
  }
  const keepKeys = new Set(cards.map((c) => `${c.boardRepo}\0${c.cardNumber}`));
  const delCard = db.prepare('DELETE FROM session_cards WHERE session_id = ? AND board_repo = ? AND card_number = ?');
  for (const ec of db.prepare('SELECT board_repo, card_number FROM session_cards WHERE session_id = ?').all(sessionId)) {
    if (!keepKeys.has(`${ec.board_repo}\0${ec.card_number}`)) delCard.run(sessionId, ec.board_repo, ec.card_number);
  }
  const upsertCard = db.prepare(`INSERT INTO session_cards (session_id, board_repo, card_number, pinned_revision_id) VALUES (?, ?, ?, ?)
    ON CONFLICT(session_id, board_repo, card_number) DO UPDATE SET pinned_revision_id = COALESCE(session_cards.pinned_revision_id, excluded.pinned_revision_id)`);
  for (const c of cards) upsertCard.run(sessionId, c.boardRepo, c.cardNumber, c.pinnedRevisionId ?? null);
}

function bindSessionOp(ctx, { eventId = randomUUID(), origin, sessionId, topic, startCommit, stackedOnSessionId = null, stackedOnTopic = null, cards = [], createdAt = nowIso() }) {
  return ctx.inWriteTx(() => {
    const payload = { sessionId, topic, startCommit, stackedOnSessionId, stackedOnTopic, cards };
    const existingEvent = ctx.db.prepare('SELECT kind, session_id, payload_json FROM events WHERE event_id = ?').get(eventId);
    if (existingEvent) {
      if (existingEvent.kind !== 'session_bound' || existingEvent.session_id !== sessionId || existingEvent.payload_json !== JSON.stringify(payload)) {
        throw new HistoryConflictError(`Event ID ${eventId} is already used by a different event.`);
      }
      return getSessionRow(ctx.db, sessionId);
    }
    for (const c of cards) {
      if (c.pinnedRevisionId == null) continue;
      const rev = ctx.db.prepare('SELECT board_repo, card_number FROM plan_revisions WHERE revision_id = ?').get(c.pinnedRevisionId);
      if (!rev) throw new HistoryConflictError(`Unknown pinned revision: ${c.pinnedRevisionId}`);
      if (rev.board_repo !== c.boardRepo || rev.card_number !== c.cardNumber) throw new HistoryConflictError(`Pinned revision ${c.pinnedRevisionId} does not belong to ${c.boardRepo}#${c.cardNumber}.`);
    }
    ctx.appendEvent({ eventId, kind: 'session_bound', origin, createdAt, sessionId, boardRepo: cards[0]?.boardRepo ?? null, cardNumber: cards[0]?.cardNumber ?? null, payload });
    const existingSession = ctx.db.prepare('SELECT session_id FROM sessions WHERE session_id = ?').get(sessionId);
    if (!existingSession) {
      ctx.db.prepare("INSERT INTO sessions (session_id, topic, start_commit, stacked_on_session_id, stacked_on_topic, status, pr_url, candidate_commit, landed_commit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'active', NULL, NULL, NULL, ?, ?)")
        .run(sessionId, topic, startCommit, stackedOnSessionId, stackedOnTopic, createdAt, createdAt);
    } else {
      ctx.db.prepare('UPDATE sessions SET topic = ?, stacked_on_session_id = COALESCE(?, stacked_on_session_id), stacked_on_topic = COALESCE(?, stacked_on_topic), updated_at = ? WHERE session_id = ?')
        .run(topic, stackedOnSessionId, stackedOnTopic, createdAt, sessionId);
    }
    syncSessionCards(ctx.db, sessionId, cards);
    return getSessionRow(ctx.db, sessionId);
  });
}

function recordCheckEvidenceOp(ctx, { eventId = randomUUID(), origin, sessionId, kind, planRevisionId = null, candidateTree = null, candidateCommit = null, reviewKey = null, status, summary = {}, recordedAt = nowIso() }) {
  return ctx.inWriteTx(() => {
    const existingEvent = ctx.db.prepare('SELECT kind, session_id FROM events WHERE event_id = ?').get(eventId);
    if (existingEvent) {
      if (existingEvent.kind !== 'check_evidence' || existingEvent.session_id !== sessionId) throw new HistoryConflictError(`Event ID ${eventId} is already used by a different event.`);
      const existing = ctx.db.prepare('SELECT * FROM check_evidence WHERE event_id = ?').get(eventId);
      if (!existing || existing.kind !== kind || existing.status !== status || existing.plan_revision_id !== planRevisionId
        || existing.candidate_tree !== candidateTree || existing.candidate_commit !== candidateCommit || existing.review_key !== reviewKey
        || existing.summary_json !== JSON.stringify(summary)) {
        throw new HistoryConflictError(`Event ID ${eventId} was reused with different check evidence.`);
      }
      return mapCheck(existing);
    }
    const evidenceId = randomUUID();
    const seq = ctx.appendEvent({ eventId, kind: 'check_evidence', origin, createdAt: recordedAt, sessionId, payload: { evidenceId, kind, planRevisionId, candidateTree, candidateCommit, reviewKey, status, summary } });
    ctx.db.prepare('INSERT INTO check_evidence (evidence_id, event_id, session_id, kind, plan_revision_id, candidate_tree, candidate_commit, review_key, status, summary_json, recorded_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(evidenceId, eventId, sessionId, kind, planRevisionId, candidateTree, candidateCommit, reviewKey, status, JSON.stringify(summary), recordedAt, seq);
    return mapCheck(ctx.db.prepare('SELECT * FROM check_evidence WHERE evidence_id = ?').get(evidenceId));
  });
}

function recordDeliveryOp(ctx, { eventId = randomUUID(), origin, sessionId, status, candidateCommit = null, landedCommit = null, prUrl = null, note = null, recordedAt = nowIso() }) {
  return ctx.inWriteTx(() => {
    const existingEvent = ctx.db.prepare('SELECT kind, session_id FROM events WHERE event_id = ?').get(eventId);
    if (existingEvent) {
      if (existingEvent.kind !== 'delivery' || existingEvent.session_id !== sessionId) throw new HistoryConflictError(`Event ID ${eventId} is already used by a different event.`);
      const existing = ctx.db.prepare('SELECT * FROM deliveries WHERE event_id = ?').get(eventId);
      if (!existing || existing.status !== status || existing.candidate_commit !== candidateCommit || existing.landed_commit !== landedCommit || existing.pr_url !== prUrl || existing.note !== note) {
        throw new HistoryConflictError(`Event ID ${eventId} was reused with different delivery payload.`);
      }
      return mapDelivery(existing);
    }
    const deliveryId = randomUUID();
    const seq = ctx.appendEvent({ eventId, kind: 'delivery', origin, createdAt: recordedAt, sessionId, payload: { deliveryId, status, candidateCommit, landedCommit, prUrl, note } });
    ctx.db.prepare('INSERT INTO deliveries (delivery_id, event_id, session_id, status, candidate_commit, landed_commit, pr_url, note, recorded_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(deliveryId, eventId, sessionId, status, candidateCommit, landedCommit, prUrl, note, recordedAt, seq);
    ctx.db.prepare('UPDATE sessions SET status = ?, candidate_commit = COALESCE(?, candidate_commit), landed_commit = COALESCE(?, landed_commit), pr_url = COALESCE(?, pr_url), updated_at = ? WHERE session_id = ?')
      .run(status, candidateCommit, landedCommit, prUrl, recordedAt, sessionId);
    return mapDelivery(ctx.db.prepare('SELECT * FROM deliveries WHERE delivery_id = ?').get(deliveryId));
  });
}

function exportAllRecordsOp(db, activeSchemaVersion) {
  db.exec('BEGIN DEFERRED');
  try {
    const snapshot = {
      events: db.prepare('SELECT * FROM events ORDER BY seq ASC').all().map(mapEvent),
      planRevisions: db.prepare('SELECT * FROM plan_revisions ORDER BY seq ASC').all().map(mapRevision),
      approvals: db.prepare('SELECT * FROM approvals ORDER BY seq ASC').all().map(mapApproval),
      sessions: db.prepare('SELECT * FROM sessions ORDER BY created_at ASC, session_id ASC').all().map((s) => ({
        sessionId: s.session_id, topic: s.topic, startCommit: s.start_commit, stackedOnSessionId: s.stacked_on_session_id,
        stackedOnTopic: s.stacked_on_topic, status: s.status, prUrl: s.pr_url, candidateCommit: s.candidate_commit,
        landedCommit: s.landed_commit, createdAt: s.created_at, updatedAt: s.updated_at,
      })),
      sessionCards: db.prepare('SELECT * FROM session_cards ORDER BY session_id, board_repo, card_number').all().map((c) => ({
        sessionId: c.session_id, boardRepo: c.board_repo, cardNumber: c.card_number, pinnedRevisionId: c.pinned_revision_id,
      })),
      checkEvidence: db.prepare('SELECT * FROM check_evidence ORDER BY seq ASC').all().map(mapCheck),
      deliveries: db.prepare('SELECT * FROM deliveries ORDER BY seq ASC').all().map(mapDelivery),
      decisions: activeSchemaVersion >= 2 ? db.prepare('SELECT * FROM decisions ORDER BY seq ASC').all().map(mapDecision) : [],
      decisionLinks: activeSchemaVersion >= 3 ? db.prepare('SELECT * FROM decision_links ORDER BY seq ASC').all().map(mapDecisionLink) : [],
    };
    db.exec('COMMIT');
    return snapshot;
  } catch (err) { try { db.exec('ROLLBACK'); } catch { /* ignore */ } throw err; }
}

function insertCoreImport(db, data) {
  const insEvent = db.prepare('INSERT INTO events (seq, event_id, kind, origin, created_at, session_id, board_repo, card_number, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const e of data.events ?? []) insEvent.run(e.seq, e.eventId, e.kind, e.origin, e.createdAt, e.sessionId ?? null, e.boardRepo ?? null, e.cardNumber ?? null, JSON.stringify(e.payload ?? {}));
  const insRev = db.prepare('INSERT INTO plan_revisions (revision_id, event_id, board_repo, card_number, session_id, parent_revision_id, kind, provenance, text, paths_json, digest, upstream_comment_id, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const r of data.planRevisions ?? []) {
    const canonical = canonicalizePlan({ text: r.text, paths: r.paths ?? [] });
    insRev.run(r.revisionId, r.eventId, r.boardRepo ?? null, r.cardNumber ?? null, r.sessionId ?? null, r.parentRevisionId ?? null, r.kind, r.provenance, canonical.text, JSON.stringify(canonical.paths), r.digest ?? canonical.digest, r.upstreamCommentId ?? null, r.createdAt, r.seq);
  }
  const insApp = db.prepare('INSERT INTO approvals (approval_id, event_id, revision_id, digest, authority, origin, approved_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const a of data.approvals ?? []) insApp.run(a.approvalId, a.eventId, a.revisionId, a.digest, a.authority, a.origin, a.approvedAt, a.seq);
  const insSess = db.prepare('INSERT INTO sessions (session_id, topic, start_commit, stacked_on_session_id, stacked_on_topic, status, pr_url, candidate_commit, landed_commit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const s of data.sessions ?? []) insSess.run(s.sessionId, s.topic, s.startCommit, s.stackedOnSessionId ?? null, s.stackedOnTopic ?? null, s.status, s.prUrl ?? null, s.candidateCommit ?? null, s.landedCommit ?? null, s.createdAt, s.updatedAt);
  const insCard = db.prepare('INSERT INTO session_cards (session_id, board_repo, card_number, pinned_revision_id) VALUES (?, ?, ?, ?)');
  for (const c of data.sessionCards ?? []) insCard.run(c.sessionId, c.boardRepo, c.cardNumber, c.pinnedRevisionId ?? null);
}

function insertExtraImport(db, data) {
  const insCheck = db.prepare('INSERT INTO check_evidence (evidence_id, event_id, session_id, kind, plan_revision_id, candidate_tree, candidate_commit, review_key, status, summary_json, recorded_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const c of data.checkEvidence ?? []) insCheck.run(c.evidenceId, c.eventId, c.sessionId, c.kind, c.planRevisionId ?? null, c.candidateTree ?? null, c.candidateCommit ?? null, c.reviewKey ?? null, c.status, JSON.stringify(c.summary ?? {}), c.recordedAt, c.seq);
  const insDeliv = db.prepare('INSERT INTO deliveries (delivery_id, event_id, session_id, status, candidate_commit, landed_commit, pr_url, note, recorded_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const d of data.deliveries ?? []) insDeliv.run(d.deliveryId, d.eventId, d.sessionId, d.status, d.candidateCommit ?? null, d.landedCommit ?? null, d.prUrl ?? null, d.note ?? null, d.recordedAt, d.seq);
  const insDec = db.prepare('INSERT INTO decisions (decision_id, event_id, board_repo, card_number, session_id, plan_revision_id, statement, status, authority, reason, evidence_json, supersedes_decision_id, created_at, updated_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const d of data.decisions ?? []) {
    assertValidDecisionAuthority(d.status, d.authority); assertSafePlanText(d.statement);
    if (d.reason) assertSafePlanText(d.reason);
    insDec.run(d.decisionId, d.eventId, d.boardRepo ?? null, d.cardNumber ?? null, d.sessionId ?? null, d.planRevisionId ?? null, d.statement, d.status, d.authority, d.reason ?? null, JSON.stringify(d.evidence ?? {}), d.supersedesDecisionId ?? null, d.createdAt, d.updatedAt, d.seq);
  }
  const insLink = db.prepare('INSERT INTO decision_links (link_id, event_id, from_decision_id, to_decision_id, relation, reason, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const l of data.decisionLinks ?? []) { if (l.reason) assertSafePlanText(l.reason); insLink.run(l.linkId, l.eventId, l.fromDecisionId, l.toDecisionId, l.relation, l.reason ?? null, l.createdAt, l.seq); }
}

function importAllRecordsOp(ctx, data, { force = false } = {}) {
  return ctx.inWriteTx(() => {
    const existingEvents = Number(ctx.db.prepare('SELECT COUNT(*) AS n FROM events').get()?.n ?? 0);
    if (existingEvents > 0 && !force) throw new HistoryConflictError('History database is not empty. Pass force: true to replace existing history.');
    if (existingEvents > 0 && force) {
      ctx.db.exec('DELETE FROM decision_links; DELETE FROM decisions; DELETE FROM deliveries; DELETE FROM check_evidence; DELETE FROM session_cards; DELETE FROM sessions; DELETE FROM approvals; DELETE FROM plan_revisions; DELETE FROM events;');
    }
    insertCoreImport(ctx.db, data);
    insertExtraImport(ctx.db, data);
    return { events: (data.events ?? []).length, planRevisions: (data.planRevisions ?? []).length, approvals: (data.approvals ?? []).length,
      sessions: (data.sessions ?? []).length, decisions: (data.decisions ?? []).length, decisionLinks: (data.decisionLinks ?? []).length };
  });
}

export function createSessionOps(ctx) {
  const getSession = (sessionId) => getSessionRow(ctx.db, sessionId);
  return {
    getSession,
    bindSession: (opts) => bindSessionOp(ctx, opts),
    recordCheckEvidence: (opts) => recordCheckEvidenceOp(ctx, opts),
    recordDelivery: (opts) => recordDeliveryOp(ctx, opts),
    listSessions({ status = null } = {}) {
      const rows = status ? ctx.db.prepare('SELECT session_id FROM sessions WHERE status = ? ORDER BY created_at ASC, session_id ASC').all(status)
        : ctx.db.prepare('SELECT session_id FROM sessions ORDER BY created_at ASC, session_id ASC').all();
      return rows.map((r) => getSession(r.session_id)).filter(Boolean);
    },
    exportAllRecords: () => exportAllRecordsOp(ctx.db, ctx.activeSchemaVersion),
    importAllRecords: (data, opts) => importAllRecordsOp(ctx, data, opts),
  };
}
