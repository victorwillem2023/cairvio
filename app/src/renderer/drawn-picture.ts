import { pathOf, pointsOf, type Lying, type Mark } from '../shared/ink';
import type { Thought } from '../shared/storm';
import { pictureOf } from './WallCard';

const PAD = 40, LONGEST = 1100;
const load = (src: string) => new Promise<HTMLImageElement | null>((done) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => done(null); i.src = src; });
/** The words of a card, broken where the card ends. */
function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, wide: number, high: number): number {
  let row = '';
  for (const w of text.split(/\s+/)) {
    if (row && c.measureText(`${row} ${w}`).width > wide) { c.fillText(row, x, y); y += high; row = w; } else row = row ? `${row} ${w}` : w;
  }
  if (row) { c.fillText(row, x, y); y += high; }
  return y;
}
/** Thoughts as they hang on the board, with what was drawn on them, as a small jpg for whoever thinks along. */
export async function pictured(cards: Lying[], thoughts: Map<string, Thought>, marks: Mark[]): Promise<string> {
  const drawn = marks.map((m) => pointsOf(m, thoughts.get(m.on!))), all = [...cards.flatMap((k) => [{ x: k.x, y: k.y }, { x: k.x + k.wide, y: k.y + k.tall }]), ...drawn.flat()];
  const [left, top] = [Math.min(...all.map((p) => p.x)) - PAD, Math.min(...all.map((p) => p.y)) - PAD], [wide, tall] = [Math.max(...all.map((p) => p.x)) + PAD - left, Math.max(...all.map((p) => p.y)) + PAD - top];
  const k = Math.min(3, LONGEST / Math.max(wide, tall)), canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = Math.round(wide * k); canvas.height = Math.round(tall * k);
  c.scale(k, k); c.translate(-left, -top);
  c.fillStyle = '#0e0e10'; c.fillRect(left, top, wide, tall);
  for (const card of cards) {
    const t = thoughts.get(card.id)!, art = t.art ? await load(pictureOf(t.art)) : null, high = art ? card.wide * 0.625 : 0;
    c.fillStyle = '#1b1b1f'; c.fillRect(card.x, card.y, card.wide, card.tall);
    if (art) {
      // cut to the frame, as on the board
      const s = Math.max(card.wide / art.width, high / art.height), [w, h] = [card.wide / s, high / s];
      c.drawImage(art, (art.width - w) / 2, (art.height - h) / 2, w, h, card.x, card.y, card.wide, high);
    }
    c.fillStyle = '#f2f2f4'; c.font = '600 15px sans-serif';
    const y = write(c, t.text, card.x + 13, card.y + high + 26, card.wide - 26, 20);
    c.font = '13px sans-serif'; write(c, t.more ?? '', card.x + 13, y + 2, card.wide - 26, 18);
  }
  c.strokeStyle = '#e5ae52'; c.lineWidth = 4; c.lineCap = c.lineJoin = 'round';
  for (const l of drawn) c.stroke(new Path2D(pathOf(l)));
  return canvas.toDataURL('image/jpeg', 0.85);
}
