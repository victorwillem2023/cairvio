import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { BRIEF_FILE } from './brief';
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

/** The practice agent says what new work is for, before it begins. */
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
