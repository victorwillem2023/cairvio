// Multi-agent support: the skills live once in .claude/skills/<name>/SKILL.md; this writes what other agents need to run them.
import { skillTier } from './agents.mjs';
import { effectiveConfig } from './modelconfig.mjs';
import { opencodePlugin } from './opencode-plugin.mjs';
// OpenCode gets one short command file per skill (.opencode/commands/<name>.md: the skill, the agent, the model) and, once, an
// opencode.jsonc whose permissions mirror .claude/settings.local.json. Antigravity (Gemini) gets .agents/skills.json pointing
// at .claude/skills, .agents/hooks.json wired to stop-points.mjs, and once a GEMINI.md that includes CLAUDE.md. Other agents
// that read AGENTS.md get an opt-in pointer to CLAUDE.md. Pure: text in, text out. workflow/tools/harness.mjs does the I/O.

// The short line OpenCode shows for each kit skill, and what its command adds to the skill. Other skills take their description.
const KNOWN = {
  work: { says: 'Work one or several board cards end-to-end in one chat: plan, build in parallel worktree subagents, hand over, ship on done' },
  spec: { says: 'Plan a card in depth and save the plan on GitHub without building yet' },
  build: { says: 'Build or resume an approved card in its session folder', extra: 'For the subagent the skill starts, use the task tool with the `general` agent.' },
  ship: { says: 'Finish a session after the owner says done: ship gate, fresh-eyes review when due, docs check, one commit',
    extra: 'Where a security review is due, review the branch\'s diff yourself against CLAUDE.md\'s Security rules and report what you found before the commit. For the review subagent, use the task tool with the `general` agent.' },
  ui: { says: 'Work on one ui card: a board with variants A, B, C, then the pick built in src/web' },
  setup: { says: 'Set the project up: interview the owner, fill CLAUDE.md, the config and the first docs, make the board' },
  idea: { says: 'Add an idea, bug or workflow wish to the board as a Backlog card' },
  docs: { says: 'Small edit to the hand-written docs, never code, no commit' },
  check: { says: 'Run the gate and explain what failed, read-only', readOnly: true },
  debug: { says: 'Find what goes wrong from what you saw: the reference, the log lines, a failing test, then the fix' },
};

export const DEFAULTS = {
  model: '',
  planModel: '',
  cheapModel: '',
  smallModel: '',
  exploreModel: '',
};

/** Derives OpenCode model defaults from `workflow/config/models.json` (`routing`) using explicit `provider/model` OpenCode pins only. */
export function modelsFromRouting(routing) {
  if (!routing?.models) return {};
  const eff = effectiveConfig(routing);
  if (!eff?.assignments) return {};
  const idOf = (...tasks) => {
    for (const t of tasks) {
      const role = eff.assignments[t];
      const entry = role && eff.models[role];
      if (entry?.opencode) return entry.opencode;
    }
    return '';
  };
  const model = idOf('build', 'work');
  const planModel = idOf('arch', 'review', 'spec');
  const cheapModel = idOf('next', 'check', 'idea');
  return {
    ...(model ? { model } : {}),
    ...(planModel ? { planModel } : {}),
    ...(cheapModel ? { cheapModel, smallModel: cheapModel, exploreModel: cheapModel } : {}),
  };
}

/** The front matter of a SKILL.md: name, description, model (and optional neutral tier: plan|build|fast). */
export function frontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(String(text ?? ''));
  const out = { name: '', description: '', model: '' };
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^(name|description|model|tier):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].trim();
  }
  return out;
}

