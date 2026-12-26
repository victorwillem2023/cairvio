import type { Starts } from '../engine/starting';
import type { Finder } from '../engine/finds';
import type { GameFinder } from '../engine/games';
import type { Learner } from '../engine/lessons';
import { whoFor, type Minds } from '../engine/minds';
import { isPhoto, thoughtOf, type AppNow, type Kept } from '../engine/storm';
import { calledIn, roleSays } from '../shared/roles';
import { gameOf, isGameIdea } from '../shared/starting';
import { boxOf, comingBox, COUNT, freeSpot, isLoose, isMind, mindName, MINDS, MOST_NOTES, MOST_TOGETHER, NOTE_WORDS, spread, type Coming, type How, type Live, type Spot, type Thought, type Voice } from '../shared/storm';
import { toShown } from '../shared/style';
import { placeOf } from './storm';
import { type Handle, type StormBoard } from './storm-board';
import { handlePlayers } from './storm-players';

interface With { /** The projects that began here, and the reading of what an idea is. */ ideas?: () => Pick<Starts, 'list' | 'heard'> | undefined; games: GameFinder; learn: Learner; think: Minds; finds: Finder; app: (project: string) => Promise<AppNow>; live: (now: Live) => void }
const HOWS: How[] = ['wild', 'wilder', 'more', 'mix', 'change', 'answer'];
const FINDS = 8;
const same = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const jpgOf = (t: Thought | undefined) => (isPhoto(t?.art) ? new Uint8Array(Buffer.from(t.art.slice(t.art.indexOf(',') + 1), 'base64')) : undefined);
/** Without a reading, the words the person threw in say whether it is about a game. */
export const isPlay = ({ thoughts, play }: Pick<Kept, 'thoughts' | 'play'>) => play?.is ?? thoughts.some((t) => t.by === 'you' && isGameIdea(t.text));
/** Reads once whether a board is about a game. A project that began here was read already. */
async function readPlay(board: StormBoard, project: string, ideas: Pick<Starts, 'list' | 'heard'> | undefined): Promise<boolean> {
  const start = ideas?.list().find((s) => s.path === project);
  if (start) return gameOf(start);
  const k = board.kept(project), mine = k.thoughts.filter((t) => t.by === 'you' && !t.topic && t.text).slice(0, 3);
  if (k.play) return k.play.is;
  const heard = mine.length ? await ideas?.heard.soon(mine.map((t) => t.text).join('\n')) : null;
  if (!heard || heard.kind === 'unsure') return isPlay(k);
  const play = heard.kind === 'game';
  // the three ask at the same time, and one of them writes it down
  if (!board.kept(project).play && board.kept(project).thoughts.some((t) => t.id === mine[0]!.id)) board.change(project, (now) => ({ ...now, play: { is: play, of: mine[0]!.id } }));
  return play;
}

/** What is asked and not here yet: its place on the board, and stopping it. */
function underWay(board: StormBoard) {
  const { kept, coming, taken } = board, stops = new Map<string, Set<AbortController>>(), halts = new Map<string, number>();
  /** Counted, so a round that has more to ask knows it was stopped halfway. */
  const halt = (project: string) => { halts.set(project, (halts.get(project) ?? 0) + 1); for (const s of stops.get(project) ?? []) s.abort(); };
  board.ends.push(halt);

  /** Keeps a place for what is asked, and takes that away again whatever comes of it. */
  async function waitFor<T>(project: string, c: Coming, run: (signal: AbortSignal) => Promise<T>, put: (out: T) => void) {
    const stop = new AbortController(), all = stops.get(project) ?? new Set();
    stops.set(project, all.add(stop));
    coming.set(project, [...(coming.get(project) ?? []), c]);
    board.tell(project);
    const over = () => { all.delete(stop); coming.set(project, (coming.get(project) ?? []).filter((x) => x !== c)); };
    try {
      const out = await run(stop.signal);
      over();
      // dropped meanwhile: then it has nothing to hang on
      if (!stop.signal.aborted && (!c.from.length || c.from.some((id) => kept(project).thoughts.some((t) => t.id === id)))) put(out); else board.tell(project);
    } catch (e) {
      over();
      board.tell(project);
      if (!stop.signal.aborted) throw e;
    }
  }
  /** Each on the place that was kept for it, or right beside that when its words need more room. */
  const place = (project: string, c: Coming, all: Partial<Thought>[]) => {
    const others = taken(project);
    return all.map((t, i) => {
      const spot = c.spots[i] ?? c.spots.at(-1)!, at = freeSpot(spot, [...others, ...c.spots.slice(i + 1).map(comingBox)], boxOf({ ...spot, ...t }).tall);
      others.push(boxOf({ ...at, ...t }));
      return thoughtOf(t.text!, at, { by: 'claude', from: c.from, ...t });
    });
  };
  const busyWith = (project: string, ids: string[]) => (coming.get(project) ?? []).some((c) => [...c.from].sort().join() === [...ids].sort().join());
  /** How often it was stopped. */
  const halted = (project: string) => halts.get(project) ?? 0;
  return { waitFor, place, busyWith, halt, halted };
}

