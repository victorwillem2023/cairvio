import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { readConfig, updateConfig } from '../../../payload/workflow/tools/lib/config.mjs';
import { OK_FILE, acceptText, looserRules } from '../../../payload/workflow/tools/lib/loosened.mjs';
import { mapProblems, staleNotes, withModuleNote } from '../../../payload/workflow/tools/lib/modules.mjs';
import { PROPOSALS_DIR, listProposals, setState } from '../../../payload/workflow/tools/lib/proposals.mjs';

interface Proposal { number: number; title: string; path: string; state: string; map: unknown }

const isStandalone = (folder: string) => existsSync(join(folder, 'cairvio.json')) && !existsSync(join(folder, 'workflow', 'config'));

/** Whether this project ships via pull requests (`session.flow === 'pr'`) instead of committing directly to main. */
export function usesPr(project: string): boolean {
  try {
    if (isStandalone(project)) return (JSON.parse(readFileSync(join(project, 'cairvio.json'), 'utf8')) as { session?: { flow?: string } }).session?.flow === 'pr';
    return (readConfig as (d: string) => { session?: { flow?: string } })(project).session?.flow === 'pr';
  } catch { return false; }
}

/**
 * Approves a waiting architecture proposal directly from the Cairvio window (never callable by an agent).
 * Writes the approved module map, any loosened-rule acceptance, module notes, and marks the proposal approved.
 */
export function approveProposal(project: string, n: number): 'approved' | 'already' {
  const dir = join(project, PROPOSALS_DIR as string);
  const all = (listProposals as (fs: unknown, d: string) => Proposal[])({ existsSync, readdirSync, readFileSync }, dir);
  const p = all.find((x) => x.number === n);
  if (!p) throw Error(`Proposal ${n} isn’t in ${PROPOSALS_DIR as string}.`);
  if (p.state.startsWith('approved')) return 'already';
  if (p.state !== 'waiting') throw Error(`Proposal ${n} is ${p.state} already.`);
  if (!p.map) throw Error(`Proposal ${n} holds no map to approve.`);
  const bad = (mapProblems as (m: unknown) => string[])(p.map);
  if (bad.length) throw Error(`Proposal ${n} has problems and can’t be approved: ${bad.join('; ')}`);
  const today = new Date().toISOString().slice(0, 10);
  const read = (rel: string) => { const f = join(project, rel); return existsSync(f) ? readFileSync(f, 'utf8') : null; };
  const standalone = isStandalone(project);
  const archFile = join(project, '.cairvio', 'arch-modules.json');
  const before = standalone ? (existsSync(archFile) ? JSON.parse(readFileSync(archFile, 'utf8')) : null) : ((readConfig as (d: string) => { modules?: unknown })(project).modules ?? null);
  const looser = (looserRules as (a: unknown, b: unknown, keys: string[]) => string[])({ modules: before }, { modules: p.map }, ['modules']);
  if (standalone) {
    mkdirSync(join(project, '.cairvio'), { recursive: true });
    writeFileSync(archFile, `${JSON.stringify(p.map, null, 2)}\n`);
  } else {
    (updateConfig as (d: string, fn: (c: Record<string, unknown>) => Record<string, unknown>) => void)(project, (c) => ({ ...c, modules: p.map }));
  }
  for (const x of (staleNotes as (m: unknown, r: (f: string) => string | null) => { folder: string; file: string; module: unknown }[])(p.map, read)) {
    mkdirSync(join(project, x.folder), { recursive: true });
    writeFileSync(join(project, x.file), (withModuleNote as (cur: string | null, mod: unknown, m: unknown, folder: string) => string)(read(x.file), x.module, p.map, x.folder));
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
 */
export async function acceptLoosened(folder: string, ask: (cwd: string, args: string[], seconds: number) => Promise<string>): Promise<'accepted' | 'already'> {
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
  const okFile = join(folder, isStandalone(folder) ? '.cairvio/loosened-ok.json' : (OK_FILE as string));
  mkdirSync(dirname(okFile), { recursive: true });
  const current = existsSync(okFile) ? readFileSync(okFile, 'utf8') : null;
  writeFileSync(okFile, (acceptText as (l: string[], cur: string | null, d: string) => string)(open, current, new Date().toISOString().slice(0, 10)));
  return 'accepted';
}
