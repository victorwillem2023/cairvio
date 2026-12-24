import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** A window for practice. It runs a real file of the project, and shows what that gives by name. */
export function practicePane(folder: string, project: string, what: string, files: string[] = []) {
  const file = [...files, 'src/core/geo.ts', 'src/web/list.ts', 'src/loops.ts'].find((f) => /\.[jt]s$/.test(f) && existsSync(join(project, f)));
  if (!file) return;
  const to = join(folder, 'practice');
  mkdirSync(to, { recursive: true });
  writeFileSync(join(to, 'window.json'), JSON.stringify({ title: what.slice(0, 40), does: 'What this part gives to the rest of the app, by name.' }));
  writeFileSync(join(to, 'look.ts'), `import * as part from ${JSON.stringify(`part/${file}`)};
export const view = { x: 0, y: 0, width: 600, height: 320 };
export const controls = [{ id: 'size', label: 'Size of the letters', kind: 'slider', min: 16, max: 48, step: 4 }];
export const examples = [{ name: 'All it gives', state: { size: 32 } }];
export const run = (_: unknown, s: { size: number }) => ({ shapes: Object.keys(part).map((text, i) => ({ text, at: [300, 60 + i * 60], size: s.size })), facts: { Names: Object.keys(part).length } });
`);
}
