import { isPhoto, spotOf, thoughtOf, type Kept } from '../engine/storm';
import { boxOf, freeSpot, MOST_NOTES, NOTE_WORDS, hits, triedBox, type Goes, type Spot, type Topic } from '../shared/storm';
import { handleInk } from './storm-ink';
import { wordsOf, type Handle, type StormBoard } from './storm-board';

const AS: Goes[] = ['try', 'real', 'keep'];
export const placeOf = (v: Spot) => { const s = spotOf(v); if (!s) throw Error('That isn’t a place on the board.'); return s; };
/** Replaces a thought's words and clears cached play when it was among the leading thoughts read for it. */
function rewritten({ play, ...k }: Kept, id: string, words: string): Kept {
  const keepPlay = play && play.of !== id && !k.thoughts.filter((t) => t.by === 'you' && !t.topic).slice(0, 3).some((t) => t.id === id);
  return {
    ...k, ...(keepPlay ? { play } : {}),
    thoughts: k.thoughts.map((t) => {
      if (t.id !== id) return t;
      // the box held all its words, so nothing of them is lost; the sketch was of the old ones, and stays in the Studio. What players said was about the old ones too
      const { more: _more, drawing: _drawing, art, mind: _mind, find: _find, notes: _notes, source: _source, ...rest } = t;
      return { ...rest, ...(isPhoto(art) ? { art } : {}), text: words, by: 'you' };
    }),
  };
}

/** The ideas board: everything on it is free play. Nothing here asks a model, starts work or counts as a yes. `draw`: a drawing in the Studio, for the board of a project. */
export function handleStorm(handle: Handle, board: StormBoard, draw: (project: string, words: string) => string) {
  const { now, known, change, one, find, said, taken, room, dropped } = board;

  handleInk(handle, board);
  handle('storm', (project: string) => now(known(project)));
  handle('storm-add', (project: string, text: string, to: Spot, topic?: Topic) => {
    room(board.kept(known(project)), 1);
    const words = said(text), t = thoughtOf(words, freeSpot(placeOf(to), taken(project), boxOf({ x: 0, y: 0, text: words, by: 'you' }).tall), topic === 'look' ? { topic } : {});
    change(project, (k) => ({ ...k, thoughts: [...k.thoughts, t] }));
    return t.id;
  });
  handle('storm-answer', (project: string, id: string, answer: string) => one(known(project), id, (t) => {
    if (!t.asks?.answers.includes(answer)) throw Error('That isn’t one of the answers.');
    return { ...t, asks: { answers: t.asks.answers, ...(t.asks.given === answer ? {} : { given: answer }) } };
  }));
  handle('storm-say', (project: string, id: string, text: string) => {
    const p = known(project), words = said(text);
    if (words !== wordsOf(find(p, id))) change(p, (k) => rewritten(k, id, words));
  });
  /** A note of the person that nobody has to answer. The same note again takes it away. */
  handle('storm-note', (project: string, id: string, text: string) => one(known(project), id, (t) => {
    const words = said(text).slice(0, NOTE_WORDS), notes = t.notes ?? [], had = notes.findIndex((n) => n.by === 'you' && n.text === words);
    return { ...t, notes: had < 0 ? [...notes, { by: 'you' as const, text: words }].slice(-MOST_NOTES) : notes.toSpliced(had, 1) };
  }));
  handle('storm-move', (project: string, id: string, to: Spot) => {
    const spot = placeOf(to);
    if (board.kept(known(project)).thoughts.some((t) => t.id === id)) one(project, id, (t) => ({ ...t, ...spot }));
    else change(project, (k) => ({ ...k, spots: { ...k.spots, [String(id).slice(0, 200)]: spot } }));
  });
  handle('storm-drop', (project: string, id: string) => {
    const all = board.kept(known(project)).thoughts, at = all.findIndex((x) => x.id === id);
    if (at < 0) return;
    const before = dropped.get(project) ?? [];
    // first written down, then forgotten: a card that couldn't be saved stays where it was
    dropped.set(project, [...before, { t: all[at]!, at }].slice(-50));
    try { change(project, (k) => ({ ...k, thoughts: k.thoughts.filter((x) => x.id !== id), gone: [...(k.gone ?? []), ...(all[at]!.by === 'claude' ? [wordsOf(all[at]!)] : [])].slice(-60) })); } catch (e) { dropped.set(project, before); throw e; }
  });
  handle('storm-undrop', (project: string) => {
    const all = dropped.get(known(project)) ?? [], back = all.at(-1);
    if (!back) return;
    dropped.set(project, all.slice(0, -1));
    // its place decides its colour
    try { change(project, (k) => ({ ...k, thoughts: k.thoughts.toSpliced(back.at, 0, back.t), gone: (k.gone ?? []).filter((g) => g !== wordsOf(back.t)) })); } catch (e) { dropped.set(project, all); throw e; }
  });
  handle('storm-sketch', (project: string, id: string) => {
    const t = find(known(project), id);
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
  handle('storm-keep', (project: string, id: string, on: boolean) => one(known(project), id, ({ kept: _kept, ...t }) => (on === true ? { ...t, kept: true } : t)));
  handle('storm-went', (project: string, id: string, as: Goes, session: string) => {
    const goes = AS.find((a) => a === as);
    if (goes) one(known(project), id, (t) => ({ ...t, went: { as: goes, session: String(session) } }));
  });
}
