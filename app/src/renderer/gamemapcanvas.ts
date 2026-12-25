import type { Content, Tie } from '../shared/content';
import type { Dot, Kind, Known, Scene } from '../shared/gamemap';
import type { Point } from '../shared/world';
import { firstOf, Grounds, Pictures } from './gamegrounds';

// Draws the game map. It holds nothing about the game itself: the page gives it what there is, and hears what is pressed.

/** One colour and one mark for each sort. The marks differ too, so nobody needs the colours. */
const COLORS = ['#a6f5c4', '#f2c063', '#e98a78', '#7cc7e8', '#c9a6f0', '#ffd98f', '#4fd0be', '#f0a3c4'], REST = '#8c96a1';
export const MARKS = ['dot', 'square', 'diamond', 'ring', 'triangle'] as const;
export interface Look { color: string; mark: (typeof MARKS)[number] }
export const looksOf = (kinds: readonly Kind[]): Map<number, Look> => new Map(kinds.map((k, i) => [k.shelf, { color: COLORS[i] ?? REST, mark: MARKS[i % MARKS.length]! }]));

/** What stands out: how strong each place is, a few things, or the stretch where nothing new comes. */
export type Mode = { kind: 'all' } | { kind: 'strong'; at: Map<number, number> } | { kind: 'some'; ids: Set<number> } | { kind: 'quiet' } | { kind: 'area'; places: Set<number> };
export interface Shown { content: Content; scene: Scene; known: Known; looks: Map<number, Look>; hidden: Set<number>; mode: Mode; picked: number | null }
interface Line { a: Dot; b: Dot; color: string }
interface Eye { x: number; y: number; z: number }
interface Box { x: number; y: number; w: number; h: number }
const NEAR = 6, FONT = '"Inter Variable", sans-serif';
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** From the lowest to the highest that this game has. */
const WARM: [number, number, number][] = [[70, 190, 175], [150, 190, 120], [226, 166, 84], [232, 84, 72]];
export function heat(n: number, least: number, most: number): string {
  // places far above the rest would make all others look the same, so it goes by how many times as strong
  const s = most > least ? Math.log(n / least + 0.15) - Math.log(1.15) : 0, all = Math.log(most / least + 0.15) - Math.log(1.15), at = Math.min(0.999, Math.max(0, all ? s / all : 0)) * 3, i = Math.floor(at), f = at - i;
  return `rgb(${WARM[i]!.map((v, j) => Math.round(v + (WARM[i + 1]![j]! - v) * f)).join(' ')})`;
}

