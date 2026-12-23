import { MOST, spotOf, thoughtOf, WORDS, type AppNow, type Dreamer, type Kept, type StormShelf } from '../engine/storm';
import { boxOf, comingBox, COUNT, freeSpot, hits, spread, tallOf, triedBox, type Coming, type Goes, type How, type Spot, type Storm, type Thought } from '../shared/storm';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With { shelf: StormShelf; dream: Dreamer; known: (project: string) => string; app: (project: string) => Promise<AppNow>; draw: (project: string, words: string) => string; changed: (now: { project: string; storm: Storm }) => void }

const HOWS: How[] = ['wild', 'wilder', 'more', 'mix'], AS: Goes[] = ['try', 'real', 'keep'];
const GONE = 'This thought isn’t on the board anymore.';
export const wordsOf = (t: Pick<Thought, 'text' | 'more'>) => [t.text, t.more].filter(Boolean).join(': ');

/** The ideas board: everything on it is free play. Only a press asks a model something, and nothing here starts work or counts as a yes. */
export function handleStorm(handle: Handle, { shelf, dream, known, app, draw, changed }: With) {
  const coming = new Map<string, Coming[]>();
  /** What was dropped, the last one last, as long as the program is open. */
  const dropped = new Map<string, { t: Thought; at: number }[]>();
  const now = (project: string): Storm => ({ ...shelf.get(project), coming: coming.get(project) ?? [], ...(dropped.get(project)?.length ? { back: true as const } : {}) });
  const tell = (project: string) => changed({ project, storm: now(project) });
  const change = (project: string, how: (k: Kept) => Kept) => { shelf.keep(project, how(shelf.get(project))); tell(project); };
  const one = (project: string, id: string, how: (t: Thought) => Thought) => change(project, (k) => {
    if (!k.thoughts.some((t) => t.id === id)) throw Error(GONE);
    return { ...k, thoughts: k.thoughts.map((t) => (t.id === id ? how(t) : t)) };
  });
  const said = (text: string) => {
    const t = String(text).trim();
    if (!t) throw Error('Say something first.');
    if (t.length > WORDS) throw Error(`This is too long for one card: at most ${WORDS} letters, and it has ${t.length}. Make two of it, or say it shorter.`);
    return t;
  };
  const at = (v: Spot) => { const s = spotOf(v); if (!s) throw Error('That isn’t a place on the board.'); return s; };
  const taken = (project: string) => { const k = shelf.get(project); return [...k.thoughts.map(boxOf), ...Object.values(k.spots).map(triedBox), ...(coming.get(project) ?? []).flatMap((c) => c.spots.map(comingBox))]; };
  const room = (k: Kept, more: number) => { if (k.thoughts.length + more > MOST) throw Error('This board is full. Drop a few thoughts first.'); };

  handle('storm', (project: string) => now(known(project)));
  handle('storm-add', (project: string, text: string, to: Spot) => {
    room(shelf.get(known(project)), 1);
    const words = said(text), t = thoughtOf(words, freeSpot(at(to), taken(project), tallOf(words)));
    change(project, (k) => ({ ...k, thoughts: [...k.thoughts, t] }));
    return t.id;
  });
  handle('storm-say', (project: string, id: string, text: string) => one(known(project), id, (t) => {
    const words = said(text);
    if (words === wordsOf(t)) return t;
    // the box held all its words, so nothing of them is lost; the sketch was of the old ones, and stays in the Studio
    const { more: _more, drawing: _drawing, ...rest } = t;
    return { ...rest, text: words, by: 'you' };
  }));
  handle('storm-move', (project: string, id: string, to: Spot) => {
    const spot = at(to);
    if (shelf.get(known(project)).thoughts.some((t) => t.id === id)) one(project, id, (t) => ({ ...t, ...spot }));
    else change(project, (k) => ({ ...k, spots: { ...k.spots, [String(id).slice(0, 200)]: spot } }));
  });
  handle('storm-drop', (project: string, id: string) => {
    const all = shelf.get(known(project)).thoughts, at = all.findIndex((x) => x.id === id);
    if (at < 0) return;
    const before = dropped.get(project) ?? [];
    // first written down, then forgotten: a card that couldn't be saved stays where it was
    dropped.set(project, [...before, { t: all[at]!, at }].slice(-50));
    try { change(project, (k) => ({ ...k, thoughts: k.thoughts.filter((x) => x.id !== id) })); } catch (e) { dropped.set(project, before); throw e; }
  });
  handle('storm-undrop', (project: string) => {
    const all = dropped.get(known(project)) ?? [], back = all.at(-1);
    if (!back) return;
    dropped.set(project, all.slice(0, -1));
    // its place decides its colour
    try { change(project, (k) => ({ ...k, thoughts: k.thoughts.toSpliced(back.at, 0, back.t) })); } catch (e) { dropped.set(project, all); throw e; }
  });
  handle('storm-wild', async (project: string, asked: How, ids: string[]) => {
    const k = shelf.get(known(project));
    const from = [...new Set(ids)].map((id) => { const t = k.thoughts.find((x) => x.id === id); if (!t) throw Error(GONE); return t; });
    const how = HOWS.find((h) => h === asked);
    if (!how || (how === 'mix' ? from.length !== 2 : from.length > 1) || (how !== 'wild' && !from.length)) throw Error('Pick a thought first.');
    const key = `${from.map((t) => t.id).sort().join(' ')}`;
    const busy = coming.get(project) ?? [];
    if (busy.some((c) => c.key === key)) throw Error('It is thinking about this one already.');
    room(k, COUNT[how] + busy.reduce((n, c) => n + c.spots.length, 0));
    const parent = from.length === 1 ? k.thoughts.find((t) => t.id === from[0]!.from[0]) : undefined;
    const c: Coming = { key, how, from: from.map((t) => t.id), spots: spread(from.map(boxOf), COUNT[how], taken(project), parent) };
    coming.set(project, [...busy, c]);
    tell(project);
    try {
      const takes = await dream(project, { how, from: from.map(({ text, more }) => ({ text, ...(more ? { more } : {}) })), there: k.thoughts.slice(-80).map((t) => t.text), app: await app(project) });
      coming.set(project, coming.get(project)!.filter((x) => x !== c));
      change(project, (was) => {
        // dropped meanwhile: then its takes have nothing to hang on
        if (from.length && !from.some((t) => was.thoughts.some((x) => x.id === t.id))) return was;
        const others = taken(project);
        return { ...was, thoughts: [...was.thoughts, ...takes.map((t, i) => {
          // the words are known now, and long ones need more room than was kept
          const at = freeSpot(c.spots[i]!, [...others, ...c.spots.slice(i + 1).map(comingBox)], boxOf({ ...c.spots[i]!, ...t }).tall);
          others.push(boxOf({ ...at, ...t }));
          return thoughtOf(t.text, at, { more: t.more, by: 'claude', from: c.from, ...(t.odd ? { odd: true as const } : {}) });
        })] };
      });
    } catch (e) {
      coming.set(project, coming.get(project)!.filter((x) => x !== c));
      tell(project);
      throw e;
    }
  });
  handle('storm-sketch', (project: string, id: string) => {
    const t = shelf.get(known(project)).thoughts.find((x) => x.id === id);
    if (!t) throw Error(GONE);
    const drawing = draw(project, wordsOf(t));
    // the card grows with its picture, so what lies under it moves over
    change(project, (k) => {
      const grown = boxOf({ ...t, drawing }), stay = k.thoughts.filter((x) => x.id === id || !hits(boxOf(x), grown));
      const taken = [grown, ...stay.filter((x) => x.id !== id).map(boxOf), ...Object.values(k.spots).map(triedBox)];
      return { ...k, thoughts: k.thoughts.map((x) => {
        if (x.id === id) return { ...x, drawing };
        if (stay.includes(x) || !hits(boxOf(x), grown)) return x;
        const at = freeSpot(x, taken, boxOf(x).tall);
        taken.push(boxOf({ ...x, ...at }));
        return { ...x, ...at };
      }) };
    });
  });
  handle('storm-went', (project: string, id: string, as: Goes, session: string) => {
    const goes = AS.find((a) => a === as);
    if (goes) one(known(project), id, (t) => ({ ...t, went: { as: goes, session: String(session) } }));
  });
}
