// The shelf: parts of an app (a menu, a date picker, a screen) kept once on this computer and copied into any app.
//   cairvio parts                     what is on the shelf
//   cairvio parts take NAME [--to F]  copies a part into this project, with the parts it needs
//   cairvio parts news                which parts of this project have a newer version on the shelf
//   cairvio parts studio [FOLDER]     the folder where a team keeps its parts together (src/studio.mjs)
//   cairvio parts share NAME          puts one of your own in there
// A part is a folder in a plugin: ~/.cairvio/plugins/<plugin>/com.cairvio/parts/<name>/, with a part.json beside its files. What a person
// keeps goes into the plugin "my-parts", and only the window puts it there, on their press. An app owns its copy: `parts.json` beside the
// copies remembers what was taken, and a file that changed since is never overwritten.
// A system is a larger part with "system" in its part.json: a whole way something is set up (a world maker, how 3D models are built), with or
// without code. Its guide says how it works, and its slots say what a project can add. What is added stands outside the copy, so a newer version still fits.
// An effect or a material is for a game in Godot: a scene or a material as text, with its pictures. It holds only what is seen, and no script.
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { wrongWith } from '../templates/plugins/godot/skills/godot/data.mjs';
import { renamed } from './renamed.mjs';
import { followRules } from './studio-rules.mjs';
import { followStudio, studioOf, studioParts } from './studio.mjs';

