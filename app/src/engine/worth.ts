import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import type { Find, FindKind } from '../shared/types';
import { buildGraph, projectAliases } from '../../../payload/workflow/tools/lib/graph.mjs';
import { git, mainOf, nameOf, namesAt } from './changes';
import { DATA, fence, isTest, list, readOnce, rows, words, type OneShot } from './reader';
import { holdsHome, holdsKey } from './scripts';
import { filesAt, isApp } from './shape';
import { alikeName, isName } from './wanted';

// What of a project could be of use in another one. Everything a project makes stays in that project; this only makes a list of what
// could go on the shelf. It is filled after a piece of work is on main, or by a press, and nobody is asked anything for it.

/** A file that could be of use elsewhere, with what can be counted about it. */
export interface Piece { path: string; kind: 'code' | 'script' | 'media'; size: number; usedBy: string[]; leans: number; gives: string[] }
/** What a reading gives back, before it is known in which project it was. */
export type Seen = Pick<Find, 'kind' | 'name' | 'does' | 'files'>;
/** One reading of the pieces. `there`: names that are kept, found or refused already. */
export type Finder = (folder: string, pieces: Piece[], there: string[], most: number) => Promise<Seen[]>;

const SCRIPT = /^(?:scripts|tools)\/.+\.(?:[cm]?js|ts|py|sh|ps1|rb)$/, KIT = /^(?:workflow|\.[^/]+)\//, MADE = /(?:^|\/)(?:node_modules|dist|build|out|target|vendor|coverage)\//;
/** What somebody else made, kept inside a project as it came. */
const THEIRS = /(?:^|\/)(?:vendor(?:ed)?|third[-_ ]?party|externals?|submodules|bower_components|site-packages|addons)\/|\.min\.\w+$/i;
const MEDIA = /\.(?:png|jpe?g|webp|svg|glb|gltf|wav|mp3|ogg|flac|m4a)$/i, ENTRY = /(?:^|\/)(?:main|index|app|server)\.\w+$/i;
const LEAST = { lines: 40, fresh: 60, media: 2_000 }, MOST = { pieces: 60, media: 30, bytes: 10_000_000, given: 6, copy: 40 };
/** How many a quiet look may add, and how many a press. */
export const QUIETLY = 3, PRESSED = 6;

const GIVES = /^\s*(?:export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|const|let|class|interface|type|enum)|pub\s+(?:async\s+)?(?:fn|struct|enum|trait)|def|class|func)\s+([A-Za-z_]\w*)/gm;
const lines = (text: string) => text.split('\n').filter((l) => l.trim()).length;

/** Every tracked file with its size, at this moment of the project. */
async function treeAt(project: string, at: string): Promise<Map<string, number>> {
  return new Map((await git(project, ['ls-tree', '-r', '-l', '-z', '--full-tree', at])).split('\0').flatMap((l) => { const m = /^100\d+ blob \w+\s+(\d+)\t(.+)$/s.exec(l); return m ? [[m[2]!, Number(m[1])] as const] : []; }));
}

/** What could be worth a look. Only counted from git, so it costs nothing. `only`: the files that changed since the last time. */
export async function piecesOf(project: string, at: string, only?: Set<string>): Promise<Piece[]> {
  const tree = await treeAt(project, at), script = (f: string) => SCRIPT.test(f) && !KIT.test(f) && !isTest(f);
  const files = await filesAt(project, at, (f) => (!THEIRS.test(f) && ((isApp(f) && !isTest(f)) || script(f))) || /(?:^|\/)(?:tsconfig[^/]*|cairvio)\.json$/.test(f));
  const code = new Map([...files].filter(([f]) => !f.endsWith('.json')));
  let apps: { root?: string }[] | undefined;
  try { apps = (JSON.parse(files.get('cairvio.json') ?? '{}') as { apps?: { root?: string }[] }).apps; } catch { /* then it has one app, at its top */ }
  const graph = buildGraph(code, [], { aliases: projectAliases(apps, (f: string) => files.get(f) ?? null) });
  const all = [...code].flatMap(([path, text]): Piece[] => {
    const n = lines(text), usedBy = [...(graph.importedBy.get(path) ?? [])];
    if (ENTRY.test(path) || n < (only ? LEAST.fresh : LEAST.lines) || (only && !only.has(path)) || holdsKey(text)) return [];
    return [{ path, kind: script(path) ? 'script' : 'code', size: n, usedBy, leans: new Set(graph.imports.get(path) ?? []).size, gives: [...new Set([...text.matchAll(GIVES)].map((m) => m[1]!))].slice(0, 8) }];
  });
  // what many files use and what uses little itself comes loose the easiest
  all.sort((a, b) => b.usedBy.length * 2 - b.leans - (a.usedBy.length * 2 - a.leans) || b.size - a.size);
  const media = [...tree].filter(([f, size]) => MEDIA.test(f) && !KIT.test(f) && !MADE.test(f) && !THEIRS.test(f) && !isTest(f) && size >= LEAST.media && size <= MOST.bytes && (!only || only.has(f)))
    .map(([path, size]): Piece => ({ path, kind: 'media', size, usedBy: [], leans: 0, gives: [] }));
  return [...all.slice(0, MOST.pieces), ...media.slice(0, MOST.media)];
}

