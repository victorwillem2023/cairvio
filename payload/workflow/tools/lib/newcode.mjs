// New code keeps the rules, also where a check only advises: while a project is young the phase puts the checks on the shape of
// the code on `advise`, and code that was there before may stay as it is. From HELD_FROM code files on, what a change itself adds
// (a file or function past its limit, a name off the style, a copy, a circle) stops, so a project never grows its first mess.
// The owner's own line in levels.json ("size": "advise") wins. Read from git: what the files were where this change began.
import { execFileSync } from 'node:child_process';
import { deepFunctions, copiedFunctions, longFunctions } from './funclen.mjs';
import { buildGraph } from './graph.mjs';
import { namingProblems } from './naming.mjs';
import { importCycles } from './structure.mjs';

/** A first version of fewer code files than this (tests left out) is free to be rough. */
export const HELD_FROM = 10;
/** The checks this holds for: each can say which part of the code it means. */
export const HELD = ['size', 'functions', 'nesting', 'circles', 'naming', 'copies'];

const git = (args, input) => execFileSync('git', args, { encoding: 'buffer', maxBuffer: 256 << 20, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], ...(input ? { input: Buffer.from(input) } : {}) });

/** The code files of a commit or tree: path -> blob. */
function blobsAt(tree, keep) {
  const out = new Map();
  for (const row of git(['ls-tree', '-r', '-z', tree]).toString('utf8').split('\0')) {
    const m = /^100\d+ blob (\w+)\t([^]+)$/.exec(row);
    if (m && keep(m[2])) out.set(m[2], m[1]);
  }
  return out;
}

/** The texts of many blobs in one call. */
function textsOf(blobs) {
  const ids = [...new Set(blobs)], out = new Map();
  if (!ids.length) return out;
  const all = git(['cat-file', '--batch'], `${ids.join('\n')}\n`);
  let at = 0;
  for (const id of ids) {
    const end = all.indexOf(10, at), size = Number(all.toString('latin1', at, end).split(' ')[2]);
    out.set(id, all.toString('utf8', end + 1, end + 1 + size));
    at = end + size + 2;
  }
  return out;
}

/** What a file was called before this change: new path -> old path, the ones moved in it. */
function movedFrom(base, tree) {
  const rows = git(['diff', '--name-status', '-z', '-M', '--diff-filter=R', base, tree]).toString('utf8').split('\0');
  const out = new Map();
  for (let i = 0; i + 2 < rows.length; i += 3) out.set(rows[i + 2], rows[i + 1]);
  return out;
}

/**
 * The code before this change: `files` under the names they have now, `renamed` the ones that got another name (a move to another
 * folder is none). Null while the project is still in its first version. `keep`: whether the checks read a path, `counts`:
 * whether it is code of the project itself.
 */
export function codeBefore({ base, tree, keep, counts }) {
  const blobs = blobsAt(base, keep);
  if ([...blobs.keys()].filter(counts).length < HELD_FROM) return null;
  const now = new Map([...movedFrom(base, tree)].map(([to, from]) => [from, to]));
  const texts = textsOf(blobs.values());
  const last = (f) => f.split('/').pop();
  return { files: new Map([...blobs].map(([f, id]) => [now.get(f) ?? f, texts.get(id)])), renamed: new Set([...now].filter(([a, b]) => last(a) !== last(b)).map(([, b]) => b)) };
}

const nameOf = (key) => key.slice(key.lastIndexOf(':') + 1).replace(/#\d+$/, '');
/** The numbers a function may have: what it had, and for one moved to another file what the one of its name had. */
function allowedFor(now, before) {
  const byName = new Map();
  for (const [key, n] of Object.entries(before)) byName.set(nameOf(key), Math.max(byName.get(nameOf(key)) ?? 0, n));
  return Object.fromEntries(Object.entries(now).flatMap(([key, n]) => (key in before ? [[key, Math.max(n, before[key])]] : (byName.get(nameOf(key)) ?? 0) >= n ? [[key, n]] : [])));
}
/** The groups (circles, copies) that are, or are part of, one from before. */
const partOf = (now, before, split) => now.filter((line) => before.some((group) => split(line).every((x) => group.includes(x))));

/**
 * The baseline in which everything from before this change may stay, for one check: what then still fails is this change's own.
 * A big thing from before that grows stays advice too. `found`: what the check finds now; `before`: codeBefore's answer.
 */
export function heldBaseline(name, { baseline, before: { files, renamed }, found, config, matches, count, limit, aliases, isCode }) {
  const only = (globs) => new Map([...files].filter(([f]) => matches(f, globs ?? [])));
  const more = (key, extra) => ({ ...baseline, [key]: Array.isArray(extra) ? [...(baseline[key] ?? []), ...extra] : { ...baseline[key], ...extra } });
  const { include, maxLines, maxDepth } = config.functions ?? {};
  switch (name) {
    case 'size': return more('sizes', Object.fromEntries(Object.entries(found).filter(([f]) => files.has(f) && count(files.get(f), f) > limit)));
    case 'functions': return more('functions', allowedFor(found, longFunctions(only(include), maxLines)));
    case 'nesting': return more('depths', allowedFor(found, deepFunctions(only(include), maxDepth)));
    case 'naming': {
      const was = new Set(namingProblems(config.naming, [...files.keys()], files, matches).map((n) => n.key));
      const placed = (key) => /^(?:file|export)\|/.test(key);
      return more('naming', found.map((n) => n.key).filter((key) => !placed(key) || (was.has(key) && !(key.startsWith('file|') && renamed.has(key.slice(5))))));
    }
    case 'copies': {
      const was = copiedFunctions(only(config.copies.include ?? include ?? config.size.include), config.copies.minLines ?? 6);
      return more('copies', [...found.filter((l) => l.includes(' ~ ')), ...partOf(found.filter((l) => !l.includes(' ~ ')), was, (l) => l.split(' = '))]);
    }
    default: {
      const was = importCycles(buildGraph(new Map([...files].filter(([f]) => isCode(f))), [], { aliases }).imports);
      return { ...more('cycles', partOf(found.files, was, (l) => l.split(' <-> '))), ...(baseline.folderCycles ? { folderCycles: [...baseline.folderCycles, ...found.folders] } : {}) };
    }
  }
}
