#!/usr/bin/env node
// Makes a finished version of a Godot game, to start without Godot: one .exe for Windows, a program for Linux and the Steam Deck, or a .zip for a Mac.
//   node windows.mjs <folder with project.godot> [--for windows|linux|mac] [--out folder]
//   node windows.mjs <folder> --for mac --id com.name.game      a Mac wants a name of its own for each program, once
//   node windows.mjs <folder> --people <version>   a test version, that asks its player what they thought and gives them a file for the maker
//   node windows.mjs parts web        only fetches what Godot needs to export for the web (or windows)
// What Godot needs for it is one piece of a download of over 1 GB. Only that piece is fetched, from Godot's own releases, and once.
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, inflateRawSync } from 'node:zlib';
import { away, clear, godot, heard, heldBy, place as forNow, start } from './play.mjs';

const MB = 1 << 20, mb = n => `${(n / MB).toFixed(n < 10 * MB ? 1 : 0)} MB`;
const PARTS = { windows: ['windows_release_x86_64.exe'], x86_32: ['windows_release_x86_32.exe'], arm64: ['windows_release_arm64.exe'], web: ['web_nothreads_debug.zip', 'web_nothreads_release.zip'],
  'linux x86_64': ['linux_release.x86_64'], 'linux x86_32': ['linux_release.x86_32'], 'linux arm64': ['linux_release.arm64'], mac: ['macos.zip'] };
const LEAVE = 'include_filter="feel.json, */feel.json"\nexclude_filter="play.gd, tests/*, package.json, package-lock.json, node_modules/*, *credentials*.json, *client_secret*.json, secrets.json"';
/** What each computer needs. `is`: how Godot calls it in a project; `ends`: what the file is called; `parts`: which of PARTS. */
const FOR = {
  windows: { title: 'Windows', is: /^platform="Windows Desktop"/m, platform: 'Windows Desktop', ends: () => '.exe', parts: chip => (chip === 'x86_64' ? 'windows' : chip), options: 'binary_format/embed_pck=true\nbinary_format/architecture="x86_64"\ntexture_format/s3tc_bptc=true\ntexture_format/etc2_astc=false\n' },
  linux: { title: 'Linux', is: /^platform="Linux(?:\/X11)?"/m, platform: 'Linux', ends: chip => `.${chip ?? 'x86_64'}`, parts: chip => `linux ${chip}`, options: 'binary_format/embed_pck=true\nbinary_format/architecture="x86_64"\ntexture_format/s3tc_bptc=true\ntexture_format/etc2_astc=false\n' },
  // signed by nobody: Godot itself puts the mark on it that a newer Mac needs to run it at all
  mac: { title: 'macOS', is: /^platform="macOS"/m, platform: 'macOS', ends: () => '.zip', parts: () => 'mac', chip: 'universal', options: 'export/distribution_type=1\nbinary_format/architecture="universal"\ncodesign/codesign=1\nnotarization/notarization=0\n' },
};

/** Where Godot looks for its parts, and where they come from, by what `godot --version` says. */
export function versionOf(said) {
  const m = /^(\d+\.\d+(?:\.\d+)?)\.(stable|(?:rc|beta|dev|alpha)\d+)\.(mono\.)?(?!custom_build)/m.exec(said);
  if (!m) throw Error(`This Godot says it is "${said.trim().split('\n').at(-1)}", and there are no ready-made parts for that one. Take one from https://godotengine.org/download/`);
  const [, number, kind, mono] = m, tag = `${number}-${kind}`;
  return { folder: `${number}.${kind}${mono ? '.mono' : ''}`, url: `https://github.com/godotengine/${kind === 'stable' ? 'godot' : 'godot-builds'}/releases/download/${tag}/Godot_v${tag}${mono ? '_mono' : ''}_export_templates.tpz` };
}

const templates = () => {
  // a Godot that keeps everything beside itself has this file there
  const beside = dirname(realpathSync(godot()));
  if (['._sc_', '_sc_'].some(f => existsSync(join(beside, f)))) return join(beside, 'editor_data');
  return process.platform === 'win32' ? join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'Godot') : process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support', 'Godot') : join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'godot');
};

