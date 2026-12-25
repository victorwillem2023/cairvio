import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readConfig, updateConfig } from '../../../payload/workflow/tools/lib/config.mjs';
import { OK_FILE, acceptText, looserRules } from '../../../payload/workflow/tools/lib/loosened.mjs';
import { mapProblems, staleNotes, withModuleNote } from '../../../payload/workflow/tools/lib/modules.mjs';
import { PROPOSALS_DIR, listProposals, setState } from '../../../payload/workflow/tools/lib/proposals.mjs';

interface Proposal { number: number; title: string; path: string; state: string; map: unknown }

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
  const standalone = existsSync(join(project, 'cairvio.json')) && !existsSync(join(project, 'workflow', 'config'));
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
    if (standalone) mkdirSync(join(project, '.cairvio'), { recursive: true });
    writeFileSync(join(project, okRel), (acceptText as (l: string[], cur: string | null, d: string) => string)(looser, read(okRel), today));
  }
  writeFileSync(p.path, (setState as (t: string, s: string) => string)(readFileSync(p.path, 'utf8'), `approved ${today}`));
  return 'approved';
}
