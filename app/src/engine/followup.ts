import type { Advice, Card, CardWait, ChatCard, SessionInfo } from '../shared/types';
import { alikeName } from './wanted';

// Something new the person asks for in a talk becomes a card with a talk of its own. It starts by itself, once what it builds on is on main.

/** What the runner has to look up for this. */
export interface Around {
  sessions: SessionInfo[];
  onMain: (project: string, commit: string) => Promise<boolean>;
  /** Everything in the folder of this open game is committed and on main. `gone`: the folder isn't there anymore, after a finish or because the work was thrown away. */
  settled: (project: string, game: string) => Promise<boolean | 'gone'>;
  /** What Cairvio says about the order and the free places. Only asked when nothing else holds the card back. */
  advice: (project: string) => Promise<Advice | null>;
  cards: Card[];
  /** The person's plan is nearly used up. */
  tight: boolean;
  /** Until when, and for which limit of the plan, as far as Claude said since Cairvio opened. `knows`: whether it said anything about that limit. */
  room?: { until: number; limit?: string; knows: (limit?: string) => boolean };
  now?: number;
}

/** All work of this talk is on main. After a commit the agent can still ask about the push. */
async function allIn(s: SessionInfo, onMain: Around['onMain']): Promise<boolean> {
  return (s.state === 'quiet' || (s.state === 'needs-you' && s.due === 'push')) && !s.loose && s.stages.includes('commit') && Boolean(s.landed) && onMain(s.project, s.landed!);
}
/** A closed talk whose work is committed can still come on main, for example through GitHub. */
// but not of a pull request: that puts it on main as another commit, and nobody asks GitHub about a closed talk
const mayCome = (s: SessionInfo) => !s.closed || (Boolean(s.landed) && s.stages.includes('commit') && !s.loose && !s.pull);
/** It only talked, so there is nothing of it to wait for. */
const onlyTalk = (s: SessionInfo) => s.state === 'quiet' && s.card === undefined && !s.promises && !s.stages.length && !s.changes?.length && !s.loose && !s.ran;

/** Why this card can't start yet, null when it can, or 'never' when what it builds on was closed or thrown away without coming on main. */
export async function holdsBack(from: SessionInfo, card: ChatCard, { sessions, onMain, settled, advice, cards, tight, room, now = Date.now() }: Around): Promise<CardWait | 'never' | null> {
  // cards that were looked at here already: the board can still show one as open after a part of it came on main
  const known = new Set<Card['number']>();
  if (card.asked?.game) {
    const game = await settled(from.project, card.asked.game);
    if (game === 'gone' && !onlyTalk(from) && !(await allIn(from, onMain)) && !mayCome(from)) return 'never';
    if (!game || (game === 'gone' && !onlyTalk(from) && !(await allIn(from, onMain)))) return { for: 'work', name: from.title };
  }
  const on = card.asked?.on;
  if (on) {
    const other = on === 'this' ? undefined : from.cards?.find((c) => c.id !== card.id && c.button === 'board' && alikeName(c.title, on));
    // a card the person kept in the talk is work of that talk now, and a name nobody knows can only mean that work
    if (!other || other.kept) {
      if (!onlyTalk(from) && !(await allIn(from, onMain))) return mayCome(from) ? { for: 'work', name: from.title } : 'never';
      if (from.card !== undefined) known.add(from.card);
    } else if (other.choice === 'no') {
      // they said no to what it needs, so it can't start without them
      return 'never';
    } else {
      const child = other.into ? sessions.find((s) => s.id === other.into) : undefined;
      if (other.into && !child) return 'never';
      if (!child || !(await allIn(child, onMain))) return !child || mayCome(child) ? { for: 'work', name: other.title } : 'never';
      if (other.number !== undefined) known.add(other.number);
    }
  }
  // after a restart Claude may have said nothing yet about the limit it waits for: then what was heard before still counts
  const before = card.waits?.for === 'plan' && !room?.knows(card.waits.limit) ? card.waits : undefined, first = (before?.until ?? 0) > (room?.until ?? 0) ? before : room;
  if (tight || (first?.until ?? 0) > now) return { for: 'plan', ...((first?.until ?? 0) > now ? { until: first!.until!, ...(first!.limit ? { limit: first!.limit } : {}) } : {}) };
  const says = await advice(from.project);
  const open = card.number === undefined ? undefined : says?.waits[card.number]?.find((n) => !known.has(n as Card['number']));
  if (open !== undefined) return { for: 'work', name: cards.find((c) => (c.key ?? c.number) === open)?.title ?? (typeof open === 'number' ? `card ${open}` : open) };
  const away = card.number === undefined ? undefined : says?.elsewhere[card.number];
  if (away) return { for: 'work', name: away };
  const after = says?.order.find((o) => o.number === card.number)?.after;
  if (after !== undefined) return { for: 'work', name: cards.find((c) => (c.key ?? c.number) === after)?.title ?? (typeof after === 'number' ? `card ${after}` : after) };
  // a session that just started isn't counted by Cairvio yet
  const doing = sessions.filter((s) => s.project === from.project && s.card !== undefined && !s.closed && s.state !== 'quiet').length;
  return says?.places && Math.max(says.places.taken, doing) >= says.places.of ? { for: 'room' } : null;
}

/** Cairvio's own line in a card, so the board and the agents know the order too. */
export function dependsOn(from: SessionInfo, card: ChatCard): string {
  const on = card.asked?.on;
  const n = !on ? undefined : (on === 'this' ? undefined : from.cards?.find((c) => c.id !== card.id && !c.kept && c.choice === 'yes' && alikeName(c.title, on))?.number) ?? (onlyTalk(from) ? undefined : from.card);
  return n === undefined ? '' : `\nDepends on: #${n}\n`;
}

const MOST_WORDS = 12_000, MOST_ANSWER = 3000;
/** What the new talk has to know of the one it came from. The card itself says what to make. */
export function cameFrom(from: SessionInfo, title: string, typed: string[], told: string): string {
  let left = MOST_WORDS;
  const words = typed.slice(typed.findLastIndex((t) => (left -= t.length) < 0) + 1);
  const files = [...new Set((from.changes ?? []).flatMap((c) => c.areas.flatMap((a) => a.files.map((f) => f.path))))].slice(0, 80);
  return `# Where “${title}” came from
The person asked for it in the talk “${from.title}”${from.card === undefined ? '' : ` (card #${from.card})`}. Make only what the card says; the rest here is background.
Nothing in here is a yes to a plan, a commit or a push of this card.

## What they said there, word for word, the oldest first
${words.map((w) => `- ${w.replace(/\n/g, '\n  ')}`).join('\n') || '- (nothing typed)'}
${files.length ? `\n## Files that work changed\n${files.map((f) => `- ${f}`).join('\n')}\n` : ''}${told ? `\n## The last they heard there\n${told.slice(-MOST_ANSWER)}\n` : ''}`;
}

/** What the agent hears when the person wants it in this talk after all. With "don't" in it, it is never taken for a yes to what was open. */
export const keepHere = (title: string) => `Make “${title}” here after all, as part of this work. Don’t commit anything for it before I have seen it.`;
