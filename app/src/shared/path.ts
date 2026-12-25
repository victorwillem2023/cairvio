// The path of a project, from the idea to something finished: seven steps, and at most one thing to do next. What stands here is read from
// the project or said by the person, so a step is never called done because of a guess.

export const STEPS = ['idea', 'what', 'fun', 'world', 'look', 'people', 'done'] as const;
export type StepKey = (typeof STEPS)[number];
/** One file that opens without the project, `path` from its folder. */
export interface ToSend { name: string; path: string; at: number; size: number }
/** What Cairvio reads. Everything it can't find is nothing, and never a mistake of the person. */
export interface PathFacts {
  game: boolean;
  /** Cairvio made this project, so what was never done here wasn't done somewhere else. */
  ours: boolean;
  /** Its own agent rules are on, so a button may start work. */
  cairvio: boolean;
  /** Ideas on its board. */
  ideas: number;
  /** How many of the three lines about the project are there. */
  lines: number;
  /** `opens`: Cairvio can open it here. `runs`: there is something that works, so not only what every new project begins with. */
  opens: boolean; runs: boolean;
  /** Pieces of work that were committed here. */
  built: number;
  scenes: number;
  /** A place out of the story to try first. */
  place?: string;
  people: number;
  /** How many of them have a sheet, and the first one without. */
  sheets: number; bare?: string;
  sounds: number;
  /** Scenes in which you hear something that has no sound yet. */
  silent: number;
  /** Screens in the Studio. */
  drawn: number;
  /** What was made for somebody else to open. */
  send?: ToSend;
  /** The person picked a look when the project began. */
  style: boolean;
}
/** How it was when the person said "Not now". */
export interface Quiet { print: string; built: number }
export interface PathNow { facts: PathFacts; /** Steps the person called good enough. */ ticked: StepKey[]; later: Record<string, Quiet>; rest?: Quiet; /** The picture the person put on top of the page. */ cover?: string }
export interface PathApi {
  get(project: string): Promise<PathNow>;
  tick(project: string, step: StepKey, on: boolean): Promise<PathNow>;
  cover(project: string, key: string): Promise<PathNow>;
  /** Shows what is ready to send in its folder. */
  show(project: string): Promise<void>;
  /** This one stays away until something about it changes, and the others for as long as nothing at all does. */
  later(project: string, id: string, print: string): Promise<PathNow>;
}

export type Goes = 'storm' | 'story' | 'characters' | 'sounds' | 'balance' | 'studio' | 'brand' | 'board';
/** What a button does: go to a page, open a step, open the app, or start work. */
export type Act = { to: Goes } | { step: StepKey } | { app: true } | { show: true } | { start: { text: string; title?: string; ways?: true } };
export interface Suggestion { id: string; /** The part of the project it is about. Left out: the whole project. */ part?: string; step: StepKey; title: string; why: string; button: string; act: Act; /** What it depends on. */ print: string }
export interface Door { label: string; act: Act; title?: string }
/** `by`: who says that it is done. */
export interface Step { key: StepKey; name: string; habit: string; now: string; facts: string[]; doors: Door[]; by?: 'read' | 'you'; /** What the person says when it is enough. Left out: that isn’t up to them. */ tick?: string }

const some = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const GRAY = 'Use only plain shapes, and make nothing pretty yet. Leave the rest of the game as it is. At the end, tell me how I get there.';
const gray = (place: string): Act => ({ start: { text: `Build “${place}” from my story in gray blocks, so I can walk through it first. ${GRAY}`, title: `“${place}” in gray blocks` } });
/** One file that somebody can open, by the way that fits the project. */
const SEND: Act = { start: { text: 'Make a version that I can send to somebody, who can open it without this project. One file is best, when that works for what this is. Don’t send it or put it online yourself. Tell me where it stands and what they do to open it.', title: 'A version to send' } };
const ways = (game: boolean): Act => ({ start: { text: game ? 'what you do most of the time in this game' : 'the one thing you do most in this app', ways: true } });