// The first clause of a description, for a skill the kit does not know: up to the first " (", ":" or ". ", at most 100 characters.
function shortSays(description) {
  const cut = description.split(/ \(|: |\. /)[0].trim();
  return cut.length > 100 ? cut.slice(0, 97).trimEnd() + '...' : cut;
}

/** The text of .opencode/commands/<name>.md for one skill. `cfg` is the config's harness.opencode block (models). */
export function commandFile(name, skillText, cfg = {}, rulesFile = 'CLAUDE.md') {
  const fm = frontMatter(skillText);
  const tier = skillTier(fm);
  const k = KNOWN[name] ?? {};
  const models = { ...DEFAULTS, ...cfg };
  const cheap = !cfg.commandModel && tier === 'fast';
  const readOnly = k.readOnly ?? /\bread-only\b/i.test(fm.description);
  const picked = cfg.useChatModel ? undefined : cfg.commandModel ?? (cheap ? models.cheapModel || models.model : tier === 'plan' ? models.planModel || models.model : models.model);
  const says = (k.says ?? shortSays(fm.description || name)) + (cheap && picked && /(?:^|[:/_-])free(?:$|[#:_-])/i.test(picked) ? ' (free model)' : '');
  const extra = [k.extra, readOnly ? 'Change no file.' : ''].filter(Boolean).join(' ');
  return [
    '---',
    `description: ${says}`,
    ...(readOnly ? ['agent: plan'] : cfg.useChatModel ? [] : ['agent: build']),
    ...(picked ? [`model: ${picked}`] : []),
    '---',
    '',
    // The skill registry can resolve "work" to the Codex wrapper under .agents/skills.
    name === 'work'
      ? `Read \`.claude/skills/work/SKILL.md\` directly with the read tool. Follow it step by step with ${rulesFile}'s rules. Arguments: $ARGUMENTS`
      : `Load the skill \`${name}\` with the skill tool (it is \`.claude/skills/${name}/SKILL.md\`) and follow it step by step, exactly as written, with ${rulesFile}'s rules. Arguments: $ARGUMENTS`,
    '',
    ...(cfg.useChatModel || name === 'work' ? [
      'Keep the current model for this chat. Skip the initial model lookup for this command. Follow the configured routing for delegated tasks and independent reviews.',
      '',
    ] : []),
    `Where the skill names an agent-specific tool you don't have (AskUserQuestion, a task list), do the same with what you have: ask in plain text and wait for the answer; keep the steps in your reply.${extra ? ' ' + extra : ''}`,
    '',
  ].join('\n');
}

/** OpenCode shell patterns from Claude Code's allow (or deny) list: `Bash(git status:*)` becomes `git status*`. */
export function shellPatterns(claudeSettings, kind = 'allow') {
  const allow = claudeSettings?.permissions?.[kind] ?? [];
  const out = [];
  for (const rule of allow) {
    const m = /^Bash\((.+?)(?::\*)?\)$/.exec(rule);
    const p = m && (m[1].endsWith('*') ? m[1] : m[1] + '*');
    if (p && !out.includes(p)) out.push(p);
  }
  return out;
}

/**
 * The first opencode.jsonc (written once; the owner edits it after that), in OpenCode 2's format: a `permissions` list of
 * { action, resource, effect } rules (the last match wins) and `agents` (OpenCode 1 used `permission`, `bash`, `agent`; the
 * two must not be mixed, and OpenCode 1 refuses a file with `permissions`). Interactive commands can inherit the chat model independently of the models
 * for delegation and session titles; shell commands ask except those Claude Code may run without asking; `private` paths (.env, data
 * folders) can be neither read, searched nor edited, so they are never sent to a model provider.
 */
export function opencodeConfig({ project, cfg = {}, claudeSettings, private: priv = [] }) {
  const models = { ...DEFAULTS, ...cfg };
  const rule = (action, resource, effect) => ({ action, resource, effect });
  const permissions = [rule('shell', '*', 'ask')];
  for (const p of shellPatterns(claudeSettings)) permissions.push(rule('shell', p, 'allow'));
  // Claude Code's deny rules (skipping the push guard, a force push) come after the allows: the last match wins
  for (const p of shellPatterns(claudeSettings, 'deny')) permissions.push(rule('shell', p, 'deny'));
  permissions.push(rule('shell', '*.env*', 'deny'));
  permissions.push(rule('read', '*.env', 'deny'), rule('read', '*.env.*', 'deny'), rule('read', '*.env.example', 'allow'));
  for (const p of priv) {
    if (/^\.env/.test(p)) continue;
    const glob = p.endsWith('/') ? `${p}*` : p;
    for (const action of ['read', 'glob', 'grep', 'edit']) permissions.push(rule(action, glob, 'deny'));
  }
  const agentModel = (m) => (m ? { model: m } : {});
  const body = {
    $schema: 'https://opencode.ai/config.json',
    ...(!cfg.useChatModel && models.model ? { model: models.model } : {}),
    ...(models.smallModel ? { small_model: models.smallModel } : {}),
    agents: {
      plan: cfg.useChatModel ? {} : agentModel(models.planModel || models.model),
      build: cfg.useChatModel ? {} : agentModel(models.model),
      general: agentModel(models.model),
      explore: agentModel(models.exploreModel || models.cheapModel || models.model),
    },
    permissions,
  };
  const head = [
    `// OpenCode for ${project}: the same flow as Claude Code (CLAUDE.md, .claude/skills; commands in .opencode/commands,`,
    '// written by `npm run harness`). Written once by the kit; edit it freely. Tab switches Plan (no edits) and Build.',
    '// OpenCode 2 format (`permissions`, `agents`, the `shell` action); OpenCode 1 refuses it.',
    '// By default commands keep your chat model. Set harness.opencode.useChatModel to false in workflow/config/project.json',
    '// and run npm run harness to generate command model pins. This file remains yours to edit.',
    '// Permissions: the last matching rule wins. Shell commands ask, except those .claude/settings.local.json allows;',
    '// .env and the private data folders are never read, so they are never sent to the model provider.',
  ].join('\n');
  const json = JSON.stringify(body, null, 2)
    // one rule per line, like a hand-written file
    .replace(/\{\n\s+"action": ("[^"]+"),\n\s+"resource": ("[^"]*"),\n\s+"effect": ("[^"]+")\n\s+\}/g, '{ "action": $1, "resource": $2, "effect": $3 }');
  return `${head}\n${json}\n`;
}

/**
 * The shell rules of .claude/settings.local.json that an opencode.jsonc written earlier lacks, put in place: { text, added, manual }.
 * New allows go right after the `*` ask rule and new denies before the first `.env` rule (or at the end of the list), so every
 * deny still comes after every allow (the last match wins). The rest of the file, its comments and the owner's own rules stay
 * as they are. A file whose shape is not the kit's gets nothing written: the missing rules come back in `manual`.
 * To drop a rule for good, take it out of .claude/settings.local.json: both lists come from there.
 */
export function addMissingRules(text, claudeSettings) {
  let json;
  try { json = JSON.parse(text.replace(/^\s*\/\/.*$/gm, '')); } catch { json = null; }
  const have = new Set((json?.permissions ?? []).map((r) => `${r.action}|${r.resource}|${r.effect}`));
  const line = (resource, effect) => `    { "action": "shell", "resource": ${JSON.stringify(resource)}, "effect": "${effect}" },`;
  const want = (effect) => shellPatterns(claudeSettings, effect === 'allow' ? 'allow' : 'deny').filter((p) => !have.has(`shell|${p}|${effect}`));
  const allows = want('allow');
  const denies = want('deny');
  const added = [...allows.map((p) => `allow ${p}`), ...denies.map((p) => `deny ${p}`)];
  if (!added.length) return { text, added: [], manual: [] };
  const lines = text.split('\n');
  const ask = lines.findIndex((l) => /"action": "shell", "resource": "\*", "effect": "ask"/.test(l));
  let denyAt = lines.findIndex((l) => /"resource": "\*\.env/.test(l));
  if (denyAt < 0) denyAt = lines.findIndex((l, i) => i > ask && /^\s*\]/.test(l));
  if (!json || ask < 0 || denyAt < 0 || denyAt <= ask) return { text, added: [], manual: added };
  const out = [...lines.slice(0, ask + 1), ...allows.map((p) => line(p, 'allow')), ...lines.slice(ask + 1, denyAt), ...denies.map((p) => line(p, 'deny')), ...lines.slice(denyAt)];
  // a rule put before the closing bracket needs the comma of the one before it, and must not leave one itself
  const fixed = out.join('\n').replace(/\}(\n\s+\{ "action")/g, '},$1').replace(/\},(\n\s*\])/g, '}$1');
  return { text: fixed, added, manual: [] };
}

/**
 * AGENTS.md, for agents that read only that file. It points at CLAUDE.md and says nothing else, so the rules live in one place.
 * Opt-in (`harness.agentsMd: true`): OpenCode reads AGENTS.md *instead of* CLAUDE.md when both exist, so with it OpenCode no
 * longer loads CLAUDE.md by itself and depends on the model following this pointer.
 */
export function agentsMd(project) {
  return [
    `# ${project}`,
    '',
    'Read `CLAUDE.md` in this folder now, before anything else, and follow it: it holds all the rules for this repo.',
    '',
  ].join('\n');
}

/**
 * GEMINI.md, for Antigravity (and Gemini agents that read it). Written once when missing: Antigravity expands @[CLAUDE.md](CLAUDE.md)
 * inline (staying under its 24 KB rule cap alongside CLAUDE.md's 20 KB budget), and the fallback line points any other reader to
 * CLAUDE.md and the folder notes. OpenCode ignores GEMINI.md, so having it never interferes with OpenCode reading CLAUDE.md.
 */
export function claudeShim(project) {
  return [
    `# ${project}`,
    '',
    '@AGENTS.md',
    '',
    'Read `AGENTS.md` in this folder now, before anything else, and follow it: it holds all the rules for this repo.',
    '',
  ].join('\n');
}

export function geminiMd(project, rulesFile = 'CLAUDE.md', routing = null) {
  const eff = routing?.models ? effectiveConfig(routing) : null;
  const pick = (...tasks) => {
    if (!eff?.assignments) return '';
    for (const t of tasks) {
      const role = eff.assignments[t];
      const e = role && eff.models[role];
      if (e) return `${e.model} (${e.effort})`;
    }
    return '';
  };
  const plan = pick('arch', 'review', 'spec');
  const build = pick('build', 'work');
  const fast = pick('next', 'check', 'idea');
  const mainChat = plan || build || fast
    ? `- **Main chat**: \`plan\` -> **${plan || 'high effort'}**; \`build\` -> **${build || 'medium effort'}**; \`fast\` -> **${fast || 'low effort'}** (from \`workflow/config/models.json\`).`
    : '- **Main chat**: `plan` -> high effort; `build` -> medium effort; `fast` -> low effort (configure exact models in `workflow/config/models.json`).';
  return [
    `# ${project}`,
    '',
    `Follow all rules in \`${rulesFile}\` (included below) and read each folder's \`CLAUDE.md\` before editing files there.`,
    '',
    '## Antigravity models and subagents',
    'For workflow commands follow workflow/config/models.json when present. If the selected model is unavailable, name the handoff.',
    'When a skill names a tier (`plan`/`build`/`fast`) or the `Task` tool, map it to Antigravity:',
    mainChat,
    '- **Subagents (`invoke_subagent`)**: `TypeName: "research"` for read-only work (reviews, code searches, `/advise` and `/arch` advisors); `TypeName: "self"` for builds that edit files. Map `Model`: `plan` -> `"pro"`, `build` -> `"inherit"`, `fast` -> `"flash"` (`"flash_lite"` for trivial lookups). Send follow-ups to the same subagent via `send_message`.',
    '',
    `@[${rulesFile}](${rulesFile})`,
    '',
  ].join('\n');
}

/**
 * .agents/skills.json (written by `npm run harness`): registers .claude/skills with Antigravity without copying any SKILL.md.
 * Relative paths in .agents/skills.json resolve against the project root (the folder containing .agents/).
 */
export const AGY_SKILLS = `${JSON.stringify({
  entries: [
    { path: '.claude/skills' },
  ],
}, null, 2)}\n`;

/**
 * Merges the kit's `.claude/skills` entry into an existing `.agents/skills.json` without dropping project-owned entries or
 * `inherits`: returns `{ text, changed, manual }`. Malformed JSON is never overwritten (`manual: true`).
 */
export function mergeAgySkills(existing) {
  if (existing == null) return { text: AGY_SKILLS, changed: true, manual: false };
  let json;
  try { json = JSON.parse(existing); } catch { return { text: existing, changed: false, manual: true }; }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { text: existing, changed: false, manual: true };
  const entries = Array.isArray(json.entries) ? json.entries : [];
  if (entries.some((e) => e && typeof e === 'object' && e.path === '.claude/skills')) return { text: existing, changed: false, manual: false };
  const next = { ...json, entries: [...entries, { path: '.claude/skills' }] };
  return { text: `${JSON.stringify(next, null, 2)}\n`, changed: true, manual: false };
}

// Antigravity ignores a hook that fails, so a failure has to say "deny" itself. sh and cmd.exe both read this line.
const OR_DENY = ` || node -e "console.log(JSON.stringify({decision:'deny',reason:'The stop point could not check this step, so it is refused. Ask the owner to run: npm run harness'}))"`;

/** The kit's own named hook block inside `.agents/hooks.json`. */
export const AGY_STOP_POINTS_HOOK = {
  PreInvocation: [
    {
      type: 'command',
      command: 'node ../workflow/scripts/stop-points.mjs --agy-prompt',
    },
  ],
  PreToolUse: [
    {
      matcher: 'run_command|manage_task',
      hooks: [
        {
          type: 'command',
          command: `node ../workflow/scripts/stop-points.mjs --agy-tool${OR_DENY}`,
        },
      ],
    },
    {
      matcher: 'edit_file|write_file|write_to_file|replace_file_content|multi_replace_file_content',
      hooks: [
        {
          type: 'command',
          command: `node ../workflow/scripts/stop-points.mjs --agy-edit${OR_DENY}`,
        },
      ],
    },
  ],
};

/**
 * .agents/hooks.json (written by `npm run harness`): holds the kit's stop points in Antigravity via the same stop-points.mjs
 * script Claude Code and OpenCode use. Antigravity runs hook commands with cwd set to the folder containing hooks.json (.agents/),
 * so the script path is relative to .agents/ (../workflow/scripts/stop-points.mjs).
 */
export const AGY_HOOKS = `${JSON.stringify({ 'stop-points': AGY_STOP_POINTS_HOOK }, null, 2)}\n`;

/**
 * Merges the kit's `stop-points` hook into an existing `.agents/hooks.json` while keeping any other project hooks intact:
 * returns `{ text, changed, manual }`. Malformed JSON is never overwritten (`manual: true`).
 */
export function mergeAgyHooks(existing) {
  if (existing == null) return { text: AGY_HOOKS, changed: true, manual: false };
  let json;
  try { json = JSON.parse(existing); } catch { return { text: existing, changed: false, manual: true }; }
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { text: existing, changed: false, manual: true };
  if (JSON.stringify(json['stop-points']) === JSON.stringify(AGY_STOP_POINTS_HOOK)) return { text: existing, changed: false, manual: false };
  const next = { ...json, 'stop-points': AGY_STOP_POINTS_HOOK };
  return { text: `${JSON.stringify(next, null, 2)}\n`, changed: true, manual: false };
}

/**
 * The OpenCode plugin that holds the stop points there too (.opencode/plugins/stop-points.js, written by `npm run harness`): the
 * owner's own messages, shell commands and edits go to workflow/scripts/stop-points.mjs, the same script and the same note as Claude
 * Code's hooks. A step it can't check is refused, and an OpenCode that passes on no messages gets no commit or push.
 */
export const OPENCODE_PLUGIN = opencodePlugin(`// Generated by npm run harness (workflow/tools/lib/harness.mjs): the kit's stop points for OpenCode. Do not edit: it is rewritten.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// beside this file, because OpenCode can be started in a folder inside the project
const SCRIPT = fileURLToPath(new URL('../../workflow/scripts/stop-points.mjs', import.meta.url));
function runStopPoint(directory, flag, payload) {
  const r = spawnSync('node', [SCRIPT, flag], { cwd: directory, input: JSON.stringify(payload), encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) throw new Error((r.stderr || r.error?.message || 'Stop point: this step could not be checked.').trim());
}
`);
