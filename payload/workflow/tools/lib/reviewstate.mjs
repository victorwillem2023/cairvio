// Worktree-local evidence. Unfinished repairs survive chat changes and cannot be reset by changing a file.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { reviewContext, reviewFile } from './reviewcontext.mjs';
import { compareDecisionAssessment, validateDecisionAssessment } from './reviewer.mjs';
import { captureCheckEvidence, findTrackedSessionForBranch, readSessionView, sessionIdOf } from './history-session.mjs';
import { buildSessionReport } from './history-diff.mjs';
import { renderHandoverSummary } from './history-render.mjs';
import { openHistoryStore } from './history-store.mjs';
import { readConfig } from './config.mjs';
import { mainOf } from './sessionclaims.mjs';
import { gatePassOf, shipPassOf, untrackedInputs } from './shippass.mjs';
import { standalone } from './standalone.mjs';

export const LIMIT = 2;
/**
 * Finding 2 (6.2.1): strips any private proposal/amendment text fields (including legacy 6.2.1 `linkedProposalStatement`)
 * before printing or forwarding a review verdict entry.
 */
export function sanitizeReviewEntryForOutput(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  if (!Array.isArray(entry.decisionAssessment)) return entry;
  return {
    ...entry,
    decisionAssessment: entry.decisionAssessment.map((item) => {
      if (!item || typeof item !== 'object') return item;
      const { linkedProposalStatement: _lps, proposalStatement: _ps, proposalReason: _pr, ...safe } = item;
      return safe;
    }),
  };
}

export function loadReview(dir) {
  const file = reviewFile(dir);
  if (!existsSync(file)) return {history:[], repairs:0};
  const state = JSON.parse(readFileSync(file,'utf8'));
  if (!Array.isArray(state.history) || !Number.isInteger(state.repairs)) throw Error('Invalid review record. Resolve before continuing.');
  return state;
}
export function saveReview(dir, state) {
  const file = reviewFile(dir);
  const tmp = file + '.' + process.pid;
  writeFileSync(tmp, JSON.stringify(state), { mode:0o600 });
  renameSync(tmp, file);
}

function hasOnlyResolvableDecisionOwnerFindings(last) {
  const ownerFindings = (last?.findings ?? []).filter((f) => f.action === 'owner');
  if (!ownerFindings.length) return false;
  const hasMaterialDecisionAssessment = (last?.decisionAssessment ?? []).some(
    (d) => d.assessment === 'contradicted' || d.assessment === 'new_choice',
  );
  if (!hasMaterialDecisionAssessment) return false;
  // Every owner finding must be tied to a decision assessment (explicit decisionRef or location matching a contradicted/new_choice entry).
  const decLocs = new Set(
    (last.decisionAssessment ?? [])
      .filter((d) => d.assessment === 'contradicted' || d.assessment === 'new_choice')
      .map((d) => d.location)
      .filter(Boolean),
  );
  return ownerFindings.every((f) => Boolean(f.decisionRef) || (f.location && decLocs.has(f.location)));
}

function disputedDecisionsResolved(ctx, last) {
  const prevRes = last?.decisionResolutions ?? {};
  const curRes = ctx?.decisionResolutions ?? {};
  const disputed = (last?.decisionAssessment ?? []).filter(
    (d) => d.assessment === 'contradicted' || d.assessment === 'new_choice',
  );
  if (!disputed.length) return false;
  for (const item of disputed) {
    let resolved = false;
    // Direct change on the linked proposal or disputed decision itself (e.g. superseded/approved/rejected)
    if (item.linkedProposalId && curRes[item.linkedProposalId]?.status !== prevRes[item.linkedProposalId]?.status) {
      resolved = true;
    }
    if (item.decisionId && curRes[item.decisionId]?.status !== prevRes[item.decisionId]?.status) {
      resolved = true;
    }
    // Or a new departure resolution explicitly targeting this disputed decisionId (or matching location / card for new_choice)
    if (!resolved) {
      for (const [id, rec] of Object.entries(curRes)) {
        if (prevRes[id]?.status === rec.status) continue;
        if (rec.kind !== 'departure') continue;
        if (item.decisionId && rec.supersedesDecisionId === item.decisionId) { resolved = true; break; }
        if (!item.decisionId && (item.card == null || rec.cardNumber === item.card)) {
          if (item.location && rec.location === item.location) { resolved = true; break; }
          if (!item.location && rec.supersedesDecisionId === null) { resolved = true; break; }
        }
      }
    }
    if (!resolved) return false;
  }
  return true;
}

