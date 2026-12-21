// Resolves skill and guide bodies directly from the pinned Cairvio runtime (never copied into projects).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { ALIASES, COMMANDS } from './commands.mjs';
import { knownModuleNames } from './modules.mjs';
import { SUPPORTED_AGENTS } from './integrations/index.mjs';

const SAFE_NAME = /^[a-z0-9][a-z0-9-]*$/i;
const SAFE_FILE = /^[a-z0-9][a-z0-9._-]*\.md$/i;
const THIN_MARKER = '<!-- cairvio:thin-skill -->';

const KNOWN_COMMANDS = new Set([...COMMANDS.keys(), ...ALIASES.keys()]);
const TOOL_TO_VERB = new Map();
const SCRIPT_TO_VERB = new Map([['session', 'session']]);
const MODULE_SCRIPT_COMMANDS = new Map([
  ['look', 'cairvio module run ui look'],
  ['ui-loop', 'cairvio module run ui ui:loop'],
]);
for (const [verb, spec] of COMMANDS) {
  if (spec.tool) TOOL_TO_VERB.set(spec.tool, verb);
  else if (spec.script) SCRIPT_TO_VERB.set(spec.script, verb);
  else if (!spec.outsideGit && !TOOL_TO_VERB.has(verb)) TOOL_TO_VERB.set(verb, verb);
}

/** Rewrites legacy 5.x skill/guide commands and paths into standalone Cairvio 6.x CLI commands. */
export function renderSkillText(text) {
  return String(text)
    .replace(/\bnpm run ([a-z][a-z0-9:_-]*)(?: --(?=\s|[`"'),;]|$))?/g, (match, cmd) =>
      KNOWN_COMMANDS.has(cmd) ? `cairvio ${cmd}` : match
    )
    .replace(/\bnode workflow\/scripts\/([a-z0-9_-]+)\.mjs\b/g, (match, name) => {
      if (SCRIPT_TO_VERB.has(name)) return `cairvio ${SCRIPT_TO_VERB.get(name)}`;
      if (MODULE_SCRIPT_COMMANDS.has(name)) return MODULE_SCRIPT_COMMANDS.get(name);
      return match;
    })
    .replace(/\bnode workflow\/tools\/([a-z0-9_-]+)\.mjs\b/g, (match, name) =>
      TOOL_TO_VERB.has(name) ? `cairvio ${TOOL_TO_VERB.get(name)}` : match
    )
    .replace(/`session\.mjs\b/g, '`cairvio session')
    .replace(/\bworkflow\/levels\.json\b/g, '.cairvio/levels.json')
    .replace(/\bworkflow\/names\.json\b/g, '.cairvio/names.json')
    .replace(/\bworkflow\/guides\/([A-Z0-9_-]+)\.md\b/g, 'cairvio skill guide $1')
    .replace(/\.claude\/skills\/([a-z0-9-]+)\/([a-z0-9._-]+\.md)\b/gi, (_, skill, file) =>
      file.toLowerCase() === 'skill.md' ? `cairvio skill show ${skill}` : `cairvio skill show ${skill} --file ${file}`
    );
}

function skillsDir(runtimeRoot) {
  const moved = join(runtimeRoot, 'skills');
  return existsSync(moved) ? moved : join(runtimeRoot, 'payload/.claude/skills');
}

function guidesDir(runtimeRoot) {
  const moved = join(runtimeRoot, 'guides');
  return existsSync(moved) ? moved : join(runtimeRoot, 'payload/workflow/guides');
}

function moduleSkillDirs(runtimeRoot, modules = []) {
  const dirs = [];
  for (const mod of modules ?? []) {
    const d = join(runtimeRoot, 'modules', mod, 'payload/.claude/skills');
    if (existsSync(d)) dirs.push(d);
  }
  return dirs;
}

function moduleGuideDirs(runtimeRoot, modules = []) {
  const dirs = [];
  for (const mod of modules ?? []) {
    const d = join(runtimeRoot, 'modules', mod, 'payload/docs/run');
    if (existsSync(d)) dirs.push(d);
  }
  return dirs;
}

export function listSkills(runtimeRoot, modules = []) {
  const found = new Set();
  for (const dir of [skillsDir(runtimeRoot), ...moduleSkillDirs(runtimeRoot, modules)]) {
    if (!existsSync(dir)) continue;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md'))) found.add(e.name);
    }
  }
  return [...found].sort();
}

export function readSkill(runtimeRoot, name, companion = 'SKILL.md', modules = []) {
  if (!SAFE_NAME.test(name)) throw Error('Invalid skill name: ' + JSON.stringify(name));
  if (!SAFE_FILE.test(companion)) throw Error('Invalid skill file name: ' + JSON.stringify(companion));
  for (const dir of [skillsDir(runtimeRoot), ...moduleSkillDirs(runtimeRoot, modules)]) {
    const file = join(dir, name, companion);
    if (existsSync(file)) return renderSkillText(readFileSync(file, 'utf8'));
  }
  throw Error(`Skill "${name}" (${companion}) not found in pinned Cairvio runtime.`);
}

export function listGuides(runtimeRoot, modules = []) {
  const found = new Set();
  for (const dir of [guidesDir(runtimeRoot), ...moduleGuideDirs(runtimeRoot, modules)]) {
    if (!existsSync(dir)) continue;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isFile() && e.name.endsWith('.md')) found.add(e.name.slice(0, -3));
    }
  }
  return [...found].sort();
}

