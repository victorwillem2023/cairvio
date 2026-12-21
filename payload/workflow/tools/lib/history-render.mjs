// Compact, deterministic text renderer for offline plan history reports (<= 100 chars per line).
const MAX_WIDTH = 100;

function fit(line) {
  const s = String(line ?? '').replace(/\s+/g, ' ').trimEnd();
  return s.length <= MAX_WIDTH ? s : `${s.slice(0, MAX_WIDTH - 1)}…`;
}

function approvalLabel(plan) {
  if (!plan) return 'no plan recorded';
  if (plan.provenance === 'imported_from_board') {
    return plan.approvals?.length ? 'imported from board (marker on GitHub)' : 'imported from board (no approval)';
  }
  if (plan.approvals?.some((a) => a.authority === 'workflow_recorded')) {
    return 'approval recorded by the workflow';
  }
  return 'no recorded approval';
}

function renderDecisionLines(decisions, { details = false } = {}) {
  if (!decisions?.length) return [];
  const lines = [];
  const suggestions = decisions.filter((d) => d.status === 'proposed' && d.authority === 'agent_suggestion');
  const pendingOther = decisions.filter((d) => d.status === 'proposed' && d.authority !== 'agent_suggestion');
  const confirmed = decisions.filter((d) => d.status === 'approved' && d.authority !== 'agent_suggestion');
  const rejected = decisions.filter((d) => d.status === 'rejected');
  const superseded = decisions.filter((d) => d.status === 'superseded');
  const counts = [
    confirmed.length ? `${confirmed.length} confirmed` : '',
    suggestions.length ? `${suggestions.length} agent suggestion${suggestions.length === 1 ? '' : 's'} (pending)` : '',
    pendingOther.length ? `${pendingOther.length} proposed` : '',
    rejected.length ? `${rejected.length} rejected` : '',
    superseded.length ? `${superseded.length} superseded` : '',
  ].filter(Boolean);
  lines.push(fit(`Decisions · ${counts.join(', ')}`));
  const ordered = [...suggestions, ...pendingOther, ...confirmed, ...rejected, ...superseded];
  const shown = details ? ordered : ordered.slice(0, 3);
  for (const d of shown) {
    const tag = d.status === 'proposed' && d.authority === 'agent_suggestion' ? '? [suggestion]'
      : d.status === 'proposed' ? '? [proposed]'
      : d.status === 'approved' ? (d.authority === 'imported_board_marker' ? '✓ [imported]' : '✓ [confirmed]')
      : d.status === 'rejected' ? '✗ [rejected]' : '~ [superseded]';
    const why = d.reason ? ` — ${d.reason}` : '';
    lines.push(fit(`  ${tag} ${d.statement}${why}`));
  }
  return lines;
}

