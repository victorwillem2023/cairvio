import type { Sound } from './sounds';
import type { Placed } from './tale';

/** More than this many are shown a part at a time. */
export const MANY = 24;
/** A part of the game, with what belongs to it. */
export interface Part<T> { name: string; all: T[] }

/** The same place, also when it is written a little differently. */
export const placeKey = (place: string) => place.replace(/\s+/g, ' ').trim().toLowerCase();
const put = <T>(parts: Map<string, Part<T>>, name: string, it: T) => { const key = placeKey(name), had = parts.get(key); if (had) had.all.push(it); else parts.set(key, { name, all: [it] }); };

/** One that is too long to look through is cut in pieces. */
const cut = <T>(p: Part<T>): Part<T>[] => (p.all.length <= 2 * MANY ? [p] : Array.from({ length: Math.ceil(p.all.length / MANY) }, (_, i) => ({ name: `${p.name}, ${i * MANY + 1} to ${Math.min(p.all.length, (i + 1) * MANY)}`, all: p.all.slice(i * MANY, (i + 1) * MANY) })));

/** The story by the places it happens in, in the order it gets there. A place with one scene is no part of its own. */
export function placesIn(scenes: Placed[]): Part<Placed>[] {
  const parts = new Map<string, Part<Placed>>();
  for (const s of scenes) put(parts, s.place.replace(/\s+/g, ' ').trim(), s);
  const own = [...parts].filter(([key, p]) => key && p.all.length > 1).map(([, p]) => p), had = new Set(own.flatMap((p) => p.all));
  const rest = scenes.filter((s) => !had.has(s));
  if (!rest.length) return own.flatMap(cut);
  const name = own.length ? 'Other places' : 'The story', same = own.find((p) => p.name.toLowerCase() === name.toLowerCase());
  return (same ? own.map((p) => (p === same ? { ...p, all: [...p.all, ...rest] } : p)) : [...own, { name, all: rest }]).flatMap(cut);
}

/** Folders that say what kind of file is in them, and not which part of the game it is. */
const KINDS = /^(?:src|source|scripts?|scenes?|code|game|app|assets|lib|res|resources|godot|unity|project)$/i;
const word = (name: string) => name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim().replace(/^(?:..?$|.)/, (c) => c.toUpperCase());
/** The sounds by the part of the game that plays them: its folder, or its file when they all stand in one folder. One that is heard in two parts is in both. */
export function areasOf(sounds: Sound[]): Part<Sound>[] {
  const by = (nameOf: (file: string) => string) => {
    const parts = new Map<string, Part<Sound>>();
    for (const s of sounds) for (const name of new Set(s.used.flatMap((u) => (u.how === 'code' ? nameOf(u.at) : [])))) put(parts, name, s);
    return [...parts.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const folders = by((file) => word(file.split('/').slice(0, -1).find((f) => !KINDS.test(f)) ?? '') || 'Everywhere'), told = sounds.filter((s) => s.used.length && !s.used.some((u) => u.how === 'code')), unused = sounds.filter((s) => !s.used.length);
  return [...(folders.length > 1 ? folders : by((file) => word(file.split('/').at(-1)!))), ...(told.length ? [{ name: 'In the story', all: told }] : []), ...(unused.length ? [{ name: 'Not used yet', all: unused }] : [])];
}

/** The sound below a scene when that is another one on another way there. No sound can have this name. */
export const DEPENDS = 'same';
/** What goes on below each scene: its own, or what the scenes before it left on. Empty is silence. */
export function belowAll(scenes: Placed[]): Map<string, string> {
  const by = new Map(scenes.map((s) => [s.key, s])), all = new Map(scenes.map((s) => [s.key, new Set<string>(s.under ? [s.under === 'none' ? '' : s.under] : s === scenes[0] ? [''] : [])]));
  // each scene hands on what it can have below it, until nothing new arrives anywhere
  const todo = [...scenes];
  for (let s = todo.pop(); s; s = todo.pop()) for (const g of s.go) {
    const n = by.get(g.to), has = n && all.get(n.key)!, had = has?.size;
    if (!n || n.under) continue;
    for (const u of all.get(s.key)!) has!.add(u);
    if (has!.size > had!) todo.push(n);
  }
  return new Map([...all].map(([key, u]) => [key, u.size > 1 ? DEPENDS : [...u][0] ?? '']));
}

/** Every word the person types has to be in it somewhere. */
export const finds = (typed: string, ...text: string[]) => { const all = text.join(' ').toLowerCase().replace(/_/g, ' '); return typed.toLowerCase().replace(/_/g, ' ').split(/\s+/).every((w) => all.includes(w)); };