export function readGuide(runtimeRoot, name, modules = []) {
  const clean = String(name ?? '').replace(/\.md$/i, '');
  if (!SAFE_NAME.test(clean)) throw Error('Invalid guide name: ' + JSON.stringify(name));
  for (const dir of [guidesDir(runtimeRoot), ...moduleGuideDirs(runtimeRoot, modules)]) {
    const direct = join(dir, clean + '.md');
    const upper = join(dir, clean.toUpperCase() + '.md');
    const file = existsSync(direct) ? direct : (existsSync(upper) ? upper : null);
    if (file) return renderSkillText(readFileSync(file, 'utf8'));
  }
  throw Error(`Guide "${name}" not found in pinned Cairvio runtime.`);
}

function extractSkillDescription(text) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!fm) return '';
  const m = /^description:\s*(.+)$/m.exec(fm[1]);
  return m ? m[1].trim() : '';
}

/** Builds a thin user-level skill pointer that loads the pinned body via `cairvio skill show <name>`. */
export function buildThinSkillPointer(runtimeRoot, name, modules = []) {
  const body = readSkill(runtimeRoot, name, 'SKILL.md', modules);
  const desc = extractSkillDescription(body) || `Run the Cairvio /${name} skill for the active repository.`;
  return [
    '---',
    `name: ${name}`,
    `description: ${desc}`,
    '---',
    THIN_MARKER,
    'Load the pinned instructions for the active repository by running:',
    '',
    '```sh',
    `cairvio skill show ${name}`,
    '```',
    '',
  ].join('\n');
}

function targetPathForAgentSkill(baseDir, agent, name, userMode) {
  if (userMode) {
    if (agent === 'claude') return join(baseDir, '.claude/skills', name, 'SKILL.md');
    if (agent === 'codex') return join(baseDir, '.codex/skills', name, 'SKILL.md');
    if (agent === 'opencode') return join(baseDir, '.config/opencode/commands', `${name}.md`);
    if (agent === 'antigravity') return join(baseDir, '.agents/skills', name, 'SKILL.md');
  } else {
    if (agent === 'opencode') return join(baseDir, agent, 'commands', `${name}.md`);
    return join(baseDir, agent, 'skills', name, 'SKILL.md');
  }
  throw Error(`Unsupported agent: ${agent}`);
}

/**
 * Installs thin user-level skill pointers once per machine so slash commands work across every
 * Cairvio repository without copying skill bodies into project repositories.
 */
