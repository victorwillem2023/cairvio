// The prototype reads project settings without downloading or installing anything.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { readLevels } from '../payload/workflow/tools/lib/levels.mjs';
import { DEFAULTS } from '../payload/workflow/tools/lib/config.mjs';

export const runtimeRoot = dirname(import.meta.dirname);
export const version = readFileSync(join(runtimeRoot, 'VERSION'), 'utf8').trim();
const git = (cwd, ...args) => execFileSync('git', args, { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();

// realpathSync.native gives Git's own spelling on Windows (C:\Users\v\App for c:\users\v\app); relative() compares paths
// the way the platform does, so a differently cased --project still names the same folder.
const real = path => realpathSync.native(path);
const same = (a, b) => relative(a, b) === '';
const inside = (dir, root) => { const rel = relative(root, dir); return rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel); };

export function discover(start) {
  const dir = real(start);
  let worktreeRoot;
  try { worktreeRoot = real(git(dir, 'rev-parse', '--show-toplevel')); }
  catch { throw Error('Select a Git worktree with --project or run Cairvio inside one.'); }
  if (!inside(dir, worktreeRoot)) {
    throw Error('The active Git worktree does not contain the selected directory.');
  }
  let projectRoot = dir;
  while (!existsSync(join(projectRoot, 'cairvio.json'))) {
    if (same(projectRoot, worktreeRoot) || dirname(projectRoot) === projectRoot) {
      throw Error('No cairvio.json in this worktree. See CAIRVIO.md for the prototype configuration.');
    }
    projectRoot = dirname(projectRoot);
  }
  const first = git(dir, 'worktree', 'list', '--porcelain').split(/\r?\n/, 1)[0];
  if (!first.startsWith('worktree ')) throw Error('Cannot identify the main Git worktree.');
  const mainWorktreeRoot = real(first.slice('worktree '.length));
  return { runtimeRoot, worktreeRoot, projectRoot, mainWorktreeRoot, home: resolve(process.env.CAIRVIO_HOME || join(homedir(), '.cairvio')) };
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const requireField = (ok, key) => {
  if (!ok) throw Error('cairvio.json: invalid or unsupported ' + key);
};

export function readProject(root) {
  for (const legacy of ['workflow/record', 'workflow/config', 'workflow/config.json', 'workflow/levels.json']) {
    if (existsSync(join(root, legacy))) throw Error('Mixed project layouts: cairvio.json and ' + legacy);
  }
  let doc;
  try { doc = JSON.parse(readFileSync(join(root, 'cairvio.json'), 'utf8')); }
  catch (error) { throw Error('cairvio.json: ' + error.message); }
  requireField(object(doc), 'project');
  for (const key of Object.keys(doc)) requireField(['schemaVersion', 'version', 'profile', 'language', 'modules', 'commands', 'agents', 'repo'].includes(key), key);
  if (doc.repo !== undefined) requireField(typeof doc.repo === 'string' && /^[a-z0-9][a-z0-9-]*\/[a-z0-9_][a-z0-9._-]*$/i.test(doc.repo), 'repo (owner/name)');
  requireField(doc.schemaVersion === 1, 'schemaVersion');
  requireField(typeof doc.version === 'string' && /^(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d*)){2}$/.test(doc.version), 'version');
  if (doc.version !== version) throw Error('Project requires Cairvio ' + doc.version + '. This prototype provides only ' + version + '.');
  requireField(['solo', 'product', 'team', 'minimal'].includes(doc.profile), 'profile');
  requireField(['typescript', 'python', 'go', 'rust'].includes(doc.language), 'language');
  requireField(Array.isArray(doc.modules) && doc.modules.length === 0, 'modules (only [] in the prototype)');
  if (doc.agents !== undefined) requireField(Array.isArray(doc.agents) && doc.agents.every(a => a === 'claude'), 'agents');
  if (doc.commands !== undefined) {
    requireField(object(doc.commands), 'commands');
    for (const [k, v] of Object.entries(doc.commands)) {
      requireField(['test', 'typecheck', 'build'].includes(k) && typeof v === 'string' && v.trim(), 'commands.' + k);
    }
  }
  const path = join(root, '.cairvio/levels.json');
  const text = existsSync(path) ? readFileSync(path, 'utf8') : null;
  if (text !== null) {
    let data;
    try { data = JSON.parse(text); } catch { throw Error('.cairvio/levels.json: invalid JSON'); }
    if (!object(data)) throw Error('.cairvio/levels.json: expected an object');
  }
  const levels = readLevels(text, DEFAULTS.checks.map(c => c.name));
  if (levels.problems.length) throw Error(levels.problems.join(', ').replaceAll('workflow/levels.json', '.cairvio/levels.json'));
  return { ...doc, levels };
}
