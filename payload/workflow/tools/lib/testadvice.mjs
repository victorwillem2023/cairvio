// The gate's advice on the tests a change adds (never a failure): a test that reads the source as text (the code's shape is a gate
// rule), a new small test file where one for the same feature is there already (join it), and, in a prototype, an assert that
// pins a whole sentence (check the fact in it). Pure: the files come in as text, `added` is addedRanges() (likeness.mjs).
import { posix } from 'node:path';
import { matchesAny } from './glob.mjs';
import { codeTest } from './lang.mjs';
import { inMode } from './standalone.mjs';

/** The folders the source lives in: the first part of each `untested`/`size` glob that is not a test folder (src, tools). */
export function sourceRoots(config) {
  const globs = config.untested?.include ?? config.size?.include ?? ['src/**'];
  const roots = globs.map((g) => g.split('/')[0]).filter((r) => r && !/[*{]/.test(r) && !/^(tests?|workflow|__tests__)$/.test(r));
  return [...new Set(roots.length ? roots : ['src'])];
}

const READ = /\b(?:readFileSync|readFile)\s*\(/;

/** Added lines of a test that read a file under a source folder as text: [{ line, text }]. Built output (dist/) is not source. */
export function sourceReads(text, lines, roots) {
  const root = new RegExp(`(?:^|[\\s'"\`/(,])(?:${roots.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:/|['"\`]\\s*[,)])`);
  return String(text).split('\n').map((t, i) => ({ line: i + 1, text: t })).filter((l) => lines.has(l.line) && READ.test(l.text) && root.test(l.text.slice(l.text.search(READ))));
}

/** How many tests a file holds: its it(...) and test(...) calls, and Python's def test_, Go's func Test, Rust's #[test]. */
export const testCount = (text) => (String(text).match(/(?:^|[^\w.$])(?:it|test)(?:\.(?:each\([^)]*\)|only|skip|todo))?\s*\(|^\s*(?:async\s+)?def\s+test_?\w*\s*\(|^func\s+Test\w*\s*\(|#\[(?:\w+::)?test\]/gm) ?? []).length;

/**
 * A new test file with three tests or fewer while an older one tests the same thing: the older test file that imports the most
 * of the same source folders, else one whose name starts the new one's ("climbs.test.ts" for "climbs-bug-12.test.ts"). Null when none.
 */
export function joinFileFor(file, { imports, tests, isSource }) {
  const dirs = new Set((imports.get(file) ?? []).filter(isSource).map((f) => posix.dirname(f)));
  let best = null, most = 0;
  for (const t of tests) {
    if (t === file) continue;
    const n = (imports.get(t) ?? []).filter((f) => isSource(f) && dirs.has(posix.dirname(f))).length;
    if (n > most) { most = n; best = t; }
  }
  if (best) return best;
  const stem = (f) => posix.basename(f).replace(/\.(?:test|spec)\.\w+$/, '');
  const mine = stem(file);
  return tests.filter((t) => t !== file && mine.startsWith(stem(t) + '-') && posix.dirname(t) === posix.dirname(file)).sort((a, b) => stem(b).length - stem(a).length)[0] ?? null;
}

/** The arguments of a call whose "(" is at `open`, split at the top level (strings, brackets kept whole); stops at the line's end. */
function argsAt(text, open) {
  const out = []; let depth = 0, cur = '', quote = null;
  for (let i = open + 1; i < text.length; i++) {
    const c = text[i];
    if (quote) { cur += c; if (c === '\\') { cur += text[++i] ?? ''; continue; } if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === '`') { quote = c; cur += c; continue; }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) { if (depth === 0) { out.push(cur.trim()); return out; } depth--; }
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  return out;
}

const EQUAL = /\bassert\.(?:equal|strictEqual|deepEqual|deepStrictEqual)\s*\(|\.(?:toBe|toEqual|toStrictEqual)\s*\(/g;
/** A string literal that is an English sentence of more than four words (no ${} in it), or null. */
function sentence(arg) {
  const m = /^(['"`])((?:\\.|(?!\1).)*)\1$/.exec(arg ?? '');
  if (!m || (m[1] === '`' && m[2].includes('${'))) return null;
  const words = m[2].split(/\s+/).filter((w) => /^[A-Za-z][a-z']*[.,:;!?]?$/.test(w));
  return words.length > 4 && words.length * 3 >= m[2].split(/\s+/).length * 2 ? m[2] : null;
}

/** Added lines whose assert compares a whole sentence of more than four words: [{ line, said }]. (Not the assert's own message.) */
export function sentenceAsserts(text, lines) {
  const out = [];
  String(text).split('\n').forEach((t, i) => {
    if (!lines.has(i + 1)) return;
    for (const m of t.matchAll(EQUAL)) {
      const args = argsAt(t, m.index + m[0].length - 1);
      const said = m[0].startsWith('.') ? sentence(args[0]) : sentence(args[1]) ?? sentence(args[0]);
      if (said) { out.push({ line: i + 1, said }); return; }
    }
  });
  return out;
}

/**
 * The advice lines. `tests`: Map path -> text of the project's own test files; `added`: their added lines (addedRanges, a new
 * file all of them); `fresh`: the test files the change adds; `imports` and `isSource` from the import graph; `prototype`: the phase.
 */
export function testAdvice({ tests, added, fresh, imports, isSource, roots, prototype }) {
  const out = [];
  const older = [...tests.keys()].filter((f) => !fresh.includes(f));
  for (const [file, lines] of added) {
    const text = tests.get(file);
    if (text == null) continue;
    const read = sourceReads(text, lines, roots)[0];
    if (read) out.push(inMode`advice: ${file}:${read.line} reads the source as text: what the code looks like (which file imports which, how long a file is, a pattern that may not come back) is a gate rule (boundaries with "reach", ratchets, size in workflow/config/rules.json), not a test`);
    if (fresh.includes(file) && testCount(text) <= 3) {
      const join = joinFileFor(file, { imports, tests: older, isSource });
      if (join) out.push(`advice: ${file} is a new test file with ${testCount(text)} test${testCount(text) === 1 ? '' : 's'}, and ${join} already tests the same part: add ${testCount(text) === 1 ? 'it' : 'them'} there`);
    }
    const pinned = prototype ? sentenceAsserts(text, lines)[0] : null;
    if (pinned) out.push(`advice: ${file}:${pinned.line} compares a whole sentence ("${pinned.said.slice(0, 50)}${pinned.said.length > 50 ? '...' : ''}"): check the fact in it (the number, the unit, the day), so new words do not break the test`);
  }
  return out;
}

/** The project's own test files (not the kit's, workflow/tests/) and its source files, as `npm run health` counts them. */
export function testAndSource(config) {
  const isCode = codeTest(config);
  const isTest = (f) => matchesAny(f, [config.tests]) && !f.startsWith('workflow/tests/');
  const isSource = (f) => isCode(f) && matchesAny(f, config.size?.include ?? ['src/**']) && !matchesAny(f, [config.tests, 'tools/**', ...(config.skipFiles ?? [])]);
  return { isTest, isSource };
}

/** The test files that read a source file as text, anywhere in them: [{ file, lines }], most first. `tests`: Map path -> text. */
export function sourceReaders(tests, roots) {
  const out = [];
  for (const [file, text] of tests) {
    const n = sourceReads(text, new Set(String(text).split('\n').map((_, i) => i + 1)), roots).length;
    if (n) out.push({ file, lines: n });
  }
  return out.sort((a, b) => b.lines - a.lines || a.file.localeCompare(b.file));
}

/**
 * What the commits added to the tests, from `git log --format=commit %H -p --unified=0` over the test files: { commits (those
 * that touched a test), files (new test files), tests (tests added less tests taken out) }. `isTest` says which paths count.
 */
export function testsAdded(patch, isTest) {
  let file = null; const commits = new Set(), files = new Set(); let tests = 0, commit = null;
  for (const line of String(patch).split('\n')) {
    if (line.startsWith('commit ')) { commit = line.slice(7).trim(); file = null; continue; }
    const d = /^diff --git "?a\/.+ "?b\/(.+?)"?$/.exec(line); // a path git quotes (core.quotePath) is read the same
    if (d) { file = isTest(d[1]) ? d[1] : null; if (file) commits.add(commit); continue; }
    if (!file) continue;
    if (line.startsWith('new file mode')) { files.add(file); continue; }
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) tests += testCount(line.slice(1));
    else if (line.startsWith('-')) tests -= testCount(line.slice(1));
  }
  return { commits: commits.size, files: files.size, tests };
}
