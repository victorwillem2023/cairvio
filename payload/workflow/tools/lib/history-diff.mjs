// Offline plan delta, advisory scope comparison, and deterministic report builder for Cairvio history.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { readConfig } from './config.mjs';
import { openHistoryStore } from './history-store.mjs';
import { buildSessionCardViews, sessionIdOf } from './history-session.mjs';

const asciiCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const gitQuiet = (cwd, ...args) => {
  try {
    return execFileSync('git', ['--no-optional-locks', ...args], {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 32 << 20,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  } catch {
    return null;
  }
};

/** Computes deterministic multiset line additions and removals between two plan texts. */
export function diffPlanText(baseText, nextText) {
  const baseLines = String(baseText ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const nextLines = String(nextText ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const baseCounts = new Map();
  for (const l of baseLines) baseCounts.set(l, (baseCounts.get(l) ?? 0) + 1);
  const nextCounts = new Map();
  for (const l of nextLines) nextCounts.set(l, (nextCounts.get(l) ?? 0) + 1);
  const added = [];
  const remBase = new Map(baseCounts);
  for (const l of nextLines) {
    const c = remBase.get(l) ?? 0;
    if (c > 0) remBase.set(l, c - 1);
    else added.push(l);
  }
  const removed = [];
  const remNext = new Map(nextCounts);
  for (const l of baseLines) {
    const c = remNext.get(l) ?? 0;
    if (c > 0) remNext.set(l, c - 1);
    else removed.push(l);
  }
  return { added, removed };
}

/** Computes sorted path additions and removals between two normalized path lists. */
export function diffDeclaredPaths(basePaths = [], nextPaths = []) {
  const baseSet = new Set(basePaths);
  const nextSet = new Set(nextPaths);
  return {
    added: [...nextSet].filter((p) => !baseSet.has(p)).sort(asciiCmp),
    removed: [...baseSet].filter((p) => !nextSet.has(p)).sort(asciiCmp),
  };
}

function pathMatches(file, declared) {
  const clean = declared.replace(/\/$/, '');
  return file === declared || file === clean || file.startsWith(`${clean}/`);
}

/**
 * Compares declared paths against actual changed files. Advisory only.
 * Missing or empty declared scope returns `status: 'unknown'` rather than an empty allowlist.
 */
export function compareScope({ originalPaths = [], amendmentPaths = [], changedFiles = null }) {
  const orig = [...new Set(originalPaths)].sort(asciiCmp);
  const amend = [...new Set(amendmentPaths)].sort(asciiCmp);
  // Finding 8 (6.2.1): amendment paths are advisory overlays only and must NEVER act as an approved baseline.
  if (!orig.length) {
    return {
      status: 'unknown',
      advisory: true,
      changedCount: Array.isArray(changedFiles) ? changedFiles.length : null,
      outsideOriginal: [],
      coveredByAmendment: [],
      unexplained: [],
      untouchedPlanned: [],
    };
  }
  if (!Array.isArray(changedFiles)) {
    return {
      status: 'unknown',
      advisory: true,
      changedCount: null,
      outsideOriginal: [],
      coveredByAmendment: [],
      unexplained: [],
      untouchedPlanned: [],
    };
  }
  const changed = [...new Set(changedFiles)].sort(asciiCmp);
  const baseline = orig;
  const outsideOriginal = changed.filter((f) => !baseline.some((p) => pathMatches(f, p)));
  const coveredByAmendment = orig.length
    ? outsideOriginal.filter((f) => amend.some((p) => pathMatches(f, p)))
    : [];
  const coveredSet = new Set(coveredByAmendment);
  const unexplained = outsideOriginal.filter((f) => !coveredSet.has(f));
  const untouchedPlanned = baseline.filter((p) => !changed.some((f) => pathMatches(f, p)));
  return {
    status: 'compared',
    advisory: true,
    changedCount: changed.length,
    outsideOriginal,
    coveredByAmendment,
    unexplained,
    untouchedPlanned,
  };
}

function findLiveWorktreeForSession(projectRoot, session) {
  if (!session.topic) return null;
  if (sessionIdOf(projectRoot, session.topic) !== session.sessionId) return null;
  const raw = gitQuiet(projectRoot, 'worktree', 'list', '--porcelain');
  if (!raw) return null;
  for (const block of raw.split(/\r?\n\r?\n/)) {
    const dir = /^worktree (.+)$/m.exec(block)?.[1]?.trim();
    const branch = /^branch refs\/heads\/(.+)$/m.exec(block)?.[1]?.trim();
    if (dir && branch === session.topic && existsSync(dir)) return resolve(dir);
  }
  return null;
}

function resolveChangedFilesAndTree(projectRoot, session) {
  const liveDir = findLiveWorktreeForSession(projectRoot, session);
  if (liveDir) {
    if (!session.startCommit) return { changedFiles: null, currentTree: null, isDirty: false, source: 'unavailable' };
    const committed = gitQuiet(liveDir, '-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', '-z', session.startCommit);
    const untracked = gitQuiet(liveDir, '-c', 'core.quotePath=false', 'ls-files', '--others', '--exclude-standard', '-z');
    if (committed === null || untracked === null) {
      return { changedFiles: null, currentTree: null, isDirty: false, source: 'unavailable' };
    }
    const files = [...new Set([...committed.split('\0'), ...untracked.split('\0')].filter((f) => f && f !== 'node_modules'))].sort(asciiCmp);
    // Strictly read-only: never call treeOf() (git add / write-tree) during history reads.
    const status = gitQuiet(liveDir, 'status', '--porcelain=v1', '-z', '--untracked-files=all') ?? '';
    const isDirty = status.split('\0').some((l) => l && !/^\?\? node_modules\/?$/.test(l));
    const currentTree = isDirty ? null : gitQuiet(liveDir, 'rev-parse', 'HEAD^{tree}');
    return { changedFiles: files, currentTree, isDirty, source: 'live_worktree' };
  }
  const targetCommit = session.landedCommit || session.candidateCommit || null;
  if (session.startCommit && targetCommit) {
    const diff = gitQuiet(projectRoot, '-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', '-z', session.startCommit, targetCommit);
    if (diff !== null) {
      const files = [...new Set(diff.split('\0').filter((f) => f && f !== 'node_modules'))].sort(asciiCmp);
      const commitTree = gitQuiet(projectRoot, 'rev-parse', `${targetCommit}^{tree}`);
      return { changedFiles: files, currentTree: commitTree, isDirty: false, source: 'archived_commit' };
    }
  }
  return { changedFiles: null, currentTree: null, isDirty: false, source: 'unavailable' };
}

function summarizeChecks(checks, currentTree, isDirty, latestRevisionId, focusCard = null) {
  if (!checks.length) {
    return { status: 'none', gate: null, review: null };
  }
  const latestGate = checks.filter((c) => c.kind === 'gate').at(-1) ?? null;
  const latestReview = checks.filter((c) => c.kind === 'review').at(-1) ?? null;
  const latest = [latestGate, latestReview].filter(Boolean);
  const focusKey = focusCard ? `${focusCard.boardRepo}#${focusCard.cardNumber}` : null;
  const recordedRevFor = (c) => {
    if (focusKey && c.summary?.cardRevisions && Object.prototype.hasOwnProperty.call(c.summary.cardRevisions, focusKey)) {
      return c.summary.cardRevisions[focusKey];
    }
    return c.planRevisionId;
  };
  const planStale = Boolean(latestRevisionId) && latest.some((c) => recordedRevFor(c) !== latestRevisionId);
  const treeStale = Boolean(currentTree) && latest.some((c) => c.candidateTree && c.candidateTree !== currentTree);
  let status;
  if (planStale || treeStale) status = 'stale';
  else if (isDirty || !currentTree) status = 'unknown';
  else status = 'current';
  return {
    status,
    gate: latestGate ? { status: latestGate.status, candidateTree: latestGate.candidateTree, recordedAt: latestGate.recordedAt } : null,
    review: latestReview ? { status: latestReview.status, candidateTree: latestReview.candidateTree, reviewKey: latestReview.reviewKey, recordedAt: latestReview.recordedAt } : null,
  };
}

function findStaleAssumptions(store, decisions) {
  if (!decisions.length) return [];
  const allDecisions = new Map(store.listDecisions().map((d) => [d.decisionId, d]));
  const supersededBy = new Map();
  for (const d of allDecisions.values()) {
    if (d.supersedesDecisionId && (d.status === 'approved' || d.status === 'superseded')) {
      supersededBy.set(d.supersedesDecisionId, d);
    }
  }
  const resolveReplacement = (id) => {
    let cur = supersededBy.get(id) ?? null;
    const seen = new Set([id]);
    while (cur && cur.status === 'superseded' && supersededBy.has(cur.decisionId) && !seen.has(cur.decisionId)) {
      seen.add(cur.decisionId);
      cur = supersededBy.get(cur.decisionId);
    }
    return cur;
  };
  const stale = [];
  for (const dec of decisions) {
    const links = store.listDecisionLinks({ fromDecisionId: dec.decisionId });
    for (const link of links) {
      if (link.relation !== 'assumes' && link.relation !== 'depends_on') continue;
      const target = allDecisions.get(link.toDecisionId);
      if (!target) continue;
      if (target.status !== 'rejected' && target.status !== 'superseded') continue;
      const replacement = target.status === 'superseded' ? resolveReplacement(target.decisionId) : null;
      stale.push({
        fromDecisionId: dec.decisionId,
        fromStatement: dec.statement,
        relation: link.relation,
        targetDecisionId: target.decisionId,
        targetStatement: target.statement,
        targetStatus: target.status,
        supersededByDecisionId: replacement?.decisionId ?? null,
        supersededByStatement: replacement?.statement ?? null,
        reason: link.reason,
      });
    }
  }
  return stale;
}

function collectDeclaredPathsForSession(store, sess) {
  const paths = new Set();
  for (const r of sess.revisions ?? []) for (const p of r.paths ?? []) paths.add(p);
  for (const c of sess.cards ?? []) {
    if (!c.pinnedRevisionId) continue;
    const rev = store.getCardHistory(c.boardRepo, c.cardNumber).revisions.find((r) => r.revisionId === c.pinnedRevisionId);
    for (const p of rev?.paths ?? []) paths.add(p);
  }
  return [...paths].sort(asciiCmp);
}

const caseInsensitiveFs = process.platform === 'win32' || process.platform === 'darwin';
const normOverlapPath = (p) => (caseInsensitiveFs ? p.toLowerCase() : p);

function findConcurrentOverlaps(projectRoot, store, session, ownPaths) {
  if (!ownPaths.length) return [];
  const activeOthers = store.listSessions({ status: 'active' }).filter((s) => {
    if (s.sessionId === session.sessionId) return false;
    // A session that started after this session already finished/closed was not concurrent with it.
    if (session.status !== 'active' && session.updatedAt && s.createdAt && s.createdAt > session.updatedAt) return false;
    return true;
  });
  const overlaps = [];
  for (const other of activeOthers) {
    const otherDeclared = collectDeclaredPathsForSession(store, other);
    const otherChanged = resolveChangedFilesAndTree(projectRoot, other).changedFiles ?? [];
    const otherPaths = [...new Set([...otherDeclared, ...otherChanged])].sort(asciiCmp);
    const shared = new Set();
    for (const a of ownPaths) {
      const na = normOverlapPath(a);
      for (const b of otherPaths) {
        const nb = normOverlapPath(b);
        if (pathMatches(na, nb) || pathMatches(nb, na)) {
          shared.add(a.length >= b.length ? a : b);
        }
      }
    }
    if (shared.size) {
      overlaps.push({
        advisory: true,
        note: 'shared files suggest where to look (not proof of contradiction)',
        sessionId: other.sessionId,
        topic: other.topic,
        cards: other.cards.map((c) => c.cardNumber),
        sharedPaths: [...shared].sort(asciiCmp),
      });
    }
  }
  return overlaps;
}

function buildSessionView(projectRoot, store, session, focusCard = null, { expectedReviewKey = null } = {}) {
  const targetCard = focusCard
    ? (session.cards.find((c) => c.boardRepo === focusCard.boardRepo && c.cardNumber === focusCard.cardNumber) ?? session.cards[0] ?? null)
    : (session.cards[0] ?? null);
  const cardHistory = targetCard ? store.getCardHistory(targetCard.boardRepo, targetCard.cardNumber) : null;
  const approvalsByRev = new Map();
  for (const a of cardHistory?.approvals ?? []) {
    const list = approvalsByRev.get(a.revisionId) ?? [];
    list.push(a);
    approvalsByRev.set(a.revisionId, list);
  }

  const pinnedRev = targetCard?.pinnedRevisionId
    ? (cardHistory?.revisions.find((r) => r.revisionId === targetCard.pinnedRevisionId) ?? null)
    : null;
  const sessionRevs = session.revisions ?? [];
  const firstSpec = sessionRevs.find((r) => r.kind === 'working_spec') ?? null;
  const originalPlan = pinnedRev ?? firstSpec ?? null;
  const originalApprovals = originalPlan ? (approvalsByRev.get(originalPlan.revisionId) ?? []) : [];

  const amendments = sessionRevs.filter((r) => {
    if (originalPlan && r.revisionId === originalPlan.revisionId) return false;
    if (focusCard && r.cardNumber != null && (r.boardRepo !== focusCard.boardRepo || r.cardNumber !== focusCard.cardNumber)) {
      return false;
    }
    return true;
  });
  const pendingAmendments = amendments
    .filter((r) => !(approvalsByRev.get(r.revisionId)?.length))
    .map((r, idx) => ({
      version: `v${idx + 2}`,
      revisionId: r.revisionId,
      kind: r.kind,
      provenance: r.provenance,
      boardRepo: r.boardRepo ?? null,
      cardNumber: r.cardNumber ?? null,
      textDelta: diffPlanText(originalPlan?.text ?? '', r.text),
      pathDelta: diffDeclaredPaths(originalPlan?.paths ?? [], r.paths),
      createdAt: r.createdAt,
    }));

  const concurrentPlans = (cardHistory?.revisions ?? [])
    .filter((r) => r.sessionId === null && (!originalPlan || (r.revisionId !== originalPlan.revisionId && r.seq > originalPlan.seq)))
    .map((r) => ({
      revisionId: r.revisionId,
      kind: r.kind,
      provenance: r.provenance,
      approved: Boolean(approvalsByRev.get(r.revisionId)?.length),
      createdAt: r.createdAt,
    }));

  const partitioned = buildSessionCardViews(store, session);
  const scopedViewsForScope = focusCard
    ? partitioned.cardViews.filter((cv) => cv.boardRepo === focusCard.boardRepo && cv.cardNumber === focusCard.cardNumber)
    : partitioned.cardViews;
  // Finding 8 (6.2.1): only include paths from APPROVED active revisions.
  // If any bound card has an unapproved draft revision or lacks declared paths, report scope as unknown.
  let approvedScopePaths;
  if (scopedViewsForScope.length > 0) {
    const anyMissingOrDraft = scopedViewsForScope.some((cv) => {
      const rev = cv.activeRevision ?? cv.pinnedRevision;
      return !rev?.isApproved || !(rev.paths?.length);
    });
    approvedScopePaths = anyMissingOrDraft
      ? []
      : [...new Set(scopedViewsForScope.flatMap((cv) => (cv.activeRevision ?? cv.pinnedRevision)?.paths ?? []))].sort(asciiCmp);
  } else {
    approvedScopePaths = originalApprovals.length > 0 ? (originalPlan?.paths ?? []) : [];
  }

  const latestRev = amendments.at(-1) ?? originalPlan;
  const allAmendmentPaths = [...new Set(amendments.flatMap((r) => r.paths))].sort(asciiCmp);
  const { changedFiles, currentTree, isDirty, source: diffSource } = resolveChangedFilesAndTree(projectRoot, session);
  const scope = compareScope({
    originalPaths: approvedScopePaths,
    amendmentPaths: allAmendmentPaths,
    changedFiles,
  });

  const checks = summarizeChecks(session.checks ?? [], currentTree, isDirty, latestRev?.revisionId ?? null, focusCard);
  const lastDelivery = (session.deliveries ?? []).at(-1) ?? null;

  const sessionDecisions = store.listDecisions({ sessionId: session.sessionId });
  const cardsToCheck = focusCard && targetCard ? [targetCard] : (session.cards ?? []);
  const decMap = new Map();
  for (const c of cardsToCheck) {
    const cDecisions = store.listDecisions({ boardRepo: c.boardRepo, cardNumber: c.cardNumber });
    for (const d of cDecisions) {
      // Only include board-level decisions belonging to this session's pinned baseline for that card.
      if (d.sessionId) continue;
      if (c.pinnedRevisionId && d.planRevisionId && d.planRevisionId !== c.pinnedRevisionId) continue;
      if (!c.pinnedRevisionId && d.planRevisionId) continue;
      decMap.set(d.decisionId, d);
    }
  }
  for (const d of sessionDecisions) {
    if (focusCard && d.cardNumber != null && (d.boardRepo !== focusCard.boardRepo || d.cardNumber !== focusCard.cardNumber)) continue;
    decMap.set(d.decisionId, d);
  }
  const decisions = [...decMap.values()].sort((a, b) => a.seq - b.seq).map((d) => ({
    decisionId: d.decisionId,
    boardRepo: d.boardRepo ?? null,
    cardNumber: d.cardNumber ?? null,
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
  }));

  const staleAssumptions = findStaleAssumptions(store, decisions);
  const ownPaths = [...new Set([...collectDeclaredPathsForSession(store, session), ...(changedFiles ?? [])])].sort(asciiCmp);
  const concurrentOverlaps = findConcurrentOverlaps(projectRoot, store, session, ownPaths);
  const latestReview = (session.checks ?? []).filter((c) => c.kind === 'review').at(-1) ?? null;
  const focusKey = focusCard ? `${focusCard.boardRepo}#${focusCard.cardNumber}` : null;
  const latestReviewRev = latestReview
    ? ((focusKey && latestReview.summary?.cardRevisions && Object.prototype.hasOwnProperty.call(latestReview.summary.cardRevisions, focusKey))
      ? latestReview.summary.cardRevisions[focusKey]
      : latestReview.planRevisionId)
    : null;
  const liveKeyMatches = Boolean(expectedReviewKey) && Boolean(latestReview?.reviewKey) && latestReview.reviewKey === expectedReviewKey;
  const reviewIsStale = Boolean(latestReview) && !liveKeyMatches && (
    (Boolean(latestRev?.revisionId) && latestReviewRev !== latestRev.revisionId) ||
    (Boolean(currentTree) && Boolean(latestReview.candidateTree) && latestReview.candidateTree !== currentTree) ||
    (Boolean(expectedReviewKey) && Boolean(latestReview.reviewKey) && latestReview.reviewKey !== expectedReviewKey)
  );
  const reviewFreshnessUnknown = Boolean(latestReview) && !liveKeyMatches && !reviewIsStale && (isDirty || !currentTree);
  const decisionSummary = buildDecisionSummary(partitioned, session.checks ?? [], staleAssumptions, {
    focusCard,
    reviewIsStale,
    reviewFreshnessUnknown,
  });

  const scopedCardViews = focusCard
    ? partitioned.cardViews.filter((cv) => cv.boardRepo === focusCard.boardRepo && cv.cardNumber === focusCard.cardNumber)
    : partitioned.cardViews;

  return {
    schemaVersion: 1,
    found: true,
    mode: 'session',
    sessionId: session.sessionId,
    topic: session.topic,
    cards: session.cards,
    cardViews: scopedCardViews,
    sessionLevel: focusCard ? { pendingAmendments: [], pendingProposals: [], decisions: [] } : partitioned.sessionLevel,
    decisionSummary,
    stackedOn: session.stackedOnTopic ? { topic: session.stackedOnTopic, sessionId: session.stackedOnSessionId } : null,
    originalPlan: originalPlan ? {
      revisionId: originalPlan.revisionId,
      kind: originalPlan.kind,
      provenance: originalPlan.provenance,
      paths: originalPlan.paths,
      digest: originalPlan.digest,
      approvals: originalApprovals.map((a) => ({ authority: a.authority, approvedAt: a.approvedAt })),
      text: originalPlan.text,
    } : null,
    pendingAmendments,
    concurrentPlans,
    decisions,
    staleAssumptions,
    concurrentOverlaps,
    scope: { ...scope, diffSource },
    checks,
    delivery: {
      status: lastDelivery?.status ?? (session.status === 'active' ? 'pending' : session.status),
      candidateCommit: lastDelivery?.candidateCommit ?? session.candidateCommit ?? null,
      landedCommit: lastDelivery?.landedCommit ?? session.landedCommit ?? null,
      prUrl: lastDelivery?.prUrl ?? session.prUrl ?? null,
      note: lastDelivery?.note ?? null,
    },
  };
}

function buildDecisionSummary(partitioned, checks, staleAssumptions, { focusCard = null, reviewIsStale = false, reviewFreshnessUnknown = false } = {}) {
  const latestReview = (checks ?? []).filter((c) => c.kind === 'review').at(-1) ?? null;
  const reviewUsable = Boolean(latestReview) && !reviewIsStale && !reviewFreshnessUnknown;
  const rawReviewAssessments = reviewUsable && Array.isArray(latestReview?.summary?.decisionAssessment)
    ? latestReview.summary.decisionAssessment
    : [];
  const reviewAssessments = focusCard
    ? rawReviewAssessments.filter((a) => a.card == null || a.card === focusCard.cardNumber)
    : rawReviewAssessments;
  const unavailableLocalDecisions = reviewUsable ? (Number(latestReview?.summary?.unavailableLocalDecisions ?? 0) || 0) : 0;

  const filteredCardViews = focusCard
    ? (partitioned.cardViews ?? []).filter((cv) => cv.boardRepo === focusCard.boardRepo && cv.cardNumber === focusCard.cardNumber)
    : (partitioned.cardViews ?? []);
  const allPendingProposals = [
    ...filteredCardViews.flatMap((cv) => cv.pendingProposals ?? []),
    ...(focusCard ? [] : (partitioned.sessionLevel?.pendingProposals ?? [])),
  ];
  const pendingDepartures = allPendingProposals.filter((p) => p.kind === 'departure');
  const optionalIdeaCount = allPendingProposals.filter((p) => p.kind !== 'departure').length;
  const privateAmendmentCount =
    filteredCardViews.reduce((n, cv) => n + (cv.pendingAmendments?.length ?? 0), 0) +
    (focusCard ? 0 : (partitioned.sessionLevel?.pendingAmendments?.length ?? 0));

  const effectiveById = new Map();
  for (const cv of filteredCardViews) {
    for (const d of cv.effectiveDecisions ?? []) effectiveById.set(d.decisionId, d);
  }

  const items = [];
  const gaps = [];
  let supportedCount = 0;
  let unclearCount = 0;
  let unclearMissingLocation = 0;

  if (reviewIsStale) {
    gaps.push('Previous independent review is stale after later edits; re-run review to verify decisions');
  }

  for (const a of reviewAssessments) {
    if (a.assessment === 'supported') {
      supportedCount++;
      continue;
    }
    if (a.assessment === 'unclear') {
      unclearCount++;
      if (!a.location) unclearMissingLocation++;
      const refLabel = a.originalStatement || a.ref;
      gaps.push(`Unclear decision (${refLabel}): ${a.effect}${a.unavailableReason ? ` (${a.unavailableReason})` : ''}`);
      continue;
    }
    if (a.assessment === 'contradicted' || a.assessment === 'new_choice') {
      const linkedStale = (staleAssumptions ?? []).filter(
        (st) => st.targetDecisionId === a.decisionId || (a.linkedProposalId && st.fromDecisionId === a.linkedProposalId),
      );
      // Keep reviewer observations distinct from builder proposals: sharing a superseded decision does not prove equivalence.
      items.push({
        source: 'reviewer',
        raisedBy: a.builderReported ? 'builder+reviewer' : 'reviewer',
        cardNumber: a.card ?? null,
        ref: a.ref,
        assessment: a.assessment,
        decisionId: a.decisionId ?? null,
        proposalId: null,
        originalStatement: a.originalStatement ?? null,
        effect: a.effect,
        location: a.location ?? null,
        unavailableReason: a.unavailableReason ?? null,
        builderReported: Boolean(a.builderReported),
        linkedProposalId: a.linkedProposalId ?? null,
        affectedAssumptions: linkedStale.map((st) => st.fromStatement),
      });
    }
  }

  for (const p of pendingDepartures) {
    const orig = p.supersedesDecisionId ? (effectiveById.get(p.supersedesDecisionId) ?? null) : null;
    // Finding 2: only surface public board-plan statements in default handover originalStatement.
    const publicOriginal = orig && orig.sessionId == null && orig.planRevisionId != null ? orig.statement : null;
    const linkedStale = (staleAssumptions ?? []).filter(
      (st) => st.targetDecisionId === p.supersedesDecisionId || st.fromDecisionId === p.decisionId,
    );
    items.push({
      source: 'builder',
      raisedBy: 'builder',
      cardNumber: p.cardNumber ?? null,
      ref: null,
      assessment: p.supersedesDecisionId ? 'contradicted' : 'new_choice',
      decisionId: p.supersedesDecisionId ?? null,
      proposalId: p.decisionId,
      originalStatement: publicOriginal,
      effect: p.statement,
      reason: p.reason ?? null,
      location: p.location ?? null,
      unavailableReason: null,
      builderReported: true,
      linkedProposalId: p.decisionId,
      affectedAssumptions: linkedStale.map((st) => st.fromStatement),
    });
  }

  if (unavailableLocalDecisions > 0) {
    gaps.push(`${unavailableLocalDecisions} private local rule${unavailableLocalDecisions === 1 ? '' : 's'} not shared with the reviewer`);
  }

  const reviewStatus = !latestReview
    ? 'none'
    : reviewIsStale
      ? 'stale'
      : reviewFreshnessUnknown
        ? 'unknown'
        : latestReview.status === 'skip'
          ? 'skipped'
          : 'reviewed';

  const incompleteEvidence = unclearCount > 0 || unavailableLocalDecisions > 0 || gaps.length > 0;
  return {
    needsOwnerDecision: items.length > 0 || unclearMissingLocation > 0,
    items,
    supportedCount,
    unclearCount,
    incompleteEvidence,
    optionalIdeaCount,
    privateAmendmentCount,
    unavailableLocalDecisions,
    reviewStatus,
    gaps,
  };
}

/** Builds an offline, read-only history report for one session ID. */
export function buildSessionReport(projectRoot, { sessionId, home, expectedReviewKey = null }) {
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (!store.exists) {
      return { schemaVersion: 1, found: false, mode: 'session', sessionId, message: 'No plan recorded for this session.' };
    }
    const session = store.getSession(sessionId);
    if (!session) {
      return { schemaVersion: 1, found: false, mode: 'session', sessionId, message: 'No plan recorded for this session.' };
    }
    return buildSessionView(projectRoot, store, session, null, { expectedReviewKey });
  } finally {
    store.close();
  }
}

/** Builds an offline, read-only history report for a board card. */
export function buildCardReport(projectRoot, { boardRepo, cardNumber, home }) {
  const repo = boardRepo ?? (() => { try { return readConfig(projectRoot).board?.repo ?? null; } catch { return null; } })();
  const card = Number(cardNumber);
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (!store.exists || !repo) {
      return { schemaVersion: 1, found: false, mode: 'card', boardRepo: repo, cardNumber: card, sessions: [], revisions: [], message: `No plan recorded for card #${card}.` };
    }
    const history = store.getCardHistory(repo, card);
    const cardDecisions = store.listDecisions({ boardRepo: repo, cardNumber: card }).map((d) => ({
      decisionId: d.decisionId,
      statement: d.statement,
      status: d.status,
      authority: d.authority,
      reason: d.reason,
      supersedesDecisionId: d.supersedesDecisionId,
      planRevisionId: d.planRevisionId,
      updatedAt: d.updatedAt,
    }));
    if (!history.revisions.length && !history.sessions.length && !cardDecisions.length) {
      return { schemaVersion: 1, found: false, mode: 'card', boardRepo: repo, cardNumber: card, sessions: [], revisions: [], decisions: [], message: `No plan recorded for card #${card}.` };
    }
    const sessions = history.sessions.map((s) => buildSessionView(projectRoot, store, s, { boardRepo: repo, cardNumber: card }));
    const approvalsByRev = new Map();
    for (const a of history.approvals) {
      const list = approvalsByRev.get(a.revisionId) ?? [];
      list.push({ authority: a.authority, approvedAt: a.approvedAt });
      approvalsByRev.set(a.revisionId, list);
    }
    const boardRevisions = history.revisions.filter((r) => r.sessionId === null).map((r) => ({
      revisionId: r.revisionId,
      kind: r.kind,
      provenance: r.provenance,
      paths: r.paths,
      digest: r.digest,
      text: r.text,
      approvals: approvalsByRev.get(r.revisionId) ?? [],
      createdAt: r.createdAt,
    }));
    const staleAssumptions = findStaleAssumptions(store, cardDecisions);
    return {
      schemaVersion: 1,
      found: true,
      mode: 'card',
      boardRepo: repo,
      cardNumber: card,
      revisions: boardRevisions,
      decisions: cardDecisions,
      staleAssumptions,
      sessions,
    };
  } finally {
    store.close();
  }
}
