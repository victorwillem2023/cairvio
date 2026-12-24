// Plays the practice window for the pictures in the README, and films it. make.sh starts this; it needs the window to be open already.
// node record.mjs card|studio|game|content|stills <folder for the films>
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [what, folder] = process.argv.slice(2);
const SCREEN = process.env.DISPLAY, SIZE = '2040x1320', WIDE = 1360;
/** Where the app begins in the window while it stands beside the talk. */
const APP = { x: 443.5, y: 226 };

const browser = await chromium.connectOverCDP(`http://127.0.0.1:${process.env.PICTURES_PORT}`);
const pages = () => browser.contexts().flatMap((c) => c.pages());
const p = pages().find((x) => x.url().includes('/renderer/index.html'));
p.setDefaultTimeout(8000);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const button = (name, exact = true) => p.getByRole('button', { name, exact }).first();
const words = () => p.locator('textarea:visible, input[type=text]:visible').first();
const grab = ['-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', SIZE];

/** Every move and press with its time, so draw.py can put a mouse in the film. */
const log = [];
const note = (e) => log.push({ t: Date.now() / 1000, ...e });
const mark = (m) => { note({ m }); console.log(m); };
let film = null, at = { x: 700, y: 500 }, app = null, scale = 1;

const start = async (name) => {
  film = spawn('ffmpeg', ['-y', ...grab, '-framerate', '20', '-i', SCREEN, '-copyts', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '8', '-pix_fmt', 'yuv444p', join(folder, `${name}.mkv`)], { stdio: ['pipe', 'ignore', 'inherit'] });
  await wait(800);
};
const stop = async (name) => {
  film.stdin.write('q');
  await new Promise((r) => film.on('close', r));
  writeFileSync(join(folder, `${name}.json`), JSON.stringify(log));
};
const still = (name) => new Promise((r) => spawn('ffmpeg', ['-y', ...grab, '-i', SCREEN, '-frames:v', '1', join(folder, `${name}.png`)], { stdio: ['ignore', 'ignore', 'inherit'] }).on('close', r));

/** `own`: over the window itself, also where the app stands. Its buttons under and beside the app need that. */
const go = async (x, y, ms = 550, own = false) => {
  const from = at, steps = Math.round(ms / 25);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
    at = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
    note(at);
    if (app && !own && at.x > APP.x && at.y > APP.y) await app.mouse.move((at.x - APP.x) * scale, (at.y - APP.y) * scale); else await p.mouse.move(at.x, at.y);
    await wait(20);
  }
};
const click = async (page = p) => { note({ c: 1 }); await page.mouse.down(); await wait(60); await page.mouse.up(); };
const seen = (l, ms = 40000) => l.waitFor({ timeout: ms });
const press = async (l, pause = 350) => {
  await seen(l);
  const b = await l.boundingBox();
  await go(b.x + b.width * 0.6, b.y + b.height * 0.6, 550, true);
  await wait(pause);
  const now = await l.boundingBox();
  if (now && Math.abs(now.y - b.y) > 4) await p.mouse.move(now.x + now.width / 2, now.y + now.height / 2);
  await click();
};
const type = async (s) => { for (const c of s) { await p.keyboard.type(c); await wait(50); } };

async function card() {
  await button('What’s next').click(); await p.mouse.move(at.x, at.y); await wait(2500);
  await start('card');
  mark('board'); await wait(1500);
  await press(button('Start', false)); mark('started');
  await seen(button('Put it in')); mark('plan'); await wait(1800);
  await press(button('Put it in'));
  await seen(p.getByText('Press a route, and you see it on the map').first()); await seen(button('Build it as planned')); mark('plan2'); await wait(1000);
  await press(button('Build it as planned')); await seen(button('Yes, go ahead')); await wait(900);
  await press(button('Yes, go ahead')); mark('yes');
  await seen(button('No')); mark('mayit'); await wait(1500);
  await press(button('No')); mark('no');
  await seen(p.getByRole('button', { name: 'Draw', exact: true }).first()); mark('app'); await wait(1500); mark('opened');
  await seen(button('Change the code')); mark('differs'); await wait(2000);
  await press(button('Change the code')); await seen(button('Take it out')); await wait(1500);
  await press(button('Take it out')); mark('takeout'); await wait(3000);
  await seen(p.getByText('Something changed that you never asked for')); await seen(button('Done, commit it')); mark('ready'); await wait(1200);
  await press(button('Proof')); mark('proof'); await wait(3500); mark('proofend');
  await press(button('Your app')); await wait(1500);
  app = pages().find((x) => x.url().startsWith('http://127.0.0.1')); scale = await app.evaluate(() => innerWidth) / (WIDE - APP.x);
  mark('beside'); await wait(600);
  await press(p.getByRole('button', { name: 'Point', exact: true }).last()); await wait(400);
  for (const name of ['Along the canals', 'The quiet harbour']) {
    const b = await app.getByText(name).boundingBox();
    await go(APP.x + (b.x + b.width * 0.6) / scale, APP.y + (b.y + b.height * 0.6) / scale, 700); await wait(450);
  }
  await click(app); await wait(1000);
  await type('Make these bigger'); await wait(500); await press(button('Send')); mark('sent');
  await seen(p.getByText('made the routes bigger')); await wait(3500); mark('bigger'); await still('beside'); await wait(1200);
  await press(button('Done, commit it')); mark('done'); await seen(button('Push it')); mark('kept'); await wait(4000); mark('end');
  await stop('card');
}

