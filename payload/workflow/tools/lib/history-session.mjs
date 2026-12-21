// Session binding, durable session IDs, working spec capture, and gate/review evidence recording.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig } from './config.mjs';
import { specFiles } from './claims.mjs';
import { captureDecisionsFromPlan } from './history-decisions.mjs';
import { canonicalizePlan } from './history-plan.mjs';
import { openHistoryStore } from './history-store.mjs';
import { mainOf, specOf } from './sessionclaims.mjs';

const SESSION_ID_RE = /^[0-9a-f-]{8,64}$/i;

const git = (cwd, ...args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();

const gitQuiet = (cwd, ...args) => {
  try { return git(cwd, ...args); } catch { return ''; }
};

/** Returns the durable session ID stored on `branch.<topic>.kitSessionId`, or null if absent. */
export function sessionIdOf(mainDir, topic) {
  if (!topic) return null;
  const val = gitQuiet(mainDir, 'config', '--get', `branch.${topic}.kitSessionId`);
  return SESSION_ID_RE.test(val) ? val : null;
}

/** Returns the durable session ID for `topic`, creating and persisting one on the branch config if absent. */
export function ensureSessionId(mainDir, topic) {
  const existing = sessionIdOf(mainDir, topic);
  if (existing) return existing;
  const id = randomUUID();
  git(mainDir, 'config', `branch.${topic}.kitSessionId`, id);
  return id;
}

function boardRepoOf(projectRoot) {
  try {
    const repo = readConfig(projectRoot).board?.repo;
    if (repo) return repo;
  } catch { /* fall through */ }
  try {
    const p = join(projectRoot, 'cairvio.json');
    if (existsSync(p)) {
      const doc = JSON.parse(readFileSync(p, 'utf8'));
      return doc?.board?.repo ?? doc?.repo ?? null;
    }
  } catch { /* ignore */ }
  return null;
}

/** Captures an updated working spec (from standalone `.cairvio/specs` or legacy `workflow/specs`) when changed. */
export function captureWorkingSpec(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = projectRoot,
  topic,
  sessionId = sessionIdOf(mainDir, topic),
  origin = 'session:spec',
}) {
  if (!topic || !sessionId) return null;
  const specText = specOf(mainDir, topic, worktreeDir);
  if (!specText || !specText.trim()) return null;
  const paths = specFiles(specText);
  const canonical = canonicalizePlan({ text: specText.trim(), paths });

  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const sess = store.getSession(sessionId);
    if (!sess) return null;
    const prevSpecs = sess.revisions.filter((r) => r.kind === 'working_spec');
    const last = prevSpecs.at(-1) ?? null;
    if (last && last.digest === canonical.digest) return null;
    const singleCard = sess.cards.length === 1 ? sess.cards[0] : null;
    const rev = store.recordPlanRevision({
      origin,
      boardRepo: singleCard?.boardRepo ?? null,
      cardNumber: singleCard?.cardNumber ?? null,
      sessionId,
      parentRevisionId: last?.revisionId ?? singleCard?.pinnedRevisionId ?? null,
      allowFork: true,
      kind: 'working_spec',
      provenance: 'working_spec',
      text: canonical.text,
      paths: canonical.paths,
    });
    captureDecisionsFromPlan(store, {
      origin,
      boardRepo: singleCard?.boardRepo ?? null,
      cardNumber: singleCard?.cardNumber ?? null,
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
 * Binds a newly created or adopted session to its durable ID, starting commit, stacked parent,
 * exact pinned board plan revision(s) per card, and any existing working spec.
 */
export function captureSessionStart(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = projectRoot,
  topic,
  cards = [],
  stackedOnTopic = null,
  origin = 'session:make',
}) {
  if (!topic) return null;
  const sessionId = ensureSessionId(mainDir, topic);
  const startCommit = gitQuiet(worktreeDir, 'rev-parse', 'HEAD') || gitQuiet(mainDir, 'rev-parse', 'HEAD');
  if (!startCommit) return null;
  const stackedOnSessionId = stackedOnTopic ? sessionIdOf(mainDir, stackedOnTopic) : null;
  const boardRepo = boardRepoOf(projectRoot);
  const cardNumbers = (Array.isArray(cards) ? cards : String(cards ?? '').split(','))
    .map((n) => Number(n))
    .filter((n) => Number.isSafeInteger(n) && n > 0);

  const store = openHistoryStore(projectRoot, { home, readonly: false });
  let bound;
  try {
    const existingSession = store.getSession(sessionId);
    const existingPins = new Map(
      (existingSession?.cards ?? []).map((c) => [`${c.boardRepo}\0${c.cardNumber}`, c.pinnedRevisionId]),
    );
    const bindings = [];
    if (boardRepo) {
      for (const cardNumber of cardNumbers) {
        const key = `${boardRepo}\0${cardNumber}`;
        if (existingPins.has(key) && existingPins.get(key) != null) {
          bindings.push({ boardRepo, cardNumber, pinnedRevisionId: existingPins.get(key) });
        } else {
          const cardHistory = store.getCardHistory(boardRepo, cardNumber);
          const latestBoard = cardHistory.revisions.filter((r) => r.sessionId === null).at(-1) ?? null;
          bindings.push({ boardRepo, cardNumber, pinnedRevisionId: latestBoard?.revisionId ?? null });
        }
      }
    }
    bound = store.bindSession({
      origin,
      sessionId,
      topic,
      startCommit,
      stackedOnSessionId,
      stackedOnTopic: stackedOnTopic || null,
      cards: bindings,
    });
  } finally {
    store.close();
  }

  captureWorkingSpec(projectRoot, { home, mainDir, worktreeDir, topic, sessionId, origin });

  const reader = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    return reader.getSession(sessionId) ?? bound;
  } finally {
    reader.close();
  }
}

/**
 * Records gate or independent review evidence for a tracked session, bound to its current plan revision
 * and candidate Git tree / review key. No-ops cleanly for legacy sessions with no recorded session ID.
 */
export function captureCheckEvidence(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = projectRoot,
  topic,
  sessionId = undefined,
  eventId = undefined,
  planRevisionId: explicitPlanRevisionId = undefined,
  kind,
  candidateTree = null,
  candidateCommit = null,
  reviewKey = null,
  status,
  summary = {},
  origin = kind,
}) {
  if (!topic && !sessionId) return null;
  const resolvedSessionId = sessionId ?? sessionIdOf(mainDir, topic);
  if (!resolvedSessionId) return null;
  if (topic && explicitPlanRevisionId === undefined) {
    try { captureWorkingSpec(projectRoot, { home, mainDir, worktreeDir, topic, sessionId: resolvedSessionId, origin }); } catch { /* best-effort */ }
  }
  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const sess = store.getSession(resolvedSessionId);
    if (!sess) return null;
    const planRevisionId = explicitPlanRevisionId !== undefined
      ? explicitPlanRevisionId
      : (sess.revisions.at(-1)?.revisionId ?? sess.cards.find((c) => c.pinnedRevisionId)?.pinnedRevisionId ?? null);
    const cardRevisions = summary?.cardRevisions ?? Object.fromEntries(
      sess.cards.map((c) => {
        const cardSessionRev = (sess.revisions ?? [])
          .filter((r) => (r.boardRepo === c.boardRepo && r.cardNumber === c.cardNumber) || (sess.cards.length === 1 && r.cardNumber == null))
          .at(-1);
        return [`${c.boardRepo}#${c.cardNumber}`, cardSessionRev?.revisionId ?? c.pinnedRevisionId ?? null];
      }),
    );
    return store.recordCheckEvidence({
      ...(eventId ? { eventId } : {}),
      origin,
      sessionId: resolvedSessionId,
      kind,
      planRevisionId,
      candidateTree,
      candidateCommit,
      reviewKey,
      status,
      summary: { ...summary, ...(sess.cards.length ? { cardRevisions } : {}) },
    });
  } finally {
    store.close();
  }
}

