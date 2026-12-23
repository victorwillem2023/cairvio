#!/usr/bin/env node
// Move files or folders without breaking their imports, and give a folder its front door (lib/move.mjs). TypeScript and
// JavaScript; a file in another language is refused ("not yet"), never guessed.
//   npm run move -- <from> <to>                 one file or folder, renamed or moved into <to> (an existing folder, or <to>/)
//   npm run move -- <a> <b> <c> <folder>        several into one folder
//   npm run move -- ... --door <folder> --job "<what the folder does>"
//        then <folder>/index.ts re-exports what code outside the folder imports from it, and those imports name the folder
//   --dry   only print what would change
// It moves the files (git keeps them as renames), rewrites every import of them (relative paths and tsconfig aliases, the way
// each was written) and the moved files' own imports, and renames their paths in workflow/config/ and both baselines. It
// lists the docs that name a moved path; npm run map, the typecheck and the tests come after.
import './lib/nowindow.mjs'; // no console window per child process on Windows (lib/nowindow.mjs): first, before anything starts one
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import { projectAliases } from './lib/graph.mjs';
import { groupKey, sideBySide } from './lib/structure.mjs';
import { linesNaming, NOT_YET, planDoor, planMove, renameJsonPaths, SCRIPT } from './lib/move.mjs';
import { CONFIG_DIR, hasConfigFolder, LEGACY, readConfig, writeConfig } from './lib/config.mjs';
import { cmd, standalone, inMode } from './lib/standalone.mjs';

const git = (...a) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 << 20 });
let root;
try { root = standalone?.projectRoot ?? git('rev-parse', '--show-toplevel').trim(); } catch { console.log('move: not in a git repository'); process.exit(1); }
process.chdir(root);
const args = process.argv.slice(2);
const opt = (f) => {
  if (!args.includes(f)) return null;
  const v = args[args.indexOf(f) + 1];
  if (!v || v.startsWith('--')) { console.log(`move: nothing changed: ${f} needs a value`); process.exit(1); }
  return v;
};
const dry = args.includes('--dry');
const doorAt = opt('--door'), job = opt('--job');
const plain = args.filter((a, i) => !a.startsWith('--') && !['--door', '--job'].includes(args[i - 1]));
const norm = (p) => posix.normalize(p.replace(/\\/g, '/')).replace(/^\.\//, '').replace(/\/+$/, '');
if ((plain.length === 1 || (!plain.length && !doorAt)) || plain.some((p) => norm(p).startsWith('..') || posix.isAbsolute(norm(p)))) {
  console.log(`usage: ${cmd('move <from>... <to> [--door <folder> --job "<what it does>"] [--dry]')}   (paths inside the project)`);
  process.exit(1);
}
const fail = (lines) => { console.log([].concat(lines).join('\n')); process.exit(1); };

const tracked = new Set(git('ls-files', '-z').split('\0').filter(Boolean));
const all = [...new Set([...tracked, ...git('ls-files', '-z', '-o', '--exclude-standard').split('\0').filter(Boolean)])].filter((f) => existsSync(f));
const known = new Set(all);
const isDir = (p) => existsSync(p) && statSync(p).isDirectory();

// what goes where: each file, and each folder moved whole (its paths in the config are renamed as a folder: "src/x/**")
const moves = new Map(), folders = new Map(), problems = [];
if (plain.length) {
  const to = norm(plain.at(-1)), froms = plain.slice(0, -1).map(norm);
  const into = froms.length > 1 || isDir(to) || /[\\/]$/.test(plain.at(-1));
  for (const from of froms) {
    const dest = into ? posix.join(to, posix.basename(from)) : to;
    if (isDir(from) && from.toLowerCase() === dest.toLowerCase()) { problems.push(`${from}: a folder's new case only: move it to another name first, then to ${dest}`); continue; }
    if (isDir(from)) {
      const files = all.filter((f) => f.startsWith(from + '/'));
      if (!files.length) { problems.push(`${from}: no files in it`); continue; }
      folders.set(from, dest);
      for (const f of files) moves.set(f, dest + f.slice(from.length));
    } else if (known.has(from)) moves.set(from, dest);
    else problems.push(`${from}: no such file in the project`);
  }
  for (const [o, n] of moves) {
    if (NOT_YET.test(o)) problems.push(`${o}: not yet: ${cmd('move')} rewrites TypeScript and JavaScript imports only, so a ${posix.extname(o)} file is moved by hand`);
    if (o === n) problems.push(`${o}: already there`);
    // a new case only (Peak.ts -> peak.ts) is no clash, though Windows and macOS say the new name exists
    else if (known.has(n) || (o.toLowerCase() !== n.toLowerCase() && existsSync(n))) problems.push(`${n}: already exists`);
  }
  const targets = [...moves.values()];
  if (new Set(targets).size !== targets.length) problems.push('two files would land on the same path');
}
if (doorAt && NOT_YET.test(doorAt)) problems.push(`${doorAt}: a front door is a folder`);
if (problems.length) fail(['move: nothing changed:', ...problems.map((p) => '  ' + p)]);

const config = readConfig();
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : null);
const aliases = projectAliases(config.apps, read);
const texts = new Map(all.filter((f) => SCRIPT.test(f) && statSync(f).size < 4 << 20).map((f) => [f, readFileSync(f, 'utf8')]));

