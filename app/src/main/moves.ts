import { readCast } from '../engine/cast';
import { keepMoves, modelOf, moveCard, putWalk, readMoves, saveMoves, type Mover, type PutIn } from '../engine/moves';
import { CHANGED, type InGame } from '../shared/cast';
import { MOVE_NAME, type Baked, type Moves } from '../shared/moves';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** How the characters of a game move: kept as numbers in the project, made by Blender, and filmed by the engine. */
export function handleMoves(handle: Handle, { mover, run, film, known, mayChange, put, sprite }: {
  mover: Mover; run: PutIn; film: (project: string, key: string, scene: string, make: boolean, move: { name: string; metres: number }) => Promise<InGame>;
  known: (project: string) => string; mayChange: (project: string) => string; put: (project: string, card: { title: string; body: string }) => Promise<number>; sprite: (project: string, name: string, text: string) => string;
}) {
  const about = (project: string, key: string) => { const m = readCast(project).people.find((x) => x.key === key); if (!m) throw Error(CHANGED); return m; };
  const wishOf = (v: unknown) => String(v ?? '').trim().slice(0, 1000);
  /** One at a time: each of these starts a program, or costs some of the person's plan. */
  let busy = false;
  const alone = async <T>(go: () => Promise<T>): Promise<T> => { if (busy) throw Error('Cairvio is still busy with the last one. Try again in a moment.'); busy = true; try { return await go(); } finally { busy = false; } };

  handle('moves', (project: string, key: string) => readMoves(known(project), about(project, key).key));
  handle('moves-save', (project: string, key: string, moves: Moves) => saveMoves(mayChange(project), about(project, key).key, moves));
  handle('moves-model', (project: string, key: string) => modelOf(known(project), about(project, key)));
  handle('moves-change', (project: string, key: string, wish: string) => { const m = about(known(project), key), { walk } = readMoves(project, m.key), w = wishOf(wish); if (!walk || !w) throw Error(CHANGED); return alone(() => mover(project, m, walk, w)); });
  handle('moves-put', (project: string, key: string, baked: Baked, print: string) => alone(() => putWalk(mayChange(project), about(project, key), baked, print, run)));
  handle('moves-film', (project: string, key: string, scene: string, name: string, make: boolean) => {
    const m = about(make ? mayChange(project) : known(project), key);
    if (!MOVE_NAME.test(String(name))) throw Error(CHANGED);
    return film(project, m.key, String(scene ?? ''), make === true, { name, metres: name === 'walk' ? readMoves(project, m.key).metres ?? 0 : 0 });
  });
  handle('moves-card', (project: string, key: string, name: string, wish: string) => alone(() => put(project, moveCard(about(mayChange(project), key), String(name), wishOf(wish)))));
  handle('moves-sprite', (project: string, name: string, text: string) => sprite(known(project), String(name).trim().slice(0, 80) || 'Walk', String(text)));
  handle('moves-leave', (project: string) => keepMoves(mayChange(project)));
}
