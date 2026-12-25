import { castCard, keepCast, readCast, saveCast, type Dresser } from '../engine/cast';
import { CHANGED, markOf, WAYS, type Cast, type InGame, type Way } from '../shared/cast';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** How the characters of a game look: their sheets stand in the project, and an agent thinks along when asked. */
export function handleCast(handle: Handle, { dresser, seen, left, known, mayChange, put }: {
  dresser: Dresser; seen: (project: string, key: string, scene: string, make: boolean) => Promise<InGame>; left: (project: string) => void;
  known: (project: string) => string; mayChange: (project: string) => string; put: (project: string, card: { title: string; body: string }) => Promise<number>;
}) {
  /** The same question twice at once is one question: it costs some of the person's plan. */
  const asked = new Map<string, Promise<unknown>>();
  const once = <T>(key: string[], run: () => Promise<T>): Promise<T> => {
    const k = JSON.stringify(key), now = (asked.get(k) as Promise<T> | undefined) ?? run().finally(() => asked.delete(k));
    asked.set(k, now);
    return now;
  };
  const about = (project: string, key: string) => { const c = readCast(project), m = c.people.find((x) => x.key === key); if (!m) throw Error(CHANGED); return { c, m }; };
  const wishOf = (v: unknown) => String(v ?? '').trim().slice(0, 1000);

  handle('cast', (project: string) => readCast(known(project)));
  handle('cast-save', (project: string, cast: Cast) => saveCast(mayChange(project), cast));
  handle('cast-three', (project: string, key: string, wish: string) => { const { c } = about(known(project), key), w = wishOf(wish); return once([project, 'three', key, w], () => dresser.three(project, c, key, w)); });
  handle('cast-change', (project: string, key: string, wish: string) => { const { c, m } = about(known(project), key), w = wishOf(wish); if (!m.look || !w) throw Error(CHANGED); return once([project, 'change', key, w], () => dresser.change(project, c, key, w)); });
  handle('cast-card', (project: string, key: string, way: Way) => {
    const { m } = about(mayChange(project), key);
    if (!(way in WAYS) || !m.look) throw Error(CHANGED);
    const had = m.cards[way], mark = markOf(m.look);
    // the page writes the number down with the rest, so there is one that writes
    return had?.mark === mark ? had : once([project, 'card', key, way], async () => ({ number: await put(project, castCard(m, way)), mark }));
  });
  handle('cast-seen', (project: string, key: string, scene: string) => { about(known(project), key); return seen(project, key, String(scene ?? ''), false); });
  // Godot takes in new files first, and writes beside them
  handle('cast-show', (project: string, key: string, scene: string) => { about(mayChange(project), key); return once([project, 'show', key, String(scene)], () => seen(project, key, String(scene ?? ''), true)); });
  handle('cast-leave', (project: string) => { left(project); return keepCast(mayChange(project)); });
}
