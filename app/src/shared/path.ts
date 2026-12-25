// What helps the project as a whole now: at most one thing to do next, with its reason. There is no fixed line from idea to finished, as
// each part goes its own way (see rounds.ts). What stands here is read from the project or said by the person, never guessed.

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
  /** How many real people played it, as far as the maker keeps what they did. */
  played?: number;
  /** Screens in the Studio. */
  drawn: number;
  /** What was made for somebody else to open. */
  send?: ToSend;
  /** The person picked a look when the project began. */
  style: boolean;
}
/** How it was when the person said "Not now". `done`: they said that it happened already, which Cairvio can't always see. */
export interface Quiet { print: string; built: number; done?: true }
export interface PathNow { facts: PathFacts; later: Record<string, Quiet>; rest?: Quiet; /** The picture the person put on top of the page. */ cover?: string }
export interface PathApi {
  get(project: string): Promise<PathNow>;
  cover(project: string, key: string): Promise<PathNow>;
  /** Shows what is ready to send in its folder. */
  show(project: string): Promise<void>;
  /** This one stays away until something about it changes, and the others for as long as nothing at all does. */
  later(project: string, id: string, print: string): Promise<PathNow>;
  /** It happened already. */
  done(project: string, id: string, print: string): Promise<PathNow>;
}

export type Goes = 'storm' | 'story' | 'characters' | 'sounds' | 'balance' | 'studio' | 'brand' | 'board';
/** What a button does: go to a page, write the three lines about the project, open the app, or start work. */
export type Act = { to: Goes } | { lines: true } | { app: true } | { show: true } | { start: { text: string; title?: string; ways?: true } };
export interface Suggestion { id: string; /** The part of the project it is about. Left out: the whole project. */ part?: string; title: string; why: string; button: string; act: Act; /** What the person can say instead, when it is done already. */ done?: string; /** What it depends on. */ print: string }

const GRAY = 'Use only plain shapes, and make nothing pretty yet. Leave the rest of the game as it is. At the end, tell me how I get there.';
const gray = (place: string): Act => ({ start: { text: `Build “${place}” from my story in gray blocks, so I can walk through it first. ${GRAY}`, title: `“${place}” in gray blocks` } });
/** One file that somebody can open, by the way that fits the project. */
const SEND: Act = { start: { text: 'Make a version that I can send to somebody, who can open it without this project. One file is best, when that works for what this is. Don’t send it or put it online yourself. Tell me where it stands and what they do to open it.', title: 'A version to send' } };
const ways = (game: boolean): Act => ({ start: { text: game ? 'what you do most of the time in this game' : 'the one thing you do most in this app', ways: true } });

/** The name under which "Not now" is kept: two parts can get the same suggestion. */
export const nameOf = ({ id, part }: Pick<Suggestion, 'id' | 'part'>) => (part ? `${part}/${id}` : id);
/** So many pieces of work later a suggestion may come back, also when nothing it depends on changed. */
const AGAIN = 5;
/** All that says how far the project is. Another suggestion waits until something in here is different. */
export const printOf = ({ facts: f }: Pick<PathNow, 'facts'>) => JSON.stringify([f.lines, f.runs, f.scenes, f.people, f.sheets, f.silent, f.drawn]);
const quiet = (was: Quiet | undefined, print: string, built: number, more: number) => Boolean(was && was.print === print && (was.done || built < was.built + more));

/** The one thing that makes sense now. `pages`: the pages this project has. `cards`: how many open cards are on the board, null as long as nobody knows. Null: nothing, or the person wants to hear nothing now. */
export function suggest(now: PathNow, pages: readonly string[], cards: number | null): Suggestion | null {
  const { facts: f } = now, tried = now.later.people?.done === true || (f.played ?? 0) > 0, g = f.game, it = g ? 'game' : 'app';
  if (quiet(now.rest, printOf(now), f.built, 1)) return null;
  const all: (Suggestion | false)[] = [
    f.lines < 3 && { id: 'what', title: f.lines ? 'Finish the three lines about your project' : `Say in three lines what your ${it} is`, why: 'The last line is what it must not become. Your agents then tell you when an idea doesn’t fit.', button: f.lines ? 'Finish them' : 'Write them', act: { lines: true }, print: `${f.lines}` },
    !f.runs && !f.built && f.cairvio && (f.ours || g) && { id: 'fun', title: g ? 'Feel your game in three ways' : 'Feel the main thing in three ways', why: `You get three small versions to try and keep the one that feels right, before ${g ? 'any art is made' : 'the rest is built'}.`, button: 'Make three', act: ways(g), print: '' },
    g && f.runs && !!f.place && f.cairvio && { id: 'gray', title: `Walk through “${f.place}” in gray blocks`, why: 'It is a place in your story. In blocks you know in a minute whether it is fun, before you make it pretty.', button: 'Build it in blocks', act: gray(f.place), done: 'I walked through it', print: f.place },
    !g && f.ours && !f.drawn && f.built < AGAIN && pages.includes('studio') && { id: 'screens', title: 'Draw your screens before you build them all', why: 'Changing a drawing takes a minute. Changing a built screen takes a lot longer.', button: 'Open the Studio', act: { to: 'studio' }, print: '' },
    !!f.bare && f.sheets > 0 && pages.includes('characters') && { id: 'sheet', title: `Decide how ${f.bare} looks`, why: `${f.sheets} of your ${f.people} characters ${f.sheets === 1 ? 'has' : 'have'} a sheet. With one style for everyone, they look like they belong together.`, button: 'Open Characters', act: { to: 'characters' }, print: `${f.people} ${f.sheets}` },
    f.silent > 0 && pages.includes('sounds') && { id: 'sounds', title: `Give ${f.silent === 1 ? 'one scene its' : `${f.silent} scenes their`} sound`, why: 'Your story says what you hear there, and there is no sound for it yet.', button: 'Open Sounds', act: { to: 'sounds' }, print: `${f.silent}` },
    !tried && f.runs && (f.send || f.cairvio || f.opens) && { id: 'people', title: g ? 'Let one person play it' : 'Let one person use it', why: 'You know how it works, so you don’t see anymore what is unclear. One person shows you in five minutes.' + (g && f.opens ? ' “Real players”, under your game, keeps where they stop and what they say.' : ''), ...(g && f.opens ? { button: 'Open your game', act: { app: true } } : f.send ? { button: 'Show the file to send', act: { show: true } } : f.cairvio ? { button: 'Make a version to send', act: SEND } : { button: `Open your ${it}`, act: { app: true } }), done: g ? 'Somebody played it' : 'Somebody used it', print: f.send ? 'file' : '' },
    tried && cards === 0 && f.runs && f.opens && { id: 'week', title: g ? 'Leave it for a week, then play it again' : 'Use it yourself for a week', why: g ? 'After a week you play it almost like somebody new. What bothers you then is what to change next.' : 'What you miss while you really use it is what to make next. Say it below when you notice something.', button: `Open your ${it}`, act: { app: true }, print: '' },
    tried && (cards ?? 0) >= 8 && pages.includes('board') && { id: 'enough', title: 'Decide what is enough', why: `${cards} cards are open. Pick the few your ${it} can’t do without, and leave the rest for later.`, button: 'Look at the cards', act: { to: 'board' }, print: '' },
  ];
  return all.find((s): s is Suggestion => s !== false && !quiet(now.later[nameOf(s)], s.print, f.built, AGAIN)) ?? null;
}
