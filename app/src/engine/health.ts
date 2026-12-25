import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Advised, Drifted, Heed, Spot } from '../shared/types';
import { git } from './changes';
import { isApp } from './shape';
import { MENU_STARTS } from './menus';
import { runNode } from './computer';

/**
 * What Cairvio measures about the shape of the code, in words short enough for a card. The window adds no numbers of its own
 * here: a sentence it doesn't know is left out.
 */
type Fact = [test: RegExp, kind: Spot['kind'], say: (m: RegExpExecArray) => string, weight: (m: RegExpExecArray) => number];
const FACTS: Fact[] = [
  // a part that keeps breaking says more than one that is only busy, so those come first
  [/(\d+) fixes in .+? in (\d+) days/, 'again', (m) => `${m[1]} fixes in ${m[2]} days`, (m) => Number(m[1])],
  [/came back in (\d+) repairs?/, 'again', (m) => (m[1] === '1' ? 'Came back in a repair' : `Came back in ${m[1]} repairs`), (m) => Number(m[1])],
  [/was sent back (\d+) times/, 'again', (m) => `Sent back ${m[1]} times`, (m) => Number(m[1])],
  [/(\d+) of its last (\d+) ships touched twice the files/, 'spread', () => 'Small changes here touch many files', (m) => Number(m[1])],
  [/got in the way of (\d+) shipped cards?/, 'again', (m) => `Got in the way of ${m[1]} earlier cards`, (m) => Number(m[1])],
  [/changed in (\d+) commits in (\d+) days/, 'busy', (m) => `Changed ${m[1]} times in ${m[2]} days`, (m) => Number(m[1])],
  [/changed in (\d+) of the last (\d+) ships/, 'busy', (m) => `In ${m[1]} of the last ${m[2]} pieces of work`, (m) => Number(m[1])],
  [/changed often and no test reaches it/, 'untested', () => 'Changes often, and no test covers it', () => 1],
  [/sits in an import circle/, 'circle', () => 'Tied in a circle with other files', () => 1],
  [/, (\d+) lines/, 'busy', (m) => `${m[1]} lines long`, () => 0],
  [/, (\d+) long functions?/, 'busy', (m) => (m[1] === '1' ? 'One long function' : `${m[1]} long functions`), () => 0],
];

function spotIn(what: string, part: string): Spot | null {
  const hits = FACTS.flatMap(([test, kind, say, weight]) => { const m = test.exec(what); return m ? [{ kind, say: say(m), weight: weight(m) }] : []; });
  return hits.length ? { part, kind: hits[0]!.kind, weight: hits[0]!.weight, facts: hits.map((h) => h.say) } : null;
}

const PATH = /[\w@.-]+(?:\/[\w@.-]+)+\.\w+/;
/** A list or a page changes with every feature, and has no design to outgrow. */
const CODE = /\.(?:[mc]?[jt]sx?|vue|svelte|rs|py|go|kt|swift|java|cs|css)$/;

/** Cairvio's own warning on a card: "code: #7 is likely to change src/a.ts (...), and it ...: ..." or "step back: ... Inspect <part> during planning ...". */
export function readHeed(output: string): Heed | null {
  const back = /^step back: (.+?)\. Inspect (.+) during planning/m.exec(output);
  const code = /^code: #\d+ is likely to change (\S+) \([^)]*\), and it (.+)$/m.exec(output);
  const app = (part: string) => !PATH.test(part) || CODE.test(part);
  const spot = back && app(back[2]!) ? spotIn(back[1]!, back[2]!) : code && app(code[1]!) ? spotIn(code[2]!, code[1]!) : null;
  const card = /^#(\d+) /m.exec(output)?.[1];
  return spot && { ...spot, first: spot.part === back?.[2], ...(card ? { card: Number(card) } : {}) };
}

/** `cairvio health --hotspots`: the places the state of the code points at, best first. */
export function readSpots(output: string): Spot[] {
  const from = output.indexOf('what the code says to work on');
  if (from < 0) return [];
  return [...output.slice(from).matchAll(/^\d+\. (.+)$/gm)].flatMap(([, what]) => {
    const path = PATH.exec(what!.split(/ (?:changed|came back|got in) /)[0]!)?.[0];
    const area = /^(?:\d+ fixes in (.+?) in \d+ days|(.+?): \d+ of its last \d+ ships)/.exec(what!);
    const part = path ?? area?.[1] ?? area?.[2];
    const spot = part && (!path || CODE.test(path)) ? spotIn(what!, part) : null;
    return spot ? [spot] : [];
  });
}