// 1. the moves: the files' new texts (their own imports rewritten) and every importer's
const plan = planMove(texts, known, moves, { aliases });
if (plan.problems.length) fail(['move: nothing changed: these imports would not reach their file after the move:', ...plan.problems.slice(0, 20).map((p) => '  ' + p)]);
const oldOf = new Map([...moves].map(([o, n]) => [n, o]));
const rewritten = [...plan.texts].filter(([f, t]) => t !== texts.get(oldOf.get(f) ?? f)).map(([f]) => f);
const after = new Map([...texts].map(([f, t]) => [moves.get(f) ?? f, t]));
for (const [f, t] of plan.texts) after.set(f, t);
const knownAfter = new Set(all.map((f) => moves.get(f) ?? f));
// the gate's baseline and the unused one too: a known circle, copy or unused export keeps matching under its new path
// (only the lines of its circles and copies are put back in order: a reason or a rule name is left as written; a folder circle
// is named again by the folders side by side, the way the gate names it after a folder moved deeper or higher)
const gateBaseline = config.baseline ?? 'workflow/tools/baseline.json';
const linesIn = (text, keys) => { try { const b = JSON.parse(text); return new Set(keys.flatMap((k) => b[k] ?? [])); } catch { return new Set(); } };
// the settings as the code reads them (the kit's defaults too, so a default glob that named a moved folder is written into the
// project's own file under its new name; lib/config.mjs writes only what differs)
const settingsAt = hasConfigFolder() ? `${CONFIG_DIR}/` : LEGACY;
const unusedBaseline = standalone ? '.cairvio/unused-baseline.json' : 'workflow/tools/unused-baseline.json';
const jsons = [settingsAt, gateBaseline, unusedBaseline].filter((f) => f === settingsAt || existsSync(f)).map((f) => {
  const text = f === settingsAt ? `${JSON.stringify(config, null, 2)}\n` : readFileSync(f, 'utf8'), gate = f === gateBaseline;
  const groups = gate ? linesIn(text, ['cycles', 'copies']) : new Set(), loops = gate ? linesIn(text, ['folderCycles']) : new Set();
  return { f, ...renameJsonPaths(text, moves, folders, (renamed, old) => (loops.has(old) ? sideBySide(renamed) : groups.has(old) ? groupKey(renamed) : renamed)) };
});

// 2. the door, on the files as they are after the move
let door = null;
if (doorAt) {
  door = planDoor(after, knownAfter, norm(doorAt), { aliases, job });
  if (door.error) fail(`move: nothing changed: ${door.error}`);
  for (const [f, t] of door.texts) after.set(f, t);
  after.set(door.door, door.text);
}

// what it says: the moves, the counts, then what is left to look at
const out = [];
if (moves.size) {
  const inFolder = (f) => [...folders.keys()].some((d) => f.startsWith(d + '/'));
  const shown = [...[...folders].map(([o, n]) => `${o}/ -> ${n}/`), ...[...moves].filter(([o]) => !inFolder(o)).map(([o, n]) => `${o} -> ${n}`)];
  out.push(`moved: ${moves.size} file${moves.size === 1 ? '' : 's'}: ${shown.slice(0, 10).join(', ')}${shown.length > 10 ? `, and ${shown.length - 10} more` : ''}`);
  out.push(`imports: ${plan.count} rewritten in ${rewritten.length} file${rewritten.length === 1 ? '' : 's'}`);
  for (const j of jsons) if (j.changed) out.push(`${j.f}: ${j.changed} path${j.changed === 1 ? '' : 's'} renamed`);
  for (const j of jsons) for (const g of j.globs) out.push(`check by hand: ${j.f}: ${g}`);
}
if (door) {
  out.push(`door: ${door.door}${door.created ? ' (new)' : ''} exports ${door.names} name${door.names === 1 ? '' : 's'} outside code uses; ${door.count} import${door.count === 1 ? '' : 's'} now name the folder`);
  for (const l of door.left.slice(0, 15)) out.push(`  left as it was: ${l}`);
  if (door.left.length > 15) out.push(`  and ${door.left.length - 15} more left as they were`);
}
const olds = [...folders.keys(), ...moves.keys()];
const docs = all.filter((f) => /\.md$/.test(f) && !/(^|\/)CHANGELOG\.md$/.test(f) && f !== 'docs/MAP.md').flatMap((f) => linesNaming(read(f) ?? '', olds).map((l) => `${f}:${l}`));
if (docs.length) out.push(`named in the docs (fix the ones that describe today, leave history):`, ...docs.slice(0, 20).map((l) => '  ' + l), ...(docs.length > 20 ? [`  and ${docs.length - 20} more`] : []));
if (dry) { console.log(['move --dry: nothing changed; it would do this:', ...out].join('\n')); process.exit(0); }

// the writing: files moved (git keeps them as renames), then the new texts, the JSON files and the door
// git mv for a file git knows: a new case only (Peak.ts -> peak.ts) is a rename git sees on Windows and macOS too
for (const [o, n] of moves) { mkdirSync(dirname(n), { recursive: true }); if (tracked.has(o)) git('mv', '--', o, n); else renameSync(o, n); }
const toWrite = new Set([...rewritten, ...(door ? [...door.texts.keys(), door.door] : [])]);
for (const f of toWrite) { const t = after.get(f); if (t !== read(f)) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t); } }
for (const j of jsons) if (j.changed) { if (j.f === settingsAt) writeConfig('.', JSON.parse(j.text)); else writeFileSync(j.f, j.text); }
// a folder left empty by the move goes too
const empty = (d) => isDir(d) && readdirSync(d).every((e) => empty(posix.join(d, e)));
for (const from of new Set([...moves.keys()].map((f) => dirname(f)))) { let d = from; while (d && d !== '.' && empty(d)) { rmSync(d, { recursive: true }); d = dirname(d); } }
console.log([...out, inMode`next: ${cmd('map')}, npm run typecheck, then the tests (${cmd('gate')})`].join('\n'));
