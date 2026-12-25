import type { Decision, Idea, IdeaStep, Option } from '../shared/types';
import type { Minds } from './ideas';

const step = (kind: IdeaStep['kind'], who: string, say: string, gives = '', where = ''): IdeaStep => ({ who, kind, say, ...(gives ? { gives } : {}), ...(where ? { where } : {}) });
const choice = (about: string, more: Pick<Decision, 'page' | 'where'>, [mine, ...rest]: [what: string, good: string, bad: string][]): Decision =>
  ({ about, ...more, options: [{ what: mine![0], good: mine![1], bad: mine![2], chosen: true as const }, ...rest.map(([what, good, bad]): Option => ({ what, good, bad }))] });

/** What an agent would read in the practice project. */
const IDEAS: Idea[] = [
  {
    name: 'Find a loop', idea: 'Three good loops beat a hundred to choose from',
    steps: [
      step('you', 'You', 'You type a place, like Bruges.', 'Bruges'), step('screen', 'The screens', 'The page asks the route planner for loops around it.', 'a place', 'src/web/page.ts:4'),
      step('outside', 'Loop engine', 'Your other repo finds every loop that starts there.', '40 loops', 'src/routes/score.ts:1'), step('rule', 'Route scores', 'Quiet and green loops get the most points.', 'scores', 'src/routes/score.ts:4'),
      step('result', 'Three loops', 'Only the best three reach the screen, the best one on top.', '', 'src/routes/options.ts:5'),
    ],
    decisions: [
      choice('How many loops do you see?', { page: 'docs/decisions/three-routes.md', where: 'src/routes/options.ts:3' }, [['Always three', 'You choose in seconds', 'Good loops in a city stay hidden'], ['As many as there are', 'Nothing is hidden', 'People doubt and pick none'], ['Three, more in a city', 'Fits a city and a village', 'One more rule to explain']]),
      choice('What makes a loop the best?', { where: 'src/routes/score.ts:4' }, [['Quiet and green count the same', 'Easy to explain', 'A long climb isn’t noticed'], ['You set what matters', 'Fits every rider', 'A screen full of sliders']]),
      choice('Who finds the loops?', { where: 'src/routes/score.ts:1' }, [['Your own loop engine', 'Free, and you decide everything', 'You keep it running yourself'], ['A map service', 'Knows every road from day one', 'Costs money for every search']]),
    ],
  },
  {
    name: 'The best one stands out', idea: 'A signpost, like on a trail',
    steps: [
      step('rule', 'Route scores', 'The loops come in with their points.', '3 loops', 'src/routes/score.ts:4'), step('screen', 'The route list', 'The first one gets the signpost colour.', 'a signpost', 'src/web/page.ts:4'),
      step('result', 'One clear best', 'You see at a glance which one to take.', '', 'src/web/list.ts:1'),
    ],
    decisions: [choice('How does the best one stand out?', { where: 'src/web/styles.css:7' }, [['A yellow signpost', 'Seen at a glance', 'Yellow can mean nothing else'], ['Its place on top', 'Nothing extra to draw', 'Few people notice it']])],
  },
  {
    name: 'Race a loop', idea: 'The same loops, with a clock on them',
    steps: [
      step('you', 'You', 'You pick a loop you rode before.', 'a loop'), step('rule', 'Races', 'It takes the loop from the same list as the planner.', 'your time', 'src/races/list.ts:3'),
      step('data', 'Your times', 'Every ride is kept beside the earlier ones.', 'all rides'), step('result', 'Faster or not', 'You see if you beat your last ride.'),
    ],
    decisions: [choice('Where do your times live?', { where: 'src/races/list.ts:1' }, [['On your own phone', 'Private, and works offline', 'Gone with a lost phone'], ['On your server', 'The same on every device', 'You must guard other people’s data']])],
  },
  {
    name: 'Keep it fast', idea: 'Never do the same work twice',
    steps: [
      step('screen', 'The map', 'The map needs its pictures.', '12 pictures', 'src/web/page.ts:4'), step('data', 'Kept pictures', 'What was drawn before is still there.', '3 new ones', 'src/web/tiles.ts:1'),
      step('outside', 'Map pictures', 'Only the ones that are missing are fetched.', 'the rest', 'src/web/tiles.ts:1'), step('result', 'A map in a blink', 'It shows at once, also on a slow phone.', '', 'src/web/page.ts:4'),
    ],
    decisions: [choice('How long is a picture kept?', { where: 'src/server/app.ts:3' }, [['Until you close the app', 'Never out of date', 'The first map is slow each time'], ['A month', 'Fast from the first second', 'A new road shows up late']])],
  },
];

export const practiceMinds = (pace = 2200): Minds => {
  const rest = () => new Promise((r) => setTimeout(r, pace));
  return {
    async ideas() { await rest(); return structuredClone(IDEAS); },
    async challenge(_folder, _idea, d) {
      await rest();
      const others = d.options.filter((o) => !o.chosen).map(({ chosen: _chosen, ...o }) => o);
      return d.about === 'How many loops do you see?' ? {
        keep: ['In a village a fourth loop is almost the same as the third.', 'One number is the easiest thing to explain.'],
        change: ['Bruges has five loops that score well, and two never show.'],
        ways: [{ what: 'Five in a city, three elsewhere', good: 'The two good ones show up', bad: 'The planner has to know what a city is' }, { what: 'Three, with a button for more', good: 'The list stays short', bad: 'Most people never press it' }],
        advice: 'I’d show five in a city: the loops are there already, and a village stays as calm as it is.',
      } : { keep: [`${d.options[0]!.good}.`], change: [`${d.options[0]!.bad || 'It has more kinds of parts than you need today'}.`], ways: others, advice: 'I’d keep it for now. It works, and little depends on it if you change your mind later.' };
    },
  };
};