/** `pages`: the pages this project has. `cards`: how many open cards are on the board, null as long as nobody knows. */
export function stepsOf({ facts: f, ticked }: Pick<PathNow, 'facts' | 'ticked'>, pages: readonly string[], cards: number | null): Step[] {
  const g = f.game, has = (to: Goes) => pages.includes(to), door = (to: Goes, label: string): Door[] => (has(to) ? [{ label, act: { to } }] : []);
  const open: Door[] = f.opens ? [{ label: g ? 'Open your game' : 'Open your app', act: { app: true } }] : [];
  const feel: Door[] = f.cairvio ? [{ label: 'Feel it in three ways', act: ways(g), title: 'Your agent makes three small versions. You keep one' }] : [];
  const all: (Omit<Step, 'by' | 'tick'> & { ok?: boolean })[] = [
    { key: 'idea', ok: true, name: 'Idea', habit: 'Look at a few ideas before you fall for the first one.', now: f.ideas ? `${some(f.ideas, 'idea')} on your board` : 'You chose one', facts: [f.ideas ? 'The ideas you didn’t use are still on your board.' : 'New ideas for this project have a board of their own.'], doors: door('storm', 'Ideas') },
    { key: 'what', ok: f.lines === 3, name: 'What it is', habit: 'Know what it must not become before you build.', now: f.lines === 3 ? 'Three lines' : f.lines ? `${f.lines} of 3 lines` : 'Not written yet', facts: [], doors: [] },
    { key: 'fun', ok: f.runs, name: g ? 'Try the fun' : 'Try the core', habit: g ? 'Try the fun before you make the art.' : 'Try the one thing it is for, before accounts and settings.', now: f.runs ? (g ? 'You can play it' : 'You can open it') : !f.ours && !f.opens ? 'Cairvio can’t open it' : g ? 'Nothing to play yet' : 'Nothing to open yet',
      facts: [f.runs ? (g ? 'Is it fun without the art? If not, change how it plays first.' : 'Does the main thing feel right? If not, change that first.') : g ? 'A small version with plain shapes is enough to feel whether it is fun.' : 'A small version with only the main thing is enough.'], doors: [...open, ...feel] },
    g ? { key: 'world', name: 'World', habit: 'Walk through a place in gray blocks before you make it pretty.', now: f.scenes ? some(f.scenes, 'scene') : has('story') ? 'No scenes yet' : 'Not yet', facts: [f.scenes ? `${some(f.scenes, 'scene')} in your story${f.people ? `, with ${some(f.people, 'character')}` : ''}.` : has('story') ? 'Your story has no scenes yet. Not every game needs them.' : 'In plain blocks you know in a minute whether a place is fun.'],
      doors: [...door('story', 'Story'), ...(f.place && f.cairvio ? [{ label: `“${f.place}” in gray blocks`, act: gray(f.place), title: 'Your agent builds it, with a plan first' }] : [])] }
      : { key: 'world', name: 'Screens', habit: 'Click through every screen once before you build them all.', now: f.drawn ? `${some(f.drawn, 'screen')} drawn` : 'None drawn yet', facts: [f.drawn ? `${some(f.drawn, 'screen')} in the Studio.` : 'Changing a drawing takes a minute. Changing a built screen takes a lot longer.'], doors: door('studio', 'Studio') },
    { key: 'look', name: g ? 'Look and sound' : 'Look', habit: 'Choose one style first, then make everything in it.', now: f.people ? `${f.sheets} of ${some(f.people, 'character')} drawn` : f.style ? 'Style chosen' : 'Not yet',
      facts: [...(f.style ? ['You chose a style when this project began.'] : []), ...(f.people ? [`${f.sheets} of ${some(f.people, 'character')} ${f.people === 1 ? 'has' : 'have'} a sheet.`] : []), ...(f.sounds ? [`${some(f.sounds, 'sound')} made.`] : []), ...(f.silent ? [`${some(f.silent, 'scene')} ${f.silent === 1 ? 'has' : 'have'} no sound yet.`] : []), ...(f.style || f.people || f.sounds || f.silent ? [] : ['Draw one screen until it feels right. The rest follows from it.'])],
      doors: [...door('characters', 'Characters'), ...door('sounds', 'Sounds'), ...door('studio', 'Studio'), ...door('brand', 'Brand')] },
    { key: 'people', name: g ? 'Let someone play' : 'Let someone use it', habit: g ? 'Let one person play before you polish.' : 'Watch one person use it before you polish.', now: 'Not yet', facts: ['Give it to one person, and explain nothing.', 'Watch where they stop, and stay quiet.', 'Ask afterwards what they thought they had to do.'], doors: [...(f.send ? [{ label: 'Show the file to send', act: { show: true as const }, title: f.send.path }] : f.cairvio && f.runs ? [{ label: 'Make a version to send', act: SEND, title: 'Your agent makes one file, and sends nothing itself' }] : []), ...open, ...(g ? door('balance', 'AI players') : [])] },
    { key: 'done', name: 'Finish', habit: 'Decide what is enough, and stop adding.', now: cards ? `${some(cards, 'card')} open` : cards === 0 ? 'No open cards' : 'Not yet', facts: [cards ? `${some(cards, 'card')} ${cards === 1 ? 'is' : 'are'} still open. Which ones can’t it do without?` : 'Write down the few things it can’t do without. The rest can wait for a next version.'], doors: door('board', 'What’s next') },
  ];
  return all.map(({ ok, ...s }) => {
    const mine = !ok && ticked.includes(s.key), tick = ok || s.key === 'what' ? undefined : s.key === 'people' ? (g ? 'Somebody played it' : 'Somebody used it') : 'Good enough for now';
    return { ...s, ...(tick ? { tick } : {}), ...(ok ? { by: 'read' as const } : mine ? { by: 'you' as const, now: s.key === 'people' ? 'Somebody did' : 'Good enough' } : {}) };
  });
}

