import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// A list shows how each of its steps stands with a class such as "stuck". A style for that word alone, meant for one page, moves the lists of all others.
test('no style is for the word of a state alone', () => {
  const dir = new URL('../src/renderer/', import.meta.url), alone = /(?:^|[},]\s*)\.(done|busy|stuck|open|later|past)(?=[\s.:,{])/gm;
  const found = readdirSync(dir).filter((f) => f.endsWith('.css')).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[^]*?\*\//g, '').matchAll(alone)].map((m) => `${f}: .${m[1]}`));
  expect(found).toEqual([]);
});
