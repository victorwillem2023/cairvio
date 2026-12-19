// Shared helpers and registry for agent integrations (kept cleanly outside core).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as claude from './claude.mjs';
import * as codex from './codex.mjs';
import * as opencode from './opencode.mjs';
import * as antigravity from './antigravity.mjs';

export const ADAPTERS = new Map([
  ['claude', claude],
  ['codex', codex],
  ['opencode', opencode],
  ['antigravity', antigravity],
]);

export const SUPPORTED_AGENTS = [...ADAPTERS.keys()];

export const SUPPORT_MATRIX = SUPPORTED_AGENTS.map(name => ADAPTERS.get(name).META);

/** Preserves the project's canonical rules file choice: AGENTS.md when non-shim, else CLAUDE.md. */
export function canonicalRulesFile(root) {
  const agents = join(root, 'AGENTS.md');
  if (existsSync(agents)) {
    const text = readFileSync(agents, 'utf8').trim();
    if (text && !/^@?CLAUDE\.md$/i.test(text)) return 'AGENTS.md';
  }
  return 'CLAUDE.md';
}

/**
 * Merges a marked Markdown region (`<!-- cairvio:<id> --> ... <!-- /cairvio:<id> -->`),
 * preserving all surrounding hand-written content and reporting whether an existing block was edited.
 */
export function mergeMarkedBlock(existing, blockId, body) {
  const startTag = `<!-- cairvio:${blockId} -->`;
  const endTag = `<!-- /cairvio:${blockId} -->`;
  const block = `${startTag}\n${body.trimEnd()}\n${endTag}`;
  const text = (existing ?? '').replace(/\r\n/g, '\n');
  const startIdx = text.indexOf(startTag);
  const endIdx = text.indexOf(endTag);
  if (startIdx >= 0 && endIdx > startIdx) {
    const previous = text.slice(startIdx, endIdx + endTag.length);
    const next = text.slice(0, startIdx) + block + text.slice(endIdx + endTag.length);
    return { text: next, changed: previous !== block, hadBlock: true, previous, nextBlock: block };
  }
  const sep = text.trimEnd() ? '\n\n' : '';
  return { text: text.trimEnd() + sep + block + '\n', changed: true, hadBlock: false, previous: null, nextBlock: block };
}

/** Formats a compact line diff between two block strings. */
export function diffBlock(previous, nextBlock) {
  const a = (previous ?? '').split('\n');
  const b = (nextBlock ?? '').split('\n');
  const out = [];
  for (const line of a) if (!b.includes(line)) out.push('- ' + line);
  for (const line of b) if (!a.includes(line)) out.push('+ ' + line);
  return out.join('\n');
}

/** Thin shared skill stub that delegates body loading to the pinned runtime via `cairvio skill show <name>`. */
export function thinSkillStub(name, rulesFile = 'CLAUDE.md') {
  return [
    `# /${name}`,
    '',
    `Follow the project rules in \`${rulesFile}\`.`,
    `Load the pinned instructions for this repository by running:`,
    '',
    '```sh',
    `cairvio skill show ${name}`,
    '```',
    '',
  ].join('\n');
}

/** Merges a top-level field (or nested key map) into a JSON file without touching unrelated user keys. */
export function mergeJsonObject(existingText, patch) {
  let obj = {};
  if (existingText !== null && existingText !== undefined && existingText.trim()) {
    obj = JSON.parse(existingText);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('Expected a JSON object.');
  }
  const next = { ...obj, ...patch };
  return JSON.stringify(next, null, 2) + '\n';
}
