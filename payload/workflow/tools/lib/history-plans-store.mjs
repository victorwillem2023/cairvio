// Plan revision, approval, card history, and custom event persistence for the SQLite history store.
import { randomUUID } from 'node:crypto';
import { mapApproval, mapEvent, mapRevision } from './history-mappers.mjs';
import { canonicalizePlan } from './history-plan.mjs';
import { HistoryConflictError, nowIso } from './history-schema.mjs';

function checkExistingRevision(db, eventId, canonical, fields) {
  const existingEvent = db.prepare('SELECT kind FROM events WHERE event_id = ?').get(eventId);
  if (!existingEvent) return null;
  if (existingEvent.kind !== 'plan_revision') throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
  const existing = db.prepare('SELECT * FROM plan_revisions WHERE event_id = ?').get(eventId);
  const { boardRepo, cardNumber, sessionId, parentRevisionId, kind, provenance, upstreamCommentId } = fields;
  if (!existing || existing.digest !== canonical.digest || existing.board_repo !== boardRepo || existing.card_number !== cardNumber
    || existing.session_id !== sessionId || existing.parent_revision_id !== parentRevisionId || existing.kind !== kind
    || existing.provenance !== provenance || existing.upstream_comment_id !== upstreamCommentId) {
    throw new HistoryConflictError(`Event ID ${eventId} was reused with a different plan revision payload.`);
  }
  return mapRevision(existing);
}

function checkRevisionConcurrency(db, { boardRepo, cardNumber, sessionId, parentRevisionId, expectedHeadRevisionId, allowFork }) {
  if (expectedHeadRevisionId !== undefined) {
    const latest = db.prepare('SELECT revision_id FROM plan_revisions WHERE board_repo IS ? AND card_number IS ? AND session_id IS ? ORDER BY seq DESC LIMIT 1').get(boardRepo, cardNumber, sessionId);
    const currentHead = latest?.revision_id ?? null;
    if (currentHead !== expectedHeadRevisionId) throw new HistoryConflictError(`Stale plan write: expected head ${expectedHeadRevisionId ?? 'none'}, found ${currentHead ?? 'none'}.`);
  }
  if (parentRevisionId && !allowFork) {
    const sibling = db.prepare('SELECT revision_id FROM plan_revisions WHERE parent_revision_id = ? AND board_repo IS ? AND card_number IS ? AND session_id IS ? LIMIT 1').get(parentRevisionId, boardRepo, cardNumber, sessionId);
    if (sibling) throw new HistoryConflictError(`Competing edit based on revision ${parentRevisionId}. Pass allowFork: true to record a fork.`);
  }
}

