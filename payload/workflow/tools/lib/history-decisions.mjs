// Deterministic decision extraction from explicit plan/spec markdown (zero LLM, zero filename guessing).
import { createHash } from 'node:crypto';

const DECISION_HEADING_RE = /^#{2,3}\s+decisions?\s*$/i;
const ANY_HEADING_RE = /^#{1,6}\s+/;
const FENCE_RE = /^\s*(?:```|~~~)/;
const TOP_BULLET_RE = /^(?:[-*+]|\d+\.)\s+(.+)$/;
const INLINE_PREFIX_RE = /^(?:\*\*)?(decision|choice|rejected|reject|proposed|proposal)(?:\*\*)?\s*:\s*(.+)$/i;
const SECTION_TAG_RE = /^(?:\*\*)?(rejected|reject|proposed|proposal|approved|decision|choice)(?:\*\*)?\s*:\s*(.+)$/i;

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
    recorded.push(dec);
  }
  return recorded;
}