function staleAssumptionsFor(store, decisions, locallySupersededBy = new Map()) {
  if (!decisions.length) return [];
  const allDecisions = new Map(store.listDecisions().map((d) => [d.decisionId, d]));
  const supersededBy = new Map(locallySupersededBy);
  for (const d of allDecisions.values()) {
    if (d.supersedesDecisionId && (d.status === 'approved' || d.status === 'superseded') && !supersededBy.has(d.supersedesDecisionId)) {
      supersededBy.set(d.supersedesDecisionId, d);
    }
  }
  const resolveReplacement = (id) => {
    let cur = supersededBy.get(id) ?? null;
    const seen = new Set([id]);
    while (cur && (cur.status === 'superseded' || locallySupersededBy.has(cur.decisionId)) && supersededBy.has(cur.decisionId) && !seen.has(cur.decisionId)) {
      seen.add(cur.decisionId);
      cur = supersededBy.get(cur.decisionId);
    }
    return cur;
  };
  const stale = [];
  for (const dec of decisions) {
    for (const link of store.listDecisionLinks({ fromDecisionId: dec.decisionId })) {
      if (link.relation !== 'assumes' && link.relation !== 'depends_on') continue;
      const target = allDecisions.get(link.toDecisionId);
      if (!target) continue;
      const isLocallySuperseded = locallySupersededBy.has(target.decisionId);
      const effectiveTargetStatus = isLocallySuperseded ? 'superseded' : target.status;
      if (effectiveTargetStatus !== 'rejected' && effectiveTargetStatus !== 'superseded') continue;
      const replacement = effectiveTargetStatus === 'superseded' ? resolveReplacement(target.decisionId) : null;
      stale.push({
        fromDecisionId: dec.decisionId,
        fromStatement: dec.statement,
        relation: link.relation,
        targetDecisionId: target.decisionId,
        targetStatement: target.statement,
        targetStatus: effectiveTargetStatus,
        supersededByDecisionId: replacement?.decisionId ?? null,
        supersededByStatement: replacement?.statement ?? null,
        reason: link.reason,
      });
    }
  }
  return stale;
}

