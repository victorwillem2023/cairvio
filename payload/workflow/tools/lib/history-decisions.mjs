// Deterministic decision extraction and validated proposal/resolution helpers (zero LLM, zero filename guessing).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { assertSafePlanText, normalizeDeclaredPaths } from './history-plan.mjs';
import { HistoryConflictError, openHistoryStore } from './history-store.mjs';
import { mainOf } from './sessionclaims.mjs';

const DECISION_HEADING_RE = /^#{2,3}\s+decisions?\s*$/i;
const ANY_HEADING_RE = /^#{1,6}\s+/;
const FENCE_RE = /^\s*(?:```|~~~)/;
const TOP_BULLET_RE = /^(?:[-*+]|\d+\.)\s+(.+)$/;
const INLINE_PREFIX_RE = /^(?:\*\*)?(decision|choice|rejected|reject|proposed|proposal)(?:\*\*)?\s*:\s*(.+)$/i;
const SECTION_TAG_RE = /^(?:\*\*)?(rejected|reject|proposed|proposal|approved|decision|choice)(?:\*\*)?\s*:\s*(.+)$/i;
const SESSION_ID_RE = /^[0-9a-f-]{8,64}$/i;
const VALID_PROPOSAL_KINDS = new Set(['departure', 'idea']);
const MAX_BUILDER_PROPOSALS = 5;

const gitQuiet = (cwd, ...args) => {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return '';
  }
};

function resolveWorktreeSessionId(mainDir, worktreeDir) {
  const topic = gitQuiet(worktreeDir, 'branch', '--show-current');
  if (!topic) return null;
  const val = gitQuiet(mainDir, 'config', '--get', `branch.${topic}.kitSessionId`);
  return SESSION_ID_RE.test(val) ? val : null;
}

/** Validates an optional relative evidence location such as `src/store.ts` or `src/store.ts:38-45`. */
export function validateEvidenceLocation(location) {
  if (location == null || location === '') return null;
  if (typeof location !== 'string') throw new HistoryConflictError('Evidence location must be a string.');
  const trimmed = location.trim();
  if (!trimmed) return null;
  assertSafePlanText(trimmed);
  const m = /^(.+?)(?::(\d+)(?:-(\d+))?)?$/.exec(trimmed);
  if (!m) throw new HistoryConflictError(`Invalid evidence location: ${trimmed}`);
  const [normalizedPath] = normalizeDeclaredPaths([m[1]]);
  if (!normalizedPath || normalizedPath.endsWith('/')) {
    throw new HistoryConflictError(`Evidence location must name a relative file: ${trimmed}`);
  }
  if (m[2] !== undefined) {
    const start = Number(m[2]);
    const end = m[3] !== undefined ? Number(m[3]) : start;
    if (!Number.isSafeInteger(start) || start <= 0 || !Number.isSafeInteger(end) || end < start) {
      throw new HistoryConflictError(`Invalid line range in evidence location: ${trimmed}`);
    }
    return m[3] !== undefined ? `${normalizedPath}:${start}-${end}` : `${normalizedPath}:${start}`;
  }
  return normalizedPath;
}

function normStatement(s) {
  return String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function findReasonSeparatorOutsideCode(text) {
  let inCode = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '`') { inCode = !inCode; continue; }
    if (inCode) continue;
    if (text.startsWith(' — ', i)) return { index: i, len: 3 };
    if (text.startsWith(' -- ', i)) return { index: i, len: 4 };
  }
  return null;
}

function parseStatementAndReason(raw) {
  let body = String(raw ?? '').trim();
  let reason = null;

  const paren = /\s*\(reason:\s*([^)]+)\)\s*$/i.exec(body);
  if (paren) {
    reason = paren[1].trim();
    body = body.slice(0, paren.index).trim();
  } else {
    const sep = findReasonSeparatorOutsideCode(body);
    if (sep) {
      reason = body.slice(sep.index + sep.len).trim();
      body = body.slice(0, sep.index).trim();
    }
  }
  return { statement: body, reason: reason || null };
}

function mapHintStatus(tag) {
  const t = String(tag ?? '').toLowerCase();
  if (t === 'rejected' || t === 'reject') return 'rejected';
  if (t === 'proposed' || t === 'proposal') return 'proposed';
  return 'approved';
}

/**
 * Extracts explicit decisions from `## Decisions` sections or explicit inline `- Decision:` / `- Rejected:` / `- Proposed:` bullets.
 * Ignores fenced code blocks, nested sub-bullets, and unresolved-question headings. Never invents decisions from filenames.
 */
