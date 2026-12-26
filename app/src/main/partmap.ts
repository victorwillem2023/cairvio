import { copyFileSync } from 'node:fs';
import { contentOf } from '../engine/content';
import { groundOf, picturesOf } from '../engine/ground';
import { codeOfParts } from '../engine/partcode';
import { doneNext, editPart, isLook, keepNext, keepParts, makePart, partBack, partNow, removePart, wroteParts, type PartFinder } from '../engine/partpages';
import { pageOfPiece, readNext, readPieces } from '../engine/rounds';
import { handleJourney, type PlaysOf } from './journey';
import { readKept, saveFile } from '../engine/save';
import { gameOf, type IdeaNow } from '../shared/starting';
import type { NextVersion } from '../shared/rounds';
import { kindsOf, NOTHING_KEPT, VIEWS, type Block, type Edit, type KeptChange, type MapGroup, type MapKept, type MapNow, type NewPart, type Spot, type ViewKey } from '../shared/partmap';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Only what has the right shape comes through, so a damaged file or window never breaks the page. */
const each = <T>(v: unknown, how: (v: unknown) => T | null): Record<string, T> => Object.fromEntries(Object.entries(isObject(v) ? v : {}).flatMap(([k, x]) => { const is = k.length <= 120 && k !== '__proto__' ? how(x) : null; return is === null ? [] : [[k, is]]; }));
const spot = (v: unknown): Spot | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Math.abs(n) < 1e6) ? [Math.round(v[0] as number), Math.round(v[1] as number)] : null);
const text = (most: number) => (v: unknown) => (typeof v === 'string' && v.length <= most ? v : null);
const blocks = (v: unknown): Block[] | null => (Array.isArray(v) ? v.slice(0, 60).flatMap((b) => (isObject(b) && typeof b.b === 'string' && b.b.length < 100 ? [{ b: b.b, ...(b.wide === true ? { wide: true as const } : {}), ...(b.off === true ? { off: true as const } : {}) }] : [])) : null);
const views = (v: unknown): ViewKey[] => VIEWS.filter((x) => Array.isArray(v) && v.includes(x));
const group = (v: unknown): MapGroup[] => (isObject(v) && typeof v.key === 'string' && /^[a-z][a-z0-9_]{0,59}$/.test(v.key) && typeof v.name === 'string' && v.name.trim() && v.name.length <= 40 ? [{ key: v.key, name: v.name.trim(), ...(v.meets === true ? { meets: true as const } : {}) }] : []);
/** So many sessions of one part are remembered: its picture comes from the newest. */
const WORK = 12;
function keptOf(v: unknown): MapKept {
  if (!isObject(v)) return NOTHING_KEPT;
  return {
    at: each(v.at, spot), blocks: each(v.blocks, blocks), on: views(v.on), later: each(v.later, text(400)), groups: Array.isArray(v.groups) ? v.groups.flatMap(group) : [],
    work: each(v.work, (l) => (Array.isArray(l) ? l.filter((s): s is string => typeof s === 'string').slice(-WORK) : null)), ...(v.quiet === true ? { quiet: true as const } : {}), ...(Array.isArray(v.shelves) ? { shelves: v.shelves.flatMap((s) => text(200)(s) ?? []).slice(0, 12) } : {}),
  };
}
/** What is null in the change is forgotten. */
const merged = <T>(was: Record<string, T>, by: unknown, how: (v: unknown) => T | null) => { const gone = isObject(by) ? Object.keys(by).filter((k) => by[k] === null) : []; return Object.fromEntries(Object.entries({ ...was, ...each(by, how) }).filter(([k]) => !gone.includes(k))); };

export class MapShelf {
  constructor(private readonly file: string) {}
  private all(): Loose {
    const kept = readKept(this.file);
    if (kept === null) return {};
    try { const all: unknown = JSON.parse(kept); if (isObject(all)) return all; } catch { /* the next save would write over it */ }
    copyFileSync(this.file, `${this.file}.broken`);
    return {};
  }
  of(project: string): MapKept { const all = this.all(); return Object.hasOwn(all, project) ? keptOf(all[project]) : NOTHING_KEPT; }
  change(project: string, by: KeptChange): MapKept {
    const all = this.all(), was = Object.hasOwn(all, project) ? keptOf(all[project]) : NOTHING_KEPT, { quiet: _, ...rest } = was;
    const quiet = by.quiet ?? was.quiet, more = group(by.group), { work } = by;
    const groups = more.length && was.groups.some((g) => g.key === more[0]!.key) ? was.groups.map((g) => (g.key === more[0]!.key ? more[0]! : g)) : [...was.groups, ...more];
    const now = keptOf({
      ...rest, at: merged(was.at, by.at, spot), blocks: merged(was.blocks, by.blocks, blocks), on: by.on ? views(by.on) : was.on, later: { ...was.later, ...each(by.later, text(400)) },
      ...(by.shelves === undefined ? {} : { shelves: by.shelves ?? undefined }),
      groups, ...(quiet === true ? { quiet: true } : {}),
      work: isObject(work) && typeof work.key === 'string' && typeof work.session === 'string' ? { ...was.work, [work.key]: [...(was.work[work.key] ?? []).filter((s) => s !== work.session), work.session] } : was.work,
    });
    saveFile(this.file, JSON.stringify({ ...all, [project]: now }));
    return now;
  }
  forget(project: string) { const { [project]: gone, ...all } = this.all(); if (gone !== undefined) saveFile(this.file, JSON.stringify(all)); }
}

