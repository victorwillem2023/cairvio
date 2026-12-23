import { expect, it } from 'vitest';
import { qrOf } from '../src/engine/qr';

it('draws an address as squares a camera can read: whole, with white around it', () => {
  const [size, d] = qrOf(`http://192.168.129.114:54321/__cairvio/in/${'a'.repeat(43)}`).split('|') as [string, string];
  const n = Number(size), dark = new Set<string>();
  for (const [, x, y, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < Number(w); i++) dark.add(`${Number(x) + i},${y}`);
  expect((n - 8 - 17) % 4).toBe(0); // a size that exists
  const corner = (x: number, y: number) => Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, c) => (dark.has(`${x + c},${y + r}`) ? '#' : '.')).join(''));
  const eye = ['#######', '#.....#', '#.###.#', '#.###.#', '#.###.#', '#.....#', '#######'];
  for (const [x, y] of [[4, 4], [n - 11, 4], [4, n - 11]] as const) expect(corner(x, y)).toEqual(eye);
  for (const at of dark) for (const v of at.split(',')) { expect(Number(v)).toBeGreaterThanOrEqual(4); expect(Number(v)).toBeLessThan(n - 4); }
});
