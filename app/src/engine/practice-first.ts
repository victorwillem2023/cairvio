import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { toFound, type Judge } from './quick';
import { withoutPointed } from './pointed';
import { isGameIdea } from '../shared/starting';
import type { Hands } from './practice-spike';

/** Who saves a practice project in git, so it also works where nobody set a name. */
export const PRACTICE_NAME = Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((w) => [[`GIT_${w}_NAME`, 'Practice'], [`GIT_${w}_EMAIL`, 'practice@example.invalid']]));

const SERVER = `import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const KEPT = 'data/week.json';
const START = { Mon: 'Pasta with tomato', Tue: 'Vegetable curry', Wed: '', Thu: 'Tomato soup', Fri: 'Pizza', Sat: '', Sun: 'Pancakes' };
const week = () => (existsSync(KEPT) ? JSON.parse(readFileSync(KEPT, 'utf8')) : START);
createServer((q, a) => {
  if (q.method === 'POST') {
    let said = '';
    q.on('data', (d) => { said += d; }).on('end', () => { mkdirSync('data', { recursive: true }); writeFileSync(KEPT, said); a.end('ok'); });
    return;
  }
  a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  a.end(readFileSync('src/page.html', 'utf8').replace('WEEK', JSON.stringify(week())));
}).listen(Number(process.env.PORT) || 3000, '127.0.0.1');
`;
/** `step`: how far the app has grown, from 1 to 3. */
const page = (step: number, go: string, dark: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>This week</title><style>
:root { --paper: ${dark ? '#17201c' : '#fbfbf8'}; --ink: ${dark ? '#eef4f0' : '#1d2521'}; --soft: ${dark ? '#a9bab1' : '#5d6963'}; --line: ${dark ? '#2d3a34' : '#e3e6e0'}; --panel: ${dark ? '#22302a' : '#eef2ec'}; --go: ${go}; }
* { box-sizing: border-box; } body { margin: 0; background: var(--paper); color: var(--ink); font: 17px/1.45 'Trebuchet MS', 'Segoe UI', sans-serif; } main { max-width: 860px; margin: 0 auto; padding: 36px 24px; display: grid; gap: 26px; }
h1 { margin: 0; font: 700 38px Georgia, serif; } h2 { margin: 0 0 10px; font: 700 21px Georgia, serif; } ul { margin: 0; padding: 0; list-style: none; }
#week li { display: grid; grid-template-columns: 60px 1fr; align-items: center; padding: 7px 0; border-top: 1px solid var(--line); } #week b { color: var(--go); } input[type=text] { width: 100%; padding: 8px 10px; border: 1px solid transparent; border-radius: 8px; background: none; color: inherit; font: inherit; } input[type=text]:hover, input[type=text]:focus { border-color: var(--line); background: var(--panel); } input::placeholder { color: var(--soft); }
#list { padding: 18px 20px; border-radius: 14px; background: var(--panel); } #list label { display: flex; gap: 10px; padding: 4px 0; } #list input { accent-color: var(--go); } p { margin: 0; color: var(--soft); }
</style></head><body><main><h1>This week</h1>${step > 1 ? '<ul id="week"></ul>' : '<p>Your week comes here.</p>'}${step > 2 ? '<section id="list"><h2>Shopping list</h2><ul></ul></section>' : ''}</main><script>
const week = WEEK, NEEDS = { 'Pasta with tomato': ['Pasta', 'Tomatoes'], 'Vegetable curry': ['Rice', 'Peas'], 'Tomato soup': ['Tomatoes', 'Bread'], Pizza: ['Flour', 'Cheese'], Pancakes: ['Eggs', 'Flour'] };
const list = document.querySelector('#list ul');
function shop() { if (!list) return; list.replaceChildren(...[...new Set(Object.values(week).flatMap((m) => NEEDS[m] ?? []))].map((x) => { const li = document.createElement('li'), l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; l.append(c, x); li.append(l); return li; })); }
document.querySelector('#week')?.append(...Object.keys(week).map((d) => { const li = document.createElement('li'), b = document.createElement('b'), i = document.createElement('input'); b.textContent = d; i.type = 'text'; i.value = week[d]; i.placeholder = 'How about tacos?'; i.setAttribute('aria-label', d); i.onchange = () => { week[d] = i.value; shop(); fetch('/', { method: 'POST', body: JSON.stringify(week) }); }; li.append(b, i); return li; }));
shop();
</script></body></html>
`;

const GAME_SERVER = `import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
createServer((_q, a) => { a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); a.end(readFileSync('src/page.html', 'utf8')); }).listen(Number(process.env.PORT) || 3000, '127.0.0.1');
`;
/** A lantern that rolls to three lamps. `stand`: it stands in for a game engine, and says so in the picture. */
const lantern = (stand: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Rolling lantern</title><style>html, body { height: 100%; margin: 0; overflow: hidden; background: #10182c; } canvas { display: block; width: 100%; height: 100%; }</style></head><body><canvas></canvas><script>
const c = document.querySelector('canvas'), x = c.getContext('2d'), held = new Set(), at = { x: .5, y: .75, vx: 0, vy: 0 }, lamps = [[.2, .3], [.5, .2], [.8, .3]].map(([x, y]) => ({ x, y, on: false }));
onkeydown = (e) => { held.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); }; onkeyup = (e) => held.delete(e.code); onblur = () => held.clear();
const glow = (gx, gy, r, colour) => { const g = x.createRadialGradient(gx, gy, 0, gx, gy, r); g.addColorStop(0, colour); g.addColorStop(1, 'transparent'); x.fillStyle = g; x.fillRect(gx - r, gy - r, 2 * r, 2 * r); };
let was = 0;
function draw(now) {
  const dt = Math.min(.05, (now - was) / 1000), w = c.width = innerWidth, h = c.height = innerHeight, r = Math.min(w, h) * .04; was = now;
  at.vx += ((held.has('ArrowRight') || held.has('KeyD')) - (held.has('ArrowLeft') || held.has('KeyA'))) * dt * 1.4; at.vy += ((held.has('ArrowDown') || held.has('KeyS')) - (held.has('ArrowUp') || held.has('KeyW'))) * dt * 1.4;
  for (const k of ['x', 'y']) { at['v' + k] *= .985; at[k] += at['v' + k] * dt; if (at[k] < .05 || at[k] > .95) { at[k] = Math.max(.05, Math.min(.95, at[k])); at['v' + k] *= -.5; } }
  for (const l of lamps) { if (Math.hypot(l.x - at.x, l.y - at.y) < .09) l.on = true; if (l.on) glow(l.x * w, l.y * h, r * 6, '#ffb347aa'); x.fillStyle = l.on ? '#ffd27a' : '#46557c'; x.beginPath(); x.arc(l.x * w, l.y * h, r * .7, 0, 7); x.fill(); }
  glow(at.x * w, at.y * h, r * 7, '#ffd98a99'); x.fillStyle = '#ffe7b0'; x.beginPath(); x.arc(at.x * w, at.y * h, r, 0, 7); x.fill();
  x.fillStyle = '#e6ecff'; x.font = '15px sans-serif'; x.fillText(lamps.filter((l) => l.on).length + ' of 3 lamps', 16, 28);${stand ? ` x.fillText('Practice: this stands in for Godot', 16, h - 16);` : ''}
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
</script></body></html>
`;

