// Makes the pictures of the guides that don't come from the window: page headers, icons, the drawing for developers, and
// terminals. What stands in a terminal is what the commands really said, in a small project this script makes and throws away.
// node guides.mjs <folder for docs/assets> <work folder>. make.sh starts this.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, chmodSync, rmSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const [to, work] = process.argv.slice(2);
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TEAL = '#5ad1c0', AMBER = '#e7bb78';

/** The app's own icons, so the guides and the window look the same. */
const ICONS = Object.fromEntries([...readFileSync(join(repo, 'app/src/renderer/Icon.tsx'), 'utf8').matchAll(/^ {2}(\w+): '([^']+)'/gm)].map((m) => [m[1], m[2]]));
const path = (name) => { if (!ICONS[name]) throw Error(`The window has no icon "${name}" any more.`); return ICONS[name]; };
const glyph = (name, size, colour = TEAL) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${path(name)}"/></svg>`;

const chip = (name, colour) => `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><rect width="44" height="44" rx="11" fill="#10171e"/><rect x=".5" y=".5" width="43" height="43" rx="10.500" fill="${colour}" fill-opacity=".1" stroke="${colour}" stroke-opacity=".45"/><path transform="translate(10 10)" d="${path(name)}" fill="none" stroke="${colour}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`;
const USED = ['board', 'folder', 'run', 'talk', 'start', 'helper', 'light', 'plus', 'see', 'shape', 'clock', 'fork', 'docs', 'studio', 'search', 'ok', 'read', 'up', 'undo', 'collection', 'lock', 'web', 'grow', 'goes', 'settings', 'change', 'data', 'terminal', 'person', 'pen', 'phone'];
const WARM = ['alert'];
mkdirSync(join(to, 'icons'), { recursive: true });
for (const n of USED) writeFileSync(join(to, 'icons', `${n}.svg`), chip(n, TEAL));
for (const n of WARM) writeFileSync(join(to, 'icons', `${n}.svg`), chip(n, AMBER));

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
const lines = ['top', 'bottom'].map((n) => `data:image/svg+xml;base64,${readFileSync(join(repo, `app/src/renderer/brand/lines-${n}.svg`)).toString('base64')}`);
const CSS = `*{box-sizing:border-box}body{margin:0;background:transparent;color:#e9eef2;font-family:Inter,"Segoe UI",Arial,sans-serif}
#shot{display:inline-block;background:#0e1114;border-radius:16px;overflow:hidden;position:relative;border:1px solid #2a3138}
.lines{position:absolute;opacity:1;filter:brightness(2.4)}`;
const webp = (png, name) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '90', join(to, `${name}.webp`)]);
const picture = async (name, html) => {
  await page.setContent(`<style>${CSS}</style><div id="shot">${html}</div>`);
  const png = join(work, `${name}.png`);
  await page.locator('#shot').screenshot({ path: png, omitBackground: true });
  webp(png, name);
};

const header = (name, title, icons) => picture(name, `<div style="width:1200px;height:200px;display:flex;align-items:center;justify-content:space-between;padding:0 64px">
  <img class="lines" src="${lines[0]}" style="right:0;top:0"><img class="lines" src="${lines[1]}" style="left:0;bottom:0">
  <div style="position:relative;font-size:58px;font-weight:650;letter-spacing:-.02em">${title}</div>
  <div style="position:relative;display:flex;gap:18px">${icons.map((i, k) => `<div style="width:76px;height:76px;border-radius:18px;display:grid;place-items:center;background:#141b21;border:1px solid ${k === icons.length - 1 ? '#6b5a3d' : '#2c5650'}">${glyph(i, 38, k === icons.length - 1 ? AMBER : TEAL)}</div>`).join('')}</div></div>`);
await header('head-apps', 'Apps and software', ['app', 'point', 'ok']);
await header('head-games', 'Games', ['pad', 'run', 'settings']);
await header('head-content', 'Content', ['pen', 'run', 'sound']);
await header('head-window', 'Use the window', ['board', 'studio', 'point', 'phone']);
await header('head-commands', 'Commands and skills', ['terminal', 'talk', 'run', 'start']);
await header('head-extras', 'Extras', ['collection', 'plus', 'pad', 'fork']);
await header('head-settings', 'Settings', ['settings', 'person', 'lock', 'ok']);
await header('head-install', 'Install and fix', ['terminal', 'folder', 'reload', 'alert']);
await header('head-developers', 'The window, for developers', ['shape', 'data', 'app']);