function renderSessionBlock(report, { details = false } = {}) {
  const lines = [];
  const cardLabel = report.cards?.length
    ? `Card ${report.cards.map((c) => c.cardNumber).join(',')}`
    : 'No card';
  const shortId = report.sessionId.slice(0, 8);
  lines.push(fit(`${cardLabel} · ${report.topic} · session ${shortId}`));

  if (!report.originalPlan) {
    lines.push(fit('No plan recorded'));
  } else {
    lines.push(fit(`Original plan v1 · ${approvalLabel(report.originalPlan)}`));
    if (details && report.originalPlan.text) {
      for (const l of report.originalPlan.text.split(/\r?\n/).slice(0, 8)) {
        lines.push(fit(`  ${l}`));
      }
    }
  }

  // 1. Pending amendments first
  for (const am of report.pendingAmendments ?? []) {
    const preview = am.textDelta.added[0] ?? am.textDelta.removed[0] ?? 'plan text updated';
    const prefix = am.textDelta.added.length ? '+' : '-';
    lines.push(fit(`${prefix} ${am.version} ${preview}`));
    if (am.pathDelta.added.length) {
      lines.push(fit(`  + paths: ${am.pathDelta.added.join(', ')}`));
    }
    if (am.pathDelta.removed.length) {
      lines.push(fit(`  - paths: ${am.pathDelta.removed.join(', ')}`));
    }
    lines.push(fit(`${am.version} has no recorded approval`));
    if (details) {
      for (const l of am.textDelta.added.slice(1, 6)) lines.push(fit(`  + ${l}`));
      for (const l of am.textDelta.removed.slice(0, 4)) lines.push(fit(`  - ${l}`));
    }
  }

  // Concurrent / newer main plan notice (shown separately)
  if (report.concurrentPlans?.length) {
    const n = report.concurrentPlans.length;
    lines.push(fit(`Concurrent board plan · ${n} newer plan${n === 1 ? '' : 's'} saved on this card (baseline kept)`));
  }

  // Recorded decisions (keeping agent suggestions strictly distinct from confirmed choices)
  lines.push(...renderDecisionLines(report.decisions, { details }));

  // Reviewer decision findings (shown in full when --details is requested so hidden items are always inspectable)
  const reviewerItems = (report.decisionSummary?.items ?? []).filter((i) => i.source === 'reviewer');
  if (reviewerItems.length) {
    lines.push(fit(`Reviewer decision findings · ${reviewerItems.length}`));
    for (const item of details ? reviewerItems : reviewerItems.slice(0, 3)) {
      const loc = item.location ? ` (${item.location})` : item.unavailableReason ? ` (${item.unavailableReason})` : '';
      const orig = item.originalStatement ? ` vs "${item.originalStatement}"` : '';
      lines.push(fit(`  ! [${item.assessment}] ${item.effect}${orig}${loc}`));
    }
  }

  // Explicitly linked stale assumptions across sessions
  for (const st of report.staleAssumptions ?? []) {
    const repl = st.supersededByStatement ? ` → ${st.supersededByStatement}` : '';
    lines.push(fit(`Stale assumption · ${st.relation} ${st.targetStatus}: ${st.targetStatement}${repl}`));
  }

  // Advisory concurrent shared-file overlaps (suggests where to look, never proof of contradiction)
  for (const ov of report.concurrentOverlaps ?? []) {
    const shown = details ? ov.sharedPaths.join(', ') : ov.sharedPaths.slice(0, 3).join(', ');
    lines.push(fit(`Concurrent overlap (advisory; where to look) · ${ov.topic} · ${shown}`));
  }

  // 2. Advisory scope exceptions
  const sc = report.scope;
  if (!sc || sc.status === 'unknown') {
    lines.push(fit('Scope · unknown (advisory; no declared paths or diff)'));
  } else {
    if (sc.outsideOriginal.length) {
      const n = sc.outsideOriginal.length;
      const shown = details ? sc.outsideOriginal.join(', ') : sc.outsideOriginal.slice(0, 3).join(', ');
      lines.push(fit(`${n} changed path${n === 1 ? '' : 's'} outside the original plan · ${shown}`));
      if (sc.coveredByAmendment.length && sc.unexplained.length) {
        lines.push(fit(`  covered by amendment: ${sc.coveredByAmendment.slice(0, 3).join(', ')} · unexplained: ${sc.unexplained.slice(0, 3).join(', ')}`));
      } else if (sc.coveredByAmendment.length) {
        lines.push(fit(`  covered by pending amendment · ${sc.coveredByAmendment.slice(0, 3).join(', ')}`));
      }
    }
    if (sc.untouchedPlanned.length) {
      const n = sc.untouchedPlanned.length;
      const shown = details ? sc.untouchedPlanned.join(', ') : sc.untouchedPlanned.slice(0, 3).join(', ');
      lines.push(fit(`${n} planned path${n === 1 ? '' : 's'} untouched · ${shown}`));
    }
    if (!sc.outsideOriginal.length && !sc.untouchedPlanned.length) {
      lines.push(fit(`Scope · matches declared paths (${sc.changedCount ?? 0} changed, advisory)`));
    }
  }

  // 3. Check evidence status
  const ch = report.checks;
  if (!ch || ch.status === 'none') {
    lines.push(fit('Checks · no result recorded for this revision'));
  } else {
    const parts = [];
    if (ch.gate) parts.push(`gate ${ch.gate.status}`);
    if (ch.review) parts.push(`review ${ch.review.status}`);
    const suffix = ch.status === 'stale' ? ' (stale — edited after check)'
      : ch.status === 'unknown' ? ' (freshness unknown — uncommitted or unarchived tree)' : '';
    lines.push(fit(`Checks · ${parts.join(', ')}${suffix}`));
  }

  // 4. Delivery status
  const del = report.delivery;
  if (!del) {
    lines.push(fit('Delivery · pending'));
  } else if (del.status === 'landed' && del.landedCommit) {
    const sq = del.candidateCommit && del.candidateCommit !== del.landedCommit
      ? ` (squash from ${del.candidateCommit.slice(0, 7)})`
      : '';
    lines.push(fit(`Delivery · landed ${del.landedCommit.slice(0, 7)}${sq}`));
  } else if (del.status === 'pr_opened' && del.prUrl) {
    lines.push(fit(`Delivery · PR opened (${del.prUrl})`));
  } else {
    lines.push(fit(`Delivery · ${del.status}${del.note ? ` · ${del.note}` : ''}`));
  }

  return lines.join('\n');
}

