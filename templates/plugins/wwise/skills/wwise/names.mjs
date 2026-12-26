#!/usr/bin/env node
// Says whether the sounds a game asks for by name are in its FMOD or Wwise project, and in the banks that were built from it.
//   node names.mjs <game folder> [sound project folder]
// It reads files and starts nothing. The plugins fmod and wwise have the same file.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const GAME = new Set(['.gd', '.cs', '.tscn', '.tres', '.prefab', '.unity', '.asset', '.cpp', '.h', '.hpp', '.cc', '.lua', '.ini', '.json']);
// what the sound programs put in a game themselves lists every sound, so it says nothing about what the game asks for
const THEIRS = /^(?:FMODStudioCache.*\.asset|GUIDs\.txt|fmod_.*\.(?:h|hpp|cs)|wwise_ids\.(?:h|cs|gd)|SoundbanksInfo\.(?:json|xml))$/i, THEIR_FOLDERS = /^(?:fmod|wwise|GeneratedSoundBanks|FMODStudio)$/i;
const SKIP = /^(?:\.|node_modules$|Library$|Temp$|obj$|bin$|Intermediate$|Saved$|DerivedDataCache$|Binaries$|dist$|build$)/;

/** Every file in a folder, without what engines make by themselves. */
function files(root, at = '') {
  return readdirSync(join(root, at), { withFileTypes: true }).flatMap(f => {
    const path = at ? `${at}/${f.name}` : f.name;
    return f.isDirectory() ? (SKIP.test(f.name) ? [] : files(root, path)) : f.isFile() ? [path] : [];
  });
}
const text = f => readFileSync(f, 'utf8');
const unxml = s => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, n) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[n]);

/** The events and snapshots of an FMOD project: `event:/SFX/Step`, with the number the banks know it by. `bank`: whether it is in one; the project says that only of events. */
export function fmodEvents(root) {
  const things = new Map(), read = folder => { const dir = join(root, 'Metadata', folder); return existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith('.xml')).map(f => text(join(dir, f))) : []; };
  for (const xml of [...read('EventFolder'), ...read('Event'), ...read('Snapshot'), ...read('SnapshotGroup')]) for (const [, kind, id, inside] of xml.matchAll(/<object class="(EventFolder|Event|Snapshot|SnapshotGroup)" id="(\{[\w-]+\})">([^]*?)\n\t<\/object>/g)) {
    const to = name => new RegExp(`<relationship name="${name}">\\s*<destination>(\\{[\\w-]+\\})`).exec(inside)?.[1];
    things.set(id, { kind, id, name: unxml(/<property name="name">\s*<value>([^<]*)/.exec(inside)?.[1] ?? ''), folder: to('folder'), bank: Boolean(to('banks')) });
  }
  const path = t => { const names = [t.name]; for (let f = things.get(t.folder), n = 0; f && n < 50; f = things.get(f.folder), n++) names.unshift(f.name); return names.join('/'); };
  return [...things.values()].filter(t => t.kind === 'Event' || t.kind === 'Snapshot').map(t => ({ name: `${t.kind === 'Event' ? 'event' : 'snapshot'}:/${path(t)}`, id: t.id.toLowerCase(), bank: t.kind === 'Snapshot' ? null : t.bank }));
}
/** A number like {e905d401-76f5-…} as it stands in a bank. */
function bytesOf(id) {
  const b = Buffer.from(id.replace(/[{}-]/g, ''), 'hex');
  return Buffer.concat([b.subarray(0, 4).reverse(), b.subarray(4, 6).reverse(), b.subarray(6, 8).reverse(), b.subarray(8)]);
}