const box = (icon, title, where, text, colour = TEAL) => `<div style="width:236px;height:196px;border-radius:14px;background:#141b21;border:1px solid #2c3a42;padding:20px;display:flex;flex-direction:column;gap:7px">${glyph(icon, 30, colour)}<b style="font-size:21px;margin-top:4px">${title}</b><span style="font:15px 'JetBrains Mono',monospace;color:${colour}">${where}</span><span style="font-size:16px;line-height:1.35;color:#aebbc4">${text}</span></div>`;
const arrow = `<svg width="38" height="24" viewBox="0 0 38 24" fill="none" stroke="#6d8790" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h30M10 6l-6 6 6 6M28 6l6 6-6 6"/></svg>`;
await picture('how-it-is-built', `<div style="width:1200px;padding:40px 44px;display:flex;align-items:center;justify-content:space-between"><img class="lines" src="${lines[0]}" style="right:0;top:0">
  ${[box('app', 'What you see', 'src/renderer', 'The pages and buttons'), box('lock', 'The door', 'src/preload', 'The only way in from the window', AMBER), box('data', 'The program', 'src/main', 'Projects, sessions and signing in'), box('goes', 'The engine', 'src/engine', 'Runs Claude Code and Codex')].map((b) => `<div style="position:relative">${b}</div>`).join(arrow)}</div>`);