const text = { type: 'string' } as const;
const FOUND = list({ kind: { type: 'string', enum: ['part', 'system', 'script', 'media'] }, name: text, does: text, files: { type: 'array', items: text } }, ['kind', 'name', 'does', 'files']);
const says = (p: Piece) => (p.kind === 'media' ? `${p.path} | ${Math.round(p.size / 1000)} kB` : `${p.path} | ${p.size} lines | used by ${p.usedBy.length} files | uses ${p.leans} files of this project${p.gives.length ? ` | gives ${p.gives.join(', ')}` : ''}`);
export const finderPrompt = (pieces: Piece[], there: string[], most: number) => `Someone makes more than one app or game. Say what of this project they could use again in another one. They don't read code.
${DATA}
Worth it: something whole that does one clear job, that another project would otherwise build again, and that comes loose without most of this project. A route planner, a map view, a save system, a date picker, a script that prepares data, a character with its movements.
Not worth it: small helpers, settings, types, texts, what a well known free package does as well, a page that only makes sense here, and what is on the list of names below. When in doubt, leave it out. Most projects have none to three, and none is a good answer.
Open the files before you name them. At most ${most}, the most useful first.

- "kind": "part" for a piece of an app, "system" for something larger that a project fills with its own content, "script" for a job somebody runs, "media" for pictures, sprites, models or sound.
- "name": what it is, in 1 to 3 plain words, like "Router".
- "does": what it does for the owner, one sentence of at most 16 plain words. No file names or code.
- "files": the files that make it, the most important first, exactly as they stand in the list below. At most ${MOST.given}.

${fence('names that are there already', there.join('\n') || 'none')}
${fence('files', pieces.map(says).join('\n'))}`;

/** Only what points at files that were shown, under a name nobody has yet. */
export function toSeen(out: unknown, pieces: Piece[], there: string[], most: number): Seen[] {
  const known = new Set(pieces.map((p) => p.path)), taken = [...there];
  return rows(out).flatMap((r): Seen[] => {
    const kind = (['part', 'system', 'script', 'media'] as const).find((k) => k === r.kind);
    const line = (v: unknown, n: number) => words(typeof v === 'string' ? v.replace(/\s+/g, ' ') : v, n), name = line(r.name, 32), does = line(r.does, 160);
    const files = [...new Set((Array.isArray(r.files) ? r.files : []).filter((f): f is string => typeof f === 'string' && known.has(f)))].slice(0, MOST.given);
    if (!kind || !isName(name) || !does || !files.length || holdsKey(does) || holdsHome(does) || taken.some((n) => alikeName(n, name))) return [];
    taken.push(name);
    return [{ kind, name, does, files }];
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
  const users = new Map(pieces.map((p) => [p.path, p.usedBy]));
  return {
    at, read: true, finds: seen.map((s) => {
      const own = new Set(s.files), used = [...new Set(s.files.flatMap((f) => users.get(f) ?? []).filter((f) => !own.has(f)).map((f) => nameOf(f, names)))].slice(0, 4);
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

/** The files of a find, as they are on its main, in a folder of another session. Never one with a key in it. */
export async function copyTo(find: Find, folder: string): Promise<string[]> {
  const main = await mainOf(find.project), want = new Set(find.files);
  const files = await filesAt(find.project, main, (f) => want.has(f) && !MEDIA.test(f));
  return layIn(files, folder);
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
