// Sessions in folders the kit did not make: an orchestrator (Orca) owns the worktrees, the terminals and the agents in them, and
// the kit keeps what no orchestrator does: the port, the packages, the spec, the card, one commit when the owner says done.
//   node workflow/scripts/session.mjs --adopt [--card 42]   in a worktree someone else made (an orchestrator's setup script, `git worktree add`,
//                                               `claude --worktree`): it becomes a session where it is, named after its branch: its own
//                                               PORT in .env, node_modules linked to the main folder's, the waiting spec, the card moved.
//                                               Running it twice changes nothing; in the main folder it does nothing
//   node workflow/scripts/session.mjs --release             before an orchestrator deletes the folder (its archive script): stops the session's dev
//                                               server and unlinks node_modules, so the delete never follows the link into the main folder's
//   node workflow/scripts/session.mjs --serve <topic> [--phone]  with Orca the link opens in the session's own browser tab (--phone: as the phone
//                                               "serve": { "device": "<name>" } names, an iPhone 12 without one); the card is a link on the session
//   node workflow/scripts/session.mjs --connect orca        once per project: "orchestrator": "orca" in workflow/config/sessions.json, the project added to
//                                               Orca, the sessions that exist shown there with their cards
// With "orchestrator": "orca" under "session" in workflow/config/sessions.json a new session is made by Orca (its own folder and terminal,
// seen in its sidebar and on the phone) and its state follows the card (in progress, in review). Orca that cannot be reached is one
// warning line, never a stop: the folder is then made next to the main one, as without an orchestrator. ORCA: not yet tried in a real project.
// WORKFLOW_ORCA (tests): a node script that stands in for the orca command.
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { git, gitQuiet, main, sessionCfg, worktrees, sameDir, FIRST_PORT, SESSION_ENV, usedPorts, free, warmTypecheck, bringSpec, cardOf, moveAndSay, stopServer, detachDivergedModules, locksDiffer } from './session-core.mjs';
import { unlinkModules } from './session-stop.mjs'; import { orcaRun, quoted } from '../tools/lib/orca.mjs'; import { MAIN } from '../tools/lib/branch.mjs'; import { noteSessionFolder } from '../tools/lib/sessionfiles.mjs'; import { checkClaims } from './session-claims.mjs';
import { readConfig, updateConfig } from '../tools/lib/config.mjs';
import { detectAgent } from '../tools/lib/agents.mjs';
import { readModels, resolve as resolveModel } from '../tools/models.mjs';
import { runCustomLauncher } from '../tools/lib/launcher.mjs';
import { captureSessionStart } from '../tools/lib/history-session.mjs';
import { archivePreCleanup } from '../tools/lib/history-finish.mjs';
import { inMode } from '../tools/lib/standalone.mjs';
export { detectAgent };

/** Who makes the session folders and runs the agents in them: 'orca', or '' (the kit itself, in folders next to the main one). */
export const orchestrator = () => String((sessionCfg ?? {}).orchestrator ?? '').toLowerCase() === 'orca' ? 'orca' : '';
const MARK = '# set by workflow/scripts/session.mjs for this session';

/** The folder's own PORT when the kit set it (its mark is in the .env), else undefined. */
export const keptPort = (dir) => {
  const env = join(dir, '.env');
  if (!existsSync(env)) return undefined;
  const text = readFileSync(env, 'utf8');
  return text.includes(MARK) ? /^PORT=(\d+)\s*$/m.exec(text)?.[1] : undefined;
};

/**
 * What a session puts in its folder is never part of the work: its .env, and the link node_modules ("node_modules/" in a .gitignore
 * matches a folder, not a link). Noted in git's own exclude file for this computer, so the project's .gitignore stays as it is.
 */
