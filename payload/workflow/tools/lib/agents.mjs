// Unified coding-agent adapter library (Claude Code, Antigravity/Gemini, Codex, OpenCode):
// agent detection, command formatting, neutral skill tiers (plan/build/fast), canonical rules-file
// detection (AGENTS.md vs CLAUDE.md), and multi-agent local session log reading for usage reporting.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { recordFiles, sessionFolders } from './sessionfiles.mjs';
import { usedIn } from './sessioncost.mjs';

export const AGENTS = {
  claude: { id: 'claude', name: 'Claude Code', prefix: '/' },
  codex: { id: 'codex', name: 'Codex', prefix: '$' },
  opencode: { id: 'opencode', name: 'OpenCode', prefix: '/' },
  antigravity: { id: 'antigravity', name: 'Antigravity (Gemini)', prefix: '' },
};

/** Detects the active coding agent from environment variables; null outside any known agent. */
export function detectAgent(env = process.env) {
  const direct = String(env.ORCA_ACP_DIRECT_MCP_AGENT ?? '').trim().toLowerCase();
  if (direct) return direct;
  if (env.ANTIGRAVITY_AGENT || env.ANTIGRAVITY_CONVERSATION_ID) return 'antigravity';
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT) return 'claude';
  if (env.CODEX_THREAD_ID || env.CODEX_SANDBOX || env.CODEX_CI) return 'codex';
  if (env.OPENCODE || env.OPENCODE_CLIENT) return 'opencode';
  if (env.PI_SESSION_ID) return 'pi';
  if (env.GEMINI_CLI) return 'gemini';
  return null;
}

/** Formats a skill invocation for the given agent (e.g. "/work 42", "$work 42", "the work skill (42)"). */
export function formatCommand(agent, skill, args = '') {
  const a = String(args ?? '').trim();
  if (agent === 'antigravity') return a ? `the ${skill} skill (${a})` : `the ${skill} skill`;
  const prefix = agent === 'codex' ? '$' : '/';
  return a ? `${prefix}${skill} ${a}` : `${prefix}${skill}`;
}

/** Resolves a skill's neutral tier ('plan' | 'build' | 'fast') from front matter (`tier:` preferred, `model:` fallback). */
export function skillTier({ tier = '', model = '' } = {}) {
  const t = String(tier).trim().toLowerCase();
  if (t === 'plan' || t === 'build' || t === 'fast') return t;
  const m = String(model).trim().toLowerCase();
  if (m === 'opus' || m === 'fable') return 'plan';
  if (m === 'haiku') return 'fast';
  return 'build';
}

/** True when a rules file is only a thin shim pointing at another rules file (e.g. `@AGENTS.md` or "Read `CLAUDE.md`"). */
export function isRulesShim(text) {
  const clean = String(text ?? '').trim();
  if (!clean || clean.length > 400) return false;
  return /^@(?:AGENTS|CLAUDE)\.md\b/m.test(clean) || /Read `(?:CLAUDE|AGENTS)\.md` in this folder/i.test(clean);
}

/** Returns the canonical rules filename in `root`: `'AGENTS.md'` when AGENTS.md holds non-empty real rules, else `'CLAUDE.md'`. */
export function rulesFileOf(root = '.') {
  const agentsPath = join(root, 'AGENTS.md');
  if (existsSync(agentsPath)) {
    try {
      const text = readFileSync(agentsPath, 'utf8');
      if (text.trim() && (text.includes('<!-- kit:') || !isRulesShim(text))) return 'AGENTS.md';
    } catch { /* fallback */ }
  }
  return 'CLAUDE.md';
}

const normPath = (p) => String(p ?? '').replace(/[\\/]+/g, '/').replace(/\/+$/, '').toLowerCase();
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function mentionsRoot(raw, rootNorm) {
  const text = String(raw ?? '').replace(/[\\/]+/g, '/').toLowerCase();
  return new RegExp(`(^|["'\\s(\\[=:]|file:/)${escapeRe(rootNorm)}(?=$|[/"'\\s)\\],;:])`).test(text);
}

function extractScriptsFromCmd(cmd, scripts) {
  for (const m of String(cmd ?? '').matchAll(/\bnpm\s+run\s+([\w:-]+)/g)) scripts.add(m[1]);
}

