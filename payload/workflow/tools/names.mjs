#!/usr/bin/env node
// npm run names [-- --all | --json | --used <n> | --say <path or code name>...]: what the app has no plain name for yet (workflow/names.json, lib/names.mjs),
// so an agent can name a whole app at once: each part (its folder), each folder inside it and each file of the app's code without a name, with the
// first sentence of its opening comment as a hint, then the settings and functions used in many files (5, --used) without
// one, with the comment over them. Also says a name that breaks the rules and a name whose file is gone, and keeps the file in
// order: nested like the folders, then the settings and functions.
// The names themselves are written by an agent that reads the files (a script cannot tell what a file is for); after that,
// each hand-over asks for the names of the new files it makes (picture.mjs), so the list grows with the app.
import './lib/nowindow.mjs';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { codeTest } from './lib/lang.mjs';
import { readConfig } from './lib/config.mjs';
import { globToRegExp, matchesAny } from './lib/glob.mjs';
import { partOf } from './lib/picture.mjs';
import { FOLDER_NAME, namesFile, flatNames, readNames, sayPath, sortedNamesText, unnamed, usedCodeNames } from './lib/names.mjs';
import { standalone } from './lib/standalone.mjs';

const NAMES_FILE = namesFile();
const git = (...a) => { try { return execFileSync('git', ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 }).trim(); } catch { return ''; } };
const root = standalone?.projectRoot ?? (git('rev-parse', '--show-toplevel') || process.cwd());
process.chdir(root);
const args = process.argv.slice(2);
const config = readConfig();
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);

