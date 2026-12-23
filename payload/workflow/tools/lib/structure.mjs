// Checks on the shape of the code, read from the import graph (graph.mjs): files or folders that import each other in a circle,
// and source files no test reaches. Pure: the graph comes in. Both are kept by a baseline in the gate: what is there may stay, a new one fails.

import { inMode } from './standalone.mjs';

/** The import circles: each a sorted list of the files in it (a.ts imports b.ts and b.ts, directly or through others, imports a.ts). */
export function importCycles(imports) {
  // Tarjan's algorithm without recursion limits in mind: the files of one circle form one strongly connected group
  const index = new Map(), low = new Map(), stack = [], on = new Set(), out = [];
  let n = 0;
  const visit = (start) => {
    const work = [[start, 0]];
    while (work.length) {
      const frame = work[work.length - 1];
      const [v] = frame;
      if (frame[1] === 0) { index.set(v, n); low.set(v, n); n++; stack.push(v); on.add(v); }
      const next = (imports.get(v) ?? [])[frame[1]++];
      if (next !== undefined) {
        if (!index.has(next)) work.push([next, 0]);
        else if (on.has(next)) low.set(v, Math.min(low.get(v), index.get(next)));
        continue;
      }
      if (low.get(v) === index.get(v)) {
        const group = [];
        let w;
        do { w = stack.pop(); on.delete(w); group.push(w); } while (w !== v);
        if (group.length > 1) out.push(group.sort());
      }
      work.pop();
      if (work.length) { const [p] = work[work.length - 1]; low.set(p, Math.min(low.get(p), low.get(v))); }
    }
  };
  for (const v of imports.keys()) if (!index.has(v)) visit(v);
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}

/**
 * The folders that import each other in a circle though no file does (build/ imports edit/ and edit/ imports build/, each
 * through other files): each { folders, through }, the folders sorted ("src/core/build/") and one file import per step
 * ("src/core/build/a.ts -> src/core/edit/b.ts"). Two folders count when they sit side by side under one parent.
 */
export function folderCycles(imports) {
  const edges = new Map(), via = new Map();
  const circleOf = new Map(importCycles(imports).flatMap((g, n) => g.map((f) => [f, n])));
  for (const [from, tos] of imports) for (const to of tos) {
    if (circleOf.has(from) && circleOf.get(from) === circleOf.get(to)) continue; // a file circle, named by importCycles already
    const a = from.split('/'), b = to.split('/');
    let i = 0;
    while (i < a.length - 1 && i < b.length - 1 && a[i] === b[i]) i++;
    if (i >= a.length - 1 || i >= b.length - 1) continue; // one of them is a file right in the shared folder
    const fa = a.slice(0, i + 1).join('/') + '/', fb = b.slice(0, i + 1).join('/') + '/';
    if (!edges.has(fa)) edges.set(fa, []);
    if (!edges.get(fa).includes(fb)) edges.get(fa).push(fb);
    if (!via.has(fa + '\0' + fb)) via.set(fa + '\0' + fb, `${from} -> ${to}`);
  }
  return importCycles(edges).map((folders) => ({
    folders,
    through: [...via].filter(([k]) => { const [x, y] = k.split('\0'); return folders.includes(x) && folders.includes(y); }).map(([, v]) => v).sort(),
  }));
}

/** A circle's or a group's line with its parts in one order ("b <-> a" is "a <-> b"): a baseline line still matches after a move. */
// copied tests first ('a.test.ts:"x = 1" ~ b.test.ts:"x = 2"'): a test's name may hold ' = ' or ' <-> ', so each part starts at a file
export function groupKey(line) {
  const tests = / ~ (?=\S+:["'`])/;
  if (tests.test(line)) return line.split(tests).sort().join(' ~ ');
  for (const sep of [' <-> ', ' = ']) if (line.includes(sep)) return line.split(sep).sort().join(sep);
  return line;
}

/**
 * A folderCycles line after its folders moved, named the way folderCycles names it: each folder cut to the one that sits side by
 * side with the others under their shared parent ("src/domain/core/ <-> src/web/" is "src/domain/ <-> src/web/"). A line where
 * one folder holds another is left as it is.
 */
export function sideBySide(line) {
  const parts = line.split(' <-> ').map((p) => p.split('/').filter(Boolean));
  let i = 0;
  while (parts.every((p) => p.length > i + 1) && parts.every((p) => p[i] === parts[0][i])) i++;
  const named = [...new Set(parts.map((p) => p.slice(0, i + 1).join('/') + '/'))];
  return named.length < parts.length ? line : named.sort().join(' <-> ');
}

/** The source files (`isSource`) that no test file reaches through imports, sorted. */
export function untestedFiles(graph, isSource, isTest) {
  const reached = new Set();
  const todo = [...graph.imports.keys()].filter(isTest);
  while (todo.length) {
    const f = todo.pop();
    for (const to of graph.imports.get(f) ?? []) if (!reached.has(to)) { reached.add(to); todo.push(to); }
  }
  return [...graph.imports.keys()].filter((f) => isSource(f) && !isTest(f) && !reached.has(f)).sort();
}

/**
 * Diagnostic line for an untested source file.
 * Points to existing feature tests and legitimate entry-point configuration,
 * and warns against import-only filler tests. Never infers safety from a filename.
 */
export function untestedDiagnostic(file, testFiles = []) {
  const parts = String(file).replace(/\\/g, '/').split('/');
  const stem = (parts.at(-1) ?? '').replace(/\.[^.]+$/, '').toLowerCase();
  const parent = (parts.length > 1 ? parts.at(-2) : '').toLowerCase();
  const tokens = new Set([...stem.split(/[^a-z0-9]+/), parent].filter((t) => t && t.length >= 3 && !['src', 'lib', 'web', 'core', 'app', 'utils'].includes(t)));
  const nearby = [...testFiles]
    .filter((t) => {
      const low = t.toLowerCase();
      return [...tokens].some((tok) => low.includes(tok));
    })
    .sort()
    .slice(0, 3);
  const hint = nearby.length
    ? ` Existing feature tests nearby: ${nearby.join(', ')}.`
    : '';
  return inMode`${file}: no test reaches it via imports.${hint} Cover a real behaviour in a feature test, configure a legitimate entry point in "untested.ignore" (workflow/config/rules.json), or report a genuine mismatch — never add an import-only filler test.`;
}
