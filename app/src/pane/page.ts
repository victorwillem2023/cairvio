import { differs, sentence, TONES, type Answer, type Control, type Drawn, type Frame, type Spot, type State } from '../shared/pane';

/**
 * The page of a window on a part: the only script of ours that runs there. The code of the project runs in a worker for each version, so
 * two versions never meet, and one that hangs is stopped without taking the page along.
 */
interface About { was?: string; now: string; wasName: string; nowName: string }
const about = JSON.parse(document.getElementById('about')!.textContent!) as About;
const OPENS = 30_000, ANSWERS = 8_000, AT_ONCE = 12, MOST_TRIES = 1500, MOST_SHAPES = 20_000;

/** Runs behind the code of the project, in the worker. */
const inWorker = `
;(() => { const look = globalThis.cairvioLook; let part;
const run = async (s) => { try { return await look.run(part, s); } catch (e) { return { why: 'It stopped with: ' + (e && e.message || e) }; } };
self.onmessage = async ({ data }) => { try {
  if (data.open) { part = look.open ? await look.open() : undefined; const v = look.view, plain = (x) => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
    self.postMessage({ id: data.id, got: { view: plain(v), ground: look.ground ?? [], controls: plain(look.controls ?? []), examples: plain(look.examples), tries: plain(typeof look.tries === 'function' ? look.tries(part) : look.tries ?? []), unit: plain(look.unit) } }); return; }
  self.postMessage({ id: data.id, got: await Promise.all(data.states.map(run)) });
} catch (e) { self.postMessage({ id: data.id, why: String(e && e.message || e) }); } }; })();`;

class Side {
  private readonly worker: Worker;
  private readonly waits = new Map<number, { ok: (got: unknown) => void; no: (e: Error) => void }>();
  private next = 0;
  private gone: Error | undefined;
  private constructor(code: string) {
    const url = URL.createObjectURL(new Blob([code, inWorker], { type: 'text/javascript' }));
    this.worker = new Worker(url);
    this.worker.onmessage = ({ data }: MessageEvent<{ id: number; got?: unknown; why?: string }>) => { const w = this.waits.get(data.id); this.waits.delete(data.id); if (data.why === undefined) w?.ok(data.got); else w?.no(Error(data.why)); };
    this.worker.onerror = (e) => { e.preventDefault(); this.end(Error(e.message || 'The code could not be started.')); };
  }
  static async at(address: string): Promise<{ side: Side; frame: Frame }> {
    const r = await fetch(address);
    if (!r.ok) throw Error('Its code isn’t there anymore. Close this window and open it again.');
    const side = new Side(await r.text());
    return { side, frame: await side.ask<Frame>({ open: true }, OPENS) };
  }
  private end(why: Error) { this.gone = why; this.worker.terminate(); for (const w of this.waits.values()) w.no(why); this.waits.clear(); }
  private ask<T>(what: object, patience: number): Promise<T> {
    if (this.gone) return Promise.reject(this.gone);
    const id = this.next++;
    return new Promise<T>((ok, no) => {
      const late = setTimeout(() => this.end(Error(`It didn’t answer within ${patience / 1000} seconds, so it was stopped.`)), patience);
      this.waits.set(id, { ok: (got) => { clearTimeout(late); ok(got as T); }, no: (e) => { clearTimeout(late); no(e); } });
      this.worker.postMessage({ id, ...what });
    });
  }
  async run(states: State[]): Promise<Answer[]> {
    try { return (await this.ask<unknown[]>({ states }, ANSWERS)).map(sound); } catch (e) { return states.map(() => ({ why: (e as Error).message })); }
  }
}