/** Renders a card or session history report as compact text (<= 100 characters wide). */
export function renderHistoryReport(report, options = {}) {
  if (!report?.found) {
    return fit(report?.message ?? 'No plan recorded.');
  }
  if (report.mode === 'session') {
    return renderSessionBlock(report, options);
  }
  if (report.sessions?.length) {
    return report.sessions.map((s) => renderSessionBlock(s, options)).join('\n\n');
  }
  const latest = report.revisions?.at(-1) ?? null;
  const lines = [
    fit(`Card ${report.cardNumber} · no session started yet`),
    fit(`Original plan v1 · ${approvalLabel(latest)}`),
    ...renderDecisionLines(report.decisions, options),
    ...(report.staleAssumptions ?? []).map((st) => {
      const repl = st.supersededByStatement ? ` → ${st.supersededByStatement}` : '';
      return fit(`Stale assumption · ${st.relation} ${st.targetStatus}: ${st.targetStatement}${repl}`);
    }),
    fit('Checks · no result recorded for this revision'),
    fit('Delivery · pending'),
  ];
  return lines.join('\n');
}

/**
 * Renders the compact handover decision summary (<= 100 chars wide) for a session report.
 * Keeps clean cases to one line, surfaces pending decisions first, and never leaks private amendment text.
 */
