// The project's names for the pages the owner reads (workflow/names.json): a file, a folder, a setting or a yes-or-no
// function to the words the owner reads for it, at most four, no brackets and no comma.
// A name is said like a noun, because the page puts it at the start of a sentence ("Map around the start now goes from
// 3 km to 10 km"): "Map around the start", not a caption like "Map loaded round start".
// The file is nested like the folders: a folder's own name under "name", its files and folders beside it; the settings and
// functions last, under "Settings and functions". A flat key ("src/web/a.ts") is read too, and npm run names nests it.
//   { "src": { "web": { "name": "Screens", "controller": { "warm-map.ts": "The map warmer" } } },
//     "Settings and functions": { "WARM_WAIT_MS": "Pause before loading", "isBike": "Bike rides" } }
// The builder adds the ones a hand-over asks for (picture.mjs --built lists them); they stay, so the next change reuses
// them and the owner learns one vocabulary.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { standalone } from './standalone.mjs';

export const NAMES_FILE = 'workflow/names.json';
export const namesFile = () => standalone?.namesFile ?? NAMES_FILE;
export const MAX_NAME_WORDS = 4;
/** Where a folder's own name sits, and the group the code names sit in. */
export const FOLDER_NAME = 'name', CODE_GROUP = 'Settings and functions';

/** The nested file as flat pairs [key, value]: "src/web/a.ts", a folder as "src/web", a code name as itself. A value that
 * is neither a name nor a folder is kept as it is (readNames says it). */
export function flatNames(o, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(o)) {
    const key = k.replace(/\/$/, '');
    if (!prefix && k === CODE_GROUP && v && typeof v === 'object' && !Array.isArray(v)) out.push(...Object.entries(v));
    else if (v && typeof v === 'object' && !Array.isArray(v)) out.push(...flatNames(v, prefix ? prefix + '/' + key : key));
    else out.push([prefix ? (k === FOLDER_NAME ? prefix : prefix + '/' + key) : k, v]);
  }
  return out;
}

/** What is wrong with a name, or '' when it fits: at most four words, no bracket, no comma. */
export function nameProblem(t) {
  const n = (String(t ?? '').match(/\S+/g) ?? []).length;
  if (!n) return 'is empty';
  if (n > MAX_NAME_WORDS) return 'has ' + n + ' words, at most ' + MAX_NAME_WORDS;
  if (/[()[\]{},;]/.test(t)) return 'has a bracket or a comma';
  return '';
}

/** The names file as read: { names: Map key -> name, problems: [line] }. No file: no names. A name that does not fit is
 * still used (never cut), and said. */
export function readNames(text) {
  const names = new Map(), problems = [];
  if (text == null) return { names, problems };
  let o;
  // a byte-order mark first (PowerShell 5.1 writes one) is no part of the JSON
  try { o = JSON.parse(String(text).replace(/^\u{FEFF}/u, '')); } catch (e) { problems.push(NAMES_FILE + ' is not JSON: ' + String(e.message).split('\n')[0]); return { names, problems }; }
  if (!o || typeof o !== 'object' || Array.isArray(o)) { problems.push(NAMES_FILE + ' is not { "key": "name", ... }'); return { names, problems }; }
  for (const [k, v] of flatNames(o)) {
    if (typeof v !== 'string') { problems.push('"' + k + '": its name is not text'); continue; }
    const p = nameProblem(v);
    if (p) problems.push('"' + k + '": "' + v + '" ' + p);
    // an empty name is no name: the fallbacks stay, and the hand-over asks again
    if (v.trim()) names.set(k, v.trim());
  }
  return { names, problems };
}

/** A text that may stand as a name: itself when it fits, else ''. */
export const asName = (t) => (t && !nameProblem(t) ? t : '');

/** What the app has no name for yet (npm run names): each part (its folder, as partOf gives it), each folder inside a part
 * and each file of the app without a name, parts first, then folders, then files, each with a hint for the one who names it:
 * the first sentence of its opening comment (a folder's: its index file's), or ''.
 * files: the app's code files; names: the names file as read; partOf: a file's part; hint(file): its opening words. */
export function unnamed({ files, names, partOf, hint = () => '' }) {
  const has = (k) => names.has(k) || names.has(k + '/');
  const parts = [...new Set(files.map(partOf))].filter((p) => !has(p)).sort();
  const folders = new Set();
  for (const f of files) {
    const part = partOf(f), segs = f.split('/');
    for (let i = segs.length - 1; i > 0; i--) { const d = segs.slice(0, i).join('/'); if (d.length <= part.length || part === '.') break; folders.add(d); }
  }
  const index = (d) => files.find((f) => f.startsWith(d + '/index.') && !f.slice(d.length + 1).includes('/'));
  const own = files.filter((f) => !names.has(f)).sort();
  return [...parts.map((key) => ({ key, kind: 'part', hint: '' })),
    ...[...folders].filter((d) => !has(d)).sort().map((key) => ({ key, kind: 'folder', hint: index(key) ? hint(index(key)) : '' })),
    ...own.map((key) => ({ key, kind: 'file', hint: hint(key) }))];
}

/** The names file's text kept in order and nested like the folders, so a person reads it folder by folder: in each folder
 * its own name first, then its files, then its folders, A to Z; then the code names (settings, functions), A to Z, under
 * "Settings and functions". obj: the names flat (flatNames); isPath(key): a file or folder, not a code name. */
