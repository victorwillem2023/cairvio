import { ALWAYS, CHECKS } from '../shared/checks';
import type { Check, Finding, ReviewRound } from '../shared/types';

/** The gate's own lines: "ok   tests (12.3s) - note", "FAIL size (0.1s)", "adv  docs (0.2s) - would fail, ...", "off  map (...)". */
export function readChecks(output: string): Check[] {
  const found = new Map<string, Check>();
  const lines = output.split(/\r?\n/);
  lines.forEach((line, i) => {
    const m = /^(ok|FAIL|adv|off)\s+([a-z][\w:-]*(?: [a-z][\w:-]*)*)\s+\((?:([\d.]+)s|[^)]*)\)(?:\s+-\s+(.*))?$/.exec(line);
    if (!m) return;
    const [, word, name, seconds, note] = m;
    const state = ({ ok: 'ok', FAIL: 'failed', adv: 'advice', off: 'off' } as const)[word as 'ok' | 'FAIL' | 'adv' | 'off'];
    const why = state === 'failed' ? lines.slice(i + 1).join('\n').trim().slice(0, 3000) : note;
    // the gate says further down what it found: "advice: docs (set to advise): ..."
    const more = state === 'advice' ? lines.find((l) => l.startsWith(`advice: ${name} (set to advise): `))?.split(' (set to advise): ').slice(1).join(' (set to advise): ').split(' | ').join('\n').slice(0, 3000) : undefined;
    found.set(name!, { name: name!, label: CHECKS[name!]?.label ?? ALWAYS[name!] ?? name!, state, ...(seconds ? { seconds: Number(seconds) } : {}), ...(why || more ? { note: [why, more].filter(Boolean).join('\n') } : {}) });
  });
  return [...found.values()];
}

/** The gate says "gate passed" only at its very end. Without that line it was cut short, stopped or red. */
export const gatePassed = (output: string) => /^(?:gate(?::ship)? passed\b|The checks passed on exactly these files\b)/m.test(output) && !/^FAIL\s/m.test(output);

export const UNFINISHED = 'unfinished';
/** The checks of one run. A run with no failure and no "gate passed" gets a line that says so, so it never looks green. */
export function gateChecks(output: string): Check[] {
  const checks = readChecks(output);
  if (!checks.length || gatePassed(output) || checks.some((c) => c.state === 'failed')) return checks;
  return [...checks, { name: UNFINISHED, label: 'No sign that every check passed', state: 'failed' }];
}

/** Checks that passed on these very files before don't run again, and only say that. */
export const isRemembered = (output: string) => /^(?:gate(?::ship)?|The checks) passed on exactly these files\b/m.test(output);
/** The agent can have asked for a part of what the checks say: behind a pipe, out of a variable or out of a file. Every check of the project ran all the same. */
export const showsPart = (ran: string) => /\bgate\b/i.test(ran) && !/\s--only\b/.test(ran) && /[|>`]|\$\(|(?:^|[\s;])\$?\w+\s*=\s*(?!=)/.test(ran.replace(/\d?>&\d/g, ''));
/** The checks of a run. Of one that only remembers a pass, or of which only a part was shown, what the last run found good still stands. What failed there is left out: this line doesn't say which check it was that passed. */
export function checksOf(output: string, last: Check[] = [], part = false): Check[] {
  const now = gateChecks(output);
  if (!gatePassed(output) || (now.length && !part && !isRemembered(output))) return now;
  const before = last.filter((c) => c.state !== 'failed' && !now.some((n) => n.name === c.name));
  return before.length + now.length ? [...before, ...now] : [{ name: 'gate', label: 'Every check that can stop it', state: 'ok' }];
}

const FOUND: Record<string, string> = {
  missing: 'Something from the plan is missing', extra: 'Something you never asked for', tests: 'A test that wouldn’t catch the mistake',
  'two-ways': 'Two ways of doing one thing', messier: 'The code got messier', 'rule-copied': 'A rule written twice', safety: 'A safety problem',
  data: 'A risky data change', other: 'Something else',
};

/** The first whole JSON object in a text; null when there is none. */
function firstObject(text: string): unknown {
  const start = text.indexOf('{');
  for (let end = text.lastIndexOf('}'); start >= 0 && end > start; end = text.lastIndexOf('}', end - 1)) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch { /* something else follows it */ }
  }
  return null;
}

/** What `cairvio review --run` prints: "Review ready. Repairs used: 1/2.", then its findings. */
export function readReview(output: string): ReviewRound | null {
  if (/^Review skipped\./m.test(output)) return { result: 'skipped', findings: [] };
  const m = /^Review (ready|repair|owner)\. Repairs used:.*$/m.exec(output);
  if (!m) return null;
  const entry = firstObject(output.slice(m.index + m[0].length)) as { findings?: unknown } | null;
  const findings = (Array.isArray(entry?.findings) ? entry.findings : []).map((f: Record<string, unknown>): Finding => ({
    label: FOUND[String(f.kind)] ?? FOUND.other!, action: f.action === 'block' || f.action === 'owner' ? f.action : 'advice',
    where: String(f.location ?? ''), why: String(f.evidence ?? ''),
  }));
  return { result: m[1] as 'ready', findings };
}
