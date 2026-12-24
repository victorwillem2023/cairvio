import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import type { Find, FindKind } from '../shared/types';
import { git, mainOf, nameOf, namesAt } from './changes';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { MEDIA, type Piece, piecesOf, treeAt, wholeOf } from './pieces';
import { holdsHome, holdsKey } from './scripts';
import { filesAt } from './shape';
import { alikeName, isName } from './wanted';

// What of a project could be of use in another one. Everything a project makes stays in that project; this only makes a list of what
// could go on the shelf. It is filled after a piece of work is on main, or by a press, and nobody is asked anything for it.

/** What a reading gives back, before it is known in which project it was. */
export type Seen = Pick<Find, 'kind' | 'name' | 'does' | 'files' | 'pack' | 'shows'>;
/** One reading of the pieces. `there`: names that are kept, found or refused already. */
export type Finder = (folder: string, pieces: Piece[], there: string[], most: number) => Promise<Seen[]>;

/** How many a quiet look may add, and how many a press. */
export const QUIETLY = 3, PRESSED = 6;
const MOST = { given: 6, copy: 40 };

const text = { type: 'string' } as const;
const FOUND = list({ kind: { type: 'string', enum: ['part', 'system', 'script', 'media'] }, name: text, does: text, files: { type: 'array', items: text }, shows: text }, ['kind', 'name', 'does', 'files']);
const says = (p: Piece) => (p.kind === 'media' ? `${p.path} | ${Math.round(p.size / 1000)} kB`
  : `${p.path} | ${p.kind === 'package' ? 'a package the owner made' : `${p.kind === 'folder' ? `folder with ${p.files.length} files, ` : ''}${p.size} lines`} | used by ${p.usedBy.length} files${p.kind === 'package' ? '' : ` | needs ${p.along} other files of this project`}${p.gives.length ? ` | gives ${p.gives.join(', ')}` : ''}`);
export const finderPrompt = (pieces: Piece[], there: string[], most: number) => `Someone makes more than one app or game. Say what of this project they could use again in another one. They don't read code.
${DATA}
Worth it: something whole that does one clear job, that another project would otherwise build again, and that comes loose without most of this project. A route planner, a map view, a save system, a date picker, a script that prepares data, a character with its movements.
Not worth it: small helpers, settings, types, texts, what a well known free package does as well, a page that only makes sense here, and what is on the list of names below. When in doubt, leave it out. Most projects have none to three, and none is a good answer.
Look for the work it does, and not for how many files use it: what nearly every file uses is mostly types, state or screens. A clear job that needs many other files still counts, because an agent makes it loose later.
A folder stands for all its files. Name the folder when it does that one job as a whole, and only the files that do it when it holds more.
A package the owner made comes loose already, so it is worth it when it does a clear job for another project. Its code can be missing here: then judge by the files that use it.
Open the files before you name them. At most ${most}, the most useful first.

- "kind": "part" for a piece of an app, "system" for something larger that a project fills with its own content, "script" for a job somebody runs, "media" for pictures, sprites, models or sound.
- "name": what it is, in 1 to 3 plain words, like "Router".
- "does": what it does for the owner, one sentence of at most 16 plain words. No file names or code.
- "files": the files that make it, the most important first, exactly as they stand in the list below, or a file in a folder of that list. For a package only its line. At most ${MOST.given}.
- "shows": only for code whose answer can be drawn on flat paper, like a route, a map, a layout or a level, and when the app hides that answer among other things, so a change in it is hard to see there. Say what a person would see, in at most 8 plain words, like "the route it picks on a map". Leave it out for lists, texts, numbers, buttons and pages.

${fence('names that are there already', there.join('\n') || 'none')}
${fence('files', pieces.map(says).join('\n'))}`;

