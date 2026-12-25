// Row mappers and shared SQLite query helpers for Cairvio plan history.

export function mapRevision(r) {
  return {
    revisionId: r.revision_id, eventId: r.event_id, boardRepo: r.board_repo, cardNumber: r.card_number,
    sessionId: r.session_id, parentRevisionId: r.parent_revision_id, kind: r.kind, provenance: r.provenance,
    text: r.text, paths: JSON.parse(r.paths_json), digest: r.digest, upstreamCommentId: r.upstream_comment_id,
    createdAt: r.created_at, seq: r.seq,
  };
}

export function mapApproval(a) {
  return {
    approvalId: a.approval_id, eventId: a.event_id, revisionId: a.revision_id, digest: a.digest,
    authority: a.authority, origin: a.origin, approvedAt: a.approved_at, seq: a.seq,
  };
}

export function mapEvent(e) {
  return {
    seq: e.seq, eventId: e.event_id, kind: e.kind, origin: e.origin, createdAt: e.created_at,
    sessionId: e.session_id, boardRepo: e.board_repo, cardNumber: e.card_number, payload: JSON.parse(e.payload_json),
  };
}

export function mapCheck(c) {
  return {
    evidenceId: c.evidence_id, eventId: c.event_id, sessionId: c.session_id, kind: c.kind,
    planRevisionId: c.plan_revision_id, candidateTree: c.candidate_tree, candidateCommit: c.candidate_commit,
    reviewKey: c.review_key, status: c.status, summary: JSON.parse(c.summary_json), recordedAt: c.recorded_at, seq: c.seq,
  };
}

export function mapDelivery(d) {
  return {
    deliveryId: d.delivery_id, eventId: d.event_id, sessionId: d.session_id, status: d.status,
    candidateCommit: d.candidate_commit, landedCommit: d.landed_commit, prUrl: d.pr_url, note: d.note,
    recordedAt: d.recorded_at, seq: d.seq,
  };
}

export function mapDecision(d) {
  return {
    decisionId: d.decision_id, eventId: d.event_id, boardRepo: d.board_repo, cardNumber: d.card_number,
    sessionId: d.session_id, planRevisionId: d.plan_revision_id, statement: d.statement, status: d.status,
    authority: d.authority, reason: d.reason, evidence: JSON.parse(d.evidence_json),
    supersedesDecisionId: d.supersedes_decision_id, createdAt: d.created_at, updatedAt: d.updated_at, seq: d.seq,
  };
}

export function mapDecisionLink(l) {
  return {
    linkId: l.link_id, eventId: l.event_id, fromDecisionId: l.from_decision_id, toDecisionId: l.to_decision_id,
    relation: l.relation, reason: l.reason, createdAt: l.created_at, seq: l.seq,
  };
}

/** Returns the active plan revision ID for a session+card (latest adopted revision, or pinned revision). */
export function activeRevForSessionCard(db, sid, repo, cardNum) {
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
}
