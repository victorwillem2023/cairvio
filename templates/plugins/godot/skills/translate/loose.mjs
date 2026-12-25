#!/usr/bin/env node
// Finds text in a Godot game that a translator can't reach, and mistakes in the tables with translations. It reads files only, so it needs no Godot.
//   node loose.mjs <folder with project.godot>            what is loose. It ends with 1 when there is something new
//   node loose.mjs <folder with project.godot> --later    what is loose today goes on a list, and from now on only what comes after counts
// All: [--list file for that list]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Folders and files that are no part of what a player reads. */
const PASS = /^(?:\.|addons$|node_modules$)/, OUTSIDE = /^(?:tests?|tools|dist|build)$/, HELPER = /^play\.gd$|(?:^|\/)(?:test_\w+|\w+_test)\.gd$/, NUMBERS = /(?:^|\/)(?:feel|balance|package|package-lock|tsconfig|export_credentials)\.json$/;
/** What the player sees of a node in Godot. */
const SHOWN = 'text|tooltip_text|placeholder_text|title|dialog_text|ok_button_text|cancel_button_text';
const IN_SCENE = new RegExp(`^(${SHOWN}|popup/item_\\d+/text|item_\\d+/text|tab_\\d+/title) = "((?:[^"\\\\]|\\\\[^])*)"`, 'gm');
const SET = new RegExp(`\\.(?:${SHOWN})\\s*\\+?=(?!=)`), CALLS = /(?:\.|\b)(?:set_text|set_tooltip_text|set_placeholder|set_title|add_text|append_text|parse_bbcode|add_item|add_check_item|add_radio_check_item|add_icon_item|set_item_text|add_tab|set_tab_title|add_button|add_cancel_button|draw_string|draw_multiline_string)\s*\(/;
/** In a script on a label or a button, `text = ` is its own text. */
const OWN = new RegExp(`(?:^|:)\\s*(?:self\\.)?(?:${SHOWN})\\s*\\+?=(?!=)`), IS_TEXT = /^extends\s+(?:\w*(?:Label|Button|Dialog)|CheckBox|LineEdit|TextEdit|Window|Popup\w*)\b/m;
/** Names under which a game often keeps words for the player, in its own data. */
const WORDS = /^(?:name|title|text|label|description|desc|say|says|line|lines|message|question|answer|answers|choice|choices|hint|tip)$/i;
/** Words for whoever builds the game, or for the computer. */
const NOT_SHOWN = /\b(?:print\w*|push_error|push_warning|assert|load|preload|get_node\w*|has_node|find_child|get|has|erase|connect|emit_signal|call|call_deferred|has_method|is_action\w*|get_action_strength|get_axis|get_vector|play|open|set_shader_parameter|get_setting|set_setting|eval|get_environment|add_user_signal|is_in_group|add_to_group|get_nodes_in_group|begins_with|ends_with|split|join|replace|match|matchn|compile|warning_ignore\w*|export\w*|get_theme_\w+|add_theme_\w+|has_feature|contains|find|to_node|RegEx)\s*\($/;

const LETTERS = /\p{L}{2}/u;
/** What is left to translate: without places to fill in, marks for bold and colour, and addresses. */
const bare = s => s.replace(/%(?:[-+0]*[\d.*]*[scdoxXfv]|%)|\{\w*\}|\[\/?\w+[^\]]*\]|(?:res|user|https?|uid):\/\/\S+/g, ' ');
const isWords = s => LETTERS.test(bare(s));
/** Several words, like a person says them. A shader or a piece of code isn't. */
const isSentence = s => /\p{L}[\p{L}'’]*[,:;]? +\p{L}/u.test(bare(s)) && !/[;{}]\s*(?:\n|$)|^\s*(?:shader_type|SELECT|extends)\b/.test(s);
const unescape = s => s.replace(/\\(n|t|"|'|\\)/g, (_, c) => ({ n: '\n', t: '\t' })[c] ?? c);

const read = f => readFileSync(f, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const lineAt = (text, i) => text.slice(0, i).split('\n').length;
const under = (root, at = '') => readdirSync(join(root, at), { withFileTypes: true }).flatMap(f => {
  if (PASS.test(f.name) || (!at && OUTSIDE.test(f.name))) return [];
  const path = at ? `${at}/${f.name}` : f.name;
  return f.isDirectory() ? (existsSync(join(root, path, '.gdignore')) ? [] : under(root, path)) : [path];
});

/** A table of rows, also with commas, quotes and new lines inside a cell. */
export function rowsOf(text) {
  const by = [',', ';', '\t'].map(d => [text.split('\n', 1)[0].split(d).length, d]).sort((a, b) => b[0] - a[0])[0][1], rows = [[]];
  for (let i = 0, cell = '', open = false; i <= text.length; i++) {
    const c = text[i];
    if (open) { if (c === undefined || (c === '"' && text[i + 1] !== '"')) open = false; else { if (c === '"') i++; cell += c; } }
    else if (c === '"' && !cell) open = true;
    else if (c === by || c === '\n' || c === undefined) { rows.at(-1).push(cell); cell = ''; if (c === '\n') rows.push([]); }
    else cell += c;
  }
  return rows.map((cells, i) => ({ cells, row: i + 1 })).filter(r => r.cells.some(Boolean));
}

const LOCALE = /^[a-z]{2,3}(?:[_-][A-Za-z]{2,4}){0,2}$/, SPOKEN = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
/** "nl" is a language and "hp" isn't, so a table with enemies is told from one with words. */
const isLocale = l => { try { return LOCALE.test(l) && Boolean(SPOKEN.of(l.split(/[_-]/)[0])); } catch { return false; } };
/** The file Godot makes of one column. It writes a language in its own way: pt_BR. */
const madeOf = (path, l) => `${path.slice(0, -4)}.${l.split(/[_-]/).map((p, i) => (!i ? p.toLowerCase() : p.length === 4 ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p.toUpperCase())).join('_')}.translation`;
function csvTable(path, text, on) {
  const [head, ...rest] = rowsOf(text);
  if (!head) return null;
  // a column with _ is for the translator, and one with ? is for Godot
  const locales = head.cells.map((c, i) => [c.trim(), i]).filter(([c, i]) => i && c && !/^[_?]/.test(c));
  // Godot takes every .csv for a table with words, also one with numbers of the game
  if (!locales.length || !(locales.some(([l]) => on.includes(madeOf(path, l))) || (/^(?:keys?|id|)$/i.test(head.cells[0].trim()) && locales.every(([l]) => isLocale(l))))) return null;
  return { path, locales: locales.map(([l]) => l), entries: rest.filter(r => r.cells[0] && !r.cells[0].startsWith('?')).map(r => ({ key: unescape(r.cells[0]), row: r.row, says: Object.fromEntries(locales.map(([l, i]) => [l, r.cells[i] ?? ''])) })) };
}
function poTable(path, text) {
  const piece = (block, word) => { const m = new RegExp(`^${word}(?:\\[0\\])? ((?:"(?:[^"\\\\]|\\\\.)*"\\s*)+)`, 'm').exec(block); return m ? unescape([...m[1].matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x => x[1]).join('')) : null; };
  const blocks = text.split(/\n\s*\n/).filter(b => /^msgid /m.test(b) && !/^#~/m.test(b)), locale = /Language: *([\w-]+)/.exec(text)?.[1] ?? basename(path, '.po');
  let row = 1;
  const entries = blocks.map(b => { const at = text.indexOf(b); row = lineAt(text, at); return { key: piece(b, 'msgid') ?? '', about: piece(b, 'msgctxt') ?? '', row, says: path.endsWith('.pot') ? {} : { [locale]: /^#,.*\bfuzzy\b/m.test(b) ? '' : piece(b, 'msgstr') ?? '' } }; }).filter(e => e.key);
  return { path, locales: path.endsWith('.pot') ? [] : [locale], entries };
}

/** The strings in a script, each with what stands before and after it in the same statement. */
export function stringsOf(code) {
  const out = [];
  let before = '', deep = 0;
  for (let i = 0; i < code.length;) {
    const c = code[i];
    if (c === '#') { while (i < code.length && code[i] !== '\n') i++; continue; }
    if (c === '"' || c === "'") {
      const mark = code.startsWith(c.repeat(3), i) ? c.repeat(3) : c, raw = /(?:^|[^\w])r$/.test(before), from = i;
      i += mark.length;
      let text = '';
      while (i < code.length && !code.startsWith(mark, i)) { if (code[i] === '\\') text += code[i++]; text += code[i++] ?? ''; }
      i += mark.length;
      const rest = code.slice(i).split('\n', 1)[0];
      out.push({ text: raw ? text : unescape(text), line: lineAt(code, from), before, after: rest });
      before += '""';
      continue;
    }
    if ('([{'.includes(c)) deep++;
    if (')]}'.includes(c)) deep = Math.max(0, deep - 1);
    if (c === '\n' && !deep && !/\\\s*$/.test(before)) before = ''; else before += c;
    i++;
  }
  return out;
}

/** Whether the string stands inside the brackets of tr() or its kind. */
function inTr(before) {
  let deep = 0;
  for (let i = before.length - 1; i >= 0; i--) {
    if (before[i] === ')') deep++;
    else if (before[i] === '(' && deep-- === 0) { if (/\b(?:tr|atr|tr_n|atr_n|translate|translate_plural)$/.test(before.slice(0, i))) return true; deep = 0; }
  }
  return false;
}

/** The functions of a game that put something they are given on the screen, like `func say(big): label.text = big`, with which of their values that is. `known`: those found before, for one that hands it on. */
export function showers(code, known = new Set()) {
  const out = [];
  for (const [, name, takes, body] of code.matchAll(/^[ \t]*(?:static )?func (\w+)\(([^)]*)\)[^\n]*?:(.*(?:\n(?:[ \t]+.*)?)*)/gm)) {
    takes.split(',').forEach((one, i) => {
      const value = /^\s*(\w+)/.exec(one)?.[1];
      if (value && new RegExp(`(?:\\.(?:${SHOWN})\\s*\\+?=(?!=)[^\\n]*|${CALLS.source}[^\\n]*)\\b${value}\\b(?!\\.)`).test(body) || (value && handsOn(body, value, known))) out.push([name, i]);
    });
  }
  return out;
}
const handsOn = (body, value, known) => [...body.matchAll(new RegExp(`(?<![.\\w])${value}\\b(?!\\.)`, 'g'))].some(m => givenTo(body.slice(0, m.index)).some(([name, i]) => known.has(`${name} ${i}`)));
/** The functions the string is given to, from the inside out, with its place among what they get. */
function givenTo(before) {
  const out = [];
  let deep = 0, place = 0;
  for (let i = before.length - 1; i >= 0; i--) {
    const c = before[i];
    if (')]}'.includes(c)) deep++;
    else if ('([{'.includes(c)) { if (deep) deep--; else { const name = c === '(' && /(\w+)$/.exec(before.slice(0, i))?.[1]; if (name) out.push([name, place]); place = 0; } } else if (c === ',' && !deep) place++;
  }
  return out;
}

function inScript(path, code, known, add, shows) {
  const itself = IS_TEXT.test(code);
  for (const s of stringsOf(code)) {
    if (!isWords(s.text) || /[&^$]$/.test(s.before) || /^\s*:(?!=)/.test(s.after)) continue;
    const is = { path, line: s.line, text: s.text }, there = known.has(s.text);
    if (inTr(s.before)) { if (/\b(?:tr|atr|tr_n|atr_n|translate|translate_plural)\(\s*$/.test(s.before) && !there) add('missing', is); continue; }
    // the last statement on the line, so what was set before a ; doesn't count
    const now = s.before.slice(s.before.lastIndexOf(';') + 1);
    if (NOT_SHOWN.test(now) || /[\w)\]]\[\s*$/.test(now) && /^\s*\]/.test(s.after)) continue;
    if (/(?:==|!=|\bin)\s*$/.test(now) || /^\s*(?:==|!=|in\b)/.test(s.after)) continue;
    if (/\bfont_names\b/.test(now)) continue;
    if (SET.test(now) || (itself && OWN.test(now)) || CALLS.test(now) || givenTo(now).some(([name, i]) => shows.has(`${name} ${i}`))) {
      if (!there) add('loose', is);
      // Godot looks up the whole text, so with something put in or added it finds nothing
      else if (/^\s*(?:%|\+)/.test(s.after) || /(?:\+|%)\s*$/.test(now) || /\+=\s*$/.test(now)) add('loose', { ...is, why: 'it is in the table, but something is put in or added, so Godot doesn’t find it. Write tr("...") around it' });
    } else if (!there && (isSentence(s.text) || WORDS.test(/""\s*:\s*$/.test(now) ? keyBefore(code, s) : ''))) add('perhaps', is);
  }
}
/** The word before the colon, when the string is a value in a list with names. */
const keyBefore = (code, s) => { const line = code.split('\n')[s.line - 1] ?? '', at = line.indexOf(s.text); return /["'](\w+)["']\s*:\s*["']$/.exec(line.slice(0, at))?.[1] ?? ''; };

function inScene(path, text, known, add) {
  const starts = [...text.matchAll(/^\[(\w+)([^\n]*)\]$/gm)], off = [];
  starts.forEach((m, i) => {
    const body = text.slice(m.index, starts[i + 1]?.index), name = /\bname="([^"]*)"/.exec(m[2])?.[1], parent = /\bparent="([^"]*)"/.exec(m[2])?.[1];
    const at = parent === undefined ? '' : parent === '.' ? name : `${parent}/${name}`, mode = /^auto_translate_mode = (\d)/m.exec(body)?.[1];
    // switched off for this node and what is in it: somebody decided that
    if (mode === '2' || /^auto_translate = false/m.test(body)) off.push(at);
    const never = mode !== '1' && off.some(o => o === '' || o === at || at.startsWith(`${o}/`));
    if (m[1] === 'node' && !never) for (const p of body.matchAll(IN_SCENE)) { const said = unescape(p[2]); if (isWords(said) && !known.has(said)) add('loose', { path, line: lineAt(text, m.index + p.index), text: said, on: name }); }
    if (m[1] !== 'node') for (const p of body.matchAll(/^(\w+) = "((?:[^"\\]|\\[^])*)"/gm)) { const said = unescape(p[2]); if (WORDS.test(p[1]) && isWords(said) && !known.has(said)) add('perhaps', { path, line: lineAt(text, m.index + p.index), text: said }); }
  });
}

function inData(path, text, known, add) {
  let data;
  try { data = JSON.parse(text); } catch { return; }
  const walk = (v, key) => {
    if (typeof v === 'string') { if (WORDS.test(key) && isWords(v) && !known.has(v)) add('perhaps', { path, line: lineAt(text, Math.max(0, text.indexOf(JSON.stringify(v)))), text: v }); }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, Array.isArray(v) ? key : k);
  };
  walk(data, '');
}

/** What the game fills in. Godot fills in each % by its place, so their order counts, and a name in {} can stand anywhere. */
const fills = s => [...(s.replace(/%%/g, '').match(/%[-+0]*[\d.*]*[scdoxXfv]/g) ?? []).map(p => `%${p.at(-1)}`), ...(s.match(/\{\w+\}/g) ?? []).sort()].join(' ');
const marks = s => (s.match(/\[\/?[a-z]\w*(?=[\]= ])/g) ?? []).sort().join(' ');
/** What is wrong in the tables themselves. */
function inTables(tables, project) {
  const wrong = [], on = project.slice(project.indexOf('locale/translations=')), seen = new Map();
  for (const t of tables) {
    if (t.path.endsWith('.csv')) for (const l of t.locales) { const made = madeOf(t.path, l); if (!on.includes(`"res://${made}"`)) wrong.push(`${t.path}: ${l} isn’t switched on in the game. Add res://${made} under Project Settings, Localization.`); }
    if (t.path.endsWith('.po') && !on.includes(`"res://${t.path}"`)) wrong.push(`${t.path} isn’t switched on in the game. Add it under Project Settings, Localization.`);
    for (const e of t.entries) {
      const at = `${t.path}:${e.row}`, from = isWords(e.says[t.locales[0]] ?? '') && t.path.endsWith('.csv') ? e.says[t.locales[0]] : e.key, twice = `${t.path.endsWith('.csv') ? '' : t.path}\0${e.about ?? ''}\0${e.key}`;
      if (seen.has(twice)) wrong.push(`${at}: "${short(e.key)}" stands in ${seen.get(twice)} too.`); else seen.set(twice, at);
      for (const l of t.locales) {
        const says = e.says[l];
        if (!says.trim()) { wrong.push(`${at}: "${short(e.key)}" has no ${l} yet.`); continue; }
        if (fills(says) !== fills(from)) wrong.push(`${at}: ${l} fills in ${fills(says) || 'nothing'}, and the first language ${fills(from) || 'nothing'}. The game can stumble over that.`);
        if (marks(says) !== marks(from)) wrong.push(`${at}: ${l} has other marks for bold or colour than the first language.`);
      }
    }
  }
  return wrong;
}

const short = s => { const one = s.replace(/\s+/g, ' ').trim(); return one.length > 70 ? `${one.slice(0, 69)}…` : one; };

/** Everything about the text of one game. */
export function look(root) {
  const project = read(join(root, 'project.godot')), files = under(root), out = { loose: [], missing: [], perhaps: [] };
  const tables = files.flatMap(f => (f.endsWith('.csv') ? csvTable(f, read(join(root, f)), project) ?? [] : /\.pot?$/.test(f) ? poTable(f, read(join(root, f))) : []));
  const known = new Set(tables.flatMap(t => t.entries.map(e => e.key))), add = (kind, it) => out[kind].push(it);
  const scripts = new Map(files.filter(f => f.endsWith('.gd') && !HELPER.test(f)).map(f => [f, read(join(root, f))]));
  let shows = new Set();
  for (let more = true, turn = 0; more && turn < 5; turn++) { const next = new Set([...scripts.values()].flatMap(c => showers(c, shows).map(([name, i]) => `${name} ${i}`))); more = next.size > shows.size; shows = next; }
  for (const f of files) {
    if (/\.t(?:scn|res)$/.test(f)) inScene(f, read(join(root, f)), known, add);
    else if (scripts.has(f)) inScript(f, scripts.get(f), known, add, shows);
    else if (f.endsWith('.json') && !NUMBERS.test(f)) inData(f, read(join(root, f)), known, add);
  }
  return { ...out, tables, wrong: inTables(tables, project) };
}

/** Where the project keeps something about a game for its checks: outside the game, and apart for each game when there are more. */
export function testsOf(root) {
  const git = spawnSync('git', ['rev-parse', '--show-prefix', '--show-toplevel'], { cwd: root, encoding: 'utf8', windowsHide: true }), [prefix, top] = git.status === 0 ? git.stdout.split('\n').map(l => l.trim()) : ['', ''];
  return { tests: join(top ? resolve(top) : root, 'tests'), name: prefix.replace(/\/$/, '').replaceAll('/', '-') };
}
const listOf = root => { const { tests, name } = testsOf(root); return join(tests, `loose-text${name && `-${name}`}.json`); };
const idOf = it => `${it.path}: ${it.text}`;

const USE = 'Use: node loose.mjs <folder with project.godot> [--later] [--list file].';
function main(args) {
  const o = {}, rest = [];
  for (let i = 0; i < args.length; i++) if (args[i] === '--later') o.later = true; else if (args[i] === '--list' && args[i + 1]) o.list = args[++i]; else rest.push(args[i]);
  if (rest.length !== 1 || rest[0].startsWith('--')) throw Error(USE);
  const root = resolve(rest[0]);
  if (!existsSync(join(root, 'project.godot'))) throw Error(`There is no project.godot in ${root}.`);
  const list = o.list ? resolve(o.list) : listOf(root), { loose, missing, perhaps, tables, wrong } = look(root);
  if (o.later) {
    mkdirSync(dirname(list), { recursive: true });
    writeFileSync(list, `${JSON.stringify([...new Set(loose.map(idOf))].sort(), null, 2)}\n`);
    console.log(`${loose.length} loose texts are on the list for later, in ${list}. From now on only new ones count.`);
    return;
  }
  const later = new Set(existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : []), fresh = loose.filter(l => !later.has(idOf(l)));
  const say = (title, all, most) => { if (all.length) console.log(`${title}\n${all.slice(0, most).map(l => (typeof l === 'string' ? `  ${l}` : `  ${l.path}:${l.line} "${short(l.text)}"${l.why ? `: ${l.why}` : ''}`)).join('\n')}${all.length > most ? `\n  and ${all.length - most} more` : ''}\n`); };
  console.log(tables.length ? `${tables.reduce((n, t) => n + t.entries.length, 0)} texts in ${tables.map(t => `${t.path}${t.locales.length ? ` (${t.locales.join(', ')})` : ''}`).join(', ')}.\n` : 'There is no table with translations yet, so all text of the game is loose.\n');
  say(`Loose text, that a translator can't reach (${fresh.length}):`, fresh, 40);
  say(`Asked for with tr(), but in no table (${missing.length}):`, missing, 40);
  say(`Wrong in the tables (${wrong.length}):`, wrong, 40);
  say(`Perhaps for the player too, look for yourself (${perhaps.length}). These don't count:`, perhaps, 20);
  const old = loose.length - fresh.length;
  if (old) console.log(`${old} more stand on the list for later.`);
  if (!fresh.length && !missing.length && !wrong.length) console.log(`No ${old ? 'new ' : ''}loose text was found.`); else process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
