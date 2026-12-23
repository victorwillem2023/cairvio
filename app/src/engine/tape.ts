import type { FoundKind, Tape as Told, Whose } from '../shared/game';

/**
 * The last minutes of a game, to go back to: a picture every so often, the keys that were down, what the game said about itself and
 * what went wrong. It lives in memory only. Nothing of it reaches a file until the person points at a moment.
 */
export interface Down { name: string; from: number; to: number | null }
type Said = Record<string, unknown>;
const LONGEST = 3 * 60_000, HEAVIEST = 120 << 20;

export class Tape {
  frames: { at: number; jpeg: Buffer }[] = [];
  downs: Down[] = [];
  private states: { at: number; said: Said }[] = [];
  private faults: { at: number; text: string }[] = [];
  marks: { at: number; kind: FoundKind; say: string }[] = [];
  private weight = 0;
  constructor(readonly whose: Whose, private readonly longest = LONGEST, private readonly heaviest = HEAVIEST) {}

  add(at: number, jpeg: Buffer) {
    const last = this.frames.at(-1);
    if (last && at <= last.at) return;
    // a game that stands still gives the same picture again, and that needs no room
    const same = last?.jpeg.equals(jpeg);
    this.frames.push({ at, jpeg: same ? last!.jpeg : jpeg });
    if (!same) this.weight += jpeg.length;
    while (this.frames.length > 1 && (this.weight > this.heaviest || this.frames[0]!.at < at - this.longest)) {
      const first = this.frames.shift()!;
      if (first.jpeg !== this.frames[0]!.jpeg) this.weight -= first.jpeg.length;
    }
    const from = this.frames[0]!.at;
    if (this.states[0] && this.states[0].at < from - 5000) this.states = this.states.filter((s) => s.at >= from - 5000);
    if (this.downs[0] && this.downs.length > 400) this.downs = this.downs.filter((d) => (d.to ?? at) >= from - 5000);
    if (this.faults.length > 200) this.faults = this.faults.slice(-200);
  }
  key(at: number, name: string, down: boolean) {
    const open = this.downs.findLast((d) => d.name === name && d.to === null);
    if (down) { if (!open) this.downs.push({ name, from: at, to: null }); } else if (open) open.to = at;
  }
  /** The window lost the keyboard, so nobody hears a key go up anymore. */
  letGo(at: number) { for (const d of this.downs) d.to ??= at; }
  state(at: number, said: Said) { if (Object.keys(said).length) this.states.push({ at, said }); }
  fault(at: number, text: string) { this.faults.push({ at, text: text.slice(0, 1000) }); }

  /** As it is now, for the window. What is played after this doesn't change it. */
  held(): Tape {
    const copy = new Tape(this.whose, this.longest, this.heaviest);
    copy.frames = [...this.frames]; copy.downs = this.downs.map((d) => ({ ...d })); copy.states = [...this.states]; copy.faults = [...this.faults]; copy.marks = [...this.marks];
    return copy;
  }
  /** The same error every picture is one mark, where it began. */
  told(): Told {
    const from = this.frames[0]?.at ?? 0, seen = new Set<string>();
    const errors = this.faults.filter((f) => f.at >= from && !seen.has(f.text) && seen.add(f.text)).slice(0, 40).map((f) => ({ at: f.at, kind: 'error' as const, say: f.text.slice(0, 160) }));
    return { whose: this.whose, times: this.frames.map((f) => f.at), marks: [...errors, ...this.marks].sort((a, b) => a.at - b.at) };
  }

  /** What the agent gets about one moment. Times are in seconds from that moment, so -1.2 is just before it. */
  about(n: number) {
    const at = this.frames[n]?.at ?? 0, off = (x: number) => Math.round((x - at) / 100) / 10;
    const near = (x: number, before: number, after: number) => x >= at - before && x <= at + after;
    const now = this.states.findLast((s) => s.at <= at + 100), was = this.states.findLast((s) => s.at <= at - 1500);
    return {
      secondsIntoTheRecording: Math.round((at - (this.frames[0]?.at ?? 0)) / 100) / 10,
      ...(this.downs.some((d) => near(d.from, 5000, 1000)) ? { keysAndMouse: this.downs.filter((d) => near(d.from, 5000, 1000)).slice(-40).map((d) => ({ what: d.name, from: off(d.from), to: d.to === null ? 'still down' : off(d.to) })) } : {}),
      ...(now ? { whatTheGameSaidThen: now.said } : {}),
      ...(was && was !== now ? { aLittleBefore: { seconds: off(was.at), ...was.said } } : {}),
      ...(this.faults.some((f) => near(f.at, 5000, 2000)) ? { errors: this.faults.filter((f) => near(f.at, 5000, 2000)).slice(-10).map((f) => ({ at: off(f.at), text: f.text })) } : {}),
    };
  }
  /** The pictures that show how it came to this moment, each with how many seconds away it is. */
  strip(n: number, offs = [-1.6, -0.8, -0.3, 0.4]): { off: number; jpeg: Buffer }[] {
    const at = this.frames[n]?.at;
    if (at === undefined) return [];
    const out: { off: number; jpeg: Buffer }[] = [];
    for (const o of offs) {
      const f = o < 0 ? this.frames.findLast((x) => x.at <= at + o * 1000) : this.frames.find((x) => x.at >= at + o * 1000);
      if (f && f.jpeg !== this.frames[n]!.jpeg && !out.some((x) => x.jpeg === f.jpeg)) out.push({ off: Math.round((f.at - at) / 100) / 10, jpeg: f.jpeg });
    }
    return out;
  }
}

/** Draws a ring in a picture of four bytes a pixel, where the person pointed. White with a dark edge, so it shows on anything. */
export function ring(pixels: Buffer, width: number, height: number, x: number, y: number): Buffer {
  const out = Buffer.from(pixels), r = Math.max(12, Math.round(width / 28)), cx = x * width, cy = y * height;
  for (let j = Math.max(0, Math.floor(cy - r - 5)); j < Math.min(height, cy + r + 5); j++) for (let i = Math.max(0, Math.floor(cx - r - 5)); i < Math.min(width, cx + r + 5); i++) {
    const off = Math.abs(Math.hypot(i - cx, j - cy) - r);
    if (off < 4) out.fill(off < 2 ? 255 : 0, (j * width + i) * 4, (j * width + i) * 4 + 3), out[(j * width + i) * 4 + 3] = 255;
  }
  return out;
}