/** `mayChange`: refuses where nothing may be written. `start`: the idea it began with. `game`: whether its files are those of a game, which gives the groups their names. */
interface Needs { file: string; written: string; known: (project: string) => string; mayChange: (project: string) => string; start: (project: string) => IdeaNow | undefined; /** The project with the repos it is built on. */ family: (project: string) => Promise<Parameters<typeof codeOfParts>[1]>; game: (project: string) => Promise<boolean>; think: PartFinder; plays: PlaysOf }

/** The map of a project and the pages of its parts. */
export function handlePartMap(handle: Handle, { file, written, known, mayChange, start, game: files, think, family, plays }: Needs) {
  // the parts say it best: a game doesn't turn into an app when it gets more files
  const byParts = (project: string) => { const kinds = new Set(readPieces(project).pieces.map((p) => p.kind)); return ['mechanic', 'place', 'quest'].some((k) => kinds.has(k)) || (['action', 'page'].some((k) => kinds.has(k)) ? false : null); };
  const begunAsGame = (project: string) => { const idea = start(project); return !!idea && gameOf(idea); };
  const game = async (project: string) => byParts(project) ?? (begunAsGame(project) || files(project).catch(() => false));
  const shelf = new MapShelf(file);
  wroteParts.in(written);
  /** The same question twice at once is one question: it costs some of the person's plan. */
  const asked = new Map<string, ReturnType<PartFinder>>();
  handle('map', async (project: string): Promise<MapNow> => ({ ...readPieces(known(project)), game: await game(project), kept: shelf.of(project), next: readNext(project) }));
  const codeNow = async (project: string) => codeOfParts(readPieces(project).pieces, await family(project), await game(project));
  handle('map-code', (project: string) => codeNow(known(project)));
  handle('map-content', async (project: string, mark: string) => { const now = await contentOf(known(project)); return now.mark === mark ? null : now; });
  handle('map-ground', (project: string, file: string, part?: string) => groundOf(known(project), String(file), part));
  handle('map-pictures', (project: string, files: string[]) => picturesOf(known(project), Array.isArray(files) ? files.map(String) : []));
  handleJourney(handle, { known, mayChange, plays });
  handle('map-next', (project: string, to: NextVersion, was: NextVersion | null) => keepNext(mayChange(project), to, was));
  handle('map-finish', (project: string, was: NextVersion) => doneNext(mayChange(project), was));
  handle('map-part', (project: string, key: string) => partNow(known(project), key));
  handle('map-make', (project: string, part: NewPart) => makePart(mayChange(project), part));
  handle('map-edit', async (project: string, key: string, edit: Edit) => {
    mayChange(project);
    // without git, or with code that can't be read, the step still moves: then nothing is said about the code
    const code = isLook(edit) || 'meet' in edit ? await codeNow(project).catch(() => undefined) : undefined, printOf = (k: string) => code?.[k]?.print || undefined;
    const seen = 'meet' in edit ? `${printOf(key) ?? '-'} ${printOf(edit.meet) ?? '-'}` : pageOfPiece(project, key).piece.code !== 'none' ? printOf(key) : undefined;
    return editPart(project, key, edit, seen);
  });
  handle('map-back', (project: string, key: string) => partBack(mayChange(project), key));
  handle('map-remove', (project: string, key: string) => removePart(mayChange(project), key));
  handle('map-keep', (project: string, change: KeptChange) => shelf.change(known(project), isObject(change) ? change : {}));
  handle('map-think', async (project: string) => {
    const had = asked.get(known(project));
    if (had) return had;
    const now = game(project).then((g) => think(project, kindsOf(g))).finally(() => asked.delete(project));
    asked.set(project, now);
    return now;
  });
  handle('map-leave', (project: string) => keepParts(mayChange(project)));
  return { forget: (project: string) => shelf.forget(project), kinds: async (project: string) => { const g = await game(project); return { game: g, kinds: kindsOf(g, shelf.of(project).groups) }; } };
}