// What comes from the worker is made by the project, so only what fits the drawing gets in.
const isSpot = (s: unknown): s is Spot => Array.isArray(s) && s.length === 2 && s.every((n) => typeof n === 'number' && Number.isFinite(n));
const isDrawn = (d: unknown): d is Drawn => {
  if (!d || typeof d !== 'object') return false;
  const x = d as Record<string, unknown>;
  if ('line' in x || 'area' in x) { const l = x.line ?? x.area; return Array.isArray(l) && l.length > 1 && l.every(isSpot); }
  if ('dot' in x) return isSpot(x.dot);
  if ('text' in x) return typeof x.text === 'string' && isSpot(x.at);
  return x.pixels instanceof Uint8ClampedArray && isSpot(x.at) && isSpot(x.size) && Number.isInteger(x.across) && Number(x.across) > 0 && x.pixels.length > 0 && x.pixels.length % (Number(x.across) * 4) === 0;
};
function sound(a: unknown): Answer {
  const x = (a ?? {}) as { why?: unknown; shapes?: unknown; facts?: unknown };
  if (typeof x.why === 'string') return { why: x.why.slice(0, 300) };
  if (!Array.isArray(x.shapes)) return { why: 'It gave nothing that can be drawn.' };
  if (x.shapes.length > MOST_SHAPES) return { why: `It gave ${x.shapes.length} things, and a window shows at most ${MOST_SHAPES}.` };
  if (!x.shapes.every(isDrawn)) return { why: 'It gave something that can’t be drawn.' };
  const facts = Object.entries(x.facts && typeof x.facts === 'object' ? x.facts : {}).filter((f): f is [string, string | number] => ['string', 'number'].includes(typeof f[1])).slice(0, 8);
  return { shapes: x.shapes, facts: Object.fromEntries(facts) };
}

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const NS = 'http://www.w3.org/2000/svg';
const svg = (name: string, set: Record<string, string | number>) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(set)) e.setAttribute(k, String(v)); return e; };
const toned = (tone: unknown, other: string) => (typeof tone === 'string' && /^#[0-9a-f]{6}$/i.test(tone) ? tone : `var(--${(TONES as readonly unknown[]).includes(tone) ? tone : other})`);
const spotsOf = (l: Spot[]) => l.map(([x, y]) => `${+x.toFixed(2)},${+y.toFixed(2)}`).join(' ');

function draw(d: Drawn, wide: number, how: '' | 'gone' | 'fresh' = ''): SVGElement {
  const pen = wide / 130;
  if ('line' in d) return svg('polyline', { points: spotsOf(d.line), class: `line ${how}`, 'stroke-width': (how ? 1.45 : 1) * (d.width ?? pen), ...(how ? {} : { stroke: toned(d.tone, 'ink') }), ...(d.dashed ? { 'stroke-dasharray': `${pen * 1.2} ${pen}` } : {}) });
  if ('area' in d) return svg('polygon', { points: spotsOf(d.area), class: `area ${how}`, 'stroke-width': pen / 2, ...(how ? {} : { fill: toned(d.tone, 'land') }) });
  if ('dot' in d) return svg('circle', { cx: d.dot[0], cy: d.dot[1], r: (how ? 1.3 : 1) * (d.size ?? pen), class: `dot ${how}`, ...(how ? {} : { fill: toned(d.tone, 'ink') }) });
  if ('text' in d) { const t = svg('text', { x: d.at[0], y: d.at[1], 'font-size': d.size ?? pen * 3, class: `text ${how}`, ...(how ? {} : { fill: toned(d.tone, 'ink') }) }); t.textContent = d.text.slice(0, 80); return t; }
  const c = document.createElement('canvas');
  c.width = d.across; c.height = d.pixels.length / 4 / d.across;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(d.pixels), c.width, c.height), 0, 0);
  return svg('image', { href: c.toDataURL(), x: d.at[0], y: d.at[1], width: d.size[0], height: d.size[1], preserveAspectRatio: 'none', class: 'pixels' });
}
/** Shows which way a line runs, for the long ones. */
function arrows(d: Drawn, wide: number): SVGElement[] {
  if (!('line' in d) || d.line.length < 3) return [];
  const steps = d.line.slice(1).map((q, i) => Math.hypot(q[0] - d.line[i]![0], q[1] - d.line[i]![1])), all = steps.reduce((a, b) => a + b, 0), pen = d.width ?? wide / 130;
  if (all < wide / 4) return [];
  return [0.2, 0.4, 0.6, 0.8].flatMap((share) => {
    let left = all * share, i = 0;
    while (i < steps.length - 1 && left > steps[i]!) left -= steps[i++]!;
    const p = d.line[i]!, q = d.line[i + 1]!, k = steps[i] ? left / steps[i]! : 0, turn = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI;
    return [svg('path', { d: `M${-pen * 1.1} ${-pen * 1.2} ${pen * 1.4} 0 ${-pen * 1.1} ${pen * 1.2}Z`, transform: `translate(${p[0] + (q[0] - p[0]) * k} ${p[1] + (q[1] - p[1]) * k}) rotate(${turn})`, class: 'arrow', 'stroke-width': pen / 3 })];
  });
}

