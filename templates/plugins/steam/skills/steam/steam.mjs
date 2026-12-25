#!/usr/bin/env node
// Gets a game ready for Steam, up to the point where its owner signs in. It never signs in, uploads or pays.
//   node steam.mjs start <project>                     makes steam/steam.json, to fill in
//   node steam.mjs check <project>                     the finished game, the pictures and the texts of the store page
//   node steam.mjs files <project>                     the two files for Steam's own steamcmd: one to try, one to upload
//   node steam.mjs dates <project> [2027-05-01]        by which day each step has to be done, counted back from the release
// Sizes, days and rules are those of partner.steamgames.com/doc in December 2026.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

/** What the store page and the library ask for. `free` is a picture that needs no name of the game on it. */
const PICTURES = [
  ['header', 920, 430, 'the header of the store page'], ['small', 462, 174, 'the small one, in lists'], ['main', 1232, 706, 'the main one, on the front page'], ['vertical', 748, 896, 'the tall one, in sales'],
  ['library-capsule', 600, 900, 'the box in the library'], ['library-header', 920, 430, 'the wide one in the library'], ['library-hero', 3840, 1240, 'the large picture behind the game in the library, without any words'], ['icon', 184, 184, 'the icon, as JPG'],
];

const walk = (dir, at = '') => readdirSync(join(dir, at), { withFileTypes: true }).flatMap(f => { const path = join(at, f.name); return f.isDirectory() ? [`${path}${sep}`, ...walk(dir, path)] : [path]; }).map(f => f.replaceAll(sep, '/'));
const kinds = ['.png', '.jpg', '.jpeg'];

/** How large a picture is, read from its first bytes. `clear`: it can have parts that are see-through. */
export function sizeOf(bytes) {
  if (bytes.length > 26 && bytes.readUInt32BE(0) === 0x89504e47) return { kind: 'png', w: bytes.readUInt32BE(16), h: bytes.readUInt32BE(20), clear: [4, 6].includes(bytes[25]) || bytes.includes('tRNS') };
  if (bytes[0] === 0xff && bytes[1] === 0xd8) for (let i = 2; i + 9 < bytes.length;) {
    if (bytes[i] !== 0xff) break;
    const mark = bytes[i + 1];
    if (mark === 0xff) { i++; continue; }
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { kind: 'jpg', w: bytes.readUInt16BE(i + 7), h: bytes.readUInt16BE(i + 5), clear: false };
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  return null;
}

/** What is wrong with the pictures in this folder. */
export function pictures(dir) {
  const out = [], files = existsSync(dir) ? walk(dir).filter(f => kinds.includes(extname(f).toLowerCase())) : [];
  const of = name => files.find(f => !f.includes('/') && basename(f, extname(f)).toLowerCase() === name), read = f => sizeOf(readFileSync(join(dir, f)));
  for (const [name, w, h, what] of PICTURES) {
    const f = of(name), s = f && read(f);
    if (!f) out.push(`${name} is missing: ${what}, ${w} by ${h}.`);
    else if (!s) out.push(`${f} is no PNG or JPG that can be read.`);
    else if (s.w !== w || s.h !== h) out.push(`${f} is ${s.w} by ${s.h}, and has to be ${w} by ${h}.`);
    else if (name === 'icon' && s.kind !== 'jpg') out.push(`${f} has to be a JPG.`);
  }
  const logo = of('library-logo'), l = logo && read(logo);
  if (!logo) out.push('library-logo is missing: the name of the game alone, as a PNG with nothing behind it, 1280 wide or 720 tall.');
  else if (!l || l.kind !== 'png' || !l.clear) out.push(`${logo} has to be a PNG with nothing behind the name.`);
  else if (!(l.w === 1280 && l.h <= 720 || l.h === 720 && l.w <= 1280)) out.push(`${logo} is ${l.w} by ${l.h}, and has to be 1280 wide or 720 tall, and fit in both.`);
  const shortcut = of('shortcut'), s = shortcut && read(shortcut);
  if (!s || s.kind !== 'png' || s.w !== s.h || ![256, 512].includes(s.w)) out.push('shortcut is missing or has another size: the icon on the desktop, a PNG of 256 by 256 or 512 by 512.');
  const shots = files.filter(f => f.startsWith('screenshots/'));
  if (shots.length < 5) out.push(`There are ${shots.length} pictures of the game in screenshots, and Steam asks for five or more, all of the game being played.`);
  for (const f of shots) { const p = read(f); if (!p || p.w < 1920 || p.h < 1080 || Math.abs(p.w / p.h - 16 / 9) > 0.01) out.push(`${f} is ${p ? `${p.w} by ${p.h}` : 'not to be read'}, and has to be 1920 by 1080 or larger, 16 by 9.`); }
  return out;
}

/** What is wrong with the texts. Steam refuses links, prices and words that are only true for a while. */
export function texts(read) {
  const out = [], look = [], short = read('short.txt')?.trim(), about = read('about.txt')?.trim(), ai = read('ai.txt')?.trim();
  if (!short) out.push('short.txt is missing: what makes this game itself, and what kind of game it is, in one or two sentences.');
  else { if (short.length > 300) out.push(`short.txt has ${short.length} characters. Keep it under 300.`); if (/[\r\n]/.test(short)) out.push('short.txt has to be one line, without a list.'); }
  if (!about) out.push('about.txt is missing: the long text of the store page.');
  for (const [name, text] of [['short.txt', short], ['about.txt', about]]) {
    if (!text) continue;
    const link = /https?:\/\/\S+|\bwww\.\S+|\b[\w-]+\.(?:com|net|org|io|gg)\b/i.exec(text)?.[0], price = /[$€£]\s?\d[\d.,]*|\b\d[\d.,]*\s?(?:[$€£]|euros?\b|dollars?\b|% off\b)/i.exec(text)?.[0], now = /\b(?:now available|out now|available now|pre-?(?:order|purchase) now|coming soon|on sale)\b/i.exec(text)?.[0];
    if (link) out.push(`${name} has a link, "${link}". Steam has its own fields for those.`);
    if (price) look.push(`${name} says "${price}". When that is the price of the game, take it out: Steam shows it itself.`);
    if (now) look.push(`${name} says "${now}". Steam refuses words that are only true for a while.`);
  }
  if (!ai) out.push('ai.txt is missing: which pictures, sounds, texts and translations in the game were made with AI, or that there are none. Steam asks this, and shows it to players.');
  return { out, look };
}

const NEVER = [
  [/(?:^|\/)steam_appid\.txt$/i, 'is only for trying things out'], [/(?:^|\/)(?:\.git|\.godot|\.mcp|\.vs|\.svn)\/$/, 'belongs to the making of the game'], [/(?:DoNotShip|DontShipItWith(?:Your)?Game)\/$/i, 'is a folder that Unity says not to ship'],
  [/(?:^|\/)(?:\.env[^/]*|id_rsa|id_ed25519|[^/]*\.(?:p12|pfx|keystore|jks))$/i, 'can hold a password or key'], [/-DebugGame\.exe$/i, 'is a debug build of Unreal'],
];
/** Files that help to find a mistake and that players have no use for. Steam's own upload leaves them out. */
const LEAVE = ['*.pdb', '*.console.exe'];
/** What is looked into for a key. In other files, such as a program or a .pck, one can still hide. */
const READ = /\.(?:json|txt|cfg|ini|js|mjs|cjs|map|html?|css|xml|ya?ml|toml|md|pem|key|asar|py|lua|gd|tres|tscn)$/i;
const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:\\[rn]|\s)*[A-Za-z0-9+/=]{40}|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|xox[abpr]-[\w-]{10,})/;

