#!/usr/bin/env node
// Gets a game ready for itch.io, up to the point where its owner signs in. It never signs in, uploads or pays.
//   node itch.mjs start <project>     makes itch/itch.json, to fill in
//   node itch.mjs check <project>     the finished game, the cover, the pictures and the texts of its page
//   node itch.mjs push  <project>     the commands for itch.io's own program butler: one to try, one to upload
// Sizes and rules are those of itch.io/docs in December 2026.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { finished, sizeOf } from '../steam/steam.mjs';

const MB = 1e6, MADE = [/win/, /linux/, /mac|osx/, /android/];
/** What itch.io takes for a game that is played in the browser. */
const WEB = { files: 1000, path: 240, all: 500 * MB, one: 200 * MB };
const inside = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => relative(dir, join(f.parentPath, f.name)).replaceAll('\\', '/'));

/** What stops a game in the browser on itch.io: it stands in a folder there, on a server that tells capitals apart. */
export function web(dir) {
  const files = inside(dir), out = [], notes = [], size = (f) => statSync(join(dir, f)).size, all = files.reduce((n, f) => n + size(f), 0);
  if (!files.includes('index.html')) out.push('There is no index.html at the top. That is the page itch.io opens.');
  if (files.length > WEB.files) out.push(`It has ${files.length} files, and itch.io takes ${WEB.files}. Pack them together.`);
  if (all > WEB.all) out.push(`It is ${Math.round(all / MB)} MB, and itch.io takes 500 MB for a game in the browser. Offer it as a download, or ask itch.io for more.`);
  for (const f of files) {
    if (size(f) > WEB.one) out.push(`${f} is ${Math.round(size(f) / MB)} MB, and itch.io takes 200 MB for one file.`);
    if (f.length > WEB.path) out.push(`${f.slice(0, 60)}… has a path of ${f.length} letters, and itch.io takes ${WEB.path}.`);
  }
  for (const f of files.filter((x) => /\.(?:html?|css)$/i.test(x))) {
    const text = readFileSync(join(dir, f), 'utf8'), base = f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : '';
    for (const m of text.matchAll(/(?:\bsrc|\bhref)\s*=\s*["']([^"'<>]+)["']|url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
      const at = m[1] ?? m[2];
      if (/^http:/i.test(at)) out.push(`${f} asks for ${at}. A page on itch.io only gets things over https.`);
      else if (/^\/(?!\/)/.test(at)) out.push(`${f} asks for "${at}". The game stands in a folder on itch.io, so leave out the first /.`);
      else if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\?)/i.test(at) && !/[${}]/.test(at)) {
        let path;
        try { path = decodeURIComponent(new URL(base + at.split(/[?#]/)[0], 'http://x/').pathname.slice(1)); } catch { continue; }
        const other = path && !files.includes(path) && files.find((x) => x.toLowerCase() === path.toLowerCase());
        if (other) out.push(`${f} asks for "${at}", and the file is called ${other}. itch.io tells capitals apart.`);
      }
    }
    if (/GODOT_THREADS_ENABLED\s*=\s*true/.test(text)) notes.push('This Godot game uses threads. Turn on "SharedArrayBuffer support" on the page of the game in itch.io, or export it without threads.');
  }
  return { out: [...new Set(out)], notes: [...new Set(notes)] };
}

/** What is wrong with the page: the folder itch/page. */
export function page(dir) {
  const files = existsSync(dir) ? inside(dir).filter((f) => /\.(?:png|jpe?g|gif)$/i.test(f)) : [], out = [], read = (f) => { const b = readFileSync(join(dir, f)); return b.toString('latin1', 0, 4) === 'GIF8' && b.length > 10 ? { w: b.readUInt16LE(6), h: b.readUInt16LE(8) } : sizeOf(b); };
  const cover = files.find((f) => basename(f, extname(f)).toLowerCase() === 'cover' && !f.includes('/')), c = cover && read(cover);
  if (!cover) out.push('cover is missing: the picture that everybody sees first, 630 by 500.');
  else if (!c || c.w < 315 || c.h < 250 || Math.abs(c.w / c.h - 1.26) > 0.02) out.push(`${cover} is ${c ? `${c.w} by ${c.h}` : 'not to be read'}. itch.io shows it as 315 by 250, so make it 630 by 500.`);
  const shots = files.filter((f) => f.startsWith('screenshots/'));
  if (shots.length < 3) out.push(`There ${shots.length === 1 ? 'is 1 picture' : `are ${shots.length} pictures`} of the game in screenshots. Take three or more, of the game being played.`);
  for (const [f, what] of [['short.txt', 'one line on what the game is'], ['about.txt', 'the text of the page'], ['ai.txt', 'which pictures, sounds, texts and code were made with AI, or that there are none. itch.io asks this']]) if (!existsSync(join(dir, f)) || !readFileSync(join(dir, f), 'utf8').trim()) out.push(`${f} is missing: ${what}.`);
  return out;
}

const isWeb = (b) => /(?:^|-)(?:web|html5?|browser)(?:-|$)/.test(b.channel ?? '');
/** What is wrong with the names. */
export function named({ game, builds = [] }) {
  const out = [];
  if (game && !/^[a-z0-9_-]+\/[a-z0-9_-]+$/.test(game)) out.push(`"${game}" is no name of a game on itch.io. Write it as in its address, in small letters: name.itch.io/my-game is name/my-game.`);
  if (!builds.length) out.push('itch.json names no finished game under builds.');
  for (const b of builds) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(b.channel ?? '')) out.push(`"${b.channel ?? ''}" is no good channel. Use small letters and hyphens, such as windows or linux-demo.`);
    else if (!isWeb(b) && !MADE.some((m) => m.test(b.channel))) out.push(`"${b.channel}" doesn't say what it runs on. With windows, linux, mac or android in it, itch.io knows; with web it is played in the browser.`);
  }
  if (new Set(builds.map((b) => b.channel)).size < builds.length) out.push('Two builds have the same channel, so the second would take the place of the first.');
  return out;
}

const quoted = (s) => { if (/["$`%\r\n]/.test(s)) throw Error(`This name can't go into a command: ${s}`); return `"${s}"`; };
/** The commands for butler. What only a maker needs stays out. */
export const commands = ({ game, builds }, { root, version }) => builds.map((b) => {
  const from = `butler push ${quoted(resolve(root, b.folder))} ${game}:${b.channel} --ignore "*.pdb" --ignore "*.console.exe"`;
  return { channel: b.channel, preview: `${from} --dry-run`, upload: `${from} --userversion ${quoted(version)} --if-changed` };
});

function main([what, folder, ...rest]) {
  if (!['start', 'check', 'push'].includes(what) || !folder || rest.length) throw Error('Use: node itch.mjs start, check or push, and then the folder of the project.');
  const root = resolve(folder), at = join(root, 'itch'), file = join(at, 'itch.json');
  if (!existsSync(root)) throw Error(`There is no folder ${root}.`);
  if (what === 'start') {
    if (existsSync(file)) throw Error(`${file} is there already.`);
    mkdirSync(join(at, 'page/screenshots'), { recursive: true });
    writeFileSync(file, `${JSON.stringify({ game: '', builds: [{ channel: 'windows', folder: 'dist/windows', start: 'Game.exe' }] }, null, 2)}\n`);
    console.log(`Fill in ${file}: where the finished game stands and what starts it. For the browser: channel "web" and start "index.html". The name of the game, such as name/my-game, can stay empty until its page is there.`);
    return;
  }
  if (!existsSync(file)) throw Error('There is no itch/itch.json yet. Make it with: node itch.mjs start <project>');
  let set;
  try { set = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { throw Error(`itch/itch.json can't be read: ${e.message}`); }
  const builds = Array.isArray(set.builds) ? set.builds : [], done = builds.map((b) => {
    const dir = resolve(root, b.folder ?? '');
    if (b.folder && (dir === root || existsSync(join(dir, 'itch/itch.json')))) return { out: [`${b.folder} is the project itself, not the finished game.`], notes: [], size: 0 };
    const d = finished(root, b), there = b.folder && existsSync(dir) && statSync(dir).isDirectory(), w = isWeb(b) && there ? web(dir) : { out: [], notes: [] };
    return { size: d.size, out: [...d.out.map((l) => l.replace('steam.json', 'itch.json')), ...w.out], notes: [...d.notes, ...w.notes] };
  });
  const wrong = [...named({ ...set, builds }), ...done.flatMap((d) => d.out)];
  if (what === 'push') {
    if (wrong.length) throw Error(`First repair this:\n${wrong.map((w) => `- ${w}`).join('\n')}`);
    if (!set.game) throw Error('The name of the game is still missing in itch/itch.json. Its owner makes the page on itch.io first, and leaves it as a draft.');
    const git = spawnSync('git', ['describe', '--tags', '--always', '--dirty'], { cwd: root, encoding: 'utf8', windowsHide: true }), version = (git.status === 0 && git.stdout.trim()) || new Date().toISOString().slice(0, 10);
    console.log(`Version ${version}${version.endsWith('-dirty') ? ', with changes that are not in git yet' : ''}.\n`);
    for (const c of commands({ ...set, builds }, { root, version })) console.log(`${c.channel}\nTo try it, which sends no files:\n  ${c.preview}\nTo upload it, only after the owner says yes:\n  ${c.upload}\n`);
    console.log('When the page is public, players get an upload at once. For a new channel, add --hidden to keep it from them until the owner shows it.');
    return;
  }
  let bad = 0;
  const say = (title, all, fine) => { bad += all.length; console.log(`${title}\n${(all.length ? all : [fine]).map((l) => `- ${l}`).join('\n')}\n`); };
  say('The finished game', wrong, `${done.map((d, i) => `${builds[i].channel}: ${builds[i].folder}, ${(d.size / MB).toFixed(0)} MB`).join('; ')}. Nothing was found in it that shouldn't be there. Programs and packed files such as .pck were not looked into for keys.`);
  for (const n of done.flatMap((d) => d.notes)) console.log(`  ${n}\n`);
  say('The page, in itch/page', page(join(at, 'page')), 'The cover, the pictures and the texts are there.');
  console.log('This looks at sizes and names only. Whether the pictures show the game as it is, somebody has to look at.');
  if (bad) process.exitCode = 1;
}
if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 1; }