export function nextStep(ctx, state) {
  const last = state.history.at(-1);
  if (last?.key === ctx.key) {
    if (last.findings.some(f => f.action === 'owner')) return 'owner';
    if (last.findings.some(f => f.action === 'block')) return state.repairs >= LIMIT ? 'owner' : 'repair';
    return 'ready';
  }
  if (last?.findings.some(f => f.action !== 'advice')) {
    if (ctx.scope !== last.scope) return 'review';
    const resolvedDecision =
      Boolean(ctx.decisionResolutionDigest) &&
      Boolean(last.decisionResolutionDigest) &&
      ctx.decisionResolutionDigest !== last.decisionResolutionDigest &&
      hasOnlyResolvableDecisionOwnerFindings(last) &&
      disputedDecisionsResolved(ctx, last);
    if (state.repairs >= LIMIT) return 'owner';
    if (last.findings.some(f => f.action === 'owner') && !resolvedDecision) return 'owner';
    return 'recheck';
  }
  return ctx.due ? 'review' : 'skip';
}

/** What to do when the review asks the owner something: a changed file is no answer, their words in the plan are. */
export const askOwner = (topic) => `The review needs the owner. Tell them what it says, and write their answer in their own words in the plan of this work: ${standalone?.specDir ?? 'workflow/specs'}/${topic}.md in the session folder (none there: copy the main folder's, or make it). Then run the gate and the review again, which starts a fresh look.`;

export function recordVerdict(ctx, state, verdict, seconds) {
  const step = nextStep(ctx,state);
  if (!['review','recheck'].includes(step)) throw Error('No review pending: ' + step);
  const {key, tree, scope, decisionResolutionDigest, decisionResolutions} = ctx;
  const entry = {
    ...verdict,
    key,
    tree,
    scope,
    ...(decisionResolutionDigest ? { decisionResolutionDigest } : {}),
    ...(decisionResolutions ? { decisionResolutions } : {}),
    seconds,
    recheck: step === 'recheck',
  };
  // Finding 9: never reset spent repairs to 0 across scope changes; preserve state.repairs.
  return { history:[...state.history,entry], repairs:entry.recheck ? state.repairs + 1 : state.repairs };
}

function ensureMaterialDecisionOwnerFindings(verdict, compared) {
  const findings = [...(verdict.findings ?? [])];
  for (const item of compared) {
    if (item.assessment !== 'contradicted' && item.assessment !== 'new_choice') continue;
    const loc = item.location ?? (item.card != null ? `card:${item.card}` : 'session');
    const alreadyCovered = findings.some((f) => {
      if (f.action !== 'owner' && f.action !== 'block') return false;
      if (item.ref === 'NEW') return f.location === loc;
      return f.location === loc || f.decisionRef === item.ref;
    });
    if (!alreadyCovered) {
      findings.push({
        kind: 'requirements',
        action: 'owner',
        location: loc,
        evidence: item.effect,
        decisionRef: item.ref,
      });
    }
  }
  return findings;
}

/**
 * Shared validation, freshness re-check, local comparison, verdict save, and SQLite evidence capture
 * used by both `cairvio review` and `cairvio build:loop`.
 */
