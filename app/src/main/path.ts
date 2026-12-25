import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathFacts, toSend, type Around } from '../engine/path';
import { readKept, saveFile } from '../engine/save';
import { printOf, type PathNow, type Quiet } from '../shared/path';
import type { Drawing, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
type Kept = Omit<PathNow, 'facts'>;
const NOTHING: Kept = { later: {} };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const quietOf = (v: unknown): Quiet | null => (isObject(v) && typeof v.print === 'string' && typeof v.built === 'number' ? { print: v.print, built: v.built, ...(v.done === true ? { done: true as const } : {}) } : null);
function keptOf(v: unknown): Kept {
  if (!isObject(v)) return NOTHING;
  const rest = quietOf(v.rest);
  return { later: Object.fromEntries(Object.entries(isObject(v.later) ? v.later : {}).flatMap(([k, q]) => { const is = quietOf(q); return is ? [[k, is]] : []; })), ...(rest ? { rest } : {}), ...(typeof v.cover === 'string' ? { cover: v.cover } : {}) };
}

/** What the person said about the path of each project. It says nothing about the project itself, so it stays out of its folder. */
export class PathShelf {
  constructor(private readonly file: string) {}
  private all(): Record<string, unknown> {
    const text = readKept(this.file);
    if (text === null) return {};
    try { const all: unknown = JSON.parse(text); if (isObject(all)) return all; } catch { /* the next save would write over it */ }
    copyFileSync(this.file, `${this.file}.broken`);
    return {};
  }
  of(project: string): Kept { const all = this.all(); return Object.hasOwn(all, project) ? keptOf(all[project]) : NOTHING; }
  change(project: string, how: (was: Kept) => Kept) { const all = this.all(); saveFile(this.file, JSON.stringify({ ...all, [project]: how(keptOf(Object.hasOwn(all, project) ? all[project] : null)) }, null, 2)); }
  forget(project: string) { const { [project]: gone, ...all } = this.all(); if (gone !== undefined) saveFile(this.file, JSON.stringify(all, null, 2)); }
}

/** What the program knows of a project: `sessions` are those of every project. */
export interface About extends Omit<Around, 'built' | 'drawn'> { sessions: SessionInfo[]; drawings: Drawing[] }
interface Needs { file: string; known: (project: string) => string; /** Opens the folder with this file in it. */ show: (file: string) => void; about: (project: string) => Promise<About>; /** Another one in a test. */ facts?: typeof pathFacts }

/** The path from idea to finished on the page of a project. */
export function handlePath(handle: Handle, { file, known, show, about, facts = pathFacts }: Needs): PathShelf {
  const shelf = new PathShelf(file);
  const now = async (project: string): Promise<PathNow> => {
    const { sessions, drawings, ...is } = await about(project);
    const built = sessions.filter((s) => s.project === project && s.stages.includes('commit')).length, drawn = drawings.filter((d) => d.shape === 'screen' && d.rounds.some((r) => r.versions.length)).length;
    return { facts: await facts(project, { ...is, built, drawn }), ...shelf.of(project) };
  };
  handle('path', (project: string) => now(known(project)));
  handle('path-cover', (project: string, key: unknown) => {
    if (typeof key === 'string' && key.length < 300) shelf.change(known(project), (k) => ({ ...k, cover: key }));
    return now(known(project));
  });
  handle('path-show', (project: string) => {
    const it = toSend(known(project));
    if (!it) throw Error('That file isn’t there anymore.');
    show(join(project, it.path));
  });
  const quiet = async (project: string, id: unknown, print: unknown, how: (is: PathNow, print: string) => Partial<Kept> & { as: Quiet }) => {
    const is = await now(known(project));
    if (typeof id === 'string' && id.length < 120 && typeof print === 'string' && print.length < 400) { const { as, ...more } = how(is, print); shelf.change(project, (k) => ({ ...k, ...more, later: { ...k.later, [id]: as } })); }
    return now(project);
  };
  handle('path-later', (project: string, id: unknown, print: unknown) => quiet(project, id, print, (is, on) => ({ as: { print: on, built: is.facts.built }, rest: { print: printOf(is), built: is.facts.built } })));
  handle('path-done', (project: string, id: unknown, print: unknown) => quiet(project, id, print, (is, on) => ({ as: { print: on, built: is.facts.built, done: true } })));
  return shelf;
}
