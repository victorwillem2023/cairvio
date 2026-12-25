import { basename } from 'node:path';
import { lookAt, saveLines, type Guesser } from '../engine/compass';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** What a project is, in three lines the person can change. */
export function handleCompass(handle: Handle, { guess, known, mayChange }: { guess: Guesser; known: (project: string) => string; mayChange: (project: string) => string }) {
  /** The same question twice at once is one question: it costs some of the person's plan. */
  const asked = new Map<string, ReturnType<Guesser>>();
  handle('compass', (project: string) => lookAt(known(project)));
  handle('compass-guess', (project: string) => {
    const now = asked.get(known(project)) ?? guess(project).finally(() => asked.delete(project));
    asked.set(project, now);
    return now;
  });
  handle('compass-save', async (project: string, lines: unknown, was: unknown) => { await saveLines(mayChange(project), lines, was, basename(project)); return lookAt(project); });
}
