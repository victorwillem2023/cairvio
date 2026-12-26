// What a change makes looser: the code rules (the `rules` settings: workflow/config/rules.json) and the baseline of accepted
// exceptions (workflow/tools/baseline.json), against where the change started. A rule bent to fit the code (a file added to an
// `exclude`, a pattern taken out, a limit raised) and an exception accepted with --allow-growth each need the owner's OK, the
// same as workflow/levels.json: the agent proposes, the owner accepts in their own terminal (`npm run gate -- --ok-loosened`),
// which writes OK_FILE. The gate's `loosened` step is a safety stop. No I/O here.
import { createHash } from 'node:crypto';
import { matchesAny } from './glob.mjs';
import { nodeRun, parsePackage, scriptsBehind } from './jsproject.mjs';
import { standalone } from './standalone.mjs';

export const OK_FILE = 'workflow/loosened-ok.json';
// the code settings that take files out of every check, compared beside the rules: the folders read, the files skipped
export const CODE_KEYS = ['roots', 'skipFiles'];

// keys that only explain a rule
const TEXT = new Set(['$comment', 'say', 'why', 'about']);
// a list that lets more through when it gains an entry; every other list holds what is checked, so losing one does
const WIDER = new Set(['except', 'exclude', 'ignore', 'allow', 'skip', 'skipFiles', 'uses', 'usedBy', 'types', 'wiring']);
// of those, the module map's (lib/modules.mjs): a new entry lets a module use more
const ALLOWS = new Set(['uses', 'usedBy', 'types', 'wiring']);
// what an entry of a list of rules is known by, so a moved or reworded entry is still matched
const keyOf = (x, i) => (x && typeof x === 'object' ? x.name ?? x.glob ?? x.file ?? x.from ?? `#${i + 1}` : JSON.stringify(x));
const short = (v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > 70 ? `${s.slice(0, 67)}...` : s; };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// a concrete file's path: no glob characters, a file name with an extension
const isFile = (v) => typeof v === 'string' && !/[*?{[]/.test(v) && /\.[^./]+$/.test(tailOf(v));

/**
 * The ways `after` is looser than `before`, one line each, for the rule settings (`keys`: the top-level keys of the rules file).
 * Looser: a rule or setting gone (or set to null), a number raised (every number there is a limit or an allowance), a check
 * turned from true to false, an entry added to a list that skips (`except`, `exclude`, `ignore`...), an entry gone from a list
 * that checks (`patterns`, `forbid`, `include`...), a text changed (a glob or a pattern). A new rule is never looser.
 */
export function looserRules(before, after, keys) {
  const out = [];
  for (const k of keys) walk(before?.[k], after?.[k], k, out);
  return out;
}

function walk(b, a, path, out) {
  if (b === undefined || b === null) return;
  // a list that skips, gone: stricter
  if ((a === undefined || a === null) && WIDER.has(path.split(' > ').pop() ?? '')) return;
  if (a === undefined || a === null) { out.push(`${path}: taken out (was ${short(b)})`); return; }
  if (Array.isArray(b)) {
    const before = new Map(b.map((x, i) => [keyOf(x, i), x]));
    const after = new Map((Array.isArray(a) ? a : []).map((x, i) => [keyOf(x, i), x]));
    const last = path.split(' > ').pop();
    // a list that skips: any new entry, plain or a rule, lets more through
    if (WIDER.has(last ?? '')) { for (const [k, x] of after) if (!before.has(k)) out.push(`${path}: now ${ALLOWS.has(last) ? 'allows' : 'skips'} ${short(x)}`); return; }
    if (b.every((x) => !isObj(x))) {
      // a file that moved (the same file name in another folder) is still checked; a glob or a pattern never moves
      const added = [...after].filter(([k]) => !before.has(k)).map(([, x]) => x).filter(isFile).map(tailOf);
      for (const [k, was] of before) {
        if (after.has(k)) continue;
        const i = isFile(was) ? added.indexOf(tailOf(was)) : -1;
        if (i >= 0) added.splice(i, 1);
        else out.push(`${path}: no longer has ${short(was)}`);
      }
      return;
    }
    for (const [k, x] of before) {
      if (!after.has(k)) out.push(`${path}: "${k}" taken out`);
      else walk(x, after.get(k), `${path} > ${k}`, out);
    }
    return;
  }
  if (isObj(b)) {
    for (const [k, v] of Object.entries(b)) if (!TEXT.has(k)) walk(v, isObj(a) ? a[k] : undefined, `${path} > ${k}`, out);
    // a list that skips, new to the rule: every entry is a skip
    if (isObj(a)) for (const [k, v] of Object.entries(a)) if (b[k] == null && WIDER.has(k) && Array.isArray(v)) walk([], v, `${path} > ${k}`, out);
    return;
  }
  if (typeof b === 'number') { if (typeof a !== 'number' || a > b) out.push(`${path}: raised ${b} -> ${short(a)}`); return; }
  if (typeof b === 'boolean') { if (b && a !== true) out.push(`${path}: turned off`); return; }
  if (a !== b) out.push(`${path}: changed from ${short(b)} to ${short(a)}`);
}

// baseline keys that are not accepted exceptions: how sizes are measured, the quality score (higher is better), the allowance's record
const NOT_COUNTED = new Set(['sizeMeasure', 'quality', 'allowed', 'reads']);
// tables with one row per rule of the settings: a new row is a new rule's first count, not an exception
const FIRST_COUNT = new Set(['ratchets', 'seams', 'shapes', 'owns']);

/**
 * The accepted exceptions that grew from `before` to `after` (the baseline file's JSON). A list grew when it holds an entry it
 * did not (paths compared by file name, so code moved is not growth); a table of numbers when it has more rows or a row rose. A
 * file's size may rise by what the size allowance recorded for it (`allowed`). A section the old baseline did not have is a first
 * count. The quality score accepted lower is a loosening too.
 */
export function grownBaseline(before, after, { exists = () => false } = {}) {
  const out = [];
  if (!isObj(before) || !isObj(after)) return out;
  const q = qualityDrop(before.quality, after.quality);
  if (q) out.push(`baseline quality: ${q}`);
  for (const [k, b] of Object.entries(before)) {
    const a = after[k];
    if (NOT_COUNTED.has(k) || a === undefined) continue;
    if (Array.isArray(b)) {
      if (!Array.isArray(a)) continue;
      const left = new Map();
      for (const x of b) left.set(bare(x), (left.get(bare(x)) ?? 0) + 1);
      const fresh = a.filter((x) => { const n = left.get(bare(x)) ?? 0; left.set(bare(x), n - 1); return n <= 0; }).map(short);
      if (fresh.length) out.push(`baseline ${k}: newly accepted ${fresh.slice(0, 3).join(', ')}${fresh.length > 3 ? ` and ${fresh.length - 3} more` : ''}`);
      continue;
    }
    if (!isObj(b) || !isObj(a)) continue;
    // a row whose file moved (gone, and the same function or file name in another folder) is the same row
    const gone = Object.keys(b).filter((r) => !(r in a) && !(r.includes('/') && exists(r.split(':')[0])));
    const pairs = new Map();
    // (a row at 0 accepts nothing; a new ratchet's or seam's row is the first count of a new rule)
    const fresh = Object.keys(a).filter((r) => !(r in b) && a[r] !== 0 && !FIRST_COUNT.has(k)).filter((r) => {
      const i = gone.findIndex((g) => tailOf(g) === tailOf(r));
      if (i < 0) return true;
      pairs.set(r, gone.splice(i, 1)[0]);
      return false;
    });
    if (fresh.length) out.push(`baseline ${k}: newly accepted ${fresh.slice(0, 3).join(', ')}${fresh.length > 3 ? ` and ${fresh.length - 3} more` : ''}`);
    for (const [r, now] of Object.entries(a)) {
      const was = b[r] ?? b[pairs.get(r)];
      if (typeof was !== 'number' || typeof now !== 'number' || now <= was) continue;
      const allowed = k === 'sizes' ? allowedSince(before.allowed?.[r], after.allowed?.[r]) : 0;
      if (now - was > allowed) out.push(`baseline ${k} > ${r}: ${was} -> ${now}`);
    }
  }
  return out;
}
// a row's own name without its folder: `src/a/x.ts:run` -> `x.ts:run`
const tailOf = (row) => row.split('/').pop();
// a list entry with every path cut to its last segment: `src/a.ts <-> src/b.ts` -> `a.ts <-> b.ts`
const bare = (x) => (typeof x === 'string' ? x : JSON.stringify(x)).replace(/[^\s|<>=:"]*\//g, '');
// "pass 9 -> 7" when the accepted score fell (fewer passing, or a lower share of the cases), else null
function qualityDrop(b, a) {
  if (!isObj(b) || typeof b.pass !== 'number') return null;
  if (!isObj(a) || typeof a.pass !== 'number') return `pass ${b.pass} -> none`;
  const share = (s) => (typeof s.total === 'number' && s.total > 0 ? s.pass / s.total : null);
  const fell = a.pass < b.pass || (share(b) != null && share(a) != null && share(a) < share(b));
  if (!fell) return null;
  return a.total !== b.total && a.total != null && b.total != null ? `pass ${b.pass}/${b.total} -> ${a.pass}/${a.total}` : `pass ${b.pass} -> ${a.pass}`;
}
const allowedSince = (b = [], a = []) => a.slice(b.length).reduce((n, x) => n + (Number(x?.lines) || 0), 0);

/** A loosening's fingerprint, the same on every computer: what the OK file keeps. */
export const fingerprint = (line) => createHash('sha256').update(line).digest('hex').slice(0, 16);

/** The lines the owner has not accepted yet, given the OK file's text (null when there is none). */
export function notAccepted(lines, okText) {
  let oks = [];
  try { oks = JSON.parse(okText ?? '{}').ok ?? []; } catch { oks = []; }
  const known = new Set(oks.map((o) => o?.fingerprint));
  return lines.filter((l) => !known.has(fingerprint(l)));
}

/** The OK file with these lines accepted on `day`, given its text now. */
export function acceptText(lines, okText, day) {
  let ok = [];
  try { ok = JSON.parse(okText ?? '{}').ok ?? []; } catch { ok = []; }
  const known = new Set(ok.map((o) => o?.fingerprint));
  for (const line of lines) if (!known.has(fingerprint(line))) ok.push({ at: day, fingerprint: fingerprint(line), line });
  return JSON.stringify({ $comment: 'The rule loosenings the owner accepted (npm run gate -- --ok-loosened, in their own terminal). Only the owner writes this file.', ok }, null, 2) + '\n';
}

/**
 * The commands that check the types and run the tests, changed or taken out, and the scripts of package.json behind them: another
 * command may check nothing and still end well. Whole here, never cut short, so the owner accepts exactly what they read. Filling
 * in one that was missing is not looser, except `testFiles`: from then on only what it runs counts. Nor are more test files.
 */
export function looserCommands(before, after, scriptsBefore, scriptsNow) {
  const out = new Set();
  for (const key of ['typecheck', 'testAll', 'testFiles']) {
    const was = before?.[key], now = after?.[key];
    const name = `commands.${key === 'testAll' && standalone ? 'test' : key}`;
    if (!was && now && key === 'testFiles' && before?.testAll) out.add(`${name}: now ${now}, before that every test ran`);
    if (!was || (!now && key === 'testFiles')) continue;
    if (now !== was) { out.add(now ? `${name}: changed from ${was} to ${now}` : `${name}: taken out (was ${was})`); continue; }
    for (const s of scriptsBehind(was, scriptsBefore)) {
      if (scriptsNow[s] === scriptsBefore[s] || moreTests(scriptsBefore[s], scriptsNow[s])) continue;
      out.add(`package.json script "${s}": ${scriptsNow[s] ? `changed from ${scriptsBefore[s]} to ${scriptsNow[s]}` : `taken out (was ${scriptsBefore[s]})`}`);
    }
  }
  return [...out];
}
// the same run of node's own tests, naming more files than it did
function moreTests(before, after) {
  const b = nodeRun(before), a = nodeRun(after);
  return Boolean(b?.files.length && a && a.command === b.command && b.files.every((f) => a.files.includes(f)));
}

/**
 * Whether a smoke walk (`tests/smoke/*.json`) was deleted or weakened since `base`: deleted, invalid JSON, `critical` turned
 * off, or fewer steps. A stricter walk (more steps, `critical` turned on) is never looser.
 */
export function looserSmoke(beforeText, afterText, path) {
  if (beforeText == null) return [];
  let b;
  try { b = JSON.parse(beforeText); } catch { return []; }
  if (!isObj(b)) return [];
  if (afterText == null) return [`${path}: smoke walk deleted`];
  let a;
  try { a = JSON.parse(afterText); } catch { return [`${path}: smoke walk is not valid JSON`]; }
  if (!isObj(a)) return [`${path}: smoke walk is not an object`];
  const out = [];
  if (b.critical === true && a.critical !== true) out.push(`${path}: critical turned off`);
  if (Array.isArray(b.steps) && (!Array.isArray(a.steps) || a.steps.length < b.steps.length)) {
    out.push(`${path}: steps reduced ${b.steps.length} -> ${Array.isArray(a.steps) ? a.steps.length : 0}`);
  }
  return out;
}

/**
 * The loosenings of the change from `base`: the rule settings (read through `configFrom`), the commands that check, the baseline file, and any
 * tracked smoke walks (`smokeFiles`, `tests/smoke/*.json`). `show(path)` is a file's text at the base (null when it had
 * none), `readText(path)` its text now, `paths()` the project's files.
 */
export function loosenedSince({ configFrom, ruleKeys, config, baselineFile, defaultBaseline = baselineFile, show, readText, smokeFiles = [], paths = () => [] }) {
  let before = null;
  try { before = configFrom(show); } catch { before = null; }
  const rules = before && Object.keys(before).length ? looserRules(before, config, [...ruleKeys, ...CODE_KEYS]) : [];
  const scripts = (text) => { try { return parsePackage(text ?? '{}').scripts ?? {}; } catch { return {}; } };
  const commands = looserCommands(before?.commands, config.commands, scripts(show('package.json')), scripts(readText('package.json')));
  // another `tests` setting: looser when a test that is still there is no longer one
  const [was, now] = [before?.tests, config.tests];
  if (was && now !== was && paths().some((f) => matchesAny(f, [was]) && !matchesAny(f, [now]))) commands.push(`tests: changed from ${was} to ${now}`);
  let grown = [];
  try {
    // the baseline the base used, should the change point the setting at another file
    const was = show(before?.baseline ?? defaultBaseline), now = readText(baselineFile);
    if (was && now) grown = grownBaseline(JSON.parse(was), JSON.parse(now), { exists: (p) => readText(p) != null });
  } catch { grown = []; }
  const smoke = smokeFiles.flatMap((p) => looserSmoke(show(p), readText(p), p));
  return [...rules, ...commands, ...grown, ...smoke];
}

/**
 * Counted rules or a module map recorded in `.cairvio/baseline.json` that the project settings no longer contain.
 * Catches rules silently dropped during a migration or edit; intentional removals go through `--ok-loosened`.
 */
export function orphanedBaselineRules(baseline, config) {
  const out = [];
  if (!isObj(baseline) || !isObj(config)) return out;
  if (isObj(baseline.ratchets)) {
    const known = new Set((config.ratchets ?? []).map((r) => r?.name).filter(Boolean));
    for (const name of Object.keys(baseline.ratchets)) {
      if (!known.has(name)) out.push(`baseline ratchets > ${name}: recorded in baseline but missing from settings`);
    }
  }
  if (isObj(baseline.seams)) {
    const known = new Set((config.seams ?? []).map((s) => s?.name).filter(Boolean));
    for (const name of Object.keys(baseline.seams)) {
      if (!known.has(name)) out.push(`baseline seams > ${name}: recorded in baseline but missing from settings`);
    }
  }
  if (isObj(baseline.shapes)) {
    const entries = [...(config.shapes ?? []), ...(config.seams ?? []).map((s) => s?.interface).filter(Boolean)];
    for (const key of Object.keys(baseline.shapes)) {
      const file = key.split('#')[0];
      if (!entries.some((e) => e === key || e === file)) {
        out.push(`baseline shapes > ${key}: recorded in baseline but missing from settings`);
      }
    }
  }
  const hasMap = Boolean(config.modules?.list?.length);
  const hasBaselineMap = 'modules' in baseline || 'moduleShape' in baseline || (isObj(baseline.owns) && Object.keys(baseline.owns).length > 0);
  if (hasBaselineMap && !hasMap) {
    out.push('baseline modules: module map recorded in baseline but missing from settings (.cairvio/arch-modules.json)');
  } else if (hasMap && isObj(baseline.owns)) {
    const ownNames = new Set((config.modules.list ?? []).flatMap((m) =>
      (m.owns ?? []).filter((o) => isObj(o) && (Array.isArray(o.patterns) ? o.patterns.length : o.patterns)).map((o) => `${o.rule} (${m.name})`),
    ));
    for (const name of Object.keys(baseline.owns)) {
      if (!ownNames.has(name)) out.push(`baseline owns > ${name}: recorded in baseline but missing from settings`);
    }
  }
  if (isObj(baseline.quality) && typeof baseline.quality.pass === 'number' && !config.quality?.command) {
    out.push('baseline quality: recorded in baseline but missing from settings');
  }
  return out;
}