// --- terminals
const home = join(work, 'you'), bin = join(work, 'bin'), project = join(home, 'recipes'), task = join(home, 'recipes-fix-empty-state');
rmSync(home, { recursive: true, force: true });
for (const d of [bin, join(project, 'src'), join(project, 'tests')]) mkdirSync(d, { recursive: true });
writeFileSync(join(bin, 'cairvio'), `#!/bin/sh\nexec node "${repo}/bin/cairvio.mjs" "$@"\n`); chmodSync(join(bin, 'cairvio'), 0o755);
const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, HOME: home, CAIRVIO_HOME: join(home, '.cairvio'), NO_COLOR: '1', GIT_AUTHOR_NAME: 'You', GIT_AUTHOR_EMAIL: 'you@example.com', GIT_COMMITTER_NAME: 'You', GIT_COMMITTER_EMAIL: 'you@example.com' };
const run = (cwd, words) => execFileSync(words[0], words.slice(1), { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd().replaceAll(home, '~').replaceAll(repo, '~/cairvio');
const git = (cwd, ...a) => run(cwd, ['git', ...a]);
const cairvio = (cwd, ...a) => run(cwd, ['cairvio', ...a]);

writeFileSync(join(project, 'package.json'), '{"name":"recipes","version":"1.0.0","type":"module","scripts":{"test":"node --test"}}\n');
writeFileSync(join(project, 'src/list.js'), "export const listText = (r) => (r.length ? r.join(', ') : '');\n");
writeFileSync(join(project, 'tests/list.test.js'), "import { test } from 'node:test';\nimport assert from 'node:assert';\nimport { listText } from '../src/list.js';\ntest('a list shows its recipes', () => assert.equal(listText(['Soup']), 'Soup'));\n");
git(project, 'init', '-q', '-b', 'main'); git(project, 'add', '-A'); git(project, 'commit', '-qm', 'A small recipe app');
const init = cairvio(project, 'init', '--agents', 'claude'); git(project, 'add', '-A'); git(project, 'commit', '-qm', 'Add Cairvio');
const doctor = cairvio(project, 'doctor');
for (const [title, label] of [['Show an empty list', 'feature'], ['Search does nothing after a typo', 'bug'], ['Print a recipe', 'feature']]) cairvio(project, 'board', '--add', title, '--label', label);
const next = cairvio(project, 'board', '--next');
const made = cairvio(project, 'work', 'fix-empty-state');
writeFileSync(join(task, 'src/list.js'), "export const listText = (r) => (r.length ? r.join(', ') : 'No recipes yet. Add your first one.');\n");
appendFileSync(join(task, 'tests/list.test.js'), "test('an empty list says what to do', () => assert.match(listText([]), /Add your first one/));\n");
const MESSAGE = 'Say what to do when the list is empty';
const gate = cairvio(task, 'gate', '--all'); const kept = git(task, 'commit', '-am', MESSAGE);
const ship = cairvio(task, 'ship', '--check');

const safe = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const colour = (l) => safe(l)
  .replace(/^(# .*)$/, '<i style="color:#8fa6b2">$1</i>').replace(/^(ok)(\s)/, `<i style="color:#62d08f">$1</i>$2`).replace(/^(off)(\s)/, '<i style="color:#8593a0">$1</i>$2')
  .replace(/^(gate passed.*|Doctor checks passed\.|Local fast-forward possible.*|Session .* is ready\.)$/, '<b style="color:#62d08f">$1</b>')
  .replace(/( {2}(?:feature|bug) +)(?=┃|│)/, `<i style="color:${AMBER}">$1</i>`)
  .replace(/^( {2}(?:\* )?(?:[A-Z][\w -]*|\w+) {2,})/, '<i style="color:#8fa6b2">$1</i>');
const prompt = (cwd, words) => `<i style="color:#6d8790">${cwd}</i> <i style="color:${TEAL}">$</i> <b style="color:#fff">${safe(words)}</b>`;
const terminal = (body, { width = 1200, height } = {}) => `<div style="width:${width}px"><div style="height:42px;background:#171c21;border-bottom:1px solid #2a3138;display:flex;gap:9px;align-items:center;padding:0 18px">${['#4a545d', '#4a545d', '#4a545d'].map((c) => `<span style="width:12px;height:12px;border-radius:6px;background:${c}"></span>`).join('')}</div>
  <div style="${height ? `height:${height}px;display:flex;flex-direction:column;justify-content:flex-end;` : ''}overflow:hidden;padding:20px 26px"><pre style="margin:0;font:17px/1.5 'JetBrains Mono','DejaVu Sans Mono',monospace;color:#c9d4dc;white-space:pre-wrap"><style>i{font-style:normal}</style>${body}</pre></div></div>`;
const cut = '<i style="color:#6d8790">…</i>'; // here something was left out
const said = (text) => text.split('\n').map(colour).join('\n');
const figure = next.split('\n'); // only the drawing of the board: the advice around it is for agents
const drawn = figure.slice(figure.indexOf('figure:') + 1, figure.indexOf('Goes together')).join('\n');
if (!drawn.includes('Can start')) throw Error('cairvio board --next no longer draws the board.');
await picture('term-board', terminal(`${prompt('~/recipes', 'cairvio board --next')}\n${cut}\n${said(drawn)}\n${cut}`));
await picture('term-init', terminal(`${prompt('~/recipes', 'cairvio init --agents claude')}\n${said(init)}\n\n${prompt('~/recipes', 'cairvio doctor')}\n${said(doctor)}`));

// the first change, as a film: the command is typed, then its answer comes in line by line
const frames = []; let shown = [];
const HEIGHT = 560;
const frame = async (ms, extra = null) => {
  const all = extra === null ? shown : [...shown, extra];
  await page.setContent(`<style>${CSS}</style><div id="shot" style="border-radius:0;border:0">${terminal(all.slice(-21).join('\n'), { height: HEIGHT })}</div>`);
  const png = join(work, `first-${String(frames.length).padStart(3, '0')}.png`);
  await page.locator('#shot').screenshot({ path: png }); frames.push([png, ms]);
};
const commit = `git commit -am "${MESSAGE}"`;
for (const [cwd, words, answer, rest] of [['~/recipes', 'cairvio work fix-empty-state', `${made}\n\n# now your agent makes the change in that folder, and you try it`, 2600], ['~/recipes-fix-empty-state', 'cairvio gate --all', gate, 2200], ['~/recipes-fix-empty-state', commit, kept, 1300], ['~/recipes-fix-empty-state', 'cairvio ship --check', ship, 4200]]) {
  await frame(500, `${prompt(cwd, '')}▌`);
  for (let i = 4; i < words.length; i += 4) await frame(130, `${prompt(cwd, words.slice(0, i))}▌`);
  shown.push(prompt(cwd, words)); await frame(450);
  const out = said(answer).split('\n');
  for (let i = 0; i < out.length; i += 4) { shown.push(...out.slice(i, i + 4)); await frame(170); }
  shown.push(''); await frame(rest);
}
await browser.close();
writeFileSync(join(work, 'first.json'), JSON.stringify(frames));
execFileSync('python3', ['-c', `import json,sys
from PIL import Image
f=json.load(open(sys.argv[1])); im=[Image.open(p).convert('RGB').resize((1200,602),Image.LANCZOS) for p,_ in f]
im[0].save(sys.argv[2],save_all=True,append_images=im[1:],duration=[d for _,d in f],loop=0,quality=82,method=4)`, join(work, 'first.json'), join(to, 'term-first-change.webp')]);
console.log(`${frames.length} pictures in the film of the first change`);
