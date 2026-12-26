// Which tests the gate runs (no I/O here). Cairvio's own tests (workflow/tests/**) prove Cairvio's tools, which Cairvio's self-test
// proves before every release; in a project they are most of the suite's time (49 of 53 s on a real one), so they run only when
// what they test may have changed: a kit update, the tools, the scripts, the config, the packages, the skills. The same on GitHub,
// which sees what a push changed (gate.yml passes the commit before it). Forced with --kit and by WORKFLOW_KIT_TESTS (Cairvio's
// self-test). They run by their own script (npm run test:kit), after the project's tests; commands.testAll is the project's own.

export const KIT_TESTS = ['workflow/tests/**'];
export const KIT_MACHINERY = ['workflow/**',
  'package.json', 'package-lock.json', '.claude/**', '.opencode/**', '.agents/**', '.codex/**', 'docs/flow/**'];
// what the owner edits or Cairvio's scripts write under workflow/: how strict the gate is, the loosenings accepted, the baselines (unused.mjs, speed,
// page weight), the plain names, the waiting specs, the gate and rules settings. No kit test depends on them, so changing one is not a machinery
// change (unused-baseline.json ran Cairvio's tests, and with no test naming it, the whole suite). The session tests copy the
// other settings into their repos: those stay machinery.
export const KIT_SETTINGS = ['workflow/levels.json', 'workflow/loosened-ok.json', 'workflow/tools/*baseline.json', 'workflow/names.json', 'workflow/specs/**',
  'workflow/config/{gate,rules}.json'];
const SKIPPED = 'the kit\'s own tests skipped: no machinery changed (--kit runs them)';

/**
 * @param {{ whole: boolean, unknown: boolean, reached: string[], allTests: string[], changed: string[], forced: boolean,
 *   matches: (f: string, globs: string[]) => boolean, kitTests?: string[], kitMachinery?: string[] }} o
 *   whole: --all; unknown: a changed file the import graph does not understand; reached: the tests the change reaches
 * @returns {{ mode: 'suite' | 'files' | 'none', files: string[], whole: boolean, note: string }}
 */
// (`suite`: tests cannot be picked by file. `skipKit`: Cairvio's self-test runs them once itself, WORKFLOW_KIT_TESTS=0 on its other gates: never due then)
export function testPlan({ whole, unknown, reached, allTests, changed, forced, matches, kitTests = KIT_TESTS, kitMachinery = KIT_MACHINERY, skipKit = false, suite = false }) {
  const kitDue = !skipKit && (forced || changed.some((f) => matches(f, kitMachinery) && !matches(f, KIT_SETTINGS)));
  const why = unknown && !whole ? ' (an unknown file changed)' : '';
  if (whole || unknown) {
    // a runner that takes no file list (`testPicking: false`: Go, Rust, Python) runs its whole suite, Cairvio's beside it when due
    if (suite) return { mode: 'suite', files: [], whole: true, kit: kitDue, note: `whole suite${why}` };
    const own = allTests.filter((f) => !matches(f, kitTests)).sort();
    // every one of the project's own tests, however many (they run in batches: lib/testrun.mjs); Cairvio's when due by their own
    // script after them (npm run test:kit: node's runner, whatever runs the project's), never through commands.testAll (npm test)
    if (kitDue) return { mode: 'files', files: own, whole: true, kit: true, note: `all ${own.length} of the project's test files${why}` };
    if (!own.length) return { mode: 'none', files: [], whole: true, note: `no tests of the project's own; ${SKIPPED}` };
    return { mode: 'files', files: own, whole: true, note: `all ${own.length} of the project's test files${why}; ${SKIPPED}` };
  }
  const picked = kitDue ? reached : reached.filter((f) => !matches(f, kitTests));
  const left = picked.length < reached.length ? `; ${SKIPPED}` : '';
  if (!picked.length) return { mode: 'none', files: [], whole: false, note: `no tests reached by this change${left}` };
  return { mode: 'files', files: picked, whole: false, note: `${picked.length} test files${left}` };
}

// the settings in workflow/config/ that only say how strict the gate's own checks are: no test reads them, so a change to
// them alone runs no test (it ran Cairvio's tests and, with no test naming the file, the whole suite)
export const GATE_SETTINGS = ['size', 'functions', 'untested', 'width', 'budget', 'testSeconds', 'scope', 'copies', 'naming',
  'ratchets', 'failTailLines', 'boundaries', 'docs', 'ignoreChanged'];

/**
 * The top-level settings that differ between two texts of workflow/config/, when every one of them is a gate setting
 * (`keys`): those keys, sorted; null when another setting changed too, nothing changed, or a text is missing or not JSON.
 */
export function gateOnlySettings(before, after, keys = GATE_SETTINGS) {
  let b, a;
  try { b = JSON.parse(before); a = JSON.parse(after); } catch { return null; }
  if (!b || !a || typeof b !== 'object' || typeof a !== 'object') return null;
  const moved = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k])).sort();
  return moved.length && moved.every((k) => keys.includes(k)) ? moved : null;
}