// the app's code as the change's figure counts it (picture.mjs): the roots the gate reads, less the tests and the kit's own files
const isTest = config.tests ? (f) => globToRegExp(config.tests).test(f) : () => false;
const isCode = codeTest(config);
const tracked = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter((f) => f && existsSync(f));
const files = tracked.filter((f) => (config.roots ?? ['src']).some((r) => f.startsWith(r + '/')) && !matchesAny(f, config.skipFiles ?? []) &&
  isCode(f) && !isTest(f) && !f.startsWith('workflow/') && !/(^|\/)tests?\//.test(f) && !/[._-](test|spec)s?\.[^./]+$/.test(f));

/** A hint for the one who names a file: the first sentence of the comment it opens with (at most 160 characters), or ''. */
function hint(f) {
  const out = [];
  for (const line of (read(f) ?? '').split('\n').slice(0, 40)) {
    const l = line.trim();
    if (!out.length && (!l || l.startsWith('#!') || /^['"]use (strict|client)['"];?$/.test(l))) continue;
    // a banner (// =====) is no words
    if (/^(?:\/\/[/!]?|#|\/?\*+\/?)\s*[=\-*#~_]{3,}\s*$/.test(l)) continue;
    const m = /^(?:\/\/[/!]?|#(?=\s|$)|\/\*\*?|\*(?!\/)|"""|''')\s?(.*?)(?:\*\/|"""|''')?$/.exec(l);
    if (!m) break;
    if (m[1]) out.push(m[1]); else if (out.length) break;
  }
  const text = out.join(' ').replace(/\s+/g, ' ').trim();
  const first = /^.*?[.!?](?=\s|$)/.exec(text)?.[0] ?? text;
  return first.length > 160 ? first.slice(0, 157) + '...' : first;
}

const { names, problems } = readNames(read(NAMES_FILE));
const missing = unnamed({ files, names, partOf, hint });

// --say <path or code name>...: how to say each in what the owner reads (its name, in the folder it sits in); nothing written
if (args.includes('--say')) {
  const keys = args.slice(args.indexOf('--say') + 1).filter((a) => !a.startsWith('--')), w = Math.max(0, ...keys.map((k) => k.length));
  for (const k of keys) {
    const s = sayPath(names, k);
    console.log(k.padEnd(w) + '   ' + (s.name ? s.name + (s.in ? ' (in ' + s.in + ')' : '') : 'no name yet' + (s.in ? ', in ' + s.in : '') + ': add one to ' + NAMES_FILE));
  }
  process.exit(0);
}

// the file in order, by folder, so a person reads it part by part (only when it is a list of names, and only when it changed)
const tops = new Set(tracked.map((f) => f.split('/')[0]));
const isPath = (k) => k.includes('/') || tops.has(k);
let sorted = false, keep = '';
try {
  const raw = read(NAMES_FILE), obj = raw == null ? null : JSON.parse(raw.replace(/^\u{FEFF}/u, ''));
  const flat = obj && typeof obj === 'object' && !Array.isArray(obj) ? flatNames(obj) : null;
  if (flat && flat.every(([, v]) => typeof v === 'string')) {
    const text = sortedNamesText(Object.fromEntries(flat), isPath);
    // written only when it reads back as the very same names: a key written twice, or a folder called "name", stays as it is
    const back = flatNames(JSON.parse(text)), same = back.length === flat.length && new Set(flat.map(([k]) => k)).size === flat.length &&
      back.every(([k, v]) => flat.some(([k2, v2]) => k2 === k && v2 === v));
    if (!same) keep = 'a key is written twice, or a folder is called "' + FOLDER_NAME + '"';
    else if (text !== raw.replace(/^\u{FEFF}/u, '').replace(/\r\n/g, '\n') && !args.includes('--json')) { writeFileSync(NAMES_FILE, text); sorted = true; }
  }
} catch {}

// the settings and functions many files use: what a figure or a step may name, so they are named once, up front
const at = args.indexOf('--used'), min = at >= 0 ? Math.max(1, Number(args[at + 1]) || 5) : 5;
const scripts = files.filter((f) => /\.[cm]?[jt]sx?$/.test(f));
const texts = new Map(scripts.map((f) => [f, read(f) ?? '']));
/** The comment over a declaration, its first sentence: what it is for. */
const over = (file, name) => {
  const lines = (texts.get(file) ?? '').split('\n'), i = lines.findIndex((l) => new RegExp('^export\\s+(?:async\\s+)?(?:const|let|function\\*?)\\s+' + name.replace(/\$/g, '\\$') + '\\b').test(l));
  const out = [];
  for (let j = i - 1; j >= 0 && j > i - 12; j--) { const m = /^\s*(?:\/\/+|\/\*\*?|\*(?!\/))\s?(.*?)(?:\*\/)?\s*$/.exec(lines[j]); if (!m) break; if (m[1]) out.unshift(m[1]); }
  const t = out.join(' ').replace(/\s+/g, ' ').trim(), first = /^.*?[.!?](?=\s|$)/.exec(t)?.[0] ?? t;
  return first.length > 160 ? first.slice(0, 157) + '...' : first;
};
const code = usedCodeNames(texts, min).filter((c) => !names.has(c.name)).map((c) => ({ ...c, hint: over(c.file, c.name) }));
const gone = [...names.keys()].filter((k) => k.includes('/') && !existsSync(k.replace(/\/$/, '')));
const parts = new Set(files.map(partOf));

if (args.includes('--json')) { console.log(JSON.stringify({ files: files.length, parts: parts.size, missing, code, problems, gone }, null, 2)); process.exit(0); }
if (keep) console.log('names: ' + NAMES_FILE + ' left as it is, not put in order: ' + keep);
if (sorted) console.log('names: ' + NAMES_FILE + ' put in order: nested by folder, then the settings and functions');
const named = files.length - missing.filter((m) => m.kind === 'file').length;
const folderCount = new Set(files.flatMap((f) => { const part = partOf(f), s = f.split('/'), out = []; for (let i = s.length - 1; i > 0; i--) { const d = s.slice(0, i).join('/'); if (part === '.' || d.length <= part.length) break; out.push(d); } return out; })).size;
console.log('names: ' + named + ' of ' + files.length + ' files' + (folderCount ? ', ' : ' and ') + (parts.size - missing.filter((m) => m.kind === 'part').length) + ' of ' + parts.size + ' parts' + (folderCount ? ' and ' + (folderCount - missing.filter((m) => m.kind === 'folder').length) + ' of ' + folderCount + ' folders inside them' : '') + ' have a name in ' + NAMES_FILE + (code.length ? '; ' + code.length + ' settings and functions used in ' + min + ' files or more have none' : ''));
for (const p of problems) console.log('names: ' + p);
for (const k of gone) console.log('names: "' + k + '" names a file or folder that is gone: take it out');
const every = [...missing.map((m) => 'missing: ' + m.key + (m.hint ? '\t' + m.hint : '')),
  ...code.map((c) => 'missing: ' + c.name + ' (used in ' + c.uses + ' files; ' + c.file + ')' + (c.hint ? '\t' + c.hint : ''))];
const shown = args.includes('--all') ? every : every.slice(0, 150);
for (const l of shown) console.log(l);
if (shown.length < every.length) console.log('missing: ' + (every.length - shown.length) + ' more (npm run names -- --all)');
if (every.length) console.log('next: add each to ' + NAMES_FILE + ' as "<path or code name>": "<name>", at most four words, said like a noun that can start a sentence ("The results panel", "Route scoring"); then run this again');
