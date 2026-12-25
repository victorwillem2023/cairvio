import { CONCEPT_RULES, type Concepts } from '../engine/concept';
import { lookQuestion } from '../shared/think';
import { givenBy, thoughtOf, type AppNow, type LooseBoards } from '../engine/storm';
import { boxOf, freeSpot, isLoose, type Given } from '../shared/storm';
import type { Start } from '../shared/types';
import { wordsOf, type Handle, type StormBoard } from './storm-board';

/** The boards that stand by themselves, and what a new project takes along from one. */
export function handleLoose(handle: Handle, board: StormBoard, loose: LooseBoards, starts: () => Start[]) {
  /** Moves the boards whose project is made. What is still on its way lands first, and then this is asked again. It comes along with other work, so a board that can't be moved now never stops that: it waits. */
  const settle = () => {
    try {
      for (const { key, path, over, after } of loose.settle(starts(), (k) => Boolean(board.coming.get(k)?.length || board.making.has(k)))) {
        // what was dropped can still come back, on the place that moved along
        const back = (board.dropped.get(key) ?? []).map(({ t, at }) => ({ t: { ...t, x: t.x + over }, at: at + after }));
        if (back.length) board.dropped.set(path, [...(board.dropped.get(path) ?? []), ...back].slice(-50));
        board.dropped.delete(key);
        board.tell(path);
      }
    } catch (e) { console.warn('Cairvio could not move an ideas board into its project yet:', e); }
  };
  const given = (key: string): Given => {
    const start = loose.startOf(board.known(key)), s = starts().find((x) => x.id === start);
    return { ...givenBy(key, board.kept(key)), ...(s && !s.path && !s.quick ? { start: { id: s.id, words: s.words } } : {}) };
  };
  handle('storm-loose', () => { settle(); return loose.list(); });
  handle('storm-begin', () => loose.begin());
  handle('storm-given', (key: string) => given(key));
  handle('storm-look-board', (id: string) => {
    const s = starts().find((x) => x.id === id);
    if (!s) throw Error('This new project isn’t there anymore.');
    let key = s.path ?? loose.keyOf(id);
    if (!key) { key = loose.begin(); loose.link(key, id); }
    const there = board.kept(board.known(key)).thoughts, text = lookQuestion(s.words), was = there.find((t) => t.by === 'you' && t.topic === 'look' && t.text === text);
    if (was) return { key, id: was.id, fresh: !there.some((t) => t.from.includes(was.id)) };
    const t = thoughtOf(text, freeSpot({ x: 0, y: 0 }, board.taken(key), boxOf({ x: 0, y: 0, text, by: 'you' }).tall), { topic: 'look' });
    board.change(key, (k) => ({ ...k, thoughts: [...k.thoughts, t] }));
    return { key, id: t.id, fresh: true };
  });
  handle('storm-away', (key: string) => { if (!isLoose(board.known(key))) throw Error('This board belongs to a project.'); board.ends.forEach((end) => end(key)); loose.away(key); });
  /** For a new project: what it takes along, and from then on the board goes where the project goes. */
  const from = (key: string | undefined, begin: (g?: Given) => string) => {
    if (!key) return begin();
    const { start: _start, ...g } = given(key), id = begin(g);
    if (isLoose(key)) loose.link(key, id);
    return id;
  };
  return { from, settle };
}

/** One small thing to try, out of what was kept. */
export function handleConcept(handle: Handle, board: StormBoard, make: Concepts, app: (project: string) => Promise<AppNow>) {
  const stops = new Map<string, AbortController>(), end = (project: string) => stops.get(project)?.abort();
  board.ends.push(end);
  handle('storm-concept', async (project: string) => {
    const k = board.kept(board.known(project)), kept = k.thoughts.filter((t) => t.kept);
    if (!kept.length) throw Error('Keep an idea first: press the heart on it.');
    if (board.making.has(project)) throw Error('It is being made already.');
    const stop = new AbortController(), now = { of: kept.map((t) => t.id), at: Date.now(), name: '', say: '', lines: 0 };
    stops.set(project, stop);
    board.making.set(project, now);
    board.tell(project);
    try {
      const about = isLoose(project) ? '' : (await app(project)).about, first = k.thoughts.find((t) => t.by === 'you');
      const made = await make({ first: first ? wordsOf(first) : '', kept, about }, (part) => { board.making.set(project, { ...now, ...part }); board.tell(project); }, stop.signal);
      board.making.delete(project);
      if (!stop.signal.aborted) board.change(project, (was) => ({ ...was, concept: { ...made, of: now.of, at: Date.now() } }));
    } catch (e) {
      if (!stop.signal.aborted) throw e;
    } finally { stops.delete(project); if (board.making.delete(project) || stop.signal.aborted) board.tell(project); }
  });
  handle('storm-concept-stop', (project: string) => { end(board.known(project)); });
}
/** The page of a concept. It runs in a place without an address, so nothing in it reaches anything else. */
export const conceptPage = (html: string | undefined) => (html ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': CONCEPT_RULES } }) : new Response('', { status: 404 }));
