// Canonical plan serialization, relative path validation, and secret rejection for local history.
import { createHash } from 'node:crypto';
import { secretsIn } from './secrets.mjs';

export const PLAN_CANONICAL_VERSION = 1;
export const MAX_PLAN_BYTES = 262_144; // 256 KiB cap for stored plan/amendment text
const CHUNK_LEN = 1900;
const CHUNK_OVERLAP = 950;

export class HistoryPathError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HistoryPathError';
  }
}

export class HistorySecretError extends Error {
  constructor(message, kind) {
    super(message);
    this.name = 'HistorySecretError';
    this.kind = kind;
  }
}

const asciiCmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Normalizes and validates declared relative paths (deduplicated, deterministic ASCII sort). */
export function normalizeDeclaredPaths(paths = []) {
  if (!Array.isArray(paths)) throw new HistoryPathError('Declared paths must be an array.');
  const out = new Set();
  for (const raw of paths) {
    if (typeof raw !== 'string') throw new HistoryPathError('Declared path must be a string.');
    if (/[\x00-\x1f\x7f]/.test(raw)) throw new HistoryPathError('Declared path contains control characters.');
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (/^[a-zA-Z]:/.test(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('\\')) {
      throw new HistoryPathError(`Declared path must be relative: ${trimmed}`);
    }
    let normalized = trimmed.replace(/\\/g, '/').replace(/\/+/g, '/');
    while (normalized.startsWith('./')) normalized = normalized.slice(2);
    if (/^[a-zA-Z]:/.test(normalized) || normalized.startsWith('/')) {
      throw new HistoryPathError(`Declared path must be relative: ${trimmed}`);
    }
    const trailingSlash = normalized.endsWith('/');
    const core = trailingSlash ? normalized.slice(0, -1) : normalized;
    if (!core || core === '.') continue;
    const segments = core.split('/');
    if (segments.some((s) => s === '' || s === '.' || s === '..')) {
      throw new HistoryPathError(`Declared path escapes project root: ${trimmed}`);
    }
    out.add(trailingSlash ? `${core}/` : core);
  }
  return [...out].sort(asciiCmp);
}

/** Rejects oversized or secret-like plan text without echoing the offending value. */
export function assertSafePlanText(text) {
  if (typeof text !== 'string') throw new TypeError('Plan text must be a string.');
  if (Buffer.byteLength(text, 'utf8') > MAX_PLAN_BYTES) {
    throw new HistorySecretError(`Plan text exceeds ${MAX_PLAN_BYTES} byte limit.`, 'size');
  }
  const chunks = [];
  for (const rawLine of text.split(/\r?\n/)) {
    // Repeatedly strip the test-fixture exemption phrase so nested copies cannot reconstruct it.
    let line = rawLine;
    while (/not a secret/i.test(line)) line = line.replace(/not a secret/gi, '');
    if (line.length <= 2000) {
      chunks.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (trimmed.length <= 2000) {
      chunks.push(trimmed);
      continue;
    }
    // Collapse very long quoted/assigned literal runs so closing delimiters stay within the 2000-char scanner window.
    const compacted = trimmed.replace(/(["'`])([^"'`\s]{64})[^"'`\s]+(\1)/g, '$1$2$3');
    if (compacted.length <= 2000) chunks.push(compacted);
    for (let i = 0; i < line.length; i += CHUNK_LEN - CHUNK_OVERLAP) {
      chunks.push(line.slice(i, i + CHUNK_LEN));
      if (i + CHUNK_LEN >= line.length) break;
    }
  }
  const hits = secretsIn(new Map([['plan.md', chunks]]));
  if (hits.length) {
    throw new HistorySecretError(`Refused to store plan text containing ${hits[0].kind}.`, hits[0].kind);
  }
}

/** Validates plan text and paths and produces a deterministic versioned digest. */
export function canonicalizePlan({ text, paths = [] }) {
  assertSafePlanText(text);
  // Normalize unpaired UTF-16 surrogates so SQLite UTF-8 round-trips match the digest exactly.
  const safeText = text.toWellFormed();
  const normalizedPaths = normalizeDeclaredPaths(paths);
  const canonical = JSON.stringify({ v: PLAN_CANONICAL_VERSION, text: safeText, paths: normalizedPaths });
  const digest = createHash('sha256').update(canonical).digest('hex');
  return {
    schemaVersion: PLAN_CANONICAL_VERSION,
    text: safeText,
    paths: normalizedPaths,
    digest,
  };
}