export function installThinSkills({ runtimeRoot, home, agents = ['claude'], user = false, dir = null, dryRun = false } = {}) {
  const cleanAgents = [...new Set(agents)].filter(Boolean);
  if (!cleanAgents.length) throw Error('Select at least one agent: ' + SUPPORTED_AGENTS.join(', '));
  for (const a of cleanAgents) {
    if (!SUPPORTED_AGENTS.includes(a)) throw Error(`Unknown agent "${a}". Supported: ${SUPPORTED_AGENTS.join(', ')}`);
  }
  const allModules = knownModuleNames(runtimeRoot);
  const skills = listSkills(runtimeRoot, allModules);
  const baseDir = user ? homedir() : resolve(dir ?? join(home, 'agent-skills'));

  const written = [];
  const skipped = [];
  for (const agent of cleanAgents) {
    for (const name of skills) {
      const dest = targetPathForAgentSkill(baseDir, agent, name, user);
      const content = buildThinSkillPointer(runtimeRoot, name, allModules);
      if (existsSync(dest)) {
        const cur = readFileSync(dest, 'utf8');
        if (!cur.includes(THIN_MARKER)) {
          skipped.push({ path: dest, reason: 'existing non-Cairvio skill preserved' });
          continue;
        }
        if (cur.replace(/\r\n/g, '\n') === content) continue;
      }
      if (!dryRun) {
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, content, 'utf8');
      }
      written.push(dest);
    }
  }
  return { dryRun, baseDir, agents: cleanAgents, skillCount: skills.length, written, skipped };
}

export function runSkillCli(args, context, project = null) {
  const modules = project?.modules ?? [];
  const [sub, ...rest] = args;
  if (sub === 'install') {
    let agents = ['claude'];
    let user = false;
    let dir = null;
    let dryRun = false;
    let json = false;
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (a === '--user') user = true;
      else if (a === '--dry-run') dryRun = true;
      else if (a === '--json') json = true;
      else if (a === '--dir') { dir = rest[++i]; if (!dir || dir.startsWith('-')) throw Error('--dir needs a directory'); }
      else if (a === '--agents') {
        const raw = rest[++i];
        if (!raw || raw.startsWith('-')) throw Error('--agents needs a comma-separated list');
        agents = raw.split(',').map(s => s.trim()).filter(Boolean);
      } else throw Error('Unsupported skill install option: ' + a);
    }
    if (user && dir) throw Error('Cannot combine --user and --dir.');
    const res = installThinSkills({ runtimeRoot: context.runtimeRoot, home: context.home, agents, user, dir, dryRun });
    if (json) console.log(JSON.stringify(res, null, 2));
    else {
      const verb = dryRun ? 'Would install' : 'Installed';
      console.log(`${verb} ${res.written.length} thin skill pointer(s) for ${res.agents.join(', ')} (${res.skillCount} skills) under ${res.baseDir}.`);
      if (res.skipped.length) console.log(`  Preserved ${res.skipped.length} existing non-Cairvio skill file(s).`);
    }
    return res;
  }
  let json = false;
  let companion = 'SKILL.md';
  const pos = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--json') json = true;
    else if (a === '--file') {
      companion = rest[++i];
      if (!companion || companion.startsWith('-')) throw Error('--file needs a markdown filename');
    } else if (a.startsWith('-')) throw Error('Unsupported skill option: ' + a);
    else pos.push(a);
  }
  if (sub === 'list') {
    if (pos.length || companion !== 'SKILL.md') throw Error('Usage: cairvio skill list [--json]');
    const names = listSkills(context.runtimeRoot, modules);
    if (json) console.log(JSON.stringify(names, null, 2));
    else console.log(names.join('\n'));
    return;
  }
  if (sub === 'show') {
    if (pos.length !== 1 || json) throw Error('Usage: cairvio skill show <name> [--file <companion.md>]');
    process.stdout.write(readSkill(context.runtimeRoot, pos[0], companion, modules));
    return;
  }
  if (sub === 'guides') {
    if (pos.length || companion !== 'SKILL.md') throw Error('Usage: cairvio skill guides [--json]');
    const names = listGuides(context.runtimeRoot, modules);
    if (json) console.log(JSON.stringify(names, null, 2));
    else console.log(names.join('\n'));
    return;
  }
  if (sub === 'guide') {
    if (pos.length !== 1 || json || companion !== 'SKILL.md') throw Error('Usage: cairvio skill guide <name>');
    process.stdout.write(readGuide(context.runtimeRoot, pos[0], modules));
    return;
  }
  throw Error('Usage: cairvio skill <list | show <name> [--file FILE] | guides | guide <name> | install [--agents ...] [--user | --dir DIR]>');
}