/** Only what points at files that were shown, under a name nobody has yet. */
export function toSeen(out: unknown, pieces: Piece[], there: string[], most: number): Seen[] {
  const known = new Map(pieces.map((p) => [p.path, p.files])), inside = new Set(pieces.flatMap((p) => p.files)), taken = [...there];
  return rows(out).flatMap((r): Seen[] => {
    const kind = (['part', 'system', 'script', 'media'] as const).find((k) => k === r.kind);
    const line = (v: unknown, n: number) => words(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, n), name = line(r.name, 32), does = line(r.does, 160);
    const said = (Array.isArray(r.files) ? r.files : []).filter((f): f is string => typeof f === 'string').slice(0, MOST.given);
    const own = pieces.find((p) => p.kind === 'package' && said.includes(p.path)), pack = own ? { name: own.path.slice(8), from: own.from! } : undefined;
    // a package comes as a whole, so nothing of this project goes with it
    const files = pack ? [] : [...new Set(said.flatMap((f) => known.get(f) ?? (inside.has(f) ? [f] : [])))].slice(0, MOST.copy);
    if (!kind || !isName(name) || !does || !(files.length || pack) || holdsKey(does) || holdsHome(does) || taken.some((n) => alikeName(n, name))) return [];
    taken.push(name);
    const shows = kind === 'part' || kind === 'system' ? line(r.shows, 80) : '';
    return [{ kind, name, does, files, ...(pack ? { pack } : {}), ...(shows && !holdsKey(shows) && !holdsHome(shows) ? { shows } : {}) }];
  }).slice(0, most);
}
export const finder = (query: OneShot, env?: Record<string, string | undefined>): Finder => async (folder, pieces, there, most) =>
  toSeen(await readOnce(query, folder, finderPrompt(pieces, there, most), FOUND, { model: 'sonnet', maxTurns: 25, ...(env ? { env } : {}) }, 5), pieces, there, most);

export const findId = (project: string, name: string) => createHash('sha256').update(`${project}\n${name.toLowerCase()}`).digest('hex').slice(0, 12);

/** What a project gives now. `since`: the commit of the last look; then only what changed after it counts. Null: there was nothing to look at. */
export async function lookFor(project: string, find: Finder, there: string[], since?: string): Promise<{ at: string; finds: Find[]; read: boolean }> {
  const at = (await git(project, ['rev-parse', '--verify', `${await mainOf(project)}^{commit}`])).trim();
  if (since === at) return { at, finds: [], read: false };
  const changed = since ? await git(project, ['diff', '--name-only', '-z', '--no-renames', '--diff-filter=AM', since, at]).then((t) => new Set(t.split('\0').filter(Boolean)), () => undefined) : undefined;
  const pieces = await piecesOf(project, at, changed);
  if (!pieces.length) return { at, finds: [], read: false };
  const [seen, names] = await Promise.all([find(project, pieces, there, since ? QUIETLY : PRESSED), namesAt(project, at)]);
  return {
    at, read: true, finds: seen.map((s) => {
      const own = new Set(s.files), about = pieces.filter((p) => (s.pack ? p.path === `package:${s.pack.name}` : p.files.length && p.files.every((f) => own.has(f))));
      const used = [...new Set(about.flatMap((p) => p.usedBy).filter((f) => !own.has(f)).map((f) => nameOf(f, names)))].slice(0, 4);
      return { id: findId(project, s.name), project, ...s, used };
    }),
  };
}

/** The finds whose files are still on main. One without files is known by its name alone. */
export async function stillThere(project: string, finds: Find[]): Promise<Find[]> {
  if (!finds.some((f) => f.files.length)) return finds;
  const tree = await treeAt(project, await mainOf(project));
  return finds.filter((f) => !f.files.length || tree.has(f.files[0]!));
}

