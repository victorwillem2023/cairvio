import { cardOf, keepTale, putPicture, readTale, saveTale, type Writer } from '../engine/tale';
import { MOVED, type Direction, type Tale } from '../shared/tale';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** The story of a game: its files stand in the project, the person writes them on a storyboard, and an agent thinks along when asked. */
export function handleTale(handle: Handle, { writer, known, mayChange, put, sounds }: {
  writer: Writer; known: (project: string) => string; mayChange: (project: string) => string;
  put: (project: string, card: { title: string; body: string }) => Promise<number>; /** Commits the sounds that were picked on this page. */ sounds: (project: string) => Promise<void>;
}) {
  const sceneIn = (t: Tale, key: string) => { const s = t.scenes.find((x) => x.key === key); if (!s) throw Error(MOVED); return s; };
  /** The same question twice at once is one question: it costs some of the person's plan. */
  const asked = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, run: () => Promise<T>): Promise<T> => {
    const now = (asked.get(key) as Promise<T> | undefined) ?? run().finally(() => asked.delete(key));
    asked.set(key, now);
    return now;
  };
  const about = (project: string, key: string) => { const t = readTale(known(project)); if (key) sceneIn(t, key); return t; };

  handle('tale', (project: string) => readTale(known(project)));
  handle('tale-save', (project: string, tale: Tale) => saveTale(mayChange(project), tale));
  handle('tale-three', (project: string, key: string, after: boolean, wish: string) => { const t = about(project, key), w = String(wish ?? '').trim().slice(0, 1000); return once(JSON.stringify([project, 'three', key, after, w]), () => writer.three(project, t, key, after === true, w)); });
  handle('tale-mix', (project: string, key: string, after: boolean, two: Direction[]) => { const t = about(project, key); return once(JSON.stringify([project, 'mix', key, two]), () => writer.mix(project, t, key, after === true, two.slice(0, 2))); });
  handle('tale-read', (project: string) => { const t = about(project, ''); return once(JSON.stringify([project, 'read', t.mark]), () => writer.read(project, t)); });
  handle('tale-draw', (project: string, key: string) => {
    const t = about(mayChange(project), key);
    return once(JSON.stringify([project, 'draw', key]), async () => {
      const svg = await writer.draw(project, t, key);
      sceneIn(readTale(project), key);
      putPicture(project, key, svg);
      return sceneIn(readTale(project), key).pic!;
    });
  });
  handle('tale-card', (project: string, key: string) => {
    const t = about(mayChange(project), key), { card } = sceneIn(t, key);
    // the page writes the number down with the rest of the story, so there is one that writes
    return card ?? once(JSON.stringify([project, 'card', key]), () => put(project, cardOf(t, key)));
  });
  handle('tale-leave', async (project: string) => { try { await keepTale(mayChange(project)); } finally { await sounds(project); } });
}
