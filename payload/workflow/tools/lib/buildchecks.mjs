// Deterministic validation for the build loop: typecheck first, dependent tests/checks next, then the project's gate.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { dueChecks } from './checks.mjs';
import { readJsProject, typesIn } from './jsproject.mjs';
import { standalone, inMode } from './standalone.mjs';

export function runCommand(command, cwd, { timeoutMs, env } = {}) {
  const started = Date.now();
  const r = spawnSync(command, {
    cwd, shell: true, encoding: 'utf8', maxBuffer: 64 << 20,
    timeout: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : undefined,
    env: { ...process.env, ...(env ?? {}) },
  });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  const timedOut = r.error?.code === 'ETIMEDOUT' || r.signal === 'SIGTERM' || r.signal === 'SIGKILL';
  return { status: r.status, ok: r.status === 0 && !timedOut, out, timedOut, seconds: (Date.now() - started) / 1000 };
}

const relPath = (cwd, file) => {
  if (!file) return null;
  const fixed = String(file).replace(/\\/g, '/').trim();
  if (!fixed || fixed.startsWith('(') || /^\d/.test(fixed)) return null;
  const abs = resolve(cwd, fixed);
  const rel = relative(resolve(cwd), abs).replace(/\\/g, '/');
  if (rel.startsWith('..') || /^[a-zA-Z]:/.test(rel)) return fixed.replace(/^\.\//, '');
  return rel;
};

/** Parses TypeScript/JavaScript compiler diagnostics from stderr/stdout. */
export function parseTypecheck(out, cwd) {
  const failures = [];
  const seen = new Set();
  const lines = String(out ?? '').replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  const patterns = [
    /^(.+?)\((\d+),(\d+)\):\s*error\s+(TS\d+):\s*(.+)$/,
    /^(.+?):(\d+):(\d+)\s*-\s*error\s+(TS\d+):\s*(.+)$/,
    /^(.+?):(\d+):(\d+):\s*error:\s*(.+)$/,
  ];
  for (const line of lines) {
    for (const re of patterns) {
      const m = re.exec(line.trim());
      if (!m) continue;
      const hasCode = m.length === 6;
      const f = { check: 'typecheck', file: relPath(cwd, m[1]), line: Number(m[2]), col: Number(m[3]), code: hasCode ? m[4] : 'ERROR', message: (hasCode ? m[5] : m[4]).trim(), test: null, kind: 'compiler', expected: null, actual: null };
      const key = `${f.file}|${f.line}|${f.col}|${f.code}|${f.message}`;
      if (!seen.has(key)) { seen.add(key); failures.push(f); }
      break;
    }
  }
  return failures;
}

/** Parses failure blocks from Node's quiet test reporter output (or a plain non-zero test command). */
export function parseTestFailures(out, cwd) {
  const text = String(out ?? '').replace(/\x1b\[[0-9;]*m/g, '');
  const failures = [];
  const re = /^FAIL (.+?)(?: \(([^()]+):(\d+)\))?\s*$/gm;
  const matches = [...text.matchAll(re)];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const next = matches[i + 1]?.index ?? text.length;
    const block = text.slice(m.index + m[0].length, next).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const message = block.filter((l) => !/^tests: \d+ passed/.test(l)).slice(0, 12).join(' ').trim() || 'test failed';
    const expected = /expected\s+([^\n,;]+)/i.exec(message)?.[1]?.trim() ?? null;
    const actual = /actual\s+([^\n,;]+)/i.exec(message)?.[1]?.trim() ?? null;
    failures.push({ check: 'tests', file: relPath(cwd, m[2]), line: m[3] ? Number(m[3]) : null, test: m[1].trim(), code: 'TEST_FAIL', message, expected, actual, kind: /timeout|timed out/i.test(message) ? 'timeout' : 'behavior' });
  }
  if (!failures.length && text.trim()) {
    const tail = text.trim().split(/\r?\n/).slice(-12).join(' ').trim();
    if (tail) failures.push({ check: 'tests', file: null, line: null, test: '(test suite)', code: 'TEST_FAIL', message: tail, expected: null, actual: null, kind: /timeout|timed out/i.test(tail) ? 'timeout' : 'behavior' });
  }
  return failures;
}

/** Parses a project check's failure lines, attributing each to a repo file when it names one. */
export function parseCheckFailures(name, out, cwd) {
  const text = String(out ?? '').replace(/\x1b\[[0-9;]*m/g, '');
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const failures = [];
  for (const line of lines) {
    const m = /^((?:[A-Za-z]:)?[^\s:][^:]*?\.(?:[cm]?[jt]sx?|json|css|html|md))(?::(\d+)(?::(\d+))?)?\s+(.*)$/.exec(line);
    if (!m) continue;
    const file = relPath(cwd, m[1]);
    if (!file || file.startsWith('workflow/')) continue;
    failures.push({ check: name, file, line: m[2] ? Number(m[2]) : null, col: m[3] ? Number(m[3]) : null, test: null, code: 'CHECK_FAIL', message: m[4] || line, expected: null, actual: null, kind: 'check' });
  }
  if (failures.length) return failures;
  const tail = lines.slice(-12).join(' ').trim() || 'check failed';
  return [{ check: name, file: null, line: null, test: null, code: 'CHECK_FAIL', message: tail, expected: null, actual: null, kind: 'check' }];
}

function typecheckStep(dir, config, timeoutMs) {
  const command = config.commands?.typecheck;
  if (!command) return { ok: true, executed: false, skipped: true, failures: [], out: '' };
  const r = runCommand(command, dir, { timeoutMs });
  if (r.timedOut) return { ok: false, executed: true, failures: [{ check: 'typecheck', file: null, line: null, test: null, code: 'TIMEOUT', message: 'typecheck timed out', expected: null, actual: null, kind: 'timeout' }], out: r.out };
  const failures = r.ok ? [] : parseTypecheck(r.out, dir);
  if (!r.ok && !failures.length) failures.push({ check: 'typecheck', file: null, line: null, test: null, code: 'TYPECHECK_FAIL', message: r.out.trim().split(/\r?\n/).slice(-8).join(' '), expected: null, actual: null, kind: 'compiler' });
  return { ok: r.ok, executed: true, failures, out: r.out };
}

function testsStep(dir, config, timeoutMs) {
  const command = config.commands?.testAll;
  if (!command) return { ok: true, executed: false, skipped: true, failures: [], out: '' };
  const temp = mkdtempSync(join(tmpdir(), 'kit-loop-tests-'));
  const report = join(temp, 'results.json');
  try {
    const r = runCommand(command, dir, { timeoutMs, env: { WORKFLOW_TEST_RESULTS: report } });
    let failedFiles = [];
    if (existsSync(report)) { try { failedFiles = JSON.parse(readFileSync(report, 'utf8')).failed ?? []; } catch { /* malformed report */ } }
    if (r.timedOut) return { ok: false, executed: true, failures: [{ check: 'tests', file: null, line: null, test: null, code: 'TIMEOUT', message: 'tests timed out', expected: null, actual: null, kind: 'timeout' }], out: r.out };
    const failures = r.ok ? [] : parseTestFailures(r.out, dir);
    // bind each failure to a failed file from the report when the output did not name one
    if (!r.ok && failedFiles.length && !failures.some((f) => f.file)) {
      for (const f of failedFiles) failures.push({ check: 'tests', file: relPath(dir, f), line: null, test: null, code: 'TEST_FAIL', message: r.out.trim().split(/\r?\n/).slice(-8).join(' '), expected: null, actual: null, kind: 'behavior' });
    }
    return { ok: r.ok, executed: true, failures, out: r.out, failedFiles };
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

const STANDALONE_TOOL_RE = /^node\s+workflow\/tools\/([a-z0-9-]+)\.mjs(?:\s+([A-Za-z0-9_./:= -]+))?$/i;
const BUILTIN_TOOLS = new Set([
  'leaks', 'unused', 'infracheck', 'perfbudget', 'drift', 'speed', 'starts', 'licences',
  'access', 'map', 'arch', 'names', 'secops', 'setupcheck', 'launchcheck', 'drill', 'load', 'health', 'history',
]);

export function runStandaloneToolCheck(command, dir, timeoutMs, st = standalone) {
  if (!st?.runtimeRoot) return null;
  const trimmed = String(command ?? '').trim();
  if (/[;&|><`$()"']/.test(trimmed)) return null;
  const m = STANDALONE_TOOL_RE.exec(trimmed);
  if (!m) return null;
  const tool = m[1];
  if (!BUILTIN_TOOLS.has(tool)) return null;
  if (existsSync(join(dir, 'workflow/tools', `${tool}.mjs`))) return null;
  const extra = m[2] ? m[2].trim().split(/\s+/).filter(Boolean) : [];
  const started = Date.now();
  const res = spawnSync(process.execPath, [join(st.runtimeRoot, 'bin/cairvio.mjs'), '--project', dir, tool, ...extra], {
    cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true,
    timeout: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : undefined,
  });
  const timedOut = res.error?.code === 'ETIMEDOUT' || res.signal === 'SIGTERM' || res.signal === 'SIGKILL';
  return { status: res.status, ok: res.status === 0 && !timedOut, out: `${res.stdout ?? ''}${res.stderr ?? ''}`, timedOut, seconds: (Date.now() - started) / 1000 };
}

export function checksStep(dir, config, paths, timeoutMs) {
  const due = dueChecks(config.checks ?? [], paths, false, false).filter((x) => x.due);
  const results = [], failures = [], executed = [];
  for (const { check } of due) {
    if (!check.command) continue;
    const r = runStandaloneToolCheck(check.command, dir, timeoutMs) ?? runCommand(check.command, dir, { timeoutMs });
    executed.push(check.name);
    const fs = r.ok ? [] : (r.timedOut
      ? [{ check: check.name, file: null, line: null, test: null, code: 'TIMEOUT', message: `${check.name} timed out`, expected: null, actual: null, kind: 'timeout' }]
      : parseCheckFailures(check.name, r.out, dir));
    results.push({ name: check.name, ok: r.ok, failures: fs });
    failures.push(...fs);
  }
  return { ok: failures.length === 0, executed, results, failures };
}

function gateStep(dir, timeoutMs) {
  let r;
  if (standalone?.runtimeRoot) {
    const started = Date.now();
    const res = spawnSync(process.execPath, [join(standalone.runtimeRoot, 'bin/cairvio.mjs'), '--project', dir, 'gate', '--fresh'], {
      cwd: dir, encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true,
      timeout: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : undefined,
    });
    const timedOut = res.error?.code === 'ETIMEDOUT' || res.signal === 'SIGTERM' || res.signal === 'SIGKILL';
    r = { status: res.status, ok: res.status === 0 && !timedOut, out: `${res.stdout ?? ''}${res.stderr ?? ''}`, timedOut, seconds: (Date.now() - started) / 1000 };
  } else {
    if (!existsSync(join(dir, 'workflow/tools/gate.mjs'))) return { ok: false, executed: true, missing: true, failures: [{ check: 'gate', file: null, line: null, test: null, code: 'gate', message: inMode`workflow/tools/gate.mjs is missing`, expected: null, actual: null, kind: 'gate' }] };
    r = runCommand('node workflow/tools/gate.mjs --fresh', dir, { timeoutMs });
  }
  if (r.timedOut) return { ok: false, executed: true, failures: [{ check: 'gate', file: null, line: null, test: null, code: 'TIMEOUT', message: 'gate timed out', expected: null, actual: null, kind: 'timeout' }], out: r.out };
  const failures = r.ok ? [] : parseGateFailure(r.out);
  return { ok: r.ok, executed: true, failures, out: r.out };
}
export function parseGateFailure(out) {
  const text = String(out ?? '').replace(/\x1b\[[0-9;]*m/g, '');
  const m = /^FAIL ([^\s(]+)/m.exec(text);
  const name = m ? 'gate:' + m[1] : 'gate';
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const tail = lines.filter((l) => !/^FAIL /.test(l)).slice(-12).join(' ').trim() || lines.at(-1) || 'gate failed';
  return [{ check: name, file: null, line: null, test: null, code: 'GATE_FAIL', message: tail, expected: null, actual: null, kind: 'gate' }];
}

// no types at all, or a game that only its engine compiles, so no type check is missing (a package.json the change broke tells nothing)
const untyped = (dir) => { try { return Boolean(standalone?.engine) || standalone?.language === 'typescript' && !typesIn(readJsProject(dir)); } catch { return false; } };

/**
 * Runs the full validation in dependency order. On a typecheck failure dependent tests/checks/gate are skipped and
 * reported as unexecuted, never as passes.
 */
export function runValidation(dir, config, { paths = [], timeoutMs } = {}) {
  const started = Date.now();
  const timeLeft = () => (Number.isFinite(timeoutMs) ? Math.max(1000, timeoutMs - (Date.now() - started)) : undefined);
  const tc = typecheckStep(dir, config, timeLeft());
  if (!tc.ok) {
    return { ok: false, missingExecuted: [], executed: tc.executed ? ['typecheck'] : [], skippedDependent: ['tests', ...(config.checks ?? []).map((c) => c.name), 'gate'], failures: tc.failures, results: { typecheck: tc }, gate: null, output: tc.out };
  }
  const tests = testsStep(dir, config, timeLeft());
  if (tests.failures.some((f) => f.kind === 'timeout')) {
    return { ok: false, missingExecuted: [], executed: [...(tc.executed ? ['typecheck'] : []), 'tests'], failures: tests.failures, results: { typecheck: tc, tests }, gate: null, output: tests.out };
  }
  const checks = checksStep(dir, config, paths, timeLeft());
  const earlier = [...tests.failures, ...checks.failures];
  const gate = earlier.length ? { ok: false, executed: false, skipped: true, failures: [] } : gateStep(dir, timeLeft());
  const failures = [...earlier, ...gate.failures];
  const executed = [...(tc.executed ? ['typecheck'] : []), ...(tests.executed ? ['tests'] : []), ...checks.executed, ...(gate.executed ? ['gate'] : [])];
  const missingExecuted = [];
  if (!config.commands?.typecheck && !untyped(dir)) missingExecuted.push('typecheck');
  if (!config.commands?.testAll) missingExecuted.push('tests');
  return {
    ok: failures.length === 0, missingExecuted, skippedDependent: [],
    executed, failures, results: { typecheck: tc, tests, checks, gate }, gate,
    output: [tests.out, ...checks.results.map((r) => r.name), gate.out].filter(Boolean).join('\n'),
  };
}
