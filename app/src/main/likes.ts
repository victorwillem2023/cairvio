import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HEARD_FILE, LIKES_FILE, likesHint, type LikesShelf } from '../engine/likes';
import type { Tools } from '../engine/session';
import { isPlain } from '../engine/wanted';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** What a session needs for it. Its words are the title and the first thing the person said. */
export const likesTools = (shelf: LikesShelf): NonNullable<Tools['likes']> => ({
  hint: (info, words, folder) => {
    const file = join(folder, LIKES_FILE), list = shelf.forWork({ about: null, project: info.project, words });
    // an older list can hold what was thrown away since
    if (isPlain(file)) { if (list) writeFileSync(file, list); else rmSync(file, { force: true }); }
    return likesHint(list && isPlain(file) ? file : null, join(folder, HEARD_FILE));
  },
  heard: (info, typed, folder) => { shelf.heard(join(folder, HEARD_FILE), typed, info.title); },
});

/** The page where the person sees it, corrects it and throws things away. */
export function handleLikes(handle: Handle, shelf: LikesShelf) {
  const after = (run: () => void) => { run(); return shelf.list(); };
  handle('likes', () => shelf.list());
  handle('likes-add', (text: string) => after(() => shelf.add(text)));
  handle('likes-change', (id: string, text: string, about: unknown) => after(() => shelf.change(String(id), text, about)));
  handle('likes-why', (id: string, name: string, why: string) => after(() => shelf.why(String(id), String(name), why)));
  handle('likes-drop', (id: string, said?: string) => after(() => shelf.drop(String(id), typeof said === 'string' ? said : undefined)));
}