/** How Wwise makes a number of a name: capitals don't count. */
export function wwiseId(name) {
  let h = 2166136261;
  for (const b of Buffer.from(name.toLowerCase())) h = (Math.imul(h, 16777619) ^ b) >>> 0;
  return h;
}
export function wwiseEvents(root) {
  const dir = join(root, 'Events');
  return (existsSync(dir) ? files(dir) : []).filter(f => f.endsWith('.wwu')).flatMap(f => [...text(join(dir, f)).matchAll(/<Event Name="([^"]+)"/g)].map(m => ({ name: unxml(m[1]), id: wwiseId(unxml(m[1])), bank: true })));
}
/** The numbers of the events in one bank of Wwise, or null when it is no bank. */
export function inBank(b) {
  if (b.length < 8 || b.toString('latin1', 0, 4) !== 'BKHD') return null;
  const ids = [];
  for (let at = 0; at + 8 <= b.length; at += 8 + b.readUInt32LE(at + 4)) {
    if (b.toString('latin1', at, at + 4) !== 'HIRC') continue;
    const end = Math.min(b.length, at + 8 + b.readUInt32LE(at + 4));
    for (let i = at + 12; i + 9 <= end; i += 5 + b.readUInt32LE(i + 1)) if (b[i] === 4) ids.push(b.readUInt32LE(i + 5));
  }
  return ids;
}

/** What the lines of a game ask for. `start`: the name is made while the game runs, and begins so. */
export function asked(code, kind) {
  const out = [];
  code.split(/\r?\n/).forEach((l, i) => {
    if (/^\s*(?:#(?!include|define)|\/\/)/.test(l)) return;
    const add = (name, more = {}) => out.push({ line: i + 1, name, ...more });
    if (kind === 'fmod') {
      for (const m of l.matchAll(/\b(?:event|snapshot):\/[^"'`<>]*/g)) {
        const cut = /[{%$]/.exec(m[0])?.index, rest = l.slice(m.index + m[0].length + 1), name = m[0].trim();
        if (cut !== undefined || /\/$/.test(name) || /^\s*[+%]/.test(rest)) add(cut === undefined ? name : name.slice(0, cut), { start: true }); else add(name);
      }
      for (const m of l.matchAll(/\bevent_guid\s*=\s*"(\{[\da-f-]{36}\})"/gi)) if (!/^\{[0-]+\}$/.test(m[1])) add(m[1].toLowerCase(), { id: true });
    } else {
      for (const m of l.matchAll(/\b(?:Ak\w*|Wwise|SoundEngine)(?:\.|::)Post_?Event(?:_callback)?\s*\(\s*(?:L|TEXT\s*\(\s*)?["']([^"']+)["']\s*([+%])?/gi)) add(m[1], m[2] ? { start: true } : {});
      for (const m of l.matchAll(/\bAK(?:\.|::)EVENTS(?:\.|::)(\w+)/g)) add(m[1]);
    }
  });
  return out;
}

export function look(game, project, kind) {
  const all = files(game), inside = resolve(project), events = kind === 'fmod' ? fmodEvents(project) : wwiseEvents(project);
  const key = s => s.toLowerCase(), byName = new Map(events.map(e => [key(e.name), e])), byId = new Map(events.map(e => [e.id, e])), used = new Set(), wrong = new Map();
  const say = (why, where) => wrong.set(why, [...(wrong.get(why) ?? []), where]);
  const banks = [...new Set([...all.map(f => join(game, f)), ...files(project).map(f => join(project, f))].map(f => resolve(f)))].filter(f => extname(f) === (kind === 'fmod' ? '.bank' : '.bnk') && !/\.strings\.bank$/.test(f)).map(f => readFileSync(f));
  // git keeps large files elsewhere, and leaves a note of a few lines in their place
  const real = banks.filter(b => (kind === 'fmod' ? b.toString('latin1', 0, 4) === 'RIFF' : inBank(b) !== null));
  const built = kind === 'fmod' ? e => real.some(b => b.includes(bytesOf(e.id))) : (ids => e => ids.has(e.id))(new Set(real.flatMap(inBank)));
  let unread = 0;
  for (const f of all) {
    if (resolve(game, f).startsWith(inside + (process.platform === 'win32' ? '\\' : '/')) || f.split('/').some(p => THEIR_FOLDERS.test(p)) || THEIRS.test(basename(f))) continue;
    if (/\.(?:uasset|umap|scn|res)$/.test(f)) { unread++; continue; }
    if (!GAME.has(extname(f).toLowerCase()) || statSync(join(game, f)).size > 20e6) continue;
    const code = text(join(game, f));
    // a name or number of a sound that stands somewhere else, such as in a list, is used too
    if (kind === 'wwise') for (const [, s, n] of code.matchAll(/["']([^"'\n]{1,200})["']|\b(\d{5,10})\b/g)) { const e = s ? byName.get(key(s)) : byId.get(Number(n)); if (e) used.add(e); }
    if (kind === 'wwise') for (const [, s] of code.matchAll(/^\s*objectName: (.+)$/gm)) { const e = byName.get(key(s.trim())); if (e) used.add(e); }
    for (const a of asked(code, kind)) {
      const where = `${f}:${a.line}`;
      if (a.start) { const some = events.filter(e => key(e.name).startsWith(key(a.name))); some.forEach(e => used.add(e)); if (!some.length) say(`No sound begins with "${a.name}"`, where); continue; }
      const e = a.id ? byId.get(a.name) : byName.get(key(a.name));
      if (!e) { say(`"${a.name}" is not in the sound project`, where); continue; }
      used.add(e);
      if (e.bank === false) say(`"${e.name}" is in no bank, so the game can't play it`, where);
      else if (real.length && !built(e)) say(`"${e.name}" is not in the banks that were built. Build them again`, where);
    }
  }
  return { events: events.length, used: used.size, wrong: [...wrong].map(([why, at]) => `${why}: ${at.slice(0, 3).join(', ')}${at.length > 3 ? ` and ${at.length - 3} more` : ''}`), idle: events.filter(e => !used.has(e)).map(e => e.name), banks: real.length, notes: banks.length - real.length, unread };
}

/** The sound projects in a folder, or the folder itself. */
export function projectsIn(root) {
  return files(root).filter(f => /\.(?:fspro|wproj)$/.test(f)).map(f => ({ kind: f.endsWith('.fspro') ? 'fmod' : 'wwise', dir: dirname(join(root, f)) }));
}

function main([folder, own]) {
  if (!folder || !existsSync(folder) || (own && !existsSync(own))) throw Error('Use: node names.mjs <game folder> [sound project folder].');
  const found = projectsIn(own ?? folder);
  if (!found.length) throw Error(`There is no FMOD (.fspro) or Wwise (.wproj) project in ${resolve(own ?? folder)}. Give its folder as the second one.`);
  if (found.length > 1) throw Error(`There is more than one sound project: ${found.map(f => relative(resolve(own ?? folder), resolve(f.dir)) || '.').join(', ')}. Give the folder of one as the second one.`);
  const [{ kind, dir }] = found, r = look(folder, dir, kind), list = (title, l) => { if (l.length) console.log(`\n${title}\n${l.slice(0, 40).map(x => `  ${x}`).join('\n')}${l.length > 40 ? `\n  and ${l.length - 40} more` : ''}`); };
  console.log(`${r.events} sounds in the ${kind === 'fmod' ? 'FMOD' : 'Wwise'} project, of which the game asks for ${r.used}. ${r.banks ? `Compared with ${r.banks} built ${r.banks === 1 ? 'bank' : 'banks'}.` : 'No built banks were found, so whether they are up to date was not looked at.'}`);
  if (r.notes) console.log(`${r.notes} ${r.notes === 1 ? 'bank' : 'banks'} couldn't be read. When git LFS keeps them, fetch them with "git lfs pull".`);
  list(`Not right (${r.wrong.length}):`, r.wrong);
  list(`Nothing in the game asks for these (${r.idle.length}). That can be right:`, r.idle);
  if (r.unread) console.log(`\n${r.unread} files of the engine (.uasset, .scn and such) can't be read here, so a sound chosen in one of them is not seen.`);
  if (r.wrong.length) process.exitCode = 1;
}
if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
