import { execFileSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readConfig, updateConfig } from '../../../payload/workflow/tools/lib/config.mjs';
import { OK_FILE, acceptText, looserRules } from '../../../payload/workflow/tools/lib/loosened.mjs';
import { mapProblems, moduleOf, staleNotes, type Module, withModuleNote } from '../../../payload/workflow/tools/lib/modules.mjs';
import { PROPOSALS_DIR, listProposals, setState } from '../../../payload/workflow/tools/lib/proposals.mjs';

interface Proposal { number: number; title: string; path: string; state: string; map: unknown }

const isStandalone = (folder: string) => existsSync(join(folder, 'cairvio.json')) && !existsSync(join(folder, 'workflow', 'config'));

const archFile = (project: string) => join(project, '.cairvio', 'arch-modules.json');
const mapNow = (project: string): unknown => (isStandalone(project)
  ? (existsSync(archFile(project)) ? JSON.parse(readFileSync(archFile(project), 'utf8')) : null)
  : (readConfig as (d: string) => { modules?: unknown })(project).modules ?? null);
const looserThan = (now: unknown, next: unknown) => (looserRules as (a: unknown, b: unknown, keys: string[]) => string[])({ modules: now }, { modules: next }, ['modules']);
const proposal = (project: string, n: number): Proposal => {
  const all = (listProposals as (fs: unknown, d: string) => Proposal[])({ existsSync, readdirSync, readFileSync }, join(project, PROPOSALS_DIR as string));
  const p = all.find((x) => x.number === n);
  if (!p) throw Error(`Proposal ${n} isn’t in ${PROPOSALS_DIR as string}.`);
  return p;
};

export interface Proposed { title: string; looser: string[]; /** Files that go to another part, which no rule says. */ moved: string[]; /** The map that was shown. */ map: unknown }
/** What a proposal does, for the person to see before they say yes. */
export function proposed(project: string, n: number): Proposed {
  const p = proposal(project, n), now = mapNow(project);
  if (p.state !== 'waiting' || !p.map) return { title: p.title, looser: [], moved: [], map: p.map };
  const part = (f: string, map: unknown) => moduleOf(f, (map as { list?: Module[] } | null)?.list ?? [])?.name ?? 'no part';
  let files: string[] = [];
  try { files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: project, encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true }).split('\0').filter(Boolean); } catch { /* no git, no files */ }
  const moved = files.flatMap((f) => { const [was, will] = [part(f, now), part(f, p.map)]; return was === will ? [] : [`${f}: from ${was} to ${will}`]; });
  return { title: p.title, looser: looserThan(now, p.map), moved, map: p.map };
}
/** Whether a proposal stands in this folder: an agent writes it in the folder of its session. */
export const holdsProposal = (folder: string, n: number) => { try { proposal(folder, n); return true; } catch { return false; } };

/**
 * Approves a waiting architecture proposal directly from the Cairvio window (never callable by an agent).
 * Writes the approved module map, any loosened-rule acceptance, module notes, and marks the proposal approved.
 * `shown`: the map the person saw. When the file changed since, nothing is approved.
 */
export function approveProposal(project: string, n: number, shown?: unknown): 'approved' | 'already' {
  const p = proposal(project, n);
  if (p.state.startsWith('approved')) return 'already';
  if (p.state !== 'waiting') throw Error(`Proposal ${n} is ${p.state} already.`);
  if (!p.map) throw Error(`Proposal ${n} holds no map to approve.`);
  if (shown !== undefined && !isDeepStrictEqual(shown, p.map)) throw Error(`Proposal ${n} changed while you looked at it. Look at it again.`);
  const bad = (mapProblems as (m: unknown) => string[])(p.map);
  if (bad.length) throw Error(`Proposal ${n} has problems and can’t be approved: ${bad.join('; ')}`);
  const today = new Date().toISOString().slice(0, 10);
  const read = (rel: string) => { const f = join(project, rel); return existsSync(f) ? readFileSync(f, 'utf8') : null; };
  const standalone = isStandalone(project);
  const looser = looserThan(mapNow(project), p.map);
  if (standalone) {
    mkdirSync(join(project, '.cairvio'), { recursive: true });
    writeFileSync(archFile(project), `${JSON.stringify(p.map, null, 2)}\n`);
  } else {
    (updateConfig as (d: string, fn: (c: Record<string, unknown>) => Record<string, unknown>) => void)(project, (c) => ({ ...c, modules: p.map }));
  }
  for (const x of (staleNotes as (m: unknown, r: (f: string) => string | null) => { folder: string; file: string; module: unknown }[])(p.map, read)) {
    mkdirSync(join(project, x.folder), { recursive: true });
    const note = (withModuleNote as (cur: string | null, mod: unknown, m: unknown, folder: string) => string)(read(x.file), x.module, p.map, x.folder);
    writeFileSync(join(project, x.file), standalone ? note.replaceAll('`npm run arch -- ', '`cairvio arch ') : note);
  }
  if (looser.length) {
    const okRel = standalone ? '.cairvio/loosened-ok.json' : (OK_FILE as string);
    mkdirSync(dirname(join(project, okRel)), { recursive: true });
    writeFileSync(join(project, okRel), (acceptText as (l: string[], cur: string | null, d: string) => string)(looser, read(okRel), today));
  }
  writeFileSync(p.path, (setState as (t: string, s: string) => string)(readFileSync(p.path, 'utf8'), `approved ${today}`));
  return 'approved';
}

const LOOSENED_HEAD = 'This change loosens the code rules:';

/**
 * Accepts loosened rules directly from the Cairvio window (never callable by an agent), equivalent to `cairvio gate --ok-loosened`.
 * `sure`: shows them to the person first, where they don't stand on the card already.
 */
export async function acceptLoosened(folder: string, ask: (cwd: string, args: string[], seconds: number) => Promise<string>, sure?: (rules: string[]) => Promise<boolean>): Promise<'accepted' | 'already' | 'no'> {
  const out = await ask(folder, ['gate', '--ok-loosened'], 40);
  const lines = out.split(/\r?\n/);
  const from = lines.indexOf(LOOSENED_HEAD);
  if (from < 0) {
    if (lines.some((l) => l.startsWith('nothing loosened'))) return 'already';
    throw Error('Cairvio couldn’t read what rules were loosened.');
  }
  const open: string[] = [];
  for (const l of lines.slice(from + 1)) { if (!l.startsWith('  ')) break; open.push(l.slice(2)); }
  if (!open.length) return 'already';
  if (sure && !await sure(open)) return 'no';
  const okFile = join(folder, isStandalone(folder) ? '.cairvio/loosened-ok.json' : (OK_FILE as string));
  mkdirSync(dirname(okFile), { recursive: true });
  const current = existsSync(okFile) ? readFileSync(okFile, 'utf8') : null;
  writeFileSync(okFile, (acceptText as (l: string[], cur: string | null, d: string) => string)(open, current, new Date().toISOString().slice(0, 10)));
  return 'accepted';
}
