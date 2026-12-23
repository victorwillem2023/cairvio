// Which board a project uses: Cairvio's own (cards kept on this computer, lib/board-own.mjs) or GitHub's. The choice belongs to
// the computer, as the cards do, so it is kept in git's common folder: every session folder of the project reads the same one,
// also a branch made before the switch. Without a choice there: `board.use` in cairvio.json, then GitHub when a repo is named.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { cmd } from './standalone.mjs';

export const USES = ['cairvio', 'github'];

const read = (file) => { try { return readFileSync(file, 'utf8').trim(); } catch { return null; } };

/** Where git keeps a project: { top, common }, the work folder it is in and git's common folder, or null outside git. Without
 *  starting git, since this is read with every command's settings: `.git` is a folder, or a file that names one (a session folder, a submodule). */
export function gitPlaces(project) {
  let top;
  try { top = realpathSync.native(project); } catch { return null; }
  while (!existsSync(join(top, '.git'))) { if (dirname(top) === top) return null; top = dirname(top); }
  let folder = join(top, '.git');
  if (!statSync(folder).isDirectory()) {
    const to = /^gitdir:\s*(.+)$/m.exec(read(folder) ?? '')?.[1]?.trim();
    if (!to) return null;
    folder = resolve(top, to);
  }
  const common = read(join(folder, 'commondir'));
  return { top, common: common ? resolve(folder, common) : folder };
}

const keyOf = (top, project) => relative(top, realpathSync.native(project)).split(sep).join('/') || '.';
// one file per project, so two projects in one repo never write over each other's choice
const fileOf = (common, relProject) => join(common, `cairvio-board-${createHash('sha256').update(relProject).digest('hex').slice(0, 12)}.json`);

/** The choice made on this computer: { use, name }, or null when none was. `name`: what the cards of the own board go by. */
export function chosenBoard(project) {
  const g = gitPlaces(project);
  if (!g) return null;
  const file = fileOf(g.common, keyOf(g.top, project));
  let c;
  try { c = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; }
  // never taken for "no choice": the next cards would go to the other board without a word
  if (!USES.includes(c?.use)) throw Error(`Which board this project uses cannot be read from ${file}. If trying again does not help, delete that file and choose again: ${cmd('board --use cairvio')} or ${cmd('board --use github')}.`);
  return { use: c.use, name: c.name ?? null };
}

/** Keeps the choice. The first `name` stays: the plans and decisions of the cards are kept under it, also when the project gets a repo later. */
export function chooseBoard(project, use, name = null) {
  if (!USES.includes(use)) throw Error(`A board is one of: ${USES.join(', ')}.`);
  const g = gitPlaces(project);
  if (!g) throw Error('This project is in no git repository, so its board cannot be chosen.');
  const file = fileOf(g.common, keyOf(g.top, project));
  const next = `${file}.${process.pid}.tmp`;
  writeFileSync(next, `${JSON.stringify({ project: keyOf(g.top, project), use, name: chosenBoard(project)?.name ?? name }, null, 2)}\n`);
  // on Windows a file that another agent is reading cannot be replaced at that moment
  for (let left = 50; ; left--) {
    try { renameSync(next, file); return; } catch (e) {
      if (!left || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) { rmSync(next, { force: true }); throw e; }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
}

/** The choice as it is now, with a way to put it back (`back`), also when there was none. */
export function keepChoice(project) {
  const g = gitPlaces(project);
  const file = g && fileOf(g.common, keyOf(g.top, project)), was = file && read(file);
  return { back: () => { if (!file) return; if (was === null) rmSync(file, { force: true }); else writeFileSync(file, `${was}\n`); } };
}

/** "local/<folder>" for a project on no server: the main folder's name, the same in every session folder. */
function localName(project) {
  const g = gitPlaces(project);
  const top = !g || keyOf(g.top, project) !== '.' ? resolve(project) : basename(g.common) === '.git' ? dirname(g.common) : g.common.replace(/\.git$/, '');
  return `local/${basename(top).replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'project'}`;
}

/** Whether a remote of the project is on github.com, read from git's own settings: a submodule's address there does not count. */
function codeOnGithub(project) {
  const g = gitPlaces(project);
  const parts = (g && read(join(g.common, 'config')) || '').split(/^(?=\s*\[)/m).filter((p) => /^\s*\[remote\s/i.test(p));
  return parts.some((p) => /^\s*url\s*=\s*"?(?:[a-z+]+:\/\/)?(?:[^/\s]+@)?(?:www\.|ssh\.)?github\.com(?::|\/)/im.test(p));
}

/**
 * { use, repo, github } for a project: `doc` is its cairvio.json, `known` a repo named for it elsewhere (a linked project).
 * `repo` is the name its cards go by, on the own board the one they started with; `github` its repo there, or null.
 * `unsure`: its code is on GitHub and nobody said where its cards are, so no card is made before someone does.
 */
export function boardFor(doc, project, known = null) {
  const github = known ?? doc?.board?.repo ?? doc?.repo ?? null;
  const chosen = chosenBoard(project);
  const said = chosen?.use ?? (USES.includes(doc?.board?.use) ? doc.board.use : null) ?? (github ? 'github' : null);
  const use = said ?? 'cairvio';
  return { use, repo: use === 'cairvio' ? chosen?.name ?? github ?? localName(project) : github, github, ...(!said && codeOnGithub(project) ? { unsure: true } : {}) };
}

/** The same for another project on this computer, by its folder; null when it has no cairvio.json. */
export function boardAt(dir, known = null) {
  const file = join(dir, 'cairvio.json');
  if (!existsSync(file)) return null;
  let doc;
  try { doc = JSON.parse(readFileSync(file, 'utf8')); } catch { return null; }
  return boardFor(doc, dir, known);
}