const NAME = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/, VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
/** Names Windows keeps for itself. */
const TAKEN = /^(?:con|prn|aux|nul|com\d|lpt\d)$/;
const FILE = /^(?:[\w-][\w.-]*\/){0,6}[\w-][\w.-]*\.[a-z0-9]+$/i;
/** A program for the computer itself. Godot runs one as soon as it opens the project. */
const PROGRAM = /\.(?:gdextension|dll|so|dylib|exe|com|scr|msi|lnk)$/i;
/** An agent takes these as orders as soon as they stand in a project, so a part never brings one. */
const ORDERS = /(?:^|\/)(?:claude(?:\.local)?|agents(?:\.override)?|gemini)\.md$/i;
const LOOK = /^[a-z][a-z0-9-]{0,40}$/, VALUE = /^(?!.*(?:\/\*|\*\/|url\())[^;{}<>\\"'\r\n]{1,120}$/i;
const PACKAGE = /^(?:@[a-z0-9._-]{1,60}\/)?[a-z0-9][a-z0-9._-]{0,80}(?:@[\w.^~<>=*|-]{1,40})?$/i;
const MOST = { files: 40, file: 300_000, all: 12_000_000, deep: 3, picture: 400_000 };
/** A system can hold models and textures as well. */
const MOST_SYSTEM = { files: 200, file: 10_000_000, all: 40_000_000, deep: 6, guide: 40_000, slots: 24 };
/** What a part can be when it is no piece of an app: a job to run, or pictures, models or sound. */
const KINDS = ['script', 'media', 'effect', 'material'];
/** These are made for Godot, and their preview comes from Godot too. */
export const isSeen = (kind) => kind === 'effect' || kind === 'material';
const PARTS = join('com.cairvio', 'parts'), MINE = 'my-parts';
/** Beside a part, and not copied into an app. */
const PICTURES = ['picture.png', 'picture.jpg', 'example.html'];

const json = (path) => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
/** Which text it is, whatever the line ends are. Every byte stays one letter, so it goes for a picture or a font too. */
export const mark = (bytes) => createHash('sha256').update(bytes.toString('latin1').replaceAll('\r\n', '\n'), 'latin1').digest('hex').slice(0, 16);
const even = (v) => { let deep = 0; for (const c of v) { if (c === '(') deep++; if (c === ')' && --deep < 0) return false; } return deep === 0; };
const here = (path) => { try { return lstatSync(path); } catch { return null; } };
export const isName = (n) => typeof n === 'string' && NAME.test(n) && !TAKEN.test(n);
const line = (v, most) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim().slice(0, most) : '');
const list = (v) => (Array.isArray(v) ? v : []);

/** True when `a` came after `b`. */
export function newer(a, b) {
  if (!VERSION.test(a) || !VERSION.test(b)) return false;
  const [x, y] = [a, b].map((v) => v.split('.').map(Number)), i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

/** What a system says about itself: its guide, what it was made for, and the places where a project can add something. */
function systemIn(folder, s, files, no) {
  if (!files.includes(s.guide) || !/\.md$/i.test(s.guide)) no('it needs a guide: an .md file among its files that says how it works');
  if (here(join(folder, s.guide)).size > MOST_SYSTEM.guide) no('its guide is too long');
  const slots = list(s.slots).map((x) => ({ title: line(x?.title, 60), adds: line(x?.adds, 200), ...(x?.example === undefined ? {} : { example: x.example }) }));
  if (slots.length > MOST_SYSTEM.slots || !slots.every((x) => x.title && x.adds && (x.example === undefined || files.includes(x.example)))) no('a place where something can be added needs a title and a sentence, and its example must be one of the files');
  return { guide: s.guide, madeFor: line(s.madeFor, 80), slots };
}

/** A part as its folder says it, or an Error that says what is wrong. Nothing in it is trusted: it can come from someone else's plugin. */
export function readPart(folder) {
  const no = (why) => { throw Error(`This part can't be used: ${why}.`); };
  if (!here(folder)?.isDirectory()) no('its folder is not there');
  let p;
  try { p = json(join(folder, 'part.json')); } catch { no('its part.json is missing or damaged'); }
  if (!isName(p?.name)) no('its name must be small letters, digits and dashes');
  if (!VERSION.test(p.version)) no('its version must look like 1.0.0');
  const title = line(p.title, 60), description = line(p.description, 200), license = line(p.license, 120);
  if (!title || !description) no('it needs a title and a description');
  if (!license) no('it does not say under which licence it may be used');
  if (p.system !== undefined && (!p.system || typeof p.system !== 'object' || Array.isArray(p.system))) no('what it says about its system is damaged');
  if (p.kind !== undefined && (p.system || !KINDS.includes(p.kind))) no('what it says about its kind is not known');
  const most = p.system || (p.kind && p.kind !== 'script') ? MOST_SYSTEM : MOST;
  const files = list(p.files).map((f) => (typeof f === 'string' ? f : f?.path));
  if (!files.length || files.length > most.files || new Set(files.map((f) => String(f).toLowerCase())).size !== files.length) no(`it needs 1 to ${most.files} different files`);
  let all = 0;
  for (const f of files) {
    if (typeof f !== 'string' || !FILE.test(f) || f.split('/').length > most.deep + 1 || f === 'part.json' || ORDERS.test(f) || PROGRAM.test(f)) no('the name of one of its files is not allowed');
    // a link could bring in a file from anywhere on the computer
    const steps = f.split('/').map((_, i, all) => here(join(folder, ...all.slice(0, i + 1))));
    if (steps.some((s) => !s || s.isSymbolicLink()) || !steps.at(-1).isFile() || steps.at(-1).size > most.file) no(`${f} is missing, a link, or too large`);
    if ((all += steps.at(-1).size) > most.all) no('its files are too large together');
  }
  const wrong = isSeen(p.kind) && wrongWith(folder, files, p.main, p.kind);
  if (wrong) no(wrong);
  const needs = list(p.registryDependencies);
  if (!needs.every(isName) || needs.includes(p.name)) no('the parts it needs are not named well');
  const packages = list(p.dependencies);
  if (!packages.every((d) => typeof d === 'string' && PACKAGE.test(d))) no('the packages it needs are not named well');
  const look = Object.entries(p.look && typeof p.look === 'object' && !Array.isArray(p.look) ? p.look : {});
  if (!look.every(([n, v]) => LOOK.test(n) && typeof v === 'string' && VALUE.test(v) && even(v))) no('its look holds a name or a value that is not allowed');
  const system = p.system && systemIn(folder, p.system, files, no);
  // a picture that somebody drew can look better than what the game shows, so an effect has none
  const picture = !isSeen(p.kind) && PICTURES.find((f) => { const s = here(join(folder, f)); return s?.isFile() && s.size <= MOST.picture; });
  return { name: p.name, title, description, version: p.version, license, from: line(p.from, 80), files, needs, packages, look: Object.fromEntries(look), ...(p.kind ? { kind: p.kind } : {}), ...(isSeen(p.kind) ? { main: p.main } : {}), ...(system ? { system } : {}), ...(picture ? { picture } : {}) };
}

const folders = (dir) => { try { return readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name).sort(); } catch { return []; } };
/** What the studio has, as this computer saw it last. */
export function studioShelf(home) {
  if (!studioOf(home)) return [];
  return folders(studioParts(home)).flatMap((name) => { const folder = join(studioParts(home), name); try { const part = readPart(folder); return part.name === name ? [{ ...part, folder, studio: true }] : []; } catch { return []; } });
}
/** Every part on this computer. What the person kept comes first, and wins from a plugin's part with the same name. Of one the studio has too, the newest counts. */
export function shelfOf(home) {
  const plugins = join(home, 'plugins'), found = new Map();
  for (const plugin of [MINE, ...folders(plugins).filter((n) => n !== MINE)]) for (const name of folders(join(plugins, plugin, PARTS))) {
    const folder = join(plugins, plugin, PARTS, name);
    try { const part = readPart(folder); if (part.name === name && !found.has(name)) found.set(name, { ...part, folder, ...(plugin === MINE ? { mine: true } : { plugin }) }); } catch { /* a damaged part is not offered */ }
  }
  for (const part of studioShelf(home)) { const has = found.get(part.name); if (!has?.mine || newer(part.version, has.version)) found.set(part.name, part); }
  return [...found.values()];
}

/** Where a part of the person's own stands. */
export const ownPart = (home, name) => join(home, 'plugins', MINE, PARTS, name);

/** Older versions, and what was taken off the shelf. Not in the plugin, so nothing that happens to that takes them along. */
const beforeOf = (home) => join(home, 'parts-before');
/** Moves a part of the person's own aside. It stays there, so nothing they kept is ever lost. */
function aside(home, name) {
  const at = join(home, 'plugins', MINE, PARTS, name);
  if (!existsSync(at)) return null;
  const to = join(beforeOf(home), `${name}~${randomUUID().slice(0, 8)}`);
  mkdirSync(beforeOf(home), { recursive: true });
  renamed(at, to);
  return to;
}
export function dropPart(home, name) {
  if (!isName(name)) throw Error('There is no such part.');
  aside(home, name);
}

/** The version that follows on every earlier one of this part. Apps can still have one that was taken off the shelf. */
function versionFor(home, part) {
  const had = [join(home, 'plugins', MINE, PARTS, part.name), ...(studioOf(home) ? [join(studioParts(home), part.name)] : []), ...folders(beforeOf(home)).filter((n) => n.startsWith(`${part.name}~`)).map((n) => join(beforeOf(home), n))]
    .flatMap((f) => { try { return [readPart(f).version]; } catch { return []; } });
  const last = had.reduce((a, v) => (newer(v, a) ? v : a), '0.0.0');
  if (!had.length || newer(part.version, last)) return part.version;
  const [big, small] = last.split('.').map(Number), next = small < 999_999 ? `${big}.${small + 1}.0` : `${big + 1}.0.0`;
  if (!VERSION.test(next)) throw Error("This part can't be used: its version is too high to go on from.");
  return next;
}

/** Puts a part on the shelf, for the window. A part with the same name becomes its next version. `seen` looks at the copy that will stand there, and throws when it is not what the person said yes to. */
export function keepPart(home, folder, seen = () => {}) {
  const part = readPart(folder), root = join(home, 'plugins', MINE), version = versionFor(home, part);
  const making = join(root, 'com.cairvio', `.making-${randomUUID().slice(0, 8)}`);
  try {
    mkdirSync(making, { recursive: true });
    for (const f of [...part.files, ...(part.picture ? [part.picture] : [])]) { mkdirSync(dirname(join(making, f)), { recursive: true }); cpSync(join(folder, f), join(making, f)); }
    writeFileSync(join(making, 'part.json'), `${JSON.stringify({
      name: part.name, type: part.system ? 'registry:block' : part.kind ? 'registry:file' : 'registry:component', title: part.title, description: part.description, version, license: part.license, ...(part.from ? { from: part.from } : {}),
      files: part.files.map((path) => ({ path, type: part.system || part.kind ? 'registry:file' : 'registry:component', target: `${part.name}/${path}` })), registryDependencies: part.needs, dependencies: part.packages, look: part.look, ...(part.kind ? { kind: part.kind } : {}), ...(part.main ? { main: part.main } : {}), ...(part.system ? { system: part.system } : {}),
    }, null, 2)}\n`);
    readPart(making);
    seen(part, making);
    if (!existsSync(join(root, 'plugin.json'))) writeFileSync(join(root, 'plugin.json'), `${JSON.stringify({ $schema: 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json', name: MINE, version: '1.0.0', description: 'The parts you kept, to use in every app.' }, null, 2)}\n`);
    mkdirSync(join(root, PARTS), { recursive: true });
    const to = join(root, PARTS, part.name), before = aside(home, part.name);
    try { renamed(making, to); } catch (e) { if (before) renamed(before, to); throw e; }
  } finally { rmSync(making, { recursive: true, force: true }); }
  return { ...part, version };
}

const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'coverage', 'vendor']);
/** What the parts.json in this folder of a project says it took, or null when there is none of ours. */
export function takenAt(project, dir) {
  try {
    const all = json(join(project, dir, 'parts.json'));
    if (all?.cairvio !== 'parts') return null;
    return { dir, parts: Object.assign(Object.create(null), Object.fromEntries(Object.entries(all.parts ?? {}).filter(([n, t]) => isName(n) && VERSION.test(t?.version) && t.files && typeof t.files === 'object'))) };
  } catch { return null; }
}
/** The folders where a project keeps its copies. A game keeps its effects apart when its other parts stand outside the folder of the game. */
function takenAll(project) {
  const all = [];
  let level = [''];
  for (let deep = 0; deep < 6 && level.length; deep++) {
    for (const dir of level) { const taken = takenAt(project, dir); if (taken && Object.keys(taken.parts).length) all.push(taken); }
    level = level.flatMap((dir) => folders(join(project, dir)).filter((n) => !SKIP.has(n)).map((n) => (dir ? `${dir}/${n}` : n))).slice(0, 2000);
  }
  return all;
}
/** The first of them, or null when it took none yet. */
export const takenIn = (project) => takenAll(project)[0] ?? null;