function checked(f: Frame): Frame {
  const v = f.view, ok = v && [v.x, v.y, v.width, v.height].every(Number.isFinite) && v.width > 0 && v.height > 0;
  if (!ok || !Array.isArray(f.examples) || !f.examples.length) throw Error('This window doesn’t say what it shows, or has no example.');
  return { ...f, ground: (Array.isArray(f.ground) ? f.ground : []).filter(isDrawn).slice(0, MOST_SHAPES), tries: (Array.isArray(f.tries) ? f.tries : []).slice(0, MOST_TRIES), controls: Array.isArray(f.controls) ? f.controls : [] };
}

async function start() {
  const [then, today] = await Promise.all([about.was ? Side.at(about.was).catch((e: Error) => e) : undefined, Side.at(about.now)]);
  const f = checked(today.frame), was = then && !(then instanceof Error) ? then.side : undefined, sides = was ? [was, today.side] : [today.side];
  const { view, controls } = f, wide = view.width, grain = view.width / 5000, point = controls.find((c) => c.kind === 'point');
  let state: State = { ...f.examples[0]!.state }, turn = 0, asked = 0, sweeping = 0, found: { state: State; one: boolean }[] = [];
  document.body.dataset.sides = String(sides.length);
  if (then instanceof Error) { $('note').hidden = false; $('note').textContent = `The version before this change can’t run in this window, so there is nothing to compare. It said: ${then.message}`; }

  const maps = sides.map((_, i) => {
    const fig = document.createElement('figure'), pic = svg('svg', { viewBox: `${view.x} ${view.y} ${view.width} ${view.height}`, role: 'img', 'aria-label': i || sides.length === 1 ? about.nowName : about.wasName, ...(point ? { tabindex: 0 } : {}) }) as SVGSVGElement;
    pic.style.aspectRatio = `${view.width}/${view.height}`;
    const ground = svg('g', {}), answer = svg('g', {}), over = svg('g', {}), pin = svg('circle', { r: wide / 75, class: 'pin', 'stroke-width': wide / 220 });
    ground.append(...f.ground.map((d) => draw(d, wide)));
    pic.append(ground, over, answer, ...(point ? [pin] : []));
    const words = document.createElement('figcaption'), name = document.createElement('b'), facts = document.createElement('span');
    name.textContent = sides.length === 1 ? about.nowName : i ? about.nowName : about.wasName;
    words.append(name, facts); fig.append(pic, words); $('maps').append(fig);
    if (point) {
      const to = (e: PointerEvent) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(pic.getScreenCTM()!.inverse()); set({ [point.id]: [p.x, p.y] }, false); };
      pic.addEventListener('pointerdown', (e) => { pic.setPointerCapture(e.pointerId); to(e); });
      pic.addEventListener('pointermove', (e) => { if (e.buttons) to(e); });
      pic.addEventListener('keydown', (e) => { const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Spot>)[e.key], at = state[point.id]; if (by && isSpot(at)) { e.preventDefault(); set({ [point.id]: [at[0] + by[0] * wide / 200, at[1] + by[1] * wide / 200] }, false); } });
    }
    return { answer, over, pin, facts };
  });

  let busy = false, again = false;
  async function paint() {
    if (busy) { again = true; return; }
    busy = true;
    const mine = { ...state }, seen = (await Promise.all(sides.map((s) => s.run([mine])))).map(([a]) => a!);
    const d = seen.length > 1 ? differs(seen[0]!, seen[1]!, grain) : undefined;
    maps.forEach((m, i) => {
      const a = seen[i]!, lit = d ? (seen.length > 1 && !i ? d.gone : d.fresh) : [], shapes = 'shapes' in a ? a.shapes : [];
      m.answer.replaceChildren(...shapes.map((x) => draw(x, wide)), ...lit.map((x) => draw(x, wide, i ? 'fresh' : 'gone')), ...shapes.flatMap((x) => arrows(x, wide)));
      m.facts.textContent = 'why' in a ? a.why : Object.entries(a.facts ?? {}).map(([k, v]) => `${k}: ${typeof v === 'number' ? +v.toFixed(2) : v.slice(0, 60)}`).join(', ');
      const at = point && mine[point.id];
      if (isSpot(at)) { m.pin.setAttribute('cx', String(at[0])); m.pin.setAttribute('cy', String(at[1])); }
    });
    if (d) { $('verdict').textContent = sentence(d, seen[0]!, f.unit); $('verdict').dataset.kind = d.kind; }
    busy = false;
    document.documentElement.dataset.state = 'ready';
    if (again) { again = false; void paint(); }
  }
  async function sweep() {
    if (!was || !f.tries.length) return;
    const mine = ++sweeping, base = { ...state };
    found = []; turn = 0; next.disabled = true;
    let turned = 0, tried = 0, missed = 0;
    for (let i = 0; i < f.tries.length; i += AT_ONCE) {
      const states = f.tries.slice(i, i + AT_ONCE).map((t) => ({ ...base, ...t })), [a, b] = await Promise.all(sides.map((s) => s.run(states)));
      if (mine !== sweeping) return;
      states.forEach((s, k) => { const d = differs(a![k]!, b![k]!, grain); tried++; if ('why' in a![k]! && 'why' in b![k]!) missed++; if (d.kind !== 'same') { found.push({ state: s, one: d.kind === 'one' }); if (d.kind === 'turned') turned++; } });
      $('where').textContent = `Trying ${tried} of ${f.tries.length} cases`;
      await new Promise((r) => setTimeout(r));
      if (mine !== sweeping) return;
    }
    const ones = found.filter((x) => x.one).length;
    $('where').textContent = `${found.length ? `Tried ${tried} cases. In ${found.length} of them the answer changed${turned ? `, ${turned} only in direction` : ''}${ones ? `, and in ${ones} only one of the two versions gives something` : ''}.` : `Tried ${tried} cases. The answer is the same in each of them.`}${missed ? ` In ${missed} neither version gives something.` : ''}`;
    found.sort((x, y) => Number(y.one) - Number(x.one));
    next.disabled = !found.length;
    maps.forEach((m) => m.over.replaceChildren(...found.flatMap((x) => { const at = point && x.state[point.id]; return isSpot(at) ? [svg('circle', { cx: at[0], cy: at[1], r: wide / 140, class: `case ${x.one ? 'one' : ''}` })] : []; })));
  }
  function set(to: State, all = true) { state = { ...state, ...to }; fill(); void paint(); if (all) { clearTimeout(asked); sweeping++; asked = window.setTimeout(() => void sweep(), 350); } }
  const next = $<HTMLButtonElement>('next');
  next.addEventListener('click', () => { const x = found[turn++ % Math.max(1, found.length)]; if (!x) return; set(x.state, false); scrollTo({ top: 0, behavior: 'smooth' }); });
  $('changed').hidden = !was || !f.tries.length;
  $('examples').replaceChildren(...f.examples.slice(0, 12).map((e) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = String(e.name).slice(0, 60); b.addEventListener('click', () => set(e.state)); return b; }));

  const fills: (() => void)[] = [], fill = () => fills.forEach((x) => x());
  const control = (c: Control): HTMLElement[] => {
    if (c.kind === 'point') return [];
    const l = document.createElement('label'), name = document.createElement('span');
    name.textContent = String(c.label).slice(0, 60);
    l.className = c.kind;
    if (c.kind === 'choice') {
      const s = document.createElement('select');
      s.append(...c.of.slice(0, 60).map((v) => new Option(String(v), String(v))));
      s.addEventListener('change', () => set({ [c.id]: s.value }));
      fills.push(() => { s.value = String(state[c.id]); });
      l.append(name, s);
      return [l];
    }
    const i = document.createElement('input');
    if (c.kind === 'switch') { i.type = 'checkbox'; i.addEventListener('change', () => set({ [c.id]: i.checked })); fills.push(() => { i.checked = state[c.id] === true; }); l.append(i, name); return [l]; }
    const out = document.createElement('output');
    Object.assign(i, { type: 'range', min: String(c.min), max: String(c.max), step: String(c.step) });
    i.addEventListener('input', () => set({ [c.id]: Number(i.value) }));
    fills.push(() => { i.value = String(state[c.id]); out.textContent = `${state[c.id]}${c.unit ? ` ${c.unit}` : ''}`; });
    l.append(name, out, i);
    return [l];
  };
  $('controls').replaceChildren(...controls.flatMap(control));
  $('try').hidden = !controls.length;
  $('drag').hidden = !point;
  if (!was) $('verdict').hidden = true;
  $('wait').remove();
  document.querySelector('main')!.hidden = false;
  fill();
  await paint();
  void sweep();
}
start().catch((e: Error) => { document.documentElement.dataset.state = 'broken'; const w = $('wait'); w.textContent = `This window can’t open. ${e.message}`; });
