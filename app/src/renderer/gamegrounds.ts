import type { Place } from '../shared/world';
import { CELL, type Ground } from '../shared/world';

const { cairvio } = window;
type Drawn = HTMLCanvasElement;
/** So many dots of the screen all grounds together may take, so a big world still fits in the memory. */
const ROOM = 26e6, SHARP = 6, LARGEST = 16e6;

/** The pictures of a game. Each is asked once, a few at a time, and only when it is about to be seen. */
export class Pictures {
  private readonly has = new Map<string, HTMLImageElement | null>();
  private waits = new Set<string>();
  private busy = false;
  constructor(private readonly project: string, private readonly onNew: () => void) {}
  /** Undefined as long as it isn't there. */
  of(file: string | undefined): HTMLImageElement | undefined {
    if (!file) return undefined;
    const p = this.has.get(file);
    if (p === undefined && !this.has.has(file)) { this.waits.add(file); if (!this.busy) { this.busy = true; setTimeout(() => void this.next(), 30); } }
    return p ?? undefined;
  }
  async get(file: string): Promise<HTMLImageElement | null> { if (!this.has.has(file)) await this.read([file]); return this.has.get(file) ?? null; }
  private async read(files: string[]) {
    const got = await cairvio.map.pictures(this.project, files).catch((): Record<string, string> => ({}));
    await Promise.all(files.map(async (f) => { const i = new Image(); i.src = got[f] ?? ''; this.has.set(f, got[f] && await i.decode().then(() => true, () => false) ? i : null); }));
  }
  private async next() {
    const files = [...this.waits].slice(0, 40);
    this.waits = new Set([...this.waits].slice(40));
    await this.read(files); this.onNew();
    if (this.waits.size) void this.next(); else this.busy = false;
  }
}
/** The first picture of a strip: a walk or a blink lies side by side in one file. */
export function firstOf(i: HTMLImageElement): [w: number, h: number] {
  const { naturalWidth: w, naturalHeight: h } = i;
  return w > h && w % h === 0 ? [h, h] : h > w && h % w === 0 ? [w, w] : [w, h];
}

/** Draws the tiles of a level as its own file has them, only darker, so what stands on it can be seen. */
async function draw(g: Ground, pictures: Pictures, by: number): Promise<Drawn> {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, sheets = await Promise.all(g.sheets.map((s) => pictures.get(s.file)));
  c.width = Math.max(1, Math.round(g.w * by)); c.height = Math.max(1, Math.round(g.h * by)); x.imageSmoothingEnabled = by < 1;
  for (let i = 0; i < g.cells.length; i += CELL) {
    const [nr, sx, sy, dx, dy, turn] = g.cells.slice(i, i + CELL) as [number, number, number, number, number, number], s = g.sheets[nr]!, p = sheets[nr];
    if (!p) continue;
    if (!turn) x.setTransform(by, 0, 0, by, dx * by, dy * by);
    else { const a = turn & 4 ? -1 : 1, b = turn & 2 ? -1 : 1, over = turn & 1; x.setTransform(over ? 0 : a * by, over ? b * by : 0, over ? a * by : 0, over ? 0 : b * by, (dx + (a < 0 ? s.tw : 0)) * by, (dy + (b < 0 ? s.th : 0)) * by); }
    // a hair too big, so no seam shows between two tiles that are drawn small
    x.drawImage(p, sx, sy, s.tw, s.th, 0, 0, s.tw + (by < 1 ? 0.4 : 0), s.th + (by < 1 ? 0.4 : 0));
  }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-atop'; // cooler and calmer than the game itself, so the marks are what somebody sees first
  x.fillStyle = 'rgb(12 34 46 / 34%)'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = 'rgb(7 10 14 / 38%)'; x.fillRect(0, 0, c.width, c.height);
  return c;
}

/** The grounds of all places: small ones for the whole world, and sharp ones for the few that somebody looks at from nearby. */
export class Grounds {
  private readonly small = new Map<number, Drawn | null>();
  private readonly sharp = new Map<number, Drawn>();
  /** Nothing in these can be drawn, so nobody asks again. */
  private readonly empty = new Set<number>();
  private readonly tiles = new Map<number, Promise<Ground | null>>();
  private readonly by: number;
  private busy = false;
  private gone = false;
  constructor(private readonly project: string, private readonly places: readonly Place[], private readonly pictures: Pictures, private readonly onNew: () => void) {
    const all = places.reduce((n, p) => n + (p.ground ? p.w * p.h : 0), 0);
    this.by = Math.min(1, Math.sqrt(ROOM / Math.max(1, all)));
  }
  leave() { this.gone = true; }
  /** The best there is now. What is missing comes a moment later. */
  of(p: Place, zoom: number): Drawn | undefined { return (zoom > this.by * 1.2 ? this.sharp.get(p.id) : undefined) ?? this.small.get(p.id) ?? undefined; }
  /** Draws what is in sight first, and the rest behind it. */
  want(seen: readonly Place[], zoom: number) {
    if (this.busy || this.gone) return;
    const rough = seen.find((p) => p.ground && !this.small.has(p.id)), near = this.by < 1 && zoom > this.by * 1.2 ? seen.filter((p) => p.ground && !this.empty.has(p.id) && p.w * p.h <= LARGEST).slice(0, SHARP) : [];
    const fine = rough ? undefined : near.find((p) => !this.sharp.has(p.id)), other = rough ?? (fine ? undefined : this.places.find((p) => p.ground && !this.small.has(p.id)));
    if (!other && !fine) return;
    this.busy = true;
    void this.make((other ?? fine)!, fine ? near : null).finally(() => { this.busy = false; if (!this.gone) this.onNew(); });
  }
  private async make(p: Place, near: Place[] | null) {
    let g = this.tiles.get(p.id);
    if (!g) this.tiles.set(p.id, g = cairvio.map.ground(this.project, p.file, p.part).catch(() => null));
    const ground = await g, made = ground?.cells.length ? await draw(ground, this.pictures, near ? 1 : this.by) : null;
    if (!made) this.empty.add(p.id);
    if (this.tiles.size > 60) this.tiles.delete(this.tiles.keys().next().value!);
    if (!near) { this.small.set(p.id, made); return; }
    for (const id of [...this.sharp.keys()]) if (this.sharp.size >= SHARP && !near.some((x) => x.id === id)) this.sharp.delete(id);
    if (made) this.sharp.set(p.id, made); else this.small.set(p.id, this.small.get(p.id) ?? null);
  }
}
