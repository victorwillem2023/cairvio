import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { BECOMES_FILE } from './becomes';
import { BRIEF_FILE } from './brief';
import { DECIDED_FILE } from './decided';
import { CARDS_FILE } from './chatcards';
import { WANTED_FILE } from './wanted';

const POSTER = { make: 'kind', name: 'Route poster', why: 'You wanted Bruges on the wall of the club, and a post was too small to print.', gives: 'A poster of one route, to print on A4.', holds: ['Map', 'Distance', 'Start point'], size: [1240, 1754] };
const CLOSED = { make: 'plugin', name: 'Closed paths', why: 'I looked up closed paths by hand in three cities.', gives: 'Your agents know which paths are closed today.', holds: ['Paths per city', 'Until when'] };

/** The practice agent suggests a kind of drawing after the first commit, and a plugin after the push. */
export function suggestInPractice(options: Options, what: 'poster' | 'closed') {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  const file = join(folder, WANTED_FILE);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(what === 'poster' ? POSTER : CLOSED));
}

const TRIP = { title: 'Plan a trip of several days', show: [{ text: 'You pick a few routes, and each day starts where the last one stopped.' }, { points: ['See the whole trip on one map', 'Move a route to another day'] }], button: 'board', kind: 'feature' };

/** The practice agent hears about a bigger idea in the middle of a card. */
export function offerInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, CARDS_FILE), JSON.stringify([TRIP]));
}

const LATER = [
  [/save (?:a|my) route/i, { title: 'Save a route for later', show: [{ text: 'You keep a route you like, and find it back in a list.' }], button: 'board', kind: 'feature', asked: true, on: 'this' }],
  [/share (?:a|my) list/i, { title: 'Share your list of routes', show: [{ text: 'A friend opens your saved routes with a link.' }], button: 'board', kind: 'feature', asked: true, on: 'Save a route for later' }],
] as const;
/** The practice agent is asked for something new in the middle of a card, and gives it a card of its own. */
export function followInPractice(options: Options, text: string): boolean {
  const folder = options.additionalDirectories?.[0], card = LATER.find(([asks]) => asks.test(text))?.[1];
  if (!folder || !card) return false;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, CARDS_FILE), JSON.stringify([card]));
  return true;
}

const chunk = (kind: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(kind), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
/** A small drawing of a list, with a map in each row or without. */
const sheet = (map: boolean) => png(Buffer.from(Array.from({ length: 321 * 200 }, (_, at) => {
  // each line of a png starts with how it is packed: 0, as it is
  if (at % 321 === 0) return [0];
  const x = at % 321 - 1, y = Math.floor(at / 321), row = y % 50, on = x > 16 && x < 304 && row > 8 && row < 42;
  const [r, g, b] = !on ? [24, 24, 27] : map && x < 90 ? (Math.abs(row - 25 - 9 * Math.sin(x / 9)) < 2.5 ? [90, 200, 140] : [38, 54, 48]) : row > 16 && row < 21 && x < 230 ? [225, 225, 230] : row > 28 && row < 32 && x < 180 ? [130, 130, 140] : [38, 38, 44];
  return [r!, g!, b!];
}).flat()));
function png(lines: Buffer): Buffer {
  const head = Buffer.from([0, 0, 1, 64, 0, 0, 0, 200, 8, 2, 0, 0, 0]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(lines)), chunk('IEND', Buffer.alloc(0))]);
}
/** The practice agent lets the person choose between two ways, on a card. */
export function choiceInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'map.png'), sheet(true));
  writeFileSync(join(folder, 'words.png'), sheet(false));
  writeFileSync(join(folder, CARDS_FILE), JSON.stringify([{ title: 'How should the list look?', show: [{ text: 'Both hold the same routes.' }, { choose: 'The list', from: [{ name: 'With a small map', says: 'You see the shape of a route at once.', picture: 'map.png' }, { name: 'Only words', says: 'More routes fit on a phone.', picture: 'words.png' }], advise: 'With a small map' }, { choose: 'What stands under each name', many: true, from: ['Distance', 'Time', 'How quiet it is'] }, { choose: 'May a fresh reviewer look at it?', says: 'The other one keeps failing, so I’d use this one.', from: ['Yes', 'No'], advise: 'Yes' }, { ask: 'Anything else you miss?' }], button: 'answer' }]));
}