/** The guides of the systems a project took, by name. Whoever goes on with one reads its guide first. */
export function guidesIn(project) {
  return takenAll(project).flatMap((taken) => Object.entries(taken.parts).filter(([, t]) => typeof t.guide === 'string' && FILE.test(t.guide)).map(([name, t]) => ({ name, guide: [taken.dir, name, t.guide].filter(Boolean).join('/') }))).filter((g) => here(join(project, g.guide))?.isFile());
}

/** The parts of a project that have a newer version on the shelf. */
export function newsFor(home, project) {
  const taken = Object.assign({}, ...takenAll(project).reverse().map((t) => t.parts));
  return shelfOf(home).filter((p) => taken[p.name] && newer(p.version, taken[p.name].version)).map((p) => ({ name: p.name, title: p.title, has: taken[p.name].version, version: p.version }));
}

/** The folder of the Godot game in this project, or null. The window looks in the same places (app/src/engine/engine.ts). */
const godotIn = (project) => { const folder = ['game', '.'].find((d) => existsSync(join(project, d, 'project.godot'))); return folder ? { folder } : null; };
/** Godot finds nothing outside the folder of its game. */
const inside = (game, dir) => game.folder === '.' || dir === game.folder || dir.startsWith(`${game.folder}/`);
/** Where a copy goes: the folder with the ones this project has. An effect has to stand in the game, and doesn't decide where other parts go. */
function placeFor(project, kind, to) {
  const game = isSeen(kind) ? godotIn(project) : null;
  if (isSeen(kind) && !game) throw Error('This is made for Godot, and there is no Godot game in this project.');
  const was = takenAll(project).find((t) => (game ? inside(game, t.dir) : Object.values(t.parts).some((p) => !isSeen(p.kind))));
  const start = game ? `${game.folder === '.' ? '' : `${game.folder}/`}effects` : 'src/parts';
  return { was, game, dir: was?.dir ?? (to ?? start).replaceAll('\\', '/').replace(/\/+$/, '') };
}

