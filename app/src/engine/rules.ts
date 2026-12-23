import type { Rule, Tried } from '../shared/types';
import { findViolations } from '../../../payload/workflow/tools/lib/boundaries.mjs';
import { matchesAny } from '../../../payload/workflow/tools/lib/glob.mjs';
import type { Graph } from '../../../payload/workflow/tools/lib/graph.mjs';
import { moduleOf, moduleViolations, namedTest } from '../../../payload/workflow/tools/lib/modules.mjs';
import { git } from './changes';

type Layer = Parameters<typeof findViolations>[1][number];
type Map_ = NonNullable<Parameters<typeof moduleViolations>[1]>;
/** What a project says about which code may use which: its layers, and the map of its parts when it has one. */
export interface Kept { layers: Layer[]; map: Map_ | null }

/** The rules as they are in a commit. The places are those Cairvio itself reads them from. */
export async function keptAt(project: string, commit: string): Promise<Kept> {
  const read = async (path: string) => { try { return JSON.parse(await git(project, ['show', `${commit}:${path}`])) as Record<string, unknown>; } catch { return null; } };
  const own = await read('cairvio.json');
  const old = own ? null : await read('workflow/config/rules.json') ?? await read('workflow/config.json');
  const map = (own ? await read('.cairvio/arch-modules.json') : old?.modules) as Map_ | null | undefined;
  const layers = (own ?? old)?.boundaries;
  return { layers: Array.isArray(layers) ? (layers as Layer[]).filter((l) => typeof l?.name === 'string' && typeof l.from === 'string') : [], map: map?.list?.length ? map : null };
}

const OUTSIDE = 'files, network or programs of the computer';

/** The rules in the words of the page. `partOf` gives the name of the part a file is in. */
export function rulesOf(graph: Graph, { layers, map }: Kept, partOf: (file: string) => string): Rule[] {
  const files = [...graph.files.keys()];
  const named = (globs: string[], allow: string[] = []) => [...new Set(files.filter((f) => matchesAny(f, globs) && !matchesAny(f, allow)).map(partOf))].slice(0, 4);
  const broken = findViolations(graph, layers);
  const inMap = map ? moduleViolations(graph, map) : [];
  return [
    ...layers.map((l): Rule => ({ kind: 'never', name: l.name, from: named([l.from], l.except), to: [...named(l.forbid ?? [], l.allow), ...(l.forbidNode ? [OUTSIDE] : []), ...(l.forbidUse ?? [])], broken: broken.filter((b) => b.rule === l.name).length })),
    ...(map?.list ?? []).map((m): Rule => ({ kind: 'only', name: m.name, from: [m.name], to: m.uses ?? [], broken: inMap.filter((b) => b.from === m.name).length })),
  ];
}

/** Lets one file break a rule, in the picture of the code only, and gives back what Cairvio's own check says about it. */
export function breakRule(graph: Graph, { layers, map }: Kept, name: string, kind: Rule['kind'], partOf: (file: string) => string, nameOf: (file: string) => string): Tried | null {
  const files = [...graph.files.keys()];
  const busy = (l: string[]) => l.sort((a, b) => (graph.importedBy.get(b)?.size ?? 0) - (graph.importedBy.get(a)?.size ?? 0));
  const layer = kind === 'never' ? layers.find((l) => l.name === name) : undefined;
  const part = kind === 'only' ? map?.list?.find((m) => m.name === name) : undefined;
  let file: string | undefined, target: string | undefined;
  // A file that has such a line already shows nothing new, so the next one is tried.
  const freeIn = (to: string[]) => (f: string) => to.find((t) => t !== f && !graph.imports.get(f)?.includes(t));
  if (layer) {
    const from = busy(files.filter((f) => matchesAny(f, [layer.from]) && !matchesAny(f, layer.except ?? [])));
    const to = busy(files.filter((f) => matchesAny(f, layer.forbid ?? []) && !matchesAny(f, layer.allow ?? [])));
    const free = freeIn(to);
    file = from.find(free) ?? from[0];
    target = file && free(file);
  } else if (part && map?.list) {
    // the check leaves tests, and the files that put the app together, alone
    const from = busy(files.filter((f) => moduleOf(f, map.list) === part && !namedTest(f) && !matchesAny(f, map.wiring ?? [])));
    const free = freeIn(busy(files.filter((f) => { const m = moduleOf(f, map.list); return m && m !== part && !part.uses?.includes(m.name); })));
    file = from.find(free);
    target = file && free(file);
  }
  if (!file) return null;
  const outside = target ? null : layer?.forbidNode ? 'node:fs' : layer?.forbidUse?.[0];
  if (!target && !outside) return null;
  const add = (from: Map<string, string[]>, to: string) => new Map([...from, [file, [...(from.get(file) ?? []), to]]]);
  const next: Graph = target ? { ...graph, imports: add(graph.imports, target) } : layer?.forbidNode ? { ...graph, nodeImports: add(graph.nodeImports, 'fs') } : { ...graph, uses: add(graph.uses, outside!) };
  const [was, now] = [graph, next].map((g) => (layer ? findViolations(g, [layer]) : moduleViolations(g, map!)).map((v) => v.key));
  const stopped = now!.some((k) => !was!.includes(k));
  return { from: partOf(file), file: nameOf(file), to: target ? partOf(target) : OUTSIDE, target: target ? nameOf(target) : null, stopped };
}
