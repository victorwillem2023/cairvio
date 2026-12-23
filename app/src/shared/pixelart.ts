import { coloursOf } from './like';

/** What a picture of pixel art is made of: how large one of its pixels is here, its real size, and its own colours, most of it first. */
export interface PixelArt { one: number; size: [number, number]; colours: string[] }
const MOST_COLOURS = 48, MOST_SIDE = 320;

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
/** Null for a photo or a smooth picture. `pixels`: red, green, blue and how solid, one after the other. Pixel art that was made larger is seen through. */
export function pixelArt(pixels: ArrayLike<number>, wide: number, high: number): PixelArt | null {
  const at = (x: number, y: number) => { const i = (y * wide + x) * 4; return pixels[i + 3]! < 128 ? -1 : (pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!; };
  const count = new Map<number, number>();
  let one = gcd(wide, high);
  for (let y = 0; y < high; y++) {
    for (let x = 0; x < wide; x++) {
      const c = at(x, y);
      if (c >= 0) { count.set(c, (count.get(c) ?? 0) + 1); if (count.size > MOST_COLOURS) return null; }
      // every edge between two colours lies on the raster of the pixels
      if (x > 0 && at(x - 1, y) !== c) one = gcd(one, x);
      if (y > 0 && at(x, y - 1) !== c) one = gcd(one, y);
    }
  }
  if (!count.size || Math.max(wide, high) / one > MOST_SIDE) return null;
  return { one, size: [wide / one, high / one], colours: [...count].sort(([, a], [, b]) => b - a).map(([c]) => `#${c.toString(16).padStart(6, '0')}`) };
}
/** The same in words, for the agent. */
export const saidOf = (art: PixelArt | null, pixels: ArrayLike<number>): string => (art
  ? `pixel art of ${art.size[0]} by ${art.size[1]} pixels, all its pictures together; its own ${art.colours.length} colours, most of it first: ${art.colours.slice(0, 24).join(', ')}`
  : `not pixel art; most of it first, the colours ${coloursOf(pixels, 8).join(', ')}`);
