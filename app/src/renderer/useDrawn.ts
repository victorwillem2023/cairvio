import { useCallback, useEffect, useRef, useState } from 'react';
import { isPaged, isSaved, lookOf, sheetOf, type Look, type Drawn } from '../shared/drawn';
import type { MapMark } from '../shared/mapink';
import type { Done } from './hands';
import type { MapInkNow } from './useMapInk';

const { cairvio } = window;
const LONGEST = 1024;
/** A picture of it without a background, so it can lie on anything. */
async function pngOf(look: Look): Promise<Blob> {
  const { wide, tall, pen, lines } = sheetOf(look), k = LONGEST / Math.max(wide, tall), canvas = document.createElement('canvas'), c = canvas.getContext('2d')!;
  canvas.width = Math.round(wide * k); canvas.height = Math.round(tall * k);
  c.scale(k, k); c.lineWidth = pen; c.lineCap = c.lineJoin = 'round';
  for (const { points, hue } of lines) { c.strokeStyle = hue; c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
  return new Promise((yes, no) => canvas.toBlob((b) => (b ? yes(b) : no(Error('That picture couldn’t be made. Try it again.'))), 'image/png'));
}
const markLook = (m: MapMark) => { if (!m.line) throw Error('Only something that was drawn can be used like that.'); return lookOf({ line: m.line, hue: m.hue, parts: m.parts }); };

type Change = MapInkNow['change'];
/** The drawing becomes a thing of its own the first time it is used somewhere else. */
async function held(project: string, m: MapMark, change: Change): Promise<{ thing: Drawn; look: Look }> {
  const look = markLook(m), thing = await cairvio.drawn.hold(project, m.of, m.name ?? 'drawing', look);
  if (thing.id !== m.of && await change({ lay: { ...m, of: thing.id } }) === undefined) throw Error('That didn’t work. Try it again.');
  return { thing, look };
}
/** Keeps it as files in the project. */
export async function saveDrawn(project: string, m: MapMark, change: Change): Promise<Done> {
  const { thing, look } = await held(project, m, change), png = new Uint8Array(await (await pngOf(look)).arrayBuffer()), now = await cairvio.drawn.save(project, thing.id, png);
  return { say: `Saved in your project, as ${now.files!.svg} and a png beside it`, made: `mark ${m.id}`, undo: () => cairvio.drawn.unsave(project, thing.id) };
}
/** Makes one page of it in the project, with every step it had. It is only a file there, until the person shares it. */
export async function pageDrawn(project: string, m: MapMark, change: Change): Promise<Done> {
  const { thing } = await held(project, m, change), now = await cairvio.drawn.page(project, thing.id);
  return { say: `Made a page of it, ${now.page!.file} in your project. Nobody else sees it until you share that file`, made: `mark ${m.id}`, undo: () => cairvio.drawn.unpage(project, thing.id) };
}
/** Lays it beside the words of the prompt, as a picture. */
export async function promptDrawn(project: string, m: MapMark, change: Change): Promise<Done> {
  const { thing, look } = await held(project, m, change), into = { project }, had = new Set((await cairvio.scan.list(into)).map((p) => p.id));
  await cairvio.scan.add(into, new File([await pngOf(look)], `${thing.name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'drawing'}.png`, { type: 'image/png' }));
  const fresh = (await cairvio.scan.list(into)).filter((p) => !had.has(p.id));
  if (!fresh.length) throw Error('It didn’t come into your prompt. Try it again.');
  return { say: 'It waits in your prompt for this project, until you send it', made: `mark ${m.id}`, undo: async () => { for (const p of fresh) await cairvio.scan.drop(p.id); } };
}
/** Another step of it. What was said on the drawing stays, and so does its place. */
export async function stepDrawn(thing: Drawn | null, step: number, m: MapMark, change: Change): Promise<Done> {
  const look = thing?.steps[step]?.look;
  if (!look || !m.line) throw Error('That step isn’t there anymore.');
  const at = [0, 1].map((odd) => Math.min(...m.line!.filter((_, i) => i % 2 === odd))), { hue: _hue, parts: _parts, ...bare } = m;
  if (await change({ lay: { ...bare, line: look.line.map((n, i) => Math.round(n + at[i % 2]!)), ...(look.hue ? { hue: look.hue } : {}), ...(look.parts ? { parts: look.parts } : {}) } }) === undefined) throw Error('That didn’t work. Try it again.');
  return { say: step < thing.now ? 'This is how it was before' : 'This is how it was after', made: `mark ${m.id}`, undo: () => change({ lay: m }) };
}

/** What a drawing on the map was before, and where it was saved. `read`: looks again. */
export function useDrawn(project: string, m: MapMark) {
  const [thing, setThing] = useState<Drawn | null>(null), nth = useRef(0);
  const read = useCallback(async () => { const mine = ++nth.current, all = await cairvio.drawn.get(project).catch(() => []); if (mine === nth.current) setThing(all.find((x) => x.id === m.of) ?? null); }, [project, m]);
  useEffect(() => { void read(); return () => { nth.current += 1; }; }, [read]);
  return { thing, saved: thing ? isSaved(thing) : false, paged: thing ? isPaged(thing) : false, read };
}
