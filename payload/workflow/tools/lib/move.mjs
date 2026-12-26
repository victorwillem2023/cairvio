// Moving files without breaking their imports (npm run move): the import lines to rewrite when files move, the paths in
// Cairvio's JSON files to rename, and a folder's front door (its index file re-exporting what outside code uses) with the outside
// imports pointed at it. Pure: files come in as a Map of path -> text. TypeScript and JavaScript only: a move of a file in another
// language is refused by the tool ("not yet"), never guessed.
import { posix } from 'node:path';
import { aliasTargets, candidates, resolveImport } from './graph.mjs';
import { globToRegExp } from './glob.mjs';

export const SCRIPT = /\.(?:[mc]?[jt]sx?|vue|svelte)$/;
/** Code in a language whose imports this does not read yet. */
export const NOT_YET = /\.(?:py|rs|go|java|kt|rb|php|cs|swift|scala|c|cc|cpp|h|hpp|dart|ex|exs)$/;
const EXT = /(?:\.d)?\.[mc]?[jt]sx?$/; // types.d.ts is './types'
const INDEX = /^index\.[mc]?[jt]sx?$/;

// Each import's path as written, with where it sits in the text: import/export ... from '...', import '...', import('...'),
// require('...') and a test runner's mock('...')
const SPECS = [
  /\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"\n]+)\1/dg,
  /\bimport\s*(['"])([^'"\n]+)\1/dg,
  /\bimport\s*\(\s*(['"`])([^'"`$\n]+)\1\s*\)/dg,
  /\b(?:require|(?:vi|jest)\.(?:mock|doMock|unmock|importActual|requireActual))\s*\(\s*(['"`])([^'"`$\n]+)\1/dg,
];

/** Every import path a file writes, with its place in the text ({ start, end } of the path inside its quotes). */
export function specsIn(text) {
  const out = new Map();
  for (const re of SPECS) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) { const [start, end] = m.indices[2]; out.set(start, { start, end, spec: m[2] }); }
  }
  return [...out.values()].sort((a, b) => a.start - b.start);
}

// How a path was written for the file it reaches, so the new one is written the same way: whole, without its extension
// ('./geo'), with .js for a .ts file ('./geo.js'), or as the folder of its index file ('./climb').
function formOf(written, target) {
  if (written === target) return 'whole';
  if (INDEX.test(posix.basename(target)) && posix.dirname(target) === written) return 'folder';
  if (written === target.replace(EXT, '')) return 'bare';
  return 'ext' + posix.extname(written);
}
function writeAs(target, form) {
  if (form === 'whole') return target;
  if (form === 'folder' && INDEX.test(posix.basename(target))) return posix.dirname(target);
  if (form === 'folder' || form === 'bare') return target.replace(EXT, '');
  return target.replace(EXT, '') + form.slice(3);
}
function relativeSpec(from, path) {
  const r = posix.relative(posix.dirname(from), path);
  return r === '' ? '.' : r === '..' || r.startsWith('../') ? r : './' + r;
}
const byLength = (aliases) => [...aliases].sort((a, b) => b.dir.length - a.dir.length || b.pattern.length - a.pattern.length);

/** The alias an import was written with and the path it stands for, or null for a relative path or a package. */
function aliasOf(from, spec, target, aliases) {
  for (const a of byLength(aliases)) for (const t of aliasTargets(from, spec, [a])) if (candidates(t).includes(target)) return { alias: a, written: t };
  return null;
}
/** The same path through that alias, from `from`, when the alias reaches it; else null. */
function throughAlias(from, alias, path) {
  if (alias.dir && !from.startsWith(alias.dir)) return null;
  const star = alias.pattern.indexOf('*');
  for (const t of alias.targets) {
    if (star < 0) { if (t === path) return alias.pattern; continue; }
    const at = t.indexOf('*');
    if (at < 0) continue;
    const [pre, post] = [t.slice(0, at), t.slice(at + 1)];
    if (path.startsWith(pre) && path.endsWith(post) && path.length >= pre.length + post.length) return alias.pattern.slice(0, star) + path.slice(pre.length, path.length - post.length) + alias.pattern.slice(star + 1);
  }
  return null;
}

/**
 * The path `spec` (written in `from`, reaching `target`) becomes when the file is at `fromNew` and what it reaches at `targetNew`:
 * the same way of writing it (an alias stays an alias where it still reaches, an extension stays), checked by resolving it.
 * form: a written form to use instead ('folder' for a front door). null when the new path would not reach the file.
 */
function respec({ from, spec, target, fromNew, targetNew, knownNew, aliases, form }) {
  const hit = spec.startsWith('.') ? null : aliasOf(from, spec, target, aliases);
  const written = hit ? hit.written : posix.join(posix.dirname(from), spec);
  const path = writeAs(targetNew, form ?? formOf(written, target));
  const next = (hit && throughAlias(fromNew, hit.alias, path)) || relativeSpec(fromNew, path);
  return resolveImport(fromNew, next, knownNew, aliases) === targetNew ? next : null;
}

const apply = (text, edits) => edits.sort((a, b) => b.start - a.start).reduce((t, e) => t.slice(0, e.start) + e.text + t.slice(e.end), text);

/**
 * The import lines to rewrite when files move. files: path -> text of the code files to read; known: every file of the project;
 * moves: old path -> new path. Returns texts (new path -> new text, only those that changed), count (import paths rewritten)
 * and problems (an import the new layout would not reach: "file: 'spec'"); the caller writes nothing when there is one.
 */
export function planMove(files, known, moves, { aliases = [] } = {}) {
  const newOf = (p) => moves.get(p) ?? p;
  const knownNew = new Set([...known].map(newOf));
  const moved = [...moves.keys()];
  const texts = new Map(), problems = [];
  let count = 0;
  for (const [file, text] of files) {
    if (!SCRIPT.test(file)) continue;
    const fromNew = newOf(file), edits = [];
    for (const { start, end, spec } of specsIn(text)) {
      const target = resolveImport(file, spec, known, aliases);
      if (!target) {
        // a relative path it cannot follow that names a moved file: said, never left to break
        const stem = posix.join(posix.dirname(file), spec).replace(/\/+$/, '').replace(/(?:\.d)?\.[mc]?[jt]sx?$/, '');
        if (spec.startsWith('.') && moved.some((o) => o === stem || o.startsWith(stem + '.') || o.startsWith(stem + '/'))) problems.push(`${fromNew}: '${spec}' (not followed: point it by hand)`);
        continue;
      }
      const targetNew = newOf(target);
      // an import that still reaches its file stays as written (checked for every import: a moved file can take the place an
      // unchanged one resolves to, './geo' before './geo/index.ts'; an app's alias does not reach outside the app)
      if (resolveImport(fromNew, spec, knownNew, aliases) === targetNew) continue;
      const next = respec({ from: file, spec, target, fromNew, targetNew, knownNew, aliases });
      if (!next) { problems.push(`${fromNew}: '${spec}'`); continue; }
      if (next !== spec) { edits.push({ start, end, text: next }); count++; }
    }
    if (edits.length) texts.set(fromNew, apply(text, edits));
    else if (fromNew !== file) texts.set(fromNew, text);
  }
  return { texts, count, problems };
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A JSON file (workflow/config/, the baseline) with each moved path renamed where it stands whole inside a string
 * ("src/core/geo.ts", "src/core/geo.ts:distance", "docs/X.md|src/core/geo.ts", a moved folder's "src/core/climb/**"), its
 * layout kept. moves: old file -> new file; folders: old folder -> new folder. Returns the text, how many strings changed, and
 * globs: each pattern that named a moved file before and does not after (to fix by hand: "src/core/top-*.ts"). tidy, when given,
 * rewrites each renamed string once more, given the old one too (the gate's baseline puts a circle's files back in sorted order).
 */
export function renameJsonPaths(text, moves, folders = new Map(), tidy = (s) => s) {
  const pairs = [...folders, ...moves].sort((a, b) => b[0].length - a[0].length);
  const to = new Map(pairs);
  const re = pairs.length ? new RegExp(`(?<![\\w./@-])(${pairs.map(([o]) => esc(o)).join('|')})(?![\\w-]|\\.\\w)`, 'g') : null;
  const globs = new Set();
  let changed = 0;
  const out = text.replace(/"(?:[^"\\\n]|\\.)*"/g, (token) => {
    let s;
    try { s = JSON.parse(token); } catch { return token; }
    if (s.includes('*')) for (const [o, n] of moves) {
      const g = globToRegExp(s);
      if (g.test(o) && !g.test(n) && !re?.test(s)) globs.add(`"${s}" no longer names ${n}`);
      if (re) re.lastIndex = 0;
    }
    if (!re) return token;
    const renamed = s.replace(re, (m) => to.get(m));
    if (renamed === s) return token; // a line that names no moved path is left as it is, its order too
    const next = tidy(renamed, s);
    changed++;
    return JSON.stringify(next);
  });
  return { text: out, changed, globs: [...globs] };
}

/** The lines of a text that name a moved path whole (a doc to look at): "line: text". */
export function linesNaming(text, olds) {
  if (!olds.length) return [];
  const re = new RegExp(`(?<![\\w./@-])(?:${[...olds].sort((a, b) => b.length - a.length).map(esc).join('|')})(?![\\w-]|\\.\\w)`);
  return text.split('\n').flatMap((l, i) => (re.test(l) ? [`${i + 1}: ${l.trim().slice(0, 120)}`] : []));
}

// import { a, type B, c as d } from '...';  export type { T } from '...';  import X, { a } from '...';  import * as n from '...'
const STMT = /^([ \t]*)(import|export)([ \t]+type)?[ \t]*(\{[^}]*\}|\*[ \t]+as[ \t]+[\w$]+|\*|[\w$]+(?:[ \t]*,[ \t]*(?:\{[^}]*\}|\*[ \t]+as[ \t]+[\w$]+))?)\s*from[ \t]*(['"])([^'"\n]+)\5[ \t]*;?/gm;

/** The names inside { } of an import or export: [{ name, as, type }]. */
function namesOf(braces, allType) {
  return braces.slice(1, -1).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const m = /^(type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?$/.exec(s);
    return m ? { name: m[2], as: m[3] ?? null, type: allType || !!m[1] } : { name: s, as: null, type: allType, odd: true };
  });
}
/** Whether a file declares the name as a type only (an interface, a type alias, `export type { }`): re-exported with `export type`. */
function declaresType(text, name) {
  const n = esc(name);
  return new RegExp(`^[ \\t]*export[ \\t]+(?:declare[ \\t]+)?(?:interface|type)[ \\t]+${n}\\b`, 'm').test(text)
    || new RegExp(`^[ \\t]*export[ \\t]+type[ \\t]*\\{[^}]*\\b${n}\\b`, 'm').test(text);
}
const entry = (n, inline) => (inline && n.type ? 'type ' : '') + n.name + (n.as ? ` as ${n.as}` : '');

/** What a folder's door already exports: the names, and the files it exports whole (export * from). */
function doorExports(door, text, known, aliases) {
  const names = new Set(), whole = new Set();
  for (const m of text.matchAll(/^[ \t]*export[ \t]+(?:declare[ \t]+)?(?:async[ \t]+)?(?:function\*?|const|let|var|class|interface|type|enum|abstract[ \t]+class)[ \t]+([\w$]+)/gm)) names.add(m[1]);
  STMT.lastIndex = 0;
  for (const m of text.matchAll(STMT)) {
    if (m[2] !== 'export') continue;
    if (m[4] === '*') { const t = resolveImport(door, m[6], known, aliases); if (t) whole.add(t); continue; }
    if (m[4].startsWith('{')) for (const n of namesOf(m[4], false)) names.add(n.as ?? n.name);
  }
  return { names, whole };
}

/**
 * The file inside the folder a name really comes from: `export { X } from './limits'` in days.ts makes X limits.ts's, so two
 * files passing on one name are no clash. Followed while it stays inside the folder.
 */
function originOf(file, name, files, known, aliases, inside, seen = new Set()) {
  if (seen.has(file)) return file;
  seen.add(file);
  STMT.lastIndex = 0;
  for (const m of (files.get(file) ?? '').matchAll(STMT)) {
    if (m[2] !== 'export' || !m[4].startsWith('{')) continue;
    const n = namesOf(m[4], false).find((x) => (x.as ?? x.name) === name);
    if (!n) continue;
    const t = resolveImport(file, m[6], known, aliases);
    return t && inside(t) ? originOf(t, n.name, files, known, aliases, inside, seen) : file;
  }
  // `export * from './peak'`: the name is peak.ts's when that file (or one it passes on) has it
  if (declares(files.get(file) ?? '', name)) return file;
  STMT.lastIndex = 0;
  for (const m of [...(files.get(file) ?? '').matchAll(STMT)].filter((x) => x[2] === 'export' && x[4] === '*')) {
    const t = resolveImport(file, m[6], known, aliases);
    if (!t || !inside(t)) continue;
    const o = originOf(t, name, files, known, aliases, inside, seen);
    if (o !== t || declares(files.get(t) ?? '', name)) return o;
  }
  return file;
}
const declares = (text, name) => new RegExp(`^[ \\t]*export[ \\t]+(?:declare[ \\t]+)?(?:default[ \\t]+)?(?:async[ \\t]+)?(?:function\\*?|const|let|var|class|interface|type|enum|abstract[ \\t]+class)[ \\t]+${esc(name)}\\b`, 'm').test(text);

/**
 * A folder's front door: its index file re-exporting each name code outside the folder imports from a file in it, and those
 * imports pointed at the folder (several from it in one file become one line). files: path -> text of the code files; known:
 * every file. job: the door's opening comment, what the folder does (needed for a new door). Returns { door, created, text,
 * texts (the importers' new texts), names, count, left: what it leaves as it was ("file:line: why"), error }.
 */
export function planDoor(files, known, folder, { aliases = [], job } = {}) {
  folder = folder.replace(/\/+$/, '');
  const inside = (f) => f.startsWith(folder + '/');
  const mine = [...known].filter(inside);
  if (!mine.length) return { error: `${folder} holds no files` };
  const existing = ['index.ts', 'index.tsx', 'index.mts', 'index.js', 'index.mjs', 'index.jsx'].map((n) => `${folder}/${n}`).find((f) => known.has(f));
  const door = existing ?? `${folder}/index.${mine.some((f) => /\.[mc]?tsx?$/.test(f)) ? 'ts' : mine.some((f) => f.endsWith('.mjs')) ? 'mjs' : 'js'}`;
  if (!existing && !String(job ?? '').trim()) return { error: `a new front door opens with what the folder does: --job "<what ${folder} does>"` };
  const knownNew = new Set([...known, door]);
  // a file outside that the folder's own files import (directly or through others) keeps its direct imports: through the door it
  // would import every file of the folder, and so itself, in a circle
  const needed = new Set(), todo = mine.filter((f) => files.has(f));
  while (todo.length) {
    const f = todo.pop();
    for (const s of specsIn(files.get(f) ?? '')) {
      const t = resolveImport(f, s.spec, known, aliases);
      if (t && !inside(t) && !needed.has(t) && files.has(t)) { needed.add(t); todo.push(t); }
    }
  }
  const want = new Map(); // name -> { source, type }
  const left = [], clash = new Set(), uses = [];
  let jsExt = false, whole = false;
  for (const [file, text] of files) {
    if (!SCRIPT.test(file) || inside(file)) continue;
    const seen = new Set();
    STMT.lastIndex = 0;
    for (const m of text.matchAll(STMT)) {
      const target = resolveImport(file, m[6], known, aliases);
      if (!target || !(inside(target) || target === door)) continue;
      const at = m.index + m[0].indexOf(m[5] + m[6] + m[5]) + 1;
      seen.add(at);
      const line = text.slice(0, m.index).split('\n').length;
      if (target === door) { if (m[2] === 'import' && m[4].startsWith('{')) uses.push({ file, m, target, at, names: namesOf(m[4], !!m[3]) }); continue; }
      if (needed.has(file)) { left.push(`${file}:${line}: the folder's own files need this file, so through the door they would import each other in a circle`); continue; }
      if (!m[4].startsWith('{')) { left.push(`${file}:${line}: ${m[4].startsWith('*') ? 'imports the whole file' : 'a default import'} from ${m[6]}`); continue; }
      const names = namesOf(m[4], !!m[3]);
      if (names.some((n) => n.odd || n.name === 'default')) { left.push(`${file}:${line}: names the door cannot re-export from ${m[6]}`); continue; }
      if (/\.[mc]?js$/.test(m[6]) && /\.[mc]?tsx?$/.test(target)) jsExt = true; // './geo.js' for geo.ts: the door is written so too
      if (m[6].endsWith(posix.basename(target)) && /\.[mc]?jsx?$/.test(target)) whole = true; // Node ESM: './peak.mjs', and so './index.mjs'
      for (const n of names) {
        const had = want.get(n.name), source = originOf(target, n.name, files, known, aliases, inside);
        if (had && had.source !== source) clash.add(`${n.name} (${had.source}, ${source})`);
        const type = n.type || declaresType(files.get(source) ?? '', n.name);
        want.set(n.name, { source, type: (had ? had.type : true) && type });
      }
      uses.push({ file, m, target, at, names });
    }
    for (const s of specsIn(text)) {
      if (seen.has(s.start)) continue;
      const t = resolveImport(file, s.spec, known, aliases);
      if (t && inside(t) && t !== door) left.push(`${file}:${text.slice(0, s.start).split('\n').length}: imports ${s.spec} another way (a dynamic import, a mock, require)`);
    }
  }
  if (clash.size) return { error: `two files in ${folder} export the same name outside code uses: ${[...clash].join(', ')}` };
  // the door's own lines: one export per file, its values, then its types; what it already exports is left
  const doorText = existing ? files.get(existing) ?? '' : '';
  const have = existing ? doorExports(door, doorText, known, aliases) : { names: new Set(), whole: new Set() };
  const bySource = new Map();
  for (const [name, w] of want) {
    if (have.names.has(name) || have.whole.has(w.source)) continue;
    if (!bySource.has(w.source)) bySource.set(w.source, { values: [], types: [] });
    bySource.get(w.source)[w.type ? 'types' : 'values'].push(name);
  }
  const lines = [];
  for (const [source, { values, types }] of [...bySource].sort((a, b) => a[0].localeCompare(b[0]))) {
    const spec = relativeSpec(door, whole ? source : jsExt ? source.replace(EXT, '.js') : source.replace(EXT, ''));
    if (values.length) lines.push(`export { ${values.sort().join(', ')} } from '${spec}';`);
    if (types.length) lines.push(`export type { ${types.sort().join(', ')} } from '${spec}';`);
  }
  const text = existing ? (lines.length ? doorText.replace(/\n*$/, '\n') + lines.join('\n') + '\n' : doorText) : `// ${String(job).trim()}\n${lines.join('\n')}\n`;
  // the importers: each import points at the door; several in one file become one line where the first was
  const texts = new Map();
  let count = 0;
  const byFile = Map.groupBy(uses, (u) => u.file);
  for (const [file, list] of byFile) {
    const src = files.get(file), edits = [];
    const spec = (u) => (u.target === door ? u.m[6] : respec({ from: file, spec: u.m[6], target: u.target, fromNew: file, targetNew: door, knownNew, aliases, form: whole ? 'whole' : jsExt ? 'ext.js' : 'folder' }));
    const imports = list.filter((u) => u.m[2] === 'import');
    for (const u of list.filter((u) => u.m[2] === 'export')) {
      const s = spec(u);
      if (!s) { left.push(`${file}: ${u.m[6]} (the door would not be reached from here)`); continue; }
      edits.push({ start: u.at, end: u.at + u.m[6].length, text: s }); count++;
    }
    if (imports.length === 1 || (imports.length > 1 && imports.every((u) => u.target === door))) {
      for (const u of imports) { if (u.target === door) continue; const s = spec(u); if (s) { edits.push({ start: u.at, end: u.at + u.m[6].length, text: s }); count++; } }
    } else if (imports.length > 1) {
      const first = imports[0], s = spec(imports.find((u) => u.target !== door) ?? first);
      if (!s) { left.push(`${file}: the door would not be reached from here`); continue; }
      const all = imports.flatMap((u) => u.names);
      const allType = all.every((n) => n.type);
      const list2 = [...new Map(all.map((n) => [entry(n, !allType), n])).keys()];
      const q = first.m[5], semi = first.m[0].trimEnd().endsWith(';') ? ';' : '';
      edits.push({ start: first.m.index, end: first.m.index + first.m[0].length, text: `${first.m[1]}import ${allType ? 'type ' : ''}{ ${list2.join(', ')} } from ${q}${s}${q}${semi}` });
      for (const u of imports.slice(1)) { const end = u.m.index + u.m[0].length; edits.push({ start: u.m.index, end: src[end] === '\n' ? end + 1 : end, text: '' }); }
      count += imports.filter((u) => u.target !== door).length;
    }
    if (edits.length) texts.set(file, apply(src, edits));
  }
  return { door, created: !existing, text, texts, names: want.size, count, left };
}
