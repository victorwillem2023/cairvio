// `cairvio computer`: the stop points and skill shortcuts live once on this computer, in each agent's own folder, instead of in
// every project. The hooks run in any folder and let everything through outside a Cairvio project.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { needsWord } from '../payload/workflow/scripts/stop-shell.mjs';
import { ADAPTERS, withoutCairvioHooks } from './integrations/index.mjs';
import { createContext } from './project.mjs';
import { installThinSkills, listSkills, personalSkillFiles, THIN_MARKER } from './skills.mjs';
import { knownModuleNames } from './modules.mjs';

const PROJECT_COMMAND = 'cairvio stop-points ';
const COMPUTER_COMMAND = 'cairvio stop-points --everywhere ';

/** Each agent that reads hooks from the person's own folder: that folder, and the file in it. */
const PLACES = {
  claude: { folder: env => env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), file: 'settings.json' },
  codex: { folder: env => env.CODEX_HOME || join(homedir(), '.codex'), file: 'hooks.json' },
  opencode: { folder: env => join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'opencode'), file: 'plugins/cairvio-stop-points.js' },
};
export const COMPUTER_AGENTS = Object.keys(PLACES);

export const computerFile = (agent, env = process.env) => join(resolve(PLACES[agent].folder(env)), PLACES[agent].file);
const read = file => (existsSync(file) ? readFileSync(file, 'utf8') : null);

function expectedHooks(agent, runtimeRoot) {
  const want = ADAPTERS.get(agent).expectedHooks(runtimeRoot);
  const hooks = structuredClone(want.hooks ?? want);
  for (const group of Object.values(hooks).flat()) {
    for (const h of group.hooks) h.command = h.command.replace(PROJECT_COMMAND, COMPUTER_COMMAND);
  }
  return hooks;
}
const pluginSource = () => ADAPTERS.get('opencode').PLUGIN_SOURCE
  .replace("['stop-points', flag]", "['stop-points', '--everywhere', flag]")
  // Windows starts a .cmd only through a shell, and a hook that can't start would hold every folder; the arguments are fixed words
  .replace('    windowsHide: true,', "    windowsHide: true,\n    shell: process.platform === 'win32',");

const holds = (groups, want) => Array.isArray(groups) && groups.some(g => g?.matcher === want.matcher
  && g.hooks?.some(h => h?.type === 'command' && h.command === want.hooks[0].command && !h.async && !h.if));