export function extractDecisionsFromText(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const out = [];
  const seen = new Set();
  let inDecisionsSection = false;
  let inFence = false;

  for (const line of lines) {
    if (FENCE_RE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (DECISION_HEADING_RE.test(line.trim())) {
      inDecisionsSection = true;
      continue;
    }
    if (ANY_HEADING_RE.test(line.trim())) {
      inDecisionsSection = false;
      continue;
    }
    const bullet = TOP_BULLET_RE.exec(line);
    if (!bullet) continue;
    const item = bullet[1].trim();
    if (!item) continue;

    let hintStatus = 'approved';
    let rest = item;
    if (inDecisionsSection) {
      const tagged = SECTION_TAG_RE.exec(item);
      if (tagged) {
        hintStatus = mapHintStatus(tagged[1]);
        rest = tagged[2].trim();
      }
    } else {
      const inline = INLINE_PREFIX_RE.exec(item);
      if (!inline) continue;
      hintStatus = mapHintStatus(inline[1]);
      rest = inline[2].trim();
    }

    const { statement, reason } = parseStatementAndReason(rest);
    if (!statement) continue;
    const key = `${statement.toLowerCase()}\0${hintStatus}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ statement, reason, hintStatus });
  }
  return out;
}

/**
 * Records extracted decisions from a saved plan, amendment, or working spec using an already-open writable store.
 * Unapproved plans, amendments, and specs ALWAYS record decisions as `proposed` + `agent_suggestion`.
 */
export function captureDecisionsFromPlan(store, {
  origin,
  boardRepo = null,
  cardNumber = null,
  sessionId = null,
  planRevisionId,
  text,
  approved = false,
  imported = false,
  paths = [],
}) {
  const extracted = extractDecisionsFromText(text);
  if (!extracted.length) return [];

  const existingSessionProposed = sessionId
    ? store.listDecisions({ sessionId }).filter((d) => d.status === 'proposed')
    : [];

  const recorded = [];
  for (const item of extracted) {
    let status;
    let authority;
    if (!approved || item.hintStatus === 'proposed') {
      status = 'proposed';
      authority = 'agent_suggestion';
    } else {
      status = item.hintStatus === 'rejected' ? 'rejected' : 'approved';
      authority = imported ? 'imported_board_marker' : 'workflow_recorded';
    }
    if (status === 'proposed' && sessionId) {
      const dup = existingSessionProposed.find((d) =>
        d.boardRepo === boardRepo &&
        d.cardNumber === cardNumber &&
        normStatement(d.statement) === normStatement(item.statement),
      );
      if (dup) {
        recorded.push(dup);
        continue;
      }
    }
    const hash = createHash('sha256')
      .update(JSON.stringify([planRevisionId, item.statement, status, authority, item.reason]))
      .digest('hex')
      .slice(0, 16);
    const dec = store.recordDecision({
      eventId: `plan-decision:${planRevisionId}:${hash}`,
      origin,
      boardRepo,
      cardNumber,
      sessionId,
      planRevisionId,
      statement: item.statement,
      status,
      authority,
      reason: item.reason,
      evidence: paths.length ? { files: paths } : {},
    });
    if (status === 'proposed' && sessionId) existingSessionProposed.push(dec);
    recorded.push(dec);
  }
  return recorded;
}

/**
 * Shared validated helper for recording a proposed decision (used by CLI `--decision --propose` and automated builders).
 * Deduplicates retries by stable identity, verifies full session ID, card membership, baseline, and exact superseded decision ID.
 * Never alters the status of an existing approved decision.
 */
export function proposeDecision(projectRoot, {
  home,
  mainDir = mainOf(projectRoot),
  worktreeDir = projectRoot,
  boardRepo,
  cardNumber,
  sessionId = undefined,
  statement,
  reason = null,
  supersedesDecisionId = null,
  location = null,
  files = [],
  kind = 'departure',
  reportedBy = 'builder',
  origin = 'decision:propose',
}) {
  if (!boardRepo || !Number.isSafeInteger(Number(cardNumber)) || Number(cardNumber) <= 0) {
    throw new HistoryConflictError('Decision proposal requires a valid board repository and card number.');
  }
  const card = Number(cardNumber);
  const cleanStatement = String(statement ?? '').trim();
  if (!cleanStatement) throw new HistoryConflictError('Decision statement cannot be empty.');
  assertSafePlanText(cleanStatement);
  const cleanReason = reason != null && String(reason).trim() ? String(reason).trim() : null;
  if (cleanReason) assertSafePlanText(cleanReason);
  if (!VALID_PROPOSAL_KINDS.has(kind)) {
    throw new HistoryConflictError(`Unsupported proposal kind "${kind}" (expected "departure" or "idea").`);
  }
  const cleanLocation = validateEvidenceLocation(location);
  const cleanFiles = files?.length ? normalizeDeclaredPaths(files) : [];

  const resolvedSessionId = sessionId === undefined
    ? resolveWorktreeSessionId(mainDir, worktreeDir)
    : sessionId;

  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    let activeRevisionId = null;
    if (resolvedSessionId != null) {
      if (typeof resolvedSessionId !== 'string' || !SESSION_ID_RE.test(resolvedSessionId)) {
        throw new HistoryConflictError(`Invalid session ID "${resolvedSessionId}". Pass the full session ID.`);
      }
      const sess = store.getSession(resolvedSessionId);
      if (!sess) throw new HistoryConflictError(`Unknown session "${resolvedSessionId}".`);
      const binding = sess.cards.find((c) => c.boardRepo === boardRepo && c.cardNumber === card);
      if (!binding) {
        throw new HistoryConflictError(`Session "${resolvedSessionId}" is not bound to ${boardRepo}#${card}.`);
      }
      // Finding 1 (6.2.1): stamp the session's current active revision (adopted if any, else pinned).
      const cardHistory = store.getCardHistory(boardRepo, card);
      const adopted = (cardHistory.events ?? [])
        .filter((e) => e.kind === 'plan_adopted' && e.sessionId === resolvedSessionId && e.boardRepo === boardRepo && e.cardNumber === card)
        .at(-1);
      activeRevisionId = adopted?.payload?.adoptedRevisionId ?? binding.pinnedRevisionId ?? null;
    }

    const cardDecisions = store
      .listDecisions({ boardRepo, cardNumber: card })
      .filter((d) => d.boardRepo === boardRepo && d.cardNumber === card);

    let cleanSupersedes = null;
    if (supersedesDecisionId != null && supersedesDecisionId !== '') {
      const target = cardDecisions.find((d) => d.decisionId === supersedesDecisionId);
      if (!target) {
        throw new HistoryConflictError(`Superseded decision "${supersedesDecisionId}" not found on ${boardRepo}#${card}.`);
      }
      if (target.status !== 'approved') {
        throw new HistoryConflictError(`Superseded decision "${supersedesDecisionId}" is "${target.status}" (must be an active approved decision).`);
      }
      if (target.sessionId != null && target.sessionId !== resolvedSessionId) {
        throw new HistoryConflictError(`Superseded decision "${supersedesDecisionId}" belongs to another session.`);
      }
      if (resolvedSessionId != null && activeRevisionId != null && target.sessionId == null && target.planRevisionId != null && target.planRevisionId !== activeRevisionId) {
        throw new HistoryConflictError(`Superseded decision "${supersedesDecisionId}" belongs to an older plan revision (${target.planRevisionId.slice(0, 8)}), not active revision ${activeRevisionId.slice(0, 8)}.`);
      }
      cleanSupersedes = target.decisionId;
    }

    // Retry-safe deduplication: same (session, card, normalized statement, supersedes, kind, activeRevision) already proposed.
    const existingScope = resolvedSessionId
      ? store.listDecisions({ sessionId: resolvedSessionId })
      : cardDecisions.filter((d) => d.sessionId === null);
    const sameProposalKey = (d) =>
      d.boardRepo === boardRepo &&
      d.cardNumber === card &&
      (d.planRevisionId ?? null) === (activeRevisionId ?? null) &&
      normStatement(d.statement) === normStatement(cleanStatement) &&
      (d.supersedesDecisionId ?? null) === cleanSupersedes &&
      (d.evidence?.kind === 'departure' ? 'departure' : 'idea') === kind;

    const existing = existingScope.find((d) => d.status === 'proposed' && sameProposalKey(d));
    if (existing) {
      return { decision: existing, deduplicated: true };
    }
    const priorResolvedCount = existingScope.filter((d) => d.status !== 'proposed' && sameProposalKey(d)).length;

    const keyHash = createHash('sha256')
      .update(JSON.stringify([
        resolvedSessionId ?? 'card',
        boardRepo,
        card,
        activeRevisionId ?? '',
        normStatement(cleanStatement),
        cleanSupersedes ?? '',
        kind,
      ]))
      .digest('hex')
      .slice(0, 16);

    const evidence = {
      kind,
      reportedBy: String(reportedBy || 'builder'),
      ...(cleanLocation ? { location: cleanLocation } : {}),
      ...(cleanFiles.length ? { files: cleanFiles } : {}),
    };

    const eventId = priorResolvedCount > 0
      ? `proposal:${resolvedSessionId ?? 'card'}:${keyHash}:r${priorResolvedCount + 1}`
      : `proposal:${resolvedSessionId ?? 'card'}:${keyHash}`;

    const decision = store.recordDecision({
      eventId,
      origin,
      boardRepo,
      cardNumber: card,
      sessionId: resolvedSessionId ?? null,
      planRevisionId: activeRevisionId,
      statement: cleanStatement,
      status: 'proposed',
      authority: 'agent_suggestion',
      reason: cleanReason,
      supersedesDecisionId: cleanSupersedes,
      evidence,
    });
    return { decision, deduplicated: false };
  } finally {
    store.close();
  }
}

