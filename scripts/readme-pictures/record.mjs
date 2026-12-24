// Plays the practice window for the pictures of the guides, and films it. make.sh starts this; it needs the window to be open already.
// node record.mjs card|stills <folder for the films>
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [what, folder] = process.argv.slice(2);
const SCREEN = process.env.DISPLAY, SIZE = '2040x1320';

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
let film = null, at = { x: 700, y: 500 };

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

const go = async (x, y, ms = 550) => {
  const from = at, steps = Math.round(ms / 25);
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
    at = { x: from.x + (x - from.x) * e, y: from.y + (y - from.y) * e };
    note(at);
    await p.mouse.move(at.x, at.y);
    await wait(20);
  }
};
const click = async () => { note({ c: 1 }); await p.mouse.down(); await wait(60); await p.mouse.up(); };
const seen = (l, ms = 40000) => l.waitFor({ timeout: ms });
const press = async (l, pause = 350) => {
  await seen(l);
  const b = await l.boundingBox();
  await go(b.x + b.width * 0.6, b.y + b.height * 0.6);
  await wait(pause);
  const now = await l.boundingBox();
  if (now && Math.abs(now.y - b.y) > 4) await p.mouse.move(now.x + now.width / 2, now.y + now.height / 2);
  await click();
};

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
  await press(button('Done, commit it')); mark('done'); await seen(button('Push it')); mark('kept'); await wait(4000); mark('end');
  await stop('card');
}

async function stills() {
  await button('What’s next').click(); await p.mouse.move(700, 860); await wait(2500); await still('board');
  await button('Project').click(); await wait(700); await button('Architecture', false).click(); await p.mouse.move(700, 860); await wait(2500); await still('architecture');
  await button('Studio').click(); await wait(600); await button('More', false).click(); await p.getByText('Sprite', { exact: true }).click(); await wait(300);
  await words().fill('A hero with a lantern for a cave game'); await button('Send').click();
  await seen(p.getByText('The long cloak', { exact: true }).first()); await p.mouse.move(700, 800); await wait(3500); await still('sprites');
  await button('Back', false).click(); await wait(800); await button('Studio').click(); await wait(900);
  await button('More', false).click(); await p.getByText('Music', { exact: true }).first().click(); await words().fill('Calm music for a quiet level'); await button('Send').click();
  await seen(p.getByText('Like an old game').first()); await p.getByText('A calm morning').first().click(); await p.mouse.move(700, 870); await seen(button('Play')); await wait(1500); await still('music');
  await button('Back', false).click(); await wait(800);
  await button('Project').click(); await wait(700); await button('Collection', false).click(); await wait(500); await button('All my apps', false).click(); await p.mouse.move(700, 860); await wait(1500); await still('parts');
  await button('Settings').click();
  for (const [name, fold] of [['General'], ['Agents'], ['Checks', 'Shape of the code'], ['Extras'], ['Plugins', 'Free tools for games']]) {
    await button(name).click(); await wait(500);
    if (fold) await p.getByText(fold).first().click();
    await p.mouse.move(700, 870); await wait(1200); await still(name.toLowerCase());
  }
}

try { await { card, stills }[what](); } catch (e) { console.error(String(e.message).slice(0, 400)); film?.stdin.write('q'); await wait(1000); process.exit(1); }
process.exit();
