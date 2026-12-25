// Decision recording, state transitions, and decision-link graph operations for the SQLite history store.
import { randomUUID } from 'node:crypto';
import { activeRevForSessionCard, mapDecision, mapDecisionLink } from './history-mappers.mjs';
import { assertSafePlanText } from './history-plan.mjs';
import { assertValidDecisionAuthority, HistoryConflictError, nowIso, VALID_LINK_RELATIONS } from './history-schema.mjs';

function validateSupersededForRecord(db, { supersedesDecisionId, boardRepo, cardNumber, sessionId, status, activeRevId }) {
  const row = db.prepare('SELECT decision_id, board_repo, card_number, session_id, plan_revision_id, status FROM decisions WHERE decision_id = ?').get(supersedesDecisionId);
  if (!row) throw new HistoryConflictError(`Unknown superseded decision: ${supersedesDecisionId}`);
  if (row.status !== 'approved') throw new HistoryConflictError(`Cannot supersede decision ${supersedesDecisionId} because its status is "${row.status}" (expected "approved").`);
  if (boardRepo && row.board_repo && row.board_repo !== boardRepo) throw new HistoryConflictError(`Superseded decision ${supersedesDecisionId} belongs to a different board repository.`);
  if (cardNumber != null && row.card_number != null && Number(row.card_number) !== Number(cardNumber)) throw new HistoryConflictError(`Superseded decision ${supersedesDecisionId} belongs to a different card.`);
  if (row.session_id != null && row.session_id !== sessionId) throw new HistoryConflictError(`Cannot supersede decision ${supersedesDecisionId} belonging to another session.`);
  if (sessionId != null && activeRevId != null && row.plan_revision_id != null && row.plan_revision_id !== activeRevId) {
    throw new HistoryConflictError(`Superseded decision ${supersedesDecisionId} belongs to an obsolete plan revision (${row.plan_revision_id.slice(0, 8)}); session active revision is ${activeRevId.slice(0, 8)}.`);
  }
  if (status === 'approved' && sessionId != null && row.session_id == null) {
    const alreadyLocal = db.prepare("SELECT decision_id FROM decisions WHERE session_id = ? AND supersedes_decision_id = ? AND status = 'approved'").get(sessionId, supersedesDecisionId);
    if (alreadyLocal) throw new HistoryConflictError(`Decision ${supersedesDecisionId} is already superseded in session ${sessionId}.`);
  }
  return row;
}

function validateSupersededForTransition(db, target, decisionId) {
  const activeRevId = activeRevForSessionCard(db, target.session_id, target.board_repo, target.card_number);
  if (activeRevId != null && target.plan_revision_id != null && target.plan_revision_id !== activeRevId) {
    throw new HistoryConflictError(`Cannot approve stale proposal ${decisionId} from plan revision ${target.plan_revision_id.slice(0, 8)} (active revision is ${activeRevId.slice(0, 8)}). Reject the stale proposal or re-propose against the active revision.`);
  }
  if (!target.supersedes_decision_id) return null;
  const row = db.prepare('SELECT decision_id, board_repo, card_number, session_id, plan_revision_id, status FROM decisions WHERE decision_id = ?').get(target.supersedes_decision_id);
  if (!row) throw new HistoryConflictError(`Unknown superseded decision: ${target.supersedes_decision_id}`);
  if (row.status !== 'approved') throw new HistoryConflictError(`Superseded decision ${target.supersedes_decision_id} is no longer active (status: "${row.status}").`);
  if (row.session_id != null && row.session_id !== target.session_id) throw new HistoryConflictError(`Cannot supersede decision ${target.supersedes_decision_id} belonging to another session.`);
  if (activeRevId != null && row.plan_revision_id != null && row.plan_revision_id !== activeRevId) {
    throw new HistoryConflictError(`Superseded decision ${target.supersedes_decision_id} is no longer part of active plan revision ${activeRevId.slice(0, 8)}.`);
  }
  if (target.session_id != null && row.session_id == null) {
    const alreadyLocal = db.prepare("SELECT decision_id FROM decisions WHERE session_id = ? AND supersedes_decision_id = ? AND status = 'approved' AND decision_id != ?").get(target.session_id, target.supersedes_decision_id, decisionId);
    if (alreadyLocal) throw new HistoryConflictError(`Decision ${target.supersedes_decision_id} is already superseded in session ${target.session_id}.`);
  }
  return row;
}

function markSupersededIfScoped(db, supersededRow, sessionId, supersedesDecisionId, authority, at) {
  if (!supersededRow || !supersedesDecisionId || !(sessionId == null || supersededRow.session_id === sessionId)) return;
  db.prepare("UPDATE decisions SET status = 'superseded', authority = CASE WHEN authority = 'agent_suggestion' THEN ? ELSE authority END, updated_at = ? WHERE decision_id = ?")
    .run(authority, at, supersedesDecisionId);
}

