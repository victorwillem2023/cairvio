import type { Advice, CardKey } from '../shared/types';
import { runNode } from './computer';

/** A card as Cairvio writes it: "#12", or "route#12" for one of a linked repo. */
const REF = '([\\w.-]*)#(\\d+)';
const keyOf = (alias: string | undefined, n: string): CardKey => (alias ? `${alias}#${n}` : Number(n));
const cardsIn = (text: string) => [...text.matchAll(new RegExp(REF, 'g'))].map((m) => keyOf(m[1], m[2]!));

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
  const after = new Map<CardKey, CardKey>();
  for (const line of next.split(/\r?\n/)) {
    const card = new RegExp(`^(= )?${REF} .* \\| [^|]+ \\| (.*) \\(score [\\d.]+\\)$`).exec(line);
    if (card) { a.order.push({ number: keyOf(card[2], card[3]!), reasons: reasons(card[4]!), ...(card[1] ? { equal: true } : {}) }); continue; }
    const goal = /^focus: (.+?) \((\d+) of (\d+) done/.exec(line);
    if (goal) a.goal = { name: goal[1]!, done: Number(goal[2]), total: Number(goal[3]) };
    const free = new RegExp(`^unlocked: .*?, so ${REF} `).exec(line);
    if (free) a.unlocked.push(keyOf(free[1], free[2]!));
    const urgent = /^\(outside the focus but urgent: (.*)\)$/.exec(line);
    if (urgent) a.urgent = [...urgent[1]!.matchAll(new RegExp(`(?:^|; )${REF} `, 'g'))].map((m) => keyOf(m[1], m[2]!));
    const waiting = /^\(waiting for other cards: (.*?)(?:; the tree:.*)?\)$/.exec(line);
    for (const w of waiting?.[1]!.split('; ') ?? []) {
      const [, alias, n, on] = new RegExp(`^${REF} for (.*)$`).exec(w) ?? [];
      if (n) a.waits[keyOf(alias, n)] = cardsIn(on!);
    }
    const away = /^\(waiting on another repo until it is closed there: (.*)\)$/.exec(line);
    for (const w of away?.[1]!.split('; ') ?? []) {
      const [, alias, n, repo] = new RegExp(`^${REF} for (?:[^/\\s]+/)?([^#\\s]+)#\\d+`).exec(w) ?? [];
      if (n) a.elsewhere[keyOf(alias, n)] = repo!;
    }
    for (const w of /^after: (.*)$/.exec(line)?.[1]!.split('; ') ?? []) {
      const [, alias, n, on, first, session] = new RegExp(`^${REF} (?:after|needs) (?:${REF}|session "([^"]+)")`).exec(w) ?? [];
      if (n) after.set(keyOf(alias, n), first ? keyOf(on, first) : session!);
    }
    const today = /^today: .*? free(?: -> \/work ((?:(?:[\w.-]+#)?\d+ )+)|, but nothing can start)/.exec(line);
    // a card of a linked repo ("mobile#7") takes a place too, though it isn't on this board
    if (today) {
      a.start = (today[1] ?? '').split(' ').filter(Boolean).map((c) => (/^\d+$/.test(c) ? Number(c) : c));
      // cards that go together change the same place, so of those only the first one starts
      const joined = new Set([...line.matchAll(new RegExp(`${REF}(?: \\+ ${REF})+(?= in one session)`, 'g'))].flatMap((m) => cardsIn(m[0]).slice(1)));
      if (/ sessions side by side/.test(line)) a.beside = a.start.filter((c) => !joined.has(c));
    }
    const blind = /^\((.*): no part on the app map, no "Touches" line/.exec(line);
    if (blind && a.beside) { const all = cardsIn(blind[1]!); a.beside = a.beside.filter((c) => !all.includes(c)); }
  }
  a.order = a.order.map((c) => (after.has(c.number) ? { ...c, after: after.get(c.number)! } : c));
  const places = /(\d+) (?:pieces of work are )?in progress,? (?:and )?the limit is (\d+)/.exec(room);
  if (places) a.places = { taken: Number(places[1]), of: Number(places[2]) };
  return a.order.length || a.places || a.goal ? a : null;
}

/** Asks this repo's own Cairvio, in the project's folder. It only reads. Null when it has nothing to say, for example without a board. A question that failed throws: nobody may take that for "nothing holds it back". */
export async function askAdvice(project: string, program: string): Promise<Advice | null> {
  const ask = (...args: string[]) => new Promise<string>((done, fail) => {
    // "no room left" ends with an exit code of its own
    runNode([program, 'board', ...args], { cwd: project, maxBuffer: 16 * 1024 * 1024, timeout: 120_000 }, (e, stdout) => {
      const said = stdout ?? '', away = /^board \(warning\): (.*)$/m.exec(said)?.[1];
      if (e && (e as { code?: unknown }).code !== 3) fail(Error(`The board didn’t answer: ${e.message}`));
      // cards on GitHub that can't be reached are only a warning there
      else if (away) fail(Error(`The board didn’t answer: ${away}`));
      else done(said);
    });
  });
  return readAdvice(...await Promise.all([ask('--next', '40', '--brief'), ask('--room')]));
}
