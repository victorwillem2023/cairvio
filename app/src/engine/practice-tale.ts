import type { Direction, Loose } from '../shared/tale';
import { toPicture, type Writer } from './tale';

const NEXT: Direction[] = [
  { title: 'Your own light', text: 'You hang your boat’s own lamp as the fifth. The beam reaches far over the sea, and your boat lies dark at the jetty until morning.', say: [{ who: 'oda', as: 'The keeper', line: 'You can’t sail home without it.' }], feel: 'Warm, and a little sad' },
  { title: 'Nearly enough', text: 'Four lanterns burn all night, and go out just before dawn. For the last hour you ring the bell together.', say: [{ who: 'oda', as: 'The keeper', line: 'Nearly is a long night.' }], feel: 'Tense, then tender' },
  { title: 'Someone follows', text: 'You aren’t the only one who heard the bell. A boat scrapes along the jetty, with a fifth lantern in the bow.', say: [{ who: 'bram', as: 'A man in the boat', line: 'Lovely bell. Is there tea?' }], feel: 'A happy surprise' },
];
const FIRST: Direction[] = [
  { title: 'The lamp is out', text: 'The lighthouse goes dark while you tie up your boat. Five lanterns stand on the jetty, and a storm is coming.', say: [{ who: 'oda', as: 'A woman on the stairs', line: 'You have a boat. Good.' }], feel: 'Called for something' },
  { title: 'A borrowed boat', text: 'You wake up in a boat that isn’t yours. One lantern burns in the bow, and somebody wrote your name on it.', say: [], feel: 'Curious, and a bit lost' },
  { title: 'The last guest', text: 'Everyone left the island before the storm. You stayed, because somebody had to feed the light.', say: [{ who: '', line: 'The wind tries the door.' }], feel: 'Alone, and proud of it' },
];
const box = (x: number, y: number, w: number, h: number, fill: string) => ({ d: `M${x} ${y}H${x + w}V${y + h}H${x}Z`, fill });
const PICTURE = toPicture({ points: [box(0, 0, 320, 180, '#1b2b4a'), { d: 'M236 34A14 14 0 1 1 264 34A14 14 0 1 1 236 34Z', fill: '#f3e3b0' }, box(0, 118, 320, 62, '#0f1a30'), { d: 'M40 118L70 82L108 118Z', fill: '#0b1324' }, box(196, 58, 20, 62, '#d9d4c8'), box(193, 48, 26, 12, '#ffd58a'), { d: 'M96 132H156L144 148H108Z', fill: '#7a4a2f' }, box(124, 104, 3, 28, '#caa67a'), box(120, 98, 11, 9, '#ffc861')] });

/** Stands in for the agent in the practice window. */
export function practiceWriter(rest = 1200): Writer {
  const later = <T>(v: T) => new Promise<T>((done) => { setTimeout(() => done(v), rest); });
  return {
    three: (_project, _tale, key) => later(key ? NEXT : FIRST),
    mix: (_project, _tale, _key, _after, [a, b]) => later({ title: a!.title, text: `${a!.text} ${b!.text}`, say: [...a!.say, ...b!.say], feel: a!.feel }),
    read: (_project, t) => later(t.scenes.length > 1 ? [{ kind: 'read', at: t.scenes[0]!.key, title: 'Who lit the first lantern?', text: 'The first scene asks it, and no scene answers it. Let somebody say it near the end.' } satisfies Loose] : []),
    draw: () => later(PICTURE),
  };
}
