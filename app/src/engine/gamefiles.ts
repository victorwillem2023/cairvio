import { posix } from 'node:path';
import { parseAllDocuments } from 'yaml';
import { words } from './changes';
import { sectionsOf } from './godotfile';
import { FileRef, plain, type Plain } from './gamevalues';

// Reads what stands in the data files of a game, whatever engine it is for: JSON, YAML, tables, Godot resources and Unity assets.

/** One thing as its file has it. `sort`: what stands together with it. */
export interface Row { sort: string; path: string; key: string; name: string; file: string; value: Record<string, unknown> }

const ID = ['id', 'slug', 'key', 'uid', 'name', 'name english'];
/** What others name it by: its id before its name. */
function idIn(v: Plain): string | undefined {
  for (const id of ID) {
    const at = Object.entries(v).find(([k]) => k.toLowerCase().replaceAll('_', ' ') === id)?.[1];
    if (typeof at === 'number' || (typeof at === 'string' && at.trim())) return String(at).trim();
  }
  return undefined;
}
/** What a person calls it. A key of another language's list, such as "item_potion_name", is no name. */
const nameIn = (v: Plain, key: string) => { const n = ['name english', 'display_name', 'displayName', 'title', 'name', 'Name'].map((k) => v[k]).find((x) => typeof x === 'string' && x.trim() && !/^[a-z\d]+(?:_[a-z\d]+)+$/.test(x) && !/^[A-Z\d]{4}$/.test(x)); return typeof n === 'string' ? n.trim().slice(0, 80) : words(key); };
const base = (f: string) => posix.basename(f).replace(/\.[^.]+$/, '');
/** The name of a sort of things, out of a file, a folder or a script. */
export const titled = (s: string) => { const t = words(s.replace(/([a-z\d])([A-Z])/g, '$1 $2')).toLowerCase(), bare = t.replace(/ (?:so|db|data|properties|table|list|resource)$/, ''); return bare.charAt(0).toUpperCase() + bare.slice(1); };

/** The things in a file that holds data without saying what it is: a list, a table by name, or one thing. */
function rowsIn(value: unknown, file: string): Row[] {
  const row = (v: Plain, key: string, path: string, sort: string): Row => ({ sort: titled(sort), path, key, name: nameIn(v, key), file, value: v });
  const many = (v: unknown, sort: string): Row[] => {
    if (Array.isArray(v)) return v.flatMap((x) => { const id = plain(x) && idIn(x); return id ? [row(x as Plain, id, file, sort)] : []; });
    const its = plain(v) ? Object.entries(v) : [];
    return its.length > 1 && its.every(([, x]) => plain(x)) ? its.map(([k, x]) => row(x as Plain, k, file, sort)) : [];
  };
  const whole = many(value, base(file));
  if (whole.length || !plain(value)) return whole;
  // a folder with a file for each thing
  const id = idIn(value), folder = posix.dirname(file);
  if (id && folder !== '.') return [row(value, id, folder, posix.basename(folder))];
  return Object.entries(value).flatMap(([k, v]) => many(v, k));
}

/** A table with names on its first line. A comma in quotes is no new column. */
function csv(text: string, by: string): Plain[] {
  const lines: string[][] = [[]];
  let cell = '', quoted = false;
  const end = () => { lines.at(-1)!.push(cell); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else if (ch === '"') quoted = true; else if (ch === by) end(); else if (ch === '\n') { end(); lines.push([]); } else if (ch !== '\r') cell += ch;
  }
  end();
  const [head, ...rest] = lines.filter((l) => l.some((c) => c.trim()));
  if (!head || head.length < 2) return [];
  return rest.map((l) => Object.fromEntries(head.map((h, i) => { const c = (l[i] ?? '').trim(); return [h.trim(), /^-?\d+(?:\.\d+)?$/.test(c) ? Number(c) : /[|;]|\w,\w/.test(c) ? c.split(/[|;,]/).map((x) => x.trim()) : c]; })));
}

/** A Godot resource with a script of the game: an item, a quest, an enemy. One that is only a look or a sound holds nothing here. */
function godot(text: string, file: string, home: string): Row[] {
  if (!/^\[gd_resource\b/.test(text)) return [];
  const main = sectionsOf(text, home).find((s) => s.tag === 'resource')?.values, script = main?.script;
  if (!main || !(script instanceof FileRef)) return [];
  delete main.script;
  return [{ sort: titled(base(script.to)), path: posix.dirname(file), key: file, name: nameIn(main, base(file)), file, value: main }];
}

/** Unity gives every file a long number and names it by that. `files`: which file has which. */
export type UnityNames = ReadonlyMap<string, string>;
const HIDDEN = /^(?:m_|serializedVersion$|_?guid$)/i;
function unity(text: string, file: string, files: UnityNames): Row[] {
  // only what a script of the game says about itself
  return text.split(/^--- !u!/m).slice(1).flatMap((part): Row[] => {
    if (!part.startsWith('114 ')) return [];
    const whole = parseAllDocuments(part.slice(part.indexOf('\n') + 1), { logLevel: 'silent' })[0]?.toJS() as Plain | undefined, own = whole?.MonoBehaviour;
    if (!plain(own) || !plain(own.m_Script)) return [];
    const named = (v: unknown): unknown => (Array.isArray(v) ? v.map(named) : !plain(v) ? v : typeof v.guid === 'string' ? (files.has(v.guid) ? new FileRef(files.get(v.guid)!) : null)
      : Object.fromEntries(Object.entries(v).filter(([k]) => !HIDDEN.test(k)).map(([k, x]) => [k.replace(/^_/, ''), named(x)])));
    const script = files.get(String(own.m_Script.guid)), sort = script ? base(script) : posix.basename(posix.dirname(file));
    return [{ sort: titled(sort), path: posix.dirname(file), key: file, name: String(own.m_Name || base(file)), file, value: named(own) as Plain }];
  }).slice(0, 1);
}

/** What a data file of a game can be called. */
export const DATA = /\.(?:json|ya?ml|csv|tsv|tres|asset)$/i;
/** Empty for a file that holds no things. Throws when it can't be read. */
export function rowsOf(text: string, file: string, from: { home: string; unity: UnityNames }): Row[] {
  const t = text.replace(/^\uFEFF/, ''), kind = posix.extname(file).toLowerCase();
  if (kind === '.tres') return godot(t, file, from.home);
  if (kind === '.asset') return t.startsWith('%YAML') ? unity(t, file, from.unity) : [];
  if (kind === '.csv' || kind === '.tsv') return rowsIn(csv(t, kind === '.tsv' ? '\t' : t.slice(0, t.indexOf('\n')).includes(';') && !t.slice(0, t.indexOf('\n')).includes(',') ? ';' : ','), file);
  if (kind === '.json') return rowsIn(JSON.parse(t), file);
  const read = parseAllDocuments(t, { logLevel: 'silent' })[0];
  if (read?.errors[0]) throw read.errors[0];
  return rowsIn(read?.toJS(), file);
}