const turns = new Map<string, { dark: boolean; go: string }>();
/** The folder of a first version that belongs to a practice project: nothing is written in any other. */
const isVersion = (folder: string) => /-live-\w+$/.test(basename(folder)) && existsSync(join(folder, 'cairvio.json')) && existsSync(join(folder, '.git'));

/** The practice agent makes a small dinner app that really runs. Null when this is another kind of talk. */
export function firstTurn(id: string, text: string, folder: string, { talk, use }: Pick<Hands, 'talk' | 'use'>): AsyncGenerator<SDKMessage> | null {
  const known = turns.get(id), asked = withoutPointed(text);
  if (!known && !isVersion(folder)) return null;
  const write = (path: string, body: string) => { const at = join(folder, path); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, body); return use('Write', { file_path: path, content: body.slice(0, 400) }); };
  return (async function* () {
    if (!known) {
      const now = { dark: /dark|night/i.test(asked), go: /\n\n/.test(withoutPointed(text).trim()) ? '#a8481f' : '#2f7d5b' };
      turns.set(id, now);
      if (isGameIdea(asked)) {
        const stand = /now in Godot/.test(asked);
        yield* talk(stand ? 'In practice nothing is made in Godot, so I make something that stands in for it.' : 'I start with a lantern that rolls, and then add the lamps.');
        yield* write('server.js', GAME_SERVER);
        yield* write('src/page.html', lantern(stand));
        yield* write('package.json', '{\n  "name": "rolling-lantern",\n  "private": true,\n  "type": "module",\n  "scripts": { "dev": "node --watch server.js" }\n}\n');
        yield* talk('Your first version is there. Roll with the arrow keys.\n\nYou didn’t say, so I chose:\n- It is night\n- There are three lamps');
        return;
      }
      yield* talk('I start with a small screen that runs, and then add to it.');
      yield* write('server.js', SERVER);
      yield* write('.gitignore', 'node_modules/\ndata/\n.env\n');
      yield* write('src/page.html', page(1, now.go, now.dark));
      yield* write('package.json', '{\n  "name": "dinner-plan",\n  "private": true,\n  "type": "module",\n  "scripts": { "dev": "node --watch server.js" }\n}\n');
      yield* write('src/page.html', page(2, now.go, now.dark));
      yield* use('Bash', { command: 'node --check server.js', description: 'See whether it still runs' });
      yield* write('src/page.html', page(3, now.go, now.dark));
      yield* talk('Your first version is there. Try it here on the right.\n\nYou didn’t say, so I chose:\n- Dinners are kept on this computer\n- The week starts on Monday\n- An empty day gets an idea for a dinner');
      return;
    }
    if (/dark|light|night/i.test(asked)) {
      known.dark = !/light/i.test(asked);
      yield* write('src/page.html', page(3, known.go, known.dark));
      yield* talk(`It is ${known.dark ? 'dark' : 'light'} now.`);
    } else if (/\b(?:like|love|nice|good)\b/i.test(asked)) yield* talk('Good to know. That stays as it is.');
    else yield* talk('In practice I can only make it dark or light. A real agent would change this now.');
  })();
}

