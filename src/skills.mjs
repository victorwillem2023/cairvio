// Resolves skill and guide bodies directly from the pinned Cairvio runtime (never copied into projects).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { ALIASES, COMMANDS } from './commands.mjs';
import { knownModuleNames } from './modules.mjs';
import { isPluginSkill, pluginSkills, readPluginSkill } from './plugins.mjs';
import { SUPPORTED_AGENTS } from './integrations/index.mjs';

const SAFE_NAME = /^[a-z0-9][a-z0-9-]*$/i;
const SAFE_FILE = /^[a-z0-9][a-z0-9._-]*\.md$/i;
export const THIN_MARKER = '<!-- cairvio:thin-skill -->';

const KNOWN_COMMANDS = new Set([...COMMANDS.keys(), ...ALIASES.keys()]);
const TOOL_TO_VERB = new Map();
const SCRIPT_TO_VERB = new Map([['session', 'session']]);
const MODULE_SCRIPT_COMMANDS = new Map([
  ['look', 'cairvio module run ui look'],
  ['ui-loop', 'cairvio module run ui ui:loop'],
  ['shots', 'cairvio module run ui shots'],
  ['memory', 'cairvio module run ui memory'],
  ['weigh', 'cairvio module run ui weigh'],
  ['smooth', 'cairvio module run ui smooth'],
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
    .replace(/\bworkflow\/loosened-ok\.json\b/g, '.cairvio/loosened-ok.json')
    .replace(/\bworkflow\/tools\/baseline\.json\b/g, '.cairvio/baseline.json')
    .replace(/`?\bworkflow\/tools\/templates\/spec\.md\b`?/g, '`cairvio skill template spec`')
    .replace(/`?\bworkflow\/tools\/README\.md\b`?/g, '`cairvio skill guide REFERENCE`')
    .replace(/\bworkflow\/config\/models\.json\b/g, '~/.cairvio/config.json')
    .replace(/\bworkflow\/config\/[a-z0-9_-]+\.json\b/g, 'cairvio.json')
    .replace(/\bworkflow\/config\/?/g, 'cairvio.json')
    .replace(/\bworkflow\/specs\//g, '.cairvio/specs/')
    .replace(/\bworkflow\/scripts\/browser\.mjs\b/g, 'the ui module headless browser')
    .replace(/\bworkflow\/scripts\/session\.mjs\b/g, 'cairvio session')
    .replace(/\b(?:node )?workflow\/scripts\/stop-points\.mjs\b/g, 'cairvio stop-points')
    .replace(/\bworkflow\/tools\/lib\/focus\.mjs\b/g, 'the gate focus helper')
    .replace(/\bworkflow\/tools\/lib\/quiet-reporter\.mjs\b/g, 'the quiet test reporter')
    .replace(/\bworkflow\/tools\/([a-z0-9_-]+)\.mjs\b/g, (_, name) =>
      TOOL_TO_VERB.has(name) ? `cairvio ${TOOL_TO_VERB.get(name)}` : `Cairvio's ${name}.mjs`
    )
    .replace(/\bworkflow\/scripts\/([a-z0-9_-]+)\.mjs\b/g, (_, name) =>
      SCRIPT_TO_VERB.has(name) ? `cairvio ${SCRIPT_TO_VERB.get(name)}` : MODULE_SCRIPT_COMMANDS.get(name) ?? `Cairvio's ${name}.mjs`
    )
    .replace(/\bworkflow\/tools\/(?:lib\/)?(?=[a-z0-9_-]+\.)/g, "Cairvio's ")
    .replace(/\bworkflow\/(?:tools|scripts|tests)\b\/?/g, "Cairvio's own tools")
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

function walkMarkdownFiles(dir, relPrefix = '') {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, e.name);
    const rel = relPrefix ? `${relPrefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walkMarkdownFiles(full, rel));
    else if (e.isFile() && e.name.endsWith('.md')) out.push({ name: e.name.slice(0, -3), file: full, rel });
  }
  return out;
}

function guideSources(runtimeRoot, modules = []) {
  const entries = [];
  const add = (dir, template, prefix) => {
    for (const item of walkMarkdownFiles(dir)) {
      if (template && item.name.toUpperCase() === 'README') continue;
      entries.push({ ...item, template, label: `${prefix}/${item.rel}` });
    }
  };
  add(guidesDir(runtimeRoot), false, 'payload/workflow/guides');
  // the tools' own reference, which the skills, guides and messages name by its sections
  const reference = join(runtimeRoot, 'payload/workflow/tools/README.md');
  if (existsSync(reference)) entries.push({ name: 'REFERENCE', file: reference, rel: 'README.md', template: false, label: 'payload/workflow/tools/README.md' });
  add(join(runtimeRoot, 'payload/docs'), false, 'payload/docs');
  for (const mod of modules ?? []) {
    add(join(runtimeRoot, 'modules', mod, 'payload/docs'), false, `modules/${mod}/payload/docs`);
  }
  add(join(runtimeRoot, 'starter/docs'), true, 'starter/docs');
  for (const mod of modules ?? []) {
    add(join(runtimeRoot, 'modules', mod, 'starter/docs'), true, `modules/${mod}/starter/docs`);
  }
  return entries;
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
  for (const entry of guideSources(runtimeRoot, modules)) found.add(entry.name);
  return [...found].sort();
}

export function readGuide(runtimeRoot, name, modules = []) {
  const clean = String(name ?? '').replace(/\.md$/i, '');
  if (!SAFE_NAME.test(clean)) throw Error('Invalid guide name: ' + JSON.stringify(name));
  const sources = guideSources(runtimeRoot, modules);
  const hit = sources.find(e => e.name === clean) ?? sources.find(e => e.name.toUpperCase() === clean.toUpperCase());
  if (hit) {
    const body = renderSkillText(readFileSync(hit.file, 'utf8'));
    if (hit.template) {
      return `<!-- Template (${hit.label}): copy and fill this in for your project; it is not your project's own document. -->\n\n${body}`;
    }
    return body;
  }
  throw Error(`Guide "${name}" not found in pinned Cairvio runtime.`);
}

