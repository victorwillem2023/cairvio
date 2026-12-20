// Workflow capture helpers for board plan saves, partial-failure deduplication, local amendments, and imported plans.
import { PLAN_MARK } from './board.mjs';
import { captureDecisionsFromPlan } from './history-decisions.mjs';
import { canonicalizePlan } from './history-plan.mjs';
import { openHistoryStore } from './history-store.mjs';

function stripBoardPlanWrapper(body) {
  let text = String(body ?? '').trim();
  if (text.startsWith(PLAN_MARK)) {
    text = text.slice(PLAN_MARK.length).trimStart();
    text = text.replace(/^\*\*(?:Approved plan|Plan)\*\*[^\n]*\n+/, '');
  }
  text = text.replace(/\n+\*\*Touches:\*\*[^\n]*$/, '');
  return text.trim();
}

/**
 * Checks whether the latest board plan save on this card previously posted a GitHub comment with matching
 * text, paths, and approval state, but failed to update Touches, so a retry can skip re-posting a duplicate comment.
 * Read-only and zero-allocation when no history exists.
 */
export function findPendingPartialSave(projectRoot, { boardRepo, cardNumber, text, touches = [], approvedOn = null, home } = {}) {
  const canonical = canonicalizePlan({ text: String(text ?? '').trim(), paths: touches });
  const wantApproved = Boolean(approvedOn);
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (!store.exists) return null;
    const { revisions, events } = store.getCardHistory(boardRepo, Number(cardNumber));
    const latestBoardRev = revisions.filter((r) => r.sessionId === null).at(-1);
    if (!latestBoardRev) return null;
    const resolvedComments = new Set(
      events
        .filter((e) => e.kind === 'partial_board_save_resolved' && typeof e.payload?.commentId === 'string')
        .map((e) => e.payload.commentId),
    );
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i];
      if (e.kind !== 'partial_board_save') continue;
      if (e.payload?.revisionId !== latestBoardRev.revisionId) continue;
      if (e.payload?.digest !== canonical.digest) continue;
      if (Boolean(e.payload?.approved) !== wantApproved) continue;
      const cid = typeof e.payload?.commentId === 'string' ? e.payload.commentId : null;
      if (cid && resolvedComments.has(cid)) continue;
      return {
        commentId: cid,
        commentUrl: typeof e.payload?.commentUrl === 'string' ? e.payload.commentUrl : null,
        revisionId: latestBoardRev.revisionId,
      };
    }
    return null;
  } finally {
    store.close();
  }
}

/**
 * Captures a board plan save (or partial save where comment succeeded and touchCard failed) into local history.
 * Deduplicates by upstream comment ID; deliberate reapproval with a new comment ID records a separate approval event.
 */
export function captureBoardPlanSave(projectRoot, {
  home,
  boardRepo,
  cardNumber,
  text,
  touches = [],
  approvedOn = null,
  commentId = null,
  commentUrl = null,
  partialTouchesError = null,
  origin = 'board:--plan-save',
}) {
  const trimmed = String(text ?? '').trim();
  const canonical = canonicalizePlan({ text: trimmed, paths: touches });
  const card = Number(cardNumber);
  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    let revision = commentId ? store.findRevisionByComment(boardRepo, card, commentId) : null;
    if (!revision || revision.digest !== canonical.digest) {
      const existing = store.getCardHistory(boardRepo, card).revisions.filter((r) => r.sessionId === null);
      const parentRevisionId = existing.at(-1)?.revisionId ?? null;
      revision = store.recordPlanRevision({
        eventId: commentId ? `board-plan:${boardRepo}#${card}:${commentId}:${canonical.digest.slice(0, 12)}` : undefined,
        origin,
        boardRepo,
        cardNumber: card,
        sessionId: null,
        parentRevisionId,
        allowFork: true,
        kind: 'board_plan',
        provenance: 'local_board_save',
        text: canonical.text,
        paths: canonical.paths,
        upstreamCommentId: commentId,
      });
    }

    let approval = null;
    if (approvedOn) {
      approval = store.recordApproval({
        eventId: commentId ? `board-approve:${boardRepo}#${card}:${commentId}:${revision.digest.slice(0, 12)}` : undefined,
        origin,
        revisionId: revision.revisionId,
        digest: revision.digest,
        authority: 'workflow_recorded',
      });
    }

    captureDecisionsFromPlan(store, {
      origin,
      boardRepo,
      cardNumber: card,
      sessionId: null,
      planRevisionId: revision.revisionId,
      text: canonical.text,
      approved: Boolean(approvedOn),
      imported: false,
      paths: canonical.paths,
    });

    if (partialTouchesError) {
      store.recordCustomEvent({
        kind: 'partial_board_save',
        origin,
        boardRepo,
        cardNumber: card,
        payload: {
          revisionId: revision.revisionId,
          digest: revision.digest,
          approved: Boolean(approvedOn),
          commentId,
          commentUrl,
          error: String(partialTouchesError).slice(0, 400),
        },
      });
    } else if (commentId) {
      const hadPartial = store.getCardHistory(boardRepo, card).events.some(
        (e) => e.kind === 'partial_board_save' && e.payload?.commentId === commentId,
      );
      if (hadPartial) {
        store.recordCustomEvent({
          eventId: `partial-resolved:${boardRepo}#${card}:${commentId}`,
          kind: 'partial_board_save_resolved',
          origin,
          boardRepo,
          cardNumber: card,
          payload: { revisionId: revision.revisionId, commentId, touches: canonical.paths },
        });
      }
    }

    return { revision, approval, partial: Boolean(partialTouchesError) };
  } finally {
    store.close();
  }
}

