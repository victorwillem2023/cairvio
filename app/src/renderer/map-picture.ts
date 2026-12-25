import { pathOf, type Lying } from '../shared/ink';

const PAD = 60, LONGEST = 1000;
/** A piece of the map as the person sees it: the cards by name, and what was drawn there. It goes to whoever answers on that spot. */
export function mapPicture(line: { x: number; y: number }[], cards: (Lying & { name: string })[]): string {
  const xs = line.map((p) => p.x), ys = line.map((p) => p.y), left = Math.min(...xs) - PAD, top = Math.min(...ys) - PAD, wide = Math.max(...xs) + PAD - left, tall = Math.max(...ys) + PAD - top;
  const k = Math.min(2.5, LONGEST / Math.max(wide, tall)), canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = Math.round(wide * k); canvas.height = Math.round(tall * k);
  c.scale(k, k); c.translate(-left, -top);
  c.fillStyle = '#0e0e10'; c.fillRect(left, top, wide, tall);
  for (const card of cards) {
    c.fillStyle = '#26262c'; c.fillRect(card.x, card.y, card.wide, card.tall);
    c.fillStyle = '#f2f2f4'; c.font = '600 14px sans-serif'; c.fillText(card.name, card.x + 12, card.y + card.tall / 2 + 5, card.wide - 24);
  }
  c.strokeStyle = '#e5ae52'; c.lineWidth = 4; c.lineCap = c.lineJoin = 'round';
  c.stroke(new Path2D(pathOf(line)));
  return canvas.toDataURL('image/jpeg', 0.85);
}