function summarizeDecision(d) {
  return {
    decisionId: d.decisionId,
    boardRepo: d.boardRepo,
    cardNumber: d.cardNumber,
    sessionId: d.sessionId,
    statement: d.statement,
    status: d.status,
    authority: d.authority,
    reason: d.reason,
    supersedesDecisionId: d.supersedesDecisionId,
    planRevisionId: d.planRevisionId,
    kind: d.evidence?.kind === 'departure' ? 'departure' : 'idea',
    location: typeof d.evidence?.location === 'string' ? d.evidence.location : null,
    reportedBy: typeof d.evidence?.reportedBy === 'string' ? d.evidence.reportedBy : null,
    updatedAt: d.updatedAt,
  };
}

function summarizePlanRevision(rev, approvals = []) {
  if (!rev) return null;
  return {
    revisionId: rev.revisionId,
    digest: rev.digest,
    kind: rev.kind,
    provenance: rev.provenance,
    paths: rev.paths,
    text: rev.text,
    approvals: approvals.map((a) => ({ authority: a.authority, approvedAt: a.approvedAt })),
    isApproved: approvals.length > 0,
    createdAt: rev.createdAt,
  };
}

/**
 * Builds a partitioned read-only view of one session across all bound cards plus any session-level (unassigned) items.
 * Never merges two cards' approvals, decisions, or amendments, and never assumes a pinned revision is approved.
 */
