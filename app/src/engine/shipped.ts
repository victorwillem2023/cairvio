import type { Shipped } from '../shared/types';
import { FOLLOWS, git, mainOf } from './changes';

const MANY = 60;
const SHOWN = 12;

/** What went to main lately and changed the app, newest first, with what was built on top of each one since. */
export async function shippedLately(project: string): Promise<Shipped[]> {
  const main = await mainOf(project);
  const [log, away] = await Promise.all([
    git(project, ['log', main, '--first-parent', '-m', `-${MANY}`, '--no-renames', '--name-only', '--format=%x01%H%x02%ct%x02%P%x02%s%x02']),
    // what the online copy, as far as it is known here, doesn't have yet
    git(project, ['rev-list', main, '--not', '--remotes=origin']),
  ]);
  const local = new Set(away.split('\n'));
  const all = log.split('\x01').slice(1).map((block) => {
    const [id, at, from, subject, files] = block.split('\x02') as [string, string, string, string, string];
    return { id, at: Number(at) * 1000, subject, from, code: files.split('\n').map((f) => f.trim()).filter((f) => f && !FOLLOWS.test(f)) };
  });
  return all.flatMap((one, i): Shipped[] => {
    // the very first commit is the project itself
    if (!one.code.length || !one.from) return [];
    const mine = new Set(one.code);
    const later = all.slice(0, i).filter((c) => c.code.some((f) => mine.has(f)));
    return [{ id: one.id, at: one.at, name: plainly(one.subject), files: one.code.length, online: !local.has(one.id), onTop: later.map((c) => plainly(c.subject)).reverse() }];
  }).slice(0, SHOWN);
}

/** "feat(routes): show five routes (#1006)" reads as "Show five routes". */
export function plainly(subject: string): string {
  const text = subject.replace(/^\w+(?:\([^)]*\))?!?:\s*/, '').replace(/\s*\(#\d+\)\s*$/, '').trim() || subject;
  return text[0]!.toUpperCase() + text.slice(1);
}

/** The words of the button. It names the change by its mark in git only: its title could hold anyone's words. */
export const takeBack = (id: string, withLater: boolean) =>
  `/work Take back what commit ${id.slice(0, 10)} brought into the app${withLater ? ', and also what was built on top of it since' : ', and keep what was built on top of it since where that still makes sense'}. Make it a new change that undoes the old one and erase nothing. Show me first what will be different in the app.`;
