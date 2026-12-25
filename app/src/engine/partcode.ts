import { createHash } from 'node:crypto';
import type { CodeMap } from '../shared/code-map';
import { NOTHING } from '../shared/content';
import type { CodeFile, PartCode } from '../shared/partcode';
import type { Piece } from '../shared/rounds';
import type { Linked } from '../shared/types';
import { git, treeOf } from './changes';
import { codeMapOf } from './code-map';
import { contentOf } from './content';

// Ties each part to its real code. Only what stands in the folders counts, uncommitted work too, and no agent is asked.

/** Words that say what sort of file it is, and not which part it is about. */
const SORT = new Set('a an the and of in on to controller system page screen view manager component scene state script handler service store model module use ui index main game play player logic'.split(' '));
const wordsOf = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** "SwimController", "swim_system" and "Swim" are all about swimming. With nothing left, the whole name counts. */
const about = (t: string) => { const all = wordsOf(t), some = all.filter((w) => !SORT.has(w)); return (some.length ? some : all).join(' '); };
const whole = (t: string) => wordsOf(t).join(' ');
/** More places than this with the same name, and it is an ordinary word and not this part. */
const ORDINARY = 6;
/** So short a name says nothing. */
const SHORT = 3;
const hash = (t: string) => createHash('sha1').update(t).digest('hex').slice(0, 12);
const clean = (p: string) => p.trim().replace(/^`|`$/g, '').replaceAll('\\', '/').replace(/^\.?\/+|\/+$/g, '');

interface Known { map: CodeMap; /** What each file holds, by its folder and path. */ blobs: ReadonlyMap<string, string>; /** The files of items, quests and shops, and which names which. */ data?: DataFiles }
interface DataFiles { files: readonly string[]; uses: readonly (readonly [string, string])[] }
const nameOf = (f: CodeFile) => `${f.folder}\n${f.path}`;

interface Tied { id: number; folder: string; repo: string; path: string }
/** Every file and folder by what its name is about, and the files in it. */
function byName(files: readonly Tied[]): Map<string, Map<string, Tied[]>> {
  const named = new Map<string, Map<string, Tied[]>>();
  for (const f of files) {
    const parts = f.path.split('/');
    parts.forEach((name, i) => {
      const bare = i === parts.length - 1 ? name.replace(/\..*$/, '') : name, place = `${f.folder}\n${parts.slice(0, i + 1).join('/')}`;
      for (const is of new Set([whole(bare), about(bare)])) {
        if (is.length < SHORT) continue;
        const places = named.get(is) ?? new Map<string, Tied[]>(), at = places.get(place);
        if (at) at.push(f); else places.set(place, [f]);
        named.set(is, places);
      }
    });
  }
  return named;
}
/** Which files are whose. A file can belong to more than one part. */
export function tied(pieces: readonly Piece[], { map, blobs, data = { files: [], uses: [] } }: Known): Record<string, PartCode> {
  const files = map.places.flatMap((p) => { const folder = p.file && map.repos[p.repo]?.folder; return folder ? [{ id: p.id, folder, repo: map.repos[p.repo]!.name, path: p.path }] : []; });
  // what is no code, such as the items of a game, only counts where no code does
  const code = new Set(files.map(nameOf)), repoOf = new Map(map.repos.map((r) => [r.folder, r.name])), rest = new Map<string, (typeof files)[number]>();
  for (const [k] of blobs) { const [folder = '', path = ''] = k.split('\n'); if (!code.has(k)) rest.set(k, { id: -1 - rest.size, folder, repo: repoOf.get(folder) ?? '', path }); }
  const named = byName(files), filled = byName(data.files.flatMap((k) => rest.get(k) ?? []));
  const mine = new Map<string, { how: PartCode['how']; files: typeof files; gone: string[]; asked: string }>();
  for (const p of pieces) {
    const said = p.code === 'none' ? null : p.code?.split(',').map(clean).filter(Boolean) ?? [];
    if (!said) continue;
    if (said.length) {
      const gone: string[] = [], found = new Set<(typeof files)[number]>();
      for (const s of said) {
        // a repo can stand in front of it, when the project is made of more than one
        const here = (f: Tied) => [f.path, `${f.repo}/${f.path}`].some((path) => path === s || path.startsWith(`${s}/`)), some = files.filter(here), its = some.length ? some : [...rest.values()].filter(here);
        if (its.length) its.forEach((f) => found.add(f)); else gone.push(s);
      }
      mine.set(p.key, { how: 'page', files: [...found], gone, asked: `page ${said.join()}` });
      continue;
    }
    // the name as it is; "The tide" is only looked for as "tide" when nothing has the whole name
    const by = (how: (t: string) => string, l = named) => new Map([how(p.name), how(p.key)].flatMap((n) => [...l.get(n) ?? []])), places = [by(whole), by(about), by(whole, filled)].find((l) => l.size) ?? new Map<string, Tied[]>();
    if (places.size && places.size <= ORDINARY) mine.set(p.key, { how: 'name', files: [...new Set([...places.values()].flat())], gone: [], asked: `name ${p.name}` });
  }
  const owners = new Map<number, string[]>();
  for (const [key, m] of mine) for (const f of m.files) { const l = owners.get(f.id); if (l) l.push(key); else owners.set(f.id, [key]); }
  const of = new Map(pieces.map((p) => [p.key, p])), uses = new Map<string, Set<string>>();
  /** One stands in the other: then they are the same thing, seen from nearer. */
  const holds = (a: string, b: string) => { const seen = new Set<string>(); for (let up = of.get(b)?.within; up && !seen.has(up); up = of.get(up)?.within) { if (up === a) return true; seen.add(up); } return false; };
  const between = [...map.uses, ...data.uses.flatMap(([a, b]): [number, number][] => { const [x, y] = [rest.get(a), rest.get(b)]; return x && y ? [[x.id, y.id]] : []; })];
  for (const [from, to] of between) for (const a of owners.get(from) ?? []) for (const b of owners.get(to) ?? []) {
    // a file they share says nothing about one using the other
    if (a === b || owners.get(to)!.includes(a) || owners.get(from)!.includes(b) || holds(a, b) || holds(b, a)) continue;
    uses.set(a, (uses.get(a) ?? new Set()).add(b));
  }
  return Object.fromEntries([...mine].map(([key, m]) => {
    const list = m.files.map(({ folder, path }) => ({ folder, path })).sort((a, b) => (nameOf(a) < nameOf(b) ? -1 : 1));
    // the place of the folder differs on another computer, so only the name of the repo counts
    const holdsNow = m.files.map((f) => `${f.repo}/${f.path} ${blobs.get(nameOf(f)) ?? ''}`).sort().join('\n');
    return [key, { files: list, how: m.how, gone: m.gone, uses: [...uses.get(key) ?? []].sort(), print: list.length ? `${hash(m.asked)}-${hash(holdsNow)}` : '' }];
  }));
}