/** Whether a file has a key in it, read in pieces, so that a large one can be looked at too. */
function secret(file) {
  const piece = Buffer.alloc(4 << 20), fd = openSync(file, 'r');
  try {
    let rest = '';
    for (let n; (n = readSync(fd, piece, 0, piece.length, null));) { const now = rest + piece.toString('latin1', 0, n); if (SECRET.test(now)) return true; rest = now.slice(-300); }
    return false;
  } finally { closeSync(fd); }
}

/** What is wrong with one finished game, as players would get it. `allow`: files that somebody looked at and found right. */
export function finished(root, { depot, folder, start: first, allow = [] }) {
  const start = String(first ?? '').replaceAll('\\', '/').replace(/^\.\//, ''), fine = new Set(allow.map(f => f.replaceAll('\\', '/')));
  const dir = resolve(root, folder ?? ''), out = [], notes = [];
  if (!folder || !existsSync(dir) || !statSync(dir).isDirectory()) return { out: [`The finished game isn't in ${folder || 'any folder'} yet.`], notes, size: 0 };
  if (existsSync(join(dir, 'steam/steam.json'))) return { out: [`${folder} is the project itself, not the finished game.`], notes, size: 0 };
  const found = walk(dir), files = found.filter(f => existsSync(join(dir, f))), real = files.filter(f => !f.endsWith('/') && statSync(join(dir, f)).isFile());
  for (const f of found) if (!files.includes(f)) out.push(`${f} is a link to something that isn't there.`);
  if (!start || !files.some(f => f === start || f === `${start}/`)) out.push(`${folder} has no ${start || 'program to start'}.`);
  else if (/\.exe$/i.test(start)) {
    const head = Buffer.alloc(2), fd = openSync(join(dir, start), 'r');
    try { readSync(fd, head, 0, 2, 0); } finally { closeSync(fd); }
    if (head.toString('latin1') !== 'MZ') out.push(`${start} is no program of Windows.`);
  }
  for (const f of files) for (const [is, why] of NEVER) if (is.test(f) && !fine.has(f)) out.push(`${f} ${why}. Take it out.`);
  const pix = real.find(f => basename(f) === 'WinPixEventRuntime.dll' && real.includes(f.replace(/[^/]+$/, 'UnityPlayer.dll')));
  if (pix && !fine.has(pix)) out.push(`${pix} means that this is a development build of Unity.`);
  for (const f of real) {
    if (READ.test(f) && !fine.has(f) && secret(join(dir, f))) out.push(`${f} has a password or key in it. Take it out, and make a new key. When it is meant to be there, name the file in steam.json under allow of this build.`);
  }
  const left = real.filter(f => /\.pdb$|\.console\.exe$/i.test(f));
  if (left.length) notes.push(`${left.slice(0, 3).join(', ')}${left.length > 3 ? ` and ${left.length - 3} more` : ''} stay out of the upload: only a maker needs them.`);
  return { out, notes, size: real.filter(f => !left.includes(f)).reduce((n, f) => n + statSync(join(dir, f)).size, 0), depot };
}

const isId = n => /^[1-9]\d*$/.test(String(n ?? ''));
const quoted = s => { if (/["\r\n]/.test(s)) throw Error(`Steam's files can't hold this: ${s}`); return `"${s}"`; };
/** A file as steamcmd reads it. */
export const vdf = (name, what, tab = '') => typeof what === 'object' ? `${tab}${quoted(name)}\n${tab}{\n${Object.entries(what).flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).map(one => vdf(k, one, `${tab}\t`))).join('')}${tab}}\n` : `${tab}${quoted(name)} ${quoted(String(what))}\n`;

export function buildFile({ app, builds, beta = '' }, { root, output, version, only }) {
  if (/^(?:default|public)$/i.test(beta)) throw Error('A new version never goes to all players by itself. Leave beta empty or name a beta branch, and set it live for everybody in Steamworks.');
  // the numbers of depots are the names here, and an object would sort those
  const depots = Object.fromEntries(builds.map(b => [String(b.depot), { ContentRoot: resolve(root, b.folder), FileMapping: { LocalPath: '*', DepotPath: '.', Recursive: '1' }, FileExclusion: LEAVE }]));
  return vdf('AppBuild', { AppID: app, Desc: version, Preview: only ? '1' : '0', ...(beta && !only ? { SetLive: beta } : {}), ContentRoot: root, BuildOutput: output, Depots: depots });
}

const DAY = 86_400_000, iso = d => d.toISOString().slice(0, 10);
const back = (day, n, work) => { const d = new Date(day); while (n > 0) { d.setTime(d.getTime() - DAY); if (!work || ![0, 6].includes(d.getUTCDay())) n--; } return d; };
/** The last day for each step, counted back from the release. */
export function dates(release) {
  const day = new Date(`${release}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(release) || Number.isNaN(day.getTime()) || iso(day) !== release) throw Error('Give the release as 2027-05-01.');
  const soon = back(day, 14), page = back(soon, 7, true), fee = back(day, 30), first = page < fee ? page : fee;
  return [
    [back(first, 10, true), 'Make the Steamworks account, and send in who you are, your bank and your tax papers. Steam takes days to look at those.'],
    [fee, 'Pay $100 for this game. Steam lets no game out within 30 days after that.'],
    [page, 'Send in the store page. Steam looks at it for 3 to 5 working days, and you may have to change something.'],
    [soon, 'Put the page online as Coming soon. Two weeks is the least, and months are better: players can put it on their wishlist all that time.'],
    [back(day, 10, true), 'Set a build live on the default branch, play it for five minutes from Steam itself, and send it in with the price and a trailer that shows the game being played.'],
    [day, 'Press Release. Nobody does that for you.'],
  ].map(([d, what]) => ({ day: iso(d), what })).sort((a, b) => a.day.localeCompare(b.day));
}
/** The first day a game can come out when everything starts today. */
export function soonest(today) { let d = new Date(`${today}T00:00:00Z`); while (dates(iso(d))[0].day < today) d = new Date(d.getTime() + DAY); return iso(d); }

const USE = 'Use: node steam.mjs start, check, files or dates, and then the folder of the project.';
function main([what, folder, ...rest]) {
  if (!['start', 'check', 'files', 'dates'].includes(what) || !folder || rest.length > (what === 'dates' ? 1 : 0)) throw Error(USE);
  const root = resolve(folder), at = join(root, 'steam'), file = join(at, 'steam.json');
  if (!existsSync(root)) throw Error(`There is no folder ${root}.`);
  if (what === 'start') {
    if (existsSync(file)) throw Error(`${file} is there already.`);
    mkdirSync(join(at, 'store/screenshots'), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ app: 0, builds: [{ depot: 0, folder: 'dist/windows', start: 'Game.exe' }], beta: '', release: '' }, null, 2)}\n`);
    console.log(`Fill in ${file}: where the finished game stands and what starts it. The numbers of the app and the depot come from Steamworks, and can stay 0 until there is an account.`);
    return;
  }
  if (!existsSync(file) && what !== 'dates') throw Error(`There is no steam/steam.json yet. Make it with: node steam.mjs start <project>`);
  let set = {};
  if (existsSync(file)) try { set = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw Error(`steam/steam.json can't be read: ${e.message}`); }
  if (what === 'dates') {
    const now = new Date(), today = iso(new Date(now.getTime() - now.getTimezoneOffset() * 60_000)), release = rest[0] || set.release || soonest(today), all = dates(release);
    if (!rest[0] && !set.release) console.log(`No day was chosen, so this is the soonest that can be done when it all starts today.\n`);
    for (const d of all) console.log(`${d.day}  ${d.what}${d.day < today ? ' (this day has passed)' : ''}`);
    if (all[0].day < today) console.log(`\nWhat has passed must be done already, or the release moves. Starting from nothing today, the soonest is ${soonest(today)}.`);
    console.log('\nThese are the last days, and none has room for a setback.');
    return;
  }
  const builds = Array.isArray(set.builds) ? set.builds : [], done = builds.map(b => finished(root, b)), wrong = done.flatMap(d => d.out);
  if (!builds.length) wrong.push('steam.json names no finished game under builds.');
  if (new Set(builds.map(b => b.depot)).size < builds.length && builds.every(b => b.depot)) wrong.push('Two builds have the same depot. Each needs its own.');
  if (what === 'files') {
    if (wrong.length) throw Error(`First repair this:\n${wrong.map(w => `- ${w}`).join('\n')}`);
    if (!isId(set.app) || !builds.every(b => isId(b.depot))) throw Error('The numbers of the app and its depots are still missing in steam/steam.json. They stand in Steamworks once the owner has paid for the game.');
    const made = join(root, 'dist/steam'), output = join(made, 'log'), git = spawnSync('git', ['describe', '--tags', '--always', '--dirty'], { cwd: root, encoding: 'utf8', windowsHide: true }), version = git.status === 0 && git.stdout.trim() || iso(new Date());
    for (const b of builds) if (((r) => !r.startsWith('..') && !isAbsolute(r))(relative(resolve(root, b.folder), made))) throw Error(`${b.folder} would hold Steam's own files too. Put the finished game in a folder of its own.`);
    mkdirSync(output, { recursive: true });
    if (!existsSync(join(made, '.gitignore'))) writeFileSync(join(made, '.gitignore'), '*\n');
    for (const [name, only] of [['try', true], ['upload', false]]) writeFileSync(join(made, `${name}.vdf`), buildFile(set, { root, output, version, only }));
    console.log(`Version ${version}${version.endsWith('-dirty') ? ', with changes that are not in git yet' : ''}. Both files are made anew each time, so change steam.json and not them.\n\nTo try it, which sends no files:\n  steamcmd +login <account> +run_app_build "${join(made, 'try.vdf')}" +quit\nTo upload it, only after the owner says yes:\n  steamcmd +login <account> +run_app_build "${join(made, 'upload.vdf')}" +quit\n\n${set.beta ? `It goes to the beta branch "${set.beta}".` : 'No player gets it by itself.'} The owner sets it live for everybody, in Steamworks under SteamPipe, Builds.`);
    return;
  }
  const store = join(at, 'store'), read = f => existsSync(join(store, f)) ? readFileSync(join(store, f), 'utf8') : null;
  let bad = 0;
  const say = (title, all, fine) => { bad += all.length; console.log(`${title}\n${(all.length ? all : [fine]).map(l => `- ${l}`).join('\n')}\n`); };
  say('The finished game', wrong, `${done.map((d, i) => `${builds[i].folder}, ${(d.size / 1e6).toFixed(0)} MB`).join('; ')}. Nothing was found in it that shouldn't be there. Programs and packed files such as .pck were not looked into for keys.`);
  for (const n of done.flatMap(d => d.notes)) console.log(`  ${n}\n`);
  say('Pictures, in steam/store', pictures(store), 'All are there, at the right size.');
  const { out, look } = texts(read);
  say('Texts, in steam/store', out, 'All are there.');
  if (look.length) console.log(`Look at this yourself\n${look.map(l => `- ${l}`).join('\n')}\n`);
  if (!isId(set.app) || !builds.every(b => isId(b.depot))) console.log('The numbers of the app and its depots come later, from Steamworks.\n');
  console.log('This looks at sizes and words only. Whether the pictures show the game as it is, and hold nothing but its name, somebody has to look at.');
  if (bad) process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
