import type { Checked, NameIdea, Seen, Shape } from '../shared/brand';
import type { Designer, Made } from './brand';
import { YOURSELF } from './names';

const dot = (part: string, paint: Shape['paint'], x: number, y: number, r: number): Shape => ({ part, paint, d: `M${x - r} ${y}A${r} ${r} 0 1 1 ${x + r} ${y}A${r} ${r} 0 1 1 ${x - r} ${y}Z` });

/** What an agent would make for the practice project. */
const MADE: Made = {
  letters: '',
  colours: [{ name: 'Paper', value: '#f6f4ee', use: 'main' }, { name: 'Signpost yellow', value: '#f2b705', use: 'accent' }, { name: 'Forest', value: '#1f4d33', use: 'back' }, { name: 'Path green', value: '#2f7d4f', use: 'other' }],
  slogans: [
    { text: 'Three good loops. Pick one.', why: 'Says what’s special: you never drown in choices.' }, { text: 'Out the door in a minute.', why: 'About the feeling. It doesn’t say what the app does.' },
    { text: 'The quiet way round.', why: 'Short and calm. It fits the green, quiet routes.' }, { text: 'Your next loop is around the corner.', why: 'Friendly, but the longest one.' },
  ],
  tone: [
    { rule: 'Say what happens now', better: 'Looking for quiet loops around Bruges.' }, { rule: 'Be honest when it fails', better: 'Couldn’t find that place. Try a bigger town nearby.' }, { rule: 'Talk like someone who knows the way', better: 'A long climb at the end: save some breath.' },
  ],
  logos: [
    { name: 'Horseshoe', why: 'A loop that starts and ends at your door, in the shape of a horseshoe.', good: 'One strong shape that you remember.', bad: 'Some people may think of horse riding.', best: true, shapes: [
      { part: 'Horseshoe', paint: 'main', line: 20, d: 'M31 82C26 74 17 62 17 46A33 33 0 0 1 83 46C83 58 79 66 75 72' },
      ...([[19.4, 58.4], [18.6, 35.8], [32.5, 18], [67.5, 18], [81.4, 35.8], [80.6, 58.4]] as const).map(([x, y]) => dot('Holes', 'back', x, y, 3.4)), dot('End point', 'accent', 68, 87, 9.5)] },
    { name: 'Signpost', why: 'The sign that marks the best loop in the app.', good: 'Says “this way” at once.', bad: 'Many route apps use a sign.', shapes: [
      { part: 'Path', paint: 'main', d: 'M41 44C40 53 57 56 57 64C57 73 27 76 24 94H53C57 83 77 78 77 65C77 54 56 52 55 44Z' }, { part: 'Arrow', paint: 'main', d: 'M43 7H53V13H78L93 26L78 39H12V13H43Z' }, dot('Arrow dot', 'accent', 75, 26, 7.5)] },
    { name: 'Two hills', why: 'The hills on the page where you choose how much you climb.', good: 'Calm, and close to the app you have.', bad: 'Loses its second line when very small.', shapes: [
      { part: 'Far hill', paint: 'main', line: 7, d: 'M30 42C42 40 48 19 61 19S78 38 91 38' }, { part: 'Near hill', paint: 'back', line: 21, d: 'M9 80C24 78 25 48 40 48S55 74 68 74' }, { part: 'Near hill', paint: 'main', line: 12, d: 'M9 80C24 78 25 48 40 48S55 74 68 74' }, dot('End point', 'accent', 86, 70, 10)] },
  ],
};
const NAMES: NameIdea[] = [
  { name: 'Quietloop', why: 'The quiet loops the app looks for.', but: 'Could also be a music app.' }, { name: 'Loopdeck', why: 'Your loops, like a hand of cards.', but: 'It doesn’t sound like going outside.' },
  { name: 'Three Ways Round', why: 'The three loops you choose from.', but: 'Long for under an icon.' }, { name: 'Doorstep Loops', why: 'Every loop starts at your door.', but: 'Two long words to type.' },
];

const rest = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });
export const practiceBrand = (pace = 1600): Designer => ({
  async make() { await rest(pace); return structuredClone(MADE); },
  // the practice agent can do one thing: a line gets thicker, and a filled shape takes the other colour
  async redraw(_folder, logo, part) {
    await rest(pace);
    return logo.shapes.map((s) => (part && s.part !== part ? s : s.line ? { ...s, line: Math.min(26, s.line + 3) } : s.paint === 'back' ? s : { ...s, paint: s.paint === 'main' ? 'accent' : 'main' }));
  },
  async names(_folder, _about, had) { await rest(pace); return NAMES.filter((n) => !had.includes(n.name)); },
  async web() { return { source: 'The web', found: 'unseen', say: 'Not looked up in the practice project.' }; },
});

/** Nothing is looked up in the practice project, and it says so. Two names have an answer, to show how one looks. */
export const practiceCheck = (pace = 700) => async (name: string): Promise<Checked> => {
  await rest(pace);
  const say = 'A made-up answer, to practice with.', at = Date.now(), end = [...['App Store', 'Google Play', 'Steam', 'GitHub', 'npm and PyPI'].map((source): Seen => ({ source, found: 'none', say })), ...YOURSELF(name)];
  if (name === 'Quietloop') return { at, price: { first: 11.81, after: 11.81 }, seen: [{ source: 'The web', found: 'none', say }, { source: '.com', found: 'none', say, free: 'quietloop.example' }, ...end] };
  if (name === 'Loopdeck') return { at, seen: [{ source: 'The web', found: 'near', say }, { source: '.com', found: 'taken', say }, ...end] };
  return { at, seen: [...['The web', '.com', '.app', 'App Store', 'Google Play', 'Steam', 'GitHub', 'npm and PyPI'].map((source): Seen => ({ source, found: 'unseen', say: 'Not looked up in the practice project.' })), ...YOURSELF(name)] };
};