/** Values the change added that the project's style doesn't have. The gate prints them one under the other, or joined by " | " as advice. */
export function readDrift(output: string): Drifted[] {
  const out = new Map<string, Drifted>();
  for (const m of output.matchAll(/(?:^|\|)\s*(\S+):(\d+) {2}(colour|font size|corner radius|gap) (.+?)(?: px)?: (?:that is (--[\w-]+)|use a token)/gm)) {
    const d: Drifted = { file: m[1]!, kind: m[3] as Drifted['kind'], value: m[4]!, ...(m[5] ? { same: m[5] } : {}) };
    out.set(`${d.kind} ${d.value}`, out.get(`${d.kind} ${d.value}`) ?? d);
  }
  return [...out.values()];
}

const DAY = 24 * 60 * 60_000;
/** Whether something the person set aside may be brought up again: only when it got clearly worse, or worse in another way. A question that waits for them never gets worse, so it returns after a day. */
export const worse = (now: { kind: string; weight: number }, then: { kind: string; weight: number; at?: number } | undefined, time = Date.now()) =>
  !then || then.kind !== now.kind || now.weight >= Math.max(then.weight * 1.5, then.weight + 2) || (now.kind === 'waiting' && time - (then.at ?? 0) >= DAY);

const BUSY = 20;
/** From so many code files an app without an agreed shape gets the advice to make one, the same as in Cairvio's own list. */
const GROWN = 30;
/** What deserves a review of its design now, most important first. */
export function advise(said: { health: string; fit: string; proposals: string; drift: string; files?: number }): Advised[] {
  const out: Advised[] = [];
  const own = [...said.proposals.matchAll(/^(\d+) (approved|waiting|declined)\s+(.+)$/gm)];
  const approved = own.filter((p) => p[2] === 'approved').length;
  const blind = /no tokens file \(([^)]+)\)/.exec(said.drift)?.[1];
  if (/no module map yet/.test(said.fit) && approved) {
    out.push({
      id: 'map', do: 'find-map', kind: 'lost', weight: approved, title: 'Cairvio lost the map of your app',
      facts: [`You approved ${approved === 1 ? 'a change' : `${approved} changes`} to it`, 'New code isn’t checked against it', ...(blind ? ['It can’t find your style either'] : [])],
      why: 'Until it is back, code can end up in the wrong place without a warning. It looks for where the map went and shows you a plan first.',
    });
  }
  // a small app needs no agreed shape, and one that waits for an answer is asked about below
  if (/no module map yet/.test(said.fit) && !own.some((p) => p[2] !== 'declined') && (said.files ?? 0) >= GROWN) {
    out.push({
      id: 'first-map', do: 'first-map', kind: 'grown', weight: said.files!, title: 'Your app is big enough to agree on its shape',
      facts: [`${said.files} files of code`, 'No agreed shape yet'],
      why: 'Without one, nothing warns when new code lands in the wrong place, and moving it gets harder with every card. You see two or three shapes in plain words with an advice, you choose, and nothing moves before that.',
    });
  }
  for (const [, n, state, title] of own) {
    if (state === 'waiting') out.push({ id: `proposal ${Number(n)}`, do: 'decide', kind: 'waiting', weight: 1, title: `Decide: ${title}`, facts: ['Changes the map of your app'], why: 'An agent thinks the map is in the way of a card. Only you can change the map, so you answer in your own terminal.', proposal: Number(n) });
  }
  const bent = /^the map keeps being bent(?:, most on (.+?))?:/m.exec(said.fit);
  if (bent) {
    const times = Number(/; (\d+) changes? to the map approved/.exec(said.fit)?.[1] ?? 0);
    const off = Number(/^(\d+) imports? in the code still depart/m.exec(said.fit)?.[1] ?? 0);
    out.push({
      id: 'map', do: 'review-map', kind: 'bent', weight: times, title: 'Your app is outgrowing its design',
      facts: [...(times ? [`The map changed ${times} times in 90 days`] : []), ...(bent[1] ? [`Most around ${bent[1]}`] : []), ...(off ? [`${off} links don’t follow it`] : [])],
      why: 'A review draws the app as it is and as it could be. You choose, and nothing changes before that.',
    });
  }
  for (const s of readSpots(said.health)) {
    if (s.kind === 'untested' || s.kind === 'circle' || (s.kind === 'busy' && s.weight < BUSY)) continue;
    out.push({ ...s, id: s.part, do: 'review-part', title: '', why: 'A review draws how it works now and how it could be. You choose, and nothing changes before that.' });
  }
  return out;
}

