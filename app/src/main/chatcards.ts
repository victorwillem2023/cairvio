import { join } from 'node:path';
import { cardAnswer, cardSaid, cardPicture, cardText, pieceOf } from '../engine/chatcards';
import type { Session } from '../engine/session';
import { keepHere } from '../engine/followup';
import { alikeName } from '../engine/wanted';
import type { Card, CardList, ChatCard, LivesIn, NewCard, PieceOpen, SessionInfo, Wanted } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  notes: string;
  sessionOf: (id: string) => Session;
  mayChange: (project: string) => string;
  list: (project: string) => Promise<CardList>;
  /** Puts it on the board of the project, and gives its number. */
  put: (project: string, card: NewCard & { body: string }) => Promise<number>;
  /** `from`: the talk it came from. */
  start: (project: string, card: Card, from: string) => Promise<string>;
  /** Closes a session that has made nothing yet. */
  shut: (id: string) => Promise<void>;
  /** Takes a card off the board again. */
  drop: (project: string, number: number, why: string) => Promise<void>;
  /** Puts a working version on a page of its own. */
  piece: (s: Session, folder: string, file: string) => Promise<PieceOpen>;
  /** Notes an idea the person doesn't want in this game. */
  refuse: (project: string, name: string) => void;
  /** A session that only tries it. */
  spike: (project: string, question: string, title: string) => string;
  /** A session that makes a plugin. */
  plugin: (project: string, w: Wanted) => string;
  sessions: () => SessionInfo[];
  /** Offers a system that is built to the Collection, and gives its id there. Null: not all of it is on main yet, or it is kept already. */
  meant: (project: string, w: { name: string; does: string; files: string[] }) => Promise<string | null>;
  /** Whether this commit is on main. */
  onMain: (project: string, commit: string) => Promise<boolean>;
}
const PLACES: LivesIn[] = ['game', 'shelf', 'skill'];
/** What a card says, on one line. */
const saidOn = (c: ChatCard) => c.blocks.flatMap((b) => (b.is === 'text' ? [b.say] : b.is === 'points' ? b.points : [])).join(' ');