/** Takes single files out of a zip, by asking only for the bytes they stand in. `read(range)` gives those bytes and how long the zip is. */
export async function fromZip(read, names) {
  // the list stands at the end, and GitHub doesn't take "the last so many bytes"
  const { size } = await read('0-0');
  if (!size) throw Error('The download does not say how big it is.');
  const { bytes: tail } = await read(`${Math.max(0, size - 65600)}-${size - 1}`);
  const at = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (at < 0 || at + 22 > tail.length) throw Error('This is no zip.');
  const length = tail.readUInt32LE(at + 12), from = tail.readUInt32LE(at + 16);
  if (length > 16 * MB || from + length > size) throw Error('The list of this zip is not where it should be.');
  const { bytes: list } = await read(`${from}-${from + length - 1}`);
  const found = new Map();
  for (let i = 0; i + 46 <= list.length && list.readUInt32LE(i) === 0x02014b50;) {
    const n = list.readUInt16LE(i + 28), path = list.toString('utf8', i + 46, i + 46 + n), name = basename(path);
    if (names.includes(name)) found.set(name, { how: list.readUInt16LE(i + 10), crc: list.readUInt32LE(i + 16), packed: list.readUInt32LE(i + 20), whole: list.readUInt32LE(i + 24), start: list.readUInt32LE(i + 42) });
    i += 46 + n + list.readUInt16LE(i + 30) + list.readUInt16LE(i + 32);
  }
  const out = new Map();
  for (const name of names) {
    const f = found.get(name);
    if (!f) throw Error(`${name} is not in it.`);
    if (f.whole > 400 * MB || ![0, 8].includes(f.how)) throw Error(`${name} is not as expected.`);
    // before the file stands its name again, with an unknown length
    const { bytes: head } = await read(`${f.start}-${f.start + 29}`);
    const begin = f.start + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    const { bytes } = await read(`${begin}-${begin + f.packed - 1}`);
    const data = f.how ? inflateRawSync(bytes, { maxOutputLength: f.whole + 1 }) : bytes;
    if (data.length !== f.whole || crc32(data) !== f.crc) throw Error(`${name} didn't arrive whole. Try again.`);
    out.set(name, data);
  }
  return out;
}

const fetched = url => async range => {
  const no = e => { throw Error(`Godot's download can't be reached (${e.cause?.code ?? e.message}).`); };
  const r = await fetch(url, { headers: { range: `bytes=${range}` }, signal: AbortSignal.timeout(900_000) }).catch(no);
  // an answer with everything would be over 1 GB
  if (r.status !== 206) { await r.body?.cancel(); throw Error(`Godot's download answered with ${r.status} for ${url}`); }
  return { bytes: Buffer.from(await r.arrayBuffer().catch(no)), size: Number(/\/(\d+)$/.exec(r.headers.get('content-range') ?? '')?.[1]) };
};

/** Puts the parts for one kind of export where Godot looks for them, when they aren't there. */
async function ready(kind) {
  const { folder, url } = versionOf(spawnSync(godot(), ['--version'], { encoding: 'utf8', windowsHide: true }).stdout ?? '');
  const to = join(templates(), 'export_templates', folder), missing = PARTS[kind].filter(f => !existsSync(join(to, f)));
  if (!missing.length) return;
  console.log(`Getting what Godot ${folder} needs for this. That happens once.`);
  const got = await fromZip(fetched(url), missing);
  mkdirSync(to, { recursive: true });
  for (const [name, data] of got) { const half = join(to, `.${name}.${process.pid}`); writeFileSync(half, data); renameSync(half, join(to, name)); }
  console.log(`Put in ${to}: ${missing.join(', ')}.`);
}

