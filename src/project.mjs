// The prototype reads project settings without downloading or installing anything.
import '../payload/workflow/tools/lib/nowindow.mjs'; // first, so nothing a command starts opens a terminal window on Windows
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { readLevels } from '../payload/workflow/tools/lib/levels.mjs';
import { DEFAULTS } from '../payload/workflow/tools/lib/config.mjs';
export * as js from '../payload/workflow/tools/lib/jsproject.mjs';
export { hookGuardsBranch, hookText, isCairvioHook, isSafeBranchName } from '../payload/workflow/tools/lib/protect.mjs';
export const defaultRoots = DEFAULTS.roots;
import { ENGINE_NAMES } from './engines.mjs';
import { wrongMadeWith } from './other.mjs';
import { readGitFolder } from './gitfolder.mjs';
import { PROJECT_ALLOWED_KEYS, PROJECT_COMMAND_KEYS, validateProjectSettingValue } from './project-settings.mjs';
export { PROJECT_ALLOWED_KEYS };
/** What a project can be made in. A game goes by its engine, because that decides what can be checked. */
export const LANGUAGES = ['typescript', 'python', 'go', 'rust', ...ENGINE_NAMES, 'other'];
/** Why `madeWith` doesn't fit the language of a cairvio.json, or null. Only "other" says there what it is. */
export const madeWithProblem = doc => (doc.language === 'other' ? wrongMadeWith(doc.madeWith ?? null) : doc.madeWith === undefined ? null : 'only for the language "other"');

export const runtimeRoot = dirname(import.meta.dirname);
export const version = readFileSync(join(runtimeRoot, 'VERSION'), 'utf8').trim();
const git = (cwd, ...args) => execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();

// realpathSync.native gives Git's own spelling on Windows (C:\Users\v\App for c:\users\v\app); relative() compares paths
// the way the platform does, so a differently cased --project still names the same folder.
const real = path => realpathSync.native(path);
const same = (a, b) => relative(a, b) === '';
const inside = (dir, root) => { const rel = relative(root, dir); return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel); };

export const LEGACY_MARKERS = ['workflow/record', 'workflow/config', 'workflow/config.json', 'workflow/levels.json'];

export function createContext(start = process.cwd(), { allowOutsideGit = false, allowUninitialized = false } = {}) {
  const home = resolve(process.env.CAIRVIO_HOME || join(homedir(), '.cairvio'));
  let startDir;
  try { startDir = real(start); }
  catch { throw Error('Selected directory does not exist: ' + start); }
  let worktreeRoot, gitDir;
  const known = readGitFolder(startDir); // the same answers without starting git, when the repository has the usual shape
  if (known) ({ top: worktreeRoot, gitDir } = known);
  else try {
    const [top, common] = git(startDir, 'rev-parse', '--show-toplevel', '--git-common-dir').split(/\r?\n/);
    worktreeRoot = real(top);
    gitDir = resolve(startDir, common);
  }
  catch {
    if (allowOutsideGit) {
      return { runtimeRoot, startDir, worktreeRoot: null, projectRoot: null, mainWorktreeRoot: null, home, mode: 'none' };
    }
    throw Error('Select a Git worktree with --project or run Cairvio inside one. Outside Git, only setup, new, help and --version are available.');
  }
  if (!inside(startDir, worktreeRoot)) {
    throw Error('The active Git worktree does not contain the selected directory.');
  }
  const worktrees = known?.worktrees ?? git(startDir, 'worktree', 'list', '--porcelain').split(/\r?\n/).filter(l => l.startsWith('worktree ')).map(l => l.slice('worktree '.length).trim()).filter(Boolean);
  if (!worktrees.length) throw Error('Cannot identify the main Git worktree.');
  // what git answered for this folder, so a stop point needn't start git again for the same question
  const asked = { gitDir, worktrees };
  const mainWorktreeRoot = real(worktrees[0]);
  let projectRoot = startDir;
  while (!existsSync(join(projectRoot, 'cairvio.json'))) {
    if (same(projectRoot, worktreeRoot) || dirname(projectRoot) === projectRoot) {
      const hasLegacy = LEGACY_MARKERS.some(marker => existsSync(join(worktreeRoot, marker)));
      if (hasLegacy) {
        if (allowUninitialized) {
          return { runtimeRoot, startDir, worktreeRoot, projectRoot: worktreeRoot, mainWorktreeRoot, home, mode: 'legacy' };
        }
        throw Error('Found a 5.x legacy workflow layout at ' + worktreeRoot + '. Keep using the 5.x commands. Automatic migration is unavailable.');
      }
      if (allowUninitialized) {
        return { runtimeRoot, startDir, worktreeRoot, projectRoot: worktreeRoot, mainWorktreeRoot, home, mode: 'none' };
      }
      throw Error('No cairvio.json in this worktree. Check your folder or preview setup with cairvio init --dry-run.');
    }
    projectRoot = dirname(projectRoot);
  }
  return { runtimeRoot, startDir, worktreeRoot, projectRoot, mainWorktreeRoot, home, mode: 'standalone', asked };
}

