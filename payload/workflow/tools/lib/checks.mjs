// The project's own gate steps, from workflow/config/. Pure: the changed files come in as a list.
//   "checks":   [{ "name": "e2e", "command": "npx playwright test", "when": ["src/web/**"], "all": true, "setup": "npx playwright install --with-deps chromium" }]
//               a command that must pass. `when`: only when a changed file matches; `all`: only with --all (slow checks); `setup`: run first, on GitHub only;
//               `ship`: also at gate:ship when no `when` matches, unless only docs, notes or tests changed (the app starts).
//   "together": [{ "name": "migration", "when": ["src/db/schema.ts"], "needs": ["migrations/**"] }]
//               files that change together: a change to `when` without a change to `needs` fails (a table changed, no migration written).
import { matchesAny } from './glob.mjs';

// what no app is made of: the docs folder's texts and pictures (a site can be served from docs/: its pages and code count), the notes in the main folder, the agents' rules and Cairvio's own records. Not a project's
// `ignoreChanged`: that says which files pick no test, and a page can still be drawn from one (content/about.md, public/logo.svg)
const NO_APP = ['docs/**/*.{md,txt,png,jpg,jpeg,gif,webp,svg,pdf}', '*.md', '**/CLAUDE.md', '**/AGENTS.md', '.claude/**', '.cairvio/**', 'workflow/specs/**', '.gitignore'];
/**
 * Whether a change can alter what the app does: any file, a deleted one too, that is no test and not in NO_APP. A file other code
 * loads counts whatever it is called, also through a test (`importedBy`: the import graph's). No file at all: unknown, so yes.
 */
export function touchesApp(files, isTest = () => false, importedBy = new Map()) {
  const loaded = (f, seen = new Set([f])) => [...(importedBy.get(f) ?? [])].some((by) => !seen.has(by) && (!isTest(by) || loaded(by, seen.add(by))));
  return !files.length || files.some((f) => (!isTest(f) && !matchesAny(f, NO_APP)) || loaded(f));
}

/** Each check with whether it runs now, and why not when it doesn't: [{ check, due, why }]. `app`: touchesApp of the change. */
export function dueChecks(checks = [], changed = [], all = false, ship = false, app = true) {
  return checks.map((check) => {
    if (check.all && !all) return { check, due: false, why: 'only with --all' };
    if (check.ship && ship && app) return { check, due: true, why: '' };
    if (!all && check.when && !changed.some((f) => matchesAny(f, check.when))) return { check, due: false, why: check.ship && ship ? 'only docs, notes or tests changed' : 'not reached by this change' };
    return { check, due: true, why: '' };
  });
}

/** The `together` rules a change breaks: [{ name, changed (the files that matched `when`), needs }]. */
export function missingPartners(rules = [], changed = []) {
  return rules
    .map((r) => ({ name: r.name, changed: changed.filter((f) => matchesAny(f, r.when)), needs: r.needs }))
    .filter((r) => r.changed.length && !changed.some((f) => matchesAny(f, r.needs)));
}
