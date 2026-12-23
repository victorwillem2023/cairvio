import { readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';

/** Everything the program loads at its start, by its imports. */
function loaded(from: string, seen = new Set<string>()): Set<string> {
  if (seen.has(from)) return seen;
  seen.add(from);
  for (const m of readFileSync(from, 'utf8').matchAll(/\bfrom '(\.[^']+)'|^import '(\.[^']+)'/gm)) {
    const to = join(dirname(from), (m[1] ?? m[2])!);
    const file = [to, `${to}.ts`].find((f) => statSync(f, { throwIfNoEntry: false })?.isFile());
    if (file) loaded(file, seen);
  }
  return seen;
}

it('builds into a program that starts: no code of the kit in it looks for a file beside itself', () => {
  const app = join(import.meta.dirname, '..');
  const all = [...loaded(join(app, 'src/main/index.ts'))];
  expect(all.length).toBeGreaterThan(80);
  expect(all.filter((f) => !f.startsWith(app) && /import\.meta\.(?:url|dirname|filename)|__dirname/.test(readFileSync(f, 'utf8')))).toEqual([]);
});
