import { isPaged } from '../shared/drawn';
import type { MapMark } from '../shared/mapink';
import type { Do } from '../shared/spoken';
import { setTo } from './callin';
import type { Done } from './hands';
import { pageDrawn, promptDrawn, saveDrawn, stepDrawn } from './useDrawn';

type To = Extract<Do, { do: 'drawing' }>['to'];
/** What the box of a drawing does by hand, for somebody who says it. `id`: how the talk knows the drawing. */
export async function drawingTo(to: To, id: string, m: MapMark, project: string, change: Parameters<typeof saveDrawn>[2]): Promise<Done> {
  if (to === 'save') return saveDrawn(project, m, change);
  // the picture comes into the prompt, but what they say next is still for the map
  if (to === 'prompt') { const done = await promptDrawn(project, m, change); await new Promise((r) => setTimeout(r, 250)); setTo('board'); return done; }
  if (to === 'page') return pageDrawn(project, m, change);
  const thing = (await window.cairvio.drawn.get(project)).find((x) => x.id === m.of) ?? null;
  if (to === 'open page') { if (!thing || !isPaged(thing)) throw Error('There is no page of it yet. Say “make a page of it” first.'); await window.cairvio.drawn.show(project, thing.id); return { say: 'Its page is open in your browser', made: id }; }
  if (!thing || thing.steps.length < 2) throw Error('It only has this one look so far.');
  const step = thing.now + (to === 'earlier' ? -1 : 1);
  if (!thing.steps[step]) throw Error(to === 'earlier' ? 'This is how it began.' : 'This is the newest look of it.');
  return stepDrawn(thing, step, m, change);
}