export function readTemplate(runtimeRoot, name) {
  const clean = String(name ?? '').replace(/\.md$/i, '');
  if (!SAFE_NAME.test(clean)) throw Error('Invalid template name: ' + JSON.stringify(name));
  const file = join(runtimeRoot, 'payload/workflow/tools/templates', clean + '.md');
  if (existsSync(file)) return renderSkillText(readFileSync(file, 'utf8'));
  throw Error(`Template "${name}" not found in pinned Cairvio runtime.`);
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
    if (agent === 'claude') return join(process.env.CLAUDE_CONFIG_DIR || join(baseDir, '.claude'), 'skills', name, 'SKILL.md');
    if (agent === 'codex') return join(baseDir, '.agents/skills', name, 'SKILL.md') /* where Codex reads personal skills */;
    if (agent === 'opencode') return join(process.env.XDG_CONFIG_HOME || join(baseDir, '.config'), 'opencode/commands', `${name}.md`);
    if (agent === 'antigravity') return join(baseDir, '.agents/skills', name, 'SKILL.md');
    if (agent === 'pi') return join(baseDir, '.agents/skills', name, 'SKILL.md');
  } else {
    if (agent === 'opencode') return join(baseDir, agent, 'commands', `${name}.md`);
    return join(baseDir, agent, 'skills', name, 'SKILL.md');
  }
  throw Error(`Unsupported agent: ${agent}`);
}

/** Every place where a personal shortcut of these agents can stand. */
export function personalSkillFiles(runtimeRoot, agents) {
  const skills = listSkills(runtimeRoot, knownModuleNames(runtimeRoot));
  return [...new Set(agents.flatMap(agent => skills.map(name => targetPathForAgentSkill(homedir(), agent, name, true))))];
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

/** Where a project keeps its own steps for the skills when it has no `.claude` folder for them. */
const OWN_STEPS = '.cairvio/project/', OLD_STEPS = '.claude/project/';
/** Each file is named where it stands, so a folder that is moved halfway loses no steps. */
const withOwnSteps = (text, root) => (existsSync(join(root, OWN_STEPS))
  ? text.replace(/\.claude\/project\/([a-z0-9-]+\.md)?/g, (was, file = '') => (existsSync(join(root, OLD_STEPS, file)) && !(file && existsSync(join(root, OWN_STEPS, file))) ? was : OWN_STEPS + file))
  : text);

/** The line that points at this project's own steps for a skill; empty when it has none, so the other skills carry no word of it. */
function ownStepsLine(name, root) {
  const file = [OWN_STEPS, OLD_STEPS].map((d) => `${d}${name}.md`).find((f) => existsSync(join(root, f)));
  return file ? `\n**This project's own**: read \`${file}\` before you start: it holds this project's own steps and rules for /${name}, each saying where it goes ("after step 3", "instead of step 5", "always"). Follow it there. It never replaces the owner's yes or "done", the gate, or a sign-off; where it seems to, ask the owner.\n` : '';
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
    let mine = [];
    try { mine = pluginSkills(context); } catch (e) { console.error(`Your plugins are left out: ${e.message}`); }
    if (json) console.log(JSON.stringify([...names, ...mine.map(s => s.name)], null, 2));
    else console.log([...names, ...mine.map(s => `${s.name}  ${s.description}`)].join('\n'));
    return;
  }
  if (sub === 'show') {
    if (pos.length !== 1 || json) throw Error('Usage: cairvio skill show <name> [--file <companion.md>]');
    if (isPluginSkill(pos[0])) { process.stdout.write(readPluginSkill(pos[0], context, companion)); return; }
    const text = readSkill(context.runtimeRoot, pos[0], companion, modules);
    process.stdout.write(context.projectRoot ? withOwnSteps(text, context.projectRoot) + (companion === 'SKILL.md' ? ownStepsLine(pos[0], context.projectRoot) : '') : text);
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
  if (sub === 'template') {
    if (pos.length !== 1 || json || companion !== 'SKILL.md') throw Error('Usage: cairvio skill template <name>');
    process.stdout.write(readTemplate(context.runtimeRoot, pos[0]));
    return;
  }
  throw Error('Usage: cairvio skill <list | show <name> [--file FILE] | guides | guide <name> | template <name> | install [--agents ...] [--user | --dir DIR]>');
}