function parsed(file, text) {
  let doc;
  try { doc = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw Error(`${file} is not valid JSON. Repair it first; nothing was changed.`); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error(`${file} should hold a JSON object. Repair it first; nothing was changed.`);
  return doc;
}

/** The text the agent's file should have, with everything of the person's own kept. */
function withHooks(agent, runtimeRoot, file, text) {
  if (agent === 'opencode') return pluginSource();
  const doc = text?.trim() ? parsed(file, text) : {};
  const hooks = { ...doc.hooks };
  for (const [event, groups] of Object.entries(expectedHooks(agent, runtimeRoot))) {
    for (const want of groups) if (!holds(hooks[event], want)) hooks[event] = [...(hooks[event] ?? []), want];
  }
  const next = { ...doc, hooks };
  return JSON.stringify(next) === JSON.stringify(doc) ? text : JSON.stringify(next, null, 2) + '\n';
}

/** Written beside it and then put in its place. A link stays a link, and the file keeps who may read it. */
function save(link, text) {
  const file = existsSync(link) ? realpathSync(link) : link;
  mkdirSync(dirname(file), { recursive: true });
  const next = `${file}.${process.pid}.cairvio`;
  writeFileSync(next, text, existsSync(file) ? { mode: statSync(file).mode } : {});
  renameSync(next, file);
}

/** What is wrong with the stop points on this computer, one line per agent; empty when all is in place. */
export function computerProblems(agents, runtimeRoot, env = process.env) {
  const problems = [];
  for (const agent of agents) {
    if (!PLACES[agent]) { problems.push(`${agent} reads its stop points from the project only`); continue; }
    const file = computerFile(agent, env);
    const text = read(file);
    if (text === null) { problems.push(`${agent} has no stop points on this computer (${file})`); continue; }
    if (agent === 'opencode') {
      if (text.replace(/\r\n/g, '\n') !== pluginSource()) problems.push(`the stop points of opencode were changed (${file})`);
      continue;
    }
    let doc;
    try { doc = parsed(file, text); } catch (e) { problems.push(e.message); continue; }
    if (doc.disableAllHooks) problems.push(`${agent} has all hooks switched off: take disableAllHooks out of ${file}`);
    const gone = Object.entries(expectedHooks(agent, runtimeRoot)).some(([event, groups]) => groups.some(want => !holds(doc.hooks?.[event], want)));
    if (gone) problems.push(`the stop points of ${agent} are missing or changed (${file})`);
  }
  return problems;
}

/** For a project that keeps its stop points on the computer. GitHub's machine has no agents, so there is nothing to look at there. */
export function checkComputer(agents, runtimeRoot, env = process.env) {
  if (env.CI) return 'Stop points are kept on each computer; not checked here.';
  const problems = computerProblems(agents, runtimeRoot, env);
  if (problems.length) throw Error(`${problems.join('\n  ')}\nRun: cairvio computer --agents ${agents.filter(a => PLACES[a]).join(',')}`);
  return 'Stop points on this computer match.';
}

/** Skill shortcuts Cairvio wrote where Codex used to read them; it reads ~/.agents/skills now. */
const oldCodexSkill = (name, env) => join(resolve(PLACES.codex.folder(env)), 'skills', name, 'SKILL.md');

function dropSkill(file) {
  if (!read(file)?.includes(THIN_MARKER)) return false;
  rmSync(file);
  if (file.endsWith('SKILL.md')) try { rmdirSync(dirname(file)); } catch { /* something else of the person's is in there */ }
  return true;
}

export function installOnComputer({ agents, runtimeRoot, home, skills = true, dryRun = false, env = process.env }) {
  // every file is read and worked out before the first one is written, so a broken one stops it with nothing half done
  const files = agents.map(agent => {
    const file = computerFile(agent, env);
    const text = read(file);
    return { agent, file, text, next: withHooks(agent, runtimeRoot, file, text) };
  });
  const changed = files.filter(f => f.next !== f.text);
  if (!dryRun) for (const f of changed) save(f.file, f.next);
  const shortcuts = skills ? installThinSkills({ runtimeRoot, home, agents, user: true, dryRun }) : { written: [], skipped: [] };
  if (skills && !dryRun && agents.includes('codex')) {
    for (const name of listSkills(runtimeRoot, knownModuleNames(runtimeRoot))) dropSkill(oldCodexSkill(name, env));
  }
  return { agents, files: files.map(f => f.file), changed: changed.map(f => f.file), skills: shortcuts.written.length, kept: shortcuts.skipped.map(s => s.path) };
}

export function removeFromComputer({ agents, runtimeRoot, skills = true, dryRun = false, env = process.env }) {
  const changed = [];
  for (const agent of agents) {
    const file = computerFile(agent, env);
    const text = read(file);
    if (text === null) continue;
    const next = agent === 'opencode' ? null : withoutCairvioHooks(JSON.stringify(parsed(file, text)), COMPUTER_COMMAND);
    if (next !== null && JSON.stringify(JSON.parse(next)) === JSON.stringify(parsed(file, text))) continue;
    changed.push(file);
    if (dryRun) continue;
    if (next === null) rmSync(file); else save(file, next);
  }
  const gone = !skills ? [] : personalSkillFiles(runtimeRoot, agents).filter(f => (dryRun ? read(f)?.includes(THIN_MARKER) : dropSkill(f)));
  return { agents, changed, skills: gone.length };
}

const tracks = (root, path) => {
  try { execFileSync('git', ['cat-file', '-e', `HEAD:${path}`], { cwd: root, windowsHide: true, stdio: 'ignore' }); return true; } catch { return false; }
};

/**
 * The Cairvio project a folder belongs to, or null. Found by looking for .git, not by asking git: git gives no answer inside
 * .git or in a repository of another user, and no answer may not mean "let it through". Only the repository's own cairvio.json
 * counts, so one put in a subfolder opens nothing.
 */
function projectOf(folder) {
  let root = resolve(folder);
  while (!existsSync(root) && dirname(root) !== root) root = dirname(root);
  root = realpathSync.native(root);
  while (!existsSync(join(root, '.git'))) { if (dirname(root) === root) return null; root = dirname(root); }
  if (existsSync(join(root, 'cairvio.json'))) return root;
  if (tracks(root, 'cairvio.json')) {
    throw Error(`cairvio.json was removed from ${root}, so its stop points can't be read, and agents wait here. The owner puts it back, or commits its removal themselves after cairvio eject.`);
  }
  return null;
}

/** Folders a shell command goes to: cd and pushd, git -C, --git-dir and --work-tree. As far as they are written out. */
function foldersIn(command, cwd) {
  const out = [];
  for (const m of command.matchAll(/(?:(?:^|[\s;&|(])(?:cd|pushd)(?:\s+(?:--|\/d))?\s+|\s-C\s*|\s--(?:git-dir|work-tree)[=\s]\s*)("[^"]+"|'[^']+'|[^\s;&|)]+)/gi)) {
    let to = m[1].replace(/^(["'])(.*)\1$/, '$2').replace(/^(?:~|\$HOME|\$\{HOME\})(?=[\\/]|$)/, () => homedir());
    if (process.platform === 'win32') to = to.replace(/^\/([a-z])(?=\/|$)/i, '$1:/'); // Git Bash writes C:\ as /c/
    out.push(resolve(out.at(-1) ?? cwd, to), resolve(cwd, to));
  }
  return out;
}

const PATCH_PATH = /^([ \t]*\*\*\* (?:Add File|Update File|Delete File|Move to): )(.+)$/gm;

/** A hook event from the computer's own hooks: where to judge it and its text, or null when no Cairvio project is involved. */
export function everywhereEvent(start, text = readFileSync(0, 'utf8')) {
  const input = JSON.parse(text);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Expected a hook event.');
  const cwd = typeof input.cwd === 'string' && existsSync(input.cwd) ? input.cwd : start;
  const tool = input.tool_input ?? {};
  const target = tool.file_path ?? tool.notebook_path;
  const command = typeof tool.command === 'string' ? tool.command : '';
  const patched = [...command.matchAll(PATCH_PATH)].map(m => resolve(cwd, m[2].trim()));
  const here = projectOf(cwd);
  if (here) {
    try { if (createContext(cwd).projectRoot === here) return { start: cwd, text }; } catch { /* judged from the project's own folder below */ }
  }
  // an agent that stands outside, or in an odd corner of the project, may still write in it
  const reaches = patched.length ? patched.map(dirname) : typeof target === 'string' && target ? [dirname(resolve(cwd, target))] : foldersIn(command, cwd);
  let root = here;
  for (const folder of reaches) root ??= projectOf(folder);
  if (!root) return null;
  if (!here && command && !patched.length && needsWord(command)) {
    throw Error(`Stop point: a commit or push in ${root} is made from a session in that folder, where the owner's own words are heard. This session stands in ${cwd}.`);
  }
  const moved = { ...tool };
  if (typeof target === 'string' && target) moved.file_path = resolve(cwd, target);
  if (patched.length) moved.command = command.replace(PATCH_PATH, (_, head, path) => head + resolve(cwd, path.trim()));
  return { start: root, text: JSON.stringify({ ...input, cwd: root, ...(input.tool_input ? { tool_input: moved } : {}) }) };
}

const USAGE = 'Usage: cairvio computer [--agents claude,codex,opencode] [--no-skills] [--check | --remove] [--dry-run] [--json]';

export function runComputerCli(args, context) {
  const opts = { agents: null, skills: true, check: false, remove: false, dryRun: false, json: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--agents') {
      opts.agents = [...new Set(String(args[++i] ?? '').split(',').map(s => s.trim()).filter(Boolean))];
      if (!opts.agents.length) throw Error('--agents needs at least one agent name');
      const unknown = opts.agents.find(x => !PLACES[x]);
      if (unknown) throw Error(`"${unknown}" can't have its stop points on the computer. Possible: ${COMPUTER_AGENTS.join(', ')}`);
    } else if (a === '--no-skills') opts.skills = false;
    else if (a === '--check') opts.check = true;
    else if (a === '--remove') opts.remove = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--json') opts.json = true;
    else throw Error(`Unsupported option: ${a}. ${USAGE}`);
  }
  if (opts.check && (opts.remove || opts.dryRun)) throw Error(USAGE);
  const agents = opts.agents ?? COMPUTER_AGENTS.filter(a => existsSync(PLACES[a].folder(process.env)));
  if (!agents.length) throw Error(`No agent found on this computer. Name one: cairvio computer --agents ${COMPUTER_AGENTS.join(',')}`);
  const { runtimeRoot, home } = context;
  if (opts.check) {
    const problems = computerProblems(agents, runtimeRoot);
    if (opts.json) console.log(JSON.stringify({ agents, problems }, null, 2));
    else console.log(problems.length ? problems.join('\n') : `Stop points are in place for ${agents.join(', ')}.`);
    if (problems.length) process.exitCode = 1;
    return;
  }
  const what = { agents, runtimeRoot, home, skills: opts.skills, dryRun: opts.dryRun };
  const done = opts.remove ? removeFromComputer(what) : installOnComputer(what);
  // such as hooks the person switched off themselves: theirs to switch on
  const problems = opts.remove || opts.dryRun ? [] : computerProblems(agents, runtimeRoot);
  if (problems.length) process.exitCode = 1;
  if (opts.json) return console.log(JSON.stringify({ dryRun: opts.dryRun, ...done, problems }, null, 2));
  const verb = opts.dryRun ? 'Would change' : 'Changed';
  console.log(done.changed.length ? `${verb}:\n  ${done.changed.join('\n  ')}` : 'The stop points need no change.');
  console.log(`Skill shortcuts ${opts.remove ? (opts.dryRun ? 'to remove' : 'removed') : opts.dryRun ? 'to write' : 'written'}: ${done.skills}.`);
  if (done.kept?.length) console.log(`Kept, because they are yours:\n  ${done.kept.join('\n  ')}`);
  if (!opts.remove && !opts.dryRun && agents.includes('codex')) console.log('Codex asks once to approve them: open Codex and type /hooks.');
  if (problems.length) console.error(`Not working yet:\n  ${problems.join('\n  ')}`);
}