/** The buttons of the cards an agent made. There are no others, and each only does something after a press of the person. */
export function handleChatCards(handle: Handle, { notes, sessionOf, mayChange, list, put, start, shut, drop, piece, refuse, spike, plugin, sessions, meant, onMain }: Needs) {
  const find = (session: string, id: string) => { const s = sessionOf(session), card = s.info.cards?.find((c) => c.id === id); return { s, card }; };
  const busy = new Set<string>();
  const once = async <T>(key: string, run: () => Promise<T>): Promise<T | null> => {
    if (busy.has(key)) return null;
    busy.add(key);
    try { return await run(); } finally { busy.delete(key); }
  };
  handle('chat-card-picture', (session: string, id: string, name: string) => { const { s, card } = find(session, id); return card ? cardPicture(join(notes, s.info.id), card, String(name)) : null; });
  handle('chat-card-piece', async (session: string, id: string, name: string) => {
    const { s, card } = find(session, id), folder = join(notes, s.info.id), file = card && pieceOf(folder, card, String(name));
    if (!file) throw Error('This version isn’t there anymore.');
    return piece(s, folder, file);
  });
  handle('chat-card-answer', (session: string, id: string, given: unknown) => {
    const { s, card } = find(session, id);
    if (card?.button !== 'answer' || card.choice) return;
    const said = cardAnswer(card, given);
    if (!said) throw Error('Pick or type something first.');
    s.sayFromCard(said, cardSaid(card, given).map((x) => ({ asked: x.asked, said: x.words ?? (x.names ?? []).join(', ') })));
    // what they typed on it stands between the questions, so it can't be quoted as their last words
    s.info.said = '';
    s.settleCard(id, { choice: 'yes' });
  });
  handle('chat-card-words', (session: string) => sessionOf(session).askInWords());
  handle('chat-card-later', (session: string, id: string) => { const { s, card } = find(session, id); if (!card || card.choice || busy.has(`${session} ${id}`)) return; if (card.idea) refuse(s.info.project, card.title); s.settleCard(id, { choice: 'no' }); });
  handle('chat-card-board', async (session: string, id: string, where?: unknown) => {
    await once(`${session} ${id}`, async () => {
      const { s, card: made } = find(session, id);
      if (made?.button !== 'board' || made.choice) return;
      const project = mayChange(s.info.project), lives = PLACES.find((p) => p === where) ?? made.idea?.lives;
      const card: ChatCard = made.idea && lives ? { ...made, idea: { ...made.idea, lives } } : made;
      if (card.idea && lives) s.settleIdea(id, { lives });
      if (card.idea && lives === 'skill') {
        const w: Wanted = { id: card.id, make: 'plugin', name: card.title, why: card.idea.why, gives: saidOn(card).slice(0, 200), holds: [card.title], choice: 'yes' };
        const into = plugin(project, w);
        s.addWanted({ ...w, into });
        s.settleCard(id, { choice: 'yes', into });
        return;
      }
      const all = await list(project);
      // without the list nobody knows whether it is there already, and a second one is hard to spot later
      if (!all.ok) throw Error(all.why);
      const there = all.cards.find((c) => alikeName(c.title, card.title));
      s.settleCard(id, { choice: 'yes', number: there?.number ?? await put(project, { title: card.title, kind: card.kind ?? 'feature', body: cardText(card) }) });
    });
  });
  handle('chat-card-try', (session: string, id: string): Promise<string | null> => once(`${session} ${id}`, async () => {
    const { s, card } = find(session, id);
    if (!card?.idea || card.choice) return null;
    if (card.idea.tried) return card.idea.tried;
    const tried = spike(mayChange(s.info.project), `Is “${card.title}” fun in this game? ${saidOn(card)}`, card.title);
    s.settleIdea(id, { tried });
    return tried;
  }));
  handle('chat-card-start', (session: string, id: string): Promise<string | null> => once(`${session} ${id}`, async () => {
    const { s, card } = find(session, id);
    if (!card?.number) return null;
    if (card.into) return card.into;
    const project = mayChange(s.info.project), all = await list(project);
    if (!all.ok) throw Error(all.why);
    const now = all.cards.find((c) => c.number === card.number);
    if (!now) throw Error('This card isn’t open on your board anymore.');
    const into = await start(project, now, session);
    s.settleCard(id, { into, waits: undefined });
    return into;
  }));
  handle('chat-card-keep', (session: string, id: string) => once(`${session} ${id}`, async () => {
    const { s, card } = find(session, id);
    if (!card?.asked || card.choice !== 'yes' || card.kept) return;
    const child = card.into ? sessions().find((x) => x.id === card.into) : undefined;
    if (child && (child.stages.length || child.changes?.length || child.loose)) throw Error('It is being built in its own talk already, so go on there.');
    const project = mayChange(s.info.project);
    s.sayFromCard(keepHere(card.title));
    s.settleCard(id, { choice: 'no', kept: true, into: undefined, waits: undefined });
    if (child) await shut(child.id);
    if (card.made && card.number) await drop(project, card.number, 'It is made in the talk it came from.').catch(() => { throw Error(`It is made here now, but card #${card.number} still stands on your board.`); });
  }));
  return {
    /** Work was done for a card. When that card is a system for more games and all of it is on main, it can go in the Collection. */
    after: (info: SessionInfo) => once(`after ${info.id}`, async () => {
      if (info.card === undefined || info.state === 'working' || !info.landed) return;
      const from = sessions().find((s) => s.project === info.project && s.cards?.some((c) => c.number === info.card && c.idea?.lives === 'shelf' && !c.idea.found));
      const card = from?.cards?.find((c) => c.number === info.card && c.idea?.lives === 'shelf');
      const files = (info.changes ?? []).flatMap((c) => c.areas.flatMap((a) => a.files)).filter((f) => f.kind !== 'gone');
      if (!from || !card || !files.length) return;
      // a new file is on main or isn't; one that only changed stood there before as well
      if (!files.some((f) => f.kind === 'new') && !(await onMain(info.project, info.landed))) return;
      const found = await meant(info.project, { name: card.title, does: saidOn(card).slice(0, 200), files: [...new Set(files.map((f) => f.path))] });
      if (found) sessionOf(from.id).settleIdea(card.id, { found });
    }).catch(() => null),
  };
}
