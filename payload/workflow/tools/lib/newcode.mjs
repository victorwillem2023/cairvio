// New code keeps the rules, also where a check only advises: while a project is young the phase puts the checks on the shape of
// the code on `advise`, and code that was there before may stay as it is. From HELD_FROM code files on, what a change itself adds
// (a file or function past its limit, a name off the style, a copy, a circle) stops, so a project never grows its first mess.
// The owner's own line in levels.json ("size": "advise") wins. Read from git: what the files were where this change began.
import { execFileSync } from 'node:child_process';
import { copiedFunctions, copiedTests, deepFunctions, longFunctions } from './funclen.mjs';
import { buildGraph } from './graph.mjs';
import { namingProblems } from './naming.mjs';
import { byKind, measureOf } from './size.mjs';
import { importCycles } from './structure.mjs';

/** A first version of fewer code files than this (tests left out) is free to be rough. */
export const HELD_FROM = 10;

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

/** Whether the checks read a file as the project's code: in its `roots`. `ownCode`: the endings that count wherever they stand, such as a Godot script, since a game's folders come and go. */
export const inProject = (f, roots, ownCode = []) => roots.some((r) => f.startsWith(`${r}/`)) || ownCode.some((e) => f.endsWith(e));

/**
 * The code before this change: `files` under the names they have now, `renamed` the ones that got another name (a move to another
 * folder is none), `paths` every file's name, also outside the code. No `files` while the project is still in its first version. `texts`: the
 * stylesheets and pages the size check reads beside the code.
 */
export function codeBefore({ base, tree, roots, ownCode, skip, isCode, isTest, texts: read, from = HELD_FROM }) {
  const now = new Map([...movedFrom(base, tree)].map(([to, from]) => [from, to]));
  const all = blobsAt(base, (f) => !skip(f)), paths = [...all.keys()].map((f) => now.get(f) ?? f);
  const blobs = new Map([...all].filter(([f]) => inProject(f, roots, ownCode) && (isCode(f) || read.has(now.get(f) ?? f))));
  if ([...blobs.keys()].filter((f) => isCode(f) && !isTest(f)).length < from) return {};
  const texts = textsOf(blobs.values());
  const last = (f) => f.split('/').pop();
  return { paths, files: new Map([...blobs].map(([f, id]) => [now.get(f) ?? f, texts.get(id)])), renamed: new Set([...now].filter(([a, b]) => last(a) !== last(b)).map(([, b]) => b)) };
}

const nameOf = (key) => key.slice(key.lastIndexOf(':') + 1).replace(/#\d+$/, '');
/** The numbers a function may have: what it had, and for one moved to another file what the one of its name had that is gone from its old place. */
function allowedFor(now, before, grow) {
  const gone = Object.entries(before).filter(([key]) => !(key in now)).sort((a, b) => a[1] - b[1]);
  return Object.fromEntries(Object.entries(now).flatMap(([key, n]) => {
    if (key in before) return [[key, grow ? Math.max(n, before[key]) : before[key]]];
    const i = gone.findIndex(([was, most]) => nameOf(was) === nameOf(key) && most >= n);
    if (i < 0) return [];
    gone.splice(i, 1); // one that is gone makes room for one
    return [[key, n]];
  }));
}
/** The groups (circles, copies) that are, or are part of, one from before. */
const partOf = (now, before, split) => now.filter((line) => before.some((group) => split(line).every((x) => group.includes(x))));

/**
 * The baseline in which everything from before this change may stay, for one check: what then still fails is this change's own.
 * `grow`: a big thing from before may grow too, where the check only advises. `found`: what the check finds now; `before`: codeBefore's answer.
 */
export function heldBaseline(name, { baseline, before: { files, paths, renamed }, found, config, matches, count, limit, aliases, isCode, grow }) {
  const only = (globs) => new Map([...files].filter(([f]) => matches(f, globs ?? [])));
  const more = (key, extra) => ({ ...baseline, [key]: Array.isArray(extra) ? [...(baseline[key] ?? []), ...extra] : { ...baseline[key], ...extra } });
  const { include, maxLines, maxDepth } = config.functions ?? {};
  switch (name) {
    case 'size': return { ...more('sizes', Object.fromEntries(Object.entries(found).flatMap(([f, n]) => { const was = files.has(f) ? count(files.get(f), f) : 0; return was > limit ? [[f, grow ? n : was]] : []; }))), ...(grow ? { reasons: {} } : {}) };
    case 'functions': return more('functions', allowedFor(found, longFunctions(only(include), maxLines), grow));
    case 'nesting': return more('depths', allowedFor(found, deepFunctions(only(include), maxDepth), grow));
    case 'naming': {
      const was = new Set(namingProblems(config.naming, paths, files, matches).map((n) => n.key));
      const placed = (key) => /^(?:file|export)\|/.test(key);
      return more('naming', found.map((n) => n.key).filter((key) => !placed(key) || (was.has(key) && !(key.startsWith('file|') && renamed.has(key.slice(5))))));
    }
    case 'copies': {
      const min = config.copies.minLines ?? 6;
      const was = copiedFunctions(only(config.copies.include ?? include ?? config.size.include), min);
      const wasTests = config.copies.tests ? copiedTests(only(config.copies.tests), min) : [];
      return more('copies', [
        ...partOf(found.filter((l) => l.includes(' ~ ')), wasTests, (l) => l.split(' ~ ')),
        ...partOf(found.filter((l) => !l.includes(' ~ ')), was, (l) => l.split(' = ')),
      ]);
    }
    default: {
      const was = importCycles(buildGraph(new Map([...files].filter(([f]) => isCode(f))), [], { aliases }).imports);
      return { ...more('cycles', partOf(found.files, was, (l) => l.split(' <-> '))), ...(baseline.folderCycles ? { folderCycles: [...baseline.folderCycles, ...found.folders] } : {}) };
    }
  }
}

/**
 * Runs a check that failed once more with everything from before this change let through. Null: the first answer stands, because the
 * check advises and nothing new breaks it, or the project is still in its first version. `put` sets the gate's baseline.
 * `unrecorded`: what to say when no baseline holds the code from before yet. Then a check that stops lets that code be as well,
 * so a project that comes in with years of code is not stopped by it at its first check.
 */
export function holder({ found, unrecorded, ownCode, config, base, tree, advised, level, matches, isCode, isTest, texts, limit, aliases }) {
  const before = {}; // read once each, and only when one of these checks has something to say
  return (name, check, baseline, put) => {
    const old = unrecorded && level(name) === 'fail';
    if (!found[name] || !(old || advised(name))) return null;
    const was = before[old] ??= codeBefore({ base, tree: tree(), roots: config.roots, ownCode, skip: (f) => matches(f, config.skipFiles), isCode, isTest, texts, ...(old ? { from: 1 } : {}) });
    if (!was.files) return null;
    put(heldBaseline(name, { baseline, before: was, found: found[name], config, matches, count: byKind(measureOf(baseline), isCode), limit, aliases, isCode, grow: !old }));
    try {
      const r = check();
      if (r.ok) return old ? { ok: true, note: `only code from before this change breaks it, ${unrecorded}` } : null;
      return { ...r, out: `${r.out}\nThis change adds it. What was there before may stay, new code keeps the rules.` };
    } finally { put(baseline); }
  };
}