async function studio() {
  await button('Studio').click(); await p.mouse.move(at.x, at.y); await wait(1500);
  await start('studio');
  mark('studio'); await wait(700);
  await press(words(), 150); await type('A screen to pick a route'); await wait(300); await press(button('Send')); mark('sent');
  await seen(p.getByText('The climb').first()); await wait(2000); mark('three');
  await press(button('Night')); await wait(1700); await press(button('Day')); await wait(900);
  const b = await p.getByText('Map first').first().boundingBox();
  await go(b.x + 100, b.y - 70); await wait(400); await click(); mark('one'); await wait(2500); mark('loaded'); await wait(800);
  // the button in the drawing, the orange colour, and "Rise"
  await go(168, 532, 700); await wait(500); await click(); await wait(1800);
  await go(1195, 396, 600); await wait(300); await click(); await wait(1800);
  await press(button('Rise')); mark('rise'); await wait(2600); mark('end');
  await stop('studio');
}

async function game() {
  await p.locator('[aria-label^="Project:"]').first().click(); await wait(500); await p.getByText('Moon hopper').first().click(); await wait(1500);
  await button('Open your app', false).click(); await seen(button('Let AI play')); await p.mouse.move(at.x, at.y); await wait(3000);
  app = pages().find((x) => x.url().startsWith('http://127.0.0.1')); scale = await app.evaluate(() => innerWidth) / (WIDE - APP.x);
  const x = () => app.evaluate(() => window.__cairvio.state().player.x);
  const until = async (to) => { for (let i = 0; i < 150 && await x() < to; i++) await wait(15); };
  let hopped = false;
  const hop = async (from, to) => { await app.keyboard.down('ArrowRight'); await until(from); await app.keyboard.down('Space'); await until(from + 60); await app.keyboard.up('Space'); if (!hopped) { hopped = true; void still('hop'); } await until(to); await app.keyboard.up('ArrowRight'); await wait(500); };
  await start('game');
  mark('title'); await wait(900); await go(700, 560, 500); await click(app); await app.keyboard.press('Space'); await wait(300); await hop(560, 760); mark('hopped');
  await press(button('Feel')); await seen(p.getByRole('slider', { name: 'Gravity' })); await wait(900);
  const b = await p.getByRole('slider', { name: 'Gravity' }).boundingBox(), knob = (v) => b.x + 8 + (b.width - 16) * ((v - 600) / 3400);
  await go(knob(1900), b.y + b.height / 2, 550, true); await wait(300); note({ c: 1 }); await p.mouse.down(); await go(knob(800), b.y + b.height / 2, 900, true); await p.mouse.up(); mark('light'); await wait(500);
  await app.keyboard.down('Space'); await wait(200); await app.keyboard.up('Space'); await wait(2200); mark('floated');
  await press(button('Let AI play')); mark('playing');
  await seen(button('Have 3 solved')); mark('found'); await wait(4500); mark('end');
  await stop('game');
}

async function content() {
  await button('Studio').click(); await p.mouse.move(at.x, at.y); await wait(1500);
  await start('content');
  mark('studio'); await wait(700);
  await press(button('More', false)); await wait(300); await press(p.getByText('Video', { exact: true }).first()); await wait(300);
  await press(words(), 150); await type('A short film about a morning ride'); await wait(300); await press(button('Send')); mark('sent');
  await seen(p.getByText('In big words').first()); await wait(1800); mark('three');
  const b = await p.getByText('A ride at dawn').first().boundingBox();
  await go(b.x + 90, b.y - 80); await wait(400); await click(); mark('one'); await wait(2500); mark('loaded');
  await press(button('Play')); await go(620, 560, 500); mark('play'); await wait(9500); mark('end');
  await stop('content'); await still('video');
  await button('Back', false).click(); await wait(800); await button('Studio').click(); await wait(900);
  await button('More', false).click(); await p.getByText('Music', { exact: true }).first().click(); await words().fill('Calm music for a quiet level'); await button('Send').click();
  await seen(p.getByText('Like an old game').first()); await p.getByText('A calm morning').first().click(); await p.mouse.move(700, 870); await seen(button('Play')); await wait(1500); await still('music');
}

async function stills() {
  await button('What’s next').click(); await p.mouse.move(700, 860); await wait(2500); await still('board');
  await button('Project').click(); await wait(700); await button('Architecture', false).click(); await p.mouse.move(700, 860); await wait(2500); await still('architecture');
  await button('Studio').click(); await wait(600); await button('More', false).click(); await p.getByText('Sprite', { exact: true }).click(); await wait(300);
  await words().fill('A hero with a lantern for a cave game'); await button('Send').click();
  await seen(p.getByText('The long cloak', { exact: true }).first()); await p.mouse.move(700, 800); await wait(3500); await still('sprites');
  await button('Project').click(); await wait(700); await button('Collection', false).click(); await wait(500); await button('All my apps', false).click(); await p.mouse.move(700, 860); await wait(1500); await still('parts');
  await button('Settings').click();
  for (const [name, fold] of [['General'], ['Agents'], ['Checks', 'Shape of the code'], ['Extras'], ['Plugins', 'Free tools for games']]) {
    await button(name).click(); await wait(500);
    if (fold) await p.getByText(fold).first().click();
    await p.mouse.move(700, 870); await wait(1200); await still(name.toLowerCase());
  }
}

try { await { card, studio, game, content, stills }[what](); } catch (e) { console.error(String(e.message).slice(0, 400)); film?.stdin.write('q'); await wait(1000); process.exit(1); }
process.exit();
