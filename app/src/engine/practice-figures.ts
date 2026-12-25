import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { chosenInPractice } from './practice-wanted';

// What the tools of the kit leave for the window, in a practice project that has grown big: many cards, and many parts.

function leave(options: Options, kind: string, data: object) {
  const folder = options.additionalDirectories?.[0];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `figure-${kind}.json`), JSON.stringify(data));
}

const LATER = ['The list remembers where you were', 'A loop past a playground', 'Hills in the list', 'Save a loop for offline', 'A bell when you leave the loop', 'Print a loop', 'A shorter way home', 'Loops with a café halfway', 'Show the wind', 'A loop for a wheelchair', 'Your longest walk', 'Colours for quiet roads'];
export function boardInPractice(options: Options) {
  const card = (number: number, title: string, more: object = {}) => [number, { number, title, size: 'medium', type: 'feature', goal: false, why: null, ...more }] as const;
  leave(options, 'board', {
    goal: 'Find a good loop in every city',
    columns: [
      { title: 'In progress', sub: '1 of 3 places taken', groups: [{ cards: [6] }] },
      { title: 'Can start', sub: '2 sessions side by side', groups: [{ title: 'Session 1', command: '/work 1', cards: [1] }, { title: 'Session 2', command: '/work 2 10', cards: [2, 10] }] },
      { title: 'Waits', n: 4, sub: 'for a card it needs', groups: [{ cards: [8, 11, 12, 13] }] },
      { title: 'Later', n: 131, sub: 'best first (12 of 131 shown)', groups: [{ cards: LATER.map((_, i) => 20 + i) }] },
    ],
    cards: Object.fromEntries([
      card(6, 'Share a route with a link'), card(1, 'Show five routes in a city', { goal: true }), card(2, 'The map stays empty after a refresh', { size: 'small', type: 'bug' }), card(10, 'The map jumps when you turn your phone', { size: 'small', type: 'bug' }),
      card(8, 'Pick your favourite of the five', { goal: true, why: 'Needs #1 first' }), card(11, 'Send your favourite to a friend', { why: 'Needs #6 and #8 first' }), card(12, 'A list of loops for a whole weekend', { size: 'large', why: 'Needs #1 first' }), card(13, 'Links that open the app on a phone', { why: 'After #6 (in progress): both change the same part of the app' }),
      ...LATER.map((title, i) => card(20 + i, title)),
    ]),
    links: [{ from: 1, to: 8 }, { from: 1, to: 12 }, { from: 6, to: 11 }, { from: 8, to: 11 }].map(({ from, to }) => ({ from: to, to: from })),
  });
}

const STILL = ['The map', 'Saved routes', 'Sharing', 'Search', 'Weather', 'Your profile', 'Settings', 'Signing in', 'Photos', 'Languages'];
export function changeInPractice(options: Options) {
  leave(options, 'change', {
    topic: 'routes', headline: 'Five loops in a city, three everywhere else',
    verdict: { word: 'Watch', text: 'Finding loops changes often, so check that it still does one thing' },
    line: [{ title: 'Screens', sub: 'you ask for a loop', st: '' }, { title: 'Finding loops', sub: 'picks the best ones', st: 'changed' }, { title: 'The list', sub: 'shows them', st: 'changed' }, { title: 'Saved routes', sub: '', st: '' }],
    parts: [
      { name: 'Finding loops', files: [{ title: 'How many loops you get', st: 'changed' }, { title: 'What counts as a city', st: 'new' }, { title: 'Which loop is best', st: 'changed' }, { title: 'The size of a village', st: 'changed' }, { title: 'The old limit of three', st: 'removed' }, { title: 'Loops that are almost the same', st: 'changed' }] },
      { name: 'The list', files: [{ title: 'Room for five', st: 'changed' }, { title: 'Scrolling on a phone', st: 'changed' }] },
      { name: 'Places', files: [{ title: 'How many people live there', st: 'new' }] },
    ],
    untouched: Array.from({ length: 58 }, (_, i) => STILL[i] ?? `Part ${i + 4}`),
    looks: [{ pill: 'Often changed', text: 'How many loops you get changes a lot (9 times in 3 months): check it still does one job' }],
  });
}

type Say = (text: string) => AsyncGenerator<SDKMessage>;
type Use = (tool: string, input: Record<string, unknown>, output?: string) => AsyncGenerator<SDKMessage>;
const SHAPE = /no agreed shape|\/arch design/i, NEXT = /^\/next\b/, CHANGES = /what (?:does|would) (?:it|this|that) (?:touch|change)/i;
export const aboutFigure = (text: string) => SHAPE.test(text) || NEXT.test(text) || CHANGES.test(text);
export async function* figureTurn(text: string, options: Options, use: Use, talk: Say): AsyncGenerator<SDKMessage> {
  const drawn = 'figure: the window draws it';
  if (SHAPE.test(text)) {
    chosenInPractice(options);
    yield* talk('I chose how to divide the code of your app, and wrote it down as a proposal. Nothing in the app changed.\n\nNeeded from you: a yes to the proposal, or tell me what bothers you.');
  } else if (NEXT.test(text)) {
    yield* use('Bash', { command: 'npm run board -- --next 3 --draw', description: 'Look at your board' }, drawn);
    boardInPractice(options);
    yield* talk('Show five routes in a city comes first: two other cards wait for it.\n\nNeeded from you: start “Show five routes in a city”?');
  } else {
    yield* use('Bash', { command: 'npm run picture -- routes --files src/routes/options.ts', description: 'Draw what the plan changes' }, drawn);
    changeInPractice(options);
    yield* talk('A city would show five loops, and everywhere else keeps three. The map and the saved routes stay as they are.\n\nNeeded from you: a yes to this plan.');
  }
}
