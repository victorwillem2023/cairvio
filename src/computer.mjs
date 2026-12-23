// `cairvio computer`: the stop points and skill shortcuts live once on this computer, in each agent's own folder, instead of in
// every project. The hooks run in any folder and let everything through outside a Cairvio project.
import { spawnSync } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, isAbsolute, join, resolve } from 'node:path';
import { ADAPTERS, withoutCairvioHooks } from './integrations/index.mjs';
import { installThinSkills, listSkills, personalSkillFiles, THIN_MARKER } from './skills.mjs';
import { knownModuleNames } from './modules.mjs';

const PROJECT_COMMAND = 'cairvio stop-points ';
const COMPUTER_COMMAND = 'cairvio stop-points --everywhere ';

/** Each agent that reads hooks from the person's own folder: that folder, the file in it, and the name they stand under if not `hooks`. */
const PLACES = {
  claude: { folder: env => env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), file: 'settings.json' },
  codex: { folder: env => env.CODEX_HOME || join(homedir(), '.codex'), file: 'hooks.json' },
  opencode: { folder: env => join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'opencode'), file: 'plugins/cairvio-stop-points.js' },
  antigravity: { folder: () => join(homedir(), '.gemini/config'), file: 'hooks.json', under: 'stop-points' },
  pi: { folder: env => (env.PI_CODING_AGENT_DIR || join(homedir(), '.pi/agent')).replace(/^~(?=[\\/]|$)/, homedir()), file: 'extensions/cairvio-stop-points.js' },
};
const under = agent => PLACES[agent].under ?? 'hooks';
export const COMPUTER_AGENTS = Object.keys(PLACES);

export const computerFile = (agent, env = process.env) => join(resolve(PLACES[agent].folder(env)), PLACES[agent].file);
const read = file => (existsSync(file) ? readFileSync(file, 'utf8') : null);

/** Antigravity's prompt hook stands there without a group around it. */
const commandsOf = group => group?.hooks ?? [group];

function expectedHooks(agent, runtimeRoot) {
  const want = ADAPTERS.get(agent).expectedHooks(runtimeRoot);
  const hooks = structuredClone(want[under(agent)] ?? want);
  for (const group of Object.values(hooks).flat()) {
    for (const h of commandsOf(group)) h.command = h.command.replace(PROJECT_COMMAND, COMPUTER_COMMAND);
  }
  return hooks;
}
/** These two load a file of code, which is Cairvio's as a whole. */
const isCode = agent => agent === 'opencode' || agent === 'pi';
const pluginSource = agent => ADAPTERS.get(agent).PLUGIN_SOURCE
  .replace("['stop-points', flag]", "['stop-points', '--everywhere', flag]");

const holds = (groups, want) => Array.isArray(groups) && groups.some(g => g?.matcher === want.matcher
  && commandsOf(g).some(h => h?.type === commandsOf(want)[0].type && h?.command === commandsOf(want)[0].command && !h.async && !h.if));

