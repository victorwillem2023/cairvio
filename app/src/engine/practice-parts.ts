import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { keepPart, shelfOf } from '../../../src/parts.mjs';
import { practiceEffects } from './practice-effects';

const page = (css: string, body: string) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:14px system-ui;background:#f3f4f1;color:#20241f}${css}</style>${body}`;
const PARTS = {
  menu: { title: 'Menu', description: 'A list that opens under a button, for the mouse and the keyboard.', from: 'Trail Planner', file: 'Menu.tsx', text: 'export const Menu = () => null;\n',
    show: page('div{width:170px;padding:6px;background:#fff;border-radius:12px;box-shadow:0 8px 28px #0002}p{margin:0;padding:9px 12px;border-radius:8px}p:nth-child(2){background:#e7ebe3}', '<div><p>Newest first<p>Shortest first<p>Quietest first</div>') },
  message: { title: 'Message with undo', description: 'Says what just happened, with one press to take it back.', from: 'Trail Planner', file: 'Message.tsx', text: 'export const Message = () => null;\n',
    show: page('div{padding:12px 16px;border-radius:12px;background:#20241f;color:#fff}b{margin-left:18px;color:#ffd84d}', '<div>Loop removed <b>Undo</b></div>') },
  'route-card': { title: 'Route card', description: 'One route with its length, its climb and how quiet it is.', from: 'Practice', file: 'RouteCard.tsx', text: 'export const RouteCard = () => null;\n',
    show: page('div{width:190px;padding:14px;background:#fff;border-radius:14px;box-shadow:0 2px 10px #0001}i{display:block;height:58px;margin-bottom:10px;border-radius:9px;background:linear-gradient(140deg,#cfe0c3,#8db580)}span{color:#666}', '<div><i></i><b>Along the canal</b><br><span>12 km, very quiet</span></div>') },
};
function lay(folder: string, name: keyof typeof PARTS) {
  const { title, description, from, file, text, show } = PARTS[name], at = join(folder, name);
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, file), text);
  writeFileSync(join(at, 'example.html'), show);
  writeFileSync(join(at, 'part.json'), JSON.stringify({ name, title, description, version: '1.0.0', license: 'MIT', from, files: [{ path: file }], look: { ink: '#20241f' } }));
}

const HOW = `# Island maker

One number makes a whole island, and the same number always makes the same one.

1. The shape comes first: noise that gets lower towards the edge.
2. Then each kind of land takes the places it wants, from low to high.
3. What stands on it comes last, so nothing ends up in the sea.

## Add a kind of land
Make a file in your own game that says where it grows and how it looks, and hand it to the maker. The maker itself stays as it is.

## Is it right?
- The same number gives the same island.
- Nothing stands in the water.`;
const land = page('svg{width:260px}', '<svg viewBox="0 0 260 130"><rect width="260" height="130" rx="12" fill="#8fc7d6"/><path d="M40 92Q50 48 104 42T206 58Q236 84 196 104T78 110T40 92" fill="#ecd9a0"/><path d="M62 88Q72 56 112 52T192 64Q212 82 184 94T88 100T62 88" fill="#93b86f"/><path d="M112 78l22-34 24 36z" fill="#7d7f86"/><path d="M127 55l7-11 8 12z" fill="#fff"/><g fill="#44713f"><circle cx="86" cy="80" r="7"/><circle cx="98" cy="87" r="6"/><circle cx="178" cy="80" r="7"/></g></svg>');
/** The same for a whole system. */
export function layPracticeSystem(folder: string) {
  const at = join(folder, 'island-maker');
  mkdirSync(at, { recursive: true });
  for (const [file, text] of [['HOW.md', HOW], ['island.ts', 'export const island = () => null;\n'], ['snow.ts', 'export const snow = { from: 0.9 };\n'], ['example.html', land]] as const) writeFileSync(join(at, file), text);
  writeFileSync(join(at, 'part.json'), JSON.stringify({
    name: 'island-maker', title: 'Island maker', description: 'Makes a new island from one number, with land, hills and trees.', version: '1.0.0', license: 'MIT', from: 'Practice', files: ['HOW.md', 'island.ts', 'snow.ts'].map((path) => ({ path })),
    system: { guide: 'HOW.md', madeFor: 'TypeScript, in any game', slots: [{ title: 'Kinds of land', adds: 'Snow, swamp or anything else that grows somewhere.', example: 'snow.ts' }, { title: 'Things on it', adds: 'Trees, houses or ruins, with where they may stand.' }] },
  }));
}

/** A shelf to practise with. The real one is never touched. */
export function practiceShelf(home: string) {
  if (shelfOf(home).length) return;
  const making = join(home, 'practice-parts');
  for (const name of ['menu', 'message'] as const) { lay(making, name); keepPart(home, join(making, name)); }
  rmSync(making, { recursive: true, force: true });
  practiceEffects(home);
}
/** What the practice agent lays ready. */
export const layPracticePart = (folder: string) => lay(folder, 'route-card');