function addFileIfInProject(filePath, rootNorm, worktreeNorms, paths, keepExternal = false) {
  const norm = normPath(filePath);
  if (!norm) return;
  if (norm.startsWith(rootNorm + '/')) { paths.add(norm.slice(rootNorm.length + 1)); return; }
  for (const wt of worktreeNorms) {
    if (norm.startsWith(wt + '/')) { paths.add(norm.slice(wt.length + 1)); return; }
  }
  if (norm.startsWith(rootNorm + '-')) {
    const slash = norm.indexOf('/', rootNorm.length + 1);
    if (slash > 0) { paths.add(norm.slice(slash + 1)); return; }
  }
  if (!/^[a-z]:\/|^\//.test(norm) || keepExternal) paths.add(norm);
}

/** Reads Claude Code JSONL transcripts into normalized usage observations. */
function readClaudeSessions(root, sinceMs, rootNorm, worktreeNorms, env = process.env) {
  const skills = new Set(), scripts = new Set(), paths = new Set();
  let chats = 0;
  for (const file of recordFiles(root, new Date(sinceMs), env)) {
    let active = false;
    for (const text of readFileSync(file, 'utf8').split('\n')) {
      let line;
      try { line = JSON.parse(text); } catch { continue; }
      if (!(Date.parse(line?.timestamp) >= sinceMs) || !['assistant', 'user'].includes(line.type)) continue;
      active = true;
      const used = usedIn(line);
      used.skills.forEach((s) => skills.add(s));
      used.scripts.forEach((s) => scripts.add(s));
      const calls = line.message?.content;
      if (!Array.isArray(calls)) continue;
      for (const c of calls) {
        if (c?.type === 'tool_use' && typeof c?.input?.file_path === 'string') addFileIfInProject(c.input.file_path, rootNorm, worktreeNorms, paths, true);
      }
    }
    if (active) chats++;
  }
  return { chats, skills, scripts, paths };
}

/** Discovers Antigravity transcript.jsonl files under configured or standard local brain directories. */
function antigravityTranscripts(sinceMs, env = process.env) {
  const roots = [];
  if (env.ANTIGRAVITY_BRAIN_DIR) roots.push(env.ANTIGRAVITY_BRAIN_DIR);
  else {
    const home = homedir();
    const geminiBrain = join(home, '.gemini', 'antigravity', 'brain');
    if (existsSync(geminiBrain)) roots.push(geminiBrain);
    const orcaBase = env.APPDATA ? join(env.APPDATA, 'orca', 'agy-sessions') : join(home, 'Library', 'Application Support', 'orca', 'agy-sessions');
    if (existsSync(orcaBase)) {
      try {
        for (const sess of readdirSync(orcaBase, { withFileTypes: true })) {
          if (!sess.isDirectory()) continue;
          const b = join(orcaBase, sess.name, 'brain');
          if (existsSync(b)) roots.push(b);
        }
      } catch { /* ignore unreadable dirs */ }
    }
  }
  const files = [];
  for (const brainDir of roots) {
    try {
      for (const conv of readdirSync(brainDir, { withFileTypes: true })) {
        if (!conv.isDirectory()) continue;
        const log = join(brainDir, conv.name, '.system_generated', 'logs', 'transcript.jsonl');
        if (!existsSync(log)) continue;
        if (statSync(log).mtimeMs >= sinceMs) files.push(log);
      }
    } catch { /* ignore unreadable dirs */ }
  }
  return files;
}

/** Reads Antigravity transcript.jsonl files belonging to `root` into normalized usage observations. */
function readAntigravitySessions(root, sinceMs, rootNorm, worktreeNorms, env = process.env) {
  const skills = new Set(), scripts = new Set(), paths = new Set();
  let chats = 0;
  for (const file of antigravityTranscripts(sinceMs, env)) {
    let raw;
    try { raw = readFileSync(file, 'utf8'); } catch { continue; }
    // Quick filter: transcript must mention this project's root path (or one of its recorded worktrees)
    if (!mentionsRoot(raw, rootNorm) && !worktreeNorms.some((wt) => mentionsRoot(raw, wt))) continue;
    const fSkills = new Set(), fScripts = new Set(), fPaths = new Set();
    let active = false;
    for (const text of raw.split('\n')) {
      if (!text.trim()) continue;
      let entry;
      try { entry = JSON.parse(text); } catch { continue; }
      const ts = Date.parse(entry?.created_at ?? entry?.timestamp ?? entry?.createdAt ?? '');
      if (Number.isFinite(ts)) {
        if (ts < sinceMs) continue;
        active = true;
      }
      if (entry?.type === 'USER_INPUT' && typeof entry.content === 'string') {
        for (const m of entry.content.matchAll(/(?:^|\s)\/([a-z][a-z0-9-]+)\b/gm)) fSkills.add(m[1]);
      }
      const args = entry?.args ?? entry?.input ?? entry?.tool_input;
      if (args && typeof args === 'object') {
        for (const k of ['Path', 'path', 'file_path', 'TargetFile']) {
          if (typeof args[k] === 'string') {
            addFileIfInProject(args[k], rootNorm, worktreeNorms, fPaths);
            const sm = /\.claude\/skills\/([\w-]+)\/SKILL\.md$/i.exec(normPath(args[k]));
            if (sm) fSkills.add(sm[1]);
          }
        }
        if (typeof args.CommandLine === 'string') extractScriptsFromCmd(args.CommandLine, fScripts);
        if (typeof args.command === 'string') extractScriptsFromCmd(args.command, fScripts);
      }
    }
    if (active) {
      chats++;
      fSkills.forEach((s) => skills.add(s));
      fScripts.forEach((s) => scripts.add(s));
      fPaths.forEach((p) => paths.add(p));
    }
  }
  return { chats, skills, scripts, paths };
}

/** Reads Codex JSONL session logs belonging to `root` into normalized usage observations. */
function readCodexSessions(root, sinceMs, rootNorm, worktreeNorms, env = process.env) {
  const skills = new Set(), scripts = new Set(), paths = new Set();
  let chats = 0;
  const base = join(env.CODEX_HOME ?? join(homedir(), '.codex'), 'sessions');
  if (!existsSync(base)) return { chats, skills, scripts, paths };
  let files = [];
  try {
    files = readdirSync(base, { recursive: true })
      .map((f) => join(base, String(f)))
      .filter((f) => f.endsWith('.jsonl') && (() => { try { return statSync(f).mtimeMs >= sinceMs; } catch { return false; } })());
  } catch { return { chats, skills, scripts, paths }; }
  for (const file of files) {
    let raw;
    try { raw = readFileSync(file, 'utf8'); } catch { continue; }
    if (!mentionsRoot(raw, rootNorm) && !worktreeNorms.some((wt) => mentionsRoot(raw, wt))) continue;
    const fSkills = new Set(), fScripts = new Set(), fPaths = new Set();
    let active = false;
    for (const text of raw.split('\n')) {
      if (!text.trim()) continue;
      let entry;
      try { entry = JSON.parse(text); } catch { continue; }
      const ts = Date.parse(entry?.timestamp ?? entry?.created_at ?? '');
      if (Number.isFinite(ts)) {
        if (ts < sinceMs) continue;
        active = true;
      }
      const str = (typeof entry?.payload === 'string' ? entry.payload : JSON.stringify(entry?.payload ?? entry?.message ?? '')).replace(/[\\/]+/g, '/');
      for (const m of str.matchAll(/\$([a-z][a-z0-9-]+)\b/g)) fSkills.add(m[1]);
      extractScriptsFromCmd(str, fScripts);
      for (const m of str.matchAll(/\.claude\/skills\/([\w-]+)\/SKILL\.md/gi)) fSkills.add(m[1].toLowerCase());
      for (const m of str.matchAll(/(?:src|docs|workflow)\/[\w./-]+\.(?:ts|tsx|mjs|md|json)/g)) fPaths.add(m[0]);
    }
    if (active) {
      chats++;
      fSkills.forEach((s) => skills.add(s));
      fScripts.forEach((s) => scripts.add(s));
      fPaths.forEach((p) => paths.add(p));
    }
  }
  return { chats, skills, scripts, paths };
}

/**
 * Aggregates local session activity across all detected agents (Claude Code, Antigravity, Codex) for `root`.
 * Returns { chats, byAgent: { claude, antigravity, codex }, skills, scripts, paths }.
 */
export function readAgentSessions(root, sinceMs, env = process.env) {
  const rootNorm = normPath(resolve(root));
  const worktreeNorms = sessionFolders(root).map((d) => normPath(resolve(d)));
  const claude = readClaudeSessions(root, sinceMs, rootNorm, worktreeNorms, env);
  const antigravity = readAntigravitySessions(root, sinceMs, rootNorm, worktreeNorms, env);
  const codex = readCodexSessions(root, sinceMs, rootNorm, worktreeNorms, env);
  const skills = new Set([...claude.skills, ...antigravity.skills, ...codex.skills]);
  const scripts = new Set([...claude.scripts, ...antigravity.scripts, ...codex.scripts]);
  const paths = new Set([...claude.paths, ...antigravity.paths, ...codex.paths]);
  const byAgent = {};
  if (claude.chats) byAgent.claude = claude.chats;
  if (antigravity.chats) byAgent.antigravity = antigravity.chats;
  if (codex.chats) byAgent.codex = codex.chats;
  return { chats: claude.chats + antigravity.chats + codex.chats, byAgent, skills, scripts, paths };
}