function recordDecisionOp(ctx, opts) {
  const { eventId = randomUUID(), origin, boardRepo = null, cardNumber = null, sessionId = null, planRevisionId = null,
    statement, status = 'proposed', authority = 'agent_suggestion', reason = null, evidence = {}, supersedesDecisionId = null, createdAt = nowIso() } = opts;
  assertValidDecisionAuthority(status, authority);
  const cleanStatement = String(statement ?? '').trim().toWellFormed();
  if (!cleanStatement) throw new HistoryConflictError('Decision statement cannot be empty.');
  assertSafePlanText(cleanStatement);
  const cleanReason = reason != null ? String(reason).trim().toWellFormed() : null;
  if (cleanReason) assertSafePlanText(cleanReason);
  const evidenceJson = JSON.stringify(evidence ?? {});
  return ctx.inWriteTx(() => {
    const creationPayload = { statement: cleanStatement, status, authority, reason: cleanReason, boardRepo, cardNumber, sessionId, planRevisionId, supersedesDecisionId, evidence: evidence ?? {} };
    const existingEvent = ctx.db.prepare('SELECT kind, payload_json FROM events WHERE event_id = ?').get(eventId);
    if (existingEvent) {
      if (existingEvent.kind !== 'decision_recorded') throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
      const { decisionId: _ignored, ...savedComparable } = JSON.parse(existingEvent.payload_json);
      if (JSON.stringify(savedComparable) !== JSON.stringify(creationPayload)) throw new HistoryConflictError(`Event ID ${eventId} was reused with a different decision payload.`);
      const existing = ctx.db.prepare('SELECT * FROM decisions WHERE event_id = ?').get(eventId);
      if (!existing) throw new HistoryConflictError(`Event ID ${eventId} has no matching decision row.`);
      return mapDecision(existing);
    }
    const activeRevId = activeRevForSessionCard(ctx.db, sessionId, boardRepo, cardNumber);
    const supersededRow = supersedesDecisionId ? validateSupersededForRecord(ctx.db, { supersedesDecisionId, boardRepo, cardNumber, sessionId, status, activeRevId }) : null;
    const decisionId = randomUUID();
    const seq = ctx.appendEvent({ eventId, kind: 'decision_recorded', origin, createdAt, sessionId, boardRepo, cardNumber, payload: { decisionId, ...creationPayload } });
    ctx.db.prepare(`INSERT INTO decisions (decision_id, event_id, board_repo, card_number, session_id, plan_revision_id, statement, status, authority, reason, evidence_json, supersedes_decision_id, created_at, updated_at, seq)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(decisionId, eventId, boardRepo, cardNumber, sessionId, planRevisionId, cleanStatement, status, authority, cleanReason, evidenceJson, supersedesDecisionId, createdAt, createdAt, seq);
    if (status === 'approved') markSupersededIfScoped(ctx.db, supersededRow, sessionId, supersedesDecisionId, authority, createdAt);
    return mapDecision(ctx.db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId));
  });
}

function transitionDecisionOp(ctx, { eventId = randomUUID(), origin, decisionId, status, authority, reason = null, evidence = undefined, transitionedAt = nowIso() }) {
  if (authority === 'agent_suggestion') throw new HistoryConflictError('Agent suggestions cannot transition existing decisions.');
  assertValidDecisionAuthority(status, authority);
  const cleanReason = reason != null ? String(reason).trim().toWellFormed() : null;
  if (cleanReason) assertSafePlanText(cleanReason);
  return ctx.inWriteTx(() => {
    const payload = { decisionId, status, authority, reason: cleanReason, ...(evidence !== undefined ? { evidence } : {}) };
    const existingEvent = ctx.db.prepare('SELECT kind, payload_json FROM events WHERE event_id = ?').get(eventId);
    if (existingEvent) {
      if (existingEvent.kind !== 'decision_transitioned' || existingEvent.payload_json !== JSON.stringify(payload)) throw new HistoryConflictError(`Event ID ${eventId} was reused with a different decision transition.`);
      const cur = ctx.db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId);
      if (!cur) throw new HistoryConflictError(`Unknown decision: ${decisionId}`);
      return mapDecision(cur);
    }
    const target = ctx.db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId);
    if (!target) throw new HistoryConflictError(`Unknown decision: ${decisionId}`);
    if (target.status !== 'proposed') throw new HistoryConflictError(`Decision ${decisionId} is already "${target.status}" and cannot be transitioned to "${status}".`);
    const supersededRow = status === 'approved' ? validateSupersededForTransition(ctx.db, target, decisionId) : null;
    ctx.appendEvent({ eventId, kind: 'decision_transitioned', origin, createdAt: transitionedAt, sessionId: target.session_id, boardRepo: target.board_repo, cardNumber: target.card_number, payload });
    ctx.db.prepare('UPDATE decisions SET status = ?, authority = ?, reason = ?, evidence_json = ?, updated_at = ? WHERE decision_id = ?')
      .run(status, authority, cleanReason !== null ? cleanReason : target.reason, evidence !== undefined ? JSON.stringify(evidence) : target.evidence_json, transitionedAt, decisionId);
    if (status === 'approved') markSupersededIfScoped(ctx.db, supersededRow, target.session_id, target.supersedes_decision_id, authority, transitionedAt);
    return mapDecision(ctx.db.prepare('SELECT * FROM decisions WHERE decision_id = ?').get(decisionId));
  });
}

function linkDecisionsOp(ctx, { eventId = randomUUID(), origin, fromDecisionId, toDecisionId, relation = 'assumes', reason = null, createdAt = nowIso() }) {
  if (!VALID_LINK_RELATIONS.has(relation)) throw new HistoryConflictError(`Unsupported decision link relation: ${relation}`);
  if (!fromDecisionId || !toDecisionId || fromDecisionId === toDecisionId) throw new HistoryConflictError('Decision link requires two distinct decision IDs.');
  const cleanReason = reason != null ? String(reason).trim().toWellFormed() : null;
  if (cleanReason) assertSafePlanText(cleanReason);
  return ctx.inWriteTx(() => {
    const payload = { fromDecisionId, toDecisionId, relation, reason: cleanReason };
    const existingEvent = ctx.db.prepare('SELECT kind, payload_json FROM events WHERE event_id = ?').get(eventId);
    if (existingEvent) {
      if (existingEvent.kind !== 'decision_linked') throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
      const { linkId: _ignored, ...savedComparable } = JSON.parse(existingEvent.payload_json);
      if (JSON.stringify(savedComparable) !== JSON.stringify(payload)) throw new HistoryConflictError(`Event ID ${eventId} was reused with a different decision link payload.`);
      const existing = ctx.db.prepare('SELECT * FROM decision_links WHERE event_id = ?').get(eventId);
      if (!existing) throw new HistoryConflictError(`Event ID ${eventId} has no matching decision link row.`);
      return mapDecisionLink(existing);
    }
    const fromRow = ctx.db.prepare('SELECT decision_id, session_id, board_repo, card_number FROM decisions WHERE decision_id = ?').get(fromDecisionId);
    if (!fromRow) throw new HistoryConflictError(`Unknown source decision: ${fromDecisionId}`);
    if (!ctx.db.prepare('SELECT decision_id FROM decisions WHERE decision_id = ?').get(toDecisionId)) throw new HistoryConflictError(`Unknown target decision: ${toDecisionId}`);
    const linkId = randomUUID();
    const seq = ctx.appendEvent({ eventId, kind: 'decision_linked', origin, createdAt, sessionId: fromRow.session_id, boardRepo: fromRow.board_repo, cardNumber: fromRow.card_number, payload: { linkId, ...payload } });
    ctx.db.prepare('INSERT INTO decision_links (link_id, event_id, from_decision_id, to_decision_id, relation, reason, created_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(linkId, eventId, fromDecisionId, toDecisionId, relation, cleanReason, createdAt, seq);
    return mapDecisionLink(ctx.db.prepare('SELECT * FROM decision_links WHERE link_id = ?').get(linkId));
  });
}

export function createDecisionOps(ctx) {
  return {
    recordDecision: (opts) => recordDecisionOp(ctx, opts),
    transitionDecision: (opts) => transitionDecisionOp(ctx, opts),
    listDecisions({ boardRepo = null, cardNumber = null, sessionId = null } = {}) {
      if (ctx.activeSchemaVersion < 2) return [];
      const clauses = [], params = [];
      if (sessionId != null) { clauses.push('session_id = ?'); params.push(sessionId); }
      if (boardRepo != null && cardNumber != null) {
        clauses.push('((board_repo = ? AND card_number = ?) OR session_id IN (SELECT session_id FROM session_cards WHERE board_repo = ? AND card_number = ?))');
        params.push(boardRepo, Number(cardNumber), boardRepo, Number(cardNumber));
      } else if (boardRepo != null) { clauses.push('board_repo = ?'); params.push(boardRepo); }
      else if (cardNumber != null) { clauses.push('card_number = ?'); params.push(Number(cardNumber)); }
      return ctx.db.prepare(`SELECT * FROM decisions ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY seq ASC`).all(...params).map(mapDecision);
    },
    linkDecisions: (opts) => linkDecisionsOp(ctx, opts),
    listDecisionLinks({ fromDecisionId = null, toDecisionId = null, decisionId = null } = {}) {
      if (ctx.activeSchemaVersion < 3) return [];
      const clauses = [], params = [];
      if (decisionId != null) { clauses.push('(from_decision_id = ? OR to_decision_id = ?)'); params.push(decisionId, decisionId); }
      if (fromDecisionId != null) { clauses.push('from_decision_id = ?'); params.push(fromDecisionId); }
      if (toDecisionId != null) { clauses.push('to_decision_id = ?'); params.push(toDecisionId); }
      return ctx.db.prepare(`SELECT * FROM decision_links ${clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''} ORDER BY seq ASC`).all(...params).map(mapDecisionLink);
    },
  };
}