const TERMS = /^(?:licen[cs]e|copying|notice)(?:[-.][\w.-]+)?$/i;
const NAMED: [RegExp, string][] = [[/affero general public/i, 'AGPL'], [/lesser general public/i, 'LGPL'], [/general public licen[cs]e/i, 'GPL'], [/apache license/i, 'Apache 2.0'], [/mozilla public/i, 'MPL'], [/permission is hereby granted, free of charge/i, 'MIT'], [/redistribution and use in source and binary/i, 'BSD'], [/permission to use, copy, modify,? and\/or distribute/i, 'ISC'], [/this is free and unencumbered software/i, 'Unlicense'], [/cc0 1\.0/i, 'CC0']];
/** The licences that stand above these files in their project: at its top, or in a folder around one of them. `name`: null when there is one that isn't known by its words. */
export async function termsOf(project: string, files: string[]): Promise<{ name?: string | null; files: Map<string, string> }> {
  const around = new Set(['.']);
  for (const f of files) for (let d = posix.dirname(f); d !== '.' && d !== '/'; d = posix.dirname(d)) around.add(d);
  const found = await filesAt(project, await mainOf(project), (f) => (around.has(posix.dirname(f)) && TERMS.test(posix.basename(f)) && !/\.(?:[cm]?[jt]sx?|py|rs|go)$/i.test(f)) || f === 'package.json');
  let said: unknown;
  try { said = (JSON.parse(found.get('package.json') ?? '{}') as { license?: unknown }).license; } catch { /* then it says nothing */ }
  found.delete('package.json');
  // the one closest to the files counts
  const near = [...found].filter(([f]) => !/^notice/i.test(posix.basename(f))).sort(([a], [b]) => b.split('/').length - a.split('/').length)[0];
  // some name others further on, so its title goes first
  if (near) return { name: [near[1].trim().slice(0, 200), near[1]].flatMap((t) => NAMED.find(([r]) => r.test(t))?.[1] ?? [])[0] ?? null, files: found };
  return { ...(typeof said === 'string' && /^[\w.+() -]{2,40}$/.test(said) && !/^(?:unlicensed|see licen)/i.test(said) ? { name: said } : {}), files: found };
}

/** On Windows a name with one of these can point outside the folder it is written in. */
const stays = (path: string) => !/[\\:]/.test(path) && !path.startsWith('/') && path.split('/').every((s) => s && s !== '..' && s !== '.');

/** How many files it can't do without and that are too many to bring: then a loose copy is made first. */
export const missingOf = async (find: Find) => (find.pack || !find.files.length ? 0 : (await wholeOf(find.project, find.files)).missing);

const NOTE = 'READ-FIRST.md';
/** The files of a find with the few they need, as they are on its main, in a folder of another session. Never one with a key in it. A note goes first when they are not all there is to it. */
export async function copyTo(find: Find, folder: string): Promise<string[]> {
  if (find.pack) {
    const { name, from } = find.pack;
    return layIn([[NOTE, `# ${name}

This is a package of its own, made by the owner of both projects. Nothing is copied: a project uses it by naming it in "dependencies" of package.json, as

    ${JSON.stringify(name)}: ${JSON.stringify(from)}

There can be a newer version by now: its tags say so. Once it is installed, its own README says how it works. Installing one that isn't public needs the account of the owner. A project that isn't made with npm can't take it in this way.
${find.used.length ? `\nIn the other project it is used by: ${find.used.join(', ')}.\n` : ''}`]], folder);
  }
  const main = await mainOf(find.project), { files, missing } = await wholeOf(find.project, find.files), want = new Set(files);
  const all = await filesAt(find.project, main, (f) => want.has(f) && !MEDIA.test(f)), laid = layIn(files.flatMap((f) => (all.has(f) ? [[f, all.get(f)!] as [string, string]] : [])), folder);
  return missing && laid.length ? [...layIn([[NOTE, `# These files are not the whole of it

They need ${missing} other files of their project, which did not come along. So they don't run as they are. They show how it works and what it decides: the parts of that which this project needs can be built from them.
`]], folder), ...laid] : laid;
}
/** Writes them in that folder and nowhere else. */
export function layIn(files: Iterable<[string, string]>, folder: string): string[] {
  const out: string[] = [];
  for (const [path, body] of files) {
    if (holdsKey(body) || !stays(path)) continue;
    const to = join(folder, path);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, body);
    out.push(to);
  }
  return out;
}

/** For who makes a loose copy of what Cairvio found: that was picked by its use, and not by who made it. */
export const WHOSE = '- Look first who made it: the licence at the top of this project and in the folders around these files, the first lines of the files, and who wrote them in git. When it is not the work of the owner of this project, copy it only when its licence allows that, keep the notice it asks for, and say in "license" which it is and by whom. When you can\'t tell, ask me before you copy.';

/** Said by the press on Save. What Cairvio found stands in a file, so it never counts as the person's words. */
export const SAVE: Record<FindKind, string> = {
  part: 'Make a loose copy of a part of this app, for my other apps: the one Cairvio found.',
  system: 'Make a loose copy of a whole system of this app, for my other projects: the one Cairvio found.',
  script: 'Make a loose copy of a script of this project, for my other projects: the one Cairvio found.',
  media: 'Make a loose copy of something drawn or recorded in this project, for my other projects: the one Cairvio found.',
};