export class GameCanvas {
  private eye: Eye = { x: 0, y: 0, z: 1 };
  private goal: Eye | null = null;
  private now: Shown | null = null;
  private lines: Line[] = [];
  private over: Dot | null = null;
  /** To which part of the world a place belongs: a line from one part to another would run over everything between. */
  private near = new Map<number, number>();
  private seen: Dot[] = [];
  private dirty = true;
  private was = 0;
  private frame = 0;
  private w = 1; private h = 1; private dpr = 1;
  private grounds: Grounds | null = null;
  private readonly g: CanvasRenderingContext2D;
  /** New ones when the files were read again: a picture can have changed too. */
  pictures: Pictures;
  private readonly watch: ResizeObserver;
  /** `left`: what a panel takes of it. */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly project: string, private readonly left: () => { left: number; bottom: number }, private readonly on: { pick: (thing: number | null) => void; pictures: () => void }) {
    this.g = canvas.getContext('2d')!;
    this.pictures = this.fresh();
    this.watch = new ResizeObserver(() => this.size()); this.watch.observe(canvas); this.size();
    this.hands(); this.frame = requestAnimationFrame((t) => this.tick(t));
  }
  private fresh() { return new Pictures(this.project, () => { this.dirty = true; this.on.pictures(); }); }
  leave() { cancelAnimationFrame(this.frame); this.watch.disconnect(); this.grounds?.leave(); }

  show(to: Shown) {
    const was = this.now;
    this.now = to; this.dirty = true;
    // what was under the mouse can have another number now, or be gone
    if (was?.scene !== to.scene) { this.over = null; this.seen = []; }
    if (was && was.content.mark !== to.content.mark) { this.pictures = this.fresh(); this.on.pictures(); }
    if (was?.scene.places !== to.scene.places) { this.grounds?.leave(); this.grounds = to.scene.places.length ? new Grounds(this.project, to.scene.places, this.pictures, () => { this.dirty = true; }) : null; }
    if (was?.content !== to.content) this.near = new Map(to.content.world.areas.flatMap((a, i) => a.places.map((p): [number, number] => [p, i])));
    this.lines = to.picked === null ? [] : this.linesOf(to, to.picked);
    if (was?.scene !== to.scene || was.picked !== to.picked || was.mode !== to.mode) this.look();
    // another shape begins where it should be, and doesn't fly there
    if (was?.scene.shape !== to.scene.shape && this.goal) { this.eye = this.goal; this.goal = null; }
  }
  /** Where a thing stands, and in the part of the world somebody looks at when it stands there too. */
  private spots(id: number): Dot[] { const { known, mode } = this.now!, all = known.spots.get(id) ?? [], here = mode.kind === 'area' ? all.filter((d) => mode.places.has(d.place ?? -1)) : all; return here.length ? here : all; }
  /** One line to each thing it is tied to, there where the two stand nearest to each other. */
  private linesOf({ content: c, known: { tied }, looks, mode }: Shown, id: number): Line[] {
    const own = this.spots(id), inHere = (d: Dot) => mode.kind !== 'area' || mode.places.has(d.place ?? -1), here = own.some(inHere), had = new Set([id]), out: Line[] = [];
    const to = (t: Tie, other: number) => {
      if (had.has(other)) return;
      had.add(other);
      let best: Line | null = null, d = Infinity;
      for (const a of own.slice(0, 60)) for (const b of this.spots(other).slice(0, 60)) if (!here || inHere(b)) { const q = (a.x - b.x) ** 2 + (a.y - b.y) ** 2; if (q < d) { d = q; best = { a, b, color: looks.get(c.things[other]!.shelf)?.color ?? REST }; } }
      if (best) out.push(best);
    };
    for (const t of tied.out[id]!) to(t, t.to);
    for (const t of tied.in[id]!) to(t, t.from);
    return out;
  }

  // ---- where it looks ----
  private size() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(2, devicePixelRatio || 1); this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.canvas.width = this.w * this.dpr; this.canvas.height = this.h * this.dpr; this.dirty = true;
    if (this.now && this.now.picked === null) { this.look(); if (this.goal) { this.eye = this.goal; this.goal = null; } }
  }
  private whole(): Box | null {
    const { scene: s, mode } = this.now!, l: Point[] = [];
    if (mode.kind === 'some') l.push(...s.dots.filter((d) => mode.ids.has(d.thing)).map((d): Point => [d.x, d.y]));
    else if (mode.kind === 'quiet' && s.road?.quiet) l.push(...s.road.quiet.line);
    else { for (const p of s.places) if (mode.kind !== 'area' || mode.places.has(p.id)) l.push([p.x, p.y], [p.x + p.w, p.y + p.h]); for (const r of s.rings) l.push([r.x - r.r, r.y - r.r - 30], [r.x + r.r, r.y + r.r]); if (s.road) for (const p of s.road.line) l.push([p[0] - s.road.half, p[1] - s.road.half], [p[0] + s.road.half, p[1] + s.road.half]); }
    return boxOf(l);
  }
  private look() {
    const { picked } = this.now!;
    if (picked === null) { const b = this.whole(); if (b) this.fit(b, 2); return; }
    const own = this.spots(picked), b = boxOf([...(own.length > 12 && !this.lines.length ? own : own.slice(0, 1)), ...this.lines.flatMap((l) => [l.a, l.b])].map((d): Point => [d.x, d.y]));
    if (b) this.fit({ x: b.x - 60, y: b.y - 60, w: b.w + 120, h: b.h + 120 }, 2.2);
  }
  private fit(b: Box, most: number) {
    const { left, bottom } = this.left(), W = Math.max(120, this.w - left), H = Math.max(120, this.h - bottom), z = Math.min(most, (W - 56) / Math.max(1, b.w), (H - 56) / Math.max(1, b.h));
    this.goal = { x: b.x + b.w / 2 - (left / 2) / z, y: b.y + b.h / 2 + (bottom / 2) / z, z };
    if (still() || !this.was) { this.eye = this.goal; this.goal = null; }
    this.dirty = true;
  }
  zoom(by: number) { this.goal = { ...this.eye, z: clamp(this.eye.z * by) }; }
  home() { if (this.now) { const b = this.whole(); if (b) this.fit(b, 2); } }

  // ---- the hand ----
  private hit(x: number, y: number): Dot | null {
    const wx = (x - this.w / 2) / this.eye.z + this.eye.x, wy = (y - this.h / 2) / this.eye.z + this.eye.y;
    let best: Dot | null = null, d = (13 / this.eye.z) ** 2;
    for (const s of this.seen) { const q = (s.x - wx) ** 2 + (s.y - wy) ** 2; if (q < d) { d = q; best = s; } }
    return best;
  }
  private hands() {
    const c = this.canvas, held = new Map<number, Point>(), at = (e: MouseEvent): Point => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let moved = 0, gap = 0;
    c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); held.set(e.pointerId, at(e)); if (held.size === 1) moved = 0; gap = 0; };
    c.onpointermove = (e) => {
      const p = held.get(e.pointerId), n = at(e);
      if (!p) { const d = this.hit(...n); if (d !== this.over) { this.over = d; this.dirty = true; c.classList.toggle('on', Boolean(d)); } return; }
      moved += Math.abs(n[0] - p[0]) + Math.abs(n[1] - p[1]); held.set(e.pointerId, n);
      if (moved < 5) return;
      this.goal = null; this.dirty = true; this.eye = { ...this.eye, x: this.eye.x - (n[0] - p[0]) / this.eye.z / held.size, y: this.eye.y - (n[1] - p[1]) / this.eye.z / held.size };
      if (held.size === 2) { const [a, b] = [...held.values()] as [Point, Point], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.eye.z = clamp(this.eye.z * (q / gap)); gap = q; }
    };
    c.onpointerup = (e) => { held.delete(e.pointerId); if (moved < 5) { const d = this.hit(...at(e)); if (d) this.on.pick(d.thing); else if (this.now?.picked !== null) this.on.pick(null); } };
    c.onpointercancel = (e) => { held.delete(e.pointerId); };
    c.onpointerleave = () => { if (this.over) { this.over = null; this.dirty = true; } };
    c.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = at(e), z = clamp(this.eye.z * Math.exp(-e.deltaY * 0.0015)), dx = x - this.w / 2, dy = y - this.h / 2; this.goal = null; this.dirty = true; this.eye = { x: this.eye.x + dx / this.eye.z - dx / z, y: this.eye.y + dy / this.eye.z - dy / z, z }; }, { passive: false });
  }

  // ---- drawing ----
  private tick(t: number) {
    this.frame = requestAnimationFrame((n) => this.tick(n));
    const k = still() ? 1 : 1 - Math.exp(-Math.min(300, t - this.was) / 170), { eye, goal } = this;
    this.was = t;
    if (goal) {
      const near = Math.abs(goal.x - eye.x) * eye.z < 0.4 && Math.abs(goal.y - eye.y) * eye.z < 0.4 && Math.abs(goal.z / eye.z - 1) < 0.002;
      this.eye = near ? goal : { x: eye.x + (goal.x - eye.x) * k, y: eye.y + (goal.y - eye.y) * k, z: eye.z + (goal.z - eye.z) * k };
      if (near) this.goal = null;
      this.dirty = true;
    }
    if (!this.now || (!this.dirty && (still() || !this.lines.length))) return;
    this.dirty = false; this.paint(this.now, t);
  }
  private paint(now: Shown, t: number) {
    const { g, eye: { x, y, z }, w, h, dpr } = this, px = 1 / z, quiet = now.picked !== null;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.fillStyle = '#090b0e'; g.fillRect(0, 0, w, h);
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (w / 2 - x * z), dpr * (h / 2 - y * z)); g.textAlign = 'center'; g.lineCap = 'butt'; g.lineJoin = 'round';
    const sight = { x: x - (w / 2) * px, y: y - (h / 2) * px, w: w * px, h: h * px };
    if (now.scene.places.length) this.paintPlaces(now, px, sight, quiet);
    if (now.scene.road) this.paintRoad(now, px, quiet);
    if (now.scene.rings.length) this.paintRings(now, px, quiet);
    if (quiet) this.paintLines(px, t);
    this.paintDots(now, px, sight);
    if (now.scene.places.length && !quiet) this.paintNames(now, px, sight);
    this.paintOver(now, px);
  }
  private label(t: string, x: number, y: number, size: number, color: string, bold = 500) { const { g } = this; g.font = `${bold} ${size}px ${FONT}`; g.lineWidth = size * 0.32; g.strokeStyle = '#07090c'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y); }
  private paintPlaces({ scene, mode }: Shown, px: number, sight: Box, quiet: boolean) {
    const { g, eye: { z } } = this, seen = scene.places.filter((p) => p.x < sight.x + sight.w && p.x + p.w > sight.x && p.y < sight.y + sight.h && p.y + p.h > sight.y);
    g.imageSmoothingEnabled = z < 1.2;
    for (const p of seen) { const c = this.grounds?.of(p, z); g.globalAlpha = quiet ? 0.5 : mode.kind === 'some' ? 0.4 : 1; if (c) g.drawImage(c, p.x, p.y, p.w, p.h); else { g.fillStyle = '#10151a'; g.fillRect(p.x, p.y, p.w, p.h); } }
    this.grounds?.want(seen, z);
    g.globalAlpha = quiet ? 0.12 : 0.3; g.strokeStyle = '#6f8f96'; g.lineWidth = 0.8 * px; g.beginPath();
    for (const { a, b, from, to } of scene.ways) if (this.near.get(from) === this.near.get(to)) { g.moveTo(...a); g.lineTo(...b); }
    g.stroke();
    const all = mode.kind === 'strong' ? [...mode.at.values()] : [], least = Math.min(...all), most = Math.max(...all);
    for (const p of seen) {
      const wide = p.w * z, n = mode.kind === 'strong' ? mode.at.get(p.id) : undefined;
      g.globalAlpha = quiet ? 0.3 : 0.8; g.strokeStyle = '#35545599'; g.lineWidth = px; g.strokeRect(p.x, p.y, p.w, p.h);
      if (n !== undefined) { g.globalAlpha = quiet ? 0.14 : 0.42; g.fillStyle = heat(n, least, most); g.fillRect(p.x, p.y, p.w, p.h); if (!quiet && wide > 26) { g.globalAlpha = 1; this.label(String(n), p.x + p.w / 2, p.y + p.h / 2 + 7 * px, Math.min(26, Math.max(13, wide * 0.2)) * px, '#fff', 600); } }
    }
  }
  /** Over the marks, or nobody could read them. */
  private paintNames({ scene, mode }: Shown, px: number, sight: Box) {
    this.g.globalAlpha = 0.95;
    for (const p of scene.places) {
      const wide = p.w * this.eye.z;
      if (wide < 58 || p.name.length * 6.4 > wide || p.x > sight.x + sight.w || p.x + p.w < sight.x || p.y > sight.y + sight.h || p.y + p.h < sight.y || mode.kind === 'some') continue;
      this.label(p.name, p.x + p.w / 2, p.y + 14 * px, 12 * px, '#dbe6e4');
    }
  }
  private paintRoad({ scene, mode }: Shown, px: number, quiet: boolean) {
    const { g } = this, r = scene.road!, wide = r.half * 2, way = (l: Point[]) => { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    g.globalAlpha = 1; g.strokeStyle = '#2b353e'; g.lineWidth = wide + 18; way(r.line); g.strokeStyle = '#10151a'; g.lineWidth = wide + 18 - 2 * px; way(r.line);
    if (mode.kind === 'quiet' && r.quiet) { g.strokeStyle = '#f27f7626'; g.lineWidth = wide + 18; way(r.quiet.line); }
    g.strokeStyle = '#3b4751'; g.lineWidth = px; g.beginPath(); for (const { a, b } of r.ticks) { g.moveTo(...a); g.lineTo(...b); } g.stroke();
    const every = r.ticks.length > 1 && Math.hypot(r.ticks[1]!.a[0] - r.ticks[0]!.a[0], r.ticks[1]!.a[1] - r.ticks[0]!.a[1]) < 60 * px ? 2 : 1;
    r.ticks.forEach(({ at, a, b }, i) => { if (i % every) return; g.globalAlpha = quiet ? 0.35 : 1; this.label(String(at), a[0] * 1.09 - b[0] * 0.09, a[1] * 1.09 - b[1] * 0.09 + 4 * px, 13 * px, '#c2cad3', 600); });
  }
  private paintRings({ scene, content, looks, hidden }: Shown, px: number, quiet: boolean) {
    const { g } = this;
    for (const r of scene.rings) {
      if (hidden.has(r.shelf)) continue;
      g.globalAlpha = quiet ? 0.35 : 1; g.strokeStyle = '#26303a'; g.fillStyle = '#0d1115'; g.lineWidth = px; g.beginPath(); g.arc(r.x, r.y, r.r, 0, 7); g.fill(); g.stroke();
      this.label(content.shelves[r.shelf]!.name, r.x, r.y - r.r - 8 * px, 13 * px, looks.get(r.shelf)?.color ?? '#c2cad3', 600);
    }
    if (quiet) return;
    // all ties at once, so faint that only the busy ones show
    g.globalAlpha = Math.max(0.05, Math.min(0.3, 26 / content.ties.length)); g.strokeStyle = '#9fb4bb'; g.lineWidth = px; g.beginPath();
    const at = (id: number) => (hidden.has(content.things[id]!.shelf) ? undefined : this.now!.known.spots.get(id)?.[0]);
    for (const t of content.ties) { const a = at(t.from), b = at(t.to); if (a && b) { g.moveTo(a.x, a.y); g.quadraticCurveTo((a.x + b.x) / 2 - (b.y - a.y) * 0.13, (a.y + b.y) / 2 + (b.x - a.x) * 0.13, b.x, b.y); } }
    g.stroke();
  }
  private paintLines(px: number, t: number) {
    const { g, lines } = this, calm = still(), f = (t / 1500) % 1, u = 1 - f;
    for (const { a, b, color } of lines) {
      const mx = (a.x + b.x) / 2 - (b.y - a.y) * 0.13, my = (a.y + b.y) / 2 + (b.x - a.x) * 0.13;
      g.globalAlpha = lines.length > 25 ? 0.4 : 0.75; g.strokeStyle = color; g.lineWidth = 1.3 * px; g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(mx, my, b.x, b.y); g.stroke();
      if (!calm) { g.globalAlpha = Math.sin(f * Math.PI); g.fillStyle = '#fff'; g.beginPath(); g.arc(u * u * a.x + 2 * u * f * mx + f * f * b.x, u * u * a.y + 2 * u * f * my + f * f * b.y, 2 * px, 0, 7); g.fill(); }
    }
  }
  private mark(l: Look, x: number, y: number, r: number, px: number) {
    const { g } = this;
    g.fillStyle = g.strokeStyle = l.color; g.lineWidth = 1.3 * px; g.beginPath();
    if (l.mark === 'square') { g.fillRect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8); return; }
    if (l.mark === 'dot' || l.mark === 'ring') g.arc(x, y, r, 0, 7);
    else { const s = r * 1.35; g.moveTo(x, y - s); g.lineTo(x + s, l.mark === 'triangle' ? y + s * 0.8 : y); if (l.mark === 'diamond') g.lineTo(x, y + s); g.lineTo(x - s, l.mark === 'triangle' ? y + s * 0.8 : y); g.closePath(); }
    if (l.mark === 'ring') g.stroke(); else g.fill();
  }
  private picture(i: HTMLImageElement, x: number, y: number, size: number) { const { g } = this, [w, h] = firstOf(i), f = size / Math.max(w, h); g.imageSmoothingEnabled = w > 96; g.drawImage(i, 0, 0, w, h, x - (w * f) / 2, y - (h * f) / 2, w * f, h * f); }
  private paintDots({ content, scene, looks, hidden, mode, picked }: Shown, px: number, sight: Box) {
    const { g, eye: { z } } = this, size = scene.shape === 'web' ? 24 : 22, faces = size * z > 11;
    this.seen = [];
    let names = 0;
    for (const d of scene.dots) {
      const t = content.things[d.thing]!, l = looks.get(t.shelf);
      if (!l || (hidden.has(t.shelf) && d.thing !== picked && mode.kind !== 'some') || d.x < sight.x - 30 || d.x > sight.x + sight.w + 30 || d.y < sight.y - 30 || d.y > sight.y + sight.h + 30) continue;
      const lit = picked !== null ? false : mode.kind === 'some' ? mode.ids.has(d.thing) : mode.kind !== 'strong';
      g.globalAlpha = lit ? 1 : picked !== null ? 0.12 : 0.3;
      if (picked === null) this.seen.push(d);
      const p = faces ? this.pictures.of(t.picture) : undefined;
      if (p) this.picture(p, d.x, d.y, size); else this.mark(l, d.x, d.y, Math.max((scene.shape !== 'world' ? 2 : z < 0.35 ? 1.5 : 2) * px, Math.min(3.6 * px, scene.shape === 'world' ? 3.6 : 7)), px);
      if (lit && z > (scene.shape === 'web' ? 0.8 : 2.4) && names++ < 260) this.label(t.name.length > 22 ? `${t.name.slice(0, 20)}…` : t.name, d.x, d.y + (p ? size / 2 : 0) + (scene.shape === 'web' ? 15 : 12) * px, 12 * px, '#dfe5e8');
    }
  }
  /** What is picked and what it is tied to, on top and by name. */
  private paintOver({ content, looks, picked }: Shown, px: number) {
    const { g } = this, taken: [number, number, number][] = [];
    if (picked !== null) {
      const big = [...this.spots(picked).slice(0, 60), ...this.lines.map((l) => l.b)];
      this.seen = big;
      for (const d of [...big].reverse()) {
        const t = content.things[d.thing]!, me = d.thing === picked, p = this.pictures.of(t.picture), l = looks.get(t.shelf) ?? { color: REST, mark: 'dot' as const }, e = (me ? 46 : 32) * px;
        g.globalAlpha = 1; g.fillStyle = '#0a0d10'; g.strokeStyle = l.color; g.lineWidth = (me ? 2 : 1.2) * px; g.beginPath(); g.arc(d.x, d.y, p ? e * 0.62 : (me ? 11 : 8) * px, 0, 7); g.fill(); g.stroke();
        if (p) this.picture(p, d.x, d.y, e); else this.mark(l, d.x, d.y, (me ? 5 : 3.5) * px, px);
      }
      const once = new Set<number>();
      for (const d of big) {
        if (once.has(d.thing)) continue;
        const t = content.things[d.thing]!, me = d.thing === picked, y = d.y + (this.pictures.of(t.picture) ? (me ? 46 : 32) * px * 0.62 : 11 * px) + 14 * px, half = t.name.length * 3.7 * px;
        if (taken.some((q) => Math.abs(q[0] - d.x) < half + q[2] && Math.abs(q[1] - y) < 15 * px)) continue;
        once.add(d.thing); taken.push([d.x, y, half]); g.globalAlpha = 1; this.label(t.name, d.x, y, 13 * px, '#f0f3f5', me ? 600 : 500);
      }
    }
    const o = this.over;
    if (o && !taken.some((q) => Math.abs(q[0] - o.x) < px)) { g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 1.2 * px; g.beginPath(); g.arc(o.x, o.y, Math.max(10 * px, 12), 0, 7); g.stroke(); this.label(content.things[o.thing]!.name, o.x, o.y - Math.max(16 * px, 17), 13 * px, '#fff', 600); }
  }
}
const clamp = (z: number) => Math.min(NEAR, Math.max(0.015, z));
function boxOf(l: Point[]): Box | null {
  if (!l.length) return null;
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [x, y] of l) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return { x: a, y: b, w: c - a, h: d - b };
}
