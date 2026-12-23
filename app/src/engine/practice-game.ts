import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Playtester } from './playtest';

/** A small real game for the practice window: run and jump to the flag. It has sliders, jumps and two things a playtester should notice. */
const FEEL = {
  speed: { name: 'Running speed', value: 260, min: 80, max: 600, step: 10, unit: '', under: 'Moving' },
  grip: { name: 'Grip', value: 12, min: 1, max: 30, step: 1, unit: '', under: 'Moving' },
  jump: { name: 'Jump strength', value: 640, min: 300, max: 1100, step: 10, unit: '', under: 'Jumping' },
  gravity: { name: 'Gravity', value: 1900, min: 600, max: 4000, step: 50, unit: '', under: 'Jumping' },
  look: { name: 'Camera looks ahead', value: 120, min: 0, max: 320, step: 10, unit: '', under: 'Camera' },
};
const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Moon hopper</title>
<style>html,body{margin:0;height:100%;background:#0d1024;overflow:hidden}canvas{display:block;width:100vw;height:100vh;object-fit:contain}</style>
<canvas width="960" height="540"></canvas><script type="module" src="/game.js"></script></html>
`;
const GAME = `const feel = await (await fetch('/feel.json')).json();
const c = document.querySelector('canvas'), g = c.getContext('2d'), GROUND = 430;
const holes = [[620, 740], [1560, 1732]], spikes = [1080, 2060], coins = [430, 680, 900, 1310, 1645, 1900], FLAG = 2360;
const keys = new Set();
let player, level = 'start', score, best = Number(localStorage.getItem('best') ?? 0), lost = 0, last = 0, camera = 0;
const begin = (x = 80) => { player = { x, y: GROUND, vx: 0, vy: 0, ground: true }; score = new Set(); };
begin();
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (level !== 'play' && (e.code === 'Space' || e.code === 'Enter')) { level = 'play'; begin(); return; }
  if (e.code === 'KeyM') music.play(); // there is no music yet
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const overHole = () => holes.some(([a, b]) => player.x > a && player.x < b);
function lose() { lost++; level = 'lost'; best = Math.max(best, score.size); localStorage.setItem('best', best); }
function move(dt) {
  const to = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
  player.vx += (to * feel.speed.value - player.vx) * Math.min(1, feel.grip.value * dt);
  if (player.ground && (keys.has('Space') || keys.has('ArrowUp') || keys.has('KeyW'))) { player.vy = -feel.jump.value; player.ground = false; }
  player.vy += feel.gravity.value * dt;
  player.x = Math.max(20, player.x + player.vx * dt);
  player.y += player.vy * dt;
  if (player.y >= GROUND && player.y < GROUND + 30 && !overHole()) { player.y = GROUND; player.vy = 0; player.ground = true; } else if (player.y > GROUND) player.ground = false;
  if (player.y > 640) lose();
  for (const s of spikes) if (Math.abs(player.x - s) < 26 && player.y > GROUND - 30) lose();
  for (const k of coins) if (Math.abs(player.x - k) < 26 && player.y > GROUND - 110) score.add(k);
  if (player.x > FLAG) { level = 'won'; best = Math.max(best, score.size); }
}
function draw(at) {
  const night = g.createLinearGradient(0, 0, 0, 540);
  night.addColorStop(0, '#0d1024'); night.addColorStop(1, '#31306b');
  g.fillStyle = night; g.fillRect(0, 0, 960, 540);
  g.fillStyle = '#f4ecd0'; g.beginPath(); g.arc(780, 110, 46, 0, 7); g.fill();
  for (let i = 0; i < 60; i++) { g.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(at / 900 + i)); g.fillRect((i * 173 - camera * 0.2) % 960 + (i * 173 < camera * 0.2 ? 960 : 0), (i * 97) % 330, 2, 2); }
  g.globalAlpha = 1;
  camera += (player.x + Math.sign(player.vx) * feel.look.value * Math.min(1, Math.abs(player.vx) / 100) - 380 - camera) * 0.08;
  camera = Math.max(0, camera);
  g.save(); g.translate(-camera, 0);
  g.fillStyle = '#7d7fc4';
  let from = -200;
  for (const [a, b] of [...holes, [4000, 0]]) { g.fillRect(from, GROUND, a - from, 200); g.fillStyle = '#a5a7ea'; g.fillRect(from, GROUND, a - from, 8); g.fillStyle = '#7d7fc4'; from = b; }
  g.fillStyle = '#ff6b6b';
  for (const s of spikes) for (let i = -1; i < 2; i++) { g.beginPath(); g.moveTo(s + i * 14 - 8, GROUND); g.lineTo(s + i * 14, GROUND - 30); g.lineTo(s + i * 14 + 8, GROUND); g.fill(); }
  g.fillStyle = '#ffd166';
  for (const k of coins) if (!score.has(k)) { g.beginPath(); g.ellipse(k, GROUND - 74, 10 * Math.abs(Math.cos(at / 300)) + 2, 11, 0, 0, 7); g.fill(); }
  g.fillStyle = '#e8e8ff'; g.fillRect(FLAG, GROUND - 130, 5, 130); g.fillStyle = '#4fd1a5'; g.beginPath(); g.moveTo(FLAG + 5, GROUND - 130); g.lineTo(FLAG + 70, GROUND - 108); g.lineTo(FLAG + 5, GROUND - 86); g.fill();
  const squash = player.ground ? 1 : 1.12;
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(player.x - 18, player.y - 40 * squash, 36, 40 * squash, 14); g.fill();
  g.fillStyle = '#20224d'; g.beginPath(); g.roundRect(player.x - 12 + Math.sign(player.vx) * 4, player.y - 32 * squash, 24, 14, 7); g.fill();
  g.restore();
  g.fillStyle = '#fff'; g.font = '600 20px system-ui'; g.textAlign = 'left'; g.fillText(score.size + ' of ' + coins.length + ' coins', 24, 38);
  if (level === 'play') return;
  g.textAlign = 'center'; g.font = '700 44px system-ui';
  g.fillText({ start: 'Moon hopper', lost: 'Oh no!', won: 'You made it!' }[level], 480, 210);
  g.font = '500 20px system-ui'; g.fillText(level === 'start' ? 'Press Space to play' : 'Space: again', 480, 250);
}
function frame(at) {
  const dt = Math.min(0.033, (at - last) / 1000 || 0);
  last = at;
  if (level === 'play') move(dt);
  draw(at);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__cairvio = {
  feel,
  state: () => ({ screen: level, coins: score.size, timesLost: lost, player: { x: Math.round(player.x), height: Math.round(GROUND - player.y), speed: Math.round(player.vx) } }),
  actions: [{ name: 'Go to the wide gap', run: () => { level = 'play'; begin(1360); } }, { name: 'Go to the end', run: () => { level = 'play'; begin(2140); } }],
};
`;
const SERVER = `import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const kinds = { '/': 'text/html', '/game.js': 'text/javascript', '/feel.json': 'application/json' };
createServer(async (q, a) => {
  const path = new URL(q.url, 'http://x').pathname;
  if (!kinds[path]) { a.writeHead(404); a.end(); return; }
  a.writeHead(200, { 'content-type': kinds[path] + '; charset=utf-8', 'cache-control': 'no-store' });
  a.end(await readFile(new URL(path === '/' ? 'index.html' : '.' + path, import.meta.url)));
}).listen(Number(process.env.PORT) || 0, '127.0.0.1', function () { console.log('http://127.0.0.1:' + this.address().port + '/'); });
`;

export function practiceGame(path: string): string {
  if (existsSync(join(path, 'game.js'))) return path;
  mkdirSync(path, { recursive: true });
  const files = { 'package.json': `${JSON.stringify({ name: 'moon-hopper', private: true, type: 'module', scripts: { dev: 'node server.mjs' } }, null, 2)}\n`, 'index.html': PAGE, 'game.js': GAME, 'feel.json': `{\n${Object.entries(FEEL).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`, 'server.mjs': SERVER, 'README.md': '# Moon hopper\n\nRun and jump to the flag.\n' };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(path, name), text);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: path, windowsHide: true, stdio: 'ignore' });
  try {
    git('init', '-b', 'main'); git('config', 'user.name', 'Practice'); git('config', 'user.email', 'practice@example.invalid');
    git('add', '-A'); git('commit', '-m', 'A first game');
  } catch { /* no git here */ }
  return path;
}

/** Plays the practice game with the real hands. Only what it says was thought up before. */
export const practicePlaytester = (pace = 700): Playtester => async ({ hands, stop, doing, found }) => {
  const think = () => new Promise((r) => setTimeout(r, pace));
  const go = async (what: string, run: () => Promise<{ at: number }>) => { stop.signal.throwIfAborted(); doing(what); await think(); return run(); };
  const hold = (keys: string[], ms: number) => ({ keys, ms });
  await go('Looking at the first screen', () => hands.play([], 1));
  const first = await go('Trying the keys a player would try', () => hands.play([hold(['Space'], 60), hold(['ArrowRight'], 700), hold([], 300), hold(['ArrowLeft'], 300)], 3));
  found({ kind: 'unclear', say: 'The first screen says to press Space, but not how to walk or jump.', tip: 'Show the arrow keys under “Press Space to play”.', at: Math.max(0, first.at - 1300) });
  await go('Running over the first gap', () => hands.play([hold(['ArrowRight'], 1600), hold(['ArrowRight', 'Space'], 200), hold(['ArrowRight'], 700)], 3));
  for (const [i, words] of ['Trying the wide gap', 'Trying it again, a bit later', 'Once more, from the very edge'].entries()) {
    await go(words, () => hands.jump('Go to the wide gap'));
    const saw = await hands.play([hold(['ArrowRight'], [400, 560, 640][i]!), hold(['ArrowRight', 'Space'], 200), hold(['ArrowRight'], 900)], 3);
    if (i === 2) found({ kind: 'hard', say: 'The second gap only just fits one jump. I fell in three times, also when I jumped near the edge.', tip: 'Make the gap a little smaller, or let a jump still count just after the edge.', at: Math.max(0, saw.at - 420) });
  }
  const wrong = await go('Pressing keys the game doesn’t name', () => hands.play([hold(['Space'], 60), hold(['M'], 120), hold(['ArrowRight', 'ArrowLeft'], 400)], 2));
  found({ kind: 'broken', say: 'Pressing M gives an error, and nothing happens on the screen.', tip: 'Leave that key out until there is music.', at: Math.max(0, wrong.at - 450) });
  return 'Running and jumping feels light and clear, and you see at once why you lost. I would first make the second gap a little kinder, because that is where a new player stops.';
};