const text = s => s.replace(/\\(["\\])/g, '$1');
/** The Windows export of the project, and the file it is written in. One is added when there is none. */
export const withWindows = cfg => withExport(cfg, 'windows');
/** The same for another computer. `id`: the name of the program for a Mac. */
export function withExport(cfg, kind, id = '') {
  const it = FOR[kind];
  const all = [...cfg.matchAll(/^\[preset\.(\d+)\]\s*$([\s\S]*?)(?=^\[|$(?![\s\S]))/gm)];
  const nameOf = body => text(/^name="((?:[^"\\]|\\.)*)"/m.exec(body)?.[1] ?? '');
  const own = all.find(([, , body]) => it.is.test(body) && nameOf(body));
  if (own) {
    const options = new RegExp(`^\\[preset\\.${own[1]}\\.options\\]\\s*$([\\s\\S]*?)(?=^\\[|$(?![\\s\\S]))`, 'm').exec(cfg)?.[1] ?? '';
    // null: the project brings an engine of its own
    if (kind === 'mac' && !/^application\/bundle_identifier="[^"]/m.test(options)) {
      if (!id) return { name: nameOf(own[2]), cfg, chip: it.chip, nameless: true };
      const line = `application/bundle_identifier="${id}"\n`, head = `[preset.${own[1]}.options]\n`;
      cfg = /^application\/bundle_identifier=""\r?\n/m.test(options) ? cfg.replace(options, () => options.replace(/^application\/bundle_identifier=""\r?\n/m, line)) : cfg.includes(head) ? cfg.replace(head, () => `${head}\n${line}`) : `${cfg.trimEnd()}\n\n${head}\n${line}`;
    }
    return { name: nameOf(own[2]), cfg, chip: /^custom_template\/release="[^"]/m.test(options) ? null : /^binary_format\/architecture="(\w+)"/m.exec(options)?.[1] ?? it.chip ?? 'x86_64' };
  }
  const names = all.map(([, , body]) => nameOf(body));
  let name = it.title;
  for (let i = 2; names.includes(name); i++) name = `${it.title} ${i}`;
  const n = Math.max(-1, ...all.map(([, i]) => Number(i))) + 1;
  // Godot takes every .json in the project along, so what is surely no part of the game is left out by name
  return { name, chip: it.chip ?? 'x86_64', ...(kind === 'mac' && !id ? { nameless: true } : {}), cfg: `${cfg.trimEnd()}${cfg.trim() ? '\n\n' : ''}[preset.${n}]\n\nname="${name}"\nplatform="${it.platform}"\nrunnable=true\nexport_filter="all_resources"\n${LEAVE}\nexport_path=""\n\n[preset.${n}.options]\n\n${it.options}${id && kind === 'mac' ? `application/bundle_identifier="${id}"\n` : ''}` };
}

