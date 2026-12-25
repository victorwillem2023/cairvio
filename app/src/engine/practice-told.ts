import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { CARDS_FILE } from './chatcards';

// What an agent tells in a drawing, for practice: made up, and as long as in a big project.

const COSTS: [string, string, number, number, number?][] = [['Maps on every screen', 'The map service', 9.5, 95], ['A bigger database', 'The host', 8, 25, 40], ['Sending where a walker is', 'The live service', 15, 140], ['Photos', 'The host', 1.2, 12], ['Mail to friends', 'The mail service', 0, 10], ['Copies of the data', 'The host', 2, 6], ['A look at errors', 'The error service', 0, 26], ['Short links', 'The link service', 0, 5], ['Text messages', 'The phone service', 3, 30], ['Weather for a loop', 'The weather service', 0, 19]];
const JOBS: [string, string[], string?, string?][] = [
  ['You say where you are', ['Places']], ['Is it a city or a village?', ['Places', 'The list', 'Finding loops'], 'two', 'Kinds of places'], ['Look for loops nearby', ['Finding loops']], ['Leave out the ones that are alike', ['Finding loops']], ['How many do you get?', ['The list'], 'flag', 'Kinds of places'],
  ['Put the best one on top', ['Finding loops']], ['Say how long it takes', [], 'none', 'Walking times'], ['Draw them on the map', ['The map']], ['Keep the one you pick', ['Sharing'], 'name', 'Saved routes'],
];
const CARDS = {
  views: { title: 'How friends follow you on a walk', views: {
    options: [{ name: 'A link that updates', says: 'They open it whenever they like' }, { name: 'Live on the map', says: 'They see you move' }, { name: 'A message at the end', says: 'They hear that you are home' }],
    advisors: [
      { role: 'The walker', takes: 'A link that updates', sees: [{ option: 'A link that updates', says: 'One press, and nobody needs an account.' }, { option: 'Live on the map', says: 'Nice to have, but it empties your phone.' }, { option: 'A message at the end', says: 'Too late when something goes wrong.' }] },
      { role: 'Money', takes: 'A link that updates', sees: [{ option: 'A link that updates', says: 'Costs almost nothing, also with many walkers.' }, { option: 'Live on the map', says: 'The most expensive one, and it grows with every walker.' }, { option: 'A message at the end', says: 'A little for each message.' }] },
      { role: 'Privacy', takes: 'A message at the end', sees: [{ option: 'A link that updates', says: 'Anyone with the link sees where you are, so it has to stop by itself.' }, { option: 'Live on the map', says: 'Keeps every step you take.' }, { option: 'A message at the end', says: 'Nobody ever sees where you are.' }] },
    ],
    advise: 'A link that updates', why: 'It does what you asked for with the least work. The link stops when the walk is over, because of what privacy says.', unsure: ['How often friends really look. A small try with ten walkers tells.'] } },
  costs: { title: 'What following a walk would cost', costs: { money: '€', today: 38, rows: COSTS.map(([what, who, now, later, once], i) => ({ what, who, now, later, ...(once ? { once } : {}), ...(i === 4 ? {} : { checked: '2026-12-20' }) })) } },
  stack: { title: 'What I would build it with', stack: {
    rows: [
      ['What people open', 'An app in the browser that you can install', 'You want it on phones, also without internet.', 'You need something only a real phone app can do.'], ['The map', 'An open map', 'You don’t want to pay for every look at it.', 'People ask for photos from above.'], ['Where it runs', 'One small server in Europe', 'You want to look after as little as possible.', 'More than about 10 000 people walk on the same day.'],
      ['Saved routes', 'One database', 'Routes, people and places belong together.', undefined], ['Signing in', 'A link by mail', 'Nobody has to remember a password.', 'A company wants its own way to sign in.'], ['Finding loops', 'Our own code', 'This is what makes your app different.', undefined],
    ].map(([part, choice, why, until]) => ({ part, choice, why, until })), left: [{ what: 'A second server', when: 'When one can’t keep up, which is far from now.' }, { what: 'An app in the store', when: 'When people ask for it by name.' }] } },
  jobs: { title: 'How you get a loop', jobs: { jobs: JOBS.map(([job, home, wrong, to]) => ({ job, home, wrong, to })), end: 'A new kind of place is added in one spot, and the list, the map and the search all know it.' } },
};
type Told = keyof typeof CARDS;
export function toldInPractice(options: Options, kind: Told) {
  const folder = options.additionalDirectories?.[0], { title, ...show } = CARDS[kind];
  if (!folder) return;
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, CARDS_FILE), JSON.stringify([{ title, button: 'shown', show: [show] }]));
}

const ASKED: [RegExp, Told, string][] = [
  [/^\/advise\b/, 'views', 'I’d make a link that updates. One of the three advisors would rather send a message at the end.\n\nNeeded from you: make a card for the link, or talk it over first?'],
  [/^\/estimate\b/, 'costs', 'Most of it is for sending where a walker is. A link that updates every few minutes does nearly the same for a lot less.\n\nNeeded from you: plan the cheap version first?'],
  [/what (?:is|would) (?:it|this) (?:be )?built with/i, 'stack', 'This is what I would build it with, from what you told me.\n\nNeeded from you: a yes, or the row that you want to change.'],
  [/show (?:me )?the shape first/i, 'jobs', 'What a city is gets decided in three places, so they can disagree. I’d give it one place of its own.\n\nNeeded from you: make the three cards?'],
];
const askedFor = (text: string) => ASKED.find(([asks]) => asks.test(text));
export const aboutTold = (text: string) => Boolean(askedFor(text));
export async function* toldTurn(text: string, options: Options, talk: (text: string) => AsyncGenerator<SDKMessage>): AsyncGenerator<SDKMessage> {
  const [, kind, says] = askedFor(text)!;
  toldInPractice(options, kind);
  yield* talk(says);
}