export function sortedNamesText(obj, isPath) {
  const tree = {}, code = {};
  const isFolder = (segs) => !/\.[^./]+$/.test(segs.at(-1));
  // a key that turns out to hold names under it (a folder with a dot in its name) keeps its own name under "name"
  const folder = (segs) => { let n = tree; for (const x of segs) n = typeof n[x] === 'object' ? n[x] : (n[x] = n[x] === undefined ? {} : { [FOLDER_NAME]: n[x] }); return n; };
  for (const [k, v] of Object.entries(obj)) {
    if (!isPath(k)) { code[k] = v; continue; }
    const segs = k.replace(/\/$/, '').split('/'), up = folder(segs.slice(0, -1)), last = segs.at(-1);
    if (isFolder(segs) || typeof up[last] === 'object') folder(segs)[FOLDER_NAME] = v; else up[last] = v;
  }
  const az = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const order = (n, top) => {
    const ks = Object.keys(n), own = top ? [] : ks.filter((k) => k === FOLDER_NAME && typeof n[k] === 'string');
    const files = ks.filter((k) => typeof n[k] === 'string' && !own.includes(k)).sort(az), dirs = ks.filter((k) => typeof n[k] !== 'string').sort(az);
    return Object.fromEntries([...own, ...files, ...dirs].map((k) => [k, typeof n[k] === 'string' ? n[k] : order(n[k], false)]));
  };
  const out = order(tree, true);
  const names = Object.keys(code).sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || az(a, b));
  if (names.length) out[CODE_GROUP] = Object.fromEntries(names.map((k) => [k, code[k]]));
  return JSON.stringify(out, null, 2) + '\n';
}

/** The settings and functions the app uses in many files (a name a page may show): each exported `const` or `function`
 * whose name is not a type's (not Capitalised, unless ALL_CAPS), with the files that import it by name. texts: file -> its
 * text; min: the fewest files that import it. [{ name, file, uses }], the most used first. */
export function usedCodeNames(texts, min = 5) {
  const declared = new Map(), twice = new Set();
  for (const [f, t] of texts) for (const m of t.matchAll(/^export\s+(?:async\s+)?(?:const|let|function\*?)\s+([A-Za-z_$][\w$]*)/gm)) {
    const n = m[1];
    if (/^[A-Z][a-z]/.test(n)) continue;
    // a name two files export: whose it is cannot be told from the import alone, so it is left out
    if (declared.has(n) && declared.get(n) !== f) twice.add(n); else declared.set(n, f);
  }
  for (const n of twice) declared.delete(n);
  const uses = new Map();
  // an import of the app's own code (a relative or alias path, not a package), never an import type; it may not run on
  // into the next import or export when the code has no semicolons
  for (const [f, t] of texts) for (const m of t.matchAll(/^import(?!\s+type\b)\s+(?:(?!\b(?:import|export)\b)[^;])*?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gm)) {
    if (!/^(?:\.|\/|@\/|~\/|#)/.test(m[2])) continue;
    for (const part of m[1].split(',')) {
      const n = part.trim().replace(/^type\s+.*/, '').split(/\s+as\s+/)[0].trim();
      if (n && declared.has(n) && declared.get(n) !== f) uses.set(n, (uses.get(n) ?? new Set()).add(f));
    }
  }
  return [...uses].filter(([, fs]) => fs.size >= min).map(([name, fs]) => ({ name, file: declared.get(name), uses: fs.size })).sort((a, b) => b.uses - a.uses || (a.name < b.name ? -1 : 1));
}

/** The names file of the project at root, read: key -> name (no file: none). */
export function projectNames(root = '.') {
  try { return readNames(readFileSync(join(root, namesFile()), 'utf8')).names; } catch { return new Map(); }
}

/** How to say a path or code name: its own name, and the name of the nearest named folder it sits in ('' when none). */
export function sayPath(names, key) {
  const k = String(key).replace(/\/$/, ''), own = names.get(k) ?? names.get(k + '/') ?? '';
  let where = '';
  for (let d = k.slice(0, Math.max(0, k.lastIndexOf('/'))); d && !where; d = d.slice(0, Math.max(0, d.lastIndexOf('/')))) where = names.get(d) ?? names.get(d + '/') ?? '';
  return { name: own, in: where };
}

/** A text with each path that has a name said by it first: "src/a/b.ts" -> "The b step (src/a/b.ts)". A path in quotes or
 * backticks (JSON a command prints, code) or already in brackets after its name is left as it is. */
export function labelPaths(text, names) {
  if (!names.size) return text;
  return String(text).replace(/(?<![\w./("'`-])((?:[\w.-]+\/)+[\w.-]*[\w-])(?![\w/-])/g, (m, p, at, all) => {
    const n = names.get(p) ?? names.get(p + '/');
    return n && !all.slice(0, at).endsWith(n + ' (') ? n + ' (' + p + ')' : m;
  });
}

/** For a command whose output the agent reads to the owner: each path it prints said by its name first (not with --json). */
export function namePathsInOutput(root = '.') {
  if (process.argv.includes('--json')) return;
  const names = projectNames(root);
  if (!names.size) return;
  const log = console.log;
  console.log = (...a) => log(...a.map((x) => (typeof x === 'string' ? labelPaths(x, names) : x)));
}
