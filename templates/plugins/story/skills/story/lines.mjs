#!/usr/bin/env node
// The lines of the story for the people outside it: translators and voice actors. Each line gets a fixed name, a tag `#id:` in the Ink
// itself (the same one that Ink-Localiser and Dink use), so a translation or a recording stays with its line when the words change.
// story/story.ink stays the one home of the words. Needs nothing but Node.
//   node lines.mjs look   [game] [--json]              how far each language and each voice is; changes nothing
//   node lines.mjs give   [game] nl fr                 names the new lines and brings story/lines/<language>.po up to date
//   node lines.mjs voices [game] [--in voices]         a list for each voice in story/lines/voices/, and which recordings are there
//   node lines.mjs table  [game] lines.csv --from en   every language in one table, for the game itself (Godot, or Unity's Localization). give keeps it up to date
import { createHash, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const INK = 'story/story.ink', HOME = 'story/lines', LANG = /^[a-z]{2,3}(?:_[A-Za-z0-9]{2,8})*$/, SOUND = /\.(?:wav|ogg|mp3|flac)$/i;
const read = (file) => (existsSync(file) ? readFileSync(file, 'utf8').replace(/^\uFEFF/, '') : '');
function write(file, text) {
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return;
  mkdirSync(dirname(file), { recursive: true });
  const half = `${file}.${process.pid}.half`;
  try { writeFileSync(half, text); renameSync(half, file); } catch (e) { rmSync(half, { force: true }); throw e; }
}

// Reading the Ink

/** Where the first `what` stands that isn't escaped with a \, or -1. */
const spot = (text, what, from = 0) => { for (let i = from; i < text.length; i++) { if (text[i] === '\\') i++; else if (text.startsWith(what, i)) return i; } return -1; };
const plain = (t) => t.replace(/\\(.)/g, '$1').trim();
const ID = /^id:\s*([\p{L}\p{N}_-]+)$/iu;
/** What a player reads as it is, with at most a value filled in like {coins}. */
const whole = (t) => !/[{}|~]|<>/.test(t.replace(/\\./g, ' ').replace(/\{\s*[\p{L}_][\p{L}\p{N}_.]*(?:\(\))?\s*\}/gu, ' '));

/** One line of Ink with words in it: { text, tags, choice, at } (`at`: where a new tag goes), { loose } when it can't be given to somebody as a whole, or null. */
export function wordsIn(line, block = '') {
  const note = spot(line, '//'), body = note < 0 ? line : line.slice(0, note);
  let from = /^\s*/.exec(body)[0].length, choice = false;
  const eat = (re) => { const m = re.exec(body.slice(from)); if (m) from += m[0].length; return m; };
  if (/^(?:=|~|#|INCLUDE\b|(?:VAR|CONST|LIST|EXTERNAL|TODO)\b)/.test(body.slice(from))) return null;
  if (block && eat(/^-(?!>)\s*/)) { if (block === 'if') eat(/^[^:]*:\s*/); }
  else if (eat(/^[*+](?:\s*[*+])*\s*/)) choice = true;
  else eat(/^-(?!>)(?:\s*-(?!>))*\s*/);
  eat(/^\([\p{L}\p{N}_]+\)\s*/u);
  if (choice) while (eat(/^\{[^{}|]*\}\s*/));
  const go = spot(body, '->', from), end = go < 0 ? body.trimEnd().length : go;
  const open = choice ? spot(body.slice(0, end), '[', from) : -1, shut = open < 0 ? -1 : spot(body.slice(0, end), ']', open);
  let inside = [from, end], tail = '';
  if (open >= 0 && shut >= 0) {
    const after = body.slice(shut + 1, end), afterTag = spot(after, '#');
    const around = `${body.slice(from, open)}${afterTag < 0 ? after : after.slice(0, afterTag)}`.trim();
    if (around) return { loose: body.trim() };
    inside = [open + 1, shut];
    if (afterTag >= 0) tail = after.slice(afterTag + 1);
  }
  const part = body.slice(...inside), tag = spot(part, '#'), text = (tag < 0 ? part : part.slice(0, tag)).trim();
  if (!text || /^[{}]+$/.test(text)) return null;
  if (!whole(text)) return { loose: body.trim() };
  const tags = [...(tag < 0 ? [] : part.slice(tag + 1).split('#')), ...(tail ? tail.split('#') : [])].map((t) => t.trim()).filter(Boolean);
  return { text, choice, tags, at: inside[0] + part.trimEnd().length };
}

/** story.ink and every file it takes in, each once: [[path, text]]. */
function inks(game) {
  const all = [[INK, read(join(game, INK))]];
  for (const [, text] of all) for (const [, name] of text.matchAll(/^[ \t]*INCLUDE[ \t]+(.+?)[ \t]*\r?$/gm)) {
    const path = `story/${name.replaceAll('\\', '/')}`;
    if (/(?:^|\/)\.{1,2}(?:\/|$)|:/.test(path) || all.some(([p]) => p === path) || !existsSync(join(game, path))) continue;
    all.push([path, read(join(game, path))]);
  }
  return all;
}
function peopleOf(game) {
  const folder = join(game, 'characters');
  return (existsSync(folder) ? readdirSync(folder) : []).filter((f) => /^[a-z][a-z0-9_]*\.md$/.test(f)).sort().map((f) => {
    const page = read(join(folder, f)).replaceAll('\r\n', '\n');
    return { key: f.slice(0, -3), name: /^#\s+(.+?)\s*$/m.exec(page)?.[1] ?? f.slice(0, -3), talk: (/^##\s+How they talk\s*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/im.exec(page)?.[1] ?? '').replace(/^>\s?/gm, '').replace(/\s+/g, ' ').trim() };
  });
}

/** Every line somebody reads or hears, in the order of the files. With `mark`, lines without a name get one, and `files` holds what changed. */
export function linesOf(game, mark = false, lost = () => '') {
  const people = peopleOf(game), lines = [], loose = [], files = new Map(), used = new Set();
  const inkFiles = inks(game);
  for (const [path, text] of inkFiles) {
    let scene = '', title = '', place = '', before = '', dead = false, note = false;
    const blocks = [], rows = text.split('\n');
    rows.forEach((raw, i) => {
      let row = raw.replace(/\r$/, '');
      const start = row.trim();
      if (note) { if (row.includes('*/')) note = false; return; }
      if (start.startsWith('/*')) { note = !row.includes('*/'); return; }
      const knot = /^={2,}\s*(function\s+)?([\p{L}\p{N}_]+)/u.exec(start);
      if (knot) { [scene, title, place, before, dead] = [knot[2], '', '', '', Boolean(knot[1])]; blocks.length = 0; return; }
      if (dead) return;
      const about = /^#\s*(scene|place):\s*(.*)$/.exec(start);
      if (about) { if (about[2] !== 'none') { if (about[1] === 'scene') title = plain(about[2]); else place = plain(about[2]); } return; }
      // a block over more lines: { more than one way: ... }
      if (start.startsWith('{') && spot(start, '}') < 0) { blocks.push(/^\{\s*(?:stopping|cycle|shuffle|once)\b/.test(start) ? 'one of' : 'if'); return; }
      if (/^\}/.test(start)) { blocks.pop(); return; }
      const it = wordsIn(row, blocks.at(-1));
      if (!it) return;
      if (it.loose) { loose.push({ file: path, row: i + 1, text: it.loose }); return; }
      let id = it.tags.map((t) => ID.exec(t)?.[1]).find(Boolean) ?? '';
      if (mark && (!id || used.has(id))) {
        // a line that came back, such as with Undo, gets the name it had
        const old = id, had = lost(scene, plain(it.text));
        if (had && !used.has(had) && !inkFiles.some(([, t]) => t.includes(`id:${had}`))) id = had;
        else do id = `${scene || 'start'}_${Array.from({ length: 4 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[randomInt(31)]).join('')}`; while (used.has(id) || inkFiles.some(([, t]) => t.includes(id)));
        row = old ? row.replace(new RegExp(`(#\\s*id:\\s*)${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_-])`, 'iu'), `$1${id}`) : `${row.slice(0, it.at)} #id:${id}${row.slice(it.at)}`;
        rows[i] = row + (raw.endsWith('\r') ? '\r' : '');
      }
      // two lines with one name: the second has none of its own yet
      if (used.has(id)) id = '';
      if (id) used.add(id);
      const said = it.choice ? null : /^([^\s:\\][^:\\]{0,39}):\s+(\S.*)$/.exec(it.text);
      const who = said ? people.find((p) => p.key === said[1] || p.name.toLowerCase() === said[1].toLowerCase())?.key ?? (/^[a-z][a-z0-9_]*$/.test(said[1]) ? said[1] : '') : '';
      const words = plain(who ? said[2] : it.text), as = it.tags.map((t) => /^as:\s*(.+)$/.exec(t)?.[1]).find(Boolean);
      const where = { scene, title: title || scene.replaceAll('_', ' '), place, file: path, row: i + 1 };
      lines.push({ id, kind: it.choice ? 'choice' : who ? 'line' : 'told', who, text: words, before, ...where });
      if (as) lines.push({ id: id && `${id}_as`, kind: 'as', who, text: plain(as), before: '', ...where });
      if (!it.choice) before = who ? `${people.find((p) => p.key === who)?.name ?? who}: ${words}` : words;
    });
    if (rows.join('\n') !== text) files.set(path, rows.join('\n'));
  }
  const talk = new Set(lines.map((l) => l.who).filter(Boolean));
  for (const p of people) if (talk.has(p.key)) lines.push({ id: `name_${p.key}`, kind: 'name', who: p.key, text: p.name, before: '', scene: '', title: '', place: '', file: `characters/${p.key}.md`, row: 1 });
  return { lines, loose, files, people };
}

// The files for translators: .po, which Poedit, Weblate, Crowdin and Godot open

const quote = (t) => `"${t.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\t/g, '\\t')}"`;
const unquote = (t) => t.replace(/\\(.)/g, (_, c) => ({ n: '\n', t: '\t', r: '\r' })[c] ?? c);
/** The entries of a .po file: { ctx, id, str, flags, notes, old }. */
export function readPo(text) {
  const all = [];
  let now = null, into = '';
  const fresh = () => { now = { ctx: '', id: null, str: null, flags: [], notes: [], old: false }; into = ''; };
  const done = () => { if (now && now.id !== null) all.push({ ...now, str: now.str ?? '' }); fresh(); };
  fresh();
  for (const raw of text.split(/\r?\n/)) {
    const gone = /^#~\s?/.test(raw), line = raw.replace(/^#~\s?/, '').trim();
    if (!line) { if (now.str !== null) done(); continue; }
    if (line.startsWith('#') || (gone && line.startsWith('|'))) {
      if (now.str !== null) done();
      if (line.startsWith('#,')) now.flags.push(...line.slice(2).split(',').map((f) => f.trim()));
      else if (/^#(?:\s|$)/.test(line)) now.notes.push(line.slice(1).trim());
      continue;
    }
    const m = /^(?:(msgctxt|msgid|msgstr)\s+)?"((?:[^"\\]|\\.)*)"$/.exec(line);
    if (!m) throw Error(`a line it can't read: ${line.slice(0, 80)}`);
    if (m[1]) { if ((m[1] === 'msgctxt' || m[1] === 'msgid') && now.str !== null) done(); into = { msgctxt: 'ctx', msgid: 'id', msgstr: 'str' }[m[1]]; now[into] = ''; if (gone) now.old = true; }
    if (!into) throw Error(`words without a place: ${line.slice(0, 80)}`);
    now[into] += unquote(m[2]);
  }
  done();
  return all;
}
const holes = (t) => (t.match(/\{[^{}]*\}/g) ?? []).map((h) => h.replace(/\s/g, '')).sort().join(' ');
/** How a translation stands: todo, again (the words changed since), wrong (a value such as {coins} is missing or changed), or done. */
const stateOf = (line, e) => (!e?.str.trim() ? 'todo' : e.id !== line.text || e.flags.includes('fuzzy') ? 'again' : holes(line.text) !== holes(e.str) ? 'wrong' : 'done');

export function poOf(lang, lines, was, people = []) {
  const had = new Map(was.filter((e) => e.ctx).map((e) => [e.ctx, e])), head = was.find((e) => !e.ctx && !e.id);
  const about = (l) => {
    const name = people.find((p) => p.key === l.who)?.name ?? l.who, at = `“${l.title}”${l.place ? `, ${l.place}` : ''}`;
    return { line: `${name} says this in ${at}`, told: `Told in ${at}`, choice: `The player chooses this in ${at}`, as: `What the player reads for ${name} as long as the name isn't known`, name: 'The name of a character' }[l.kind];
  };
  const out = [`msgid ""\nmsgstr ""\n${(head?.str || `Language: ${lang}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n`).split(/(?<=\n)/).map(quote).join('\n')}`];
  for (const l of lines) {
    const e = had.get(l.id), changed = e?.str.trim() && e.id !== l.text;
    had.delete(l.id);
    const flags = [...new Set([...(e?.flags ?? []), ...(changed ? ['fuzzy'] : [])])];
    out.push([...(e?.notes ?? []).map((n) => `# ${n}`.trimEnd()), `#. ${about(l)}`, ...(l.kind === 'line' && l.before ? [`#. Just before it: ${l.before}`] : []), `#: ${l.file}`,
      ...(flags.length ? [`#, ${flags.join(', ')}`] : []), ...(changed ? [`#| msgid ${quote(e.id)}`] : []), `msgctxt ${quote(l.id)}`, `msgid ${quote(l.text)}`, `msgstr ${quote(e?.str ?? '')}`].join('\n'));
  }
  // a line that is gone keeps its translation at the bottom, as every program for .po does
  for (const e of had.values()) if (e.str.trim()) out.push([`#~ msgctxt ${quote(e.ctx)}`, `#~ msgid ${quote(e.id)}`, `#~ msgstr ${quote(e.str)}`].join('\n'));
  return `${out.join('\n\n')}\n`;
}
function languages(game) {
  const folder = join(game, HOME);
  return (existsSync(folder) ? readdirSync(folder) : []).filter((f) => f.endsWith('.po') && LANG.test(f.slice(0, -3))).sort().map((f) => {
    try { return { lang: f.slice(0, -3), all: readPo(read(join(folder, f))) }; } catch (e) { throw Error(`${HOME}/${f} is damaged: ${e.message}`); }
  });
}
const langState = (lines, { lang, all }) => {
  const by = new Map(all.filter((e) => e.ctx && !e.old).map((e) => [e.ctx, e])), of = { todo: [], again: [], wrong: [], done: [] };
  for (const l of lines) of[stateOf(l, by.get(l.id))].push(l.id || l.text);
  return { lang, done: of.done.length, todo: of.todo.length, again: of.again.length, wrong: of.wrong, /* the file doesn't hold the story as it is now */ behind: lines.some((l) => by.get(l.id)?.id !== l.text) };
};

// The lists for voice actors

/** Excel takes a cell that begins with = + - @ for a sum. */
const calm = (t) => (/^[=+\-@]/.test(t) ? ` ${t}` : t);
const cell = (t) => (/[",\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t);
const csv = (rows) => `${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
const LIST = `${HOME}/lines.json`;
/** What the lists have to remember: the folder of the recordings, the words that belong to each, and the table for the game. */
function kept(game) {
  const text = read(join(game, LIST));
  if (!text) return { folder: 'voices', lines: {} };
  try { const k = JSON.parse(text); if (typeof k.folder === 'string' && k.lines && typeof k.lines === 'object') return k; } catch { /* said below */ }
  throw Error(`${LIST} is damaged. Put an older version of it back.`);
}
/** Which recording belongs to which line, and whether it says what the line says now. `asked`: the words that were last given to the actor; `said`: the words that the recording `file` was made for. */
function voices(game, lines, people, folder) {
  const was = kept(game), at = join(game, folder ?? was.folder), said = lines.filter((l) => l.kind === 'line');
  const found = new Map((existsSync(at) ? readdirSync(at, { recursive: true }).map(String) : []).filter((f) => SOUND.test(f)).map((f) => [basename(f, extname(f)), join(at, f)]));
  const now = {}, state = new Map();
  for (const l of said) {
    const e = was.lines[l.id], file = l.id && found.get(l.id), mark = file ? createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16) : '';
    if (!l.id) { state.set(l, 'missing'); continue; }
    // a recording that is new since the last time was made from the words that were given then
    const words = !file ? undefined : e?.file === mark ? e.said : e?.asked ?? l.text;
    now[l.id] = { asked: l.text, ...(file ? { said: words, file: mark } : {}) };
    state.set(l, !file ? 'missing' : words === l.text ? 'there' : 'again');
  }
  const ids = new Set(lines.map((l) => l.id)), who = [...new Set(said.map((l) => l.who))];
  return {
    folder: folder ?? was.folder, now, state,
    strange: [...found].filter(([id]) => !ids.has(id)).map(([, f]) => relative(game, f).replaceAll('\\', '/')),
    people: who.map((key) => { const mine = said.filter((l) => l.who === key), n = (s) => mine.filter((l) => state.get(l) === s).length; return { who: key, name: people.find((p) => p.key === key)?.name ?? key, lines: mine.length, there: n('there'), missing: n('missing'), again: n('again') }; }),
  };
}

// The commands

export function look(game) {
  const { lines, loose, people } = linesOf(game), v = voices(game, lines, people), langs = languages(game), { table: t } = kept(game);
  return { lines: lines.length, unnamed: lines.filter((l) => !l.id).length, loose, languages: langs.map((l) => langState(lines, l)), voices: v.people, folder: v.folder, strange: v.strange, started: existsSync(join(game, HOME, 'voices')), ...(t ? { table: t.file, old: read(join(game, t.file)) !== tableOf(game, lines, langs, t.from) } : {}) };
}
function named(game) {
  if (!existsSync(join(game, INK))) throw Error(`There is no ${INK} in ${game}.`);
  const names = [...languages(game).flatMap((l) => l.all.filter((e) => e.ctx && !e.ctx.startsWith('name_') && !e.ctx.endsWith('_as')).map((e) => [e.ctx, e.id])), ...Object.entries(kept(game).lines).map(([id, l]) => [id, l.asked])];
  const all = linesOf(game, true, (scene, text) => names.find(([id, words]) => id.startsWith(`${scene}_`) && (words === text || text.endsWith(`: ${words}`)))?.[0]);
  for (const [path, text] of all.files) write(join(game, path), text);
  return all;
}
export function give(game, langs) {
  const odd = langs.find((l) => !LANG.test(l));
  if (odd) throw Error(`"${odd}" is no language. Write it as nl, fr or pt_BR.`);
  // read them first: a damaged one stops this before anything changes
  const had = languages(game), { table: t } = kept(game), { lines, people } = named(game);
  for (const lang of new Set([...had.map((h) => h.lang), ...langs])) write(join(game, HOME, `${lang}.po`), poOf(lang, lines, had.find((h) => h.lang === lang)?.all ?? [], people));
  write(join(game, HOME, '.gdignore'), '');
  if (t) write(join(game, t.file), tableOf(game, lines, languages(game), t.from));
}
const inGame = (game, path) => !isAbsolute(path) && !relative(game, join(game, path)).startsWith('..');
export function giveVoices(game, folder) {
  if (folder && !inGame(game, folder)) throw Error('The recordings stand in a folder of the game.');
  kept(game);
  const { lines, people } = named(game), v = voices(game, lines, people, folder);
  for (const p of v.people) {
    const talk = people.find((x) => x.key === p.who)?.talk ?? '';
    write(join(game, HOME, 'voices', `${p.who}.csv`), `\uFEFF${csv([['File', 'Scene', 'Place', 'Just before it', 'Line', 'Record', `How ${p.name} talks`],
      ...lines.filter((l) => l.kind === 'line' && l.who === p.who).map((l, i) => [`${l.id}.wav`, l.title, l.place, l.before, l.text, { there: '', missing: 'yes', again: 'again, the words changed' }[v.state.get(l)], i ? '' : talk])].map((row) => row.map(calm)))}`);
  }
  keep(game, { folder: v.folder, lines: v.now });
}
function keep(game, what) {
  // so that Godot doesn't take these lists for translations: the game reads the table
  write(join(game, HOME, '.gdignore'), '');
  write(join(game, LIST), `${JSON.stringify({ ...kept(game), ...what }, null, 2)}\n`);
}
/** The table that the game reads, by the names of the lines. What isn't finished has the words of the story, so a player never sees a name. */
function tableOf(game, lines, langs, from) {
  const code = (l) => l.replaceAll('_', '-'), godot = existsSync(join(game, 'project.godot')) || existsSync(join(game, 'game', 'project.godot')), name = (l) => (godot ? l : `${new Intl.DisplayNames(['en'], { type: 'language' }).of(code(l))}(${code(l)})`);
  const strs = langs.map(({ all }) => new Map(all.filter((e) => !e.old).map((e) => [e.ctx, e])));
  return csv([[godot ? 'keys' : 'Key', name(from), ...langs.map((l) => name(l.lang))], ...lines.map((l) => [l.id, l.text, ...strs.map((s) => (stateOf(l, s.get(l.id)) === 'done' ? s.get(l.id).str : l.text))])]);
}
function table(game, file, from) {
  if (!file || !LANG.test(from ?? '')) throw Error('Say where it goes and which language the story is in: table lines.csv --from en');
  if (!inGame(game, file)) throw Error('The table stands in the folder of the game.');
  const had = languages(game), { lines } = named(game);
  if (had.some((h) => h.lang === from)) throw Error(`The story is in ${from}, and there is a translation into ${from} too: ${HOME}/${from}.po.`);
  keep(game, { table: { file: file.replaceAll('\\', '/'), from } });
  write(join(game, file), tableOf(game, lines, had, from));
}

const count = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
function say(s) {
  console.log(`${count(s.lines, 'text')} in the story${s.unnamed ? `, ${s.unnamed} without a name yet (give or voices names them)` : ''}.`);
  for (const l of s.languages) console.log(`- ${l.lang}: ${l.done} done, ${l.todo} to do, ${l.again} to look at again because the words changed${l.behind ? '; its file is older than the story (give brings it up to date)' : ''}${l.wrong.length ? `; a value such as {coins} is not the same in ${l.wrong.join(', ')}` : ''}`);
  if (s.started) for (const v of s.voices) console.log(`- ${v.name}: ${v.there} of ${count(v.lines, 'line')} recorded, ${v.missing} missing, ${v.again} to record again because the words changed`);
  if (s.old) console.log(`${s.table}, which the game reads, is not up to date: run give.`);
  if (s.strange.length) console.log(`Recordings that belong to no line: ${s.strange.slice(0, 5).join(', ')}${s.strange.length > 5 ? ` and ${s.strange.length - 5} more` : ''}`);
  if (s.loose.length) console.log(`Not in the lists, because these lines are put together from pieces and nobody can translate or speak them as a whole:\n${s.loose.slice(0, 10).map((l) => `  ${l.file}:${l.row} ${l.text}`).join('\n')}${s.loose.length > 10 ? `\n  and ${s.loose.length - 10} more` : ''}`);
}
const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
function main([what, ...rest]) {
  const o = {}, list = [];
  for (let i = 0; i < rest.length; i++) if (rest[i] === '--json') o.json = true; else if (/^--(?:in|from)$/.test(rest[i])) o[rest[i].slice(2)] = rest[++i]; else list.push(rest[i]);
  if (!['look', 'give', 'voices', 'table'].includes(what)) throw Error('Use: node lines.mjs look|give|voices|table [folder of the game] ...');
  const hasDir = list[0] && (what === 'look' || what === 'voices' || (what === 'table' ? list.length > 1 : existsSync(join(list[0], INK)) || (!LANG.test(list[0]) && isDir(list[0]))));
  const game = resolve(hasDir ? list.shift() : '.');
  if (what !== 'look' && !existsSync(join(game, INK))) throw Error(`There is no ${INK} in ${game}.`);
  if (what === 'give') give(game, list);
  if (what === 'voices') giveVoices(game, o.in);
  if (what === 'table') table(game, list[0], o.from);
  const s = look(game);
  if (o.json) console.log(JSON.stringify(s)); else say(s);
  if (what === 'look' && (s.old || s.languages.some((l) => l.wrong.length))) process.exitCode = 1;
}
if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
