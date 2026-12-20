// Human-facing product decision graph with before/after evolution views (Milestone 4).
import { readConfig } from './config.mjs';
import { openHistoryStore } from './history-store.mjs';

const MAX_WIDTH = 100;
function fit(line) {
  const s = String(line ?? '').replace(/\s+/g, ' ').trimEnd();
  return s.length <= MAX_WIDTH ? s : `${s.slice(0, MAX_WIDTH - 1)}…`;
}

/**
 * Builds a deterministic product decision graph (nodes, explicit edges, and before/after supersession views)
 * strictly offline from the local history store.
 */
export function buildDecisionGraph(projectRoot, { boardRepo = null, cardNumber = null, home } = {}) {
  const resolvedRepo = boardRepo ?? (cardNumber != null ? (() => { try { return readConfig(projectRoot).board?.repo ?? null; } catch { return null; } })() : null);
  const store = openHistoryStore(projectRoot, { home, readonly: true });
  try {
    if (!store.exists) {
      return {
        schemaVersion: 1,
        found: false,
        mode: 'graph',
        nodes: [],
        edges: [],
        beforeAfter: [],
        counts: { total: 0, approved: 0, proposed: 0, rejected: 0, superseded: 0 },
        message: 'No decisions recorded yet.',
      };
    }

    const filter = cardNumber != null
      ? { boardRepo: resolvedRepo, cardNumber: Number(cardNumber) }
      : (resolvedRepo ? { boardRepo: resolvedRepo } : {});
    const allDecisions = store.listDecisions();
    const byId = new Map(allDecisions.map((d) => [d.decisionId, d]));
    const scoped = (cardNumber != null || resolvedRepo != null) ? store.listDecisions(filter) : allDecisions;
    if (!scoped.length) {
      return {
        schemaVersion: 1,
        found: false,
        mode: 'graph',
        nodes: [],
        edges: [],
        beforeAfter: [],
        counts: { total: 0, approved: 0, proposed: 0, rejected: 0, superseded: 0 },
        message: cardNumber != null ? `No decisions recorded for card #${cardNumber}.` : 'No decisions recorded yet.',
      };
    }

    const scopedIds = new Set(scoped.map((d) => d.decisionId));
    const nodes = scoped.map((d) => ({
      decisionId: d.decisionId,
      boardRepo: d.boardRepo,
      cardNumber: d.cardNumber,
      sessionId: d.sessionId,
      statement: d.statement,
      status: d.status,
      authority: d.authority,
      reason: d.reason,
      supersedesDecisionId: d.supersedesDecisionId,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    }));

    const edges = [];
    for (const d of scoped) {
      if (d.supersedesDecisionId && (d.status === 'approved' || d.status === 'superseded')) {
        edges.push({
          from: d.supersedesDecisionId,
          to: d.decisionId,
          relation: 'superseded_by',
          reason: d.reason,
        });
      }
    }
    const allLinks = store.listDecisionLinks();
    for (const l of allLinks) {
      if (scopedIds.has(l.fromDecisionId) || scopedIds.has(l.toDecisionId)) {
        edges.push({
          from: l.fromDecisionId,
          to: l.toDecisionId,
          relation: l.relation,
          reason: l.reason,
        });
      }
    }

    // Build human-facing Before -> After views for every approved/completed supersession.
    const beforeAfter = [];
    for (const after of scoped) {
      if (!after.supersedesDecisionId || (after.status !== 'approved' && after.status !== 'superseded')) continue;
      const before = byId.get(after.supersedesDecisionId);
      if (!before) continue;
      const affectedAssumptions = allLinks
        .filter((l) => l.toDecisionId === before.decisionId && (l.relation === 'assumes' || l.relation === 'depends_on'))
        .map((l) => {
          const src = byId.get(l.fromDecisionId);
          return {
            decisionId: l.fromDecisionId,
            statement: src?.statement ?? '(unknown)',
            cardNumber: src?.cardNumber ?? null,
            relation: l.relation,
          };
        });
      beforeAfter.push({
        before: { decisionId: before.decisionId, statement: before.statement, status: before.status, cardNumber: before.cardNumber },
        after: { decisionId: after.decisionId, statement: after.statement, status: after.status, authority: after.authority, cardNumber: after.cardNumber },
        reason: after.reason,
        affectedAssumptions,
      });
    }

    const counts = {
      total: nodes.length,
      approved: nodes.filter((n) => n.status === 'approved').length,
      proposed: nodes.filter((n) => n.status === 'proposed').length,
      rejected: nodes.filter((n) => n.status === 'rejected').length,
      superseded: nodes.filter((n) => n.status === 'superseded').length,
    };

    return { schemaVersion: 1, found: true, mode: 'graph', nodes, edges, beforeAfter, counts };
  } finally {
    store.close();
  }
}

/** Renders the product decision graph as compact text (<= 100 chars per line, no crossing lines). */
export function renderDecisionGraph(graph, { details = false } = {}) {
  if (!graph?.found) {
    return fit(graph?.message ?? 'No decisions recorded yet.');
  }
  const c = graph.counts;
  const lines = [
    fit(`Product decision graph · ${c.approved} confirmed, ${c.proposed} pending, ${c.superseded} superseded, ${c.rejected} rejected`),
  ];

  if (graph.beforeAfter?.length) {
    lines.push('');
    lines.push(fit('Before / After changes:'));
    for (const ba of graph.beforeAfter) {
      const card = ba.after.cardNumber != null ? `Card #${ba.after.cardNumber}` : 'Project';
      lines.push(fit(`  ${card}:`));
      lines.push(fit(`    Before: ${ba.before.statement}`));
      lines.push(fit(`    After:  ${ba.after.statement}${ba.reason ? ` — ${ba.reason}` : ''}`));
      for (const a of ba.affectedAssumptions ?? []) {
        lines.push(fit(`    Impact: #${a.cardNumber ?? '?'} ${a.relation} previous choice (${a.statement})`));
      }
    }
  }

  const active = (graph.nodes ?? []).filter((n) => n.status === 'approved' || n.status === 'proposed');
  if (active.length) {
    lines.push('');
    lines.push(fit('Current decisions:'));
    const shown = details ? active : active.slice(0, 10);
    for (const n of shown) {
      const tag = n.status === 'proposed' && n.authority === 'agent_suggestion' ? '? [suggestion]'
        : n.status === 'proposed' ? '? [proposed]' : '✓ [confirmed]';
      const card = n.cardNumber != null ? `#${n.cardNumber} ` : '';
      const why = n.reason ? ` — ${n.reason}` : '';
      lines.push(fit(`  ${tag} ${card}${n.statement}${why}`));
    }
  }

  return lines.join('\n');
}
