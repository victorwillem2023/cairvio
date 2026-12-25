import { shell } from 'electron';
import { exportedIn } from '../engine/exported';

/** The games that are ready to give away. The window names one, and only one that stands there now is shown. */
export function handleExported(handle: (name: string, how: (...a: never[]) => unknown) => void, known: (project: string) => string) {
  handle('made-games', (project: string) => exportedIn(known(project)).map(({ file: _file, ...g }) => g));
  handle('made-show', (project: string, name: string) => {
    const game = exportedIn(known(project)).find((g) => g.name === name);
    if (!game) throw Error('This game isn’t there anymore. Ask your agent to make it again.');
    shell.showItemInFolder(game.file);
  });
}
