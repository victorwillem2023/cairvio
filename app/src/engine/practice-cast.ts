import { soundLook, START, tall, type Look, type Proposal } from '../shared/cast';
import { NUDGES } from '../shared/moves';
import type { Dresser } from './cast';
import type { Mover } from './moves';

const of = (height: number, head: number, shoulders: number, [hat, hair, coat, extra]: string[], [skin, hairs, hats, body, extras]: string[]): Look => soundLook({ height, head, shoulders, shapes: { hat, hair, coat, extra }, colours: { skin, hair: hairs, hat: hats, coat: body, extra: extras } });
const THREE: Proposal[] = [
  { title: 'Small and bright', why: 'The yellow coat stands out in every storm, and the big hat makes them look smaller.', look: of(118, 38, 28, ['rain', 'braids', 'long', 'belt'], ['#e3b695', '#7a3f22', '#e8b02e', '#e8b02e', '#7a4a33']) },
  { title: 'Always on the way', why: 'With the backpack and the short coat you see that they never stay long.', look: of(134, 38, 32, ['wool', 'short', 'short', 'pack'], ['#c98f68', '#2f2320', '#a8432f', '#39507a', '#8a6a3f']) },
  { title: 'From an old tale', why: 'The cape and the point on the head make one tall shape, like someone from a story told by the fire.', look: of(128, 40, 28, ['point', 'curls', 'dress', 'cape'], ['#edc7a8', '#c97b3a', '#4a3a6b', '#5f4f8a', '#2f2748']) },
];
/** Stands in for the agent in the practice window. */
export function practiceDresser(rest = 1200): Dresser {
  const later = <T>(v: T) => new Promise<T>((done) => { setTimeout(() => done(v), rest); });
  return {
    three: () => later(THREE),
    change: (_project, c, key) => { const l = c.people.find((m) => m.key === key)!.look!; return later({ look: l.drawn ? tall(l, l.height + 10) : soundLook({ ...l, shapes: { ...l.shapes, extra: l.shapes.extra === 'scarf' ? 'none' : 'scarf' } }), said: 'This is what an answer looks like. In practice no agent reads your words.' }); },
  };
}
export const practiceMover = (rest = 1200): Mover => (_project, _m, walk) => new Promise((done) => { setTimeout(() => done({ walk: NUDGES[0]![1](walk), said: 'This is what an answer looks like. In practice no agent reads your words.' }), rest); });
