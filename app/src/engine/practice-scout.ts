import type { Scout } from './scout';

/** An example without the web. Every product in it is made up, and says so. */
export const practiceScout = (pace = 900): Scout => async (asked, on, signal) => {
  const rest = () => new Promise<void>((done, fail) => { const t = setTimeout(done, pace); signal.addEventListener('abort', () => { clearTimeout(t); fail(Error('Stopped')); }, { once: true }); });
  for (const t of [{ searches: 2, pages: 0 }, { searches: 5, pages: 2 }, { searches: 8, pages: 6 }]) { on(t); await rest(); }
  const own = asked.made[0]?.name;
  return {
    at: Date.now(), crowd: 'busy', crowdWhy: 'This is an example. Many apps plan meals, and few of them ask who cooks.',
    rivals: [
      { name: 'Example planner', link: 'https://example.com/planner', price: 'Free, then €3 a month', near: 'Plans a week of dinners', good: 'A week is filled in two minutes.', bad: 'Only one person can change the plan.' },
      { name: 'Example recipes', link: 'https://example.org/recipes', price: '€20 once', near: 'Makes a shopping list from meals', good: 'The list sorts itself by shop.', bad: 'You have to type every recipe yourself.' },
      { name: 'Example calendar', link: 'https://example.net/calendar', price: '', near: 'What many houses use now', good: 'Everyone has it already.', bad: '', unopened: true },
      { name: 'Example kitchen', link: 'https://store.steampowered.com/app/1/', price: '€10 once', near: 'A game about cooking in turns', good: 'Cooking together makes people laugh.', bad: 'It gets the same after a week.' },
    ],
    gaps: ['Practice searches nothing, so all of this is made up.', 'Apps in other languages than English.'],
    verdicts: {
      fun: { say: 'yes', head: 'Yes, make it.', why: 'You use it at home from the first week, and that is reason enough.' },
      known: { say: 'maybe', head: 'Maybe. Try one day first.', why: 'There are many planners. Only the part about taking turns is different, so find out whether others want that.' },
      earn: { say: 'no', head: 'Not to earn money.', why: 'The others are free or cheap, and nothing here shows that people would pay for one more.' },
    },
    twists: [
      { name: 'Everyone cooks in turn', what: 'The plan also says who cooks, and swaps a turn when someone is late.', why: 'In Example planner only one person can change the plan.', risk: 'It needs the whole house to join in.', idea: 'A dinner plan where everyone in the house gets a turn to cook', rival: 'Example planner' },
      { name: 'No typing', what: 'You take a photo of a recipe and it is in.', why: 'In Example recipes you have to type every recipe yourself.', risk: 'Reading a photo goes wrong sometimes.', idea: 'A dinner plan that fills itself from photos of your recipes', rival: 'Example recipes' },
      ...(own ? [{ name: 'Start from what you have', what: `It builds on ${own}.`, why: 'You made that already.', risk: 'It was made for something else.', idea: `A dinner plan built on ${own}`, made: own }] : []),
    ],
    dropped: 'A social network around recipes. It needs many people before it is any use.',
    test: { do: 'Draw one week with turns on paper and show it to five families.', works: 'Three of the five ask to keep the paper.', stop: 'They say it’s nice and hand it back.' },
    took: { ms: 3 * pace, searches: 8, pages: 6 },
  };
};
