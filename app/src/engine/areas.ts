import { mapProblems, withModuleNote, type Module } from '../../../payload/workflow/tools/lib/modules.mjs';
import type { CodeArea, Start } from '../shared/types';
import { ownPlace } from '../shared/ways';

/**
 * How the code of a larger idea is divided from the first day: a folder for each part of the app that can be worked on alone, and
 * which others it may use. A small idea gets none. Written as Cairvio's own map of parts, so an agent reads in each folder what
 * belongs there.
 */

/** Fewer parts than this is a small idea, and one folder holds it. */
const FROM = 3, MOST = 6;
const folder = (v: unknown) => (typeof v === 'string' ? v.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) : '');
const words = (v: unknown, most: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, most) : '');
/** Names that say nothing about what is in there. */
const VAGUE = /^(?:utils?|helpers?|common|shared|misc|core|lib|app|main|game|src|web|server|screens?|ui|data|storage|tests?)$/;

/** The parts that came back, as far as they can be made. A part that uses one that uses it back would be one part, so that line goes. */
export function toAreas(all: Record<string, unknown>[]): CodeArea[] {
  const seen = new Set<string>();
  const found = all.map((r) => ({ name: words(r.name, 30), folder: folder(r.folder), does: words(r.does, 90), uses: Array.isArray(r.uses) ? r.uses.map(folder) : [] }))
    .filter((a) => a.name && a.folder && !VAGUE.test(a.folder) && !seen.has(a.folder) && seen.add(a.folder)).slice(0, MOST);
  if (found.length < FROM) return [];
  const done: CodeArea[] = [];
  for (const a of found) done.push({ ...a, uses: [] });
  for (const [i, a] of found.entries()) for (const u of new Set(a.uses)) {
    if (u === a.folder || !done.some((x) => x.folder === u)) continue;
    done[i]!.uses.push(u);
    if (mapProblems({ list: done.map((x) => ({ name: x.folder, path: x.folder, uses: x.uses })) }).length) done[i]!.uses.pop();
  }
  return done;
}

const listed = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);
/** What stands with the small choices Cairvio made itself. */
export const areasSaid = (all: CodeArea[]) => ({ about: 'How the code is divided', chose: `${listed(all.map((a) => a.name))} each get a folder of their own, so one can change without the others.` });

/** The rules of an app stand apart from its screens; a game made in Godot has its scenes and scripts together. */
export const areaPath = (s: Start, a: CodeArea) => { const own = ownPlace(s); return own === null ? `src/core/${a.folder}` : `${own ? `${own}/` : ''}${a.folder.replaceAll('-', '_')}`; };

export function areasPart(s: Start): string {
  const all = s.weighed?.areas ?? [];
  if (!all.length) return '';
  const cell = (t: string) => t.replaceAll('|', '/');
  return `
## How the code is divided
Each part has a folder of its own, and new files go in the folder of the part they belong to. A new part is one more row here${ownPlace(s) !== null ? '' : ', and one more in .cairvio/arch-modules.json'}.${ownPlace(s) !== null ? '' : ' These folders hold the rules; the screens are in src/web and ask them.'}

| Part | Folder | What it does | May use |
|---|---|---|---|
${all.map((a) => `| ${cell(a.name)} | ${areaPath(s, a)} | ${cell(a.does)} | ${a.uses.map((u) => cell(all.find((x) => x.folder === u)!.name)).join(', ') || 'nothing'} |`).join('\n')}
`;
}

/** The map of parts, and in each folder what it is for. */
export function areaFiles(s: Start): Record<string, string> {
  const all = s.weighed?.areas ?? [];
  if (!all.length) return {};
  const list: Module[] = all.map((a) => ({ name: a.folder, path: areaPath(s, a), uses: a.uses, about: `${a.name}: ${a.does}` })), map = { list, packages: [], wiring: [] };
  return {
    ...(madeWith(s) === 'godot' ? {} : { '.cairvio/arch-modules.json': `${JSON.stringify(map, null, 2)}\n` }),
    ...Object.fromEntries(list.map((m) => [`${m.path as string}/CLAUDE.md`, withModuleNote(null, m, map, m.path as string).replaceAll('`npm run arch -- ', '`cairvio arch ')])),
  };
}