/** What there is to know about the practice version, read from what the person really said. */
export const practiceVersion = (pace = 2600): Judge => async (_folder, { said }) => {
  await new Promise((r) => setTimeout(r, pace));
  const all = said.join('\n\n'), quote = (of: RegExp) => of.exec(all)?.[0] ?? '';
  const point = (kind: string, say: string, more: Record<string, string> = {}) => ({ kind, say, quote: '', why: '', fix: '', size: 'Medium', ...more });
  return toFound({ base: 'good', because: 'Two weak spots, and each can be repaired by itself while the app keeps working.', points: [
    point('said', 'You plan a dinner for each day of the week', { quote: quote(/dinners?[^.\n]*week/i) }),
    point('said', 'There is a shopping list', { quote: quote(/shopping list/i) }),
    point('said', 'The app is dark', { quote: quote(/[^.\n]*\bdark\b[^.\n]*/i) }),
    point('liked', 'The list fills itself from the dinners', { quote: quote(/[^.\n]*\b(?:like|love)\b[^.\n]*/i) }),
    point('extra', 'An empty day gets an idea for a dinner'), point('extra', 'You can tick off what you bought'),
    point('weak', 'Dinners are only kept on this computer', { why: 'Someone else at home can’t see the week.', fix: 'Keep the week where everyone sees it' }),
    point('weak', 'The week and the shopping list are in one piece', { why: 'A change in one can break the other, and nothing tests them yet.', fix: 'Take the week and the list apart', size: 'Small' }),
    point('next', 'You type a new dish, and what it needs goes on the list.', { fix: 'Add your own dishes', size: 'Small' }),
  ] }, said);
};
