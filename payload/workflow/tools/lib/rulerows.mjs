// The rows of docs/ARCHITECTURE.md's *Rules and where each lives* stay short: the rule in a sentence, its home and its test. Who
// uses it comes from the imports (`npm run map -- --uses`), a constant stays in the code: a row that listed them grew with every
// feature, and every agent read it. A cell past the limit is a ratchet (`longRuleRows`, `newLongRuleRows`): a row from before is
// in the baseline and may only shrink, a new or grown one fails (a row is known by its rule's opening: reworded, it is new). And every rule names the test that keeps it, or says
// `no test: <why>`, in a column of its own (`ruleTestProblems`; on with `docs.ruleTests`). Pure: the caller says what exists.

import { inMode } from './standalone.mjs';

const HEADING = /^##\s+Rules and where each lives\s*$/;
// a pipe written \| inside a cell is text, not a cell's end (a grep pattern in backticks)
const cellsOf = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());
const ruleOf = (cells, n) => `${cells[0].replace(/`/g, '').slice(0, n)}${cells[0].length > n ? '...' : ''}`;

/** The hand-written tables of that section: [{ line, cells, rows: [{ line, cells }] }], lines 1-based. */
function ruleTables(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const start = lines.findIndex((l) => HEADING.test(l));
  if (start < 0) return [];
  const tables = [];
  let made = false, table = null; // made: inside a generated block (npm run map writes it: no hand row to shorten)
  for (let i = start + 1; i < lines.length && !/^##\s/.test(lines[i]); i++) {
    const l = lines[i];
    if (/<!--\s*generated:/.test(l)) made = true;
    if (/<!--\s*\/generated\s*-->/.test(l)) { made = false; continue; }
    if (made || !/^\s*\|/.test(l)) { table = null; continue; }
    if (/^\s*\|[\s|:-]+\|\s*$/.test(l)) continue; // the header's rule
    if (!table) tables.push(table = { line: i + 1, cells: cellsOf(l), rows: [] });
    else table.rows.push({ line: i + 1, cells: cellsOf(l) });
  }
  return tables;
}

/** The rows with a cell longer than `max`: [{ line, key, length, files }] (key: the rule's first 80 characters). */
export function longRuleRows(text, max = 200) {
  return ruleTables(text).flatMap((t) => t.rows).flatMap((r) => {
    const long = r.cells.filter((c) => c.length > max);
    if (!long.length) return [];
    const files = Math.max(...long.map((c) => (c.match(/`[^`]+\.[a-z]+`/gi) ?? []).length));
    return [{ line: r.line, key: ruleOf(r.cells, 80), length: Math.max(...long.map((c) => c.length)), files }];
  });
}

/** The long rows that are new or longer than the baseline (`known`: { key: length }). */
export const newLongRuleRows = (rows, known = {}) => rows.filter((r) => !Object.hasOwn(known, r.key) || r.length > known[r.key]);

/** The line the gate prints for a long row. */
export const longRowLine = (file, r, max = 200) =>
  inMode`${file}:${r.line}: the rule "${r.key.slice(0, 50)}" has a cell of ${r.length} characters${r.files > 1 ? ` naming ${r.files} files` : ''}, past ${max}: the rule in a sentence, its home file, its test; who uses it is \`npm run map -- --uses <file>\`, a constant stays in the code`;

/** Advice lines for the table cells of that section longer than `max` characters. */
export function longRuleCells(file, text, max = 200) {
  return longRuleRows(text, max).map((r) => `advice: ${longRowLine(file, r, max)}`);
}

const NO_TEST = /^no test:\s*(.*)$/i;
const MIN_WHY = 8; // a reason, not a word: "no test: ok" says nothing
// a test file in a language the kit installs: x.test.ts, x.spec.ts, test_x.py, x_test.go, x_tests.rs, tests.rs
const TEST_FILE = /`([^`\s]*?(?:\.(?:test|spec)\.[mc]?[jt]sx?|(?<![^`/])test_[\w-]+\.py|_tests?\.(?:py|go|rs)|(?<![^`/])tests\.rs))`/g;

/**
 * Problems with the rules' tests: a table with no `column`, a row whose cell names no test file and does not say
 * `no test: <why>`, a reason too short to be one, a test file named that `exists` does not find.
 */
export function ruleTestProblems(file, text, exists, column = 'Its test') {
  const out = [];
  for (const t of ruleTables(text)) {
    const at = t.cells.findIndex((c) => c.toLowerCase() === column.toLowerCase());
    if (at < 0) { out.push(`${file}:${t.line}: the rules table has no "${column}" column: add it, and name on each row the test that keeps the rule, or \`no test: <why>\``); continue; }
    for (const r of t.rows) {
      const cell = r.cells[at] ?? '';
      const rule = ruleOf(r.cells, 60);
      const named = [...cell.matchAll(TEST_FILE)].map((m) => m[1]);
      const why = NO_TEST.exec(cell)?.[1];
      if (why !== undefined && why.replace(/`/g, '').trim().length < MIN_WHY) out.push(`${file}:${r.line}: the rule "${rule}": "no test:" needs its reason (a library keeps it, a card that writes the test)`);
      else if (why === undefined && !named.length) out.push(`${file}:${r.line}: the rule "${rule}" names no test: name the test file that keeps it (\`tests/<name>.test.ts\`) in "${column}", or say \`no test: <why>\``);
      for (const p of named.filter((p) => !exists(p))) out.push(`${file}:${r.line}: the rule "${rule}" names ${p}, and ${p} is not there`);
    }
  }
  return out;
}