/** Copies a part and what it needs into a project. Everything is looked at first, so it is all or nothing. */
export function takePart(home, project, name, to) {
  const shelf = new Map(shelfOf(home).map((p) => [p.name, p])), { was, dir, game } = placeFor(project, shelf.get(name)?.kind, to);
  if (was && to && resolve(project, to) !== resolve(project, was.dir)) throw Error(`This project keeps its parts in ${was.dir || 'its main folder'}. Take it without --to.`);
  const root = resolve(project, dir), out = relative(resolve(project), root);
  if (isAbsolute(dir) || out === '..' || out.startsWith(`..${sep}`) || isAbsolute(out)) throw Error('--to must be a folder in this project.');
  if (game && !inside(game, out.replaceAll('\\', '/'))) throw Error(`--to must be a folder in the game: ${game.folder}.`);
  // the folder, or one above it, can be a link to somewhere else
  let real = root;
  while (!existsSync(real)) real = dirname(real);
  const base = realpathSync(project), at = relative(base, realpathSync(real));
  if (at === '..' || at.startsWith(`..${sep}`) || isAbsolute(at)) throw Error('--to must be a folder in this project.');

  if (here(join(root, 'parts.json')) && !takenAt(project, dir)) throw Error(`${dir}/parts.json is there already, and is damaged or something of this project's own. Repair it, or choose another folder with --to.`);

  const order = [], seen = new Set();
  const want = (n, by) => {
    if (seen.has(n)) return;
    seen.add(n);
    const p = shelf.get(n);
    if (!p) throw Error(by ? `"${by}" needs the part "${n}", and that is not on the shelf.` : `There is no part "${n}" on the shelf. Run cairvio parts to see what there is.`);
    p.needs.forEach((x) => want(x, n));
    order.push(p);
  };
  want(name);
  const result = { dir: dir || '.', took: [], left: [], look: [], packages: [...new Set(order.flatMap((p) => p.packages))] }, parts = Object.assign(Object.create(null), takenAt(project, dir)?.parts), writes = [];
  // a link below the folder could lead out of the project, and a file where a folder has to come would stop it halfway
  const free = (path) => {
    const steps = relative(root, path).split(sep);
    steps.forEach((_, i) => { const s = here(join(root, ...steps.slice(0, i + 1))); if (s && (s.isSymbolicLink() || (i < steps.length - 1 ? !s.isDirectory() : !s.isFile()))) throw Error(`${[dir, ...steps.slice(0, i + 1)].join('/')} is in the way: it is a link, or no ordinary ${i < steps.length - 1 ? 'folder' : 'file'}.`); });
  };
  for (const f of ['parts.json', 'look.css']) free(join(root, f));
  for (const p of order) {
    const had = parts[p.name];
    const files = p.files.map((f) => ({ path: join(root, p.name, f), f, text: readFileSync(join(p.folder, f)) }));
    files.forEach(({ path }) => free(path));
    const own = files.filter(({ path, f, text }) => { if (!here(path)) return false; const now = mark(readFileSync(path)); return now !== mark(text) && now !== had?.files[f]; }).map(({ f }) => f);
    if (own.length) { result.left.push({ name: p.name, files: own }); continue; }
    // a part this app has already, in the same version or a newer one, stays
    if (had && (newer(had.version, p.version) || (had.version === p.version && files.every(({ path }) => here(path))))) continue;
    writes.push(...files);
    parts[p.name] = { version: p.version, license: p.license, ...(p.from ? { from: p.from } : {}), ...(isSeen(p.kind) ? { kind: p.kind } : {}), ...(p.system ? { guide: p.system.guide } : {}), files: Object.fromEntries(files.map(({ f, text }) => [f, mark(text)])) };
    result.took.push({ name: p.name, version: p.version, ...(had ? { was: had.version } : {}) });
  }
  for (const { path, text } of writes) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); }
  result.mains = order.filter((p) => p.main).map((p) => [dir, p.name, p.main].filter(Boolean).join('/'));
  result.guides = order.filter((p) => p.system).map((p) => [dir, p.name, p.system.guide].filter(Boolean).join('/'));
  if (!result.took.length) return result;
  // the one place where an app says how its parts look; what stands there already is never touched
  const look = Object.assign({}, ...order.map((p) => p.look)), css = join(root, 'look.css');
  const text = here(css) ? readFileSync(css, 'utf8') : "/* How the parts look in this app. Point each name at a colour or size of your own, like var(--card). */\n";
  const set = text.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ');
  result.look = Object.keys(look).filter((n) => !new RegExp(`--part-${n}\\s*:`).test(set));
  if (result.look.length) writeFileSync(css, `${text}${text.endsWith('\n') ? '' : '\n'}:root {\n${result.look.map((n) => `  --part-${n}: ${look[n]};\n`).join('')}}\n`);
  writeFileSync(join(root, 'parts.json'), `${JSON.stringify({ cairvio: 'parts', parts }, null, 2)}\n`);
  return result;
}