/** The three that think along on the board, with who the person let join from their own team, and what is found in a picture. Only a press of the person asks them something. */
export function handleWall(handle: Handle, board: StormBoard, { ideas, think, finds, app, live, games, learn }: With) {
  const { known, kept, change, coming, taken, room, find } = board, way = underWay(board), { waitFor, place, busyWith, halt, halted } = way;
  const startPlay = (project: string) => { const s = ideas?.()?.list().find((x) => x.path === project); return s ? gameOf(s) : undefined; };
  board.setPlay(startPlay);
  handlePlayers(handle, board, way, { games, learn });

  async function ask(project: string, mind: Voice, how: How, from: Thought[], count: number, words: string, seen: Uint8Array | undefined) {
    const k = kept(project), guests = board.guests(project), parent = from.length === 1 ? k.thoughts.find((t) => t.id === from[0]!.from[0]) : undefined;
    const c: Coming = { key: `${mind} ${Date.now()} ${from.map((t) => t.id).join(' ')}`, how, mind, from: from.map((t) => t.id), spots: spread(from.map(boxOf), count, taken(project), parent) };
    const topic = from.find((t) => t.topic)?.topic, /** The first time they think about something they may also ask. */ asks = how === 'wild' && from.length === 1 && (Boolean(topic) || from[0]!.by === 'you') && !k.thoughts.some((t) => t.asks && t.mind === mind && !t.asks.given);
    const jpg = seen ?? jpgOf([...from, ...from.flatMap((t) => k.thoughts.filter((x) => t.from.includes(x.id)))].find((t) => isPhoto(t.art)));
    await waitFor(project, c, async (signal) => think({
      mind, ...(isMind(mind) ? {} : { role: roleSays(mind, board.teamOf(project)) }), ...(guests.length ? { guests } : {}), how, count, from, there: k.thoughts.slice(-60), gone: (k.gone ?? []).slice(-20), play: await readPlay(board, project, ideas?.()), ...(topic ? { topic } : {}), ...(asks ? { asks } : {}), ...(words ? { words } : {}), ...(seen ? { drawn: true as const } : {}), ...(k.ties?.length ? { ties: k.ties.flatMap(([a, b]) => { const [x, y] = [a, b].map((id) => k.thoughts.find((t) => t.id === id)?.text); return x && y ? [[x, y] as [string, string]] : []; }) } : {}), ...(jpg ? { jpg } : {}), ...(isLoose(project) ? {} : { app: await app(project) }),
    }, (parts) => live({ project, key: c.key, parts }), signal), ({ parts, on, says, question }) => change(project, (was) => {
      const to = (how !== 'answer' && was.thoughts.find((t) => t.by === 'claude' && t.mind !== mind && same(t.text) === same(on))) || was.thoughts.find((t) => t.id === from[0]?.id);
      const fresh = place(project, c, [...parts, ...(asks && question ? [question] : [])].map((p) => ({ ...p, mind, ...(topic ? { topic } : {}) })));
      return { ...was, thoughts: [...was.thoughts.map((t) => (t === to && says ? { ...t, notes: [...(t.notes ?? []), { by: mind, text: says }].slice(-MOST_NOTES) } : t)), ...fresh] };
    }));
  }

  handle('storm-wild', async (project: string, asked: How, ids: string[], more?: string, picture?: string) => {
    const from = [...new Set(ids)].map((id) => find(known(project), id)), k = kept(project), how = HOWS.find((h) => h === asked);
    if (!how || (how === 'mix' ? from.length < 2 : from.length > 1 && how !== 'more') || (how !== 'wild' && !from.length)) throw Error('Pick a thought first.');
    if (from.length > MOST_TOGETHER) throw Error(`Take at most ${MOST_TOGETHER} thoughts together.`);
    const seen = isPhoto(picture) ? new Uint8Array(Buffer.from(picture.slice(picture.indexOf(',') + 1), 'base64')) : undefined;
    const note = how === 'answer' ? board.said(more ?? '').slice(0, NOTE_WORDS) : '';
    const words = note ? note : how === 'change' && !(seen && !more?.trim()) ? board.said(more ?? '') : '', guests = board.guests(project), /** A note can call somebody by name, like “Businessman, who pays for this?” */ called = note ? calledIn(note, [...MINDS.map((id) => ({ id, after: [] })), ...board.teamOf(project).filter((m) => m.id.startsWith('own-'))])?.role as Voice | undefined : undefined, who = called ? [called] : whoFor(how, from, k.off ?? [], guests);
    if (!who.length) throw Error('Everybody is quiet now. Press one of them above to let them think along.');
    if (busyWith(project, from.map((t) => t.id))) throw Error('They are thinking about this one already.');
    const each = how === 'wild' ? (k.thoughts.some((t) => t.mind) ? 1 : 2) : from.length > 1 ? 1 : COUNT[how];
    room(k, each * who.length + (coming.get(project) ?? []).reduce((n, c) => n + c.spots.length, 0));
    // it hangs there at once, also when no answer comes
    if (note) change(project, (was) => ({ ...was, thoughts: was.thoughts.map((t) => (t.id === from[0]!.id ? { ...t, notes: [...(t.notes ?? []), { by: 'you' as const, text: note }].slice(-MOST_NOTES) } : t)) }));
    const failed: Voice[] = [], before = new Set(k.thoughts.map((t) => t.id)), halts = halted(project), stopped = () => halted(project) !== halts;
    const one = (m: Voice) => ask(project, m, how, from, each, words, seen).catch((e: unknown) => { console.warn('Cairvio got no idea:', e); failed.push(m); });
    // the doubter waits until there is something to doubt
    const late = who.length > 1 && who.includes('doubter');
    await Promise.all(who.filter((m) => !late || m !== 'doubter').map(one));
    // stopped, or nobody answered: then there is nothing to doubt either
    const doubted = late && !stopped() && kept(project).thoughts.some((t) => !before.has(t.id) && t.by === 'claude') && (!from.length || kept(project).thoughts.some((t) => t.id === from[0]!.id));
    if (doubted) await one('doubter');
    if (!failed.length || stopped()) return;
    const play = startPlay(project) ?? isPlay(kept(project)), round = who.filter((m) => m !== 'doubter' || !late || doubted), topic = from.find((t) => t.topic)?.topic, names = failed.map((m) => mindName(m, play, topic, guests));
    throw Error(failed.length === round.length ? 'Claude gave no ideas this time. Try it again.' : `${names.join(' and ').replace(' and T', ' and t')} gave no answer this time. ${round.length - failed.length > 1 ? 'The others did' : `${mindName(round.find((m) => !failed.includes(m))!, play, topic, guests)} did`}.`);
  });
  handle('storm-stop', (project: string) => halt(known(project)));
  handle('storm-mind', (project: string, mind: Voice, on: boolean) => {
    const m = MINDS.find((x) => x === mind), guest = board.guests(known(project)).find((g) => g.id === mind && !g.away)?.id;
    if (guest) change(project, (k) => ({ ...k, joined: [...(k.joined ?? []).filter((x) => x !== guest), ...(on === true ? [guest] : [])] }));
    if (m) change(known(project), (k) => ({ ...k, off: MINDS.filter((x) => (x === m ? on !== true : k.off?.includes(x))) }));
  });

  /** What makes the picture work, as small loose thoughts beside it. */
  async function look(project: string, t: Thought, jpg: Uint8Array) {
    if (busyWith(project, [t.id])) throw Error('It is looking at this picture already.');
    const k = kept(project), seen = [...k.thoughts.filter((x) => x.find && x.from.includes(t.id)).map((x) => x.text), ...(k.gone ?? []).map((g) => g.split(':')[0]!)];
    room(k, FINDS);
    const c: Coming = { key: `picture ${Date.now()} ${t.id}`, how: 'wild', from: [t.id], spots: spread([boxOf(t)], 1, taken(project)) };
    await waitFor(project, c, (signal) => finds({ jpg, colours: t.colours ?? [] }, t.text, seen, signal), (all) => change(project, (was) => ({ ...was, thoughts: [...was.thoughts, ...place(project, c, all.map((f) => ({ text: f.what, more: f.use, find: f.kind, ...(f.colours ? { colours: f.colours } : {}) })))] })));
  }
  handle('storm-picture', (project: string, said: unknown, small: string, name: string, to: Spot) => {
    const shown = toShown(said);
    if (!shown || !isPhoto(small)) throw Error('This picture can’t be read here. Try a PNG or JPG, or a screenshot of it.');
    room(kept(known(project)), 1 + FINDS);
    const text = String(name).replace(/\s+/g, ' ').trim().slice(0, 80) || 'A picture', at = freeSpot(placeOf(to), taken(project), boxOf({ x: 0, y: 0, text, art: small }).tall);
    const t = thoughtOf(text, at, { art: small, ...(shown.colours.length ? { colours: shown.colours } : {}) });
    change(project, (k) => ({ ...k, thoughts: [...k.thoughts, t] }));
    return t.id;
  });
  handle('storm-look', async (project: string, id: string) => {
    const t = find(known(project), id), jpg = jpgOf(t);
    if (!jpg) throw Error('There is no picture on this one.');
    await look(project, t, jpg);
  });
}