function recordPlanRevisionOp(ctx, opts) {
  const { eventId = randomUUID(), origin, boardRepo = null, cardNumber = null, sessionId = null, parentRevisionId = null,
    expectedHeadRevisionId = undefined, allowFork = false, kind = 'board_plan', provenance = 'local_board_save',
    text, paths = [], upstreamCommentId = null, createdAt = nowIso() } = opts;
  const canonical = canonicalizePlan({ text, paths });
  return ctx.inWriteTx(() => {
    const replay = checkExistingRevision(ctx.db, eventId, canonical, { boardRepo, cardNumber, sessionId, parentRevisionId, kind, provenance, upstreamCommentId });
    if (replay) return replay;
    checkRevisionConcurrency(ctx.db, { boardRepo, cardNumber, sessionId, parentRevisionId, expectedHeadRevisionId, allowFork });
    const revisionId = randomUUID();
    const seq = ctx.appendEvent({ eventId, kind: 'plan_revision', origin, createdAt, sessionId, boardRepo, cardNumber,
      payload: { revisionId, parentRevisionId, kind, provenance, digest: canonical.digest, paths: canonical.paths, upstreamCommentId } });
    ctx.db.prepare(`INSERT INTO plan_revisions (revision_id, event_id, board_repo, card_number, session_id, parent_revision_id, kind, provenance, text, paths_json, digest, upstream_comment_id, created_at, seq)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(revisionId, eventId, boardRepo, cardNumber, sessionId, parentRevisionId,
      kind, provenance, canonical.text, JSON.stringify(canonical.paths), canonical.digest, upstreamCommentId, createdAt, seq);
    return mapRevision(ctx.db.prepare('SELECT * FROM plan_revisions WHERE revision_id = ?').get(revisionId));
  });
}

function recordApprovalOp(ctx, { eventId = randomUUID(), origin, revisionId, digest, authority = 'workflow_recorded', approvedAt = nowIso() }) {
  return ctx.inWriteTx(() => {
    const existingEvent = ctx.db.prepare('SELECT kind FROM events WHERE event_id = ?').get(eventId);
    if (existingEvent) {
      if (existingEvent.kind !== 'plan_approval') throw new HistoryConflictError(`Event ID ${eventId} is already used by a ${existingEvent.kind} event.`);
      const existing = ctx.db.prepare('SELECT * FROM approvals WHERE event_id = ?').get(eventId);
      if (!existing || existing.revision_id !== revisionId || existing.digest !== digest || existing.authority !== authority || existing.origin !== origin) {
        throw new HistoryConflictError(`Event ID ${eventId} was reused with a different approval payload.`);
      }
      return mapApproval(existing);
    }
    const rev = ctx.db.prepare('SELECT * FROM plan_revisions WHERE revision_id = ?').get(revisionId);
    if (!rev) throw new HistoryConflictError(`Unknown plan revision: ${revisionId}`);
    if (rev.digest !== digest) throw new HistoryConflictError(`Approval digest mismatch for revision ${revisionId}.`);
    const approvalId = randomUUID();
    const seq = ctx.appendEvent({ eventId, kind: 'plan_approval', origin, createdAt: approvedAt, sessionId: rev.session_id,
      boardRepo: rev.board_repo, cardNumber: rev.card_number, payload: { approvalId, revisionId, digest, authority } });
    ctx.db.prepare('INSERT INTO approvals (approval_id, event_id, revision_id, digest, authority, origin, approved_at, seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(approvalId, eventId, revisionId, digest, authority, origin, approvedAt, seq);
    return mapApproval(ctx.db.prepare('SELECT * FROM approvals WHERE approval_id = ?').get(approvalId));
  });
}

export function createPlanOps(ctx, getSession) {
  return {
    recordPlanRevision: (opts) => recordPlanRevisionOp(ctx, opts),
    recordApproval: (opts) => recordApprovalOp(ctx, opts),
    getCardHistory(boardRepo, cardNumber) {
      const revisions = ctx.db.prepare('SELECT * FROM plan_revisions WHERE board_repo = ? AND card_number = ? ORDER BY seq ASC').all(boardRepo, cardNumber).map(mapRevision);
      const approvals = ctx.db.prepare('SELECT a.* FROM approvals a JOIN plan_revisions r ON r.revision_id = a.revision_id WHERE r.board_repo = ? AND r.card_number = ? ORDER BY a.seq ASC').all(boardRepo, cardNumber).map(mapApproval);
      const sessionRows = ctx.db.prepare('SELECT DISTINCT session_id FROM session_cards WHERE board_repo = ? AND card_number = ? ORDER BY session_id ASC').all(boardRepo, cardNumber);
      const sessions = sessionRows.map((r) => getSession(r.session_id)).filter(Boolean);
      const events = ctx.db.prepare('SELECT * FROM events WHERE (board_repo = ? AND card_number = ?) OR session_id IN (SELECT session_id FROM session_cards WHERE board_repo = ? AND card_number = ?) ORDER BY seq ASC').all(boardRepo, cardNumber, boardRepo, cardNumber).map(mapEvent);
      return { revisions, approvals, sessions, events };
    },
    findRevisionByComment(boardRepo, cardNumber, upstreamCommentId) {
      if (!upstreamCommentId) return null;
      const row = ctx.db.prepare('SELECT * FROM plan_revisions WHERE board_repo = ? AND card_number = ? AND upstream_comment_id = ? ORDER BY seq DESC LIMIT 1').get(boardRepo, cardNumber, upstreamCommentId);
      return row ? mapRevision(row) : null;
    },
    recordCustomEvent({ eventId = randomUUID(), kind, origin, sessionId = null, boardRepo = null, cardNumber = null, payload = {}, createdAt = nowIso() }) {
      return ctx.inWriteTx(() => {
        const payloadJson = JSON.stringify(payload);
        const existing = ctx.db.prepare('SELECT * FROM events WHERE event_id = ?').get(eventId);
        if (existing) {
          if (existing.kind !== kind || existing.origin !== origin || existing.session_id !== sessionId
            || existing.board_repo !== boardRepo || existing.card_number !== cardNumber || existing.payload_json !== payloadJson) {
            throw new HistoryConflictError(`Event ID ${eventId} was reused with a different event payload.`);
          }
          return mapEvent(existing);
        }
        const seq = ctx.appendEvent({ eventId, kind, origin, createdAt, sessionId, boardRepo, cardNumber, payload });
        return mapEvent(ctx.db.prepare('SELECT * FROM events WHERE seq = ?').get(seq));
      });
    },
  };
}