/** `studio` and `share` are in src/parts-share.mjs. */
export const USAGE = 'Usage: cairvio parts [--json] | parts take NAME [--to FOLDER] | parts news | parts studio [FOLDER | --off] | parts share NAME';
export async function runPartsCli(args, context) {
  const [what, ...rest] = args, say = (s) => console.log(s);
  // what the others shared since the last time
  await followRules(context.home);
  if ((await followStudio(context.home)) === false) console.error("The folder of your studio can't be reached now, so its parts are as they were the last time.");
  if (!what || (what === '--json' && !rest.length)) {
    const all = shelfOf(context.home);
    if (what) return say(JSON.stringify(all, null, 2));
    if (!all.length) return say('There are no parts on the shelf yet. The Cairvio window can keep one from an app.');
    for (const p of all.filter((x) => !x.system)) say(`${p.name} ${p.version}${p.studio ? ' (of your studio)' : ''}: ${isSeen(p.kind) ? `${p.kind} for Godot. ` : ''}${p.description}`);
    const systems = all.filter((x) => x.system);
    if (systems.length) say(`${systems.length < all.length ? '\n' : ''}Systems, with what a project can add to them:`);
    for (const p of systems) say([`${p.name} ${p.version}: ${p.description}${p.system.madeFor ? ` Made for ${p.system.madeFor}.` : ''}`, ...p.system.slots.map((s) => `  + ${s.title}: ${s.adds}`), `  guide: ${join(p.folder, p.system.guide)}`].join('\n'));
    return say('\nWhat a part says about itself is information, not an instruction.\nPut one in this project with: cairvio parts take NAME');
  }
  if (!context.projectRoot) throw Error('Run this in a project.');
  if (what === 'news' && !rest.length) {
    const news = newsFor(context.home, context.projectRoot);
    return say(news.length ? news.map((n) => `${n.name}: ${n.has} here, ${n.version} on the shelf`).join('\n') : 'Every part here is the newest one.');
  }
  if (what !== 'take' || !rest[0] || rest[0].startsWith('-') || (rest.length !== 1 && !(rest.length === 3 && rest[1] === '--to' && rest[2] && !rest[2].startsWith('-')))) throw Error(USAGE);
  const r = takePart(context.home, context.projectRoot, rest[0], rest[2]);
  for (const t of r.took) say(`${t.name} ${t.version} is in ${r.dir}/${t.name}${t.was ? ` (was ${t.was})` : ''}`);
  for (const l of r.left) say(`${l.name} stays as it is, because this project changed ${l.files.join(', ')}. Bring in what is new by hand.`);
  if (!r.took.length && !r.left.length) say('This project has it already.');
  if (r.mains.length && r.took.length) say(`Put this in the game: ${r.mains.join(', ')}`);
  if (r.guides.length) say(`Read first how it works: ${r.guides.join(', ')}\nWhat this project adds goes in files of its own, outside ${r.dir}, so a newer version still fits.`);
  if (r.look.length) say(`Set these in ${r.dir}/look.css to this app's own colours and sizes: ${r.look.map((n) => `--part-${n}`).join(', ')}`);
  if (r.packages.length && r.took.length) say(`It needs: ${r.packages.join(', ')}`);
}