/** What a recommendation says to the agent when the person presses its button. The numbers behind it go in a file. */
export const STARTS: Record<Exclude<Advised['do'], 'decide' | 'split' | 'product' | 'screens'>, string> = {
  ...MENU_STARTS,
  'find-map': '/work Cairvio can’t find the map of my app’s modules anymore. Find out where it went, and show me a plan to put it back.',
  'review-map': '/arch design',
  'first-map': '/arch design My app has no agreed shape yet. Choose the shape that fits what I want, and show me in everyday words why. Nothing changes before I approve the proposal. Follow the big choices in docs/ARCHITECTURE.md, and tell me when one of them no longer fits.',
  'one-home': '/work Two pieces of my code do the same job. Look at both, and show me a plan to make them one that keeps everything working the same.',
  'review-part': '/anatomy This part keeps asking for work. Draw me how it is built now and how it could be, and let me choose.',
};

export async function askHealth(project: string, program: string): Promise<Advised[]> {
  // without Cairvio there is nothing it measures here
  if (!existsSync(join(project, 'cairvio.json'))) return [];
  // Cairvio may end with an error and still say what it found. Only no answer, or half of one, means it didn't work.
  const ask = (...args: string[]) => new Promise<string>((done, fail) => {
    runNode([program, ...args], { cwd: project, maxBuffer: 16 << 20, timeout: 120_000 }, (e, out) => (e && (e.killed || !out) ? fail(Error('Cairvio couldn’t measure your code.')) : done(out)));
  });
  // A project without a map or a style has nothing to say about those, so only the measuring itself has to work.
  const files = await git(project, ['ls-files', '-z']).then((s) => s.split('\0').filter((f) => f && isApp(f)).length, () => 0);
  const [health, fit, proposals, drift] = await Promise.all([ask('health', '--hotspots', '--offline'), ...[['arch', '--fit'], ['arch', '--proposals'], ['drift']].map((a) => ask(...a).catch(() => ''))]) as [string, string, string, string];
  return advise({ health, fit, proposals, drift, files });
}

/** What it costs to leave a part that keeps causing work, and what building it again takes. Only from what was counted: `lines` of it, and how many parts use it. */
export function rebuildOf(a: Pick<Advised, 'do' | 'kind' | 'weight' | 'facts'>, lines: number, users: number): NonNullable<Advised['rebuild']> | null {
  if (a.do !== 'review-part' || a.kind !== 'again' || a.weight < 3) return null;
  const counted = (test: RegExp) => a.facts.map((f) => test.exec(f)).find(Boolean);
  const often = counted(/^(\d+) fixes in (\d+) days$/);
  // fixes are counted for a whole area, and that is no file with a size
  if (!lines && !often) return null;
  const size = lines > 600 || users > 8 ? 'A large card' : lines > 200 || users > 3 ? 'A medium card' : 'A small card';
  return {
    leave: often ? `If it goes on like this, about ${often[1]} more repairs in the next ${often[2]} days` : counted(/^Came back in /) ? 'If it goes on like this, new work here keeps coming back for repairs' : 'If it goes on like this, it keeps getting in the way of new work',
    takes: !lines ? 'Not measured yet, so the card starts with finding that out' : `${size}: ${lines} lines, used by ${users === 1 ? '1 other part' : `${users} other parts`}`,
  };
}
/** The card a yes makes. It changes how the part is built and nothing it does. */
export function rebuildCard(part: string, a: Pick<Advised, 'id' | 'facts' | 'rebuild'>) {
  const name = part.replace(/^The /, 'the ');
  return {
    title: `Rebuild ${name}, and keep what it does the same`,
    body: `Rebuild ${name}, and keep what it does the same.

Why: ${a.facts.join('. ')}. ${a.rebuild!.leave}.
What it takes: ${a.rebuild!.takes}.
Where: \`${a.id}\`

- First pin what it does now: tests with real input that pass on the old code. They stay the same during the rebuild.
- Then look at how it is built now and how it could be, and show the owner that plan before building. When it turns out to need no rebuild, say so and stop.
- Build it again in small steps, and remove the old one at the end.
- At the hand-over, show the same input through the old and the new, side by side. Every difference is a fault, unless the owner asked for it.`,
  };
}
