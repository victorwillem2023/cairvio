import { readReel, tidyReel, writeReel } from './reel';
import { readScene, writeScene } from './scene';
import { readSprite, writeSprite } from './sprite';
import type { Shape } from './types';

/** The kinds of drawing that are a file of plain data and not a page. Each reads its file, refuses what doesn't fit, and writes it back tidy. */
export const TIDY: Partial<Record<Shape, (text: string) => string>> = {
  scene: (text) => writeScene(readScene(text)),
  sprite: (text) => writeSprite(readSprite(text)),
  video: tidyReel,
  music: tidyReel,
};

/** Another state of the same drawing, without giving away a number again that a note may hang on. */
export function keepLast(shape: Shape, next: string, now: string): string {
  if (shape === 'scene') { const s = readScene(next); return writeScene({ ...s, last: Math.max(s.last, readScene(now).last) }); }
  if (shape === 'video' || shape === 'music') { const r = readReel(next); return writeReel({ ...r, last: Math.max(r.last, readReel(now).last) }); }
  if (shape !== 'sprite') return next;
  const s = readSprite(next);
  return writeSprite({ ...s, last: Math.max(s.last, readSprite(now).last) });
}