/**
 * Shared validated helper for approving or rejecting an exact recorded decision.
 * Never approves or modifies any separate local plan amendment.
 */
export function resolveDecision(projectRoot, {
  home,
  boardRepo,
  cardNumber,
  decisionId,
  status,
  reason = null,
  sessionId = null,
  origin = 'decision:resolve',
}) {
  if (!boardRepo || !Number.isSafeInteger(Number(cardNumber)) || Number(cardNumber) <= 0) {
    throw new HistoryConflictError('Decision resolution requires a valid board repository and card number.');
  }
  if (status !== 'approved' && status !== 'rejected') {
    throw new HistoryConflictError(`Decision resolution status must be "approved" or "rejected", got "${status}".`);
  }
  const card = Number(cardNumber);
  const store = openHistoryStore(projectRoot, { home, readonly: false });
  try {
    const cardDecisions = store
      .listDecisions({ boardRepo, cardNumber: card })
      .filter((d) => d.boardRepo === boardRepo && d.cardNumber === card);
    const target = cardDecisions.find((d) => d.decisionId === decisionId);
    if (!target) {
      throw new HistoryConflictError(`Decision "${decisionId}" not found on ${boardRepo}#${card}.`);
    }
    if (sessionId && target.sessionId && target.sessionId !== sessionId) {
      throw new HistoryConflictError(`Decision "${decisionId}" belongs to a different session.`);
    }
    const decision = store.transitionDecision({
      origin,
      decisionId: target.decisionId,
      status,
      authority: 'workflow_recorded',
      reason,
    });
    return { decision };
  } finally {
    store.close();
  }
}

