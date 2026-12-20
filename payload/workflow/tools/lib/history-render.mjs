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
