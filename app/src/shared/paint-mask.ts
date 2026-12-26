import { POINT, type Stroke } from './paint';

// Where paint lies on a model: for every corner point how much of each material is there. A stroke adds to it, and all strokes together make it again from nothing.

/** So many materials a model can wear at once. One more place holds where paint ran down. */
export const MOST_MATERIALS = 7, RUN = 7, PLACES = 8;
/** One mesh of the model: where its points are and how they face, in the room, and two rows of four numbers for each point that the graphics card reads. */
export interface Surface { pos: Float32Array; nor: Float32Array; a: Uint8Array; b: Uint8Array; vals: Float32Array; dirty: boolean }
export const surfaceOf = (pos: Float32Array, nor: Float32Array): Surface => { const n = pos.length / 3; return { pos, nor, a: new Uint8Array(n * 4), b: new Uint8Array(n * 4), vals: new Float32Array(n * PLACES), dirty: false }; };

/** The points of a model in boxes, so a brush only looks at the ones near it. */
export class Masks {
  private readonly bins = new Map<number, number[]>();
  constructor(readonly surfaces: Surface[], /** The side of a box. About half a small brush. */ private readonly cell: number) {
    surfaces.forEach(({ pos }, i) => { for (let v = 0; v < pos.length / 3; v++) { const k = this.key(Math.floor(pos[v * 3]! / cell), Math.floor(pos[v * 3 + 1]! / cell), Math.floor(pos[v * 3 + 2]! / cell)); let b = this.bins.get(k); if (!b) this.bins.set(k, b = []); b.push(i, v); } });
  }
  private key(a: number, b: number, c: number) { return ((a + 4096) * 8192 + (b + 4096)) * 8192 + (c + 4096); }
  /** One touch of the brush: round, soft at its edge, and only on what faces it. */
  dab(p: readonly number[], n: readonly number[], place: number, r: number, much: number) {
    const k = Math.ceil(r / this.cell), [X, Y, Z] = p.map((v) => Math.floor(v / this.cell)) as [number, number, number];
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (let l = -k; l <= k; l++) {
      const b = this.bins.get(this.key(X + i, Y + j, Z + l));
      if (b) for (let q = 0; q < b.length; q += 2) this.touch(this.surfaces[b[q]!]!, b[q + 1]!, p, n, place, r, much);
    }
  }
  private touch(s: Surface, v: number, p: readonly number[], n: readonly number[], place: number, r: number, much: number) {
    const dx = s.pos[v * 3]! - p[0]!, dy = s.pos[v * 3 + 1]! - p[1]!, dz = s.pos[v * 3 + 2]! - p[2]!, d2 = (dx * dx + dy * dy + dz * dz) / (r * r);
    if (d2 >= 1 || s.nor[v * 3]! * n[0]! + s.nor[v * 3 + 1]! * n[1]! + s.nor[v * 3 + 2]! * n[2]! < -.1) return;
    const t = v * PLACES + place, now = Math.min(1, s.vals[t]! + (1 - d2) ** 2 * much);
    s.vals[t] = now; (place < 4 ? s.a : s.b)[v * 4 + place % 4] = Math.round(now * 255); s.dirty = true;
  }
  /** What ran down from a touch on something that stands upright. */
  private drip(p: readonly number[], n: readonly number[], r: number, much: number) {
    if (Math.abs(n[1]!) > .75) return;
    for (let k = 1; k < 7; k++) this.dab([p[0]!, p[1]! - k * r * .42, p[2]! + Math.sign(n[2]!) * k * r * .04], n, RUN, r * .62, much * .34 * (1 - k / 8));
  }
  /** A stroke, or the points of it from `from` on. `place`: where its material is kept; `runs`: it runs down. */
  lay(s: Stroke, place: number, runs: boolean, from = 0) {
    for (let i = from * POINT; i + POINT <= s.at.length; i += POINT) {
      const p = s.at.slice(i, i + 3), n = s.at.slice(i + 3, i + 6), hard = s.at[i + 6]!, r = s.size * (.6 + .4 * hard), much = .2 * hard * s.power;
      this.dab(p, n, place, r, much);
      if (runs) this.drip(p, n, r, much);
    }
  }
  clear() { for (const s of this.surfaces) { s.vals.fill(0); s.a.fill(0); s.b.fill(0); s.dirty = true; } }
}

/** The points a stroke gets when the hand moved to `to`: none when it hardly moved, and some between when it moved fast, so the stroke has no holes. */
export function pointsTo(s: Pick<Stroke, 'at' | 'size'>, to: readonly number[]): number[] {
  const e = to.map((v) => Math.round(v * 1e4) / 1e4), last = s.at.length ? s.at.slice(-POINT) : null, step = s.size * .22;
  if (!last) return e;
  const d = Math.hypot(e[0]! - last[0]!, e[1]! - last[1]!, e[2]! - last[2]!);
  if (d < step * .6) return [];
  const n = d < s.size * 10 ? Math.floor(d / step) : 0, out: number[] = [];
  for (let i = 1; i < n; i++) out.push(...e.map((v, k) => Math.round((last[k]! + (v - last[k]!) * i / n) * 1e4) / 1e4));
  return [...out, ...e];
}
