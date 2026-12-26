import { MOST_PARTS, onDark, type Part } from './colours';

// A line that somebody makes point by point: what of it is there already, how it runs smoothly, and which part of it is what.

/** In a box of 100 by 100. */
export interface Drawing { line: number[]; parts?: Part[] }
/** What was written so far. The last word can still be half a number, so it waits for what comes behind it. A part stands in front of its points: “[roof #c0392b] 10,40 50,5”. */
export function drawnIn(text: string, whole = false, /** Each part is a stroke of its own. */ lifts = true): Drawing {
  const all = whole ? text : text.slice(0, Math.max(0, text.search(/\S*$/))), line: number[] = [], parts: Part[] = [];
  for (const m of all.matchAll(/\[([^\][]{1,60})\]|(?<![\d.,-])(\d{1,3}(?:\.\d+)?),(\d{1,3}(?:\.\d+)?)(?![\d.,])/g)) {
    if (m[1] === undefined) { if (line.length < 600) line.push(Math.min(100, Number(m[2])), Math.min(100, Number(m[3]))); continue; }
    const hue = /#[0-9a-f]{6}\b/i.exec(m[1])?.[0], name = m[1].replace(/#\S*/g, '').trim();
    if (name && parts.length < MOST_PARTS) parts.push({ name, from: line.length / 2, ...(hue ? { hue: onDark(hue) } : {}), ...(lifts && line.length ? { up: true as const } : {}) });
  }
  const real = parts.filter((p) => p.from < line.length / 2);
  return { line, ...(real.length ? { parts: real } : {}) };
}
/** So many points a drawing keeps at most. */
const MOST = 280;
/** Runs through every point without corners, except where a point stands twice. The parts begin at the same places as before. */
export function smoothed({ line, parts }: Drawing): Drawing {
  const at = (i: number) => [line[i * 2]!, line[i * 2 + 1]!] as const, many = line.length / 2, SPLIT = Math.max(1, Math.min(5, Math.floor(MOST / Math.max(1, many)))), out: number[] = [], now: number[] = [0];
  const same = (i: number, j: number) => i >= 0 && j < many && at(i)[0] === at(j)[0] && at(i)[1] === at(j)[1];
  const ups = new Set((parts ?? []).filter((p) => p.up).map((p) => p.from));
  for (let i = 0; i + 1 < many; i++) {
    // where the pencil came up nothing is drawn, and the stroke after it begins on its own point
    if (ups.has(i + 1)) { if (!out.length) out.push(...at(i)); out.push(...at(i + 1)); now[i + 1] = out.length / 2 - 1; continue; }
    if (!same(i, i + 1)) {
      const [b, c] = [at(i), at(i + 1)], a = i > 0 && !same(i - 1, i) && !ups.has(i) ? at(i - 1) : b, d = i + 2 < many && !same(i + 1, i + 2) && !ups.has(i + 2) ? at(i + 2) : c;
      if (!out.length) out.push(...b);
      for (let s = 1; s <= SPLIT; s++) {
        const t = s / SPLIT, go = (k: 0 | 1) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
        out.push(...[go(0), go(1)].map((n) => Math.round(Math.max(0, Math.min(100, n)) * 10) / 10));
      }
    }
    now[i + 1] = Math.max(0, out.length / 2 - 1);
  }
  return { line: out, ...(parts ? { parts: parts.map((p) => ({ ...p, from: now[p.from] ?? 0 })) } : {}) };
}
/** A drawing as its maker writes one, in a box of 100, with so few points that it can be read back: for drawing it anew. */
export function writtenOf(line: readonly number[], parts: readonly Part[] = [], hue?: string): string {
  const many = line.length / 2, xs = line.filter((_, i) => i % 2 === 0), ys = line.filter((_, i) => i % 2 === 1), left = Math.min(...xs), top = Math.min(...ys), by = 100 / Math.max(1, Math.max(...xs) - left, Math.max(...ys) - top);
  const cuts = parts.length ? [...(parts[0]!.from ? [{ name: 'line', from: 0 }] : []), ...parts] : [{ name: 'line', from: 0 }], each = Math.max(1, Math.ceil(many / 90));
  return cuts.map((c: { name: string; from: number; hue?: string }, i) => {
    const to = cuts[i + 1]?.from ?? many, at = Array.from({ length: to - c.from }, (_, k) => c.from + k).filter((n, k, all) => k % each === 0 || k === all.length - 1);
    return `[${c.name}${c.hue ?? hue ? ` ${c.hue ?? hue}` : ''}] ${at.map((n) => `${Math.round((line[n * 2]! - left) * by)},${Math.round((line[n * 2 + 1]! - top) * by)}`).join(' ')}`;
  }).join(' ');
}

