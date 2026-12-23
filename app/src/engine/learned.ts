import { skillName } from '../shared/plain';
import type { Learned } from '../shared/types';
import { FOLLOWS, git, mainOf, nameOf, namesAt, titleOf } from './changes';
import { STYLE, tasteLines } from './taste';

const WEEK = 7 * 24 * 60 * 60_000;
const WEEKS = 12;
const OFTEN = 5;

const plain = (s: string) => s.replace(/\s*\n\s*/g, ' ').replace(/\*\*|__|`/g, '').trim();
/** The lines under one heading. What still has to be filled in stands between < and >. */
export const linesUnder = (page: string, heading: string): string[] => {
  const part = page.split(/^## /m).find((p) => p.startsWith(heading)) ?? '';
  return [...part.matchAll(/^(?:-|\d+\.) (.+(?:\n {2,}\S.*)*)/gm)].map((m) => plain(m[1]!)).filter((l) => l && !/^<.*>\.?$/.test(l));
};

/** New things and repairs per week, from how the commits on main are called. Null when most of them don't say which they are. */
export function weeksOf(commits: { at: number; subject: string }[], now = Date.now()): Learned['weeks'] {
  const kinds = commits.map(({ at, subject }) => ({ at, kind: /^(\w+)(?:\([^)]*\))?!?: /.exec(subject)?.[1]?.toLowerCase() }));
  if (kinds.length < 5 || kinds.filter((k) => k.kind).length * 2 < kinds.length) return null;
  const weeks = Array.from({ length: WEEKS }, (_, i) => ({ at: now - (WEEKS - i) * WEEK, made: 0, repaired: 0 }));
  for (const { at, kind } of kinds) {
    const week = weeks[WEEKS - 1 - Math.floor((now - at) / WEEK)];
    if (week && kind === 'feat') week.made++;
    if (week && kind === 'fix') week.repaired++;
  }
  return weeks.some((w) => w.made || w.repaired) ? weeks : null;
}

/** What Cairvio and the agents keep about this project and its owner, and what they take from it. Everything is read from the project itself. */
export async function learnedOf(project: string): Promise<Omit<Learned, 'later'>> {
  const main = await mainOf(project);
  const read = (path: string) => git(project, ['show', `${main}:${path}`]).then((s) => s.replace(/\r\n/g, '\n'), () => '');
  const [files, names, log, often] = await Promise.all([
    git(project, ['ls-tree', '-r', '-z', '--name-only', main]).then((l) => l.split('\0'), () => []), namesAt(project, main),
    git(project, ['log', main, '--first-parent', '--since=12.weeks', '--format=%ct %s']).catch(() => ''),
    git(project, ['log', main, '--first-parent', '-m', '--since=90.days', '--no-renames', '--name-only', '-z', '--format=%x01']).catch(() => ''),
  ]);
  const has = new Set(files);
  const pages = files.filter((f) => /(?:^|\/)CLAUDE\.md$/.test(f) || /^\.claude\/project\/(?!README)[\w-]+\.md$/.test(f)).slice(0, 40);
  const texts = await Promise.all([read(STYLE), ...pages.map(read)]);
  const rules = pages.flatMap((f, i): Learned['rules'] => {
    const text = texts[i + 1]!;
    if (f === 'CLAUDE.md') return linesUnder(text, 'This project’s own rules').concat(linesUnder(text, "This project's own rules")).map((t) => ({ text: t, when: null, own: true }));
    if (f.startsWith('.claude/')) return [...text.matchAll(/^(?:-|\d+\.) (.+(?:\n {2,}\S.*)*)/gm)].map((m) => ({ text: plain(m[1]!), when: skillName(f.slice(16, -3)), own: true }));
    return linesUnder(text, 'Rules here').map((t) => ({ text: t, when: `Work on ${titleOf(f.slice(0, -10), names)}`, own: false }));
  });
  const times = new Map<string, number>();
  for (const one of often.split('\x01').slice(1)) for (const f of new Set(one.split('\0').map((x) => x.trim()).filter(Boolean))) if (has.has(f) && !FOLLOWS.test(f) && /\.(?:[mc]?[jt]sx?|vue|svelte|rs|py|go|kt|swift|java|cs|css)$/.test(f)) times.set(f, (times.get(f) ?? 0) + 1);
  return {
    taste: tasteLines(texts[0]!).slice(-10).reverse(), rules,
    weeks: weeksOf(log.split('\n').filter(Boolean).map((l) => ({ at: Number(l.slice(0, l.indexOf(' '))) * 1000, subject: l.slice(l.indexOf(' ') + 1) }))),
    busy: [...times].filter(([, n]) => n >= OFTEN).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([file, n]) => ({ name: nameOf(file, names), file, times: n })),
  };
}
