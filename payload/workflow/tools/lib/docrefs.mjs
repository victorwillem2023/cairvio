// Docs that name something that is gone: a repo path in backticks (src/, config/, tests/, scripts/, tools/, docs/ and the
// project's `roots`, never Cairvio's workflow/), a short path whose first folder is one of the repo's (`core/geo.ts`,
// written from src/: gone when no `tracked` path ends with it), or an `npm run <name>` with no such script. Pure: the caller says what exists. Bare names
// (service.ts) are not checked.
const ROOTS = ['src', 'config', 'tests', 'scripts', 'tools', 'docs'];
const KIT = 'workflow';
const SHORT = /^[\w.-]+\/(?:[\w.-]+\/)*(?:[\w-]+\.\w+)?$/;
const NPM = /\bnpm run ([A-Za-z0-9:_.-]+)/g;

/** The ways the tracked paths end ("core/geo.ts", "src/core/geo.ts", a folder's "core/") and the names of their folders. */
function endingsOf(tracked) {
  const ends = new Set(), folders = new Set();
  for (const f of tracked) {
    const parts = String(f).split('/');
    parts.slice(0, -1).forEach((d) => folders.add(d));
    for (let i = 0; i < parts.length; i++) {
      ends.add(parts.slice(i).join('/'));
      for (let j = i + 1; j < parts.length; j++) ends.add(`${parts.slice(i, j).join('/')}/`);
    }
  }
  return { ends, folders };
}

export function findStaleRefs(docs, exists, npmScripts, { roots = [], tracked = null } = {}) {
  const scripts = new Set(npmScripts);
  // workflow/ is Cairvio's: its docs name guides a module may not bring, so it is not checked
  const rooted = new Set([...ROOTS, ...roots.map((r) => String(r).replace(/\/$/, ''))].filter((r) => r !== KIT));
  const known = tracked ? endingsOf(tracked) : null;
  const out = [];
  for (const [doc, text] of docs) {
    let fenced = false;
    text.split('\n').forEach((raw, i) => {
      const line = i + 1;
      const seen = new Set();
      const add = (ref) => { if (!seen.has(ref)) { seen.add(ref); out.push({ doc, line, ref }); } };
      const npm = (s) => { for (const m of s.matchAll(NPM)) if (!scripts.has(m[1])) add(`npm run ${m[1]}`); };
      if (raw.trimStart().startsWith('```')) { fenced = !fenced; return; }
      if (fenced) { npm(raw); return; }
      for (const m of raw.matchAll(/`([^`]+)`/g)) {
        const span = m[1].trim();
        npm(span);
        if (!span.includes('/') || /[*<>{}\s]/.test(span)) continue;
        const path = span.replace(/(?::\d+(?:-\d+)?|#L\d+.*)$/, '');
        const first = path.split('/')[0];
        if (rooted.has(first)) { if (!exists(path)) add(path); }
        // (a dot folder, .github/, is a root's own: a file a module may not bring is no short path)
        else if (known && SHORT.test(path) && !first.startsWith('.') && first !== KIT && known.folders.has(first) && !known.ends.has(path)) add(path);
      }
    });
  }
  return out;
}

export const staleKey = (s) => `${s.doc}|${s.ref}`;
export function newStaleRefs(all, baselineKeys) {
  const known = new Set(baselineKeys);
  return all.filter((s) => !known.has(staleKey(s)));
}

// a path a comment names, from the same roots: "src/core/geo.ts", "tests/geo.test.ts:12", a folder "src/core/climb/"
const COMMENT_PATH = /^((?:src|config|tests|scripts|tools|docs)\/[\w./-]*\w\/?)(?::\d+(?:-\d+)?)?\W*$/;

/** The comment text of one line of code, or null: after the first "//" outside a string (or "#" in a language that writes
 *  comments so, `hash`), a block comment's line ("/*", "*", up to its end "*\/"), or a line starting "# ". */
function commentOf(line, hash = false) {
  const t = line.trim();
  if (/^(?:\/\*+|\*(?!\/))/.test(t)) return t.split('*/')[0];
  if (/^(?:#\s|#!)/.test(t)) return t;
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) { if (ch === '\\') i++; else if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '/' && line[i + 1] === '/' && line[i - 1] !== ':') return line.slice(i + 2);
    else if (hash && ch === '#' && /\s/.test(line[i - 1] ?? ' ')) return line.slice(i + 1);
  }
  return null;
}

/** Where a path a file's comment names may be: from the repository's root, and from the root of the app the file is in (`roots`). */
export function placesOf(ref, file, roots = []) {
  return [ref, ...roots.map((r) => String(r).replace(/\/$/, '')).filter((r) => r && file.startsWith(`${r}/`)).map((r) => `${r}/${ref}`)];
}

/**
 * Comments in code that name a path that is gone: [{ doc, line, ref }] (doc: the code file), the shape findStaleRefs gives, so
 * the docs baseline keeps both. Only a word of the comment that is a path under the roots docs are checked for; a word with a
 * glob, a {list} or a <placeholder> in it is not one. Pure: `exists(path)`; `roots`: the apps' roots in a monorepo (placesOf).
 */
export function commentRefs(files, exists, roots = []) {
  const out = [];
  for (const [file, text] of files) {
    String(text ?? '').split('\n').forEach((raw, i) => {
      const c = commentOf(raw, /\.(?:py|sh|rb|r)$/i.test(file));
      if (!c) return;
      const words = c.split(/[\s`'"(),;]+/).filter((w) => !/[*<>{}]/.test(w));
      for (const m of new Set(words.map((w) => COMMENT_PATH.exec(w)?.[1]).filter(Boolean))) {
        if (!placesOf(m, file, roots).some(exists)) out.push({ doc: file, line: i + 1, ref: m });
      }
    });
  }
  return out;
}
