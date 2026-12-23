import { COUNT, type How } from '../shared/storm';
import type { Dreamer, Take } from './storm';

const take = (text: string, more: string, odd = false): Take => ({ text, more, ...(odd ? { odd: true as const } : {}) });
/** What a small model could come up with for the practice project, an app that finds bike loops. */
const TAKES: Record<How, Take[]> = {
  wild: [
    take('The loop that dodges rain', 'It looks where the showers are and bends your route around them while you ride.'),
    take('Ride with your ears', 'No screen: a bell on your left means left, and birds mean you are on the quiet road.'),
    take('Grandma’s loop', 'Flat, a bench every kilometre, and home before the coffee gets cold.'),
    take('Your town as a game board', 'Every street you never rode is grey, and one ride colours it in for good.'),
    take('The bike picks', 'You don’t choose at all. You press go and only find out where you went when you are home.', true),
  ],
  wilder: [
    take('Swap loops with a stranger', 'You ride their favourite loop today and they ride yours, and nobody says who it was.'),
    take('The loop that grows', 'Each week it gets one street longer, without telling you.'),
    take('Lose your way on purpose', 'It hides the map until you are properly lost, then brings you home past the best bakery.', true),
    take('A loop for your cat', 'It follows where your cat goes at night and makes a bike ride of it.', true),
  ],
  more: [
    take('Only the quiet hour', 'The same, but it also picks the hour with the fewest cars.'),
    take('Two for a day out', 'The same for two people who don’t ride equally fast.'),
    take('With a stop halfway', 'The same, with one good place to sit down in the middle.'),
  ],
  mix: [
    take('Follow the dry birds', 'You hear birds on the side where it stays dry, and turn towards them.'),
    take('A map that listens', 'It colours in each street where you heard something worth a stop.'),
    take('The storm choir', 'Riders in the same shower hear each other sing.', true),
  ],
};
/** Another round of the same kind says something else. */
const AGAIN = ['at night', 'in the snow', 'with the whole street', 'without a phone'];

export const practiceDreamer = (pace = 2200): Dreamer => async (_folder, { how, there }) => {
  await new Promise((r) => setTimeout(r, pace));
  return TAKES[how].slice(0, COUNT[how]).map((t) => {
    if (!there.includes(t.text)) return t;
    const twist = AGAIN.find((a) => !there.includes(`${t.text}, ${a}`)) ?? AGAIN[0]!;
    return { ...t, text: `${t.text}, ${twist}` };
  });
};
