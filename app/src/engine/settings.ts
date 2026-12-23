import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PHASES, PRESETS, QUALITY, readLevels, SAFETY } from '../../../payload/workflow/tools/lib/levels.mjs';
import type { Force, Rules, Settings } from '../shared/types';
import { git } from './changes';

const FILE = '.cairvio/levels.json';
/** The checks Cairvio runs beside its own, as commands. */
const RUN = ['lint', 'unused', 'audit', 'starts', 'page weight', 'speed', 'style drift', 'infra'];
/** Where the gate keeps the old problems of a check. */
const KNOWN: Record<string, string> = { layers: 'boundaries', size: 'sizes', functions: 'functions', circles: 'cycles', untested: 'untested', copies: 'copies', nesting: 'depths', docs: 'docs', naming: 'naming', width: 'width' };
const FORCES: Force[] = ['fail', 'advise', 'off'];

const read = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
const json = (text: string | null): Record<string, unknown> => { try { const v: unknown = JSON.parse(text ?? '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}; } catch { return {}; } };
const stampOf = (text: string | null) => (text === null ? 'none' : createHash('sha256').update(text).digest('hex').slice(0, 16));
const ownChecks = (project: string) => {
  const { checks } = json(read(join(project, 'cairvio.json')));
  return Array.isArray(checks) ? checks.flatMap((c: { name?: unknown }) => (typeof c?.name === 'string' && c.name ? [c.name] : [])) : [];
};
const checksOf = (project: string) => [...new Set([...QUALITY, ...RUN, ...ownChecks(project)])];

/** An older file says "preset" where it now says "phase". */
function rulesIn(text: string | null): Rules {
  const { preset, phase = preset, checks, process, ...rest } = json(text) as Rules & { preset?: Rules['phase'] };
  const list = (v: unknown) => v !== null && typeof v === 'object' && !Array.isArray(v);
  // what Cairvio doesn't know can't be shown as a choice; the page says that something in the file is wrong
  return {
    ...(phase && PHASES.includes(phase) ? { phase } : {}), ...rest,
    ...(list(checks) ? { checks: Object.fromEntries(Object.entries(checks!).filter(([, f]) => FORCES.includes(f))) } : {}), ...(list(process) ? { process: process! } : {}),
  };
}

/** Null when the project doesn't use Cairvio. */
export async function readSettings(project: string): Promise<Settings | null> {
  if (!existsSync(join(project, 'cairvio.json')) && !existsSync(join(project, FILE))) return null;
  const text = read(join(project, FILE));
  const base = json(read(join(project, '.cairvio/baseline.json')));
  const known: Record<string, number> = {};
  for (const [check, key] of Object.entries(KNOWN)) { const v = base[key]; if (v && typeof v === 'object') known[check] = Object.keys(v).length; }
  const why = readLevels(text, checksOf(project)).problems.length ? `${FILE} has something in it that Cairvio doesn’t understand.` : await blocked(project);
  return { rules: rulesIn(text), presets: PRESETS as Settings['presets'], checks: checksOf(project), always: SAFETY, known, stamp: stampOf(text), ...(why ? { why } : {}) };
}

/** Sessions start from what is committed on main, so the rules only count once they are there. */
export async function blocked(project: string): Promise<string | undefined> {
  const branch = (await git(project, ['symbolic-ref', '--short', 'HEAD']).catch(() => '')).trim();
  const main = (await git(project, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']).catch(() => '')).trim().replace(/^origin\//, '');
  return branch && (main ? branch === main : branch === 'main' || branch === 'master') ? undefined : 'The project folder isn’t on its main branch now, so rules can’t be saved.';
}

/** Only what the person can choose, in a steady order, without empty lists. */
function tidy(rules: Rules): Rules {
  const some = (o: object | undefined) => (o && Object.keys(o).length ? Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))) : undefined);
  const { phase, replies, reach, cache } = rules;
  const checks = some(rules.checks) as Rules['checks'];
  const process = some(rules.process) as Rules['process'];
  return { ...(phase ? { phase } : {}), ...(replies ? { replies } : {}), ...(checks ? { checks } : {}), ...(process ? { process } : {}), ...(reach ? { reach } : {}), ...(cache ? { cache } : {}) };
}

const SAYS: Record<Force, string> = { fail: 'stops', advise: 'warns', off: 'off' };
/** What the commit says. */
export function saidIn(before: Rules, after: Rules): string {
  const [was, now] = [tidy(before), tidy(after)];
  const names = [...new Set([...Object.keys(was.checks ?? {}), ...Object.keys(now.checks ?? {})])].filter((n) => was.checks?.[n] !== now.checks?.[n]);
  const said = [
    ...(now.phase !== was.phase ? [`${now.phase ?? 'production'} phase`] : []),
    ...names.map((n) => `${n} ${now.checks?.[n] ? SAYS[now.checks[n]] : 'as the phase says'}`),
    ...(['process', 'replies', 'reach', 'cache'].some((k) => JSON.stringify(was[k as keyof Rules]) !== JSON.stringify(now[k as keyof Rules])) ? ['how we work'] : []),
  ];
  return `Settings: ${said.slice(0, 3).join(', ')}${said.length > 3 ? ` and ${said.length - 3} more` : ''}`;
}

/** Writes the rules and commits that one file on main, because the person pressed the button that says so. */
export async function saveRules(project: string, rules: Rules, stamp: string): Promise<void> {
  const path = join(project, FILE);
  const before = read(path);
  if (stampOf(before) !== stamp) throw Error('These rules changed somewhere else meanwhile. Open Settings again.');
  const why = await blocked(project);
  if (why) throw Error(why);
  if (rules.phase && !PHASES.includes(rules.phase)) throw Error('Cairvio doesn’t know this phase.');
  if (Object.values(rules.checks ?? {}).some((f) => !FORCES.includes(f))) throw Error('Cairvio doesn’t know this choice for a check.');
  const next = tidy(rules);
  const text = `${JSON.stringify(next, null, 2)}\n`;
  const { problems } = readLevels(text, checksOf(project));
  if (problems.length) throw Error(problems[0]);
  const was = rulesIn(before);
  if (JSON.stringify(tidy(was)) === JSON.stringify(next)) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.next`, before?.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text);
  renameSync(`${path}.next`, path);
  let added = false;
  try {
    if (!(await git(project, ['ls-files', '--', FILE])).trim()) { await git(project, ['add', '--', FILE]); added = true; }
    await git(project, ['commit', '-m', saidIn(was, next), '--', FILE]);
  } catch (e) {
    // back to how it was: rules that are not committed would count here and nowhere else
    if (added) await git(project, ['rm', '--cached', '-q', '--ignore-unmatch', '--', FILE]).catch(() => undefined);
    if (before === null) rmSync(path, { force: true }); else writeFileSync(path, before);
    const said = String((e as { stderr?: string }).stderr || (e as Error).message).trim().split('\n').at(-1);
    throw Error(`Git didn’t take it, so nothing changed: ${said}`);
  }
}