export function finalizeReviewPass(dir, {
  ctx,
  state = loadReview(dir),
  verdict,
  seconds = 0,
  origin = 'review',
  home,
  skipFreshnessCheck = false,
  appendDirectly = false,
}) {
  const validated = validateDecisionAssessment(verdict, ctx, dir);
  const mainDir = mainOf(dir);
  const projectRoot = standalone?.projectRoot ?? mainDir;
  let view = null;
  if (ctx.sessionId) {
    try { view = readSessionView(projectRoot, { sessionId: ctx.sessionId, home }); } catch { view = null; }
  }
  const pendingProposals = view
    ? [
        ...view.cardViews.flatMap((cv) => cv.pendingProposals),
        ...view.sessionLevel.pendingProposals,
      ]
    : [];
  const compared = compareDecisionAssessment(validated, ctx, pendingProposals);
  const mergedFindings = ensureMaterialDecisionOwnerFindings(verdict, compared);
  const enrichedVerdict = {
    ...verdict,
    findings: mergedFindings,
    ...(compared.length || verdict.decisionAssessment !== undefined ? { decisionAssessment: compared } : {}),
  };

  if (!skipFreshnessCheck) {
    const freshCtx = reviewContext(dir, { home });
    if (freshCtx.key !== ctx.key) {
      throw Error('The review inputs changed. Run checks again.');
    }
  }

  let nextState;
  if (appendDirectly) {
    const entry = {
      ...enrichedVerdict,
      key: ctx.key,
      tree: ctx.tree,
      scope: ctx.scope,
      ...(ctx.decisionResolutionDigest ? { decisionResolutionDigest: ctx.decisionResolutionDigest } : {}),
      ...(ctx.decisionResolutions ? { decisionResolutions: ctx.decisionResolutions } : {}),
      seconds,
      recheck: false,
    };
    nextState = { history: [...(state.history ?? []), entry], repairs: state.repairs ?? 0 };
  } else {
    nextState = recordVerdict(ctx, state, enrichedVerdict, seconds);
  }
  const step = nextStep(ctx, nextState);
  const entry = nextState.history.at(-1);

  let evidenceRecorded = true;
  let evidenceError = null;
  if (ctx.sessionId) {
    let head = null;
    try {
      head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    } catch { /* ignore */ }
    // Prioritize non-supported assessments (contradicted, new_choice, unclear) so truncation can never hide a blocker.
    const orderedAssessments = [...compared].sort((a, b) => {
      const rank = (x) => (x.assessment === 'supported' ? 1 : 0);
      return rank(a) - rank(b);
    });
    const sanitizedAssessments = orderedAssessments.slice(0, 30).map((a) => ({
      card: a.card,
      ref: a.ref,
      decisionId: a.decisionId,
      originalStatement: a.originalStatement,
      assessment: a.assessment,
      effect: a.effect,
      location: a.location,
      unavailableReason: a.unavailableReason,
      origin: a.origin,
      builderReported: a.builderReported,
      linkedProposalId: a.linkedProposalId,
      matchConfidence: a.matchConfidence,
      unconfirmedFinding: a.unconfirmedFinding,
    }));
    const frozenCardRevisions = view
      ? Object.fromEntries(view.cardViews.map((cv) => [`${cv.boardRepo}#${cv.cardNumber}`, (cv.activeRevision ?? cv.pinnedRevision)?.revisionId ?? null]))
      : undefined;
    const frozenPlanRevId = view?.cardViews?.map((cv) => (cv.activeRevision ?? cv.pinnedRevision)?.revisionId).find(Boolean) ?? null;
    const pendingEvidence = {
      eventId: `review-evidence:${randomUUID()}`,
      sessionId: ctx.sessionId,
      topic: ctx.topic,
      kind: 'review',
      planRevisionId: frozenPlanRevId,
      candidateTree: ctx.tree,
      candidateCommit: head,
      reviewKey: ctx.key,
      status: step,
      summary: {
        reviewContractVersion: ctx.reviewContractVersion ?? 2,
        findings: mergedFindings.length,
        blocks: mergedFindings.filter((f) => f.action === 'block').length,
        owners: mergedFindings.filter((f) => f.action === 'owner').length,
        advice: mergedFindings.filter((f) => f.action === 'advice').length,
        uncertainty: verdict.uncertainty,
        unavailableLocalDecisions: ctx.unavailableLocalDecisions ?? 0,
        decisionAssessment: sanitizedAssessments,
        ...(frozenCardRevisions && Object.keys(frozenCardRevisions).length ? { cardRevisions: frozenCardRevisions } : {}),
      },
      origin,
    };
    // Finding 7: atomically persist verdict + pendingEvidence BEFORE SQLite write; clear only after durable ack.
    nextState = { ...nextState, pendingEvidence };
    saveReview(dir, nextState);
    try {
      const saved = captureCheckEvidence(projectRoot, {
        home,
        mainDir,
        worktreeDir: dir,
        ...pendingEvidence,
      });
      if (!saved) {
        evidenceRecorded = false;
        evidenceError = `Tracked session "${ctx.sessionId}" was not found in local history store.`;
      } else {
        const { pendingEvidence: _cleared, ...cleanState } = nextState;
        nextState = cleanState;
        saveReview(dir, nextState);
      }
    } catch (err) {
      evidenceRecorded = false;
      evidenceError = err instanceof Error ? err.message : String(err);
    }
  } else {
    saveReview(dir, nextState);
  }

  return { state: nextState, step, entry, compared, evidenceRecorded, evidenceError };
}