export function buildSessionCardViews(store, session) {
  const sessionRevs = session.revisions ?? [];
  const sessionDecisions = store.listDecisions({ sessionId: session.sessionId });
  const cardViews = [];

  for (const c of session.cards ?? []) {
    const cardHistory = store.getCardHistory(c.boardRepo, c.cardNumber);
    const approvalsByRev = new Map();
    for (const a of cardHistory.approvals) {
      const list = approvalsByRev.get(a.revisionId) ?? [];
      list.push(a);
      approvalsByRev.set(a.revisionId, list);
    }

    const boardRevs = cardHistory.revisions.filter((r) => r.sessionId === null);
    const pinnedRev = c.pinnedRevisionId
      ? (cardHistory.revisions.find((r) => r.revisionId === c.pinnedRevisionId) ?? null)
      : null;
    const adoptedEvents = (cardHistory.events ?? []).filter(
      (e) => e.kind === 'plan_adopted' && e.sessionId === session.sessionId && e.boardRepo === c.boardRepo && e.cardNumber === c.cardNumber,
    );
    const latestAdoptedId = adoptedEvents.at(-1)?.payload?.adoptedRevisionId ?? null;
    const adoptedRev = latestAdoptedId
      ? (cardHistory.revisions.find((r) => r.revisionId === latestAdoptedId) ?? null)
      : null;
    const activeRev = adoptedRev ?? pinnedRev;
    const latestBoardRev = boardRevs.at(-1) ?? null;
    const latestApprovedBoardRev = [...boardRevs].reverse().find((r) => (approvalsByRev.get(r.revisionId)?.length ?? 0) > 0) ?? null;
    const isNewerThanPinned = Boolean(
      latestBoardRev && (!pinnedRev || (latestBoardRev.revisionId !== pinnedRev.revisionId && latestBoardRev.seq > pinnedRev.seq)),
    );
    const isNewerThanActive = Boolean(
      latestBoardRev && (!activeRev || (latestBoardRev.revisionId !== activeRev.revisionId && latestBoardRev.seq > activeRev.seq)),
    );

    const decMap = new Map();
    const allCardDecisions = store.listDecisions({ boardRepo: c.boardRepo, cardNumber: c.cardNumber });
    const activeRevId = activeRev?.revisionId ?? null;
    for (const d of allCardDecisions) {
      if (d.sessionId) continue;
      if (activeRevId && d.planRevisionId && d.planRevisionId !== activeRevId) continue;
      if (!activeRevId && d.planRevisionId) continue;
      decMap.set(d.decisionId, d);
    }
    // Include board-level approved replacement decisions that superseded a decision in this card's active baseline chain.
    let grew = true;
    while (grew) {
      grew = false;
      for (const d of allCardDecisions) {
        if (decMap.has(d.decisionId)) continue;
        if (d.sessionId != null) continue;
        if (d.boardRepo !== c.boardRepo || d.cardNumber !== c.cardNumber) continue;
        if (d.status !== 'approved' && d.status !== 'superseded') continue;
        if (d.authority === 'agent_suggestion') continue;
        if (d.supersedesDecisionId && decMap.has(d.supersedesDecisionId)) {
          decMap.set(d.decisionId, d);
          grew = true;
        }
      }
    }
    for (const d of sessionDecisions) {
      if (d.boardRepo === c.boardRepo && d.cardNumber === c.cardNumber) {
        decMap.set(d.decisionId, d);
      }
    }
    const cardDecisions = [...decMap.values()].sort((a, b) => a.seq - b.seq);
    // Session-scoped supersession (transitive): only include session-scoped decisions matching the active revision
    // (or unpinned decisions with null planRevisionId); keep stale pending proposals visible in pendingProposals so owners can reject them.
    const matchesActiveRev = (d) => activeRevId == null || d.planRevisionId == null || d.planRevisionId === activeRevId;
    const locallySupersededBy = new Map();
    for (const d of cardDecisions) {
      if (d.sessionId === session.sessionId && matchesActiveRev(d) && (d.status === 'approved' || d.status === 'superseded') && d.authority !== 'agent_suggestion' && d.supersedesDecisionId) {
        locallySupersededBy.set(d.supersedesDecisionId, d);
      }
    }
    const effectiveDecisions = cardDecisions
      .filter((d) => d.status === 'approved' && d.authority !== 'agent_suggestion' && !locallySupersededBy.has(d.decisionId) && (d.sessionId == null || matchesActiveRev(d)))
      .map(summarizeDecision);
    const pendingProposals = cardDecisions
      .filter((d) => d.status === 'proposed')
      .map(summarizeDecision);
    const pendingAmendments = sessionRevs
      .filter((r) => r.boardRepo === c.boardRepo && r.cardNumber === c.cardNumber && r.kind === 'local_amendment' && !(approvalsByRev.get(r.revisionId)?.length))
      .map((r) => summarizePlanRevision(r, []));

    cardViews.push({
      boardRepo: c.boardRepo,
      cardNumber: c.cardNumber,
      pinnedRevision: summarizePlanRevision(pinnedRev, pinnedRev ? (approvalsByRev.get(pinnedRev.revisionId) ?? []) : []),
      activeRevision: summarizePlanRevision(activeRev, activeRev ? (approvalsByRev.get(activeRev.revisionId) ?? []) : []),
      latestBoardPlan: latestBoardRev ? {
        ...summarizePlanRevision(latestBoardRev, approvalsByRev.get(latestBoardRev.revisionId) ?? []),
        isNewerThanPinned,
        isNewerThanActive,
        needsReconciliation: isNewerThanActive,
      } : null,
      latestApprovedBoardPlan: summarizePlanRevision(
        latestApprovedBoardRev,
        latestApprovedBoardRev ? (approvalsByRev.get(latestApprovedBoardRev.revisionId) ?? []) : [],
      ),
      effectiveDecisions,
      pendingProposals,
      pendingAmendments,
      staleAssumptions: staleAssumptionsFor(store, cardDecisions, locallySupersededBy),
    });
  }

  const boundCardKeys = new Set((session.cards ?? []).map((c) => `${c.boardRepo}\0${c.cardNumber}`));
  const isUnbound = (item) => item.cardNumber == null || !boundCardKeys.has(`${item.boardRepo}\0${item.cardNumber}`);
  const sessionOnlyDecisions = sessionDecisions.filter(isUnbound);
  const sessionLevel = {
    pendingAmendments: sessionRevs
      .filter((r) => r.kind === 'local_amendment' && isUnbound(r))
      .map((r) => summarizePlanRevision(r, [])),
    pendingProposals: sessionOnlyDecisions.filter((d) => d.status === 'proposed').map(summarizeDecision),
    decisions: sessionOnlyDecisions.map(summarizeDecision),
  };

  return {
    sessionId: session.sessionId,
    topic: session.topic,
    status: session.status,
    cardViews,
    sessionLevel,
  };
}

