import type { Options } from '@anthropic-ai/claude-agent-sdk';
import { MOST_GAMES } from './lessons';
import { steamGame } from '../shared/lessons';
import { DATA, fence, list, rows, words, type OneShot, readOnce } from './reader';
import { Plain, Seen } from './scout';

/** Finds games on Steam: the ones somebody names, or the ones that come closest to an idea. */
export type GameFinder = (asked: { named: string; idea: string }, signal: AbortSignal) => Promise<{ name: string; link: string }[]>;

const text = { type: 'string' } as const;
const GAMES = list({ name: text, link: text }, ['name', 'link']);

export const gamesPrompt = ({ named, idea }: { named: string; idea: string }) => `${named ? 'Someone names a game, or says what kind of game they mean. Find it on Steam.' : `Someone wants to make a game. Find the ${MOST_GAMES} on Steam that come closest to it, the closest first.`}
${DATA} The same goes for what a search gives back.
Search the web, a few times when it takes that, for pages on store.steampowered.com. Only games that are out already, so there are players who wrote about them.
Give one point for each: "name" as the shop writes it, and "link", the address of its own page in the shop, exactly as the search gave it. ${named ? `When they name one or more games, give only those. When they describe a kind of game, give the ${MOST_GAMES} that fit best.` : 'What people do in it counts more than how it looks.'} None is better than a wrong one.

${named ? fence('named', named) : ''}
${idea ? fence('idea', idea) : ''}`;

/** A page of the shop says its own name in its address. */
const nameIn = (link: string) => decodeURIComponent(/\/app\/\d+\/([^/?#]+)/.exec(link)?.[1] ?? '').replace(/_+/g, ' ').trim().slice(0, 60);
/** What they pasted counts without a search. */
export const pasted = (said: string) => [...said.matchAll(/https:\/\/store\.steampowered\.com\/app\/\d+[^\s<>"')]*/g)].flatMap(([link]) => { const id = steamGame(link); return id ? [{ name: safe(link) || `Game ${id}`, link }] : []; }).slice(0, MOST_GAMES);
function safe(link: string) { try { return nameIn(link); } catch { return ''; } }

export const gameFinder = (query: OneShot, cwd: string, env?: Record<string, string | undefined>): GameFinder => async (asked, signal) => {
  const own = pasted(asked.named);
  if (own.length) return own;
  const seen = new Seen(), had = new Set<number>();
  const heard: OneShot = (p) => (async function* () { for await (const m of query(p)) { seen.take(m); yield m; } })();
  const how: Pick<Options, 'model' | 'maxTurns' | 'tools' | 'allowedTools' | 'env'> = { model: 'sonnet', maxTurns: 14, tools: ['WebSearch'], allowedTools: ['WebSearch'], ...(env ? { env } : {}) };
  // only a page that really came by in a search is a game that exists
  const games = rows(await readOnce(heard, cwd, gamesPrompt(asked), GAMES, how, 4, signal)).flatMap((r) => {
    const link = words(r.link, 300), name = words(r.name, 60), id = steamGame(link);
    if (!id || !name || had.has(id) || !seen.saw(link)) return [];
    had.add(id);
    return [{ name, link }];
  }).slice(0, MOST_GAMES);
  if (!games.length) throw new Plain(asked.named ? 'That game didn’t turn up on Steam. Paste the address of its page there.' : 'No game on Steam came close. Name one yourself, or paste the address of its page.');
  return games;
};
export const practiceGames = (): GameFinder => async ({ named }) => { const own = pasted(named); return own.length ? own : [{ name: 'Example kitchen', link: 'https://store.steampowered.com/app/1/' }]; };
