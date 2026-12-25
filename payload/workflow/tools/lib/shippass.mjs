// What /ship's gate passed on. `gate.mjs --ship` records the tree of the folder's files (committed or not) when it passes; the
// same files are then not checked again: a second `gate:ship` on them says so and stops, and `session.mjs --finish` runs only
// the quick gate on what differs (what the rebase brought in), or nothing when nothing does. Kept in the folder's own git
// directory (a session's worktree has its own), never committed. git only.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { standalone } from './standalone.mjs';

const git = (dir, args, env = {}) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const passFile = (dir) => resolve(dir, git(dir, ['rev-parse', '--git-path', 'workflow-ship-pass']));

/** The tree of every file in `dir` as it is now, committed or not (git's ignores apply; never the node_modules link). */
export function treeOf(dir) {
  const tmp = mkdtempSync(join(tmpdir(), 'ship-pass-'));
  const env = { GIT_INDEX_FILE: join(tmp, 'index') };
  try {
    try { git(dir, ['read-tree', 'HEAD'], env); } catch { /* no commit yet: an empty index */ }
    git(dir, ['add', '-A', '--', '.'], env);
    // an older project's .gitignore says "node_modules/", which a link does not match
    git(dir, ['rm', '-q', '--cached', '--ignore-unmatch', 'node_modules'], env);
    return git(dir, ['write-tree'], env);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

/** A pass is about the files it began with (`tree`), so an edit while it ran means there is none to keep: said, and thrown. */
export function unchanged(dir, tree) {
  if (treeOf(dir) === tree) return tree;
  console.log('note: files changed while this ran, so the next run checks again');
  throw Error('changed');
}

/** Records that gate:ship passed on these files (the tree it checked; by default, the files as they are now), with the lines it said. */
export const recordShipPass = (dir, tree = treeOf(dir), said = []) => writeFileSync(passFile(dir), `${[tree, ...said].join('\n')}\n`);
const shipPass = (dir) => { const f = passFile(dir); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').map((l) => l.trimEnd()) : []; };

// how long that pass took, beside it: { seconds, tests (the tests step's seconds), files (test files picked), whole (the whole
// suite) }, which shipped.mjs --record keeps with the feature; only while the pass is the same files
const timeFile = (dir) => resolve(dir, git(dir, ['rev-parse', '--git-path', 'workflow-ship-time']));
export const recordShipTime = (dir, tree, gate) => writeFileSync(timeFile(dir), JSON.stringify({ tree, ...gate }));
/** How long the gate:ship that passed on `dir`'s files took, or null. */
export function shipTimeOf(dir) {
  try { const { tree, ...gate } = JSON.parse(readFileSync(timeFile(dir), 'utf8')); return tree && tree === shipPassOf(dir) ? gate : null; } catch { return null; }
}
/** The tree gate:ship last passed on in `dir`, or null. */
export const shipPassOf = (dir) => shipPass(dir)[0] || null;
/** What that pass said (its review: line among them), said again when gate:ship is not run again. */
export const shipPassAdvice = (dir) => shipPass(dir).slice(1).filter(Boolean);

// the plain gate's pass: the same files, the same base, the same flags and .env passed before (gate.mjs); kept beside the ship pass
const gatePassFile = (dir) => resolve(dir, git(dir, ['rev-parse', '--git-path', 'workflow-gate-pass']));
/** Records that the gate passed for `key` (the tree, the base, the flags, the .env and the specs), with the advice it said. */
export function recordGatePass(dir, key, advice = []) {
  // a quick pass (the one a finish asks for) says less than one of every test on the same files, so it doesn't take its place
  const was = gatePassOf(dir)?.split(' '), now = key.split(' '), whole = (k) => k.includes('--all') || k.includes('--ship');
  if (was && whole(was) && !whole(now) && was[0] === now[0] && was.slice(-2).join() === now.slice(-2).join()) return;
  writeFileSync(gatePassFile(dir), `${[key, ...advice].join('\n')}\n`);
}
const gatePass = (dir) => { const f = gatePassFile(dir); return existsSync(f) ? readFileSync(f, 'utf8').split('\n').map((l) => l.trimEnd()) : []; };
/** The key the gate last passed for in `dir`, or null. */
export const gatePassOf = (dir) => gatePass(dir)[0] || null;
/** The advice that pass said, said again when the gate is not run again. */
export const gatePassAdvice = (dir) => gatePass(dir).slice(1).filter(Boolean);

/**
 * Takes away what passed on these files before the checks run on them again: a run that fails, or is stopped halfway, leaves no pass behind.
 * What passed on other files stays. Gives back a function that puts it there again, for when this run passed.
 */
export function takePasses(dir, tree) {
  const held = [[passFile(dir), shipPassOf(dir)], [gatePassFile(dir), gatePassOf(dir)?.split(' ')[0]]]
    .filter(([, of]) => of && of === tree).map(([file]) => [file, readFileSync(file, 'utf8')]);
  for (const [file] of held) rmSync(file, { force: true });
  return () => { for (const [file, text] of held) writeFileSync(file, text); };
}

/** Whether `ref` names a commit or a tree in `dir`'s git (the gate's --base: --finish passes the tree gate:ship passed on). */
export function isTreeish(dir, ref) {
  try { git(dir, ['cat-file', '-e', `${ref}^{tree}`]); return true; } catch { return false; }
}

/**
 * What the gate reads that git does not track, as one hash: the .env and the specs in workflow/specs/ (ignored, read by the
 * scope and end-state checks), so a changed or newly arrived spec runs the gate again.
 */
export function untrackedInputs(dir) {
  const h = createHash('sha1').update(existsSync(join(dir, '.env')) ? readFileSync(join(dir, '.env')) : '');
  const specs = join(dir, standalone?.specDir ?? 'workflow/specs');
  // the pages the tools make there (board, change and plan pages, .html) are no input of the gate
  if (existsSync(specs)) for (const f of readdirSync(specs).sort()) { const p = join(specs, f); if (!f.endsWith('.html') && statSync(p).isFile()) h.update(`\0${f}\0`).update(readFileSync(p)); }
  return h.digest('hex');
}

/** The pages about the project that a finish writes again on top of main (`map` in the settings). Not the request rows, which are code. */
export const writtenPages = (map = {}) => [...(map.out === false ? [] : [map.out ?? 'docs/MAP.md']), 'docs/README.md', map.infraOut ?? 'docs/run/INFRA-MAP.md'];

/** Whether the pages are written by Cairvio's own script here. Any other script called "map" can make something else, and then they are somebody's own. */
export const ownMap = (dir) => mapScript(dir) && /^(?:node (?:\.\/)?workflow[\\/]tools[\\/]map\.mjs|(?:npx )?cairvio map)$/.test(String(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts.map).trim());
/** Whether this project has a script that makes its map. */
export const mapScript = (dir) => existsSync(join(dir, 'package.json')) && Boolean(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts?.map);

/** The files that differ between that tree and the folder's last commit (after --finish's squash, rebase and map). */
export const changedSince = (dir, tree) => git(dir, ['diff', '--name-only', tree, 'HEAD']).split('\n').filter(Boolean);

/** Whether the gate passed on these files. `extraBases`: other places the change was measured from. */
export function gatePassed(dir, tree, base, { extraBases = [] } = {}) {
  if (shipPassOf(dir) === tree) return true;
  if (base === undefined) return gatePassOf(dir)?.split(' ')[0] === tree;
  const recorded = gatePassOf(dir);
  const inputs = untrackedInputs(dir);
  if (recorded === [tree, base, '', inputs].join(' ')) return true;
  if (standalone && recorded) {
    const passKey = standalone.passKeyFor ? standalone.passKeyFor(dir) : (standalone.passKey ?? '');
    const bases = [...new Set([base, ...extraBases].filter(Boolean))];
    const suffix = ` ${inputs} ${passKey}`;
    if (recorded.endsWith(suffix)) {
      for (const b of bases) {
        const prefix = `${tree} ${b} `;
        if (!recorded.startsWith(prefix)) continue;
        const flagStr = recorded.slice(prefix.length, recorded.length - suffix.length);
        const tokens = flagStr.split(' ').filter(Boolean);
        // Never accept a partial gate where the phase requires a full suite before shipping.
        const needFull = standalone.levels?.ship === 'all' && standalone.config?.testPicking !== false;
        let ok = !needFull || tokens.includes('--all') || tokens.includes('--ship');
        for (let i = 0; ok && i < tokens.length; i++) {
          if (tokens[i] === '--all' || tokens[i] === '--ship') continue;
          if (tokens[i] === '--base' && tokens[i + 1] === b) { i++; continue; }
          ok = false;
        }
        if (ok) return true;
      }
    }
  }
  return false;
}
