import { execFile } from 'node:child_process';
import type { Advice } from '../shared/types';

const cardsIn = (text: string) => [...text.matchAll(/#(\d+)/g)].map((m) => Number(m[1]));

/** The reasons Cairvio gives for a card's place, in words short enough for on the card. */
export function reasons(why: string): string[] {
  const said: string[] = [];
  for (const part of why.replace(/\([^)]*\)/g, '').split(',').map((p) => p.trim())) {
    const opens = /^unlocks (\d+)/.exec(part);
    const effort = /^effort (small|medium|large|very large)/.exec(part);
    if (opens) said.push(`Opens ${opens[1]} more`);
    else if (part === 'a bug') said.push('Bug');
    else if (part === 'value high') said.push('High value');
    else if (effort) said.push(`${effort[1]![0]!.toUpperCase()}${effort[1]!.slice(1)}`);
  }
  return said;
}

/**
 * What `cairvio board --next` and `--room` say, as data. Cairvio decides the order; the window only shows it, so the window and
 * the agents never disagree about what comes first. A line it doesn't know is left out.
 */
export function readAdvice(next: string, room: string): Advice | null {
  const a: Advice = { order: [], urgent: [], unlocked: [], waits: {}, elsewhere: {} };
  const after = new Map<number, number | string>();
  for (const line of next.split(/\r?\n/)) {
    const card = /^(= )?#(\d+) .* \| [^|]+ \| (.*) \(score [\d.]+\)$/.exec(line);
    if (card) { a.order.push({ number: Number(card[2]), reasons: reasons(card[3]!), ...(card[1] ? { equal: true } : {}) }); continue; }
    const goal = /^focus: (.+?) \((\d+) of (\d+) done/.exec(line);
    if (goal) a.goal = { name: goal[1]!, done: Number(goal[2]), total: Number(goal[3]) };
    const free = /^unlocked: .*?, so #(\d+) /.exec(line);
    if (free) a.unlocked.push(Number(free[1]));
    const urgent = /^\(outside the focus but urgent: (.*)\)$/.exec(line);
    if (urgent) a.urgent = [...urgent[1]!.matchAll(/(?:^|; )#(\d+) /g)].map((m) => Number(m[1]));
    const waiting = /^\(waiting for other cards: (.*?)(?:; the tree:.*)?\)$/.exec(line);
    for (const w of waiting?.[1]!.split('; ') ?? []) {
      const [, n, on] = /^#(\d+) for (.*)$/.exec(w) ?? [];
      if (n) a.waits[Number(n)] = cardsIn(on!);
    }
    const away = /^\(waiting on another repo until it is closed there: (.*)\)$/.exec(line);
    for (const w of away?.[1]!.split('; ') ?? []) {
      const [, n, repo] = /^#(\d+) for (?:[^/\s]+\/)?([^#\s]+)#\d+/.exec(w) ?? [];
      if (n) a.elsewhere[Number(n)] = repo!;
    }
    for (const w of /^after: (.*)$/.exec(line)?.[1]!.split('; ') ?? []) {
      const [, n, first, session] = /^#(\d+) (?:after|needs) (?:#(\d+)|session "([^"]+)")/.exec(w) ?? [];
      if (n) after.set(Number(n), first ? Number(first) : session!);
    }
    const today = /^today: .*? free(?: -> \/work ((?:(?:[\w.-]+#)?\d+ )+)|, but nothing can start)/.exec(line);
    // a card of a linked repo ("mobile#7") takes a place too, though it isn't on this board
    if (today) a.start = (today[1] ?? '').split(' ').filter(Boolean).map((c) => (/^\d+$/.test(c) ? Number(c) : c));
  }
  a.order = a.order.map((c) => (after.has(c.number) ? { ...c, after: after.get(c.number)! } : c));
  const places = /(\d+) (?:pieces of work are )?in progress,? (?:and )?the limit is (\d+)/.exec(room);
  if (places) a.places = { taken: Number(places[1]), of: Number(places[2]) };
  return a.order.length || a.places || a.goal ? a : null;
}

/** Asks this repo's own Cairvio, in the project's folder. It only reads. Null when it has nothing to say, for example without a board. */
export async function askAdvice(project: string, program: string): Promise<Advice | null> {
  const ask = (...args: string[]) => new Promise<string>((done) => {
    // "no room left" ends with an exit code of its own, so what it printed counts, not the code
    execFile('node', [program, 'board', ...args], { cwd: project, windowsHide: true, maxBuffer: 16 * 1024 * 1024, timeout: 120_000 }, (_e, stdout) => done(stdout ?? ''));
  });
  return readAdvice(...await Promise.all([ask('--next', '40', '--brief'), ask('--room')]));
}