/**
 * Explicitly adopts a newer approved board plan revision for one session and card, preserving the original pin.
 * Rejects unapproved drafts, unknown revisions, and stale confirmations if an even newer approved board plan arrived.
 */
export function adoptBoardPlanRevision(projectRoot, {
  home,
  sessionId,
  boardRepo,
  cardNumber,
  expectedRevisionId,
  origin = 'board:--plan-adopt',
}) {
  if (!sessionId || !boardRepo || !Number.isSafeInteger(Number(cardNumber)) || Number(cardNumber) <= 0 || !expectedRevisionId) {
    throw new Error('Plan adoption requires sessionId, boardRepo, cardNumber, and expectedRevisionId.');
  }
  const card = Number(cardNumber);
  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const session = store.getSession(sessionId);
    if (!session) throw new Error(`Unknown session "${sessionId}".`);
    const binding = session.cards.find((c) => c.boardRepo === boardRepo && c.cardNumber === card);
    if (!binding) throw new Error(`Session "${sessionId}" is not bound to ${boardRepo}#${card}.`);

    const cardHistory = store.getCardHistory(boardRepo, card);
    const boardRevs = cardHistory.revisions.filter((r) => r.sessionId === null);
    const targetRev = boardRevs.find((r) => r.revisionId === expectedRevisionId);
    if (!targetRev) throw new Error(`Board plan revision "${expectedRevisionId}" not found on ${boardRepo}#${card}.`);
    const approvals = cardHistory.approvals.filter((a) => a.revisionId === targetRev.revisionId);
    if (!approvals.length) {
      throw new Error(`Board plan revision "${expectedRevisionId}" is a draft with no recorded approval and cannot be adopted.`);
    }
    const latestApproved = [...boardRevs].reverse().find((r) => cardHistory.approvals.some((a) => a.revisionId === r.revisionId));
    if (latestApproved && latestApproved.revisionId !== targetRev.revisionId) {
      throw new Error(`Stale confirmation: newer approved board plan "${latestApproved.revisionId}" arrived after "${expectedRevisionId}".`);
    }

    const view = buildSessionCardViews(store, session);
    const cv = view.cardViews.find((v) => v.boardRepo === boardRepo && v.cardNumber === card);
    const prevRev = cv?.activeRevision ?? cv?.pinnedRevision ?? null;
    if (prevRev?.revisionId === targetRev.revisionId) {
      return {
        sessionId,
        boardRepo,
        cardNumber: card,
        previousRevisionId: prevRev.revisionId,
        adoptedRevisionId: targetRev.revisionId,
        adoptedDigest: targetRev.digest,
      };
    }

    store.recordCustomEvent({
      eventId: `plan-adopt:${sessionId}:${boardRepo}#${card}:${targetRev.revisionId}`,
      kind: 'plan_adopted',
      origin,
      sessionId,
      boardRepo,
      cardNumber: card,
      payload: {
        sessionId,
        boardRepo,
        cardNumber: card,
        previousRevisionId: prevRev?.revisionId ?? null,
        previousDigest: prevRev?.digest ?? null,
        adoptedRevisionId: targetRev.revisionId,
        adoptedDigest: targetRev.digest,
        authority: 'workflow_recorded',
      },
    });
    return {
      sessionId,
      boardRepo,
      cardNumber: card,
      previousRevisionId: prevRev?.revisionId ?? null,
      adoptedRevisionId: targetRev.revisionId,
      adoptedDigest: targetRev.digest,
    };
  } finally {
    store.close();
  }
}

