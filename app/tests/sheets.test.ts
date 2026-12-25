import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const at = (f: string) => new URL(`../src/renderer/${f}`, import.meta.url);
const listed = [...readFileSync(at('sheets.ts'), 'utf8').matchAll(/^import '\.\/([\w-]+\.css)';$/gm)].map((m) => m[1]);
/** The bar over a game is a window of its own, and the moves of a figure load beside a big drawing. */
const APART = ['bar.css', 'moves.css'];

it('loads every stylesheet at the start, so a screen that opens later changes nothing on the others', () => {
  expect(readdirSync(at('')).filter((f) => f.endsWith('.css') && !APART.includes(f)).sort()).toEqual([...listed].sort());
  expect(listed.at(-1)).toBe('styles.css');
});
