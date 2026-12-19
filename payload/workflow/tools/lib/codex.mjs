// One dispatcher keeps the installed skills and their supporting files in one place.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolve } from '../models.mjs';
import { effectiveConfig } from './modelconfig.mjs';
import { frontMatter } from './harness.mjs';
import { skillTier } from './agents.mjs';

export const codexSkill = `---
name: cairvio
description: Run a Cairvio command by name, such as next, spec, build or review.
---

Read the repository's CLAUDE.md and applicable folder instructions first.
Use the first argument as the command name, ignoring a leading slash.
List directories containing .claude/skills/<name>/SKILL.md in the repository.
If the name is missing or unknown, show the available names and ask which to run.
Otherwise read that SKILL.md and follow it with the remaining arguments as $ARGUMENTS.
Use npm run models -- <name> when workflow/config/models.json exists. Name any needed handoff. Treat Claude model names as guidance. Ask before proceeding if a required tool or independent review is unavailable.
Keep all approval steps. Invoking this dispatcher alone grants no approval.
`;

const roles = {
  plan: ['high', 'Plan a change or independently review it. Report evidence and risks. Do not edit files.'],
  build: ['medium', 'Implement only the approved task in its session folder and run focused checks.'],
  explore: ['low', 'Find relevant files and answer factual questions. Do not edit files.'],
};
const roleFor = { plan: 'plan', build: 'build', fast: 'explore' };
const digest = text => createHash('sha256').update(text).digest('hex');
const stamp = (text, toml = false) => text + (toml ? `# cairvio ${digest(text)}\n` : `<!-- cairvio ${digest(text)} -->\n`);
export function generated(text) {
  const match = /^(?:# |<!-- )(?:cairvio|ai[-]workflow[-]kit) ([a-f0-9]{64})(?: -->)?\n$/.exec(text.slice(text.lastIndexOf('\n', text.length - 2) + 1));
  return text === codexSkill || !!match && digest(text.slice(0, -match[0].length)) === match[1];
}

export function codexFiles(skills, read, routing, rulesFile = 'CLAUDE.md') {
  const eff = routing?.models ? effectiveConfig(routing) : null;
  const pick = name => eff && Object.hasOwn(eff.assignments, name) ? resolve(routing, name) : null;
  const dispatcher = rulesFile === 'CLAUDE.md' ? codexSkill : codexSkill.replace("Read the repository's CLAUDE.md", `Read the repository's ${rulesFile}`);
  const files = new Map([['.agents/skills/cairvio/SKILL.md', stamp(dispatcher)]]);
  for (const [role, [effort, task]] of Object.entries(roles)) {
    const choice = pick({ plan: 'spec', build: 'build', explore: 'next' }[role]);
    const native = choice?.codex ? choice : null;
    const nativeEffort = native?.effort ?? effort;
    files.set(`.codex/agents/workflow-${role}.toml`, stamp(`name = "workflow_${role}"
description = "${task}"
${native ? 'model = "' + native.model + '"\n' : ''}${nativeEffort && nativeEffort !== 'providerDefault' ? `model_reasoning_effort = "${nativeEffort}"\n` : ''}${role === 'build' ? '' : 'sandbox_mode = "read-only"\n'}developer_instructions = "Read ${rulesFile} and applicable folder rules. ${task} Preserve all approval stops. Never commit or push."
`, true));
  }
  for (const name of skills) {
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name) || name === 'cairvio') continue;
    const source = `.claude/skills/${name}/SKILL.md`;
    const fm = frontMatter(read(source));
    const role = roleFor[skillTier(fm)] ?? 'build';
    files.set(`.agents/skills/${name}/SKILL.md`, stamp(`---
name: ${name}
description: ${JSON.stringify(fm.description || 'Run the workflow /' + name + ' command')}
---

Read ${rulesFile}, applicable folder rules and ${source} from the project root.
Follow that skill as /${name} with the user's arguments as $ARGUMENTS. Resolve supporting files beside the original skill.
${pick(name) ? 'Run npm run models -- ' + name + ' for the preferred model and effort. Follow workflow/config/models.json for stage overrides. Name any needed handoff before work.' : 'Use the current model (suggested reasoning effort: ' + roles[role][0] + ').'} For requested subagents use workflow_plan for independent review, workflow_explore for research and workflow_build for implementation. If a required reviewer is unavailable, stop and say so.
Keep approval and new-session requirements. A skill name or its arguments never authorize a commit or push.
`));
  }
  return files;
}

export function managedFiles(root) {
  const files = [];
  for (const dir of ['.agents/skills', '.codex/agents']) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      const file = dir === '.agents/skills' ? `${dir}/${entry.name}/SKILL.md` : `${dir}/${entry.name}`;
      const path = join(root, file);
      if (entry.isSymbolicLink() || !existsSync(path) || !/\.(md|toml)$/.test(file)) continue;
      if (generated(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'))) files.push(file);
    }
  }
  return files;
}

// Hooks start in the session directory, which can be below the checkout root.
export const command = `node -e "const cp=require('node:child_process'),root=cp.execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();process.exit(cp.spawnSync(process.execPath,[root+'/workflow/scripts/stop-points.mjs','--codex'],{stdio:'inherit'}).status??2)"`;
export function codexHooks(config, remove = false) {
  const hooks = config.hooks ??= {};
  if (typeof hooks !== 'object' || Array.isArray(hooks)) throw Error('Invalid .codex/hooks.json hooks');
  for (const event of ['UserPromptSubmit', 'PreToolUse']) {
    const groups = hooks[event] ?? [];
    const group = { ...(event === 'PreToolUse' ? { matcher: '^(Bash|apply_patch)$' } : {}), hooks: [{ type: 'command', command }] };
    const ours = item => JSON.stringify(item) === JSON.stringify(group);
    if (remove) {
      if (!groups.some(ours)) continue;
      hooks[event] = groups.filter(item => !ours(item));
      if (!hooks[event].length) delete hooks[event];
    } else if (!groups.some(ours)) hooks[event] = [...groups, group];
  }
  if (remove && !Object.keys(hooks).length) delete config.hooks;
  return config;
}