/**
 * Finding 7: retries a pending review evidence write using its exact frozen event ID and payload,
 * without re-running the reviewer, recharging a repair, or attaching the verdict to a newer candidate.
 */
export function flushPendingEvidence(dir, { home } = {}) {
  const state = loadReview(dir);
  const pending = state.pendingEvidence;
  if (!pending) return { ok: true, flushed: false };
  const mainDir = mainOf(dir);
  const projectRoot = standalone?.projectRoot ?? mainDir;
  try {
    const saved = captureCheckEvidence(projectRoot, {
      home,
      mainDir,
      worktreeDir: dir,
      ...pending,
    });
    if (!saved) {
      return { ok: false, flushed: false, error: `Tracked session "${pending.sessionId}" was not found in local history store.` };
    }
    const { pendingEvidence: _cleared, ...cleanState } = state;
    saveReview(dir, cleanState);
    return { ok: true, flushed: true };
  } catch (err) {
    return { ok: false, flushed: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function gatePassed(dir, tree, base, { extraBases = [] } = {}) {
  if (shipPassOf(dir) === tree) return true;
  if (base === undefined) return gatePassOf(dir)?.split(' ')[0] === tree;
  const recorded = gatePassOf(dir);
  const inputs = untrackedInputs(dir);
  if (recorded === [tree, base, '', inputs].join(' ')) return true;
  if (standalone && recorded) {
    const passKey = standalone.passKeyFor ? standalone.passKeyFor(dir) : (standalone.passKey ?? '');
    const bases = [...new Set([base, ...extraBases].filter(Boolean))];
    const suffix = ` ${inputs} ${passKey}`;
    if (recorded.endsWith(suffix)) {
      for (const b of bases) {
        const prefix = `${tree} ${b} `;
        if (!recorded.startsWith(prefix)) continue;
        const flagStr = recorded.slice(prefix.length, recorded.length - suffix.length);
        const tokens = flagStr.split(' ').filter(Boolean);
        // Never accept a partial gate where the phase requires a full suite before shipping.
        const needFull = standalone.levels?.ship === 'all' && standalone.config?.testPicking !== false;
        let ok = !needFull || tokens.includes('--all') || tokens.includes('--ship');
        for (let i = 0; ok && i < tokens.length; i++) {
          if (tokens[i] === '--all' || tokens[i] === '--ship') continue;
          if (tokens[i] === '--base' && tokens[i + 1] === b) { i++; continue; }
          ok = false;
        }
        if (ok) return true;
      }
    }
  }
  return false;
}

/**
 * Shared readiness check for handover, direct finish, and PR completion.
 * Zero-allocation when no history exists; optional ideas and advisory overlaps never block.
 */
export function checkDecisionReadiness(dir, { home, reviewSkipped = false, expectedReviewKey = null } = {}) {
  try {
    const topic = execFileSync('git', ['branch', '--show-current'], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    if (!topic) return { ready: true, needsOwnerDecision: false, summaryText: '', report: null };
    const mainDir = mainOf(dir);
    const sessionId = sessionIdOf(mainDir, topic);
    const projectRoot = standalone?.projectRoot ?? mainDir;
    const prUrl = (() => {
      try { return execFileSync('git', ['config', '--get', `branch.${topic}.kitPR`], { cwd: mainDir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim() || null; } catch { return null; }
    })();
    const tracked = findTrackedSessionForBranch(projectRoot, { home, topic, prUrl });
    if (tracked.status === 'ambiguous') {
      return {
        ready: false,
        needsOwnerDecision: true,
        summaryText: `Decisions · ambiguous tracked history sessions (${tracked.sessions.length}) for branch "${topic}". Reconcile local history before proceeding.`,
        report: null,
      };
    }
    if (tracked.status === 'matched') {
      if (!sessionId) {
        return {
          ready: false,
          needsOwnerDecision: true,
          summaryText: `Decisions · branch "${topic}" is missing its tracked session ID (${tracked.session.sessionId}). Restore: git config branch.${topic}.kitSessionId ${tracked.session.sessionId}`,
          report: null,
        };
      }
      if (sessionId !== tracked.session.sessionId) {
        return {
          ready: false,
          needsOwnerDecision: true,
          summaryText: `Decisions · branch "${topic}" session ID (${sessionId}) does not match tracked session (${tracked.session.sessionId}).`,
          report: null,
        };
      }
    }
    const report = sessionId ? buildSessionReport(projectRoot, { sessionId, home, expectedReviewKey }) : null;
    if (report?.found) {
      if (report.topic && report.topic !== topic) {
        return {
          ready: false,
          needsOwnerDecision: true,
          summaryText: `Decisions · branch "${topic}" session ID (${sessionId}) belongs to topic "${report.topic}".`,
          report: null,
        };
      }
      const needsOwnerDecision = Boolean(report.decisionSummary?.needsOwnerDecision);
      const summaryText = renderHandoverSummary(report, { reviewSkipped });
      return { ready: !needsOwnerDecision, needsOwnerDecision, summaryText, report };
    }
    if (sessionId) {
      // Branch carries a kitSessionId that does not exist in local history; never silently fall back to card-only checks.
      return {
        ready: false,
        needsOwnerDecision: true,
        summaryText: `Decisions · branch "${topic}" references unknown session ID (${sessionId}). Restore or reconcile local history before proceeding.`,
        report: null,
      };
    }
    // Legacy branch or missing session record: still check for card-level pending departures if a history DB exists.
    const cardRaw = (() => {
      try { return execFileSync('git', ['config', '--get', `branch.${topic}.card`], { cwd: dir, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { return ''; }
    })();
    const cards = cardRaw.split(',').map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
    if (!cards.length) return { ready: true, needsOwnerDecision: false, summaryText: '', report: null };
    const cfg = (() => { try { return readConfig(dir); } catch { return {}; } })();
    const boardRepo = cfg?.board?.repo ?? cfg?.repo ?? null;
    if (!boardRepo) return { ready: true, needsOwnerDecision: false, summaryText: '', report: null };
    const store = openHistoryStore(projectRoot, { home, readonly: true });
    try {
      if (!store.exists) return { ready: true, needsOwnerDecision: false, summaryText: '', report: null };
      const pendingDeps = cards.flatMap((c) =>
        store
          .listDecisions({ boardRepo, cardNumber: c })
          .filter((d) => d.sessionId === null && d.boardRepo === boardRepo && d.cardNumber === c && d.status === 'proposed' && d.evidence?.kind === 'departure'),
      );
      if (!pendingDeps.length) return { ready: true, needsOwnerDecision: false, summaryText: '', report: null };
      const lines = [
        `Card ${cards.join(',')} · ${pendingDeps.length === 1 ? 'One decision needs' : `${pendingDeps.length} decisions need`} your attention`,
        ...pendingDeps.slice(0, 3).flatMap((d) => [
          `A local builder departure proposal is pending (${d.decisionId.slice(0, 8)}).`,
          `Inspect locally: cairvio history --card ${d.cardNumber} --details`,
          `Approve: cairvio board --decision ${d.cardNumber} --approve ${d.decisionId}`,
          `Reject:  cairvio board --decision ${d.cardNumber} --reject ${d.decisionId}`,
        ]),
      ];
      return { ready: false, needsOwnerDecision: true, summaryText: lines.join('\n'), report: null };
    } finally {
      store.close();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ready: false,
      needsOwnerDecision: true,
      summaryText: `Decisions · local history check failed (${msg}). Fix or retry before handover.`,
      report: null,
      error: msg,
    };
  }
}

export function requireReview(dir, opts) {
  // Finding 7: retry any interrupted evidence write before reusing a pass or delivering.
  const flushed = flushPendingEvidence(dir, { home: opts?.home });
  if (!flushed.ok) {
    throw Error(`Pending review evidence write could not be saved (${flushed.error}). Fix local history and retry before handover or finish.`);
  }
  const ctx = reviewContext(dir, opts?.tree ? { tree: opts.tree, home: opts?.home } : { home: opts?.home });
  const state = loadReview(dir);
  const step = nextStep(ctx,state);
  const readiness = checkDecisionReadiness(dir, { home: opts?.home, reviewSkipped: step === 'skip', expectedReviewKey: ctx.key });
  if (!gatePassed(dir,ctx.tree,ctx.base,opts)) {
    if (readiness.summaryText) console.log(readiness.summaryText);
    throw Error('Run the gate on the current files before handover or finish. Review pending.');
  }
  if (step === 'skip') {
    if (readiness.summaryText) console.log(readiness.summaryText);
    if (!readiness.ready) {
      throw Error('Owner decision required before handover or finish. Resolve the pending decision above first.');
    }
    return;
  }
  if (step !== 'ready') {
    if (readiness.summaryText) console.log(readiness.summaryText);
    if (step === 'owner') throw Error('Review pending (owner). ' + askOwner(ctx.topic));
    throw Error('Review pending (' + step + '). Follow the independent review step in /build in ' + dir + ' before handover or finish.');
  }
  if (readiness.summaryText) console.log(readiness.summaryText);
  if (!readiness.ready) {
    throw Error('Owner decision required before handover or finish. Resolve the pending decision above first.');
  }
  const last = state.history.at(-1);
  console.log('Independent review passed. Repair rounds: ' + state.repairs + '. Uncertainty: ' + last.uncertainty);
}

export function reviewMetrics(state) {
  const {history} = state;
  const findings = history.flatMap(h => h.findings);
  const promptChars = history.reduce((s,h) => s + (Number.isFinite(h.promptChars) ? h.promptChars : 0), 0);
  const tokenTotal = (u) => u ? (u.input ?? 0) + (u.output ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0) + (u.reasoning ?? 0) : null;
  const tokens = history.length && history.every(h => tokenTotal(h.usage) != null)
    ? history.reduce((s,h) => s + tokenTotal(h.usage), 0)
    : null;
  return {
    reviews:history.length, repairs:history.filter(h => h.recheck).length,
    seconds:history.reduce((s,h) => s+h.seconds,0),
    cost:history.length && history.every(h => Number.isFinite(h.cost)) ? history.reduce((s,h) => s+h.cost,0) : null,
    ...(promptChars > 0 ? { promptChars } : {}),
    ...(tokens != null ? { tokens } : {}),
    blocks:findings.filter(f => f.action === 'block').length,
    advice:findings.filter(f => f.action === 'advice').length,
    owners:findings.filter(f => f.action === 'owner').length,
    architecture:findings.filter(f => f.action === 'block' && ['two-ways','messier','rule-copied'].includes(f.kind)).length
  };
}