export const discover = start => createContext(start);

/** The names only. The whole catalog (modules.mjs) reads every file of every module, too much for each hook call. */
const moduleNames = () => readdirSync(join(runtimeRoot, 'modules'), { withFileTypes: true })
  .filter(d => d.isDirectory() && existsSync(join(runtimeRoot, 'modules', d.name, 'module.json'))).map(d => d.name);

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const requireField = (ok, key) => {
  if (!ok) throw Error('cairvio.json: invalid or unsupported ' + key);
};

export function readProject(root, { checkVersion = true } = {}) {
  for (const legacy of LEGACY_MARKERS) {
    if (existsSync(join(root, legacy))) throw Error('Mixed project layouts: cairvio.json and ' + legacy);
  }
  let doc;
  try { doc = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8')); }
  catch (error) { throw Error('cairvio.json: ' + error.message); }
  requireField(object(doc), 'project');
  for (const key of Object.keys(doc)) requireField(PROJECT_ALLOWED_KEYS.includes(key), key);
  if (doc.repo !== undefined) requireField(typeof doc.repo === 'string' && /^[a-z0-9][a-z0-9-]*\/[a-z0-9_][a-z0-9._-]*$/i.test(doc.repo), 'repo (owner/name)');
  if (doc.schemaVersion !== 1) throw Error('cairvio.json: unsupported schemaVersion ' + JSON.stringify(doc.schemaVersion) + ' (expected 1)');
  requireField(typeof doc.version === 'string' && /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(doc.version), 'version');
  if (checkVersion && doc.version !== version) throw Error('Project requires Cairvio ' + doc.version + '. This prototype provides only ' + version + '.');
  requireField(['solo', 'product', 'team', 'minimal'].includes(doc.profile), 'profile');
  requireField(LANGUAGES.includes(doc.language), 'language');
  const unsaid = madeWithProblem(doc);
  if (unsaid) requireField(false, `madeWith (${unsaid})`);
  const knownModules = new Set(moduleNames());
  requireField(
    Array.isArray(doc.modules)
      && doc.modules.every(m => typeof m === 'string' && knownModules.has(m))
      && new Set(doc.modules).size === doc.modules.length,
    'modules'
  );
  if (doc.agents !== undefined) requireField(Array.isArray(doc.agents) && doc.agents.every(a => ['claude', 'codex', 'opencode', 'antigravity', 'pi'].includes(a)), 'agents');
  if (doc.agentFiles !== undefined) requireField(['project', 'computer'].includes(doc.agentFiles), 'agentFiles (project or computer)');
  if (doc.commands !== undefined) {
    requireField(object(doc.commands), 'commands');
    for (const [k, v] of Object.entries(doc.commands)) {
      requireField(PROJECT_COMMAND_KEYS.includes(k) && typeof v === 'string' && v.trim(), 'commands.' + k);
    }
  }
  for (const [k, v] of Object.entries(doc)) {
    const err = validateProjectSettingValue(k, v);
    if (err) requireField(false, k);
  }
  const path = join(root, '.cairvio/levels.json');
  const text = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (text !== null) {
    let data;
    try { data = JSON.parse(text); } catch { throw Error('.cairvio/levels.json: invalid JSON'); }
    if (!object(data)) throw Error('.cairvio/levels.json: expected an object');
  }
  const ownChecks = (doc.checks ?? []).map(c => c?.name).filter(n => typeof n === 'string' && n);
  const levels = readLevels(text, [...DEFAULTS.checks.map(c => c.name), ...ownChecks]);
  if (levels.problems.length) throw Error(levels.problems.join(', ').replaceAll('workflow/levels.json', '.cairvio/levels.json'));
  return { ...doc, levels };
}
