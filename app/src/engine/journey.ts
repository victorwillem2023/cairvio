import { LONGEST, UNITS, type Plan, type Unit } from '../shared/journey';
import type { When } from '../shared/rounds';
import { lf, read, write } from './pages';
import { pageOfPiece, pageWith } from './rounds';
import { wroteParts } from './partpages';

// When a part comes stands on the page of the part. Here stands only what belongs to none of them: how long it is, and how it should feel.

export const JOURNEY = 'docs/JOURNEY.md';
const BEGIN = '# Journey\n\nHow long it takes, and how tense you want it, from 1 to 5. When each part comes stands on its own page, behind “journey:”.\n';
const LINE = /^[-*][ \t]+(unit|long|feel)[ \t]*:[ \t]*(.*?)[ \t]*$/i;

export function readPlan(project: string): Plan | null {
  const found = new Map(lf(read(project, JOURNEY)).split('\n').flatMap((l) => { const [, k, v] = LINE.exec(l) ?? []; return k ? [[k.toLowerCase(), v!] as const] : []; }));
  if (!found.size) return null;
  const unit = found.get('unit')?.toLowerCase().replace(/s$/, '') ?? '', long = Math.round(Number(found.get('long')));
  return { unit: Object.hasOwn(UNITS, unit) ? unit as Unit : 'minute', long: long >= 1 && long <= LONGEST ? long : 10, feel: (found.get('feel')?.match(/\d+/g) ?? []).map((n) => Math.min(5, Math.max(1, Number(n)))).slice(0, LONGEST) };
}
/** Every other line of the page stays. */
export function savePlan(project: string, to: Plan, was: Plan | null): Plan {
  if (JSON.stringify(readPlan(project)) !== JSON.stringify(was)) throw Error('The journey was changed somewhere else just now. It stands here as it is now.');
  if (!Object.hasOwn(UNITS, to.unit) || !Number.isInteger(to.long) || to.long < 1 || to.long > LONGEST || !Array.isArray(to.feel) || to.feel.length > LONGEST || !to.feel.every((n) => Number.isInteger(n) && n >= 1 && n <= 5)) throw Error(`A journey is 1 to ${LONGEST} long.`);
  const now: Record<string, string> = { unit: to.unit, long: String(to.long), feel: to.feel.join(' ') }, left = new Set(Object.keys(now));
  const lines = (lf(read(project, JOURNEY)) || BEGIN).replace(/\n+$/, '').split('\n').flatMap((l) => { const k = LINE.exec(l)?.[1]?.toLowerCase(); if (!k) return [l]; if (!left.delete(k)) return []; return [`- ${k}: ${now[k]!}`.trimEnd()]; });
  if (left.size) lines.push(...(left.size === 3 ? [''] : []), ...[...left].map((k) => `- ${k}: ${now[k]!}`.trimEnd()));
  write(project, JOURNEY, `${lines.join('\n')}\n`);
  wroteParts.add(project, [JOURNEY]);
  return readPlan(project)!;
}

/** Puts parts on the line, or takes them off. When one of them was changed meanwhile, none of them moves. */
export function planParts(project: string, to: Record<string, When | null>, was: Record<string, When | null>): void {
  const all = Object.entries(to).map(([key, when]) => {
    if (when && !(when.length === 2 && when.every(Number.isInteger) && when[0] >= 1 && when[1] >= when[0] && when[1] <= LONGEST)) throw Error(`That is outside of the journey. It can be ${LONGEST} long.`);
    const { path, page, piece } = pageOfPiece(project, key), { when: had, ...rest } = piece;
    if (JSON.stringify(had ?? null) !== JSON.stringify(was[key] ?? null)) throw Error(`“${piece.name}” was changed just now. It stands here as it is now.`);
    return { path, page: pageWith(page, when ? { ...rest, when } : rest) };
  });
  for (const { path, page } of all) write(project, path, page);
  wroteParts.add(project, all.map((x) => x.path));
}
