import { reviewsPage, steamGame } from '../shared/lessons';
import type { Learner } from './lessons';

/** An example without Steam. The game and what is said about it are made up, and say so. */
export const practiceLearner = (pace = 1500): Learner => async (_idea, rivals, signal) => {
  await new Promise<void>((done, fail) => { const t = setTimeout(done, pace); signal.addEventListener('abort', () => { clearTimeout(t); fail(Error('Stopped')); }, { once: true }); });
  const { name, link } = rivals.find((r) => steamGame(r.link)) ?? { name: 'Example kitchen', link: 'https://store.steampowered.com/' }, id = steamGame(link) ?? 0;
  const page = (side: 'praise' | 'complaint') => (id ? reviewsPage(id, side) : link);
  return {
    at: Date.now(), games: [{ name, link, read: 80, good: 900, all: 1000 }], missed: ['Practice reads nothing, so all of this is made up.'],
    lessons: [
      { id: 'lesson-1', side: 'praise', what: 'Cooking together makes them laugh', use: 'Let two people do something at the same time.', game: name, link: page('praise'), said: 14, quote: 'an example of a quote' },
      { id: 'lesson-2', side: 'complaint', what: 'It gets the same after a week', use: 'Bring something new in the second week already.', game: name, link: page('complaint'), said: 9 },
      { id: 'lesson-3', side: 'complaint', what: 'The start explains too much', use: 'Let people begin first, and explain when they ask.', game: name, link: page('complaint'), said: 5 },
    ],
  };
};