export function renderHandoverSummary(report, { details = false, reviewSkipped = false } = {}) {
  if (!report?.found || report.mode !== 'session') return '';
  const ds = report.decisionSummary;
  if (!ds) return '';
  const cardNums = (report.cards ?? []).map((c) => c.cardNumber);
  const cardLabel = cardNums.length ? `Card ${cardNums.join(',')}` : `Session ${report.sessionId.slice(0, 8)}`;
  const fullId = report.sessionId;
  const effectiveSkipped = reviewSkipped || ds.reviewStatus === 'skipped';

  if (!ds.needsOwnerDecision) {
    const lines = [];
    const hasIncomplete = Boolean(ds.incompleteEvidence || ds.gaps?.length || ds.unavailableLocalDecisions > 0);
    if (effectiveSkipped) {
      lines.push(fit(`${cardLabel} · Decisions: review skipped (no independent check of silent edits).`));
    } else if (ds.reviewStatus === 'stale') {
      lines.push(fit(`${cardLabel} · Decisions: previous review is stale after later edits (re-run review).`));
    } else if (ds.reviewStatus === 'unknown') {
      lines.push(fit(`${cardLabel} · Decisions: review freshness unknown (uncommitted or untracked edits).`));
    } else if (hasIncomplete) {
      // Finding 6 (6.2.1): never print a clean claim when any assessment is unclear or gaps exist.
      lines.push(fit(`${cardLabel} · Decisions: review incomplete — could not confirm all approved choices.`));
    } else if (ds.reviewStatus === 'reviewed' && ds.supportedCount > 0) {
      const plural = ds.supportedCount === 1 ? 'approved choice' : 'approved choices';
      lines.push(fit(`${cardLabel} · Decisions: the reviewer found no change to the ${ds.supportedCount} ${plural}.`));
    } else if (ds.reviewStatus === 'reviewed') {
      lines.push(fit(`${cardLabel} · Decisions: the reviewer found no undisclosed product-rule changes.`));
    } else {
      lines.push(fit(`${cardLabel} · Decisions: no pending departures recorded (no independent review yet).`));
    }
    if (ds.gaps?.length) {
      for (const g of details ? ds.gaps : ds.gaps.slice(0, 2)) lines.push(fit(`Gap · ${g}`));
    }
    if (ds.privateAmendmentCount > 0) {
      lines.push(fit(`Private amendments · ${ds.privateAmendmentCount} local (cairvio history --session ${fullId} --details)`));
    }
    const outside = report.scope?.outsideOriginal ?? [];
    if (outside.length) {
      lines.push(fit(`Scope · ${outside.length} path${outside.length === 1 ? '' : 's'} outside original plan: ${outside.slice(0, 3).join(', ')}`));
    }
    return lines.join('\n');
  }

  const lines = [];
  const count = ds.items.length;
  const heading = count === 0
    ? `${cardLabel} · Review incomplete — missing evidence needs your attention`
    : count === 1
      ? `${cardLabel} · One decision needs your attention`
      : `${cardLabel} · ${count} decisions need your attention`;
  lines.push(fit(heading));

  const shown = details ? ds.items : ds.items.slice(0, 3);
  for (const item of shown) {
    const itemCard = item.cardNumber ?? cardNums[0] ?? null;
    if (item.originalStatement) {
      lines.push(fit(`You approved: ${item.originalStatement}.`));
    }
    if (item.source === 'reviewer') {
      lines.push(fit(`The reviewer found: ${item.effect}`));
      const locNote = item.location
        ? ` See ${item.location}.`
        : item.unavailableReason
          ? ` (${item.unavailableReason})`
          : '';
      if (!item.builderReported) {
        lines.push(fit(`The builder did not flag this change.${locNote}`));
      } else {
        lines.push(fit(`Builder also reported a departure (${item.linkedProposalId.slice(0, 8)}).${locNote}`));
      }
    } else {
      // Finding 2: never echo private local proposal statements or reasons in default handover output.
      const locNote = item.location ? ` See ${item.location}.` : '';
      const idNote = item.proposalId ? ` (${item.proposalId.slice(0, 8)})` : '';
      lines.push(fit(`A local builder departure proposal is pending${idNote}.${locNote}`));
      lines.push(fit(`Inspect locally: cairvio history --session ${fullId} --details`));
    }
    if (item.affectedAssumptions?.length) {
      lines.push(fit(`Affects linked choice: ${item.affectedAssumptions[0]}`));
    }
    if (item.originalStatement) {
      lines.push(fit('Should this build keep the original rule or adopt the change?'));
    } else {
      lines.push(fit('Should this build adopt this new behavior?'));
    }
    if (item.proposalId && itemCard != null) {
      lines.push(fit(`Approve: cairvio board --decision ${itemCard} --approve ${item.proposalId}`));
      lines.push(fit(`Reject:  cairvio board --decision ${itemCard} --reject ${item.proposalId}`));
    }
  }

  if (!details && ds.items.length > shown.length) {
    lines.push(fit(`... +${ds.items.length - shown.length} more (cairvio history --session ${fullId} --details)`));
  }
  for (const g of details ? (ds.gaps ?? []) : (ds.gaps ?? []).slice(0, 2)) {
    lines.push(fit(`Gap · ${g}`));
  }
  if (ds.privateAmendmentCount > 0) {
    lines.push(fit(`Private amendments · ${ds.privateAmendmentCount} local (cairvio history --session ${fullId} --details)`));
  }
  const outside = report.scope?.outsideOriginal ?? [];
  if (outside.length) {
    lines.push(fit(`Scope · ${outside.length} path${outside.length === 1 ? '' : 's'} outside original plan: ${outside.slice(0, 3).join(', ')}`));
  }
  return lines.join('\n');
}
