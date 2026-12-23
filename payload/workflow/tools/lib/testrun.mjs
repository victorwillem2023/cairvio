// The gate's test step: which picked files still run (lib/testcache.mjs), how many side by side (lib/testload.mjs), and what
// is kept afterwards, file by file, also when the run failed. A file that failed and then passed with the same code under it goes
// on the flaky list in git's common folder, with what it said when it failed, and every gate run of every session prints it
// until it has passed ten times in a row, in any session, with no failure between (lib/testcache.mjs, CLEAR_AFTER).
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterRun, cacheSalt, failedFiles, flakyCard, flakyLines, readRecord, splitByCache, testKey, updateFlaky } from './testcache.mjs';
import { concurrencyOption, noteRun, shareOfCores } from './testload.mjs';
import { CONFIG_PATHS } from './config.mjs';
import { inMode } from './standalone.mjs';

const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const slug = (f) => f.replace(/[^\w.-]+/g, '-');

/**
 * Where the records live: this checkout's git folder (what passed here) and the common one (the flaky list and each flaky
 * test's card text, the running gates).
 */
export function recordPaths(gitOk) {
  const own = gitOk('rev-parse', '--git-dir') ?? '.git';
  const common = gitOk('rev-parse', '--git-common-dir') ?? own;
  return { passed: join(own, 'workflow-tests-passed.json'), flaky: join(common, 'workflow-flaky.json'), cards: join(common, 'workflow-flaky'), gates: join(common, 'workflow-gates'), heavy: join(common, 'workflow-heavy.lock') };
}

/** The flaky list's lines (a deleted test is left out), each naming the card text with what failed. */
export function flakyNow(paths) {
  const list = readJson(paths.flaky) ?? {};
  const kept = updateFlaky(list, [], [], {}, existsSync, '');
  return flakyLines(kept, (f) => (existsSync(join(paths.cards, `${slug(f)}.md`)) ? resolve(paths.cards, `${slug(f)}.md`).replace(/\\/g, '/') : null));
}

/**
 * The list after a run (passes counted, failures reset the count), and each listed test's card text written next to it with
 * its newest failure. Never throws: the lines say it all the same.
 */
export function keepFlaky(paths, flaky, passedNow, failedNow) {
  withLock(`${paths.flaky}.lock`, () => {
    const list = readJson(paths.flaky) ?? {};
    if (!flaky.length && !Object.keys(list).length) return; // nothing listed, nothing new: no file to write
    const next = updateFlaky(list, flaky, passedNow, failedNow, existsSync, new Date().toISOString().slice(0, 10));
    try {
      writeFileSync(paths.flaky, JSON.stringify(next, null, 2));
      mkdirSync(paths.cards, { recursive: true });
      for (const f of Object.keys(list)) if (!next[f]) rmSync(join(paths.cards, `${slug(f)}.md`), { force: true });
      for (const [file, e] of Object.entries(next)) writeFileSync(join(paths.cards, `${slug(file)}.md`), flakyCard(file, e));
    } catch { /* not kept */ }
  });
}

const pidAlive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e?.code === 'EPERM'; }
};

/**
 * Runs `fn` while holding `lock` (a folder: making one is atomic), so two gates finishing at once do not collide on a shared
 * file or thrash CPU running heavy builds/tests simultaneously. Records the holder's PID so a crashed gate's lock is cleared
 * immediately; otherwise clears after `staleMs`. Never blocks forever: past `waitMs` it proceeds.
 */
export function withLock(lock, fn, { waitMs = 3_000, staleMs = 30_000, pollMs = 50 } = {}) {
  const nap = new Int32Array(new SharedArrayBuffer(4));
  const pidFile = join(lock, 'pid');
  const deadline = Date.now() + waitMs;
  let held = false;
  while (!held) {
    try {
      mkdirSync(lock);
      held = true;
      try { writeFileSync(pidFile, String(process.pid)); } catch { /* best effort */ }
    } catch {
      try {
        const pid = Number(readFileSync(pidFile, 'utf8').trim());
        const hasPid = Number.isInteger(pid) && pid > 0;
        if (hasPid ? !pidAlive(pid) : Date.now() - statSync(lock).mtimeMs > staleMs) rmSync(lock, { recursive: true, force: true });
      } catch {
        try { if (Date.now() - statSync(lock).mtimeMs > staleMs) rmSync(lock, { recursive: true, force: true }); } catch { /* gone meanwhile */ }
      }
      if (Date.now() >= deadline) break;
      Atomics.wait(nap, 0, 0, pollMs);
    }
  }
  try { return fn(); } finally { if (held) rmSync(lock, { recursive: true, force: true }); }
}

/**
 * Runs the picked tests. `ctx`: { config, plan, graph, changed, levels, isTest, run, readIf, paths, fresh }.
 * Returns { r: { ok, out, note }, seconds (the project's whole suite's time, the kit's own tests left out, or 0), kitSeconds,
 * crowded (how many other gates ran tests at the same time, as far as seen at its start and end) }.
 */
