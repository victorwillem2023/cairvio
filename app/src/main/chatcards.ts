import { join } from 'node:path';
import { cardAnswer, cardPicture, cardText, pieceOf } from '../engine/chatcards';
import type { Session } from '../engine/session';
import { alikeName } from '../engine/wanted';
import type { Card, CardList, NewCard, PieceOpen } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  notes: string;
  sessionOf: (id: string) => Session;
  mayChange: (project: string) => string;
  list: (project: string) => Promise<CardList>;
  /** Puts it on the board of the project, and gives its number. */
  put: (project: string, card: NewCard & { body: string }) => Promise<number>;
  start: (project: string, card: Card) => string;
  /** Puts a working version on a page of its own. */
  piece: (s: Session, folder: string, file: string) => Promise<PieceOpen>;
}

/** The buttons of the cards an agent made. There are no others, and each only does something after a press of the person. */
export function handleChatCards(handle: Handle, { notes, sessionOf, mayChange, list, put, start, piece }: Needs) {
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
    s.sayFromCard(said);
    s.settleCard(id, { choice: 'yes' });
  });
  handle('chat-card-words', (session: string) => sessionOf(session).askInWords());
  handle('chat-card-later', (session: string, id: string) => { const { s, card } = find(session, id); if (card && !card.choice && !busy.has(`${session} ${id}`)) s.settleCard(id, { choice: 'no' }); });
  handle('chat-card-board', async (session: string, id: string) => {
    await once(`${session} ${id}`, async () => {
      const { s, card } = find(session, id);
      if (card?.button !== 'board' || card.choice) return;
      const project = mayChange(s.info.project), all = await list(project);
      // without the list nobody knows whether it is there already, and a second one is hard to spot later
      if (!all.ok) throw Error(all.why);
      const there = all.cards.find((c) => alikeName(c.title, card.title));
      s.settleCard(id, { choice: 'yes', number: there?.number ?? await put(project, { title: card.title, kind: card.kind ?? 'feature', body: cardText(card) }) });
    });
  });
  handle('chat-card-start', (session: string, id: string): Promise<string | null> => once(`${session} ${id}`, async () => {
    const { s, card } = find(session, id);
    if (!card?.number) return null;
    if (card.into) return card.into;
    const project = mayChange(s.info.project), all = await list(project);
    if (!all.ok) throw Error(all.why);
    const now = all.cards.find((c) => c.number === card.number);
    if (!now) throw Error('This card isn’t open on your board anymore.');
    const into = start(project, now);
    s.settleCard(id, { into });
    return into;
  }));
}
