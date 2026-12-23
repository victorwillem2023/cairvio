// Shared helpers and registry for agent integrations (kept cleanly outside core).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as claude from './claude.mjs';
import * as codex from './codex.mjs';
import * as opencode from './opencode.mjs';
import * as antigravity from './antigravity.mjs';
import * as pi from './pi.mjs';

export const ADAPTERS = new Map([
  ['claude', claude],
  ['codex', codex],
  ['opencode', opencode],
  ['antigravity', antigravity],
  ['pi', pi],
]);

export const SUPPORTED_AGENTS = [...ADAPTERS.keys()];

export const SUPPORT_MATRIX = SUPPORTED_AGENTS.map(name => ADAPTERS.get(name).META);

/** Chooses the canonical rules file: preserves existing managed blocks and non-shim AGENTS.md; uses AGENTS.md for non-Claude agents. */
export function canonicalRulesFile(root, agents = []) {
  const agentsPath = join(root, 'AGENTS.md');
  const claudePath = join(root, 'CLAUDE.md');
  const agentsText = existsSync(agentsPath) ? readFileSync(agentsPath, 'utf8') : '';
  const claudeText = existsSync(claudePath) ? readFileSync(claudePath, 'utf8') : '';
  if (agentsText.includes('<!-- cairvio:rules -->')) return 'AGENTS.md';
  if (claudeText.includes('<!-- cairvio:rules -->')) return 'CLAUDE.md';
  if (agentsText.trim() && !/^@?CLAUDE\.md$/i.test(agentsText.trim())) return 'AGENTS.md';
  if ((agents ?? []).some(a => a !== 'claude')) return 'AGENTS.md';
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

/**
 * A hooks file without the hooks whose command starts with `command`; everything else in it stays. Null when nothing is left.
 */
export function withoutCairvioHooks(text, command = 'cairvio stop-points') {
  const doc = JSON.parse(text);
  const mine = h => typeof h?.command === 'string' && h.command.startsWith(command);
  // Antigravity keeps them under a name of their own
  for (const name of ['hooks', 'stop-points']) {
    const events = doc[name];
    if (!events || typeof events !== 'object') continue;
    for (const [event, groups] of Object.entries(events)) {
      if (!Array.isArray(groups)) continue;
      const kept = groups.map(g => {
        if (mine(g)) return null;
        if (!Array.isArray(g?.hooks)) return g;
        const hooks = g.hooks.filter(h => !mine(h));
        return hooks.length === g.hooks.length ? g : hooks.length ? { ...g, hooks } : null;
      }).filter(Boolean);
      if (kept.length) events[event] = kept;
      else delete events[event];
    }
    if (Object.keys(events).every(k => name === 'stop-points' && k === 'enabled')) delete doc[name];
  }
  return Object.keys(doc).length ? JSON.stringify(doc, null, 2) + '\n' : null;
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