export function runTests(ctx) {
  const { config, plan, graph, changed, levels, isTest, run, readIf, paths } = ctx;
  const t0 = Date.now();
  const whole = plan.whole || plan.mode === 'suite';
  // the cache skips only on picked files on this computer (the whole suite only with "cache": "all"); --fresh and GitHub run them all
  const keep = !process.env.CI && config.testPicking !== false;
  const skipping = keep && !ctx.fresh && (!whole || levels.cache === 'all');
  const candidates = plan.mode === 'suite' ? [...graph.files.keys()].filter(isTest).sort() : plan.files;
  const record = readRecord(readIf(paths.passed));
  let keys = {};
  if (keep) {
    // what the graph does not show: the packages, the settings, and every changed file it cannot follow (a fixture, a stylesheet)
    const leaning = ['package-lock.json', 'tsconfig.json', 'tsconfig.gate.json', ...CONFIG_PATHS, 'workflow/tools/lib/config-defaults.json', ...changed.filter((f) => !graph.files.has(f))];
    const salt = cacheSalt(leaning.map((f) => [f, readIf(f)]));
    keys = Object.fromEntries(candidates.map((f) => [f, testKey(f, graph, salt)]));
  }
  // (testAll is the project's own suite: the kit's tests, when due, by their own script)
  const kitToo = plan.kit && /"test:kit"\s*:/.test(readIf('package.json') ?? '') ? ' && npm run test:kit' : '';
  const { run: files, skipped } = skipping ? splitByCache(candidates, keys, record.passed) : { run: candidates, skipped: [] };
  if (skipping && !files.length && !kitToo) return { r: { ok: true, note: `${plan.note}; all ${skipped.length} passed before with the same code (--fresh runs them)` }, seconds: 0, kitSeconds: 0, crowded: 0 };

  const results = join(tmpdir(), `workflow-tests-${process.pid}.json`);
  rmSync(results, { force: true });
  const option = concurrencyOption(config.commands);
  // every gate notes itself while its tests run (also one whose runner takes no cap): a time taken beside another is not the suite's own
  const load = noteRun(paths.gates);
  const cap = option && load.others ? ` ${option.replace('{n}', shareOfCores(availableParallelism(), load.others))}` : '';
  const env = { WORKFLOW_TEST_RESULTS: results };
  let r = { ok: true, out: '' };
  const ran = []; // only the files whose batch really ran: one after a failing batch never does, so it is neither passed nor failed
  let ownEnd = 0;
  let kitSeconds = 0;
  let crowded = load.others;
  try {
    // a runner that takes no file list (Go: `go test ./...`, testPicking false) runs its whole suite; else the files go in batches
    // of 300 (a command line holds no more), each batch's files side by side, stopping at the first that fails
    if (!skipping && (plan.mode === 'suite' || plan.whole || config.testPicking === false)) { r = run(config.commands.testAll, undefined, env); ran.push(...files); }
    else {
      for (let i = 0; i < files.length && r.ok; i += 300) {
        const batch = files.slice(i, i + 300);
        r = run(`${config.commands.testFiles}${cap} ${batch.join(' ')}`, undefined, env);
        ran.push(...batch);
      }
    }
    // the project's own tests end here: only their time is held against testSeconds, the kit's is said beside it
    ownEnd = Date.now();
    crowded = Math.max(crowded, load.othersNow());
    if (r.ok && kitToo) {
      r = run('npm run test:kit', undefined, env);
      kitSeconds = (Date.now() - ownEnd) / 1000;
    }
  } finally { load.done(); }
  const seconds = whole && !skipped.length ? (ownEnd - t0) / 1000 : 0;

  const secs = (s) => `${Math.round(s)} s`;
  const notes = [kitToo ? inMode`${plan.note}, and the kit's own (npm run test:kit)` : plan.note];
  if (seconds && kitSeconds) notes.push(`the project's tests ${secs(seconds)}, the kit's ${secs(kitSeconds)}`);
  if (skipped.length) notes.push(`${skipped.length} passed before with the same code`);
  if (cap) notes.push(`${load.others} other gate${load.others === 1 ? '' : 's'} running tests, so${cap}`);
  else if (crowded) notes.push(`${crowded} other gate${crowded === 1 ? '' : 's'} ran tests at the same time`);
  if (keep) {
    const said = readJson(results);
    rmSync(results, { force: true });
    const failed = said ? failedFiles(said.failed ?? [], process.cwd(), ran) : null;
    const { record: next, flaky, passedNow, failedNow } = afterRun(record, ran, keys, failed, r.ok, r.out);
    try { writeFileSync(paths.passed, JSON.stringify(next)); } catch { /* not kept: they run again */ }
    if (flaky.length || passedNow.length || Object.keys(failedNow).length) keepFlaky(paths, flaky, passedNow, failedNow);
    if (flaky.length) notes.push(`FLAKY ${flaky.map((x) => x.file).join(', ')}: failed before with this same code, passed now (listed below)`);
    if (!r.ok && failed?.length) r = { ...r, out: `${r.out}\nfailed: ${failed.join(', ')}. A test that fails with no change under it is flaky: report it with its output, never run it again hoping for green (a second run that passes puts it on the flaky list)` };
  }
  return { r: { ...r, note: notes.join('; ') }, seconds, kitSeconds, crowded };
}

/**
 * What the gate says of the project's whole suite against its budget (`testSeconds`): nothing within it; over it an advice line
 * (a slow machine is not a broken change); over it while `crowded` other gates ran tests too, a line that says so instead, since
 * that time is not the suite's own.
 */
export function testTimeLines(seconds, budget, crowded) {
  if (!budget || !seconds || seconds <= budget) return [];
  const s = Math.round(seconds);
  if (crowded) return [`test time: the project's tests took ${s} s while ${crowded} other gate${crowded === 1 ? '' : 's'} ran tests on this computer, so it is not held against the budget of ${budget} s`];
  return [inMode`advice: the project's tests took ${s} s, the budget is ${budget} s: make the slow ones faster or merge tests that check the same thing (npm run health)`];
}