/** The name under which "Not now" is kept: two parts can get the same suggestion. */
export const nameOf = ({ id, part }: Pick<Suggestion, 'id' | 'part'>) => (part ? `${part}/${id}` : id);
/** So many pieces of work later a suggestion may come back, also when nothing it depends on changed. */
const AGAIN = 5;
/** All that says how far the project is. Another suggestion waits until something in here is different. */
export const printOf = ({ facts: f, ticked }: Pick<PathNow, 'facts' | 'ticked'>) => JSON.stringify([f.lines, f.runs, f.scenes, f.people, f.sheets, f.silent, f.drawn, [...ticked].sort()]);
const quiet = (was: Quiet | undefined, print: string, built: number, more: number) => Boolean(was && was.print === print && built < was.built + more);

/** The one thing that makes sense now, in the order of the path. Null: nothing, or the person wants to hear nothing now. */
export function suggest(now: PathNow, pages: readonly string[], cards: number | null): Suggestion | null {
  const { facts: f, ticked } = now, g = f.game, it = g ? 'game' : 'app', on = (k: StepKey) => !ticked.includes(k);
  if (quiet(now.rest, printOf(now), f.built, 1)) return null;
  const all: (Suggestion | false)[] = [
    f.lines < 3 && { id: 'what', step: 'what', title: f.lines ? 'Finish the three lines about your project' : `Say in three lines what your ${it} is`, why: 'The last line is what it must not become. Your agents then tell you when an idea doesn’t fit.', button: f.lines ? 'Finish them' : 'Write them', act: { step: 'what' }, print: `${f.lines}` },
    on('fun') && !f.runs && f.cairvio && (f.ours || g) && { id: 'fun', step: 'fun', title: g ? 'Feel your game in three ways' : 'Feel the main thing in three ways', why: `You get three small versions to try and keep the one that feels right, before ${g ? 'any art is made' : 'the rest is built'}.`, button: 'Make three', act: ways(g), print: '' },
    g && on('world') && f.runs && !!f.place && f.cairvio && { id: 'gray', step: 'world', title: `Walk through “${f.place}” in gray blocks`, why: 'It is a place in your story. In blocks you know in a minute whether it is fun, before you make it pretty.', button: 'Build it in blocks', act: gray(f.place), print: f.place },
    !g && on('world') && f.ours && !f.drawn && f.built < AGAIN && pages.includes('studio') && { id: 'screens', step: 'world', title: 'Draw your screens before you build them all', why: 'Changing a drawing takes a minute. Changing a built screen takes a lot longer.', button: 'Open the Studio', act: { to: 'studio' }, print: '' },
    on('look') && !!f.bare && f.sheets > 0 && pages.includes('characters') && { id: 'sheet', step: 'look', title: `Decide how ${f.bare} looks`, why: `${f.sheets} of your ${f.people} characters ${f.sheets === 1 ? 'has' : 'have'} a sheet. With one style for everyone, they look like they belong together.`, button: 'Open Characters', act: { to: 'characters' }, print: `${f.people} ${f.sheets}` },
    on('look') && f.silent > 0 && pages.includes('sounds') && { id: 'sounds', step: 'look', title: `Give ${f.silent === 1 ? 'one scene its' : `${f.silent} scenes their`} sound`, why: 'Your story says what you hear there, and there is no sound for it yet.', button: 'Open Sounds', act: { to: 'sounds' }, print: `${f.silent}` },
    on('people') && f.runs && { id: 'people', step: 'people', title: g ? 'Let one person play it' : 'Let one person use it', why: 'You know how it works, so you don’t see anymore what is unclear. One person shows you in five minutes.', ...(f.send ? { button: 'Show the file to send', act: { show: true } } : f.cairvio ? { button: 'Make a version to send', act: SEND } : f.opens ? { button: `Open your ${it}`, act: { app: true } } : { button: 'How to do that', act: { step: 'people' } }), print: f.send ? 'file' : '' },
    !on('people') && on('done') && cards === 0 && f.runs && { id: 'week', step: 'done', title: g ? 'Leave it for a week, then play it again' : 'Use it yourself for a week', why: g ? 'After a week you play it almost like somebody new. What bothers you then is what to change next.' : 'What you miss while you really use it is what to make next. Say it below when you notice something.', button: f.opens ? `Open your ${it}` : 'How to finish it', act: f.opens ? { app: true } : { step: 'done' }, print: '' },
    !on('people') && on('done') && (cards ?? 0) >= 8 && pages.includes('board') && { id: 'enough', step: 'done', title: 'Decide what is enough', why: `${cards} cards are open. Pick the few your ${it} can’t do without, and leave the rest for later.`, button: 'Look at the cards', act: { to: 'board' }, print: '' },
  ];
  return all.find((s): s is Suggestion => s !== false && !quiet(now.later[nameOf(s)], s.print, f.built, AGAIN)) ?? null;
}