/**
 * Finds the durable tracked history session(s) bound to a PR URL or active branch topic.
 * Read-only and zero-allocation when no history store exists.
 */
export function findTrackedSessionForBranch(projectRoot, { home, topic = null, prUrl = null } = {}) {
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (!store.exists) return { status: 'none', session: null, sessions: [] };
    const all = store.listSessions();
    if (prUrl) {
      const byPr = all.filter(
        (s) => s.prUrl === prUrl || (s.deliveries ?? []).some((d) => d.prUrl === prUrl),
      );
      if (byPr.length === 1) return { status: 'matched', session: byPr[0], sessions: byPr };
      if (byPr.length > 1) return { status: 'ambiguous', session: null, sessions: byPr };
    }
    if (topic) {
      const byTopic = all.filter(
        (s) => s.topic === topic && (s.status === 'active' || s.status === 'pr_opened'),
      );
      if (byTopic.length === 1) return { status: 'matched', session: byTopic[0], sessions: byTopic };
      if (byTopic.length > 1) return { status: 'ambiguous', session: null, sessions: byTopic };
    }
    return { status: 'none', session: null, sessions: [] };
  } finally {
    store.close();
  }
}

/**
 * Read-only shared view of a session, partitioned per (boardRepo, cardNumber) with session-level items separated.
 * Returns null if no history store exists or the session is unknown (zero-allocation when absent).
 */
export function readSessionView(projectRoot, { sessionId, home }) {
  if (!sessionId) return null;
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (!store.exists) return null;
    const session = store.getSession(sessionId);
    if (!session) return null;
    return buildSessionCardViews(store, session);
  } finally {
    store.close();
  }
}