const PIECE = (go: string) => `export default (el: HTMLElement) => {
  el.innerHTML = '<button style="position:relative;width:240px;height:60px;border:0;border-radius:30px;background:#dfe7dc;color:#1c2b1f;font:600 16px system-ui;overflow:hidden;touch-action:none;cursor:pointer"><i style="position:absolute;inset:0 auto 0 0;width:0;background:#8fc79a"></i><b style="position:relative">Start</b></button>';
  const button = el.querySelector('button')!, fill = el.querySelector('i')!, words = el.querySelector('b')!;
  const show = (share: number) => { fill.style.width = share * 100 + '%'; if (share >= 1) words.textContent = 'You are on your way'; };
  ${go}
};`;
/** Two ways to start a walk, to try in the chat. */
export function piecesInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'hold.ts'), PIECE("let from = 0; const step = () => { if (!from) return; const share = Math.min(1, (performance.now() - from) / 1000); show(share); if (share < 1) requestAnimationFrame(step); else from = 0; }; button.onpointerdown = () => { from = performance.now(); step(); }; button.onpointerup = button.onpointerleave = () => { if (from) { from = 0; show(0); } };"));
  writeFileSync(join(folder, 'slide.ts'), PIECE("button.onpointermove = (e) => { if (e.buttons) show(Math.min(1, e.offsetX / 230)); }; button.onpointerdown = (e) => button.setPointerCapture(e.pointerId);"));
  writeFileSync(join(folder, CARDS_FILE), JSON.stringify([{ title: 'How should you start a walk?', show: [{ choose: 'The start button', from: [{ name: 'Hold it for a second', says: 'You can’t start by accident.', try: 'hold.ts' }, { name: 'Slide it to the right', says: 'It works with cold hands.', try: 'slide.ts' }], advise: 'Hold it for a second' }], button: 'answer' }]));
}

/** The practice agent says what the words become. */
export function becomesInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, BECOMES_FILE), JSON.stringify({ kind: 'plugin', why: 'You want it in all your apps, so a plugin fits best.' }));
}

const COMBO = png(Buffer.from(Array.from({ length: 321 * 200 }, (_, at) => {
  if (at % 321 === 0) return [0];
  const x = at % 321 - 1, y = Math.floor(at / 321), near = (cx: number, cy: number, r: number) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;
  const top = x < 90 ? 150 : x > 120 && x < 200 ? 130 : x > 230 ? 108 : 999, arc = (from: number, to: number, base: number) => x > from && x < to && x % 9 < 3 && Math.abs(y - (base - 34 * Math.sin(((x - from) / (to - from)) * Math.PI))) < 1.6;
  for (let i = 0; i < 5; i++) if (x > 110 + i * 21 && x < 127 + i * 21 && y > 36 && y < 43) return i < 3 ? [240, 180, 70] : [60, 62, 80];
  if (near(268, 98, 9)) return [120, 200, 255];
  if (arc(50, 160, 140) || arc(160, 262, 118)) return [240, 180, 70];
  return y >= top ? (y < top + 5 ? [92, 170, 120] : [44, 62, 66]) : near(60, 60, 12) ? [230, 226, 200] : [22, 24 + Math.floor(y / 12), 44 + Math.floor(y / 6)];
}).flat()));
/** The practice agent comes with an idea of its own for a game. */
export function gameIdeaInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'combo.png'), COMBO);
  writeFileSync(join(folder, CARDS_FILE), JSON.stringify([{ title: 'Combo meter', show: [{ picture: 'combo.png', says: '' }, { text: 'Jumps without a stop fill a meter, and a full one gives you a short burst of speed.' }], why: 'Your levels are already short and fast, but nothing rewards a run without a stop yet.', lives: 'shelf', button: 'board' }]));
}