function parsed(file, text) {
  let doc;
  try { doc = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw Error(`${file} is not valid JSON. Repair it first; nothing was changed.`); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error(`${file} should hold a JSON object. Repair it first; nothing was changed.`);
  return doc;
}

/** The text the agent's file should have, with everything of the person's own kept. */
function withHooks(agent, runtimeRoot, file, text) {
  if (isCode(agent)) return pluginSource(agent);
  const doc = text?.trim() ? parsed(file, text) : {};
  const hooks = { ...doc[under(agent)] };
  for (const [event, groups] of Object.entries(expectedHooks(agent, runtimeRoot))) {
    for (const want of groups) if (!holds(hooks[event], want)) hooks[event] = [...(hooks[event] ?? []), want];
  }
  const next = { ...doc, [under(agent)]: hooks };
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
const piSettings = env => join(resolve(PLACES.pi.folder(env)), 'settings.json');
/** Pi's settings can keep an extension from loading, with a ! or a - before its name. */
function leftOut(env) {
  const at = 'extensions/cairvio-stop-points.js';
  const names = glob => new RegExp(`(?:^|/)${glob.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/[.+^${}()|[\]]/g, '\\$&').replace(/\*+\/?|\?/g, w => (w === '?' ? '[^/]' : w.startsWith('**') ? '.*' : `[^/]*${w.endsWith('/') ? '/' : ''}`))}$`, 'i').test(at);
  try { return [JSON.parse(read(piSettings(env)) ?? '{}').extensions].flat().some(e => typeof e === 'string' && /^[!-]/.test(e) && names(e.slice(1))); } catch { return false; }
}

export function computerProblems(agents, runtimeRoot, env = process.env) {
  const problems = [];
  for (const agent of agents) {
    if (!PLACES[agent]) { problems.push(`${agent} reads its stop points from the project only`); continue; }
    const file = computerFile(agent, env);
    const text = read(file);
    if (text === null) { problems.push(`${agent} has no stop points on this computer (${file})`); continue; }
    if (isCode(agent)) {
      if (text.replace(/\r\n/g, '\n') !== pluginSource(agent)) problems.push(`the stop points of ${agent} were changed (${file})`);
      if (agent === 'pi' && leftOut(env)) problems.push(`pi is told to leave its stop points out: take that line out of "extensions" in ${piSettings(env)}`);
      continue;
    }
    let doc;
    try { doc = parsed(file, text); } catch (e) { problems.push(e.message); continue; }
    if (doc.disableAllHooks) problems.push(`${agent} has all hooks switched off: take disableAllHooks out of ${file}`);
    const hooks = doc[under(agent)];
    if (hooks?.enabled === false) problems.push(`${agent} has its stop points switched off: take "enabled": false out of ${file}`);
    const gone = Object.entries(expectedHooks(agent, runtimeRoot)).some(([event, groups]) => groups.some(want => !holds(hooks?.[event], want)));
    if (gone) problems.push(`the stop points of ${agent} are missing or changed (${file})`);
  }
  return problems;
}

/**
 * Claude Code runs a hook in Git Bash on Windows, and in PowerShell when that isn't there. Windows PowerShell can't read the
 * hooks' `||`, so the stop points would do nothing. A line to say so, or null. Not a problem that stops a gate: Git Bash can stand
 * in a place this doesn't know.
 */
export function gitBashAdvice(agents, env = process.env, platform = process.platform) {
  if (platform !== 'win32' || !agents.includes('claude')) return null;
  const on = String(env.PATH ?? env.Path ?? '').split(';').filter(d => d && existsSync(join(d, 'git.exe')));
  const places = [env.CLAUDE_CODE_GIT_BASH_PATH, ...on.flatMap(d => [join(d, '../bin/bash.exe'), join(d, '../../bin/bash.exe'), join(d, '../apps/git/current/bin/bash.exe')]),
    ...[env.ProgramFiles, env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')].filter(Boolean).map(d => join(d, 'Git/bin/bash.exe'))];
  return places.some(f => f && existsSync(f)) ? null
    : 'Git Bash was not found. Without it, Claude Code\'s stop points may not work on Windows. Install Git for Windows, or set CLAUDE_CODE_GIT_BASH_PATH to its bash.exe.';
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
    const next = isCode(agent) ? null : withoutCairvioHooks(JSON.stringify(parsed(file, text)), COMPUTER_COMMAND);
    if (next !== null && JSON.stringify(JSON.parse(next)) === JSON.stringify(parsed(file, text))) continue;
    changed.push(file);
    if (dryRun) continue;
    if (next === null) rmSync(file); else save(file, next);
  }
  // some agents read their shortcuts from the same folder, so the ones of an agent that stays are kept
  const stay = COMPUTER_AGENTS.filter(a => !agents.includes(a) && read(computerFile(a, env))?.includes('stop-points'));
  const kept = new Set(personalSkillFiles(runtimeRoot, stay));
  const gone = !skills ? [] : personalSkillFiles(runtimeRoot, agents).filter(f => !kept.has(f)).filter(f => (dryRun ? read(f)?.includes(THIN_MARKER) : dropSkill(f)));
  return { agents, changed, skills: gone.length };
}

/** The agents whose stop points the person took off this computer. The program for Windows leaves those off until the person puts them back. */
const takenOffFile = home => join(home, 'stop-points-off.json');
function takenOff(home) {
  try { const list = JSON.parse(read(takenOffFile(home)) ?? '[]'); return Array.isArray(list) ? list.filter(a => PLACES[a]) : []; } catch { return []; }
}
function remember(home, agents, off) {
  const was = takenOff(home), now = [...was.filter(a => !agents.includes(a)), ...(off ? agents : [])];
  if (!now.length) rmSync(takenOffFile(home), { force: true });
  else if (now.join() !== was.join()) save(takenOffFile(home), `${JSON.stringify(now)}\n`);
}

/**
 * The `cairvio` commands on the path that answer these hooks with an error, such as an old one from npm. Whichever stands first where an
 * agent runs gets the hooks, and an error there holds every message and every step. `first`: here that one is the first.
 */
export function wrongOnPath(agents, env = process.env) {
  const windows = process.platform === 'win32';
  const path = Object.entries(env).find(([k]) => k.toUpperCase() === 'PATH')?.[1] ?? '';
  const runs = f => { try { accessSync(f, constants.X_OK); return statSync(f).isFile(); } catch { return false; } };
  const files = path.split(delimiter).map(dir => dir.replace(/^"(.*)"$/, '$1')).filter(isAbsolute).map(dir => join(dir, windows ? 'cairvio.cmd' : 'cairvio')).filter(runs);
  // about a folder without a project, where the hooks let everything through; Antigravity's has to say so
  const cwd = dirname(resolve(homedir()));
  const asks = [['--tool', { session_id: 'cairvio-computer', cwd, tool_input: { command: 'cairvio --version' } }]];
  if (agents.includes('antigravity')) asks.push(['--agy-tool', { conversationId: 'cairvio-computer', cwd, toolCall: { name: 'run_command', args: { CommandLine: 'cairvio --version' } } }]);
  const wrong = file => asks.some(([mode, event]) => {
    const r = spawnSync(`"${file}" stop-points --everywhere ${mode}`, { cwd: homedir(), env, input: JSON.stringify(event), encoding: 'utf8', windowsHide: true, shell: true, timeout: 30_000 });
    return !r.error && (r.status !== 0 || (mode === '--agy-tool' && !r.stdout.includes('"allow"')));
  });
  return [...new Set(files)].map((file, i) => ({ file, first: i === 0 })).filter(f => wrong(f.file));
}
const TAKE_AWAY = 'Take it away (npm uninstall -g cairvio, when it came from npm)';
const inTheWay = file => `Another Cairvio stands first on the path and gives an error on the stop points: ${file}. It would hold every message to your agents. ${TAKE_AWAY}, or open a new terminal if you just installed this one.`;

const USAGE = 'Usage: cairvio computer [--agents claude,codex,opencode,antigravity,pi] [--no-skills] [--check | --remove] [--dry-run] [--json]';

export function runComputerCli(args, context) {
  const opts = { agents: null, skills: true, check: false, remove: false, leaving: false, dryRun: false, json: false };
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
    // beside --remove, when the program itself goes: that says nothing about what the person wants when it comes back
    else if (a === '--leaving') opts.leaving = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--json') opts.json = true;
    else throw Error(`Unsupported option: ${a}. ${USAGE}`);
  }
  if ((opts.check && (opts.remove || opts.dryRun)) || (opts.leaving && !opts.remove)) throw Error(USAGE);
  const agents = opts.agents ?? COMPUTER_AGENTS.filter(a => existsSync(PLACES[a].folder(process.env)));
  if (!agents.length) throw Error(`No agent found on this computer. Name one: cairvio computer --agents ${COMPUTER_AGENTS.join(',')}`);
  const { runtimeRoot, home } = context;
  const wrong = opts.remove ? [] : wrongOnPath(agents);
  const first = wrong.find(f => f.first)?.file;
  for (const { file } of wrong.filter(f => !f.first)) console.error(`Note: there is another Cairvio on the path that gives an error on the stop points: ${file}. A program where that one comes first gets no message through. ${TAKE_AWAY}.`);
  if (opts.check) {
    const problems = [...(first ? [inTheWay(first)] : []), ...computerProblems(agents, runtimeRoot)];
    const advice = gitBashAdvice(agents);
    if (opts.json) console.log(JSON.stringify({ agents, problems, ...(advice ? { advice } : {}) }, null, 2));
    else console.log(problems.length ? problems.join('\n') : `Stop points are in place for ${agents.join(', ')}.`);
    if (advice && !opts.json) console.log(advice);
    if (problems.length) process.exitCode = 1;
    return;
  }
  if (first) throw Error(`${inTheWay(first)} Nothing was changed.`);
  const what = { agents, runtimeRoot, home, skills: opts.skills, dryRun: opts.dryRun };
  const done = opts.remove ? removeFromComputer(what) : installOnComputer(what);
  if (!opts.dryRun && !opts.leaving) remember(home, agents, opts.remove);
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
