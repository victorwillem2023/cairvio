import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cardText } from '../engine/chatcards';
import { cameFrom, dependsOn, holdsBack, type Around } from '../engine/followup';
import { withCame } from '../engine/pointed';
import type { Session } from '../engine/session';
import { alikeName } from '../engine/wanted';
import type { Card, CardList, NewCard, SessionInfo } from '../shared/types';

interface Needs {
  sessions: () => SessionInfo[];
  sessionOf: (id: string) => Session;
  mayChange: (project: string) => string;
  list: (project: string) => Promise<CardList>;
  put: (project: string, card: NewCard & { body: string }) => Promise<number>;
  start: (project: string, card: Card, from: string) => Promise<string>;
  onMain: Around['onMain'];
  settled: Around['settled'];
  advice: Around['advice'];
  tight: () => boolean;
  room?: Around['room'];
  shut?: (id: string) => Promise<unknown>;
  /** So long after something changed it looks, and so often while a card waits. */
  soon?: number; every?: number;
}

/** What was said in the talk a card came from, for its own talk. Gives what writes it there and says where it stands; without it the card still says what to make. */
export async function broughtAlong(notes: string, from: Session, title: string): Promise<(words: string, into: string) => string> {
  const about = await from.load().then(() => { const { said, told } = from.talked; return cameFrom(from.info, title, said, told); }).catch(() => null);
  return (words, into) => {
    if (!about) return words;
    try {
      const folder = join(notes, into), file = join(folder, `came-${Date.now()}.md`);
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, about);
      return withCame(words, file);
    } catch (e) { console.error('Cairvio could not write down where a card came from:', e instanceof Error ? e.message : e); return words; }
  };
}

const waiting = (s: SessionInfo) => (s.cards ?? []).filter((c) => c.asked && !c.into && c.choice !== 'no');

const TRIES = 5;
/** Puts what the person asked for on the board, and starts each once nothing holds it back. One look at a time, so nothing starts twice. */
export function followUps({ sessions, sessionOf, mayChange, list, put, start, onMain, settled, advice, tight, room, shut, soon = 300, every = 60_000 }: Needs) {
  const failed = new Map<string, { times: number; at: number }>();
  let looking: Promise<void> | null = null, again = false, timer: ReturnType<typeof setTimeout> | undefined, due = Infinity;
  const one = async (info: SessionInfo, id: string) => {
    const s = sessionOf(info.id), now = () => s.info.cards?.find((c) => c.id === id && c.asked && !c.into && c.choice !== 'no');
    let card = now();
    if (!card) return;
    const project = mayChange(info.project), all = await list(project);
    // a board that can't be read now is asked again later
    if (!all.ok) { if (card.choice) return; throw Error(all.why); }
    if (!(card = now())) return;
    if (!card.choice) {
      const there = all.cards.find((c) => alikeName(c.title, card!.title));
      const number = there?.number ?? await put(project, { title: card.title, kind: card.kind ?? 'feature', body: cardText(card) + dependsOn(s.info, card) });
      s.settleCard(id, { choice: 'yes', number, ...(there ? {} : { made: true as const }), waits: { for: 'room' } });
      if (!there) all.cards.push({ number, title: card.title, labels: [], summary: '' });
    }
    if (!(card = now())) return;
    const why = await holdsBack(s.info, card, { sessions: sessions(), onMain, settled, advice, cards: all.cards, tight: tight(), ...(room ? { room } : {}) });
    if (!(card = now())) return;
    const on = all.cards.find((c) => c.number === card!.number);
    // closed on the board, or what it builds on never came: it doesn't start by itself anymore
    if (!on || why === 'never') { s.settleCard(id, { asked: undefined, waits: undefined }); return; }
    if (why) { failed.delete(id); if (JSON.stringify(why) !== JSON.stringify(card.waits)) s.settleCard(id, { waits: why }); return; }
    const there = new Set(sessions().map((x) => x.id)), into = await start(project, on, info.id);
    // they said meanwhile that it stays in the talk. A talk that was there already is not this one's to close
    if (!now()) { if (!there.has(into) && s.info.cards?.find((c) => c.id === id)?.into !== into) await shut?.(into); return; }
    s.settleCard(id, { choice: 'yes', into, waits: undefined });
    failed.delete(id);
  };
  const look = async () => {
    for (const info of [...sessions()]) {
      if (info.state === 'working' && !waiting(info).some((c) => c.choice)) continue;
      for (const { id } of waiting(info)) await one(info, id).catch((e: unknown) => {
        console.error('Cairvio could not start a card by itself:', e instanceof Error ? e.message : e);
        // after a yes it is tried again a few times: git or the board can be away for a moment
        const card = sessionOf(info.id).info.cards?.find((c) => c.id === id), was = failed.get(id);
        // looks can follow each other within a second, so they count once for as long as it takes to look again by itself
        const times = was && Date.now() - was.at < every * 0.8 ? was.times : (was?.times ?? 0) + 1;
        if (times !== was?.times) failed.set(id, { times, at: Date.now() });
        if ((card?.choice || card?.asked?.game) && times < TRIES) return;
        // it stays in the talk with its buttons, so the person can still press
        sessionOf(info.id).settleCard(id, { asked: undefined, waits: undefined });
      });
    }
  };
  const later = (ms: number) => {
    const at = Date.now() + ms;
    if (at >= due) return;
    clearTimeout(timer);
    due = at;
    timer = setTimeout(() => { due = Infinity; run(); }, ms);
    timer.unref?.();
  };
  const run = () => {
    if (looking) { again = true; return; }
    looking = look().catch(() => undefined).finally(() => {
      looking = null;
      if (again) { again = false; later(soon); } else if (sessions().some((s) => waiting(s).length)) later(every);
    });
  };
  return { /** Something changed in a talk. */ after: () => { if (sessions().some((s) => waiting(s).length)) later(soon); } };
}
