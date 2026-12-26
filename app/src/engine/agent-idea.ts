import { callName, here, type Team, type Words } from '../shared/roles';
import { MOST_ASK, MOST_ASKS, MOST_DOES, MOST_NAME, MOST_TALKS } from '../shared/team';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { flat } from './rounds';
import { aboutApp } from './storm';

// Thinks up an agent for the team from one sentence, such as “add a businessman”. The person sees it, and changes what they want.

export type Thinks = (w: { project: string; said: string; team: Team; game: boolean }, signal?: AbortSignal) => Promise<Words>;
const text = { type: 'string' } as const;
const WORDS = list({ name: text, does: text, talks: text, asks: { type: 'array', items: text } }, ['name', 'does', 'talks', 'asks']);

export const ideaPrompt = ({ said, team, game }: { said: string; team: Team; game: boolean }, about: string) => `Somebody makes ${game ? 'a game' : 'an app'} together with a small team of agents, and wants one more. Work out who that is. ${DATA}

${fence('asked', said)}

${fence('team', here(team).map((m) => `- ${callName(m.id, game, team)}`).join('\n'))}

${fence('about', about)}

Give one agent:
- "name": how they call it. When they gave it a name or a role, take that one, without "the" in front. At most ${MOST_NAME} letters.
- "does": what it looks at in this project and what they get from it, in one or two short sentences to the agent itself ("You look at ..."). It gives advice and never changes anything. Different from what the team has already.
- "talks": how it talks, in a few words, such as "short, warm, with numbers where there are any".
- "asks": two or three questions it always wants answered.
Write in the language they use, in plain words. When it is about money, law or health, let it say what it is sure of and what somebody has to check.`;

/** What came back, no longer than a person could write it. */
export function ideaFrom(r: Record<string, unknown> | undefined): Words {
  const cut = (v: unknown, most: number) => { const t = flat(words(v, 4000)); if (t.length <= most) return t; const short = t.slice(0, most), end = Math.max(short.lastIndexOf('. '), short.lastIndexOf('? ')); return end > most / 3 ? short.slice(0, end + 1) : short.replace(/\s+\S*$/, ''); };
  const name = cut(r?.name, MOST_NAME).replace(/^the\s+/i, '').replace(/^./u, (c) => c.toUpperCase()), does = cut(r?.does, MOST_DOES), talks = cut(r?.talks, MOST_TALKS), asks = (Array.isArray(r?.asks) ? r.asks : []).map((a) => cut(a, MOST_ASK)).filter(Boolean).slice(0, MOST_ASKS);
  if (!name || !does) throw Error('Nothing useful came back. Say it in other words, or fill it in yourself.');
  return { name, does, ...(talks ? { talks } : {}), ...(asks.length ? { asks } : {}) };
}
export const thinks = (query: OneShot, env?: Record<string, string | undefined>): Thinks => async (w, signal) => {
  const about = await aboutApp(w.project);
  let out: unknown;
  try { out = await readOnce(query, w.project, ideaPrompt(w, about), WORDS, { model: 'sonnet', maxTurns: 4, tools: [], ...(env ? { env } : {}) }, 1, signal); } catch { throw Error('Claude couldn’t think up this agent now. Try it again, or fill it in yourself on the Team tab.'); }
  return ideaFrom(rows(out)[0]);
};
/** Practice has no Claude, and says so. */
export const practiceThinks: Thinks = async ({ said }) => {
  await new Promise((d) => setTimeout(d, 900));
  const name = /(?:call(?:ed)?(?: it| them)?|named?)\s+(?:the |an? )?([\p{L} -]+)/iu.exec(said)?.[1] ?? said.replace(/^.*\b(?:add|make|need|want)\b\s*(?:me |us )?(?:the |an? |another )?/i, '').replace(/^agent\s*/i, '');
  return ideaFrom({ name: name.trim() || 'Helper', does: 'This is practice: with your own Claude it says here what this agent looks at in your project.', talks: 'Short and friendly', asks: ['What is it for?', 'What would make it better?'] });
};