/**
 * Parses a bounded structured proposal response from an automated builder result channel.
 * Distinguishes explicit `none` from `present`, `absent`, and `malformed`. Never mines free-form transcripts.
 */
export function parseBuilderProposalResponse(raw) {
  if (raw === undefined || raw === null) return { status: 'absent', proposals: [] };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { status: 'malformed', proposals: [], error: 'Builder proposal payload must be a JSON object.' };
  }
  if (raw.status === 'none' && (!raw.proposals || (Array.isArray(raw.proposals) && raw.proposals.length === 0))) {
    return { status: 'none', proposals: [] };
  }
  if (!Array.isArray(raw.proposals)) {
    return { status: 'malformed', proposals: [], error: 'Builder proposal payload must include a proposals array or status: "none".' };
  }
  if (raw.proposals.length === 0) {
    return { status: 'none', proposals: [] };
  }
  if (raw.proposals.length > MAX_BUILDER_PROPOSALS) {
    return { status: 'malformed', proposals: [], error: `Builder proposal payload exceeds limit of ${MAX_BUILDER_PROPOSALS} items.` };
  }
  const parsed = [];
  for (const item of raw.proposals) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { status: 'malformed', proposals: [], error: 'Each builder proposal must be an object.' };
    }
    const statement = typeof item.statement === 'string' ? item.statement.trim() : '';
    if (!statement) {
      return { status: 'malformed', proposals: [], error: 'Each builder proposal requires a non-empty statement.' };
    }
    const kind = item.kind ?? 'departure';
    if (!VALID_PROPOSAL_KINDS.has(kind)) {
      return { status: 'malformed', proposals: [], error: `Invalid proposal kind: ${String(kind)}` };
    }
    const reason = item.reason == null ? null : (typeof item.reason === 'string' ? item.reason.trim() || null : null);
    const supersedesDecisionId = item.supersedesDecisionId == null ? null
      : (typeof item.supersedesDecisionId === 'string' ? item.supersedesDecisionId.trim() || null : null);
    let location = null;
    if (item.location != null && item.location !== '') {
      try {
        location = validateEvidenceLocation(item.location);
      } catch (err) {
        return { status: 'malformed', proposals: [], error: err.message };
      }
    }
    parsed.push({ statement, reason, supersedesDecisionId, location, kind });
  }
  return { status: 'present', proposals: parsed };
}