/**
 * Records a private local amendment tied to a session. Never publishes to GitHub and never approves itself.
 */
export function recordLocalAmendment(projectRoot, {
  home,
  sessionId,
  boardRepo = null,
  cardNumber = null,
  text,
  paths = [],
  parentRevisionId = null,
  expectedHeadRevisionId = undefined,
  allowFork = false,
  origin = 'session:amend',
}) {
  if (!sessionId || typeof sessionId !== 'string') {
    throw new Error('Local amendment requires a sessionId.');
  }
  const trimmed = String(text ?? '').trim();
  if (!trimmed) throw new Error('Amendment text cannot be empty.');
  const canonical = canonicalizePlan({ text: trimmed, paths });
  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    if (!store.getSession(sessionId)) {
      throw new Error(`Unknown session "${sessionId}". Bind the session before recording a local amendment.`);
    }
    const rev = store.recordPlanRevision({
      origin,
      boardRepo,
      cardNumber: cardNumber != null ? Number(cardNumber) : null,
      sessionId,
      parentRevisionId,
      expectedHeadRevisionId,
      allowFork,
      kind: 'local_amendment',
      provenance: 'local_amendment',
      text: canonical.text,
      paths: canonical.paths,
    });
    captureDecisionsFromPlan(store, {
      origin,
      boardRepo,
      cardNumber: cardNumber != null ? Number(cardNumber) : null,
      sessionId,
      planRevisionId: rev.revisionId,
      text: canonical.text,
      approved: false,
      imported: false,
      paths: canonical.paths,
    });
    return rev;
  } finally {
    store.close();
  }
}

/**
 * Captures a board plan read from GitHub that was not witnessed locally when saved.
 * Marks it explicitly as imported provenance and never fabricates a workflow-recorded approval.
 */
export function captureImportedBoardPlan(projectRoot, {
  home,
  boardRepo,
  cardNumber,
  plan,
  touches = [],
  origin = 'board:import',
}) {
  if (!plan?.body) return null;
  const unwrapped = stripBoardPlanWrapper(plan.body);
  const canonical = canonicalizePlan({ text: unwrapped || String(plan.body).trim(), paths: touches });
  const card = Number(cardNumber);
  const commentId = plan.commentId ?? null;
  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const history = store.getCardHistory(boardRepo, card);
    const boardRevs = history.revisions.filter((r) => r.sessionId === null);
    let revision = commentId ? boardRevs.findLast((r) => r.upstreamCommentId === commentId && r.digest === canonical.digest) ?? null : null;
    if (!revision) {
      const latestBoard = boardRevs.at(-1) ?? null;
      if (latestBoard && latestBoard.digest === canonical.digest) {
        revision = latestBoard;
      } else {
        revision = store.recordPlanRevision({
          eventId: `import-plan:${boardRepo}#${card}:${commentId ?? 'none'}:${canonical.digest.slice(0, 12)}`,
          origin,
          boardRepo,
          cardNumber: card,
          sessionId: null,
          parentRevisionId: boardRevs.at(-1)?.revisionId ?? null,
          allowFork: true,
          kind: 'imported_plan',
          provenance: 'imported_from_board',
          text: canonical.text,
          paths: canonical.paths,
          upstreamCommentId: commentId,
        });
      }
    }

    let approval = null;
    if (plan.approvedOn) {
      const existingApproval = history.approvals.findLast((a) => a.revisionId === revision.revisionId && a.digest === revision.digest);
      if (existingApproval) {
        approval = existingApproval;
      } else {
        approval = store.recordApproval({
          eventId: `import-approve:${boardRepo}#${card}:${commentId ?? 'none'}:${revision.digest.slice(0, 12)}`,
          origin,
          revisionId: revision.revisionId,
          digest: revision.digest,
          authority: 'imported_board_marker',
        });
      }
    }

    if (revision.provenance !== 'local_board_save') {
      captureDecisionsFromPlan(store, {
        origin,
        boardRepo,
        cardNumber: card,
        sessionId: null,
        planRevisionId: revision.revisionId,
        text: canonical.text,
        approved: Boolean(plan.approvedOn),
        imported: true,
        paths: canonical.paths,
      });
    }
    return { revision, approval };
  } finally {
    store.close();
  }
}