/** A newer Mac reads its pictures in another form, and a game only has that when its settings say so. */
export function withMacPictures(settings) {
  const key = 'textures/vram_compression/import_etc2_astc';
  if (new RegExp(`^${key}=true`, 'm').test(settings)) return settings;
  if (new RegExp(`^${key}=`, 'm').test(settings)) return settings.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=true`);
  return /^\[rendering\][ \t]*$/m.test(settings) ? settings.replace(/^\[rendering\][ \t]*$/m, `[rendering]\n\n${key}=true`) : `${settings.trimEnd()}\n\n[rendering]\n\n${key}=true\n`;
}

/** A name that Windows takes for a file. */
export const fileName = name => { const n = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 80); return !n || /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? 'Game' : n; };

/**
 * A copy of the game with people.gd in it. The game itself never gets it, so no version for the shop can bring it along. `version` comes
 * back in the file of the player, and says which state of the game they had.
 */
export function withPeople(root, to, version) {
  const skips = f => f !== root && (['.git', 'node_modules'].includes(basename(f)) || (statSync(f).isDirectory() && (existsSync(join(f, '.gdignore')) || f === join(root, '.godot', 'preview'))));
  cpSync(root, to, { recursive: true, dereference: true, filter: f => !skips(f) });
  copyFileSync(fileURLToPath(new URL('people.gd', import.meta.url)), join(to, 'cairvio_people.gd'));
  // it says where a player is. Under its own name an export leaves it out, together with all that is only for testing
  const helper = ['play.gd', 'tests/play.gd', 'tools/play.gd'].map(f => join(to, f)).find(f => existsSync(f));
  if (helper) { renameSync(helper, join(to, 'cairvio_play.gd')); if (existsSync(`${helper}.uid`)) renameSync(`${helper}.uid`, join(to, 'cairvio_play.gd.uid')); }
  const file = join(to, 'project.godot'), was = readFileSync(file, 'utf8'), line = 'CairvioPeople="*res://cairvio_people.gd"';
  // last of all, so what the game loads first is there first
  const loads = /^\[autoload\][ \t]*\r?\n(?:(?!\[)[^\n]*(?:\n|$))*/m.exec(was);
  const next = loads ? was.replace(loads[0], () => `${loads[0].trimEnd()}\n${line}\n\n`) : `${was.trimEnd()}\n\n[autoload]\n\n${line}\n`;
  // a game that takes warnings for errors would refuse a script that isn't its own
  writeFileSync(file, `${next.trimEnd()}\n\n[debug]\n\ngdscript/warnings/enable=false\n\n[cairvio]\n\npeople/version=${JSON.stringify(version)}\n`);
}

/** What takes the most room in the game, by the file it was made from. */
function heavy(root) {
  const dir = join(root, '.godot', 'imported');
  if (!existsSync(dir)) return [];
  const all = new Map();
  for (const f of readdirSync(dir)) { const m = /^(.+)-[\da-f]{32}\.(.+)$/.exec(f); if (m && !f.endsWith('.md5') && !/\.(?:etc2|astc)\./.test(`.${m[2]}`)) all.set(m[1], (all.get(m[1]) ?? 0) + statSync(join(dir, f)).size); }
  return [...all].sort((a, b) => b[1] - a[1]).slice(0, 8);
}

/** A version for the person outlives the folder of one session, so it goes to the project itself. */
function place(root, kind) {
  const git = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', windowsHide: true }), common = git.status === 0 ? resolve(root, git.stdout.trim()) : '';
  return join(basename(common) === '.git' ? dirname(common) : root, 'dist', kind);
}

async function main([what, ...rest]) {
  const USE = 'Use: node windows.mjs <folder with project.godot> [--for windows|linux|mac] [--id com.name.game] [--people version] [--out folder], or node windows.mjs parts web|windows|linux|mac.';
  if (what === 'parts') { if (rest.length !== 1 || !['web', ...Object.keys(FOR)].includes(rest[0])) throw Error(USE); await ready(rest[0] === 'linux' ? 'linux x86_64' : rest[0]); console.log(`Godot has what it needs for ${rest[0] === 'web' ? 'the web, without threads' : FOR[rest[0]].title}.`); return; }
  const said = Object.fromEntries(rest.flatMap((f, i) => (i % 2 ? [] : [[f, rest[i + 1]]])));
  if (!what || what.startsWith('--') || Object.entries(said).some(([k, v]) => !['--out', '--people', '--for', '--id'].includes(k) || !v)) throw Error(USE);
  const people = said['--people'], on = said['--for'] ?? 'windows', it = Object.hasOwn(FOR, on) ? FOR[on] : null, id = said['--id'];
  if (!it) throw Error(USE);
  if (people && on !== 'windows') throw Error('A test version for a player is made for Windows only.');
  if (id && (on !== 'mac' || !/^[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z0-9][A-Za-z0-9-]*)+$/.test(id))) throw Error('--id is the name of the game for a Mac, such as com.name.game: letters, digits, hyphens and dots.');
  if (people && !/^[\w.-]{1,60}$/.test(people)) throw Error('The version is at most 60 letters, digits, dots and hyphens.');
  const root = resolve(what), project = join(root, 'project.godot');
  if (!existsSync(project)) throw Error(`There is no project.godot in ${root}.`);
  const out = said['--out'] ? resolve(said['--out']) : place(root, on);
  // Godot has to pass over the folder with the result, and must never pass over one with things of the game
  const inside = out === root || out.startsWith(root + sep);
  if (inside && existsSync(out) && !existsSync(join(out, '.gdignore')) && readdirSync(out).length) throw Error(`${out} is a folder of the game itself. Give another one with --out.`);

  const file = join(root, 'export_presets.cfg'), was = existsSync(file) ? readFileSync(file, 'utf8') : '', { name, cfg, chip, nameless } = withExport(was, on, id);
  if (nameless) throw Error('A Mac wants a name of its own for each program, which never changes after that. Ask the maker which one, and give it once with --id com.name.game.');
  const kind = it.parts(chip);
  if (chip && !Object.hasOwn(PARTS, kind)) throw Error(`The "${name}" export is for ${chip}, and Godot has no parts for that.`);
  if (chip) await ready(kind);
  if (cfg !== was && !people) { writeFileSync(file, cfg); console.log(`The "${name}" export was put in export_presets.cfg. It belongs in the commit.`); }
  const settings = readFileSync(project, 'utf8'), wide = on === 'mac' && chip !== 'x86_64' ? withMacPictures(settings) : settings;
  if (wide !== settings) { writeFileSync(project, wide); console.log('project.godot now says that pictures are also made for a newer Mac (import_etc2_astc). It belongs in the commit.'); }
  const title = fileName(text(/^config\/name="((?:[^"\\]|\\.)*)"/m.exec(settings)?.[1] ?? 'Game') + (people ? ' (test)' : ''));
  // Godot fills this folder, and it never belongs in a commit
  const own = join(root, '.godot', '.gitignore');
  if (!existsSync(own)) { mkdirSync(dirname(own), { recursive: true }); writeFileSync(own, '*\n'); }
  const end = it.ends(chip), half = forNow('cairvio-windows-'), copy = people ? forNow('cairvio-people-') : null;
  try {
    if (copy) {
      withPeople(root, copy, people);
      writeFileSync(join(copy, 'export_presets.cfg'), cfg);
      // the new script has to be known before the export
      const took = await start(godot(), ['--headless', '--path', copy, '--import'], { limit: 600_000 });
      if (took.late || took.code || /cairvio_people\.gd/.test(heard(took.text).errors.join())) throw Error(`Godot could not take in the copy of the game.\n${heard(took.text).errors.join('\n')}`);
    }
    if (wide !== settings) {
      const took = await start(godot(), ['--headless', '--path', root, '--import'], { limit: 900_000 });
      if (took.late || took.code) throw Error(`Godot could not make the pictures for a Mac.\n${heard(took.text).errors.join('\n')}`);
    }
    const run = await start(godot(), ['--headless', '--path', copy ?? root, '--export-release', name, join(half, `${title}${end}`)], { limit: 900_000 });
    const made = existsSync(join(half, `${title}${end}`)), { errors } = heard(run.text);
    if (run.late || run.code || !made) throw Error(`Godot couldn't make the ${it.title} version.\n${run.late ? 'It took longer than 15 minutes.' : [...new Set([...errors, ...run.text.replace(/\x1b\[[\d;]*m/g, '').trim().split('\n').slice(-12)])].join('\n')}`);

    // on Windows it is started once, without a window and away from what the person saved
    const here = { win32: 'windows', linux: 'linux' }[process.platform] === on;
    let tried = `It was not started here, because ${on === 'mac' ? 'it is packed for a Mac' : `this computer has no ${it.title}`}.`;
    if (here && chip === 'arm64') tried = 'It was not started here: it is for a computer with an ARM chip.';
    else if (here && on === 'linux' && chip !== { x64: 'x86_64', arm64: 'arm64' }[process.arch]) tried = `It was not started here: it is for a computer with another chip (${chip}).`;
    else if (here) {
      const once = await away((_home, env) => start(join(half, `${title}${end}`), ['--headless', '--quit-after', '120'], { limit: 120_000, env })), wrong = heard(once.text).errors;
      if (once.late || once.code || wrong.length) throw Error(`The ${it.title} version was made, but it doesn't start well.\n${wrong.join('\n') || (once.late ? 'It did not end within two minutes.' : `It stopped with code ${once.code}.`)}`);
      tried = 'It was started once without a window, and kept running. A finished game says nothing about mistakes in its own code: look for those with play.mjs.';
    }
    mkdirSync(out, { recursive: true });
    // it goes to no commit, and Godot takes it for no part of the game
    if (!said['--out']) writeFileSync(join(out, '.gitignore'), '*\n');
    if (inside) writeFileSync(join(out, '.gdignore'), '');
    const files = readdirSync(half);
    try { for (const f of files) { rmSync(join(out, f), { recursive: true, force: true }); copyInto(join(half, f), join(out, f)); } }
    catch (e) { throw ['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? Error(`${join(out, title)}${end} can't be replaced. Is the game still open? Close it and try again.`) : e; }
    const size = files.reduce((n, f) => n + (statSync(join(out, f)).isFile() ? statSync(join(out, f)).size : 0), 0);
    console.log(`${join(out, `${title}${end}`)}: ${mb(size)}. ${tried}`);
    if (files.length > 1) console.log(`It needs what stands beside it: ${files.filter(f => f !== `${title}${end}`).join(', ')}.`);
    if (on === 'linux') console.log(`On Linux a file has to be marked as a program before it starts: ${process.platform === 'win32' ? 'Windows can\'t do that, so after copying it there, chmod +x does it' : 'this one is, and a copy through Windows or a zip can lose that, which chmod +x repairs'}. Steam and itch.io do it by themselves.`);
    if (on === 'mac') console.log('Nobody signed it, so a Mac blocks it when it was downloaded, until its owner allows it in System Settings under Privacy & Security. To sell it outside Steam it needs an Apple Developer account and a signature.');
    const list = heavy(root);
    if (list.length) console.log(`What takes the most room, before packing: ${list.map(([f, n]) => `${f} ${mb(n)}`).join(', ')}.`);
  } finally { clear(half); if (copy) clear(copy); }
}
function copyInto(from, to) {
  // (this keeps the mark that it is a program)
  if (!statSync(from).isDirectory()) return copyFileSync(from, to);
  mkdirSync(to, { recursive: true });
  for (const f of readdirSync(from)) copyInto(join(from, f), join(to, f));
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) { if (process.env.CAIRVIO_HELD) heldBy(); main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exitCode = 1; }); }