function keepOut(dir) {
  const missing = ['.env', 'node_modules'].filter((f) => existsSync(join(dir, f)) && !gitQuiet(dir, 'check-ignore', f));
  if (!missing.length) return;
  const file = join(resolve(dir, git(dir, 'rev-parse', '--git-common-dir')), 'info', 'exclude');
  const had = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const add = missing.filter((f) => !had.split(/\r?\n/).includes(f));
  if (!add.length) return;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${had && !had.endsWith('\n') ? '\n' : ''}${add.join('\n')}\n`);
}

/**
 * What makes a worktree a session, whoever made the folder: the main folder's packages (a link), TypeScript's notes, the waiting
 * spec, and a .env of its own (the main folder's keys, its own PORT, the "session.env" lines). A folder that has them keeps them.
 */
export async function prepare(dir, topic) {
  const had = keptPort(dir);
  let exists = true;
  try { lstatSync(join(dir, 'node_modules')); } catch { exists = false; }
  if (exists) {
    const broken = detachDivergedModules(dir, main);
    if (broken.detached) console.log(`Packages warning: ${broken.reason}`);
  } else if (existsSync(join(main, 'node_modules'))) {
    if (locksDiffer(dir, main)) console.log('Packages warning: this session\'s package-lock.json differs from main, so node_modules was not linked to main (run npm ci here for its own copy).');
    else symlinkSync(join(main, 'node_modules'), join(dir, 'node_modules'), 'junction');
  }
  warmTypecheck(dir);
  bringSpec(dir, topic);
  if (!sameDir(dirname(dir), dirname(main))) noteSessionFolder(main, dir); // for the cost report (lib/sessionfiles.mjs)
  if (had) { keepOut(dir); return Number(had); }
  const taken = usedPorts();
  let port = FIRST_PORT;
  while (taken.has(port) || !(await free(port))) port++;
  const env = join(dir, '.env');
  // the copy keeps the keys but not main's own PORT or the session.env names: a second line would be ambiguous. An .env an
  // orchestrator copied in is the main folder's too, so it is written again from there
  const own = new RegExp(`^\\s*(${['PORT', ...Object.keys(SESSION_ENV)].join('|')})\\s*=`);
  const from = existsSync(join(main, '.env')) ? join(main, '.env') : existsSync(env) ? env : null;
  writeFileSync(env, from ? readFileSync(from, 'utf8').split(/\r?\n/).filter((l) => !own.test(l)).join('\n') : '');
  const extra = Object.entries(SESSION_ENV).map(([k, v]) => `${k}=${String(v).split('{main}').join(main)}`).join('\n');
  appendFileSync(env, `\n${MARK}\nPORT=${port}\n${extra}${extra ? '\n' : ''}`);
  keepOut(dir);
  return port;
}

/** The worktree a command was run in: the orchestrator's own name for it when it gives one, else the folder git says this is. */
function hereDir() {
  const named = process.env.ORCA_WORKTREE_PATH;
  if (named && existsSync(named)) return resolve(named);
  const top = gitQuiet(process.cwd(), 'rev-parse', '--show-toplevel');
  if (!top) throw new Error('This folder is not in a git repository.');
  return resolve(top);
}

/** A worktree someone else made becomes a session where it is (see the top of this file). */
export async function adopt(card, approved = false) {
  if (card !== undefined && !/^[1-9][0-9]*(,[1-9][0-9]*)*$/.test(card)) throw new Error('--card takes the number of a board card, like --card 42 (or --card 12,14 for cards built as one).');
  const dir = hereDir();
  if (sameDir(dir, main)) { console.log('This is the main folder: nothing to adopt (a session is a worktree of its own).'); return; }
  const topic = gitQuiet(dir, 'branch', '--show-current');
  if (!topic) throw new Error(`${dir} is on no branch (a detached HEAD). Give it one first: git switch -c <topic>`);
  if (topic === MAIN) throw new Error(`${dir} has main checked out. A session has a branch of its own: git switch -c <topic>`);
  const fresh = !keptPort(dir);
  const port = await prepare(dir, topic);
  const before = cardOf(topic);
  if (card !== undefined && card !== before) {
    git(main, 'config', `branch.${topic}.card`, card);
    await moveAndSay(card, 'In progress', `Session "${topic}" started: folder ${dir}`);
  }
  if (approved) git(main, 'config', `branch.${topic}.kitApproved`, new Date().toISOString().slice(0, 10));
  const cards = card ?? before;
  try {
    captureSessionStart(main, { mainDir: main, worktreeDir: dir, topic, cards: cards ?? '', stackedOnTopic: gitQuiet(main, 'config', '--get', `branch.${topic}.kitOn`) || null, origin: 'session:adopt' });
  } catch (e) { console.log(`History warning: ${e.message}`); }
  if (fresh) await checkClaims(topic, cards, gitQuiet(main, 'config', '--get', `branch.${topic}.kitOn`) || undefined, 'adopted'); // made by the orchestrator: said, never refused
  orcaNote(dir, 'in-progress', sessionNote(cards, port));
  if (card !== undefined && card !== before) orcaCards(dir, card);
  console.log(inMode`Session "${topic}" ${fresh ? 'is ready' : 'was ready already'}.\n  folder: ${dir}\n  branch: ${topic}${cards ? `\n  card:   #${String(cards).split(',').join(', #')}` : ''}\n  port:   ${port} (only for a change with a screen: node workflow/scripts/session.mjs --serve ${topic} starts it)`);
}

/** Before the folder is deleted by someone else: nothing of the main folder's goes with it. Never a failure: a delete is not held up by it. */
export function release() {
  try {
    const dir = hereDir();
    if (sameDir(dir, main)) return;
    const topic = gitQuiet(dir, 'branch', '--show-current');
    if (topic && topic !== MAIN) {
      try { archivePreCleanup(main, { mainDir: main, worktreeDir: dir, topic, candidateCommit: gitQuiet(dir, 'rev-parse', 'HEAD') || null, origin: 'session:release' }); } catch { /* never block release */ }
    }
    stopServer(dir);
    unlinkModules(dir);
    console.log(`Session folder ${dir} is let go: its dev server is stopped and node_modules is unlinked.`);
  } catch (e) { console.log(`Release warning: ${(e.message ?? String(e)).split('\n')[0]}`); }
}

export const sessionNote = (cards, port) => [cards ? `card #${String(cards).split(',').join(', #')}` : '', port ? `port ${port}` : ''].filter(Boolean).join(' · ');

// ---- Orca (https://orca.dev): its command line, as its own guide for agents gives it (skill-guides/orca-cli.md) ----
let orcaDown = false;
let activeOverride = null; // --connect orca switches it on for its own run, before the setting is read again
const isActive = () => activeOverride ?? (orchestrator() === 'orca');
/** orca's answer as JSON, or null with the reason in `why` (not installed, not running, refused). After one failure it is not asked again. */
export function orca(args, why = {}, { extra = false } = {}) {
  if (orcaDown) return null;
  const r = orcaRun([...args, '--json']);
  if (r.error || r.status !== 0) {
    // an extra (a browser tab, a link to the card) that is refused is only left out: Orca is still asked the rest
    if (!extra || r.error) orcaDown = true;
    why.said = r.error?.code === 'ENOENT' ? 'the orca command is not found (install it from Orca\'s settings)' : (r.stderr || r.stdout || r.error?.message || 'no answer').trim().split('\n')[0];
    return null;
  }
  try { return JSON.parse(r.stdout || '{}'); } catch { return {}; }
}

/** Every object in a JSON answer, however deep (the shape of orca's answers is its own: only an id next to this project's path is read). */
export function* objectsIn(x, depth = 0) {
  if (!x || typeof x !== 'object' || depth > 8) return;
  if (!Array.isArray(x)) yield x;
  for (const v of Object.values(x)) yield* objectsIn(v, depth + 1);
}
const samePath = (a, b) => typeof a === 'string' && resolve(a).replace(/\\/g, '/').toLowerCase() === resolve(b).replace(/\\/g, '/').toLowerCase();

/** A project's id in Orca (`--repo id:<it>`), added to Orca when it is not there yet; null when Orca cannot say. */
export function orcaRepo(why = {}, repoDir = main) {
  const find = () => {
    for (const o of objectsIn(orca(['repo', 'list'], why))) if (o.id && Object.values(o).some((v) => samePath(v, repoDir))) return String(o.id);
    return null;
  };
  const id = find();
  if (id || orcaDown) return id;
  orca(['repo', 'add', '--path', repoDir], why);
  return find();
}

/** The session's state in Orca's sidebar (todo, in-progress, in-review, completed) and a short note; said nowhere when Orca is not there. */
export function orcaNote(dir, status, comment) {
  if (!isActive()) return;
  orca(['worktree', 'set', '--worktree', `path:${dir}`, '--workspace-status', status, ...(comment ? ['--comment', comment] : [])], {}, { extra: true });
}

/** The board's cards as links on the session in Orca (its sidebar opens the issue): the board's repo in workflow/config/board.json says where they are. */
export function orcaCards(dir, cards) {
  if (!isActive() || !cards) return;
  let board;
  try { board = readConfig(main).board; } catch { return; }
  if (!board?.owner || !board?.repo || board.use === 'cairvio') return;
  for (const n of String(cards).split(',').filter(Boolean)) orca(['reference', 'add', `https://github.com/${board.owner}/${board.repo}/issues/${n}`, '--worktree', `path:${dir}`], {}, { extra: true });
}

/**
 * The session's link in its own browser tab in Orca, so the owner tries it where the session is (and clicks an element there to
 * send it to the agent: Orca's Design Mode); `device`: the tab as that phone. The line to say, or '' when Orca did not open it.
 */
export function orcaOpen(dir, url, device) {
  if (!isActive() || !orca(['tab', 'create', '--url', url, '--worktree', `path:${dir}`], {}, { extra: true })) return '';
  const phone = device && orca(['set', 'device', '--name', device, '--worktree', `path:${dir}`], {}, { extra: true });
  return `  Orca:   open in the session's own browser tab${phone ? `, as ${device}` : ''} (Annotate there sends a clicked element to the agent)`;
}

/**
 * A new session's folder, made by Orca on a branch named `topic` from `from`: its path, or null (with one warning line) when Orca
 * could not, so the caller makes the folder itself. The folder is found as the one git lists that was not there before.
 */
export function orcaCreate(topic, from) {
  if (!isActive()) return null;
  const why = {};
  const warn = (said) => { console.log(inMode`Orca warning: ${said}. The folder is made next to the main one instead (Orca shows it once the project's non-Orca worktrees are shown: node workflow/scripts/session.mjs --connect orca).`); return null; };
  const repo = orcaRepo(why);
  if (orcaDown) return warn(why.said);
  const before = worktrees().map((w) => w.dir);
  const made = orca(['worktree', 'create', '--name', topic, ...(repo ? ['--repo', `id:${repo}`] : []), '--base-branch', from, '--setup', 'skip'], why);
  if (!made) return warn(why.said);
  const fresh = worktrees().find((w) => !before.some((d) => sameDir(d, w.dir)));
  if (!fresh) return warn('it made no worktree git can see');
  // the kit's names: the branch is the topic, and it starts where the local main (or the session it is built on) is now,
  // finished features that are not pushed included; a folder this new holds no work that could be lost
  if (fresh.branch !== topic) git(fresh.dir, fresh.branch ? 'branch' : 'switch', fresh.branch ? '-m' : '-c', topic);
  if (git(fresh.dir, 'rev-parse', 'HEAD') !== git(main, 'rev-parse', from)) git(fresh.dir, 'reset', '-q', '--hard', from);
  gitQuiet(fresh.dir, 'branch', '--unset-upstream');
  return fresh.dir;
}

/** Git Bash on Windows turns a word that starts with / into a path in its own folder before node sees it ("/work 864" arrives as
 *  "C:/Program Files/Git/work 864"); this gives back what was typed. root: that folder, as `cygpath -m /` names it. */
export function asTyped(text, root) {
  if (!text || !/^[A-Za-z]:\//.test(text)) return text;
  const r = (root ?? gitBashRoot())?.trim().replace(/\\/g, '/').replace(/\/?$/, '/');
  return r && text.slice(0, r.length).toLowerCase() === r.toLowerCase() ? `/${text.slice(r.length)}` : text;
}
const gitBashRoot = () => (process.platform === 'win32' && process.env.MSYSTEM ? spawnSync('cygpath', ['-m', '/'], { encoding: 'utf8' }).stdout : undefined);

/** The agent to start for a new session or scheduled run: explicit "agent" under "session", else the agent running this command,
 *  else this Orca session's own agent or Orca's default agent, else 'claude'. */
export function resolveAgent(env = process.env, why = {}) {
  const configured = String(sessionCfg.agent ?? '').trim();
  if (configured) return configured;
  const current = detectAgent(env);
  if (current) return current;
  if (isActive() && env.ORCA_AGENT_SESSION_ID) {
    const shown = orca(['agent', 'show', `orca_session_id:${env.ORCA_AGENT_SESSION_ID}`], why, { extra: true });
    const mine = [...objectsIn(shown)].find((o) => typeof o.agent === 'string' && o.agent)?.agent;
    if (mine) return mine;
  }
  if (isActive()) {
    const installed = orca(['agent', 'installed'], why, { extra: true });
    const def = [...objectsIn(installed)].find((o) => o.default === true && typeof o.id === 'string')?.id;
    if (def) return def;
  }
  return 'claude';
}

const cliCommand = (agent, prompt) => (agent.split(/\s+/)[0].toLowerCase() === 'opencode' ? `${agent} --prompt ${quoted(prompt)}` : `${agent} ${quoted(prompt)}`);
const firstLine = (s) => { const line = String(s ?? '').split(/\r?\n/)[0].trim(); return line.length > 120 ? `${line.slice(0, 117)}...` : line; };

/** The agent in the session's folder (custom `session.launcher`, else configured orchestrator, else what to run by hand). */
export function startAgent(dir, topic, prompt, { agent: wantAgent, model, effort, promptFile, repo = '' } = {}) {
  const why = {};
  const agent = wantAgent || resolveAgent(process.env, why);
  const spec = [agent, model, effort].filter(Boolean).join(' ');
  const preview = firstLine(prompt);
  const manualPrompt = promptFile ? `using prompt from ${promptFile}` : preview;
  const where = repo ? ` [${repo}]` : '';
  if (sessionCfg.launcher?.command) {
    const res = runCustomLauncher(sessionCfg.launcher, { dir, mainDir: main, prompt, agent, model, effort, topic, repo });
    if (res.started) {
      console.log(`  agent:  started via ${res.via}${where} (${spec}): ${preview}`);
      return { started: true, via: res.via, dir, agent, model, effort };
    }
    why.said = res.error;
  }
  if (/^[a-z0-9_-]+$/i.test(agent)) {
    if (isActive() && repo && !sessionCfg.launcher?.command && !sameDir(dir, main)) orcaRepo(why, dir);
    const args = ['agent', 'launch', '--agent', agent, '--worktree', `path:${dir}`, ...(model ? ['--model', model] : []), ...(model && effort ? ['--effort', effort] : []), '--prompt', prompt];
    const made = isActive() && !sessionCfg.launcher?.command ? orca(args, why) : null;
    if (made) {
      const handle = made?.result?.launch?.outcome?.handle ?? made?.result?.agentTerminalHandle ?? [...objectsIn(made)].find((o) => typeof o.handle === 'string' && o.handle)?.handle;
      console.log(`  agent:  started via ${orchestrator()}${where} (${spec})${handle ? ` [${handle}]` : ''}: ${preview}`);
      return { started: true, via: orchestrator(), dir, agent, model, effort, handle };
    }
    const manual = agent === 'antigravity' ? `Open a new Antigravity chat (${spec}) in ${dir} and run: ${manualPrompt}` : `Open a terminal in ${dir} (${spec}) and run: ${promptFile ? `${agent} (${manualPrompt})` : cliCommand(agent, preview)}`;
    console.log(`  agent:  ${why.said ? `Launcher did not start it (${why.said}). ` : ''}${manual}`);
    return { started: false, dir, agent, model, effort };
  }
  const command = cliCommand(agent, prompt);
  if (isActive() && repo && !sessionCfg.launcher?.command && !sameDir(dir, main)) orcaRepo(why, dir);
  const made = isActive() && !sessionCfg.launcher?.command ? orca(['terminal', 'create', '--worktree', `path:${dir}`, '--title', topic, '--command', command], why) : null;
  console.log(made ? `  agent:  started via ${orchestrator()}${where}, in a terminal of its own: ${cliCommand(agent, preview)}` : `  agent:  ${why.said ? `Launcher did not start it (${why.said}). ` : ''}Open a terminal in ${dir} and run: ${promptFile ? `${agent} (${manualPrompt})` : cliCommand(agent, preview)}`);
  return { started: Boolean(made), dir, agent, model, effort };
}

/** Spawns a fresh agent (optionally resolved from workflow/config/models.json by task/stage/builder/profile) in `dir` with `prompt` or `promptFile`. */
export function spawnAgent(dir, topic, { task, stage, builder, profile, agent, model, effort, prompt, promptFile } = {}) {
  if ((stage || builder || profile) && !task) throw new Error('--stage, --builder and --profile require --task <skill>.');
  const body = promptFile ? readFileSync(promptFile, 'utf8').trim() : String(prompt ?? '').trim();
  if (!body) throw new Error('--spawn needs --prompt "<text>" or --prompt-file <path>.');
  let pick = {};
  if (task) {
    const cfg = readModels(main);
    if (!cfg) throw new Error(inMode`Missing workflow/config/models.json (needed for --task).`);
    pick = resolveModel(cfg, task.replace(/^\//, ''), stage || undefined, builder || undefined, undefined, { profile: profile || undefined });
  }
  const effectiveEffort = pick.effort === 'providerDefault' ? undefined : pick.effort;
  const modelId = pick.agent === 'opencode' && pick.opencode ? pick.opencode : pick.model;
  return startAgent(dir, topic, body, { agent: agent || pick.agent, model: model || modelId, effort: effort || effectiveEffort, promptFile });
}

/** Once per project: the setting, the project in Orca with its other worktrees shown, and each session's card and port in the sidebar. */
export function connect(name) {
  if (name !== 'orca') throw new Error('--connect takes the orchestrator: --connect orca (the one the kit knows; any other tool that makes git worktrees works with --adopt in its setup script).');
  if (readConfig(main).session?.orchestrator !== 'orca') {
    const wrote = updateConfig(main, (c) => ({ ...c, session: { ...c.session, orchestrator: 'orca' } }));
    if (wrote.length) console.log(inMode`${wrote.join(', ')}: "orchestrator": "orca" under "session" (commit it with: node workflow/scripts/session.mjs --commit-notes "<subject>").`);
  }
  if (!existsSync(join(main, 'orca.yaml'))) console.log('No orca.yaml in the main folder: run the kit\'s installer again, it adds one (the setup and archive scripts Orca runs for each worktree).');
  activeOverride = true;
  const why = {};
  const repo = orcaRepo(why);
  if (!repo) throw new Error(`Orca did not answer${why.said ? `: ${why.said}` : ''}. Open Orca, install its command line from its settings, and run this again. The setting is kept: until then sessions are made next to the main folder.`);
  orca(['repo', 'set', '--repo', `id:${repo}`, '--external-worktree-visibility', 'show'], why);
  const shown = worktrees().filter((w) => !sameDir(w.dir, main) && w.branch);
  for (const w of shown) { orcaNote(w.dir, 'in-progress', sessionNote(cardOf(w.branch), keptPort(w.dir)) || w.branch); orcaCards(w.dir, cardOf(w.branch)); }
  console.log(orcaDown ? `Orca has the project, but it stopped answering: ${why.said ?? 'no answer'}.` : `Orca has the project (id ${repo}) and shows its ${shown.length} open session${shown.length === 1 ? '' : 's'}${shown.length ? `: ${shown.map((w) => w.branch).join(', ')}` : ''}. New sessions are made by Orca from now on.`);
  console.log(inMode`The weekly runs (the security report, the retro, the updates) can be Orca's too, once the project is past a prototype: npm run schedule`);
}
