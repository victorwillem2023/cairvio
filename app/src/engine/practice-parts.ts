import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { keepPart, shelfOf } from '../../../src/parts.mjs';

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

/** A shelf to practise with. The real one is never touched. */
export function practiceShelf(home: string) {
  if (shelfOf(home).length) return;
  const making = join(home, 'practice-parts');
  for (const name of ['menu', 'message'] as const) { lay(making, name); keepPart(home, join(making, name)); }
  rmSync(making, { recursive: true, force: true });
}
/** What the practice agent lays ready. */
export const layPracticePart = (folder: string) => lay(folder, 'route-card');