/** The practice agent says what new work is for, before it begins. */
export function decidedInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, DECIDED_FILE), JSON.stringify([{ about: 'Order of the five routes', chose: 'Quietest first', instead: ['Shortest first'], why: 'You asked for quiet loops.' }, { about: 'Name of the button', chose: 'Show all five', instead: ['More routes', 'See the rest'] }, { about: 'Old test routes', chose: 'Deleted all 40', instead: ['Keep them'], why: 'Nothing used them.' }]));
}
export function briefInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, BRIEF_FILE), JSON.stringify({ for: 'Walkers who want to compare a few loops before they leave.', good: 'You see at a glance which loop is the quietest, and how long it takes.', not: 'A page full of numbers, or a second map.' }));
}

const WAY = 'M250 760C150 420 520 250 700 420S1010 560 980 860 690 1110 480 1020 290 930 250 760';
const poster = (body: string, css: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Route poster</title><style>
:root { --paper: #f6f4ec; --ink: #1d2a22; --soft: #5d6b62; --go: #1f7a4d; --water: #a9cfe0; --wood: #cfe0c4; }
:root[data-theme='dark'] { --paper: #131a16; --ink: #eef3ee; --soft: #a3b1a8; --go: #4fb07c; --water: #25404c; --wood: #22352a; }
* { box-sizing: border-box; margin: 0; } body { position: relative; width: 1240px; height: 1754px; overflow: hidden; background: var(--paper); color: var(--ink); font: 34px/1.35 system-ui, sans-serif; }
h1 { font-size: 150px; line-height: .95; letter-spacing: -.03em; } svg { display: block; } .soft { color: var(--soft); } .water { stroke: var(--water); fill: none; stroke-width: 70; } .wood { fill: var(--wood); } .way { stroke: var(--go); fill: none; stroke-width: 16; stroke-linecap: round; }
${css}
</style></head><body>${body}</body></html>`;
const map = `<svg data-part="Map" viewBox="0 0 1240 1240" width="1240" height="1240"><circle class="wood" cx="300" cy="340" r="230"/><circle class="wood" cx="1010" cy="1000" r="190"/><path class="water" d="M-60 1080C300 900 420 1180 720 820S1020 260 1320 300"/><path class="way" d="${WAY}"/><circle cx="250" cy="760" r="26" fill="var(--ink)"/></svg>`;
export const POSTERS = [
  { name: 'The map leads', idea: 'You see the loop from across the room.', html: poster(`${map}<h1 data-part="Title">Forest loop</h1><p data-part="Distance">12.4 km</p><p class="soft" data-part="Start point">Starts at the station of Bruges</p>`, 'h1 { position: absolute; left: 90px; bottom: 270px; } p { position: absolute; left: 96px; bottom: 175px; font-size: 62px; font-weight: 600; } .soft { bottom: 100px; font-size: 38px; font-weight: 400; }') },
  { name: 'One big number', idea: 'The distance is what people decide on.', html: poster(`<p class="big" data-part="Distance">12.4</p><p class="km">km through the woods of Bruges</p>${map}<p class="soft" data-part="Start point">Starts at the station</p>`, '.big { padding: 60px 80px 0; font-size: 460px; font-weight: 700; line-height: .9; letter-spacing: -.05em; color: var(--go); } .km { padding: 0 92px; font-size: 54px; } svg { width: 1000px; height: 1000px; margin: 20px auto 0; } .soft { padding: 0 92px; }') },
  { name: 'Like a signpost', idea: 'It hangs well next to a road sign.', html: poster(`<header data-part="Title"><h1>Forest loop</h1><p data-part="Distance">12.4 km, 1 h 08</p></header>${map}<p class="soft" data-part="Start point">Starts at the station of Bruges</p>`, 'header { padding: 90px; background: var(--go); color: var(--paper); } header p { margin-top: 24px; font-size: 62px; } svg { margin-top: -20px; } .soft { position: absolute; left: 92px; bottom: 70px; }') },
];

const BOAT = (help: string, steer: string) => `export default (el: HTMLElement) => {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, W = 320, H = 240;
  c.width = W; c.height = H; c.style.cssText = 'width:100%;max-width:calc((100vh - 24px)*4/3);display:block;aspect-ratio:4/3;touch-action:none;border-radius:8px;cursor:pointer';
  el.replaceChildren(c);
  const keys = new Set<string>(); let held = false, px = W / 2, py = 0, on = false, x = W / 2, turn = 0, far = 0, says = ${JSON.stringify(help)}, then = 0, pull = 0;
  const rocks = Array.from({ length: 9 }, (_, i) => [50 + ((i * 97) % 220), -i * 130 - 60] as const);
  const start = () => { x = W / 2; turn = 0; far = 0; pull = 0; on = true; then = performance.now(); requestAnimationFrame(step); };
  const draw = () => {
    g.fillStyle = '#16303c'; g.fillRect(0, 0, W, H); g.fillStyle = '#1d3d4b'; for (let i = 0; i < 8; i++) g.fillRect((i * 83) % W, (i * 41 + far) % H, 26, 2);
    g.fillStyle = '#5b6470'; for (const [rx, ry] of rocks) { g.beginPath(); g.arc(rx, ry + far, 18, 0, 7); g.fill(); }
    g.save(); g.translate(x, 195); g.rotate(turn * 0.5); g.fillStyle = '#c98f4e'; g.beginPath(); g.moveTo(0, -18); g.quadraticCurveTo(12, 0, 7, 16); g.lineTo(-7, 16); g.quadraticCurveTo(-12, 0, 0, -18); g.fill(); g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(0, -6, 4, 0, 7); g.fill(); g.restore();
    if (!on) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 92, W, 56); g.fillStyle = '#fff'; g.font = '15px system-ui'; g.textAlign = 'center'; g.fillText(says, W / 2, 125); }
  };
  const step = (t: number) => {
    if (!on) return; const s = Math.min(0.05, (t - then) / 1000); then = t;
    ${steer}
    turn = Math.max(-1, Math.min(1, turn)); x = Math.max(12, Math.min(W - 12, x + turn * 150 * s)); far += 70 * s;
    if (rocks.some(([rx, ry]) => Math.hypot(rx - x, ry + far - 195) < 27)) { on = false; says = 'A rock! Press to try again'; } else if (far > 1500) { on = false; says = 'You are home. Press to go again'; }
    draw(); requestAnimationFrame(step);
  };
  const at = (e: PointerEvent) => { const r = c.getBoundingClientRect(); px = (e.clientX - r.left) * W / r.width; };
  c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); at(e); held = true; py = px; if (!on) start(); };
  c.onpointermove = at; c.onpointerup = c.onpointercancel = () => { held = false; };
  window.onkeydown = (e) => { keys.add(e.key); if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); if (!on && !e.repeat && (e.key.startsWith('Arrow') || e.key === ' ')) start(); }; window.onkeyup = (e) => keys.delete(e.key);
  draw();
};`;
/** One idea in three ways: a boat to steer, that can be won and lost. */
export function waysInPractice(options: Options) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  const side = "(keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)";
  writeFileSync(join(folder, 'rudder.ts'), BOAT('Hold the left or right side', `turn += ((${side} || (held ? Math.sign(px - W / 2) : 0)) * 1.1 - turn) * 3 * s;`));
  writeFileSync(join(folder, 'rope.ts'), BOAT('Pull sideways, then let go', `const k = ${side}; if (held || k) pull = k || (px - py) / 60; else if (pull) { turn = pull * 1.4; pull = 0; } turn *= 1 - 0.9 * s;`));
  writeFileSync(join(folder, 'wind.ts'), BOAT('Hold to catch the wind', "const wind = Math.sin(far / 90); turn += ((held || keys.has(' ') ? wind : -wind * 0.25) - turn) * 2.5 * s;"));
  writeFileSync(join(folder, CARDS_FILE), JSON.stringify([{ title: 'Which boat feels right?', show: [{ choose: 'Steering', from: [{ name: 'Turn the rudder', says: 'The boat does what you say, a little late.', try: 'rudder.ts' }, { name: 'Pull and let go', says: 'One pull, and you glide.', try: 'rope.ts' }, { name: 'Catch the wind', says: 'You don’t steer. You wait for the right moment.', try: 'wind.ts' }] }, { ask: 'What would you take along from the others?' }], button: 'answer' }]));
}