type Family = Pick<Linked, 'name' | 'path' | 'at' | 'root'>[];
async function blobsOf(folder: string): Promise<[string, string][]> {
  const tree = (await treeOf(folder)).trim(), inside = (await git(folder, ['rev-parse', '--show-prefix'])).trim();
  return (await git(folder, ['ls-tree', '-r', '-z', '--full-tree', tree])).split('\0').flatMap((l): [string, string][] => {
    const [, blob, path] = /^\S+ \S+ (\S+)\t([\s\S]+)$/.exec(l) ?? [];
    return blob && path!.startsWith(inside) ? [[`${folder}\n${path!.slice(inside.length)}`, blob]] : [];
  });
}
/** The files that hold what a game is filled with. When they can't be read, the code still counts. */
async function dataOf(folder: string): Promise<DataFiles> {
  const { things, ties } = await contentOf(folder).catch(() => NOTHING), at = (id: number) => `${folder}\n${things[id]!.file}`;
  const uses = new Map(ties.flatMap((t): [string, [string, string]][] => { const [a, b] = [at(t.from), at(t.to)]; return a === b ? [] : [[`${a}\n${b}`, [a, b]]]; }));
  return { files: [...new Set(things.map((t) => at(t.id)))], uses: [...uses.values()] };
}
/** The code of every part as it is now. `family`: the project with the repos it is built on. `game`: its data files count too. */
export async function codeOfParts(pieces: readonly Piece[], family: Family, game = true): Promise<Record<string, PartCode>> {
  if (!pieces.length) return {};
  const map = await codeMapOf(family), here = map.repos.flatMap((r) => (r.folder && !r.unread ? [r.folder] : []));
  // what can't be read may hold what a page names, so then nothing is called gone
  const unsure = map.repos.some((r) => r.unread || !r.folder), [blobs, data] = await Promise.all([Promise.all(here.map(blobsOf)), Promise.all(game ? here.map(dataOf) : [])]);
  const now = tied(pieces, { map, blobs: new Map(blobs.flat()), data: { files: data.flatMap((d) => d.files), uses: data.flatMap((d) => d.uses) } });
  return unsure ? Object.fromEntries(Object.entries(now).map(([k, c]) => [k, { ...c, gone: [] }])) : now;
}
