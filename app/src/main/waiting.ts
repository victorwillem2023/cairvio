import type { Session } from '../engine/session';
import { heldUp, mostFirst } from '../shared/waiting';
import type { Card, CardList, OpenQuestion, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
/** Cards can come from GitHub. The list doesn't wait longer for them, and then only sessions count in the order. */
const LONGEST = 3000;

/** Everything that waits for the person, over all projects, what holds up the most work first. */
export function handleWaiting(handle: Handle, { sessions, sessionOf, cardsOf, nameOf }: { sessions: () => SessionInfo[]; sessionOf: (id: string) => Session; cardsOf: (project: string) => Promise<CardList>; nameOf: (project: string) => string }): void {
  handle('open-questions', async (): Promise<OpenQuestion[]> => {
    const waits = sessions().filter((s) => s.state === 'needs-you' && !s.closed);
    const cards = new Map<string, Card[]>();
    await Promise.all([...new Set(waits.filter((s) => s.card !== undefined).map((s) => s.project))].map(async (project) => {
      let late: ReturnType<typeof setTimeout> | undefined;
      const list = await Promise.race([cardsOf(project).catch(() => null), new Promise<null>((done) => { late = setTimeout(done, LONGEST, null); })]);
      clearTimeout(late);
      if (list?.ok) cards.set(project, list.cards);
    }));
    const all = await Promise.all(waits.map(async (info): Promise<OpenQuestion | null> => {
      try {
        const s = sessionOf(info.id);
        await s.load();
        // reading its talk back can show that nothing waits anymore
        if (s.info.state !== 'needs-you' || s.info.closed) return null;
        return { id: info.id, title: info.title, where: nameOf(info.project), question: s.view().question, holds: heldUp(info, sessions(), cards.get(info.project) ?? []), since: info.updated };
      } catch { return { id: info.id, title: info.title, where: nameOf(info.project), question: null, holds: [], since: info.updated }; }
    }));
    return mostFirst(all.filter((q) => q !== null));
  });
}
