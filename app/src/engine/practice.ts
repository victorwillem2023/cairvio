import { ON_BOARD } from '../shared/feel';
import { aboutPull, pullTurn } from './practice-pulls';
import { aboutPlan, planTurn } from './practice-plan';
import { isDuring } from './pointed';
import { act, READY, readScene, roomPart, writeScene, type Blueprint, type Form, type Material, type Part, type Scene, type Three } from '../shared/scene';
import { notedReel, SONGS, VIDEOS } from './practice-reel';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { PRACTICE_INSIDE } from './practice-menus';
import { dirname, join } from 'node:path';
import type { Options, SDKMessage, SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import type { Advice, Advised, Agent, Card, Extra, Local, Model, Phase, Point, Promised, SessionInfo, Who } from '../shared/types';
import { OTHERWISE } from './decided';
import { aboutFigure, figureTurn } from './practice-figures';
import { formatJson } from '../../../payload/workflow/tools/lib/jsonlayout.mjs';
import { extrasIn } from './asking';
import { patch, type Drawer, type DrawWork } from './draw';
import { advise } from './health';
import { isPointed } from './pointed';
import { lookedIn } from './seen';
import { LOOKS, STOP } from './practice-start';
import { ACCEPTED, LISTED, NEW_SERVICE, OUTSIDE } from './practice-allow';
import { LOOPS_FILE, LOOPS_NOW, LOOPS_PUT_BACK, LOOPS_WAS } from './practice-behave';
import { CLEAR_TILES, CLOSED, CLOSED_KEPT, CLOSED_STEPS, PLACES } from './practice-scripts';
import { takePart } from '../../../src/parts.mjs';
import { layPracticeEffect } from './practice-effects';
import { layPracticePart, layPracticeSystem } from './practice-parts';
import { clearsOut } from './practice-deletes';
import { becomesInPractice, briefInPractice, choiceInPractice, decidedInPractice, followInPractice, gameIdeaInPractice, offerInPractice, piecesInPractice, POSTERS, suggestInPractice, waysInPractice } from './practice-wanted';
import { MISSES, missesTool } from './practice-tool';
import { DRAWS_ONE, drawsOne, HAS_ONE, hasOne } from './practice-worth';
import { EARLIER_SPIKE, spikeTurn } from './practice-spike';
import { firstTurn } from './practice-first';
import type { Asked } from './grow';
import type { Promiser, Sturdy } from './promises';
import type { Reader } from './reader';
import type { SecondLook } from './second';
import type { Tools } from './session';
import type { Tester } from './trying';
import type { Ways } from './ways';
import { toStory, type Teller } from './story';
import type { AgentQuery } from './session';
import { notedSprite, SPRITES } from './practice-sprites';

/**
 * A practice agent: it plays one card from plan to push without Claude, a repo or a network. The program shows it with --demo,
 * and the tests drive it. It sends the same messages the real agent does.
 */
const PRACTICE_CARDS: Card[] = [
  { number: 1, title: 'Show five routes in a city', labels: ['feature'], column: 'Ready', summary: 'A city has more good loops than the three you see now. Show each one on the map too.' },
  { number: 2, title: 'The map stays empty after a refresh', labels: ['bug'], column: 'Ready', summary: 'Refresh the page and the map is gone.' },
  { number: 6, title: 'Share a route with a link', labels: ['feature'], column: 'In progress', summary: 'Send a loop to a friend.' },
  { number: 7, title: 'A dark map at night', labels: ['ui'], column: 'Waiting for your check', summary: 'The map follows the sun.' },
  { number: 8, title: 'Pick your favourite of the five', labels: ['feature'], column: 'Blocked', summary: 'Keep the loop you like best.' },
  { number: 3, title: 'Practise the plan limit', labels: ['practice'], column: 'Backlog', summary: 'See what happens when your plan runs out halfway.' },
  { number: 4, title: 'Practise a stop halfway', labels: ['practice'], column: 'Backlog', summary: 'See what happens when the agent closes by itself.' },
  { number: 5, title: 'Practise signing in again', labels: ['practice'], column: 'Backlog', summary: 'See what happens when Claude no longer knows you.' },
  { number: 9, title: 'Practise the same mistake', labels: ['practice'], column: 'Backlog', summary: 'See what happens when the agent keeps failing the same way.' },
];

/** The practice board follows what the person does in the practice sessions, like the real one follows the agents. */
/** What is on the board of the engine the practice project is built on. */
export const practiceEngineCards: Card[] = [
  { number: 1, title: 'Loops that avoid busy roads', labels: ['feature'], column: 'Ready', summary: 'A quiet road counts more than a short one.' },
  { number: 2, title: 'A loop starts on the wrong side of a river', labels: ['bug'], column: 'Backlog', summary: 'It picks the nearest road, also across the water.' },
];
/** The practice board takes a card too, until the program closes. */
export function practiceCard({ title, body }: { title: string; body: string }): number {
  const number = 1 + Math.max(...PRACTICE_CARDS.map((c) => c.number));
  PRACTICE_CARDS.push({ number, title, labels: ['feature'], summary: body.replace(/^\*\*.*?\*\* /, '').split('\n')[0]!, column: 'Ready' });
  return number;
}

export const practiceUncard = (number: number) => { const at = PRACTICE_CARDS.findIndex((c) => c.number === number); if (at >= 0) PRACTICE_CARDS.splice(at, 1); };
export function practiceBoard(sessions: SessionInfo[]): { cards: Card[]; advice: Advice } {
  const own = (c: Card) => sessions.find((s) => s.card === c.number);
  const cards = PRACTICE_CARDS.filter((c) => !own(c)?.stages.includes('push')).map((c) => (own(c) ? { ...c, column: 'In progress' } : c));
  const doing = cards.filter((c) => c.column === 'In progress').map((c) => c.number), free = [1, 2].filter((n) => !doing.includes(n));
  return {
    cards,
    advice: {
      goal: { name: 'Better routes in a city', done: 3 + PRACTICE_CARDS.length - cards.length, total: 8 },
      order: [{ number: 1, reasons: ['Opens 1 more', 'High value', 'Medium'] }, { number: 2, reasons: ['Bug', 'Small'] }].filter((o) => !doing.includes(o.number)),
      urgent: [], unlocked: [], waits: { 8: [1] }, elsewhere: {}, places: { taken: doing.length, of: 3 }, ...(free.length > 1 ? { beside: free } : {}),
    },
  };
}

/** What Cairvio would print about the practice project, read the same way as the real thing. */
export const practiceHealth = async (): Promise<Advised[]> => advise({
  health: 'what the code says to work on, best first:\n1. The option picker (src/routes/options.ts) came back in 3 repairs (#12, #15, #19) right after a feature changed it, and changed in 9 of the last 20 ships\n   why: reshape once instead of patching again\n',
  fit: '6 modules; 1 change to the map approved in 90 days\n0 proposals waiting for the owner\nthe map still fits', proposals: '', drift: '',
});

/** What Cairvio would print about the practice change: which proof it needs, and how fast the page is. */
export const practiceKit = (pace = 2600): Asked => async (_folder, [command]) => {
  if (command === 'verify') return JSON.stringify({ phase: 'prototype', required: [{ id: 'gate' }, { id: 'check:page weight' }, { id: 'check:speed' }], reusable: { mode: 'files' }, questions: [] });
  await new Promise((r) => setTimeout(r, pace));
  return command === 'perfbudget' ? 'page weight (index): 184 KB of 250 KB (compressed)\n' : 'speed (index): first screen 612 ms, usable 1.1 s (a slow phone on slow 4G)\n';
};

/** How the practice change works, for the picture that moves. */
export const practiceTeller = (pace = 2000): Teller => async () => {
  await new Promise((r) => setTimeout(r, pace));
  const ask = { from: 'You', to: 'The screens', carries: 'Bruges', many: 0, say: 'You type a place.' };
  const find = { from: 'The screens', to: 'The route planner', carries: 'Bruges', many: 0, say: 'The planner looks for loops around it.' };
  return toStory({ points: [
    ...[ask, find, { from: 'The route planner', to: 'The screens', carries: '3 routes', many: 3, say: 'Three routes come back, wherever you are.' }, { from: 'The screens', to: 'You', carries: '3 routes', many: 3, say: 'You pick one of three.' }].map((p) => ({ ...p, side: 'before' })),
    ...[ask, find, { from: 'The route planner', to: 'The route planner', carries: 'A city?', many: 0, say: 'It sees that Bruges is a city, with more good loops.' }, { from: 'The route planner', to: 'The screens', carries: '5 routes', many: 5, say: 'Five routes come back, the best one first.' }, { from: 'The screens', to: 'You', carries: '5 routes', many: 5, say: 'You pick one of five.' }].map((p) => ({ ...p, side: 'now' })),
  ] });
};

/** Two other ways for any point of the practice plan. */
export const practiceWays = (pace = 1200): Ways => async () => {
  await new Promise((r) => setTimeout(r, pace));
  return [
    { what: 'Show four routes, so all fit on a phone', good: 'Nobody has to scroll', bad: 'One good loop stays hidden' },
    { what: 'Show three, with a button for more', good: 'The list stays short', bad: 'Most people never press it' },
  ];
};

/** What the other agent sees in the practice change, until the practice agent repaired it. */
export const practiceSecond = (pace = 2400): SecondLook => async ({ patch }) => {
  await new Promise((r) => setTimeout(r, pace));
  return patch.includes('checked') ? [] : [
    { what: 'A city without a name stops the app instead of showing three routes.', why: 'howMany reads place.name before it knows there is a place. Give back the usual three when the place is missing.', where: 'src/routes/options.ts:4', weight: 'fix' },
    { what: 'The test would still pass if the best route came last.', why: 'It counts the routes and never looks at their order.', where: 'tests/options.test.ts:3', weight: 'advice' },
  ];
};

/** What the practice plan promises. The card asked for one thing more, and the plan forgot it until the person says so. */
export const practicePromiser = (pace = 900): Promiser => async (_folder, plan) => {
  await new Promise((r) => setTimeout(r, pace));
  return [
    { say: 'A city shows five routes' }, { say: 'Outside a city you still get three' }, { say: 'The best one stays on top', point: 'The best one stays on top.' }, { say: 'On a phone you scroll to the last two', point: 'On a phone you scroll to the last two.' },
    { say: ON_MAP, ...(plan.includes('on the map') ? {} : { asked: true as const }) },
  ].map((p, i) => ({ id: `p${i + 1}`, ...p }));
};
/** When the practice promises must still be true. */
export const practiceSturdy = (pace = 1200): Sturdy => async (_folder, _plan, _asked, promises) => {
  await new Promise((r) => setTimeout(r, pace));
  return promises.map((p) => (p.say === 'A city shows five routes' ? ['Also in a city with only two good routes: then you see two', 'Also when the place has no name'] : p.say === 'The best one stays on top' ? ['Also after you go back and open the city again'] : []));
};
const ON_MAP = 'Each route shows on the map';

/** The practice reader finds one difference in the change, and none once the practice agent settled it. */
export function practiceReader(pace = 1600): Reader {
  const rest = () => new Promise((r) => setTimeout(r, pace));
  const work: Point[] = [
    { asked: 'A city shows five routes.', does: 'A city shows five routes.', state: 'same', where: 'src/routes/options.ts:2' },
    { asked: 'The best one stays on top.', does: 'The best route comes first.', state: 'same', where: 'src/routes/options.ts:5' },
    { asked: 'Outside a city you still get three.', does: 'Outside a city you still get three.', state: 'same', where: 'src/routes/options.ts:5' },
    { asked: '', does: 'A route you saw stays the same for a minute, also after the roads change.', state: 'extra', where: 'src/server/app.ts:2' },
  ];
  return {
    async facts() { return []; },
    async work({ patch, asked, promises }) { await rest(); if (promises?.length) return practicePoints(promises, patch.includes('cacheSeconds'), asked.includes(work[3]!.does) ? null : work[3]!); return patch.includes('cacheSeconds') && !asked.includes(work[3]!.does) ? work : work.slice(0, 3); },
    async page(_folder, path) {
      await rest();
      return /routes/.test(path) ? [
        { asked: 'You always get three routes.', does: 'You always get three routes.', state: 'same', where: 'src/routes/options.ts:1' },
        { asked: 'A quiet route scores highest.', does: 'Quiet and green count the same.', state: 'differs', where: 'src/routes/score.ts:1' },
        { asked: 'You can hide busy roads.', does: '', state: 'missing' },
      ] : [];
    },
  };
}

/** Every promise beside the practice change. Nobody could tell about the map from the code alone, so that one waits for its film. */
function practicePoints(promises: Promised[], first: boolean, extra: Point | null): Point[] {
  const does: Record<string, Omit<Point, 'asked' | 'promise'>> = {
    'A city shows five routes': { does: 'A city shows five routes.', state: 'same', where: 'src/routes/options.ts:4', test: { name: 'Bruges shows five routes, best first', at: 'tests/options.test.ts', off: { file: 'src/routes/options.ts', find: 'const MAX_IN_CITY = 5;', how: 'number', number: 3 } } },
    'Outside a city you still get three': { does: 'Outside a city you still get three.', state: 'same', where: 'src/routes/options.ts:7' },
    'The best one stays on top': { does: 'The best route comes first.', state: 'same', where: 'src/routes/options.ts:7' },
    'On a phone you scroll to the last two': first ? { does: 'On a phone the last two are left out.', state: 'differs', where: 'src/web/list.ts:3' } : { does: 'On a phone you scroll to the last two.', state: 'same', where: 'src/web/list.ts:3' },
  };
  return [...promises.flatMap((p): Point[] => { const d = does[p.say] ?? (p.say === ON_MAP ? null : { does: p.say, state: 'same' as const, where: 'src/routes/options.ts:4' }); return d ? [{ asked: p.say, ...d, promise: p.id }] : []; }), ...(first && extra ? [extra] : [])];
}

const STRONG = '  // the best one has to be on top\n';
/** The practice test misses the mistake until the agent made it stronger. */
export const practiceGuard = (pace = 1600): NonNullable<Tools['guard']> => async (project, c, list) => {
  await new Promise((r) => setTimeout(r, pace));
  const test = execFileSync('git', ['show', `${c.tree}:tests/options.test.ts`], { cwd: project, encoding: 'utf8', windowsHide: true });
  return Object.fromEntries(list.map((w) => [w.promise, { state: test.includes(STRONG) ? 'caught' : 'missed' } as const]));
};

/** Two things to watch in the practice app. */
export const practiceTester = (pace = 1600): Tester => async ({ promises = [] }) => {
  const proves = (say: string) => { const p = promises.find((x) => x.say === say); return p ? { proves: [p.id] } : {}; };
  await new Promise((r) => setTimeout(r, pace));
  return [
    { name: 'A city shows five routes', page: '/', ...proves('A city shows five routes'), steps: [
      { do: 'see', on: 'Loops in Bruges', say: 'Open the routes for Bruges' }, { do: 'see', on: 'Along the canals', say: 'The best one is on top' },
      { do: 'see', on: 'Through the parks', say: 'There is a fourth one' }, { do: 'see', on: 'The long way to Damme', say: 'And a fifth' },
    ] },
    { name: 'A new route shows on the map', page: '/', ...proves(ON_MAP), steps: [
      { do: 'press', on: 'Through the parks', say: 'Press the fourth route' }, { do: 'press', on: 'The long way to Damme', say: 'Press the fifth route' }, { do: 'see', on: 'The long way to Damme', say: 'Only that route lights up' },
    ] },
  ];
};

/** The practice pencil draws the same three screens each time, and does a note by making the part it is about stand out. */
export function practiceDrawer(pace = 1100): Drawer {
  const rest = () => new Promise((r) => setTimeout(r, pace));
  return async (w) => {
    w.doing(w.looks ? 'Thinking of three looks' : w.from && !w.three ? 'Working out the change' : 'Looking at your app');
    await rest();
    const sheets = w.shape === 'scene' ? w.style === 'cartoon' ? CARTOON : ROOMS : w.shape === 'sprite' ? SPRITES : w.shape === 'own' ? POSTERS : w.shape === 'video' ? VIDEOS : w.shape === 'music' ? SONGS : SKETCHES;
    for (const [i, sheet] of (w.looks && w.words.includes(ON_BOARD) ? LOOKS.slice(0, 1) : w.looks ? LOOKS : w.three ? sheets : []).entries()) {
      if (w.stop.signal.aborted) return;
      w.doing(`Drawing ${w.looks ? 'look' : 'version'} ${'ABC'[i]}`);
      await rest();
      await w.show({ ...sheet, letter: 'ABC'[i]! });
    }
    if (w.three) return;
    if (!w.from) {
      w.doing('Drawing it');
      await rest();
      if (!w.stop.signal.aborted) await w.show({ ...(sheets === SKETCHES ? SKETCHES[1]! : sheets[0]!), letter: 'A' });
      return;
    }
    w.doing(w.better ? 'Looking at your pick with a strict eye' : 'Changing it');
    await rest();
    if (w.stop.signal.aborted) return;
    if (w.better) { await w.show(w.from); return; }
    if (w.shape === 'scene') { await w.show({ ...w.from, html: noted(w.from.html, w.notes) }); return; }
    if (w.shape === 'sprite') { await w.show({ ...w.from, html: notedSprite(w.from.html, w.notes) }); return; }
    if (w.shape === 'video' || w.shape === 'music') { await w.show({ ...w.from, html: notedReel(w.from.html, w.notes.map((n) => n.at ?? [])) }); return; }
    // a look has other colours than the sketches, so there the whole picture changes colour
    if (!/--go: #1f7a4d/.test(w.from.html)) { await w.show({ ...w.from, html: w.from.html.replace('</style>', 'body{filter:hue-rotate(150deg)}</style>') }); return; }
    await w.show({ ...w.from, html: patch(w.from.html, ['#a9cfe0', '#25404c'].map((c) => ({ find: `--go: #1f7a4d; --water: ${c}`, replace: `--go: #b04e14; --water: ${c}` })).filter((c) => w.from!.html.includes(c.find))) });
  };
}

/** In practice each thing with a note grows and turns, so you see that it was done. Without notes the light gets warmer. */
function noted(text: string, notes: DrawWork['notes']): string {
  let s = readScene(text);
  const ids = notes.flatMap((n) => n.at?.[0] ?? []).filter((id) => !roomPart(id));
  for (const n of notes) { const part = roomPart(n.at?.[0] ?? 1), colour = /#[\da-f]{6}/.exec(n.like?.measured ?? '')?.[0] ?? '#7a5233'; if (part) s = act(s, { do: 'room', part, to: `like-${colour.slice(1)}`, own: stuff('As in your picture', colour, { grain: part === 'floor' ? 'wood' : 'none' }) }); }
  for (const id of ids) s = act(act(s, { do: 'size', id, by: 1.25 }), { do: 'turn', id, by: 20 });
  if (!notes.length) for (const key of Object.keys(s.effects)) if (s.effects[key]!.kind === 'glow') s = act(s, { do: 'effect', key, set: { colour: '#ff9d4d', amount: 0.9 } });
  return writeScene(s);
}
const part = (form: Form, size: Three, at: Three, material: string, turn: Three = [0, 0, 0]): Part => ({ form, size, at, turn, material });
const stuff = (name: string, colour: string, more: Partial<Material> = {}): Material => ({ name, colour, metal: 0, rough: 0.7, clear: 0, shine: 0, grain: 'none', photo: null, ...more });
const HOME: Omit<Scene, 'things' | 'last'> = {
  style: 'soft',
  room: { size: [5.4, 2.6, 4.4], floor: 'oak', walls: 'plaster' },
  materials: {
    oak: READY.oak!, brass: READY.brass!, plaster: stuff('Plaster', '#d9d3c7', { rough: 0.95 }), linen: stuff('Linen shade', '#f3dcae', { rough: 0.9, shine: 0.6, grain: 'cloth' }), wool: stuff('Green wool', '#4f6b5c', { rough: 1, grain: 'cloth' }),
    pillow: stuff('Ochre cotton', '#c98f3c', { rough: 1, grain: 'cloth' }), rug: stuff('Rug', '#a7492f', { rough: 1, grain: 'cloth' }), clay: stuff('Clay', '#b4623f', { rough: 0.85 }), leaf: stuff('Leaf', '#3f7a48', { rough: 0.8 }), cup: stuff('Porcelain', '#f1efe9', { rough: 0.25 }), bulb: stuff('Bulb', '#fff0c8', { shine: 1 }),
  },
  effects: {
    'warm-glow': { name: 'Warm glow', kind: 'glow', colour: '#ffc777', amount: 0.65, size: 1.7, speed: 1 },
    steam: { name: 'Steam', kind: 'smoke', colour: '#ffffff', amount: 0.4, size: 0.4, speed: 0.7 },
  },
  blueprints: {
    'floor-lamp': { name: 'Floor lamp', does: 'On when the real lamp is on', model: null, effects: [{ effect: 'warm-glow', at: [0, 1.5, 0] }], parts: [part('cylinder', [0.34, 0.03, 0.34], [0, 0, 0], 'brass'), part('cylinder', [0.03, 1.42, 0.03], [0, 0.03, 0], 'brass'), part('ball', [0.1, 0.12, 0.1], [0, 1.43, 0], 'bulb'), part('shade', [0.46, 0.32, 0.46], [0, 1.35, 0], 'linen')] },
    sofa: { name: 'Sofa', does: '', model: null, effects: [], parts: [part('box', [2.1, 0.26, 0.92], [0, 0.12, 0], 'wool'), part('box', [2.1, 0.46, 0.24], [0, 0.36, -0.34], 'wool'), part('box', [0.22, 0.28, 0.92], [-1.02, 0.34, 0], 'wool'), part('box', [0.22, 0.28, 0.92], [1.02, 0.34, 0], 'wool'), part('box', [0.88, 0.14, 0.62], [-0.45, 0.38, 0.1], 'wool'), part('box', [0.88, 0.14, 0.62], [0.45, 0.38, 0.1], 'wool'), part('box', [0.42, 0.4, 0.14], [-0.66, 0.5, -0.1], 'pillow', [-14, 12, 0]), ...[-0.95, 0.95].map((x) => part('box', [0.06, 0.12, 0.7], [x, 0, 0], 'oak'))] },
    table: { name: 'Coffee table', does: '', model: null, effects: [{ effect: 'steam', at: [0.18, 0.46, 0.05] }], parts: [part('cylinder', [0.9, 0.04, 0.9], [0, 0.34, 0], 'oak'), part('cylinder', [0.05, 0.34, 0.05], [0.25, 0, 0.18], 'oak'), part('cylinder', [0.05, 0.34, 0.05], [-0.25, 0, 0.18], 'oak'), part('cylinder', [0.05, 0.34, 0.05], [0, 0, -0.3], 'oak'), part('cylinder', [0.09, 0.09, 0.09], [0.18, 0.38, 0.05], 'cup')] },
    rug: { name: 'Rug', does: '', model: null, effects: [], parts: [part('box', [2.6, 0.015, 1.8], [0, 0, 0], 'rug')] },
    plant: { name: 'Plant', does: 'Says when it wants water', model: null, effects: [], parts: [part('cylinder', [0.34, 0.3, 0.34], [0, 0, 0], 'clay'), part('ball', [0.5, 0.6, 0.5], [0, 0.34, 0], 'leaf'), part('ball', [0.36, 0.42, 0.36], [0.16, 0.7, 0.05], 'leaf'), part('ball', [0.32, 0.4, 0.32], [-0.14, 0.76, -0.06], 'leaf')] },
  },
};
const room = (over: Partial<Scene>, ...at: [blueprint: string, x: number, z: number, turn?: number, y?: number][]): string => writeScene({ ...HOME, things: at.map(([blueprint, x, z, turn = 0, y = 0], i) => ({ id: i + 1, blueprint, at: [x, y, z], turn, scale: 1, on: true })), last: at.length, ...over });
const LIVING: Parameters<typeof room>[1][] = [['floor-lamp', -1.75, -1.5], ['sofa', 0, -1.45], ['rug', 0, 0.1], ['table', 0, 0, 0, 0.015], ['plant', 2.1, -1.6]];
const ROOMS = [
  { name: 'The living room', idea: 'One room up close, as you walk into it.', html: room({}, ...LIVING) },
  { name: 'Seen from above', idea: 'The room without walls, so nothing stands in front of a lamp.', html: room({ room: null }, ...LIVING, ['floor-lamp', 1.75, 0.9]) },
  { name: 'Only the lamps', idea: 'Just what you can switch, big enough to press.', html: room({ room: null }, ['floor-lamp', -0.8, 0], ['floor-lamp', 0, 0], ['floor-lamp', 0.8, 0]) },
];

/** The same room with models that come with the program, so practice needs no web. */
const model = (name: string, kit: string, more: Partial<Blueprint> = {}): Blueprint => ({ name, does: '', model: { from: 'kaykit', name: kit, title: name, changed: {} }, parts: [], effects: [], ...more });
const cartoon = (over: Partial<Scene>, ...at: Parameters<typeof room>[1][]): string => room({
  style: 'cartoon',
  materials: { floor: stuff('Honey floor', '#dba86c', { rough: 0.85 }), wall: stuff('Mint wall', '#7fb7a6', { rough: 0.9 }), blanket: stuff('Coral blanket', '#e2705a', { grain: 'cloth', rough: 1 }) },
  room: { size: [5, 2.4, 4], floor: 'floor', walls: 'wall' },
  effects: HOME.effects,
  blueprints: {
    'floor-lamp': model('Floor lamp', 'lamp_standing', { does: 'On when the real lamp is on', effects: [{ effect: 'warm-glow', at: [0, 1.45, 0] }] }),
    // a found sofa with a part of our own on it
    sofa: model('Sofa', 'couch_pillows', { parts: [part('box', [0.5, 0.05, 0.62], [0.35, 0.44, 0.12], 'blanket')] }),
    table: model('Coffee table', 'table_low'), rug: model('Rug', 'rug_oval_A'), plant: model('Plant', 'cactus_medium_A', { does: 'Says when it wants water' }), chair: model('Armchair', 'armchair_pillows'), frame: model('Picture', 'pictureframe_large_A'),
  },
  ...over,
}, ...at);
const COSY: Parameters<typeof room>[1][] = [['floor-lamp', -2, -1.5], ['sofa', 0, -1.4], ['rug', 0, 0.15], ['table', 0, 0.15, 0, 0.07], ['plant', 2.05, -1.55], ['chair', -1.75, 0.3, 90], ['frame', 1.5, -1.93, 0, 1.1]];
const CARTOON = [
  { name: 'The cosy room', idea: 'Everything you can switch, in a room you want to sit in.', html: cartoon({}, ...COSY) },
  { name: 'Without walls', idea: 'You see every thing, from every side.', html: cartoon({ room: null }, ...COSY.slice(0, 6)) },
  { name: 'Only the lamps', idea: 'Just what you can switch, big enough to press.', html: cartoon({ room: null }, ['floor-lamp', -0.8, 0], ['floor-lamp', 0, 0], ['floor-lamp', 0.8, 0]) },
];

const LOOPS: [name: string, km: string, time: string, climb: string, path: string][] = [
  ['Forest loop', '12.4 km', '1 h 08', '34 m', 'M60 150C40 60 170 30 230 80S330 190 220 200 80 220 60 150'],
  ['Canal loop', '9.7 km', '53 min', '11 m', 'M90 170C80 110 150 90 210 110S300 170 230 190 100 210 90 170'],
  ['Past the old mill and back along the river', '15.8 km', '1 h 27', '62 m', 'M50 120C70 40 250 20 310 90S290 230 180 215 30 200 50 120'],
];
const sketch = (body: string, css: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pick a route</title><style>
:root { --paper: #f6f4ec; --card: #ffffff; --ink: #1d2a22; --soft: #5d6b62; --line: #d9d6c8; --go: #1f7a4d; --water: #a9cfe0; --wood: #cfe0c4; --sun: #f2b63c; --corner: 14px; }
:root[data-theme='dark'] { --paper: #131a16; --card: #1c2620; --ink: #eef3ee; --soft: #a3b1a8; --line: #2f3d34; --go: #1f7a4d; --water: #25404c; --wood: #22352a; --sun: #f2b63c; }
* { box-sizing: border-box; } body { margin: 0; min-height: 100vh; background: var(--paper); color: var(--ink); font: 16px/1.45 system-ui, sans-serif; } h1, h2, p, ul { margin: 0; padding: 0; list-style: none; }
h1 { font-size: 34px; line-height: 1.1; letter-spacing: -.02em; } h2 { font-size: 19px; } .soft { color: var(--soft); } svg { display: block; } a, button { color: inherit; }
.go { border: 0; border-radius: var(--corner); padding: 15px 26px; background: var(--go); color: #fff; font: 600 17px system-ui, sans-serif; }
.water { stroke: var(--water); fill: none; stroke-width: 22; } .wood { fill: var(--wood); } .way { stroke: var(--go); fill: none; stroke-width: 5; stroke-linecap: round; }
${css}
@media (max-width: 600px) { h1 { font-size: 28px; } .go { width: 100%; } }
</style></head><body>${body}</body></html>`;
const chart = (way: string, extra = '') => `<svg data-part="Map" viewBox="0 0 360 240" preserveAspectRatio="xMidYMid slice" ${extra}><circle class="wood" cx="110" cy="70" r="70"/><circle class="wood" cx="290" cy="190" r="60"/><path class="water" d="M-20 210C90 170 150 240 230 150S330 60 390 70"/><path class="way" d="${way}"/></svg>`;
const SKETCHES = [
  { name: 'Signposts', idea: 'You choose by the numbers, like on a sign along the road.', html: sketch(`
<main><header><h1 data-part="Title">Three ways round Bruges</h1><p class="soft">Start at the station, 19 degrees and dry until six.</p></header>
<ul>${LOOPS.map(([name, km, time, climb], i) => `<li data-part="${name}" class="${i ? '' : 'best'}"><b data-part="Distance">${km}</b><div><h2>${name}</h2><p class="soft">${time} and ${climb} up</p></div><span class="arrow" aria-hidden="true"></span></li>`).join('')}</ul>
<button class="go" data-part="Start button">Take the forest loop</button></main>`, `main { max-width: 860px; margin: 0 auto; padding: 72px 28px; display: grid; gap: 30px; } li { display: flex; align-items: center; gap: 26px; padding: 22px 0; border-top: 2px solid var(--line); } li b { flex: 0 0 170px; font-size: 38px; letter-spacing: -.03em; } li div { flex: 1; } .best b { color: var(--go); } .arrow { width: 14px; height: 14px; border: solid var(--soft); border-width: 3px 3px 0 0; transform: rotate(45deg); margin-right: 8px; } .go { justify-self: start; }
@media (max-width: 600px) { main { padding: 34px 18px; gap: 20px; } li { gap: 14px; padding: 16px 0; } li b { flex-basis: 104px; font-size: 25px; } }`) },
  { name: 'Map first', idea: 'You see where it goes before you read anything.', html: sketch(`
<main>${chart(LOOPS[0]![4], 'class="map"')}<section data-part="Route card"><h1 data-part="Title">${LOOPS[0]![0]}</h1><p class="facts"><b data-part="Distance">${LOOPS[0]![1]}</b><span>${LOOPS[0]![2]}</span><span>${LOOPS[0]![3]} up</span></p><button class="go" data-part="Start button">Take this one</button><ul>${LOOPS.slice(1).map(([name, km]) => `<li data-part="${name}"><span>${name}</span><b>${km}</b></li>`).join('')}</ul></section></main>`, `main { position: relative; min-height: 100vh; } .map { position: absolute; inset: 0; width: 100%; height: 100%; } section { position: absolute; left: 40px; bottom: 40px; width: 400px; padding: 26px; border-radius: 20px; background: var(--card); box-shadow: 0 14px 44px rgb(0 0 0 / 18%); display: grid; gap: 16px; } .facts { display: flex; gap: 18px; color: var(--soft); } .facts b { color: var(--ink); } li { display: flex; justify-content: space-between; gap: 14px; padding: 11px 0; border-top: 1px solid var(--line); }
@media (max-width: 600px) { .map { height: 52%; } section { left: 0; right: 0; bottom: 0; width: auto; border-radius: 22px 22px 0 0; padding: 22px 18px; } }`) },
  { name: 'The climb', idea: 'The hills tell you which one fits your legs today.', html: sketch(`
<main><h1 data-part="Title">How much climbing today?</h1><div class="hills">${LOOPS.map(([name, km, time, climb], i) => `<article data-part="${name}"><svg data-part="Hills" viewBox="0 0 300 130" preserveAspectRatio="none"><path fill="${['var(--go)', 'var(--water)', 'var(--sun)'][i]}" d="${['M0 130V96L60 78 120 92 180 60 240 86 300 74V130Z', 'M0 130V112L90 104 170 114 240 106 300 110V130Z', 'M0 130V88L50 40 110 74 170 14 230 66 300 38V130Z'][i]}"/></svg><b data-part="Climb">${climb}</b><h2>${name}</h2><p class="soft">${km}, ${time}</p></article>`).join('')}</div><button class="go" data-part="Start button">Take the forest loop</button></main>`, `main { max-width: 1120px; margin: 0 auto; padding: 72px 28px; display: grid; gap: 34px; } .hills { display: grid; grid-template-columns: repeat(3, 1fr); gap: 34px; align-items: end; } article { display: grid; gap: 5px; } article svg { width: 100%; height: 190px; } article b { margin-top: 12px; font-size: 40px; letter-spacing: -.03em; } .go { justify-self: start; }
@media (max-width: 600px) { main { padding: 34px 18px; gap: 22px; } .hills { grid-template-columns: 1fr; gap: 18px; } article svg { height: 74px; } article b { font-size: 28px; margin-top: 6px; } }`) },
];

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` as const;
const said = new Map<string, number>();
const signedIn = new Set<string>();
export const practiceSignIn = async () => { for (const id of said.keys()) signedIn.add(id); return true; };

/** `lay`: adds a plugin the practice agent made, the way an agent does it. */
export function practice(pace = 350, lay: (project: string, folder: string) => Promise<unknown> = async () => undefined): AgentQuery {
  return ({ prompt, options }) => {
    const stop = { now: false };
    const line: SDKUserMessage[] = [];
    const play = run(prompt, options ?? {}, pace, stop, line, lay);
    return Object.assign(play, {
      interrupt: async () => { stop.now = true; return undefined; },
      cancelAsyncMessage: async (id: string) => { const at = line.findIndex((m) => m.uuid === id); if (at >= 0) line.splice(at, 1); return at >= 0; },
      setModel: async () => undefined,
      supportedModels: async () => [{ value: 'default', displayName: 'Practice', description: '', resolvedModel: 'practice' }, { value: 'quick', displayName: 'Practice, quicker', description: '' }],
    });
  };
}

/** What came in, one by one. `line` holds what waits. */
async function* inTurn(prompt: AsyncIterable<SDKUserMessage>, line: SDKUserMessage[]): AsyncGenerator<SDKUserMessage> {
  let wake = () => {}, over = false;
  void (async () => { for await (const m of prompt) { line.push(m); wake(); } over = true; wake(); })();
  while (line.length || !over) { const m = line.shift(); if (m) yield m; else await new Promise<void>((r) => { wake = r; }); }
}

async function* run(prompt: AsyncIterable<SDKUserMessage>, options: Options, pace: number, stop: { now: boolean }, line: SDKUserMessage[], lay: (project: string, folder: string) => Promise<unknown>): AsyncGenerator<SDKMessage> {
  const id = options.resume ?? uuid();
  const base = { session_id: id, parent_tool_use_id: null };
  const rest = (k = 1) => new Promise((r) => setTimeout(r, pace * k));
  const msg = (content: unknown[], extra = {}) => ({ type: 'assistant', uuid: uuid(), ...base, message: { role: 'assistant', content }, ...extra }) as unknown as SDKMessage;
  const done = (extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, uuid: uuid(), session_id: id, ...extra }) as unknown as SDKMessage;
  async function* talk(text: string): AsyncGenerator<SDKMessage> {
    for (const part of text.match(/[\s\S]{1,18}/g) ?? []) {
      yield { type: 'stream_event', uuid: uuid(), ...base, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: part } } } as unknown as SDKMessage;
      await rest(0.12);
    }
    yield msg([{ type: 'text', text }]);
  }
  async function* use(name: string, input: Record<string, unknown>, out: string | unknown[] = '', bad = false): AsyncGenerator<SDKMessage> {
    const call = uuid();
    yield msg([{ type: 'tool_use', id: call, name, input }]);
    await rest();
    yield { type: 'user', uuid: uuid(), ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: out, is_error: bad }] } } as unknown as SDKMessage;
    // a question during the work gets its answer first
    while (line[0] && isDuring(String(line[0].message.content))) {
      yield { ...line.shift()!, session_id: id, isReplay: true } as unknown as SDKMessage;
      yield* talk('Good question. In practice I only have this short answer. I go on with the work now.');
    }
  }
  yield { type: 'system', subtype: 'init', uuid: uuid(), session_id: id, model: 'practice', apiKeySource: 'none' } as unknown as SDKMessage;

  /** The plan has its yes. */
  let going = false;
  for await (const m of inTurn(prompt, line)) {
    if (m.uuid) yield { ...m, session_id: id, isReplay: true } as unknown as SDKMessage;
    const text = String(m.message.content);
    const turn = (said.get(id) ?? 0) + 1;
    said.set(id, turn);
    const card = /\/work (\d)/.exec(text)?.[1];
    await rest();

    stop.now = false;
    const first = firstTurn(id, text, options.cwd ?? '', { talk, use });
    if (turn === 1 && !first && !card && /\bnew\b/i.test(text)) briefInPractice(options);
    if (turn === 1 && !first && !card && /\brecipes?\b/i.test(text)) becomesInPractice(options);
    const spike = first ? null : spikeTurn(id, text, options.cwd ?? '', { talk, use, mine: (p) => made.has(p) });
    if (first) {
      for await (const m of first) { if (stop.now) break; yield m; }
      yield done(stop.now ? { is_error: true, subtype: 'error_during_execution', errors: [] } : {});
    } else if (spike) {
      yield* spike;
      yield done();
    } else if (/make a new version of this package/.test(text)) {
      yield* use('Read', { file_path: 'src/loops.ts' });
      yield* use('Edit', { file_path: 'src/loops.ts', old_string: 'loops = []', new_string: 'loops = [quiet]' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (3.1s)'));
      const mark = release(options.cwd ?? '');
      yield* use('Bash', { command: 'git commit -m "Quiet loops"', description: 'Commit the change' }, `[main ${mark}] Quiet loops\n 1 file changed`);
      yield* use('Bash', { command: 'git push origin v0.3.0', description: 'Put the new version online' });
      yield* talk('Version **v0.3.0** is out, with the quiet loops in it.');
      yield done();
    } else if (text.startsWith(OTHERWISE)) {
      yield* use('Read', { file_path: /^- (.+)$/m.exec(text)?.[1] ?? '' });
      yield* use('Edit', { file_path: 'src/routes/options.ts', old_string: 'const MAX_IN_CITY = 5;', new_string: 'const MAX_IN_CITY = 5; // your order' });
      yield* talk('It goes your way now. Nothing else changed.\n\nNeeded from you: say "done" when it works.');
      yield done();
    } else if (/brief-\d+\.json/.test(text)) {
      yield* use('Read', { file_path: /^- (.+)$/m.exec(text)?.[1] ?? '' });
      yield* talk('I go by your brief now. The page shows one line for each loop, with a small map beside it.\n\nNeeded from you: a yes to build it that way.');
      yield done();
    } else if (/is out now, with what this work waited for/.test(text)) {
      yield* use('Edit', { file_path: 'package.json', old_string: 'v0.1.0', new_string: 'v0.3.0' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.0s)'));
      yield* talk('The app uses the new version now, and all checks pass.\n\nNeeded from you: say "done" when it works, or tell me what is wrong.');
      yield done();
    } else if (/handed-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      yield* use('Edit', { file_path: 'src/map/load.ts', old_string: 'draw(list)', new_string: 'whenReady(() => draw(list))' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (7.9s)'));
      yield* talk('I read what was already done and finished the rest. The list waits for the map now.\n\nNeeded from you: say "done" when it works, or tell me what is wrong.');
      yield done();
    } else if (card === '9') {
      yield* use('Read', { file_path: 'src/map/load.ts' });
      for (const attempt of ['Wait a bit longer for the map', 'Load the list a second time', 'Change the order', 'Try something else']) {
        if (stop.now) break;
        yield* use('Edit', { file_path: 'src/map/load.ts', new_string: `// ${attempt}` });
        yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('FAIL tests (6.1s)\nThe map is empty after a refresh'), true);
      }
      yield done(stop.now ? { is_error: true, subtype: 'error_during_execution', errors: [] } : {});
    } else if (DRAWS_ONE.test(text)) {
      yield* drawsOne(options, talk);
      yield done();
    } else if (HAS_ONE.test(text)) {
      yield* hasOne(options, { talk, use });
      yield done();
    } else if (MISSES.test(text)) {
      yield* missesTool(options, { talk, use, mine: (p) => made.has(p) }, lay);
      yield done();
    } else if (/\b(?:save|share) (?:a|my) (?:route|list)\b/i.test(text) && followInPractice(options, text)) {
      yield* talk(`That is something new, so it gets a card of its own. This card stays as it is.${going ? '' : '\n\nNeeded from you: a yes to this plan.'}`);
      yield done();
    } else if (/more than one (?:day|route)|whole trip/i.test(text)) {
      yield* use('Bash', { command: 'npm run board -- --search "days"', description: 'Look for it on the board' }, 'no cards');
      offerInPractice(options);
      yield* talk(`Not yet. Each route stands on its own, so a trip of a few days is something new, and bigger than this card.\n\nThe start and the end of each route are known already, so the next day can begin where the last one stopped. Places to sleep would be harder, and I’d leave those out of the first version.\n\nNeeded from you:\n1. Does this card work for you? Say **done**, or tell me what is wrong.\n2. Shall I keep the short names of the routes?\n3. Which city do you want to see first?`);
      yield done();
    } else if (text.startsWith('Let me feel this in three ways')) {
      waysInPractice(options);
      yield* talk('Here are three ways. Play each one for a minute, and keep the one that you want to go on with.');
      yield done();
    } else if (aboutFigure(text)) {
      yield* figureTurn(text, options, use, talk);
      yield done();
    } else if (/start button/i.test(text)) {
      piecesInPractice(options);
      yield* talk('There are two good ways to start a walk, and you have to feel the difference.');
      yield done();
    } else if (/which ways|how could the list look/i.test(text)) {
      choiceInPractice(options);
      yield* talk('I drew two ways for the list, with the same routes in them.');
      yield done();
    } else if (/jump feels/i.test(text)) {
      gameIdeaInPractice(options);
      yield* talk('The jump is a bit higher now, and you land softer.\n\nNeeded from you: say "done" when it feels right, or tell me what is wrong.');
      yield done();
    } else if (/^On your card/.test(text)) {
      yield* talk('Clear. I’ll make it that way.');
      yield done();
    } else if (/^\/debug/.test(text)) {
      yield* use('Read', { file_path: 'src/map/load.ts' });
      yield* use('Grep', { pattern: 'draw(list)' }, 'src/map/load.ts');
      yield* talk('**The list draws before the map is there.** Waiting longer only hides it on a fast computer. The list should start when the map says it is ready.\n\nNeeded from you: a yes to fix it that way.');
      yield done();
    } else if (card === '3') {
      yield* use('Read', { file_path: 'src/routes/options.ts' });
      yield { type: 'rate_limit_event', uuid: uuid(), session_id: id, rate_limit_info: { status: 'rejected', resetsAt: Math.floor(Date.now() / 1000) + 5400 } } as unknown as SDKMessage;
      yield msg([{ type: 'text', text: 'limit' }], { error: 'rate_limit' });
      yield done({ is_error: true });
    } else if (card === '4') {
      yield* use('Read', { file_path: 'src/map/load.ts' });
      yield* use('Edit', { file_path: 'src/map/load.ts' });
      yield msg([{ type: 'tool_use', id: uuid(), name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } }]);
      await rest(2);
      throw Error('The practice agent closed.');
    } else if (card === '5' && !signedIn.has(id)) {
      yield msg([{ type: 'text', text: 'sign in' }], { error: 'authentication_failed' });
      yield done({ is_error: true });
    } else if (card) {
      yield* use('Bash', { command: `npm run board -- --show ${card}`, description: 'Read the card' }, card === '1' ? '#1 Show five routes in a city\nColumn: Ready (open)\ncode: #1 is likely to change src/routes/options.ts (the card names it), and it changed in 24 commits in 90 days, 310 lines: inspect the affected rule and callers before proposing a split' : `#${card} A practice card`);
      yield* use('Grep', { pattern: 'maxOptions' }, 'src/routes/options.ts');
      yield* use('Read', { file_path: 'src/routes/options.ts' });
      yield* use('Read', { file_path: 'src/routes/score.ts' });
      yield* talk('**Five routes in a city.** Today you always get three. In Bruges there are five good loops, but two of them stay hidden. I’d show five in a city, and keep three everywhere else.\n\n- The best one stays on top.\n- On a phone you scroll to the last two.\n\nNeeded from you: a yes to this plan.');
      yield done();
    } else if (/^yes/i.test(text)) {
      going = true;
      decidedInPractice(options);
      yield* use('Bash', { command: 'npm run board -- --plan-save 1 --touches "src/routes,src/web" --approved --text "Five routes in a city"', description: 'Save the plan on the card' });
      yield* use('Bash', { command: 'node workflow/scripts/session.mjs city-options --card 1 --approved', description: 'Open its own folder' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('FAIL tests (6.4s)\nExpected 5 routes in Bruges, got 3'), true);
      build(options.cwd ?? '');
      yield* use('Write', { file_path: 'tests/options.test.ts', content: FILES['tests/options.test.ts']![1]! });
      yield* use('Edit', { file_path: 'src/routes/options.ts', old_string: 'const MAX = 3;', new_string: 'const MAX = 3;\nconst MAX_IN_CITY = 5;' });
      yield* use('Write', { file_path: 'closed.mjs', content: CLOSED });
      for (const step of CLOSED_STEPS) yield* use('Bash', step, 'ok');
      // without a folder of its own there is nothing to delete, and then it asks about a package
      if (!made.has(options.cwd ?? '') || !(yield* clearsOut(options, msg, base))) {
        const input = { command: 'npm install leftover', description: 'Install a package' };
        const call = uuid();
        yield msg([{ type: 'tool_use', id: call, name: 'Bash', input }]);
        const ok = await options.canUseTool?.('Bash', input, { signal: new AbortController().signal, toolUseID: call, suggestions: [], requestId: call, decisionReason: 'It runs code from a package this project never used.' } as never);
        yield { type: 'user', uuid: uuid(), ...base, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: call, content: ok?.behavior === 'allow' ? 'added 1 package' : 'The person said no', is_error: ok?.behavior !== 'allow' }] } } as unknown as SDKMessage;
      }
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.2s)', DRIFT));
      yield* use('Read', { file_path: 'shots/before-bruges.png' }, [drawing(3)]);
      yield* use('Read', { file_path: 'shots/after-bruges.png' }, [drawing(5)]);
      yield* use('Bash', { command: 'node workflow/tools/review.mjs --run', description: 'A fresh model reads the change' }, REVIEW.repair, true);
      yield* use('Bash', { command: 'node workflow/tools/review.mjs --run', description: 'A fresh model reads it again' }, REVIEW.ready);
      yield* talk(`A city now shows **five routes**, best one first. Outside a city nothing changed. All checks pass.\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      yield done();
    } else if (/choices-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      const chose = readFileSync(file, 'utf8');
      yield* use('Read', { file_path: file }, chose);
      if (/^\/work/.test(text)) {
        yield* use('Edit', { file_path: 'src/routes/score.ts' });
        yield* talk('I changed the app the way you chose, so it does what the page says.\n\nNeeded from you: say "done" when it works.');
      } else if (/^\//.test(text)) {
        yield* use('Edit', { file_path: 'docs/routes.md', old_string: 'A quiet route scores highest.', new_string: 'Quiet and green count the same.' });
        yield* talk('I changed the page the way you chose.\n\nNeeded from you: say "done" when it reads well.');
      } else {
        const out = chose.includes('Take it out');
        if (out) { undo(options.cwd ?? ''); yield* use('Edit', { file_path: 'src/server/app.ts', old_string: 'export const cacheSeconds = 60;', new_string: '' }); }
        else yield* use('Bash', { command: 'npm run board -- --comment 1 --text "A route is kept for a minute"', description: 'Write it in the plan' });
        yield* talk(`${out ? 'I took it out of the code. Now it does only what you asked.' : 'It stays, and the plan says so now.'}\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      }
      yield done();
    } else if (/missed-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      yield* talk('**Five routes in a city, each on the map.** In Bruges there are five good loops, but two of them stay hidden. I’d show five in a city, and keep three everywhere else.\n\n- The best one stays on top.\n- On a phone you scroll to the last two.\n- Press a route, and you see it on the map.\n\nNeeded from you: a yes to this plan.');
      yield done();
    } else if (/instead-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      yield* use('Bash', { command: 'npm run board -- --plan-save 1 --touches "src/routes,src/web" --approved --text "Changed by the owner"', description: 'Save the plan on the card' });
      four(options.cwd ?? '');
      yield* use('Edit', { file_path: 'src/routes/options.ts', old_string: 'const MAX_IN_CITY = 5;', new_string: 'const MAX_IN_CITY = 4;' });
      yield* talk('I changed that point in the plan and in the code. The rest stays as it was.\n\nNeeded from you: say "done" when it works, or tell me what is wrong.');
      yield done();
    } else if (aboutPull(text) || aboutPlan(text)) {
      yield* aboutPlan(text) ? planTurn(text, use, talk) : pullTurn(text, use, talk, gateSays('ok   tests (8.1s)'));
      yield done();
    } else if (/remarks-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      repair(options.cwd ?? '');
      yield* use('Edit', { file_path: 'src/routes/options.ts', old_string: 'const MAX = 3;', new_string: '// checked: a place can be missing\nconst MAX = 3;' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.3s)'));
      yield* talk(`It was right, and it is fixed. A test guards it now.\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      yield done();
    } else if (/example-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      putBack(options.cwd ?? '');
      yield* use('Edit', { file_path: LOOPS_FILE, old_string: 'km >= 25', new_string: 'km > 25' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.1s)'));
      yield* talk(`A loop of exactly 25 km is short again, like before.\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      yield done();
    } else if (/guard-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      const test = join(`${options.cwd ?? ''}-city-options`, 'tests/options.test.ts');
      if (existsSync(test)) writeFileSync(test, readFileSync(test, 'utf8').replace("best first', () => {\n", (m) => m + STRONG));
      yield* use('Edit', { file_path: 'tests/options.test.ts', old_string: "best first', () => {", new_string: `best first', () => {\n${STRONG.trimEnd()}` });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.1s)'));
      yield* talk(`The test now also notices when a city shows too few routes. The app itself didn't change.\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      yield done();
    } else if (/keep-\d+\.json/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      keepScript(options.cwd ?? '');
      yield* use('Write', { file_path: 'scripts/closed-paths.mjs', content: CLOSED_KEPT });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.0s)'));
      yield* talk(`It stands with the scripts of your app now. You fill in the place, and it says which paths are closed.\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      yield done();
    } else if (/^Make the plugin you suggested/.test(text)) {
      const file = /^- (.+)$/m.exec(text)?.[1] ?? '';
      yield* use('Read', { file_path: file }, readFileSync(file, 'utf8'));
      yield* use('Bash', { command: 'cairvio plugin check ../practice-plugin', description: 'Check the plugin' }, 'nothing left');
      yield* talk('The plugin is made. In practice nothing real is added; in your own projects it then waits under Settings, Plugins, where you switch it on.');
      yield done();
    } else if (/^Make a loose copy of a whole system/.test(text)) {
      yield* use('Read', { file_path: 'src/world/island.ts' });
      layPracticeSystem(/^- Put it in (.+?), in a folder/m.exec(text)![1]!);
      yield* use('Write', { file_path: 'HOW.md' });
      yield* use('Bash', { command: 'node try.mjs', description: 'Add snow to the copy in an empty folder' }, 'an island with snow');
      yield* talk('The island maker stands on its own now. I added snow to it from an empty folder, without changing the maker. It waits under Collection, All my apps, where you look at it and decide.');
      yield done();
    } else if (/^Make a window on a part/.test(text)) {
      // the window itself is laid down before this starts
      yield* talk('The window is ready. It stands on the page of your project, under Windows. Your app stays as it is.');
      yield done();
    } else if (/^Make (?:a new effect|a loose copy of an effect) or/.test(text)) {
      layPracticeEffect(/It stands in (.+)\.$/m.exec(text)![1]!);
      yield* talk('The green flame is ready, with stars and a little smoke. It waits under Collection, All my apps, where you look at it and decide.');
      yield done();
    } else if (/^Make a loose copy of a part/.test(text)) {
      yield* use('Read', { file_path: 'src/web/list.ts' });
      layPracticePart(/^- Put it in (.+?), in a folder/m.exec(text)![1]!);
      yield* use('Write', { file_path: 'RouteCard.tsx' });
      yield* talk('The route card stands on its own now, and works outside this app too. It waits under Collection, All my apps, where you look at it and decide.');
      yield done();
    } else if (/cairvio parts take [a-z]/.test(text)) {
      const name = /cairvio parts take ([a-z0-9-]+)/.exec(text)![1]!;
      const { dir } = takePart(process.env.CAIRVIO_HOME ?? '', options.cwd ?? '', name);
      yield* use('Bash', { command: `cairvio parts take ${name}`, description: 'Copy the part from your shelf' }, `${name} is in ${dir}/${name}`);
      if (/^Use my system/.test(text)) {
        yield* use('Read', { file_path: `${dir}/${name}/HOW.md` });
        yield* use('Write', { file_path: 'src/world/swamp.ts' });
        yield* talk('The system is in this app now, with a swamp of this app’s own. That stands in its own file, so the system itself is unchanged.\n\nNeeded from you: say "done" when it works, or tell me what is wrong.');
      } else {
        yield* use('Edit', { file_path: `${dir}/look.css`, old_string: '#20241f', new_string: 'var(--water)' });
        yield* talk('The part is in this app now, in this app’s own colours.\n\nNeeded from you: say "done" when it works, or tell me what is wrong.');
      }
      yield done();
    } else if (/^Make room first/.test(text)) {
      yield* use('Read', { file_path: 'src/routes/options.ts' });
      yield* talk('**First one picker, then five routes.** The list and the planner both count routes now. I’d give that one home first, with the same answers as today. Then a city gets five.\n\n1. Count routes in one place. Nobody sees a change.\n2. Five routes in a city.\n\nNeeded from you: a yes to this plan.');
      yield done();
    } else if (/^(?:Use my style|These new values)/.test(text)) {
      yield* use('Edit', { file_path: 'src/web/list.css', old_string: '#3fa7ff', new_string: 'var(--water)' });
      yield* use('Bash', { command: 'npm run gate', description: 'Run every check' }, gateSays('ok   tests (8.1s)', ['ok   style drift (0.1s)']));
      yield* talk(`The list follows your style now.\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      yield done();
    } else if (/^\/anatomy/.test(text)) {
      yield* use('Read', { file_path: 'src/routes/options.ts' });
      yield* talk('**The option picker does two jobs.** It chooses the routes, and it decides how many you see. Each new kind of place has to be added in both.\n\nNeeded from you:\n1. Give each job its own home\n2. Keep it as it is');
      yield done();
    } else if (lookedIn(text)) {
      for (const [, f] of text.matchAll(/^- (\S.*\.(?:jpg|json))$/gm)) yield* use('Read', { file_path: f }, f!.endsWith('.jpg') ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: readFileSync(f!).toString('base64') } }] : readFileSync(f!, 'utf8'));
      yield* talk('Looks right.');
      yield done();
    } else if (text.includes('.json')) {
      const files = [...text.matchAll(/^- (.+)$/gm)].map((f) => f[1]!).filter(isPointed);
      for (const f of files) yield* use('Read', { file_path: f }, f.endsWith('.png') ? [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: readFileSync(f).toString('base64') } }] : readFileSync(f, 'utf8'));
      yield* use('Edit', { file_path: 'src/web/list.ts', old_string: 'size: 14', new_string: 'size: 18' });
      bigger = true;
      yield* talk(`I read what you pointed at and made the routes bigger.\n\n${tryIt()}Needed from you: say "done" when it works, or tell me what is wrong.`);
      yield done();
    } else if (/^(?:done|commit the work)/i.test(text)) {
      yield* use('Bash', { command: 'git commit -m "Show five routes in a city"', description: 'Commit the change' }, '1 file changed');
      suggestInPractice(options, 'poster');
      yield* talk('It is saved.\n\nNeeded from you: say "push" when it may go to GitHub.');
      yield done();
    } else if (/^push/i.test(text)) {
      yield* use('Bash', { command: 'git push', description: 'Push to GitHub' });
      suggestInPractice(options, 'closed');
      yield* talk('It is on GitHub, and the card is closed.');
      yield done();
    } else {
      yield* talk('This is a practice session, so I only know the steps of the card. I picked up where we were.\n\nNeeded from you: a yes to go on with the plan.');
      yield done();
    }
  }
}

const DRIFT = [
  'adv  style drift (0.1s) - would fail, in this change: src/web/list.css; advise in .cairvio/levels.json',
  'advice: style drift (set to advise): style drift: the change adds 2 values outside the style (tokens file and docs/STYLE.md): |   src/web/list.css:4  colour #3fa7ff: use a token, or add it to the style first |   src/web/list.css:5  corner radius 11 px: use a token, or add it to the style first',
];
const gateSays = (tests: string, more: string[] = []) => ['ok   layers (0.2s)', 'ok   size (0.1s)', 'ok   functions (0.1s)', 'ok   secrets (0.3s)', 'ok   circles (0.2s)', 'ok   copies (0.6s)',
  'adv  docs (0.1s) - would fail, in this change: docs/routes.md; advise in .cairvio/levels.json', 'adv  errors (0.1s) - would fail, not your change (none of its files); advise in .cairvio/levels.json', 'ok   typecheck (4.1s)', tests, ...more, ...(tests.startsWith('ok') ? ['gate passed in 14.1s, 4 changed files'] : [])].join('\n');

const REVIEW = {
  repair: `Review repair. Repairs used: 1/2.\n${JSON.stringify({ findings: [{ kind: 'extra', action: 'block', location: 'src/web/list.ts:4', evidence: 'A town with few crossings also gets five routes. The plan says only a city does.' }] }, null, 2)}`,
  ready: `Review ready. Repairs used: 1/2.\n${JSON.stringify({ findings: [] }, null, 2)}`,
};

/** A made-up screen with some routes on it, where the real agent would show a screenshot. */
function drawing(routes: number) {
  const colours = ['#4fc28c', '#7ab0ff', '#e5ae52', '#c792ea', '#f27f76'];
  const loops = colours.slice(0, routes).map((c, i) => `<ellipse cx="${200 + i * 9}" cy="${118 - i * 6}" rx="${54 + i * 24}" ry="${34 + i * 13}" fill="none" stroke="${c}" stroke-width="3" transform="rotate(${i * 21} 200 118)"/>`).join('');
  const rows = colours.slice(0, routes).map((c, i) => `<rect x="410" y="${24 + i * 38}" width="140" height="28" rx="6" fill="#222226"/><circle cx="426" cy="${38 + i * 38}" r="5" fill="${c}"/><rect x="440" y="${34 + i * 38}" width="${86 - i * 9}" height="7" rx="3" fill="#8e8e98"/>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 570 236"><rect width="570" height="236" fill="#141416"/><rect x="14" y="14" width="380" height="208" rx="8" fill="#1d2420"/><path d="M14 150Q120 120 200 160T394 130" fill="none" stroke="#27415a" stroke-width="12"/>${loops}${rows}</svg>`;
  return { type: 'image', source: { type: 'base64', media_type: 'image/svg+xml', data: Buffer.from(svg).toString('base64') } };
}

/** The practice app: a small page that shows three routes, and five once the practice agent built that. */
let appAt = '';
let bigger = false;
const tryIt = () => (appAt ? `Open: ${appAt}\n\nTry this: count the routes for Bruges. There are five now.\n\n` : '');
export function practiceApp(project: string): Promise<string> {
  const names = ['Along the canals', 'Past the windmills', 'The quiet harbour', 'Through the parks', 'The long way to Damme'];
  const colours = ['#1f9d63', '#2f6fd6', '#c98311', '#8a4fc7', '#cf4a41'];
  const page = () => {
    const n = existsSync(`${project}-city-options`) ? 5 : 3;
    const loops = colours.slice(0, n).map((c, i) => `<ellipse cx="${300 + i * 14}" cy="${230 - i * 9}" rx="${80 + i * 40}" ry="${50 + i * 24}" fill="none" stroke="${c}" stroke-width="5" transform="rotate(${i * 21} 300 230)"/>`).join('');
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Practice</title><style>:root{--page:#ffffff;--card:#ffffff;--hover:#f2f6f2;--ground:#e4ece2;--line:#d5dcd6;--ink:#1c2420}body{background:var(--page);margin:0;font:${bigger ? 19 : 15}px system-ui;color:var(--ink);display:grid;grid-template-columns:340px 1fr;height:100vh}svg{width:100%;height:100%;background:var(--ground)}nav{padding:24px;overflow:auto}h1{font-size:24px;margin:0 0 16px}button{display:flex;gap:12px;align-items:center;width:100%;margin:0 0 10px;padding:14px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:inherit;font:inherit;text-align:left;cursor:pointer}button:hover{background:var(--hover)}i{width:12px;height:12px;border-radius:50%}@media(max-width:700px){body{grid-template-columns:1fr;grid-template-rows:240px 1fr}svg{order:-1}}</style><nav><h1>Loops in Bruges</h1>${names.slice(0, n).map((t, i) => `<button onclick="document.querySelectorAll('ellipse').forEach((e,j)=>e.style.opacity=j===${i}?1:.2)"><i style="background:${colours[i]}"></i>${t}</button>`).join('')}<a href="/help">Help</a></nav><svg viewBox="0 0 640 460" preserveAspectRatio="xMidYMid slice"><path d="M0 300Q180 230 320 310T640 260" fill="none" stroke="#a9c8e6" stroke-width="22"/>${loops}</svg><script>console.error('The practice app could not find its weather')</script>${PRACTICE_INSIDE}`;
  };
  const server = createServer((_q, a) => { a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); a.end(page()); });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => { appAt = `http://127.0.0.1:${(server.address() as { port: number }).port}/`; done(appAt); });
    server.unref();
  });
}

/** Written twice before the change, and once after it, so the practice change makes the code simpler. */
const COUNTED = `export function howMany(routes: Route[], place: Place) {
  const found = routes.filter((r) => r.place === place.name);
  const open = found.filter((r) => !r.closed);
  const near = open.filter((r) => r.away < place.reach);
  const quiet = near.filter((r) => r.quiet > 0.5);
  const green = near.filter((r) => r.green > 0.5);
  const good = new Set([...quiet, ...green]);
  const named = [...good].filter((r) => r.name);
  if (named.length > 5) return 5;
  if (named.length < 3) return 3;
  return named.length;
}
`;

const names = (web: Record<string, string>) => JSON.stringify({ src: { routes: { name: 'The route planner', 'options.ts': 'The option picker', 'score.ts': 'Route scores', 'loops.ts': 'How many loops' }, web: { name: 'The screens', 'list.ts': 'The route list', ...web }, server: { name: 'The server' }, races: { name: 'Races' }, core: { name: 'The app’s rules' } } }, null, 2);

const DATE = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
/** The way Cairvio writes a settings file. */
const laid = (text: string) => `${formatJson(JSON.parse(text))}\n`;
const LOOK = '# Practice: style\n\n## Look\n- Quiet paper, with green paths.\n\n## Taste lines\n';
/** The practice project before and after the change. */
const FILES: Record<string, [before: string | null, after?: string]> = {
  '.claude/settings.json': [STOP],
  '.codex/hooks.json': [STOP],
  '.cairvio/names.json': [names({}), names({ 'list.css': 'How the list looks' })],
  'docs/routes.md': ['# How a route gets its place\n\nYou always get three routes (`src/routes/options.ts`). A quiet route scores highest (`routes/score.ts`), and you can hide busy roads (`src/routes/busy.ts`).\n\n1. The planner finds loops.\n2. Each loop gets a score.\n3. The best ones show in the list (`web/list.ts`).\n',
    '# How a route gets its place\n\nIn a city you get five routes, and three everywhere else (`src/routes/options.ts`). A quiet route scores highest (`routes/score.ts`), and you can hide busy roads (`src/routes/busy.ts`).\n\n1. The planner finds loops.\n2. Each loop gets a score.\n3. The best ones show in the list (`web/list.ts`).\n'],
  'docs/guide/start.md': ['# Your first route\n\nType a place, like Bruges, and pick a loop. See also [how a route gets its place](../routes.md).\n'],
  'docs/guide/share.md': ['# Share a route\n\nSend a loop to a friend with a link.\n'],
  'docs/decisions/five-in-a-city.md': [null, '# Five routes in a city\n\nA city has enough good loops to show five. A village keeps three, because more would look alike there.\n'],
  'docs/decisions/spike-watch-routes.md': [EARLIER_SPIKE],
  'docs/decisions/three-routes.md': ['# Three routes, not ten\n\nMore than three made people doubt. Decided in November.\n'],
  'docs/STYLE.md': [`${LOOK}- ${DATE(41)} · the first list · picked "Quiet paper" · calm colours, so the map stands out\n- ${DATE(12)} · best match · picked the signpost · the best one gets a sign, like on a trail\n`],
  'src/web/styles.css': [':root {\n  --page: #f6f4ee;\n  --card: #ffffff;\n  --text: #1d2420;\n  --soft: #66706a;\n  --path: #2f7d4f;\n  --sign: #f2b705;\n}\n:root[data-theme="dark"] {\n  --page: #101412;\n  --card: #181e1a;\n  --text: #eef2ee;\n  --soft: #9aa69e;\n  --path: #58b27d;\n  --sign: #ffcc33;\n}\n'],
  'CLAUDE.md': ['# Practice\n\n## This project\'s own rules\n- Show distances in kilometres, never in miles.\n- A map tile is never drawn twice: ask the list of tiles first.\n'],
  'src/web/CLAUDE.md': ['# The screens\n\n## Rules here\n- Every button is as large as a thumb.\n'],
  'README.md': ['# Practice\n\nA small app that shows loops in a city. It starts at `src/server/app.ts`.\n'],
  'src/routes/options.ts': [
    `import { score } from './score';\n\nconst MAX = 3;\n\nexport const pick = (routes: Route[]) =>\n  best(routes, score).slice(0, MAX);\n\n${COUNTED}`,
    `import { score } from './score';\n\nconst MAX = 3;\nconst MAX_IN_CITY = 5;\n\nexport const pick = (routes: Route[], place: Place) =>\n  best(routes, score).slice(0, place.city ? MAX_IN_CITY : MAX);\n\n${COUNTED}`,
  ],
  'cairvio.json': [laid(`{ "schemaVersion": 1, "version": "6.10.0", "profile": "solo", "language": "typescript", "modules": ["ui"],\n  ${LISTED},\n  "boundaries": [{ "name": "The screens have no server code", "from": "src/web/**", "forbid": ["src/server/**"] }, { "name": "The rules need nobody else", "from": "src/core/**", "forbid": ["src/web/**", "src/routes/**", "src/server/**"], "forbidNode": true }] }\n`)],
  '.cairvio/levels.json': ['{\n  "phase": "prototype",\n  "checks": {\n    "size": "fail"\n  }\n}\n'],
  '.cairvio/baseline.json': [`{ ${ACCEPTED}, "sizes": { "src/routes/options.ts": 251 }, "functions": { "src/routes/options.ts:pick": 71, "src/web/list.ts:rows": 64 }, "untested": ["src/core/geo.ts"] }\n`],
  ...OUTSIDE,
  'scripts/list-places.mjs': [PLACES],
  'scripts/clear-old-tiles.mjs': [CLEAR_TILES],
  'package.json': ['{ "name": "practice", "scripts": { "list-places": "node scripts/list-places.mjs", "clear-old-tiles": "node scripts/clear-old-tiles.mjs" }, "dependencies": { "loop-engine": "github:practice/loop-engine#v0.1.0" } }\n'],
  'src/routes/score.ts': ["import { loops } from 'loop-engine';\n\nexport const found = loops;\nexport const score = (r: Route) => r.quiet + r.green;\n"],
  'src/web/list.ts': [`export const rows = 3;\n\n${COUNTED}`, "import { howMany } from '../routes/options';\n\nexport const rows = (routes: Route[], place: Place) => howMany(routes, place);\n"],
  'src/web/list.css': ['.route {\n  padding: 12px;\n}\n', '.route {\n  padding: 12px;\n  color: #3fa7ff;\n  border-radius: 11px;\n}\n'],
  'src/web/page.ts': ["import { rows } from './list';\nimport { tile } from './tiles';\n\nexport const page = () => fetch('/api/routes').then(() => [rows, tile]);\n"],
  'src/server/app.ts': ["import { pick } from '../routes/options';\n\nexport const port = 5174;\nexport const routes = { '/api/routes': pick };\n", "import { pick } from '../routes/options';\n\nexport const port = 5174;\nexport const cacheSeconds = 60;\nexport const routes = { '/api/routes': pick };\n" + NEW_SERVICE],
  [LOOPS_FILE]: [LOOPS_WAS, LOOPS_NOW],
  'src/races/list.ts': ["import { pick } from '../routes/options';\n\nexport const races = [pick];\n"],
  'src/core/geo.ts': ['export const km = 1000;\n'],
  'tests/options.test.ts': [null, "test('Bruges shows five routes, best first', () => {\n  equal(pick(bruges, city).length, 5);\n});\n\ntest('a village still shows three', () => {\n  equal(pick(damme, village).length, 3);\n});\n"],
};

const write = (dir: string, which: 0 | 1) => {
  for (const [path, versions] of Object.entries(FILES)) {
    const text = versions[which];
    if (typeof text !== 'string') continue;
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
};
const git = (dir: string, ...args: string[]) => execFileSync('git', ['-c', 'user.name=Practice', '-c', 'user.email=practice@example.invalid', ...args], { cwd: dir, stdio: 'ignore', windowsHide: true });

/** The projects made here. The practice agent writes in no other, also when the person opens a real one. */
const made = new Set<string>();

/** Makes the change in a session folder of its own, the way Cairvio does, so the window reads it from a real git. */
function build(project: string) {
  const folder = `${project}-city-options`;
  if (!made.has(project) || !existsSync(join(project, '.git')) || existsSync(folder)) return;
  git(project, 'worktree', 'add', '-b', 'city-options', folder);
  write(folder, 1);
}

function undo(project: string) {
  const folder = `${project}-city-options`;
  if (made.has(project) && existsSync(folder)) writeFileSync(join(folder, 'src/server/app.ts'), FILES['src/server/app.ts']![0]!);
}

function keepScript(project: string) {
  const folder = `${project}-city-options`, pack = join(folder, 'package.json');
  if (!made.has(project) || !existsSync(pack)) return;
  writeFileSync(join(folder, 'scripts/closed-paths.mjs'), CLOSED_KEPT);
  writeFileSync(pack, readFileSync(pack, 'utf8').replace('"scripts": { ', '"scripts": { "closed-paths": "node scripts/closed-paths.mjs", '));
}

function putBack(project: string) {
  const file = join(`${project}-city-options`, LOOPS_FILE);
  if (made.has(project) && existsSync(file)) writeFileSync(file, LOOPS_PUT_BACK);
}

function repair(project: string) {
  const file = join(`${project}-city-options`, 'src/routes/options.ts');
  if (made.has(project) && existsSync(file)) writeFileSync(file, `// checked: a place can be missing\n${readFileSync(file, 'utf8')}`);
}

function four(project: string) {
  const file = join(`${project}-city-options`, 'src/routes/options.ts');
  if (made.has(project) && existsSync(file)) writeFileSync(file, readFileSync(file, 'utf8').replace('MAX_IN_CITY = 5', 'MAX_IN_CITY = 4'));
}

function release(path: string): string {
  const file = join(path, 'src/loops.ts');
  if (!made.has(path) || !existsSync(file)) return '0000000';
  writeFileSync(file, "export const version = 'v0.3.0';\nexport const loops = ['quiet'];\n");
  git(path, 'commit', '-am', 'v0.3.0'); git(path, 'tag', 'v0.3.0');
  return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: path, windowsHide: true, encoding: 'utf8' }).trim();
}

/** The repo the practice project is built on, with a version it doesn't use yet. */
function engine(path: string) {
  made.add(path);
  mkdirSync(join(path, 'src'), { recursive: true });
  git(path, 'init', '-b', 'main');
  for (const v of ['v0.1.0', 'v0.2.0']) {
    writeFileSync(join(path, 'src/loops.ts'), `export const version = '${v}';\nexport const loops = [];\n`);
    git(path, 'add', '-A'); git(path, 'commit', '-m', v); git(path, 'tag', v);
  }
  git(path, 'remote', 'add', 'origin', 'https://github.com/practice/loop-engine.git');
}

/** A small made-up project to practise in, so nothing real can be touched. It has the stop points on, like a real Cairvio project. */
/** A folder with projects the practice window doesn't know yet, so there is something to find. */
export function practiceNearby(folder: string): string {
  for (const name of ['Dinner planner', 'Garden diary', 'Quiz night']) if (!existsSync(join(folder, name))) practiceProject(join(folder, name));
  return folder;
}

/** How the practice app grew: which folder came how many days ago. */
const GREW: [days: number, folder: string, name: string][] = [[84, 'src/core', 'feat: distances'], [66, 'src/server', 'feat: a first server'], [41, 'src/web', 'feat: the list of routes'], [18, 'src/races', 'feat: races']];
/** The look before the signpost came. */
const PLAIN = (css: string) => css.replace(/\n {2}--sign.*/g, '').replace('#2f7d4f', '#3a6ea5').replace('#58b27d', '#7aa7d9');

/** `grown`: with some weeks of history, for the page that shows it. */
export function practiceProject(path: string, grown = false): string {
  mkdirSync(path, { recursive: true });
  made.add(path);
  write(path, 0);
  // Without git the practice still plays, only without the card that shows what changed.
  try {
    // Two files change after their page was written, so there is a page to look at again.
    for (const file of ['src/routes/options.ts', 'src/routes/score.ts']) writeFileSync(join(path, file), '// a first try\n');
    git(path, 'init', '-b', 'main'); git(path, 'config', 'user.name', 'Practice'); git(path, 'config', 'user.email', 'practice@example.invalid');
    if (grown) {
      writeFileSync(join(path, 'src/web/styles.css'), PLAIN(readFileSync(join(path, 'src/web/styles.css'), 'utf8')));
      writeFileSync(join(path, 'docs/STYLE.md'), readFileSync(join(path, 'docs/STYLE.md'), 'utf8').trimEnd().split('\n').slice(0, -1).join('\n') + '\n');
    }
    for (const [days, folder, name] of grown ? GREW : []) {
      const on = new Date(Date.now() - days * 86_400_000).toISOString();
      git(path, 'add', folder, ...(folder === 'src/web' ? ['docs/STYLE.md'] : []));
      execFileSync('git', ['commit', '-m', name], { cwd: path, windowsHide: true, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: on, GIT_COMMITTER_DATE: on } });
    }
    git(path, 'add', '-A'); git(path, 'commit', '-m', 'Practice project');
    write(path, 0);
    git(path, 'commit', '-am', 'feat: better routes, with a signpost on the best one');
    git(path, 'remote', 'add', 'origin', 'https://github.com/practice/practice.git');
    engine(join(dirname(path), 'loop-engine'));
  } catch { /* no git here */ }
  return path;
}

/** What Cairvio would answer about the practice project, in the words the real one uses. */
export const practiceAnswers: { extras: Extra[]; raw: Record<string, string>; before: (phase: Phase) => string[]; who: Who[] } = {
  extras: extrasIn(JSON.stringify(['ai', 'cluster', 'deploy', 'dev', 'map', 'production', 'security', 'testing', 'ui'].map((name) => ({ name, enabled: ['dev', 'map', 'testing', 'ui'].includes(name), what: name })))),
  who: [{ step: 'plan', model: 'Claude Opus 5.6', agent: 'claude' }, { step: 'small', model: 'Claude Haiku 5.5', id: 'claude-haiku-5-5', agent: 'claude' }, { step: 'design', model: 'Claude Opus 5.6', id: 'claude-opus-5-6', agent: 'claude' }, { step: 'hard', model: 'Claude Opus 5.6', id: 'claude-opus-5-6', agent: 'claude' }, { step: 'build', model: 'Claude Sonnet 5.6', id: 'claude-sonnet-5-6', agent: 'claude' }, { step: 'review', model: 'GPT 5.5', agent: 'codex' }],
  before: (phase) => ['Hearing about it when something fails', ...(phase === 'production' ? ['A backup that was put back once', 'A way back to the last version'] : [])],
  raw: {
    weeks: 'Shipped per week (features on main, oldest first): W45 2, W46 5, W47 4, W48 9, W49 6, W50 7, W51 11, W52 3\nStreak: 8 weeks in a row with something shipped',
    cards: 'What the cards took (47 shipped features on record):\n  small (24): typically 108 lines changed in 7 files, 0 days, 0 rounds with you\n  medium (18): typically 603 lines changed in 18 files, 0 days, 1 round with you\n  large (5): typically 1284 lines changed in 28 files, 2 days, 3 rounds with you\n  bigger than they looked: #12 (small: 980 lines); #31 (medium: 1840 lines)',
    ready: 'For the production phase, still missing:\n  - errors you get to see: the logger and docs/PRODUCTION.md\n  - backups that were restored once: a restore drill on record',
    licences: '- Map pictures: allowed, MIT styles, credit "OpenStreetMap"\n- Place search (public server): NOT allowed, ODbL 1.0; one request a second\n- Hiking routes: not checked yet',
    main: 'this computer: the guard is in place\nGitHub: not set. Turn on branch protection first.',
  },
};

/** One model on this computer, that turns on in a few looks. */
export const practiceLocal = (() => {
  let at = 0;
  const list = async (): Promise<Local[]> => {
    if (at > 0 && at < 100) at = Math.min(100, at + 35);
    return [{
      id: 'qwen4', name: 'Qwen4 35B', url: 'http://127.0.0.1:18083/v1', refs: { opencode: 'local/qwen4', pi: 'basalt/qwen4' },
      state: at === 0 ? 'off' : at < 100 ? 'loading' : 'ready', ...(at > 0 && at < 100 ? { percent: at, busy: true } : {}), ...(at === 100 ? { mine: true } : {}),
      note: 'Pi uses 64K, OpenCode uses 256K.', starts: [{ id: 'a', name: 'Basalt/coding.json (256K)' }, { id: 'b', name: 'Basalt/small.json (64K)' }],
    }];
  };
  const of = (a: Agent): Model[] => (a === 'opencode' || a === 'pi' ? [{ value: a === 'pi' ? 'basalt/qwen4' : 'local/qwen4', name: 'Qwen4 35B', about: 'On this computer' }] : []);
  return { list, of, start: () => { at = 5; return list(); }, stop: () => { at = 0; return list(); } };
})();
